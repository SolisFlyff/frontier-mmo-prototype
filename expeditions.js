import * as T from 'three';

// Isolate each instance from the field without changing its native scale.
const X=12000;
function terrain(zone){
  const raw=Uint8Array.from(atob(zone.height),c=>c.charCodeAt(0));
  const heights=Float32Array.from(new Int16Array(raw.buffer),v=>v/8);
  const geo=new T.PlaneGeometry(1024,1024,128,128);
  const colors=[],color=new T.Color();
  heights.forEach((h,i)=>{
    geo.attributes.position.setXYZ(i,X+i%129*8,h,-Math.floor(i/129)*8);
    const grade=Math.abs(h-(heights[i+129]??h))+Math.abs(h-(heights[i+1]??h));
    color.set(grade>6?0x81776e:grade>2?0x908865:0x819156).multiplyScalar(.91+.09*Math.sin(h));
    colors.push(color.r,color.g,color.b);
  });
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const idx=geo.index.array;
  for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];
  geo.computeVertexNormals();
  const scene=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  scene.receiveShadow=true;
  return {instance:true,scene,heights,side:129,step:8,min:new T.Vector3(X,-4096,-1024),max:new T.Vector3(X+1024,4096,0)};
}

export function expeditions({world,scene,player,reset,travel,notify,canEnter}){
  const field=world.records, pos=player.root.position;
  let zones=[],index=-1,tile,origin,kills=0,exit;
  const ring=new T.Mesh(new T.TorusGeometry(1.65,.14,12,48),new T.MeshBasicMaterial({color:0x50ffff}));
  ring.visible=false;scene.add(ring);
  const dialog=document.querySelector('#field-dialog');
  const menu=document.createElement('div');
  menu.style.cssText='display:flex;gap:6px;align-items:center;padding:5px;grid-column:1/-1';
  menu.innerHTML='<select aria-label="원정 던전" style="max-width:55%;background:#172731;color:#ffe1a2;padding:6px"></select><button type="button" id="exp-enter" disabled>원정 입장</button>';
  dialog.prepend(menu);
  const [list,enter]=menu.children;
  const bar=document.createElement('div');
  bar.style.cssText='position:absolute;top:14%;left:50%;transform:translateX(-50%);z-index:12;pointer-events:auto;white-space:nowrap;background:#10212be8;border:1px solid #ad9464;padding:4px;border-radius:8px;color:#ffe5a9;font-size:12px';
  bar.innerHTML='<span></span> <button type="button">목표</button> <button type="button" id="exp-leave">귀환</button>';
  document.querySelector('#play-screen').append(bar);bar.hidden=true;
  const [label,aim,back]=bar.children;
  const routes=document.createElement('select');
  routes.style.cssText='background:#152633;color:#fff0c1;padding:5px;max-width:25vw';
  routes.setAttribute('aria-label','인접 필드');bar.insertBefore(routes,aim);
  const links=[],arches=Array.from({length:4},()=>{const m=ring.clone();m.visible=false;scene.add(m);return m});
  function borders(){
    links.length=0;routes.replaceChildren();arches.forEach(m=>m.visible=false);
    const u=index<0?3:zones[index].unit;
    routes.hidden=!u;if(!u)return;
    for(const [delta,title,dx,dz] of [[9,'북',0,-1],[1,'동',1,0],[-9,'남',0,1],[-1,'서',-1,0]]){
      const v=u+delta,j=zones.findIndex(z=>z.unit===v);
      if((j<0&&v!==3)||Math.abs(u%9-v%9)>1)continue;
      const x=(u===3?3072:X)+512+dx*502,z=-512+dz*502;
      const m=arches[links.length];m.visible=true;m.rotation.y=dx?Math.PI/2:0;
      m.position.set(x,world.ground(x,z)+1.6,z);
      links.push({x,z,dx,dz,name:'필드 '+v,passage:true,to:j});
      routes.add(new Option(title+' · '+(v===3?'시작 마을':'필드 '+v),v));
    }
  }
  function cross(link){
    if(!link||!canEnter())return;
    const {to,dx,dz}=link;
    const fromField=index<0;
    change(to,{x:512-dx*488,z:-512-dz*488});
    if(fromField){origin.z=-996;origin.y=world.ground(origin.x,origin.z)??origin.y;}
  }
  function show(){
    label.textContent='던전 '+zones[index].mid+' · '+(kills>=3?'토벌 완료':kills+'/3');
    aim.textContent=kills>=3?'다음 포탈':'토벌 이동';
  }
  function change(next,arrival){
    if(next<0&&index<0)return;
    if(index<0)origin=pos.clone();
    reset(next<0?null:origin);
    if(tile){
      world.terrain=world.terrain.filter(t=>t!==tile);
      scene.remove(tile.scene);tile.scene.geometry.dispose();tile.scene.material.dispose();tile=null;
    }
    index=next;kills=0;bar.hidden=true;ring.visible=false;
    world.records=field;
    if(next<0){pos.copy(origin);if(arrival)world.place(player.root,3072+arrival.x,arrival.z);borders();reset(null);world.updateActors(pos,null);return}
    const z=zones[next];tile=terrain(z);world.terrain.push(tile);scene.add(tile.scene);
    world.records=z.mobs.map(([id,x,v,name,level,xp])=>({id:'exp-'+id,x:X+x,z:v,name:name||'수호병',level,xp,hostile:true,max:38+level*7,species:'expedition',variant:id%3}));
    world.place(player.root,X+(arrival??z).x,(arrival??z).z);reset(origin);world.updateActors(pos,null);
    borders();
    if(z.unit){bar.hidden=false;label.textContent="필드 "+z.unit+" · ";aim.textContent="포탈 이동";return}
    exit={x:X+(z.x>512?10:1014),z:z.z,name:'다음 포탈',passage:true};
    ring.position.set(exit.x,world.ground(exit.x,exit.z)+1.6,exit.z);ring.rotation.y=Math.PI/2;
    bar.hidden=false;show();notify('원정 시작 · 몬스터 3마리 처치');
  }
  function advance(goal){if(goal?.to!==undefined){cross(goal);return}if(index>=0&&kills>=3&&canEnter())change(zones[index+1]?.mid?index+1:-1)}
  aim.onclick=()=>{
    if(!canEnter())return;
    if(zones[index]?.unit){travel(links[routes.selectedIndex]);return}
    if(kills>=3){travel(exit);return}
    const dist=m=>Math.hypot(m.x-pos.x,m.z-pos.z);
    const m=world.records.filter(r=>!r.defeated).sort((a,b)=>dist(a)-dist(b))[0];
    if(m)travel(m);else notify('몬스터가 다시 나타날 때까지 기다려 주세요');
  };
  back.onclick=()=>change(-1);
  enter.onclick=()=>{if(canEnter()){dialog.close();change(list.selectedIndex)}};
  fetch('./public/expeditions-v2.json?v=gates1').then(r=>r.json()).then(data=>{
    zones=data;borders();
    for(const z of zones)list.add(new Option(z.unit?'필드 '+z.unit+' · '+z.mobs.length+'곳':'던전 '+z.mid+' · Lv.'+z.mobs[0][4]+' '+z.mobs[0][3],z.mid));
    enter.disabled=!zones.length;
  }).catch(()=>enter.textContent='원정 로드 실패');
  return {get active(){return index>=0},leave:()=>change(-1),advance,
    kill(){if(zones[index]?.mid&&kills<3){kills++;show();if(kills===3){ring.visible=true;notify('토벌 완료 · 다음 포탈 개방')}}},
    tick(){for(const l of links)if(Math.hypot(pos.x-l.x,pos.z-l.z)<2.6){cross(l);return}if(index>=0&&kills>=3&&Math.hypot(pos.x-exit.x,pos.z-exit.z)<2.5)advance()}};
}
