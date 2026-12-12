import * as T from 'three';
import {backendBase, sessionCredential} from './backend-client.js?v=multi1';

export function capital(playerId, complete, onRank, prepare) {
  const map=document.querySelector('#field-dialog');
  const dialog=document.createElement('dialog');
  dialog.id='crown-city';
  document.body.append(dialog);
  dialog.innerHTML=`<style>
  #crown-city{width:100vw;height:100dvh;max-width:none;max-height:none;border:0;padding:0;background:#193446;color:#fff5cf;font:14px system-ui;overflow:hidden}
  #crown-city[open]{display:flex} #crown-city canvas{width:63%;height:100%;touch-action:none}
  #crown-city aside{flex:1;overflow:auto;padding:12px;background:linear-gradient(#173447,#091920);border-left:2px solid #d6b97b}
  #crown-city button,#crown-city input,#crown-enter{font:inherit;min-height:42px;margin:2px;border:1px solid #b59c62;border-radius:6px;background:#214457;color:#ffedc5;padding:6px 10px;max-width:95%}
  #crown-city button.active,#crown-enter{background:#814737;color:white} #crown-city p{line-height:1.5;margin:7px 0}#crown-city nav{display:flex;flex-wrap:wrap}#crown-city strong{color:#ffd586}#crown-city header{position:absolute;top:10px;left:12px;background:#102437dd;border-radius:8px;padding:6px 12px}
  </style><header>아르덴 왕성 · 광장을 터치해 이동</header><aside><button id="back-field">필드 복귀</button><button id="refresh-city">새로고침</button><p id="reserve"></p><strong></strong><nav></nav><section></section><p role="status"></p></aside>`;
  const find=s=>dialog.querySelector(s);
  const entry=document.createElement('button');
  entry.id='crown-enter';entry.textContent='수도 · 아르덴 왕성';
  map.prepend(entry);
  let hero, busy=false, district='', scene;
  const places={gate:['경비대장',0,5],forge:['강화소',-6,1],vault:['길드 창고',6,1],auction:['경매장',-6,-5],sell:['거래소',6,-5],keep:['왕궁',0,-8]};
  const route=['gate','forge','keep','gate'];
  const missions=['성문에서 출정 명령 수령','강화소에서 왕실 각인 수령','각인 강화 후 왕궁에서 봉인 조사','경비대장에게 공성 위협 보고','수도 방위 준비 완료'];
  function button(parent,label,click){
    const b=document.createElement('button'); b.textContent=label; b.onclick=click; parent.append(b); return b;
  }
  async function request(action='view',data={}){
    if(busy)return;
    busy=true;
    const status=find('[role=status]');status.textContent='왕실 장부 확인 중…';
    try{
      const credential=sessionCredential();
      const res=await fetch(new URL('api/character/crown',backendBase()),{method:'POST',headers:{Authorization:credential.authorization,'Content-Type':'application/json'},body:JSON.stringify({playerId,action,version:hero?.version,...data}),signal:AbortSignal.timeout(9000)});
      const result=await res.json();
      if(!res.ok)throw Error(result.error || '저장 후 새로고침하세요');
      hero=result; onRank(hero.rank); render();status.textContent=action==='view'?'':'처리 완료';
    }catch(error){status.textContent=error.message+' · 새로고침으로 저장 상태 확인'}
    finally{busy=false}
  }
  function visit(id){district=id;scene.move(...places[id].slice(1));render()}
  function render(){
    const nav=find('nav'), area=find('section');nav.replaceChildren();area.replaceChildren();
    for(const [id,[name]] of Object.entries(places))button(nav,name,()=>visit(id)).classList.toggle('active',district===id);
    function line(text){const p=document.createElement('p');p.textContent=text;area.append(p)}
    if(district==='keep')line('봉인된 공성 보스 · 흑철군주 바르칸과 근위대는 공성전 개시를 기다리고 있다.');
    if(!hero)return;
    find('#reserve').textContent='왕실 주화 '+hero.coins+' · 강화석 '+hero.stones+' · 각인 +'+hero.rank;
    find('strong').textContent=complete()?missions[hero.step]:'황혼의 폭군 임무 완료 후 수도 임무 개방';
    if(complete() && route[hero.step]===district)button(area,'임무 보고 · 주화 100 + 강화석 2',()=>request('report',{id:district}));
    if(district==='forge'){
      line('무기 각인 · 모든 공격 +'+hero.rank*3+' · 최대 +10');
      if(hero.rank<10)button(area,'강화 · 주화 '+20*(hero.rank+1)+' / 강화석 1',()=>request('forge'));
    }
    if(district==='vault'){
      if(!hero.guild)return line('길드 가입 후 이용할 수 있습니다.');
      line(hero.guild);
      if(!hero.member){const code=document.createElement('input');code.placeholder='창고 초대 코드';area.append(code);button(area,'참여',()=>request('join',{code:code.value.trim()}));return}
      line('공동 강화석 '+hero.stock+'개');
      button(area,'1개 입고',()=>request('deposit'));button(area,'1개 출고',()=>request('withdraw'));
      if(hero.code)button(area,'초대 코드 복사',()=>navigator.clipboard.writeText(hero.code).then(()=>line('복사 완료')).catch(()=>line(hero.code)));
    }
    if(['auction','sell'].includes(district)){
      const auction=district==='auction';line('강화석 1개 · '+(auction?'10분 경매, 입찰 시 주화 예치':'즉시 판매'));
      const price=document.createElement('input');price.type='number';price.min=1;price.value=10;price.style.width='72px';area.append(price);
      button(area,'등록',()=>request(district,{price:Number(price.value)}));
      for(const lot of hero.lots.filter(l=>!!l.end===auction)){
        const amount=lot.price+(lot.bids?1:0);
        line('강화석 · '+lot.price+' 주화 '+(auction?new Date(lot.end).toLocaleTimeString()+' 마감':''));
        if(lot.own && lot.bids)line('입찰 진행 중');
        else if(lot.leading)line('최고 입찰 중');
        else button(area,lot.own?'등록 취소':(auction?'입찰 ':'구매 ')+amount,()=>request(lot.own?'cancel':auction?'bid':'buy',{id:lot.id,price:amount}));
      }
    }
  }
  entry.onclick=()=>{
    prepare();map.close();dialog.showModal();
    scene ??= buildCity(dialog,places,visit);
    scene.start(); visit('gate');request();
  };
  find('#back-field').onclick=()=>dialog.close();find('#refresh-city').onclick=()=>request();
  dialog.onclose=()=>scene?.stop();
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  if(complete())request();
}

