import * as THREE from 'three';
import { loadModel } from './village-world.js?v=play1';

const directory = 'public/quality/equipment/';
const defaults = [[9601,9602],[9601,9605],[9603],[9604],[9604],[9604]];
const visuals = {
  9601: ['sword',124,.30], 9605: ['dagger-left',126,.47],
  9603: ['archer-bow',126,1], 9604: ['cane',124,.43], 501: ['axe',124,.42],
};
const slotNames = ['주무기','보조 무기','원거리 무기','머리','망토','상의','하의','신발','장갑'];
const icons = ['⚔','🛡','🏹','◈','◐','🛡','◇','♟','✋'];
let inventory;

function accessory(name) {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({color:0x875232, roughness:.72});
  const metal = new THREE.MeshStandardMaterial({color:0xc5a66d, metalness:.4, roughness:.42});
  const cord = new THREE.MeshStandardMaterial({color:0xe0c7a0});
  function add(geometry, material, x=0, y=0) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,0);
    group.add(mesh);
  }
  const line = (points, radius, material) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    points.map(p => new THREE.Vector3(...p))),24,radius,6,false),material);
  if (name === 'archer-bow') {
    line([[-.57,.16],[-.43,.08],[-.24,.14],[0,0],[.24,.14],[.43,.08],[.57,.16]],.024,wood);
    line([[-.57,.16],[.57,.16]],.005,cord);
    line([[-.095,.034],[0,0],[.095,.034]],.029,metal);
  } else {
    add(new THREE.CylinderGeometry(.08,.06,.53,10),wood);
    add(new THREE.CylinderGeometry(.086,.086,.034,10),metal,0,.235);
    for (const x of [-.04,0,.04]) {
      add(new THREE.CylinderGeometry(.007,.007,.28,5),wood,x,.32);
      add(new THREE.BoxGeometry(.024,.062,.017),cord,x,.43);
    }
  }
  for (const material of [wood,metal,cord]) if (!group.children.some(mesh=>mesh.material===material)) material.dispose();
  return group;
}

export async function loadEquipment(job, worn = defaults[job]) {
  const bow = job === 2 && worn.includes(9603);
  const parts = worn.filter(id => visuals[id] && (bow ? id !== 9601 : id !== 9603))
    .map(id => job === 1 && id === 9601 && worn.includes(9605) ? ['dagger-right',124,.47] : visuals[id]);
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
  for (const model of actor.equipment ?? []) {
    model.removeFromParent();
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
    const model = gltf ? gltf.scene.clone() : accessory(name);
    model.name = 'equipment-' + name;
    model.scale.setScalar(scale);
    if (name === 'archer-quiver') { model.position.set(0,.11,.22); model.rotation.z = -.65; }
    model.traverse(part=>{ if (part.isMesh) part.castShadow=true; });
    body.skeleton.bones[bone].add(model);
    actor.equipment.push(model);
  }
}

export async function showInventory(job, actor) {
  const bag = document.getElementById('inventory-items');
  const slots = document.getElementById('inventory-slots');
  const note = document.getElementById('inventory-note');
  try {
    inventory ??= fetch(new URL(directory+'starter.json?v=play1',import.meta.url)).then(response=>{
      if (!response.ok) throw new Error('Inventory HTTP ' + response.status);
      return response.json();
    });
    const items = (await inventory)[job].map(item=>({...item,equipped:item.bag===254}));
    note.textContent = '장착 상태는 현재 플레이에 적용됩니다.';
    if (job===2) note.textContent += ' 훈련용 석궁 슬롯에는 웹용 활과 화살통 외형을 표시합니다.';
    let revision = 0;
    function render() {
      slots.replaceChildren(...slotNames.map((name, i)=>{
        const row=document.createElement('li');
        row.textContent=name + ' · ' + (items.find(item=>item.equipped&&item.slot===i)?.name ?? '비어 있음');
        return row;
      }));
      bag.replaceChildren(...items.map(item=>{
        const row=document.createElement('li');
        const icon=document.createElement('span');
        icon.className='item-icon';
        icon.setAttribute('aria-hidden','true');
        icon.textContent=item.bag===254 || item.gear ? icons[item.slot] : '▣';
        const text=document.createElement('div');
        const title=document.createElement('b');
        title.textContent=item.name + (item.count>1 ? ' ×'+item.count : '');
        const stats=document.createElement('small');
        stats.textContent=[item.equipped?'착용 중':'가방', item.level&&'레벨 '+item.level,
          item.maxAttack&&'공격 '+item.minAttack+'–'+item.maxAttack, item.maxMagic&&'마법 공격 '+item.minMagic+'–'+item.maxMagic,
          item.defense&&'방어 '+item.defense, item.magicDefense&&'마법 방어 '+item.magicDefense,
          item.block&&'방패 방어 '+item.block+'%', item.durability&&'내구도 '+item.durability].filter(Boolean).join(' · ');
        text.append(title,stats);
        row.append(icon,text);
        if (item.bag===254 || item.gear) {
          const action=document.createElement('button');
          action.type='button';
          action.dataset.item=String(item.id);
          action.textContent=item.equipped?'해제':'장착';
          action.setAttribute('aria-label',item.name+' '+action.textContent);
          action.onclick=async ()=>{
            const next=!item.equipped;
            if (next) for (const other of items) if (other.slot===item.slot) other.equipped=false;
            item.equipped=next;
            render();
            bag.querySelector('[data-item="'+item.id+'"]')?.focus();
            const ticket=++revision;
            const equipment=await loadEquipment(job,items.filter(entry=>entry.equipped).map(entry=>entry.id));
            if (ticket===revision) attachEquipment(actor,equipment);
          };
          row.append(action);
        }
        return row;
      }));
    }
    render();
    const initial=await loadEquipment(job,items.filter(entry=>entry.equipped).map(entry=>entry.id));
    if (!revision) attachEquipment(actor,initial);
  } catch (error) {
    inventory=null;
    note.textContent='시작 장비 데이터를 불러오지 못했습니다.';
    console.warn(error);
  }
}
