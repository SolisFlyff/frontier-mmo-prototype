import { rig, loadModel } from './village-world.js?v=hunt3';
import * as T from 'three';
import {backendBase, sessionCredential} from './backend-client.js?v=multi1';

export function capital(playerId, complete, onRank, prepare, model) {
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
  </style><header>케테르 왕성 · 광장을 터치해 이동</header><aside><button id="back-field">필드 복귀</button><button id="refresh-city">새로고침</button><p id="reserve"></p><strong></strong><nav></nav><section></section><p role="status"></p></aside>`;
  const find=s=>dialog.querySelector(s);
  const entry=document.createElement('button');
  entry.id='crown-enter';entry.textContent='수도 · 케테르 왕성';
  map.prepend(entry);
  let hero, busy=false, district='', scene;
  const places={
    gate:['경비대장',1469,4509,112], forge:['강화소',1587,4304,112],
    vault:['길드 창고',1545,4305,112], auction:['경매장',1587,4336,108],
    sell:['거래소',1550,4278,111], keep:['왕궁',1076,4509,157]
  };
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
    scene ??= buildCity(dialog,places,visit,model);
    scene.start(); visit('gate');request();
  };
  find('#back-field').onclick=()=>dialog.close();find('#refresh-city').onclick=()=>request();
  dialog.onclose=()=>scene?.stop();
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  if(complete())request();
}

function buildCity(dialog,places,visit,model){
  const renderer=new T.WebGLRenderer({antialias:true});
  const canvas=renderer.domElement;
  dialog.prepend(canvas);
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(53,1,.2,360);
  scene.background=new T.Color(0xbddbea);
  scene.fog=new T.Fog(0xc5dce5,60,235);
  scene.add(new T.HemisphereLight(0xfff5e8,0xc0bac7,1.65));
  const sun=new T.DirectionalLight(0xffedd1,1.7);
  sun.position.set(-9,14,7);
  scene.add(sun);
  const actors=[],labels=[],target=new T.Vector3();
  let hero,ground,loaded=false,last=0,heading=0;
  const header=dialog.querySelector('header');
  const ray=new T.Raycaster();
  function person(source,height,x,y,z){
    const actor=rig(source,height);
    actor.root.position.set(x,y,-z);
    actors.push(actor);
    scene.add(actor.root);
    return actor;
  }
  function move(x,z,y){
    heading=x<1200?Math.PI/2:0;
    target.set(x+Math.sin(heading)*4,y,-z+Math.cos(heading)*4);
    if(hero)hero.root.position.copy(target);
  }
  function labelAt(text,x,y,z,click){
    const label=document.createElement('button');
    label.textContent=text;
    label.hidden=true;
    label.style.cssText='position:absolute;transform:translate(-50%,-50%);min-height:28px;padding:3px 7px;font-size:12px';
    label.onclick=click;
    dialog.append(label);
    labels.push({label,pos:new T.Vector3(x,y,-z)});
  }
  async function load(){
    header.textContent='케테르 · 지형과 건물 불러오는 중…';
    const [land,town,palace,guard,merchant,beast]=await Promise.all([
      ...['terrain','town','palace'].map(name=>loadModel('public/keter/'+name+'.glb')),
      ...['Character_1087338','Character_1087340','Monster_1008523'].map(name=>loadModel('public/quality/actors/'+name+'.glb'))
    ]);
    ground=land.scene;
    scene.add(ground,town.scene,palace.scene);
    for(const [id,[name,x,z,y]] of Object.entries(places)){
      person(id==='gate'||id==='keep'?guard:merchant,1.85,x,y,z).root.rotation.y=x<1200?Math.PI/2:0;
      labelAt(name,x,y+2.5,z,()=>visit(id));
    }
    person(guard,1.9,1474,112,4502);
    person(guard,1.9,1631,112,4501);
    person(guard,1.9,1540,112,4300);
    person(beast,4.3,1082,156,4505);
    labelAt('봉인된 바르칸',1082,161,4505,()=>visit('keep'));
    hero=person(model,1.85,0,0,0);
    hero.root.position.copy(target);
    loaded=true;
    header.textContent='케테르 · 터치 이동 / 드래그 회전';
  }
  let drag;
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,heading}};
  canvas.onpointermove=e=>{if(drag)heading=drag.heading+(e.clientX-drag.x)*.009};
  canvas.onpointercancel=()=>{drag=null};
  canvas.onpointerup=e=>{
    const start=drag;drag=null;
    if(!loaded||!start||Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)return;
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
    const hit=ray.intersectObject(scene,true).find(item=>item.object.isMesh && !item.object.isSkinnedMesh);
    if(hit && hit.point.distanceTo(hero.root.position)<36 && Math.abs(hit.point.y-hero.root.position.y)<4)target.copy(hit.point);
  };
  function draw(time){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!loaded||!w||!h)return;
    if(canvas.width!==w || canvas.height!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
    const dt=Math.min(.06,(time-last)/1000);last=time;
    const p=hero.root.position,dist=p.distanceTo(target);
    if(dist>.05){hero.root.lookAt(target.x,p.y,target.z);p.lerp(target,Math.min(1,dt*6/dist))}
    else hero.root.rotation.y=heading+Math.PI;
    hero.motion.play(dist>.05?'run':'idle');
    for(const actor of actors)actor.motion.update(dt,actor===hero&&dist>.05?6:0);
    camera.position.set(p.x+Math.sin(heading)*8,p.y+4.1,p.z+Math.cos(heading)*8);
    camera.lookAt(p.x,p.y+1.45,p.z);
    renderer.render(scene,camera);
    canvas.dataset.ready='true';
    for(const {label,pos} of labels){
      const screen=pos.clone().project(camera);
      label.hidden=pos.distanceTo(p)>28||Math.abs(screen.x)>.82||Math.abs(screen.y)>.85||Math.abs(screen.z)>1;
      label.style.left=(1+screen.x)*w/2+'px';label.style.top=(1-screen.y)*h/2+'px';
    }
  }
  let pending;
  return {move,start(){
    pending ??=load().catch(error=>{header.textContent='케테르 로딩 실패 · 다시 입장하세요';console.error(error);pending=null});
    renderer.setAnimationLoop(draw);
  },stop(){renderer.setAnimationLoop(null)}};
}
