import { vanity } from './frontier-vanity.js?v=companions1';
import { actorMaterial } from './village-render.js?v=accounts1';
import * as THREE from 'three';
import { loadModel, rig } from './village-world.js?v=companions1';
import { rewardItem } from './frontier-quests.js?v=companions1';

const directory = 'public/quality/equipment/';

const defaults = [[9601,9602],[9601,9605],[701],[9604],[9604],[9604]];
const visuals = {
  9601: ['sword',124,.30], 9605: ['dagger-left',126,.47],
  701: ['small-bow',126,1], 703: ['hunting-bow',126,1], 9604: ['cane',124,.43], 501: ['axe',124,.42],
};
const slotNames = ['주무기','보조 무기','원거리 무기','머리','망토','상의','하의','신발','장갑'];
const icons = ['⚔','🛡','🏹','◈','◐','🛡','◇','♟','✋'];
let inventory;

function quiver() {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({color:0x875232, roughness:.72});
  const metal = new THREE.MeshStandardMaterial({color:0xc5a66d, metalness:.4, roughness:.42});
  const cord = new THREE.MeshStandardMaterial({color:0xe0c7a0});
  function add(geometry, material, x=0, y=0) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,0);
    group.add(mesh);
  }
  add(new THREE.CylinderGeometry(.08,.06,.53,10),wood);
  add(new THREE.CylinderGeometry(.086,.086,.034,10),metal,0,.235);
  for (const x of [-.04,0,.04]) {
    add(new THREE.CylinderGeometry(.007,.007,.28,5),wood,x,.32);
    add(new THREE.BoxGeometry(.024,.062,.017),cord,x,.43);
  }
  for (const material of [wood,metal,cord]) if (!group.children.some(mesh=>mesh.material===material)) material.dispose();
  return group;
}

function allowedWeapon(job, id) {
  if (id===9603 || id===701 || id===703) return job===2;
  if (id===9601) return job===0 || job===1;
  if (id===9602 || id===501) return job===0;
  if (id===9605) return job===1;
  if (id===9604) return job>=3 && job<=5;
  return true;
}

export async function loadEquipment(job, worn = defaults[job]) {
  const currentBow=worn.includes(703)?703:701;
  const normalized=worn.map(id=>job===2 && id===9603 ? currentBow : id);
  const bow=job===2 && normalized.some(id=>id===701 || id===703);
  const parts=[...new Set(normalized)].filter(id=>visuals[id] && allowedWeapon(job,id))
    .map(id => job === 1 && id === 9601 ? ['dagger-right',124,.47] : visuals[id]);
  if (bow) parts.push(['archer-quiver',6,1]);
  const results = await Promise.allSettled(parts.map(async ([name,bone,scale]) => ({
    name,bone,scale,gltf:name.startsWith('archer-') ? null : await loadModel(directory + name + '.glb'),
  })));
  return results.flatMap(result => {
    if (result.status === 'fulfilled') return [result.value];
    console.warn('Equipment visual unavailable',result.reason);
    return [];
  });
}

export function attachEquipment(actor, equipment) {
  actor.currentEquipment=equipment;
  for (const model of actor.equipment ?? []) {
    model.removeFromParent();
    for(const material of model.userData.finishMaterials ?? [])material.dispose();
    if (model.name.startsWith('equipment-archer-')) {
      const materials = new Set();
      model.traverse(part => { if (part.isMesh) { part.geometry.dispose(); materials.add(part.material); } });
      for (const material of materials) material.dispose();
    }
  }
  actor.equipment = [];
  let body;
  actor.visual.traverse(part => {
    if (part.name.endsWith('_1087953')) part.visible = false;
    if (!part.isSkinnedMesh || !part.visible || !part.skeleton.bones[126]?.isBone) return;
    if (!body || part.geometry.attributes.position.count > body.geometry.attributes.position.count) body = part;
  });
  if (!body) return;
  for (const {name,bone,scale,gltf} of equipment) {
    const model = gltf ? gltf.scene.clone() : quiver();
    model.name = 'equipment-' + name;
    model.scale.setScalar(scale);
    if (name === 'archer-quiver') { model.position.set(0,.11,.22); model.rotation.z = -.65; }
    const materials=new Map();
    const finish=source=>{
      if(!materials.has(source))materials.set(source,actorMaterial(source,null,actor.flash));
      return materials.get(source);
    };
    model.traverse(part=>{
      if(!part.isMesh)return;
      part.castShadow=true;
      if(gltf)part.material=Array.isArray(part.material)?part.material.map(finish):finish(part.material);
    });
    model.userData.finishMaterials=[...materials.values()];
    body.skeleton.bones[bone].add(model);
    actor.equipment.push(model);
  }
  actor.vanity?.refreshWeapon();
}

