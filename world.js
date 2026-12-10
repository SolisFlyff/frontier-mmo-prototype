import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone } from './vendor/SkeletonUtils.js';

const assets = new URL('./assets/4story/', import.meta.url);
const output = new URL('./output/', import.meta.url);
const loader = new GLTFLoader();
const TILES = [30, 21, 12];
export const START = new THREE.Vector3(3637, 0, -3947);
export const BEACON = new THREE.Vector3(3626, 0, -3935);

async function readJSON(relative, base) {
  const response = await fetch(new URL(relative, base));
  if (!response.ok) throw new Error(relative + ': HTTP ' + response.status);
  return response.json();
}

function load(relative, base = assets) {
  return loader.loadAsync(new URL(relative, base).href);
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.terrain = [];
    this.actors = [];
  }

  async initialize() {
    const [playerA, playerB, monsterA, monsterB, monsterC, spawns, monsters] = await Promise.all([
      load('Character_1087338.glb'), load('Character_1087340.glb'),
      load('Monster_1008518.glb', new URL('4story_glb/', output)),
      load('Monster_1008522.glb'), load('Monster_1008523.glb'),
      readJSON('spawns.json', output), readJSON('field-monsters.json', assets),
      this.loadTile(TILES[0]),
    ]);
    this.characters = [playerA, playerB];
    this.monsters = [monsterA, monsterB, monsterC];
    this.records = [
      ...spawns.records
        .filter(s => s.map_id === 0 && s.npc_type === 0 && s.name && s.name !== '_' && s.position)
        .map(s => ({
          id: 'npc:' + s.source + ':' + s.record_index, name: s.name,
          x: s.position.x, z: -s.position.z, direction: s.direction,
          variant: s.template_id % 2, hostile: false,
        })),
      ...monsters.map(s => ({ ...s, hostile: true })),
    ];
    for (const tile of TILES.slice(1)) {
      this.loadTile(tile).catch(error => console.warn('Terrain unit ' + tile + ':', error));
    }
  }

  async loadTile(unit) {
    const sample = unit === 12;
    const gltf = await load('EM2000001_' + unit + '.glb', sample ? new URL('4story_glb/', output) : assets);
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

  actor(gltf, height) {
    const visual = clone(gltf.scene);
    const bounds = new THREE.Box3().setFromObject(visual, true);
    const size = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(size) || size <= 0) throw new Error('Invalid actor bounds');
    const scale = height / size;
    visual.scale.multiplyScalar(scale);
    visual.position.y -= bounds.min.y * scale;
    // Animation poses can extend beyond bind-pose bounds.
    visual.traverse(object => {
      if (object.isMesh) object.castShadow = true;
      if (object.isSkinnedMesh) object.frustumCulled = false;
    });
    const root = new THREE.Group();
    root.add(visual);
    const mixer = new THREE.AnimationMixer(visual);
    if (gltf.animations[0]) mixer.clipAction(gltf.animations[0]).play();
    this.scene.add(root);
    return { root, mixer };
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
      record.max ||= 100;
      record.hp ??= record.max;
      record.cool = 0;
    }
    this.actors = [...visible];
  }
}
