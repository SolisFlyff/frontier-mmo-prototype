import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone } from './vendor/SkeletonUtils.js';

const base = new URL('./', import.meta.url);
const loader = new GLTFLoader();
const models = new Map();
export const START = new THREE.Vector3(3664.405, 0, -557.2542);
export const GUIDE = 'Shondoleon';

async function resource(path, type) {
  const url = new URL(path, base);
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
  return response[type]();
}

export function loadModel(path) {
  if (models.has(path)) return models.get(path);
  const model = resource(path, 'arrayBuffer').then(async buffer => {
    let timeout;
    try {
      return await Promise.race([
        loader.parseAsync(buffer, new URL('.', new URL(path, base)).href),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error(path + ': GLB decode timeout')), 20000); }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }).catch(error => {
    models.delete(path);
    throw error;
  });
  models.set(path, model);
  return model;
}

export function rig(gltf, height = 1.85, tint = null) {
  const visual = clone(gltf.scene);
  const mixer = new THREE.AnimationMixer(visual);
  if (gltf.animations[0]) {
    mixer.clipAction(gltf.animations[0]).play();
    mixer.update(0);
  }
  visual.updateMatrixWorld(true);
  visual.traverse(object => { if (object.isSkinnedMesh) object.skeleton.update(); });
  const bounds = new THREE.Box3().setFromObject(visual, true);
  const size = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(size) || size <= 0) throw new Error('Invalid actor bounds');
  const scale = height / size;
  visual.scale.multiplyScalar(scale);
  visual.position.y -= bounds.min.y * scale;
  visual.traverse(object => {
    if (object.isMesh) object.castShadow = true;
    if (object.isSkinnedMesh) object.frustumCulled = false;
    if (tint && object.isMesh && object.material?.color) {
      object.material = object.material.clone();
      object.material.color.lerp(new THREE.Color(tint), 0.22);
      object.material.userData.profileTint = true;
    }
  });
  const root = new THREE.Group();
  root.add(visual);
  return { root, mixer };
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.terrain = [];
    this.actors = [];
  }

  async initialize(progress) {
    progress('시작 마을 지형을 불러오는 중');
    const [npcA, npcB, monsterA, monsterB, monsterC, spawns, monsters] = await Promise.all([
      loadModel('assets/4story/Character_1087338.glb'),
      loadModel('assets/4story/Character_1087340.glb'),
      loadModel('output/4story_glb/Monster_1008518.glb'),
      loadModel('assets/4story/Monster_1008522.glb'),
      loadModel('assets/4story/Monster_1008523.glb'),
      resource('output/spawns.json', 'json'),
      resource('public/village/monsters.json', 'json'),
      this.loadTile(),
    ]);
    this.characters = [npcA, npcB];
    this.monsters = [monsterA, monsterB, monsterC];
    const nearStart = p => Math.hypot(p.x - START.x, p.z + START.z) < 220;
    this.records = [
      ...spawns.records
        .filter(s => s.map_id === 0 && [0, 3, 7].includes(s.npc_type) && s.name && s.name !== '_' && s.position && nearStart(s.position))
        .map(s => ({
          id: 'npc:' + s.source + ':' + s.record_index, name: s.name,
          x: s.position.x, z: -s.position.z, direction: s.direction,
          variant: s.template_id % 2, hostile: s.npc_type === 7 && /^Training /i.test(s.name),
          practice: s.npc_type === 7 && /^Training /i.test(s.name),
        })),
      ...monsters.filter(s => Math.abs((this.ground(s.x, s.z) ?? Infinity) - s.sourceY) < 10),
    ];
    progress('마을 건물과 배치물을 불러오는 중');
    await this.loadProps();
  }

  async loadProps() {
    const placements = await resource('public/village/props.json', 'json');
    const ids = [...new Set(placements.map(p => p.id))];
    const models = await Promise.all(ids.map(id => loadModel('public/village/props/' + id + '.glb')));
    const dummy = new THREE.Object3D();
    const matrix = new THREE.Matrix4();
    const batch = new THREE.Group();
    for (let i = 0; i < ids.length; i++) {
      const locations = placements.filter(p => p.id === ids[i]);
      const template = models[i].scene;
      template.updateMatrixWorld(true);
      template.traverse(part => {
        if (!part.isMesh || part.isSkinnedMesh) return;
        const instances = new THREE.InstancedMesh(part.geometry, part.material, locations.length);
        for (let j = 0; j < locations.length; j++) {
          const placement = locations[j];
          dummy.position.set(...placement.position);
          dummy.rotation.set(...placement.rotation, 'YXZ');
          dummy.scale.set(...placement.scale);
          dummy.updateMatrix();
          matrix.multiplyMatrices(dummy.matrix, part.matrixWorld);
          instances.setMatrixAt(j, matrix);
        }
        instances.computeBoundingSphere();
        instances.castShadow = true;
        instances.receiveShadow = true;
        batch.add(instances);
      });
    }
    this.scene.add(batch);
  }

  async loadTile() {
    const gltf = await loadModel('public/village/StartingVillage.glb');
    const mesh = gltf.scene.getObjectByProperty('isMesh', true);
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const pos = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const side = Math.sqrt(pos.count);
    if (!Number.isInteger(side) || side < 2) throw new Error('Unexpected terrain grid');
    const color = new THREE.Color();
    const grass = new THREE.Color(0x788559);
    const stone = new THREE.Color(0xa29479);
    const colors = new Float32Array(pos.count * 3);
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      heights[i] = y;
      const slope = THREE.MathUtils.clamp((0.98 - normal.getY(i)) * 2.9, 0, 0.9);
      const detail = Math.sin(x * 0.042 + Math.cos(z * 0.036) * 2) * Math.cos(z * 0.058);
      color.copy(grass).lerp(stone, slope).multiplyScalar(0.91 + detail * 0.13 + Math.min(y, 165) * 0.001);
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    mesh.receiveShadow = true;
    mesh.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.terrain.push({ min: min.clone(), max: max.clone(), heights, side, step: (max.x - min.x) / (side - 1) });
    this.scene.add(gltf.scene);
  }

  ground(x, z) {
    const tile = this.terrain.find(t => x >= t.min.x && x <= t.max.x && z >= t.min.z && z <= t.max.z);
    if (!tile) return undefined;
    const { min, max, heights, side, step } = tile;
    const gx = (x - min.x) / step;
    const gz = (max.z - z) / step;
    const col = Math.min(side - 2, Math.floor(gx));
    const row = Math.min(side - 2, Math.floor(gz));
    const dx = gx - col;
    const dz = gz - row;
    const corner = row * side + col;
    const a = heights[corner], b = heights[corner + 1];
    const c = heights[corner + side], d = heights[corner + side + 1];
    // Same diagonal and interpolation as convert_maps.py.
    return dx >= dz ? a + (b - a) * dx + (d - b) * dz : a + (d - c) * dx + (c - a) * dz;
  }

  place(object, x, z, maxStep = Infinity) {
    const height = this.ground(x, z);
    if (height === undefined || Math.abs(height - object.position.y) > maxStep) return false;
    object.position.set(x, height, z);
    return true;
  }

  actor(gltf, height, tint) {
    const actor = rig(gltf, height, tint);
    this.scene.add(actor.root);
    return actor;
  }

  updateActors(position, target) {
    const near = this.records
      .filter(r => !r.defeated && Math.hypot(r.x - position.x, r.z - position.z) < 76 &&
        this.ground(r.x, r.z) !== undefined)
      .sort((a, b) => Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z));
    const visible = new Set([...near.filter(r => r.hostile).slice(0, 15), ...near.filter(r => !r.hostile).slice(0, 10)]);
    if (target?.root && !target.defeated && Math.hypot(target.x - position.x, target.z - position.z) < 85) visible.add(target);
    for (const record of this.actors) {
      if (visible.has(record)) continue;
      record.x = record.root.position.x;
      record.z = record.root.position.z;
      this.scene.remove(record.root);
      record.mixer.stopAllAction();
      record.root = null;
    }
    for (const record of visible) {
      if (record.root) continue;
      const options = record.hostile ? this.monsters : this.characters;
      Object.assign(record, this.actor(options[record.variant % options.length], record.hostile ? 1.8 : 1.85));
      this.place(record.root, record.x, record.z);
      record.root.rotation.y = -(record.direction || 0);
      record.root.userData.record = record;
      record.max ||= record.practice ? 32 : 100;
      record.hp ??= record.max;
      record.cool = 0;
    }
    this.actors = [...visible];
  }
}
