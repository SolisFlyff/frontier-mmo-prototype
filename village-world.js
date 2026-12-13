import { actorMaterial, terrainNormal } from './village-render.js?v=accounts1';
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone } from './vendor/SkeletonUtils.js';

const base = new URL('./', import.meta.url);
const loader = new GLTFLoader();
const models = new Map();
export const START = new THREE.Vector3(3664.405, 0, -557.2542);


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
  const pages = location.hostname.endsWith('.github.io');
  if (pages && type === 'arrayBuffer' && path.startsWith('public/quality/')) {
    // Branch-based Pages may publish an LFS pointer or omit the file.
    return readMedia(path);
  }
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(45000) });
  if (response.status===404 && type==='arrayBuffer' && path.startsWith('public/quality/')) return readMedia(path);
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
    play(role, once = false, rate = 1) {
      const next = actions.get(role) || (role === 'skill' ? actions.get('attack') : null) ||
        (!once && role === 'run' ? actions.get('walk') : null) || (!once ? idle : null);
      if (lock > 0 && (!once || (next === action && role !== 'die'))) return;
      if (!next || (next === action && !once)) return;
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(rate)
        .setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once;
      next.play();
      if (action && next !== action) action.crossFadeTo(next, .2, true);
      action = next;
      if (once) lock = Math.max(.13, next.getClip().duration / rate - .08);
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
  const flash={value:0}, materials=new Map();
  const style=source=>{
    if(!materials.has(source))materials.set(source,actorMaterial(source,tint,flash));
    return materials.get(source);
  };
  visual.traverse(object=>{
    if(object.isSkinnedMesh)object.frustumCulled=false;
    if(!object.isMesh)return;
    object.castShadow=true;
    object.material=Array.isArray(object.material)?object.material.map(style):style(object.material);
  });
  const root = new THREE.Group();
  root.add(visual);
  return { root, visual, mixer, motion, flash, disposeStyle:()=>{for(const material of materials.values())material.dispose();} };
}

// Bake one idle pose per species. Distant herds share geometry, textures and draw calls.
function makeDistantBatch(gltf, capacity) {
  const template = rig(gltf, 1.8);
  template.root.updateMatrixWorld(true);
  const batches = [];
  const point = new THREE.Vector3();
  template.visual.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    mesh.skeleton?.update();
    const geometry = mesh.geometry.clone();
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    geometry.deleteAttribute('skinIndex');
    geometry.deleteAttribute('skinWeight');
    geometry.morphAttributes = {};
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const batch = new THREE.InstancedMesh(geometry, mesh.material, capacity);
    batch.count = 0;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.userData.spawns = [];
    batches.push(batch);
  });
  template.mixer.stopAllAction();
  return batches;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.terrain = [];
    this.actors = [];
    this.obstacles = [];
    this.fieldStarted = false;
    this.distant = [];
    this.batches = [];
    this.placement = new THREE.Object3D();
  }

  async initialize(progress) {
    progress('시작 마을 지형을 불러오는 중');
    const [npcA, npcB, monsterA, monsterB, monsterC, spawns, monsters] = await Promise.all([
      loadModel('public/quality/actors/Character_1087338.glb'),
      loadModel('public/quality/actors/Character_1087340.glb'),
      loadModel('public/quality/actors/Monster_1008518.glb'),
      loadModel('public/quality/actors/Monster_1008522.glb'),
      loadModel('public/quality/actors/Monster_1008523.glb'),
      resource('public/village/people.json?v=native1', 'json'),
      resource('public/village/monsters.json?v=native1', 'json'),
      this.loadTile(true),
    ]);
    this.characters = [npcA, npcB];
    this.monsters = [monsterA, monsterB, monsterC];
    this.records = [...spawns, ...monsters];
    this.batches = this.monsters.map(model => makeDistantBatch(model, Math.max(1,monsters.length)));
    for (const batch of this.batches.flat()) this.scene.add(batch);
    progress('마을 건물과 배치물을 불러오는 중');
    this.fieldStarted=true;
    await Promise.all([this.loadProps(),this.loadProps(true)]);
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
    if(mesh.material.isMeshStandardMaterial){
      mesh.material.normalMap=terrainNormal();
      mesh.material.normalScale.set(.24,.24);
      mesh.material.roughness=.94;
    }
    if (field && this.terrain.length) {
      for (const tile of this.terrain) if(!tile.instance)this.scene.remove(tile.scene);
      this.terrain=this.terrain.filter(t=>t.instance);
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
      .filter(r => !r.defeated && Math.hypot(r.x - position.x, r.z - position.z) < (r.root ? 96 : 88) &&
        this.ground(r.x, r.z) !== undefined)
      .sort((a, b) => Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z));
    const visible = new Set([...near.filter(r => r.hostile).slice(0, 15), ...near.filter(r => !r.hostile).slice(0, 13)]);
    for(const npc of near)if(npc.guide||npc.id==='aran')visible.add(npc);
    for (const record of this.actors) {
      if (record.defeated && record.root && record.removeAt > performance.now()) visible.add(record);
    }
    if (target?.root && !target.defeated && Math.hypot(target.x - position.x, target.z - position.z) < 105) visible.add(target);
    for (const record of this.actors) {
      if (visible.has(record)) continue;
      record.x = record.root.position.x;
      record.z = record.root.position.z;
      this.scene.remove(record.root);
      record.mixer.stopAllAction();
      record.disposeStyle?.();
      record.root = null;
    }
    for (const record of visible) {
      if (record.root) continue;
      const options = record.hostile ? this.monsters : this.characters;
      Object.assign(record, this.actor(options[record.variant % options.length], record.boss ? 3.1 : record.hostile ? 1.8 : 1.85));
      record.home ??= {x:record.x,z:record.z};
      this.place(record.root, record.x, record.z);
      record.root.rotation.y = -(record.direction || 0);
      record.root.userData.record = record;
      record.max ||= record.practice ? 32 : 100;
      record.hp ??= record.max;
      record.cool = 0;
    }
    this.actors = [...visible];
    this.distant = [];
    for (const group of this.batches) for (const mesh of group) {
      mesh.count = 0;
      mesh.userData.spawns.length = 0;
    }
    for (const record of this.records) {
      if (!record.hostile || record.defeated || visible.has(record)) continue;
      if (Math.hypot(record.x-position.x, record.z-position.z) > 145) continue;
      const y = this.ground(record.x,record.z);
      if (y === undefined) continue;
      record.previewPosition ??= new THREE.Vector3();
      record.previewPosition.set(record.x,y,record.z);
      this.distant.push(record);
      this.placement.position.copy(record.previewPosition);
      this.placement.rotation.y = -(record.direction || 0);
      this.placement.scale.setScalar(record.boss ? 3.1/1.8 : 1);
      this.placement.updateMatrix();
      for (const mesh of this.batches[record.variant % this.batches.length]) {
        mesh.setMatrixAt(mesh.count++,this.placement.matrix);
        mesh.userData.spawns.push(record);
      }
    }
    this.distant.sort((a,b)=>(a.x-position.x)**2+(a.z-position.z)**2-(b.x-position.x)**2-(b.z-position.z)**2);
    for (const group of this.batches) for (const mesh of group) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
