import { loadModel } from './village-world.js?v=equip1';

const directory = 'public/quality/equipment/';
const loadouts = [
  [['sword', 124, .30]],
  [['dagger-right', 124, .47], ['dagger-left', 126, .47]],
  [['bow', 124, .48]],
  [['cane', 124, .43]],
  [['cane', 124, .43]],
  [['cane', 124, .43]],
];
const slotNames = ['주무기', '보조 무기', '원거리 무기', '머리', '망토', '상의', '하의', '신발', '장갑'];
const slotIcons = ['⚔', '🛡', '🏹', '◈', '◐', '🛡', '◇', '♟', '✋'];
let inventory;

export async function loadEquipment(job) {
  const variants = await Promise.allSettled(loadouts[job].map(async ([name, bone, scale]) => ({
    name, bone, scale, gltf: await loadModel(directory + name + '.glb'),
  })));
  return variants.flatMap(result => {
    if (result.status === 'fulfilled') return [result.value];
    console.warn('Equipment visual unavailable', result.reason);
    return [];
  });
}

export function attachEquipment(actor, equipment) {
  let body;
  actor.visual.traverse(part => {
    if (part.name.endsWith('_1087953')) part.visible = false;
    if (!part.isSkinnedMesh || !part.visible) return;
    const hasHands = part.skeleton.bones[124]?.isBone && part.skeleton.bones[126]?.isBone;
    if (hasHands && (!body || part.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = part;
  });
  if (!body) return;
  for (const { name, bone, scale, gltf } of equipment) {
    // TOB pivot indices are zero-based. The GLB skin reserves joint 0 for skin_origin.
    const socket = body.skeleton.bones[bone];
    const model = gltf.scene.clone();
    model.name = 'equipment-' + name;
    model.scale.setScalar(scale);
    model.traverse(part => { if (part.isMesh) part.castShadow = true; });
    socket.add(model);
  }
}

export async function showInventory(job) {
  const list = document.getElementById('inventory-items');
  const note = document.getElementById('inventory-note');
  list.replaceChildren();
  note.textContent = '시작 장비 불러오는 중';
  try {
    inventory ??= fetch(new URL(directory + 'starter.json', import.meta.url)).then(response => {
      if (!response.ok) throw new Error('Inventory HTTP ' + response.status);
      return response.json();
    });
    const items = (await inventory)[job];
    note.textContent = '서버 시작 장비 목록 · 3D 무기는 추출 가능한 원본 외형 사용';
    for (const item of items) {
      const equipped = item.bag === 254;
      const icon = document.createElement('span');
      icon.className = 'item-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = equipped ? slotIcons[item.slot] ?? '◇' : '▣';
      const details = document.createElement('div');
      const title = document.createElement('b');
      title.textContent = item.name + (item.count > 1 ? ' ×' + item.count : '');
      const stats = document.createElement('small');
      stats.textContent = [
        equipped ? slotNames[item.slot] ?? '착용' : '가방',
        item.level ? '레벨 ' + item.level : '',
        item.maxAttack ? '공격 ' + item.minAttack + '–' + item.maxAttack : '',
        item.maxMagic ? '마법 공격 ' + item.minMagic + '–' + item.maxMagic : '',
        item.defense ? '방어 ' + item.defense : '',
        item.magicDefense ? '마법 방어 ' + item.magicDefense : '',
        item.block ? '방패 방어 ' + item.block + '%' : '',
        item.durability ? '내구도 ' + item.durability : '',
      ].filter(Boolean).join(' · ');
      details.append(title, stats);
      const row = document.createElement('li');
      row.append(icon, details);
      list.append(row);
    }
  } catch (error) {
    inventory = null;
    note.textContent = '시작 장비 데이터를 불러오지 못했습니다.';
    console.warn(error);
  }
}
