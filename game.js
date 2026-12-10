import * as THREE from 'three';
import { World, START, BEACON } from './world.js';

const $ = selector => document.querySelector(selector);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa5b7ae);
scene.fog = new THREE.FogExp2(scene.background, 0.009);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 450);
const world = new World(scene);
const skills = [
  { cooldown: 0.8, cost: 0, damage: 18, range: 3.2, color: 0xffd89d },
  { cooldown: 4, cost: 12, damage: 36, range: 9, color: 0xf77b47 },
  { cooldown: 7, cost: 18, heal: 24, color: 0x78c8ee },
  { cooldown: 6, cost: 10, damage: 28, range: 16, dash: true, color: 0xe7d17e },
];
const slots = [...document.querySelectorAll('.skill')];
const ends = skills.map(() => 0);
const keys = new Set();
const stick = new THREE.Vector2();
const velocity = new THREE.Vector2();
const input = new THREE.Vector2();
const cameraPosition = new THREE.Vector3();
const ray = new THREE.Raycaster();
const screen = new THREE.Vector2();
let player, faction, renderer, sun, target, stickPointer, drag, layoutTimer;
let yaw = 2.3, pitch = 0.28, hp = 100, mp = 60, cap = 0, owner = null, last = 0, notifyUntil = 0;
let cameraReady = false;

function say(message) {
  $('#notice').textContent = message;
  $('#notice').classList.add('show');
  notifyUntil = performance.now() + 2300;
}

function marker(color, radius) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(radius * 0.91, radius, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);
  return mesh;
}

const captureMarker = marker(0xe7ca81, 4.8);
const targetMarker = marker(0xffd884, 0.83);
captureMarker.visible = targetMarker.visible = false;
const effects = [];

function markAttack(position, color) {
  const mesh = marker(color, 1);
  mesh.position.copy(position);
  mesh.position.y += 0.14;
  effects.push({ mesh, ends: performance.now() + 480 });
}

function select(record) {
  target = record?.root && !record.defeated ? record : null;
  $('#target').style.display = target ? 'block' : 'none';
  targetMarker.visible = Boolean(target);
  if (!target) return;
  $('#targetName').textContent = target.name;
  $('#targetHp').style.width = (target.hostile ? 100 * target.hp / target.max : 100) + '%';
}