function buildCity(dialog,places,visit){
  const renderer=new T.WebGLRenderer({antialias:true});
  const canvas=renderer.domElement;dialog.prepend(canvas);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,1,.1,180);
  scene.background=new T.Color(0xffdbaa); scene.fog=new T.Fog(0xffddbf,38,73);
  scene.add(new T.HemisphereLight(0xfff4e1,0x9289ac,1.8));
  const sun=new T.DirectionalLight(0xffdfaa,2.3);sun.position.set(-9,14,7);scene.add(sun);
  const stone=0xc8b6a1,roof=0x254361,gold=0xe6a945,red=0x852644;
  const cube=new T.BoxGeometry(), materials=new Map();
  function shape(parent,geo,color,x,y,z,w,h,d){
    if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color}));
    const mesh=new T.Mesh(geo,materials.get(color));mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
  }
  const block=(...args)=>shape(scene,cube,...args);
  block(0x78816a,0,-.3,0,90,.5,90);
  block(0x948e86,0,0,0,19,.1,26);
  block(red,0,.06,0,3,.03,25);
  for(const side of [-1,1]){
    block(gold,side*1.43,.09,0,.07,.025,25);
    block(stone,side*13,2,0,1,4,32);
    for(let i=-14;i<=14;i+=2)block(stone,side*13,4.4,i,1,.9,1);
    for(const z of [-12,-5,1,9]){
      const x=side*10;
      block(stone,x,2,z,4,4,4);
      shape(scene,new T.ConeGeometry(1,1,4),roof,x,5.1,z,3.6,2.6,3.6).rotation.y=Math.PI/4;
      block(0x50342c,x-side*2.02,1,z,.1,2,1.3);
      block(gold,x-side*2.3,2.3,z,.9,.2,2.6);
    }
  }
  block(stone,0,4,-15,26,8,4);block(0x352938,0,2.6,-12.9,4,5.2,.3);
  for(const x of [-11,-5,0,5,11]){
    const height=x===0?15:10;
    shape(scene,new T.CylinderGeometry(1,1,1,12),stone,x,height/2,-16,2.2,height,2.2);
    shape(scene,new T.ConeGeometry(1,1,12),roof,x,height+2.6,-16,2.7,5.4,2.7);
    block(gold,x,height+5.7,-16,.12,2,.12);block(red,x+.85,height+6,-16,1.6,.8,.1);
    if(x)block(red,x,5.4,-12.8,1.4,4,.12);
  }
  function knight(x,z,color,size=1){
    const group=new T.Group();scene.add(group);group.position.set(x,.1,z);group.scale.setScalar(size);
    const part=(c,a,b,w,h,depth)=>shape(group,cube,c,a,b,0,w,h,depth);
    for(const sign of [-1,1]){part(roof,sign*.15,.27,.21,.54,.29);part(gold,sign*.37,1.08,.27,.28,.48)}
    part(color,0,.84,.6,.74,.45);part(roof,0,1.44,.46,.48,.46);part(gold,0,1.44,.5,.075,.49);part(red,0,1.78,.14,.24,.42);
    part(color,0,.76,.75,1.24,.08).position.z=-.27;
    return group;
  }
  for(const x of [-3,3])for(const z of [-9,6])knight(x,z,roof);
  const boss=knight(0,-11,0x512046,2.5);
  const hero=knight(0,7,0x187d80);hero.rotation.y=Math.PI;
  const target=hero.position.clone(), labels=[];
  for(const [id,[name,x,z]] of Object.entries(places)){
    if(id!=='keep')knight(x,z-1.2,id==='gate'?red:0x486876);
    const label=document.createElement('button');label.textContent=name;label.style.cssText='position:absolute;transform:translate(-50%,-50%);min-height:28px;padding:3px 7px;font-size:12px';
    label.onclick=()=>visit(id);dialog.append(label);labels.push({label,pos:new T.Vector3(x,2.3,z-1.2)});
  }
  const ray=new T.Raycaster(),floor=new T.Plane(new T.Vector3(0,1,0),-.1);
  canvas.onpointerdown=e=>{
    const b=canvas.getBoundingClientRect();ray.setFromCamera({x:2*(e.clientX-b.left)/b.width-1,y:1-2*(e.clientY-b.top)/b.height},camera);
    if(ray.ray.intersectPlane(floor,target))target.clamp(new T.Vector3(-7,.1,-8),new T.Vector3(7,.1,9));
  };
  let last=0;
  function draw(time){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    if(canvas.width!==w || canvas.height!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
    const dt=Math.min(.06,(time-last)/1000);last=time;
    hero.position.lerp(target,Math.min(1,dt*5));boss.rotation.y=Math.sin(time*.001)*.14;
    camera.position.set(hero.position.x*.55,10,hero.position.z*.6+16);camera.lookAt(0,2,hero.position.z*.55-3);
    renderer.render(scene,camera);
    for(const {label,pos} of labels){const p=pos.clone().project(camera);label.hidden=Math.abs(p.x)>.87 || Math.abs(p.y)>.88;label.style.left=(1+p.x)*w/2+'px';label.style.top=(1-p.y)*h/2+'px'}
  }
  return {move(x,z){target.set(x,.1,z)},start(){renderer.setAnimationLoop(draw)},stop(){renderer.setAnimationLoop(null)}};
}