export function mountPreview(host, profile, model) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 20);
  camera.position.set(0,1.23,4.35);
  camera.lookAt(0,.98,0);
  const renderer = new THREE.WebGLRenderer({alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.prepend(renderer.domElement);
  const key = new THREE.DirectionalLight(0xffeed1,2.7);
  key.position.set(-3,4,5);
  scene.add(key,new THREE.HemisphereLight(0xf1f9ff,0x615765,2.2));
  const actor = rig(model,1.85,profile.job.color);
  scene.add(actor.root);
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect=host.clientWidth/host.clientHeight;
    camera.position.z=Math.max(4.35,3.25/camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth,host.clientHeight,false);
  });
  resize.observe(host);
  const canvas=renderer.domElement;
  let pointer, lastX, frame, previous=0;
  canvas.onpointerdown=event=>{
    if (pointer!==undefined || event.button!==0) return;
    pointer=event.pointerId;
    lastX=event.clientX;
    canvas.setPointerCapture(pointer);
  };
  canvas.onpointermove=event=>{
    if (event.pointerId!==pointer) return;
    actor.root.rotation.y+=(event.clientX-lastX)*.013;
    lastX=event.clientX;
  };
  canvas.onlostpointercapture=()=>{pointer=undefined;};
  host.onkeydown=event=>{
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    actor.root.rotation.y+=event.key==='ArrowLeft' ? -.24 : .24;
  };
  return {
    actor,
    animate(onFrame) {
      function draw(now) {
        const dt=previous ? Math.min(.05,(now-previous)/1000) : 0;
        actor.motion.update(dt,0,actor.vanity?.mountedPreview?1.24:0);
        actor.vanity?.update(dt,now,0);
        previous=now;
        onFrame();
        renderer.render(scene,camera);
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      host.onkeydown=null;
      actor.vanity?.dispose();
      actor.vanity=null;
      attachEquipment(actor,[]);
      actor.mixer.stopAllAction();
      actor.visual.traverse(part=>{ if (part.material?.userData.profileTint) part.material.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

const namedSlots = [...slotNames,'목걸이','왼손 반지','오른손 반지','왼쪽 귀걸이','오른쪽 귀걸이'];
const slotGlyphs = [...icons,'♢','◉','◉','◇','◇'];
const slotOrder = [[3,5,8,7,6,4],[0,1,2,9,10,11,12,13]];

function statText(item) {
  return [
    item.level && '필요 레벨 '+item.level,
    item.maxAttack && '공격 '+item.minAttack+'–'+item.maxAttack,
    item.maxMagic && '마법 공격 '+item.minMagic+'–'+item.maxMagic,
    item.defense && '방어 '+item.defense,
    item.magicDefense && '마법 방어 '+item.magicDefense,
    item.block && '방패 방어 '+item.block+'%',
    item.durability && '내구도 '+item.durability,
  ].filter(Boolean).join(' · ');
}

export async function showInventory(profile, actor, model, vitals, savedItems, onChange, onTradeReady) {
  const dialog=document.getElementById('inventory');
  const host=document.getElementById('inventory-preview');
  const bag=document.getElementById('inventory-items');
  const note=document.getElementById('inventory-note');
  const detail=document.getElementById('inventory-detail');
  const action=document.getElementById('inventory-action');
  const controls=[document.getElementById('inventory-left'),document.getElementById('inventory-right')];
  const stats=document.getElementById('inventory-vitals');
  const {job}=profile;
  let preview, current, equipment=[], revision=0;
  note.textContent='시작 장비 불러오는 중';
  try {
    inventory ??= fetch(new URL(directory+'starter.json?v=native1',import.meta.url)).then(response=>{
      if (!response.ok) throw new Error('Inventory HTTP '+response.status);
      return response.json();
    });
    const defaults=(await inventory)[job.id];
    const items=defaults.map(original=>{
      const item=job.id===2 && original.id===9603 ? {...original,id:701,name:'작은 활',description:'Small bow',level:1,durability:1800,minAttack:23,maxAttack:25,iconUrl:'public/icons/bow.webp'} : {...original};
      if (job.id===2 && item.id===8402) Object.assign(item,{id:8401,name:'화살',description:'Arrow'});
      if (item.id===501) Object.assign(item,rewardItem(501,job.id));
      item.equipped=item.bag===254 && allowedWeapon(job.id,item.id);
      return item;
    });
    if(savedItems) {
      const oldArcherId={9603:701,8402:8401};
      const byId=new Map(savedItems.map(item=>[job.id===2 ? oldArcherId[item.id]??item.id : item.id,item]));
      for(const item of items) {
        const saved=byId.get(item.id);
        if(saved) {
          item.count=saved.count;
          item.equipped=Boolean(saved.equipped && allowedWeapon(job.id,item.id) && (item.bag===254 || item.gear));
        }
      }
      for(const saved of byId.values()){
        if(!saved.count || items.some(i=>i.id===saved.id)) continue;
        const item=rewardItem(saved.id,job.id);
        if(item) items.push({...item,count:saved.count,equipped:Boolean(item.gear&&saved.equipped)});
      }
    }
    const snapshot=()=>items.map(({id,count,equipped})=>({id,count,equipped:Boolean(equipped)}));
    note.textContent='';
    const gear=item=>Boolean(item&&(item.bag===254||item.gear));
    const equippedVisuals=()=>items.filter(i=>i.equipped).map(i=>i.visual??i.id);
    const bySlot=i=>items.find(item=>item.equipped&&item.slot===i);
    const updateStats=()=>{
      const {hp,mp}=vitals();
      const worn=items.filter(item=>item.equipped);
      const total=key=>worn.reduce((sum,item)=>sum+(item[key]||0),0);
      const values=[
        total('minAttack')+'–'+total('maxAttack'), total('defense'),
        Math.ceil(hp)+' / '+profile.maxHp, Math.floor(mp)+' / '+profile.maxMp,
      ];
      for (let i=0;i<values.length;i++) if(stats.children[i].lastChild.textContent!==String(values[i])) stats.children[i].lastChild.textContent=values[i];
    };
    function select(item) {
      current=item;
      detail.replaceChildren();
      action.hidden=!gear(item)&&!item?.use;
      if (!item) {
        detail.textContent='아이템을 선택하세요.';
        return;
      }
      const title=document.createElement('strong');
      title.textContent=item.name;
      const body=document.createElement('small');
      body.textContent=[item.description,statText(item)||'수량 '+item.count].filter(Boolean).join(' · ');
      detail.append(title,body);
      action.disabled=!item.use && !allowedWeapon(job.id,item.visual??item.id);
      action.textContent=action.disabled?'직업 제한':item.use?'사용':item.equipped?'장착 해제':'장착';
      action.dataset.item=String(item.id);
    }
    async function toggle(item) {
      if(item?.use){
      if(item.use==='mount'){
        document.dispatchEvent(new CustomEvent('frontier-register',{detail:item.id}));return;
      }
      if(item.use==='potion'||item.use==='mana'){
        document.dispatchEvent(new CustomEvent('frontier-potion',{detail:item.id}));return;
      }
        if(item.use==='book'&&items.some(i=>i.id===910009)) return;
        item.count--;
        if(!item.count){items.splice(items.indexOf(item),1);current=null;}
        if(item.use==='box') addLoot({...rewardItem(910008,job.id),count:1});
        if(item.use==='book') addLoot({...rewardItem(910009,job.id),count:1});
        render();
        onChange(snapshot());

        return;
      }
      if (!gear(item) || !allowedWeapon(job.id,item.visual??item.id)) return;
      if (!item.equipped) {
        const previous=bySlot(item.slot);
        if (previous) previous.equipped=false;
        item.equipped=true;
      } else item.equipped=false;
      render();
      onChange(snapshot());
      action.focus();
      const ticket=++revision;
      const worn=equippedVisuals();
      const next=await loadEquipment(job.id,worn);
      if(ticket!==revision) return;
      actor.networkGear=worn;
      equipment=next;
      attachEquipment(actor,equipment);
      if(preview) attachEquipment(preview.actor,equipment);
    }
    function tile(item, slot) {
      const button=document.createElement('button');
      button.type='button';
      button.className='equipment-tile';
      if (!item) {
        button.disabled=true;
        button.textContent=slotGlyphs[slot]||'';
        button.title=namedSlots[slot]||'빈 가방 칸';
        return button;
      }
      const label=document.createElement('img');
      label.className='item-art';
      label.alt='';
      label.draggable=false;
      const fallback=new URL('public/icons/generic.svg',import.meta.url).href;
      label.src=item.iconUrl ? new URL(item.iconUrl,import.meta.url).href : fallback;
      label.addEventListener('error',()=>{label.src=fallback;},{once:true});
      const count=document.createElement('small');
      count.textContent=item.count>1 ? item.count : '';
      button.append(label,count);
      button.dataset.item=String(item.id);
      button.title=[item.name,statText(item)].filter(Boolean).join('\n');
      button.setAttribute('aria-label',item.name);
      button.onclick=()=>select(item);
      button.ondblclick=()=>toggle(item);
      return button;
    }
    function render() {
      for(let side=0;side<controls.length;side++) {
        controls[side].replaceChildren(...slotOrder[side].map(i=>tile(bySlot(i),i)));
      }
      const stored=items.filter(item=>!item.equipped&&!item.internal);
      const cells=Array.from({length:Math.max(36,stored.length)},(_,i)=>tile(stored[i]));
      bag.replaceChildren(...cells);
      select(current);
      updateStats();
    }
    function openPreview() {
      if(preview || !dialog.open) return;
      try {
        preview=mountPreview(host,profile,model);
        attachEquipment(preview.actor,equipment);
        vanity(preview.actor,actor.wearing??{},null,true);
        preview.animate(updateStats);
      } catch(error) {
        host.textContent='3D 미리보기를 열 수 없습니다.';
        console.warn(error);
      }
    }
    dialog.addEventListener('close',()=>{
      preview?.dispose();
      preview=null;
    });
    const dialogObserver=new MutationObserver(openPreview);
    dialogObserver.observe(dialog,{attributes:true,attributeFilter:['open']});
    action.onclick=()=>toggle(current);
    function addLoot(loot){
      const stack=items.find(item=>item.id===loot.id);
      if(stack) stack.count+=loot.count;
      else items.push({...loot,equipped:false});
    }
    onTradeReady?.((id,delta,settle)=>{
      const definition=rewardItem(id,job.id);
      const stack=items.find(item=>item.id===id);
      if (!definition || !Number.isSafeInteger(delta)||!delta) return false;
      if (delta<0 && (!stack?.count || stack.count < -delta || stack.equipped)) return false;
      if (delta>0) addLoot({...definition,count:delta});
      else if ((stack.count+=delta)===0) {
        items.splice(items.indexOf(stack),1);
        if (current===stack) current=null;
      }
      settle();render();select(current);onChange(snapshot());return true;
    },()=>items);
    document.addEventListener('frontier-loot',event=>{
      for(const loot of event.detail) addLoot(loot);
      render();
      onChange(snapshot());
    });
    render();
    openPreview();
    const worn=equippedVisuals();
    const initial=await loadEquipment(job.id,worn);
    if (!revision) {
      actor.networkGear=worn;
      equipment=initial;
      attachEquipment(actor,equipment);
      if(preview) attachEquipment(preview.actor,equipment);
    }
    return snapshot();
  } catch(error) {
    inventory=null;
    note.textContent='시작 장비 데이터를 불러오지 못했습니다.';
    console.warn(error);
    return savedItems;
  }
}
