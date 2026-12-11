import { sound } from './soundManager.js?v=pageshttps1';
import * as THREE from 'three';
import { loadModel, rig } from './village-world.js?v=pageshttps1';
import { attachEquipment, loadEquipment } from './village-equipment.js?v=pageshttps1';
import { buildProfile, classes, races, statNames } from './village-roster.js?v=pageshttps1';

import { levelFor, loadPlayer, localPlayer } from './saveManager.js?v=pageshttps1';

document.addEventListener('pointerdown',()=>{ if(!sound.context || sound.context.state!=='running') void sound.start(); },{passive:true});
document.addEventListener('click',event=>{
  if(event.target.closest('button')){
    if(!sound.context || sound.context.state!=='running') void sound.start();
    sound.play('click');
  }
});
const $ = selector => document.querySelector(selector);
const title = $('#title-screen'), creator = $('#creator'), play = $('#play-screen');
const form = $('#create-form'), submit = $('#enter'), nickname = $('#nickname');
const status = $('#creation-status'), previewLabel = $('#preview-label');
let race = races[0], job = classes[0], model, request = 0, busy = false, preview;

function show(section) {
  for (const view of [title, creator, play]) view.hidden = view !== section;
}

function options(container, records, current, choose) {
  const buttons = records.map(record => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = record.name;
    button.setAttribute('aria-pressed', String(record === current));
    button.addEventListener('click', () => {
      if (busy) return;
      buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      choose(record);
    });
    return button;
  });
  container.replaceChildren(...buttons);
}

function updateDetails() {
  const profile = buildProfile('', race, job);
  $('#equipment').textContent = job.gear + ' · 체력 ' + profile.maxHp + ' · 마나 ' + profile.maxMp;
  $('#stats').replaceChildren(...profile.stats.map((stat, i) => {
    const line = document.createElement('div');
    const label = document.createElement('dt'), value = document.createElement('dd');
    label.textContent = statNames[i];
    value.textContent = stat;
    line.append(label, value);
    return line;
  }));
  $('#preview-skills').replaceChildren(...job.skills.map((skill, i) => {
    const line = document.createElement('li'), icon = document.createElement('span');
    icon.textContent = skill.icon;
    line.title = (i + 1) + '번 · 재사용 ' + skill.cooldown + '초';
    line.append(icon, skill.name);
    return line;
  }));
}