function hud(now) {
  $('#hp').style.width = hp + '%';
  $('#hptext').textContent = Math.ceil(hp) + ' / 100';
  $('#mp').style.width = 100 * mp / 60 + '%';
  $('#mptext').textContent = Math.floor(mp) + ' / 60';
  for (let i = 0; i < slots.length; i++) {
    const remaining = Math.max(0, ends[i] - now);
    slots[i].classList.toggle('cool', remaining > 0);
    slots[i].querySelector('em').textContent = remaining > 0 ? (remaining / 1000).toFixed(1) : '';
    slots[i].style.setProperty('--cool', remaining / (skills[i].cooldown * 1000) * 100 + '%');
  }
  if (now >= notifyUntil) $('#notice').classList.remove('show');
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function useSkill(index) {
  if (!faction || !player) return;
  const now = performance.now();
  const skill = skills[index];
  if (ends[index] > now) return;
  if (skill.damage) {
    if (!target?.root || !target.hostile || target.defeated) {
      say('먼저 적 몬스터를 선택하세요');
      return;
    }
    if (distance(player.root.position, target.root.position) > skill.range) {
      say('대상이 사거리 밖에 있습니다');
      return;
    }
  }
  if (mp < skill.cost) {
    say('기력이 부족합니다');
    return;
  }
  if (skill.dash) {
    const { x, z } = player.root.position;
    const goal = target.root.position;
    const length = distance(player.root.position, goal);
    const t = Math.max(0, length - 1.8) / (length || 1);
    if (!world.place(player.root, THREE.MathUtils.lerp(x, goal.x, t), THREE.MathUtils.lerp(z, goal.z, t), 3)) {
      say('지형 차이로 돌진할 수 없습니다');
      return;
    }
  }
  ends[index] = now + skill.cooldown * 1000;
  mp -= skill.cost;
  if (skill.heal) {
    hp = Math.min(100, hp + skill.heal);
    markAttack(player.root.position, skill.color);
    say('수호 파동 · 체력 회복');
  } else {
    markAttack(target.root.position, skill.color);
    target.hp = Math.max(0, target.hp - skill.damage);
    if (target.hp === 0) {
      target.defeated = true;
      world.scene.remove(target.root);
      mp = Math.min(60, mp + 8);
      select(null);
      say('적 처치 · 기력 +8');
    } else {
      select(target);
    }
  }
  hud(now);
}

function aim(event) {
  if (!faction) return;
  const rect = renderer.domElement.getBoundingClientRect();
  screen.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  ray.setFromCamera(screen, camera);
  const objects = world.actors.filter(a => a.root && !a.defeated).map(a => a.root);
  const hit = ray.intersectObjects(objects, true)[0];
  if (!hit) return;
  let object = hit.object;
  while (object && !object.userData.record) object = object.parent;
  if (object) select(object.userData.record);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}

function bindInputs() {
  const canvas = renderer.domElement;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (drag || !faction || (e.pointerType === 'mouse' && ![0, 2].includes(e.button))) return;
    if (e.pointerType === 'mouse' && e.button === 0) return aim(e);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0, touch: e.pointerType !== 'mouse' };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const x = e.clientX - drag.x, y = e.clientY - drag.y;
    drag.distance += Math.hypot(x, y);
    if (!drag.touch || drag.distance > 5) {
      yaw -= x * 0.006;
      pitch = THREE.MathUtils.clamp(pitch + y * 0.005, -0.1, 0.9);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    if (drag.touch && drag.distance <= 5) aim(e);
    drag = null;
  });
  for (const event of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = null; });
  }
  const joy = $('#joy');
  const knob = $('#knob');
  const resetStick = () => {
    stickPointer = null;
    stick.set(0, 0);
    knob.style.transform = 'translate(-50%, -50%)';
  };
  const updateStick = e => {
    if (e.pointerId !== stickPointer) return;
    const rect = joy.getBoundingClientRect();
    const limit = rect.width * 0.32;
    stick.set((e.clientX - rect.left - rect.width / 2) / limit, (e.clientY - rect.top - rect.height / 2) / limit);
    if (stick.lengthSq() > 1) stick.normalize();
    knob.style.transform = 'translate(-50%, -50%) translate(' + stick.x * limit + 'px,' + stick.y * limit + 'px)';
  };
  joy.addEventListener('pointerdown', e => {
    if (!faction || stickPointer !== null || e.button !== 0) return;
    stickPointer = e.pointerId;
    joy.setPointerCapture(e.pointerId);
    updateStick(e);
  });
  joy.addEventListener('pointermove', updateStick);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    joy.addEventListener(event, e => { if (e.pointerId === stickPointer) resetStick(); });
  }
  addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (/^[1-4]$/.test(key) && !e.repeat) useSkill(Number(key) - 1);
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      e.preventDefault();
      keys.add(key);
    }
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => { keys.clear(); resetStick(); drag = null; });
  resetStick();
  slots.forEach((button, i) => button.addEventListener('click', () => useSkill(i)));
  $('#attack').addEventListener('click', () => useSkill(0));
  $('#help').addEventListener('click', () => say('WASD 또는 조이스틱 이동 · 드래그 시점 · 적 선택 · 1–4 스킬'));
  document.querySelectorAll('[data-faction]').forEach(button => button.addEventListener('click', () => {
    if (faction) return;
    faction = button.dataset.faction;
    scene.remove(player.root);
    player.mixer.stopAllAction();
    player = world.actor(world.characters[faction === 'A' ? 0 : 1], 1.85);
    world.place(player.root, START.x, START.z);
    $('#faction').classList.add('hide');
    $('#factionTag').textContent = faction === 'A' ? '잿불 동맹' : '서리 수호단';
  }));
}

function walk(dt) {
  const right = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft')) + stick.x;
  const back = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup')) + stick.y;
  input.set(right, back);
  if (input.lengthSq() > 1) input.normalize();
  if (input.lengthSq() < 0.004) input.set(0, 0);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  input.set(input.x * c + input.y * s, -input.x * s + input.y * c).multiplyScalar(7);
  velocity.lerp(input, 1 - Math.exp(-16 * dt));
  if (velocity.lengthSq() < 0.002) return;
  const p = player.root.position;
  const x = p.x + velocity.x * dt, z = p.z + velocity.y * dt;
  const limit = Math.max(0.24, dt * 11);
  if (world.place(player.root, x, z, limit) || world.place(player.root, x, p.z, limit) ||
      world.place(player.root, p.x, z, limit)) {
    player.root.rotation.y = Math.atan2(-velocity.x, -velocity.y);
  }
}

