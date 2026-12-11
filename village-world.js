import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone } from './vendor/SkeletonUtils.js';

const base = new URL('./', import.meta.url);
const loader = new GLTFLoader();
const models = new Map();
export const START = new THREE.Vector3(3664.405, 0, -557.2542);
export const GUIDE = 'Shondoleon';

const mediaRoot = new URL('https://media.githubusercontent.com/media/SolisFlyff/frontier-mmo-prototype/main/');
const magic = 0x46546c67;

function verifyGlb(bytes, path) {
  const header = new DataView(bytes);
  if (bytes.byteLength < 12 || header.getUint32(0, true) !== magic ||
      header.getUint32(8, true) !== bytes.byteLength) throw new Error(path + ': invalid GLB header');
  return bytes;
}

async function readMedia(path, oid, declared) {
  const url = new URL(path, mediaRoot);
  if (oid) url.searchParams.set('oid', oid);
  if (path.startsWith('public/quality/equipment/')) url.searchParams.set('release', 'equip2');
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(path + ': LFS HTTP ' + response.status);
  const bytes = await response.arrayBuffer();
  if (declared && bytes.byteLength !== declared) throw new Error(path + ': LFS file mismatch');
  return verifyGlb(bytes, path);
}

async function resource(path, type) {
  const pages = location.hostname === 'm-game.kro.kr' || location.hostname.endsWith('.github.io');
  if (pages && type === 'arrayBuffer' && path.startsWith('public/quality/')) {
    // Branch-based Pages may publish an LFS pointer or omit the file.
    return readMedia(path);
  }
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
  const result = await response[type]();
  if (type !== 'arrayBuffer') return result;
  if (result.byteLength >= 12 && new DataView(result).getUint32(0, true) === magic) {
    return verifyGlb(result, path);
  }
  const pointer = new TextDecoder().decode(result.slice(0, 512));
  if (!pointer.startsWith('version https://git-lfs.github.com/spec/v1')) {
    throw new Error(path + ': expected GLB bytes');
  }
  const declared = Number(/^size ([0-9]+)$/m.exec(pointer)?.[1]);
  const oid = /^oid sha256:([0-9a-f]{64})$/m.exec(pointer)?.[1];
  if (!oid || !Number.isSafeInteger(declared) || declared < 12) throw new Error(path + ': invalid LFS pointer');
  return readMedia(path, oid, declared);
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
  const actions = new Map();
  for (const clip of gltf.animations) {
    const role = clip.name.split('/')[0];
    if (!actions.has(role)) actions.set(role, mixer.clipAction(clip));
  }
  const idle = actions.get('idle') || (gltf.animations[0] ? mixer.clipAction(gltf.animations[0]) : null);
  let action = idle, lock = 0, pace = 1, bounce = 0, phase = 0;
  let groundOffset = 0;
  if (idle) {
    idle.play();
    mixer.update(0);
  }
  const motion = {
    play(role, once = false) {
      const next = actions.get(role) || (role === 'skill' ? actions.get('attack') : null) ||
        (!once && role === 'run' ? actions.get('walk') : null) || (!once ? idle : null);
      if (lock > 0 && (!once || (next === action && role !== 'die'))) return;
      if (!next || (next === action && !once)) return;
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
        .setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once;
      next.play();
      if (action && next !== action) action.crossFadeTo(next, .2, true);
      action = next;
      if (once) lock = Math.max(.13, next.getClip().duration - .08);
    },
    update(dt, speed = 0, lift = 0) {
      lock = Math.max(0, lock - dt);
      const gait = action === actions.get('run') ? 6.6 : action === actions.get('walk') ? 3.4 : 0;
      const stride = gait ? THREE.MathUtils.clamp(speed / gait, .72, 1.42) : 1;
      pace = THREE.MathUtils.damp(pace, stride, 10, dt);
      if (gait) action.timeScale = pace;
      phase += dt * (gait === 6.6 ? 18 : 13) * pace;
      bounce = THREE.MathUtils.damp(bounce, gait && speed > .3 ? .026 : 0, 12, dt);
      visual.position.y = groundOffset + lift + bounce * (1 - Math.cos(phase)) * .5;
      mixer.update(dt);
    },
    duration(role) { return actions.get(role)?.getClip().duration ?? .45; },
  };
  visual.updateMatrixWorld(true);
  visual.traverse(object => { if (object.isSkinnedMesh) object.skeleton.update(); });
  const bounds = new THREE.Box3().setFromObject(visual, true);
  const size = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(size) || size <= 0) throw new Error('Invalid actor bounds');
  const scale = height / size;
  visual.scale.multiplyScalar(scale);
  groundOffset = -bounds.min.y * scale;
  visual.position.y = groundOffset;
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
  return { root, visual, mixer, motion };
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.terrain = [];
    this.actors = [];
    this.obstacles = [];
    this.fieldStarted = false;
  }

  async initialize(progress) {
    progress('시작 마을 지형을 불러오는 중');
    const [npcA, npcB, monsterA, monsterB, monsterC, spawns, monsters] = await Promise.all([
      loadModel('public/quality/actors/Character_1087338.glb'),
      loadModel('public/quality/actors/Character_1087340.glb'),
      loadModel('public/quality/actors/Monster_1008518.glb'),
      loadModel('public/quality/actors/Monster_1008522.glb'),
      loadModel('public/quality/actors/Monster_1008523.glb'),
      resource('output/spawns.json', 'json'),
      resource('public/village/monsters.json?v=play2', 'json'),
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
          title: s.title, level: s.level,
          variant: s.template_id % 2, hostile: s.npc_type === 7 && /^Training /i.test(s.name),
          practice: s.npc_type === 7 && /^Training /i.test(s.name),
        })),
      ...monsters.filter(s => Math.abs((this.ground(s.x, s.z) ?? Infinity) - s.sourceY) < 10),
    ];
    progress('마을 건물과 배치물을 불러오는 중');
    await this.loadProps();
  }

  async loadProps(field = false) {
    const path = field ? 'public/quality/FieldPropsHQ.glb' : 'public/quality/VillagePropsHQ.glb';
    const { scene } = await loadModel(path);
    const matrix = new THREE.Matrix4();
    const box = new THREE.Box3();
    const span = new THREE.Vector3();
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!mesh.isInstancedMesh) return;
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
        box.getSize(span);
        if (span.x > 2.3 && span.z > 2.3 && span.y > 2.5 && !mesh.material.alphaTest) {
          this.obstacles.push(box.clone());
        }
      }
    });
    this.scene.add(scene);
  }

  async loadTile(field = false) {
    const gltf = await loadModel(field ? 'public/quality/Field03HQ.glb' : 'public/quality/StartingVillageHQ.glb');
    const mesh = gltf.scene.getObjectByProperty('isMesh', true);
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const pos = geometry.attributes.position;
    const side = Math.sqrt(pos.count);
    if (!Number.isInteger(side) || side < 2) throw new Error('Unexpected terrain grid');
    const heights = Float32Array.from({ length: pos.count }, (_, i) => pos.getY(i));
    mesh.receiveShadow = true;
    if (mesh.material.map) mesh.material.map.anisotropy = 8;
    if (field && this.terrain.length) {
      for (const tile of this.terrain) this.scene.remove(tile.scene);
      this.terrain.length = 0;
    }
    this.terrain.push({ min: min.clone(), max: max.clone(), heights, side, step: (max.x - min.x) / (side - 1), scene: gltf.scene });
    this.scene.add(gltf.scene);
  }

  considerField(position, onFailure) {
    if (this.fieldStarted || !this.terrain.length) return;
    const { min, max } = this.terrain[0];
    if (Math.min(position.x - min.x, max.x - position.x, position.z - min.z, max.z - position.z) > 52) return;
    this.fieldStarted = true;
    Promise.allSettled([this.loadTile(true), this.loadProps(true)]).then(results => {
      if (results.some(result => result.status === 'rejected')) onFailure();
    });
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
    // Native TMU picks the triangle on either side of dx + dz = 1.
    return dx + dz <= 1 ? a + (b - a) * dx + (c - a) * dz : d + (c - d) * (1 - dx) + (b - d) * (1 - dz);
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
    for (const record of this.actors) {
      if (record.defeated && record.root && record.removeAt > performance.now()) visible.add(record);
    }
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
      record.home ??= {x:record.x,z:record.z};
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