function makePreview(host) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 30);
  camera.position.set(0, 1.15, 5.7);
  camera.lookAt(0, .97, 0);
  scene.add(new THREE.HemisphereLight(0xe8eff8, 0x776049, 2.6));
  const key = new THREE.DirectionalLight(0xffdfab, 2.4);
  key.position.set(3, 5, 4);
  scene.add(key);
  let actor, previous = 0, angle = -.11, frame;
  const observer = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.position.z = Math.max(5.7, 4.25 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
  });
  observer.observe(host);

  function clear() {
    if (!actor) return;
    actor.mixer.stopAllAction();
    attachEquipment(actor, []);
    actor.root.traverse(part => {
      if (part.material?.userData.profileTint) part.material.dispose();
    });
    scene.remove(actor.root);
    actor = null;
  }

  function draw(now) {
    const dt = Math.min(.04, (now - previous) / 1000);
    previous = now;
    if (actor && !creator.hidden) {
      angle += dt * .45;
      actor.root.rotation.y = angle;
      actor.mixer.update(dt);
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return {
    set(gltf, selectedJob, equipment) {
      clear();
      actor = rig(gltf, 1.85, selectedJob.color);
      attachEquipment(actor, equipment);
      scene.add(actor.root);
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      clear();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

async function renderSelection() {
  const ticket = ++request;
  updateDetails();
  submit.disabled = true;
  model = null;
  status.textContent = '';
  previewLabel.textContent = race.name + ' · 모델 불러오는 중';
  try {
    const [loaded, equipment] = await Promise.all([loadModel(race.model), loadEquipment(job.id)]);
    if (ticket !== request || creator.hidden) return;
    preview.set(loaded, job, equipment);
    model = loaded;
    previewLabel.textContent = race.name + ' · ' + job.name;
    submit.disabled = false;
  } catch (error) {
    if (ticket !== request) return;
    console.error(error);
    previewLabel.textContent = '미리보기 로드 실패';
    status.textContent = '모델을 불러오지 못했습니다. 종족을 다시 선택해 재시도하세요.';
  }
}

const resume=$('#resume'), guest=$('#guest');
let saved=localPlayer();

function syncTitle() {
  resume.hidden=!saved;
  resume.textContent=saved ? '이어서 플레이하기 ('+saved.name+' · Lv. '+levelFor(saved.xp)+' · '+classes[saved.job].name+')' : '';
  guest.textContent=saved ? '새 캐릭터 생성 / 데이터 초기화' : '게스트 계정으로 시작';
  guest.classList.toggle('primary',!saved);
  guest.classList.toggle('secondary-start',Boolean(saved));
}
syncTitle();
void loadPlayer().then(value=>{ if(!busy && !title.hidden){saved=value;syncTitle();} });

resume.addEventListener('click',async()=>{
  if(!saved || busy) return;
  busy=resume.disabled=guest.disabled=true;
  const notice=$('#title-status');
  notice.textContent='저장한 캐릭터를 불러오는 중';
  try {
    const profile=buildProfile(saved.name,races[saved.race],classes[saved.job]);
    const [avatar,game]=await Promise.all([
      loadModel(profile.race.model),import('./village-game.js?v=pageshttps1'),
    ]);
    await game.enterVillage(profile,avatar,message=>{notice.textContent=message;},saved);
    preview?.dispose();
    preview=null;
    show(play);
  } catch(error) {
    console.error(error);
    notice.textContent='저장한 캐릭터를 불러오지 못했습니다. 다시 시도해 주세요.';
  } finally { busy=resume.disabled=guest.disabled=false; }
});

$('#guest').addEventListener('click', () => {
  if(saved && !confirm('새 캐릭터로 마을에 입장하면 현재 저장 데이터가 교체됩니다. 계속할까요?')) return;
  show(creator);
  if (!preview) {
    try {
      preview = makePreview($('#preview'));
    } catch (error) {
      console.error(error);
      show(title);
      $('#title-status').textContent = '3D 미리보기를 열 수 없습니다. 브라우저에서 WebGL을 사용할 수 있는지 확인해 주세요.';
      return;
    }
  }
  options($('#races'), races, race, value => { race = value; renderSelection(); });
  options($('#jobs'), classes, job, value => { job = value; renderSelection(); });
  $('#back').focus();
  renderSelection();
});

$('#back').addEventListener('click', () => {
  if (busy) return;
  request++;
  show(title);
  $('#guest').focus();
});
nickname.addEventListener('input', () => nickname.setCustomValidity(''));
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!model || busy) return;
  const name = nickname.value.normalize('NFKC').trim();
  const length = [...name].length;
  if (length < 2 || length > 16 || !/^[\p{L}\p{N}_]+$/u.test(name)) {
    nickname.setCustomValidity('닉네임은 문자·숫자·밑줄로 2~16자를 입력해 주세요.');
    nickname.reportValidity();
    return;
  }
  const profile = buildProfile(name, race, job);
  busy = submit.disabled = $('#back').disabled = true;
  for (const button of form.querySelectorAll('.choices button')) button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  status.textContent = '마을 입장을 준비하는 중';
  try {
    const { enterVillage } = await import('./village-game.js?v=pageshttps1');
    await enterVillage(profile, model, message => { status.textContent = message; });
    preview.dispose();
    preview = null;
    show(play);
  } catch (error) {
    console.error(error);
    status.textContent = '마을을 불러오지 못했습니다. 게임 시작을 눌러 재시도하세요.';
  } finally {
    busy = submit.disabled = $('#back').disabled = false;
    for (const button of form.querySelectorAll('.choices button')) button.disabled = false;
    form.removeAttribute('aria-busy');
  }
});