function enemies(dt) {
  for (const enemy of world.actors) {
    enemy.mixer.update(dt);
    if (!faction || !enemy.hostile || enemy.defeated) continue;
    const p = enemy.root.position, goal = player.root.position;
    const d = distance(p, goal);
    enemy.cool -= dt;
    if (d < 11 && Math.abs(p.y - goal.y) < 4 && d > 2) {
      world.place(enemy.root, p.x + (goal.x - p.x) / d * dt * 2.1,
        p.z + (goal.z - p.z) / d * dt * 2.1, 0.33);
      enemy.x = p.x;
      enemy.z = p.z;
      enemy.root.rotation.y = Math.atan2(p.x - goal.x, p.z - goal.z);
    } else if (d <= 2 && Math.abs(p.y - goal.y) < 2 && enemy.cool <= 0) {
      enemy.cool = 1.8;
      hp = Math.max(0, hp - 5);
      if (!hp) {
        hp = 100;
        world.place(player.root, START.x, START.z);
        cameraReady = false;
        say('기지에서 다시 일어났습니다');
      }
    }
  }
}

function capture(dt) {
  if (!faction) return;
  if (distance(player.root.position, BEACON) < 5) {
    cap = THREE.MathUtils.clamp(cap + (faction === 'A' ? 1 : -1) * dt * 12, -100, 100);
    if (Math.abs(cap) >= 100) owner = faction;
  } else if (!owner) {
    cap *= Math.pow(0.8, dt);
  }
  $('#capTitle').textContent = '중앙 거점 · ' + (owner === 'A' ? '잿불 동맹' : owner === 'B' ? '서리 수호단' : Math.abs(cap) > 1 ? '경합 중' : '중립');
  $('#capfill').style.width = Math.abs(cap) + '%';
  $('#capfill').style.background = cap < 0 ? '#78a6d0' : '#db775c';
  captureMarker.material.color.set(owner === 'A' ? 0xdb775c : owner === 'B' ? 0x78a6d0 : 0xe7ca81);
}

function frame(now) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  last = now;
  if (faction) walk(dt);
  if (now >= layoutTimer) {
    world.updateActors(player.root.position, target);
    layoutTimer = now + 300;
  }
  enemies(dt);
  player.mixer.update(dt);
  mp = Math.min(60, mp + dt * 1.35);
  capture(dt);
  if (target && (!target.root || target.defeated)) select(null);
  if (target) {
    targetMarker.position.copy(target.root.position);
    targetMarker.position.y += 0.12;
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const effect = effects[i];
    const remaining = (effect.ends - now) / 480;
    if (remaining > 0) {
      effect.mesh.scale.setScalar(1 + (1 - remaining) * 2);
      effect.mesh.material.opacity = remaining;
    } else {
      scene.remove(effect.mesh);
      effect.mesh.geometry.dispose();
      effect.mesh.material.dispose();
      effects.splice(i, 1);
    }
  }
  const p = player.root.position;
  cameraPosition.set(p.x + Math.sin(yaw) * 7.5, p.y + 2.2 + pitch * 5, p.z + Math.cos(yaw) * 7.5);
  const floor = world.ground(cameraPosition.x, cameraPosition.z);
  if (floor !== undefined) cameraPosition.y = Math.max(cameraPosition.y, floor + 1.0);
  if (cameraReady) camera.position.lerp(cameraPosition, 1 - Math.exp(-12 * dt));
  else camera.position.copy(cameraPosition);
  cameraReady = true;
  camera.lookAt(p.x, p.y + 1.2, p.z);
  sun.position.set(p.x - 12, p.y + 22, p.z + 11);
  sun.target.position.copy(p);
  hud(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

async function boot() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setClearColor(scene.background);
    $('#game').appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xdce9f4, 0x65563c, 2.0));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun = new THREE.DirectionalLight(0xffe0b0, 2.15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 55 });
    sun.shadow.normalBias = 0.035;
    sun.position.set(-5, 11, 4);
    scene.add(sun, sun.target);
    resize();
    addEventListener('resize', resize);
    await world.initialize();
    player = world.actor(world.characters[0], 1.85);
    if (!world.place(player.root, START.x, START.z) || !world.place(captureMarker, BEACON.x, BEACON.z)) {
      throw new Error('Starting terrain coordinates unavailable');
    }
    captureMarker.position.y += 0.14;
    captureMarker.visible = true;
    bindInputs();
    $('#loading').textContent = '진영을 선택하세요';
    document.querySelectorAll('[data-faction]').forEach(button => { button.disabled = false; });
    layoutTimer = 0;
    requestAnimationFrame(frame);
  } catch (error) {
    console.error('World initialization failed', error);
    $('#loading').textContent = '월드를 불러오지 못했습니다. 새로고침해 다시 시도하세요.';
  }
}

boot();
