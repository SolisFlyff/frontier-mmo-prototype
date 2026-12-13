import {expeditions} from './expeditions.js?v=gates1';
import {connectWorld} from './multiplayer.js?v=saddle1';
import { toggleHudDialog } from './hud-dialogs.js?v=accounts1';
import { advancement, attributes, catalogue } from './frontier-progression.js?v=saddle1';
import { progressionPanels } from './progression-panels.js?v=saddle1';
import { vanity } from './frontier-vanity.js?v=saddle1';
import { floatingText, setupChat } from './battleHud.js?v=accounts1';
import { makePipeline } from './village-render.js?v=accounts1';
import { combatEffects } from './combatEffects.js?v=saddle1';
import { sound } from './soundManager.js?v=hunt2';
import { description, power, skillState } from './frontier-skills.js?v=saddle1';
import { capital } from './crown-city.js?v=saddle1';
import * as THREE from 'three';
import { fieldPanel, serviceFor, countWatcher, quote, fieldDrop } from './frontier-field.js?v=saddle1';
import { QuestTrail, updateNameplates, approach, stride, stepLimit } from './village-navigation.js?v=gates1';
import { World, START } from './village-world.js?v=gates1';
import { attachEquipment, loadEquipment, showInventory } from './village-equipment.js?v=saddle1';

import { BASTION, chapters, GUIDE_NAME, questState, rewardItem, SANCTUARY, TITLE } from './frontier-quests.js?v=saddle1';
import { levelFor, writePlayer } from './saveManager.js?v=saddle1';

const $ = selector => document.querySelector(selector);
let scene, targetMarker;
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 450);
let world, profile, skills, trail, effects, composer, floating, chat;
let shakeUntil=0, stopUntil=0, immuneUntil=0, lastEvade=-1000, nextDashFx=0, bannerUntil=0;
const shakes=new THREE.Vector3();
const impactAxis=new THREE.Vector3(1,0,0);
const DODGE_TIME=500;
let training=skillState(null,1), buff=null, growth=advancement(null,1), battleStats;
let riding=false, castMotion=null, nextDust=0;
const castDirection=new THREE.Vector2();
function applyGrowth(next,rebuild=false) {
  growth=next;
  battleStats=attributes(profile,growth,bagView?.()??items);
  const hpGain=Math.max(0,battleStats.maxHp-profile.maxHp),mpGain=Math.max(0,battleStats.maxMp-profile.maxMp);
  profile.maxHp=battleStats.maxHp;
  profile.maxMp=battleStats.maxMp;
  hp=Math.min(profile.maxHp,hp+hpGain);
  mp=Math.min(profile.maxMp,mp+mpGain);
  if(rebuild&&player){
    if(!growth.wearing.mount)riding=false;
    player.wearing=growth.wearing;
    vanity(player,growth.wearing,scene);
    $('#mount-toggle').setAttribute('aria-pressed',String(riding));
  }
}
function toggleMount(){
  if(respawnAt)return;
  if(!growth.wearing.mount){say('외형 상점에서 탈것을 장착하세요');return;}
  riding=!riding;
  $('#mount-toggle').setAttribute('aria-pressed',String(riding));
  effects.burst(player.root.position,.9,'dash');
}
const unlocked=skill=>levelFor(xp)>=skill.level;
const currentSkill=id=>power(skills[id],Math.min(training.ranks[id],limit(skills[id].nativeId,levelFor(xp))));
let sheet;
function bindArts(){
 const base=profile.job.skills;
 const prior=training.history??base.flatMap((s,i)=>Array(training.ranks[i]-1).fill(s.nativeId));
 sheet=trainingSheet(profile.job.id,levelFor(xp),base,prior);
 training.history=sheet.learned;training.points=sheet.points;
 skills=profile.job.skills.slice();
 const alt=alternative(training.alt,profile.job.id,levelFor(xp));if(alt&&sheet.ranks[alt.nativeId])skills[0]=alt;
 training.ranks=skills.map(s=>sheet.ranks[s.nativeId]||1);
}
const panelOpen=()=>['belt-settings','inventory','quest-dialog','skill-book','audio-settings','stats-dialog','guild-dialog','shop-dialog','field-dialog'].some(id=>$('#'+id).open);
const slots = [...document.querySelectorAll('.skill')];
import {alternative,limit,showArts,trainingSheet} from './academy.js?v=saddle1';
const ends = [0, 0, 0, 0];
const combatAim = new THREE.Vector2();
const dodgeDirection = new THREE.Vector2();
const turn = new THREE.Quaternion();
const upAxis = new THREE.Vector3(0,1,0);
let auto = false, attackUntil = 0, basicUntil = 0;
let dodgeUntil = 0, dodgeReady = 0, xp = 0, gold = 0;
let multiplayer, networkAction=0, networkMotion='idle';
import {progress as experience,award} from './native-levels.js';
let exactXP=0;
function earn(amount){
  const previous=exactXP;
  ({legacy:xp,total:exactXP}=award(xp,exactXP,Math.max(0,Math.round(amount))));
  return exactXP-previous;
}
let expedition,fieldReturn=null;
let crownRank=0,enterCity,gateRing,gatePrompt;
const trainingGate={x:3665.61,z:-536.91};
const gate={id:'keter-gate',name:'케테르 왕성 포탈',x:3705,z:-542};
const inCity=()=>document.getElementById('crown-city')?.hidden===false;
let playerId, items, saveEnabled = false, nextSaveAt = 0;
function saveProgress(replace=false) {
  if(!saveEnabled || !player || !profile) return;
  const {x,y,z}=fieldReturn??player.root.position;
  const written=writePlayer({id:playerId,name:profile.name,race:profile.race.id,job:profile.job.id,
    position:{x,y,z,yaw},hp,mp,xp,gold,quest,items,skills:training,growth:{...growth,exactXP}},replace);
  if(!written) $('#save-status').textContent='이 브라우저에 진행 상태를 저장할 수 없습니다.';
}
function progressHud() {
  $('#heroRole').textContent=profile.race.name+' · '+profile.job.name+' · Lv. '+levelFor(xp)+(quest.chapter>=5?' · ['+TITLE+']':'');
  $('#heroXP').textContent=gold+' 골드';
  $('#heroLevel').textContent='Lv. '+levelFor(xp);
  const {level,have,need}=experience(xp,exactXP);
  const ratio=need?100*have/need:100;
  const gauge=$('#exp-meter');
  gauge.style.setProperty('--xp',ratio+'%');
  gauge.setAttribute('aria-valuenow',ratio.toFixed(1));
  $('#exp-label').textContent='Lv. '+level+' · 경험치 '+(need?have+' / '+need:'MAX')+' · '+ratio.toFixed(1)+'%';
}
function levelUp(){
  sound.play('level');
  training=skillState(training,levelFor(xp));bindArts();
  applyGrowth(advancement(growth,levelFor(xp)));
  updateSkillSlots();
  const banner=$('#level-banner');
  banner.textContent='레벨 '+levelFor(xp)+' 달성';
  banner.hidden=false;
  bannerUntil=performance.now()+1850;
  effects.burst(player.root.position,1.45,'level');
  chat?.system(banner.textContent);
}
const attackButton = $('#basic-attack'), dodgeButton = $('#dodge'), autoButton = $('#auto-hunt');
const movementKeys = ['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];
const keys = new Set();
const stick = new THREE.Vector2();
const velocity = new THREE.Vector2();
const input = new THREE.Vector2();
const cameraPosition = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
const cameraFocus = new THREE.Vector3();
const shoulderTarget = new THREE.Vector3();
const cameraArm = new THREE.Vector3();
const hitPoint = new THREE.Vector3();
const cameraRay = new THREE.Ray();
let respawnAt = 0;
const ray = new THREE.Raycaster();
const screen = new THREE.Vector2();
let player, renderer, sun, target, stickPointer, drag, layoutTimer;
let yaw = -1.28, pitch = 0.38, hp, mp, last = 0, notifyUntil = 0;
let quest=questState(null), talkAction=null, routeToGuide=false;
let autoMove=false, questHunt=null, routeWatch=null;
let fieldGoal=null, openField, tradeInventory, bagView;

function atNpc(npc) {
  return !respawnAt && !npc?.hostile && npc?.root && distance(npc.root.position,player.root.position)<=6;
}
function visitField(goal) {
    if(expedition?.active&&!goal?.passage&&goal?.species!=='expedition')expedition.leave();
  if (!goal || respawnAt) return;
  if (atNpc(goal) && approach(world,player.root.position,goal.root.position)) {
    trail.stop(); stopAutoMove(); fieldGoal=null;
    if(goal.trainer){renderSkillBook();toggleHudDialog($('#skill-book'));return}
    if (goal.guide) finishConversation(); else if (serviceFor(goal)) openField(goal);
    return;
  }
  routeToGuide=false; fieldGoal=goal;
  setAuto(false); trail.start(goal); autoMove=true; routeWatch=null;
  $('#auto-move-status').hidden=false;
}
function fieldTrade(npc,id,sell=0) {
  if (!atNpc(npc) || !tradeInventory) return '상인에게 가까이 이동하세요.';
  if(!sell&&growth.owned.includes('horse-'+id))return '이미 등록한 탈것입니다.';
 const offer=quote(npc.id,id,gold,items,profile.job.id,sell);
  if (!offer) return '소지금과 보유 수량을 확인하세요.';
  if (!tradeInventory(id,offer.count,()=>{gold+=offer.gold;})) return '거래할 수 없습니다.';
  progressHud();
  return rewardItem(id,profile.job.id).name+(offer.count>0?' 구매 · ':' 판매 · ')+(offer.gold>0?'+':'')+offer.gold+' 골드';
}
function fieldContract(npc) {
  if (!atNpc(npc) || npc.id!=='aran') return '정찰대원에게 가까이 이동하세요.';
  const c=quest.contract;
  if (c.phase==='available') {c.phase='active';saveProgress();return '의뢰 수락 · 성소 감시병 3마리를 처치하세요.';}
  if (c.phase!=='ready' || !tradeInventory) return '감시병을 더 처치하세요.';
  if (!tradeInventory(910004,1,()=>{gold+=24;c.phase='available';c.kills=0;})) return '가방을 확인하세요.';
  progressHud(); sound.play('quest'); return '의뢰 완료 · 24 골드와 회복약 1개 획득';
}
// Older servers accept 9603 as the ranged slot. Keep the native ID for updated peers.
function networkEquipment(worn=[]) {
  return profile.job.id===2 && worn.some(id=>id===701||id===703) ? [...worn,9603] : worn;
}
function interactNearby() {
  const here=world.actors.filter(npc=>(npc.guide||npc.trainer||serviceFor(npc))&&atNpc(npc));
  const npc=here.includes(target)?target:here.sort((a,b)=>distance(a,player.root.position)-distance(b,player.root.position))[0];
  if (npc) visitField(npc); else talk();
}
const routeAim=new THREE.Vector2();
const manualMovement=()=>stick.lengthSq()>=.004||movementKeys.some(key=>keys.has(key));

function stopAutoMove(){
  autoMove=false;
  routeWatch=null;
  routeAim.set(0,0);
  $('#auto-move-status').hidden=true;
}
let cameraReady = false;
let cameraReach = 0;
let playerGround;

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


function select(record) {
  target = record?.root && !record.defeated ? record : null;
  $('#target').style.display = target ? 'block' : 'none';
  targetMarker.visible = Boolean(target);
  if (!target) return;
  $('#targetName').textContent = target.name;
  if(target.guide||target.trainer||serviceFor(target))visitField(target);
  else if(!target.hostile&&target.nativeId)say(target.name+' · 훈련은 숀돌레온 감독관에게 보고하세요.');
  $('#targetHp').style.width = (target.hostile ? 100 * target.hp / target.max : 100) + '%';
}

function hud(now) {
  $('#hp').style.width = 100 * hp / profile.maxHp + '%';
  $('#hptext').textContent = Math.ceil(hp) + ' / ' + profile.maxHp;
  $('#mp').style.width = 100 * mp / profile.maxMp + '%';
  $('#mptext').textContent = Math.floor(mp) + ' / ' + profile.maxMp;
  for (let i = 0; i < slots.length; i++) {
    const skill=currentSkill(training.order[i]);
    const remaining = Math.max(0, ends[skill.id] - now);
    slots[i].classList.toggle('cool', remaining > 0);
    slots[i].classList.toggle('short-mana', mp < skill.cost);
    slots[i].querySelector('em').textContent = remaining > 0 ? (remaining / 1000).toFixed(1) : '';
    slots[i].style.setProperty('--cool', remaining / (skill.cooldown * 1000) * 100 + '%');
  }
  for (const [button,end,duration] of [[attackButton,basicUntil,850],[dodgeButton,dodgeReady,2600]]) {
    const remaining=Math.max(0,end-now);
    button.classList.toggle('cool',remaining>0);
    button.style.setProperty('--cool',remaining/duration*100+'%');
    button.querySelector('em').textContent=remaining ? (remaining/1000).toFixed(1) : '';
  }
  const badge=$('#buff-status');
  badge.hidden=!buff;
  if(buff) badge.textContent='✧ '+buff.name+' · '+Math.ceil((buff.until-now)/1000)+'초';
  if(now>=bannerUntil)$('#level-banner').hidden=true;
  if (now >= notifyUntil) $('#notice').classList.remove('show');
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function face(object,dx,dz,dt) {
  if (Math.hypot(dx,dz)<.001) return;
  turn.setFromAxisAngle(upAxis,Math.atan2(dx,dz));
  object.quaternion.slerp(turn,1-Math.exp(-18*dt));
}

function reachable(record,range) {
  return record?.root && record.hostile && !record.defeated &&
    Math.abs(player.root.position.y-record.root.position.y)<3.5 &&
    distance(player.root.position,record.root.position)<=range;
}

function targetsFor(skill) {
  const position=player.root.position;
  const valid=reachable(target,skill.range);
  if(!skill.radius) return valid ? [target] : [];
  const center=profile.job.id>=2 && valid ? target.root.position : position;
  return world.actors.filter(enemy=>enemy.root&&enemy.hostile&&!enemy.defeated&&
    Math.abs(center.y-enemy.root.position.y)<3.5&&distance(center,enemy.root.position)<=skill.radius);
}

function skillColor(id){
  return ({315:0x86ed44,325:0x65cfff,416:0x8afaff,520:0xe097ff,619:0x8940ff})[id]||[0,0xffac56,0xd388ff,0x8beab9,0xff6424,0xffdb82,0x8c75ff][Math.floor(id/100)];
}
function cast(skill,index,now,quiet=false) {
  if(!profile || !player || respawnAt || now<attackUntil || now<dodgeUntil || panelOpen())return false;
  if(index>=0&&!unlocked(skill)){if(!quiet)say('레벨 '+skill.level+'에 해금됩니다');return false;}
  if(now<(index<0?basicUntil:ends[index]) || (skill.duration&&buff))return false;
  if(skill.restore&&hp>=profile.maxHp)return false;
  if(inCity()&&skill.damage){say('왕성 안전지대입니다');return false;}
  const victims=skill.damage?targetsFor(skill):[];
  if(skill.damage&&!victims.length){if(!quiet)say('사거리 안에 공격할 대상이 없습니다');return false;}
  if(mp<skill.cost){if(!quiet)say('마나가 부족합니다');return false;}
  if(index<0)basicUntil=now+850/battleStats.haste;
  else ends[index]=now+skill.cooldown*1000;
  attackUntil=now+410/battleStats.haste;
  if(index>=0&&riding)toggleMount();
  if(skill.radius)immuneUntil=Math.max(immuneUntil,now+400);
  mp-=skill.cost;
  const origin=player.root.position;
  const rates=[1.38,1.17,1.32,1.08];
  networkAction++;networkMotion=index<0?'attack':'skill';
  player.motion.play(index<0?'attack':'skill',true,(rates[index]??1.2)*battleStats.haste);
  if(index>=0){
    const heading=player.root.rotation.y;
    castDirection.set(Math.sin(heading),Math.cos(heading));
    castMotion={start:now,until:now+([190,255,190,330][index]),push:[.65,.82,0,1.12][index],
      lift:[.08,.23,.09,.48][index],trailAt:now};
  }
  if(skill.restore){
    hp=Math.min(profile.maxHp,hp+skill.restore);
    effects.burst(origin,1.7,'buff',0x73ffba);sound.play('buff');return true;
  }
  if(skill.duration){
    buff={name:skill.name,nativeId:skill.nativeId,until:now+skill.duration*1000};
    effects.burst(origin,1.55,'buff',skillColor(skill.nativeId));
    sound.play('buff');
    return true;
  }
  const selected=target;
  const goal=reachable(selected,skill.range) ? selected.root.position : victims[0].root.position;
  face(player.root,goal.x-origin.x,goal.z-origin.z,.15);
  if(index>=0&&castMotion&&distance(goal,origin)>.01)castDirection.set(goal.x-origin.x,goal.z-origin.z).normalize();
  const center=skill.radius&&profile.job.id<2?origin:goal;
  const type=skill.stagger?'ultimate':skill.radius?'area':'hit';
  effects.burst(center,skill.radius,type,skill.nativeId?skillColor(skill.nativeId):undefined);
  if(index>=0)effects.cast(origin,center,skill.nativeId,skillColor(skill.nativeId));
  const texture=profile.job.id<2?'blade':profile.job.id===2?'arrow':'magic';
  sound.play(texture);
  if(skill.radius)sound.play(type);
  const trainingBonus=items?.some(item=>item.id===910009&&item.count>0) ? 4 : 0;
  const gearBonus=profile.job.id<3?battleStats.weapon:battleStats.focus;
  let impact=0;
  for(const enemy of victims){
    if(skill.dot)enemy.affliction={until:now+skill.dot*1000,next:now+1000,power:Math.ceil(skill.damage*.15)};
    if(skill.stagger) enemy.staggerUntil=now+skill.stagger*1000;
    const critical=Math.random()<battleStats.critical+([217,329].includes(buff?.nativeId) ? .18 : 0);
    impact=Math.max(impact,critical?2:1);
    damage(enemy,Math.round((skill.damage+trainingBonus+gearBonus+crownRank*3+(profile.job.id<3?battleStats.physical:battleStats.magic))*(buff?.nativeId===630?1.22:1)*(critical?battleStats.critDamage:1)*battleStats.guildAttack),critical);
  }
  if (impact) sound.play(impact===2?'critical':'impact',texture);
  if(selected && !selected.defeated) select(selected);
  return true;
}

function useSkill(slot) {
  if(skills){const id=training.order[slot];cast(currentSkill(id),id,performance.now());}
}

function updateSkillSlots(){
  for(let i=0;i<slots.length;i++){
    const skill=currentSkill(training.order[i]);
    slots[i].querySelector('.icon').textContent=unlocked(skill)?skill.icon:'◇';
    slots[i].querySelector('small').textContent=unlocked(skill)?skill.name:'Lv. '+skill.level;
    slots[i].classList.toggle('locked',!unlocked(skill));
    slots[i].setAttribute('aria-label',(i+1)+'번 '+skill.name+(unlocked(skill)?'':' · 잠김'));
    slots[i].title=skill.name+' · '+description(skill);
  }
}

function renderSkillBook(){
  const list=$('#skill-list'), level=levelFor(xp);
  training=skillState(training,level);
  bindArts();
 function learnArt(id){
  if(sheet.check(id).reason)return;
  training.history.push(id);bindArts();updateSkillSlots();saveProgress();renderSkillBook();
  const row=$('#art-index details[data-art="'+id+'"]');if(row)row.open=true;
 }
 showArts(profile.job.id,level,skills,id=>{
 if(ends[0]>performance.now()){say('재사용 대기 중에는 교체할 수 없습니다');return;}
 training.alt=id;training.ranks[0]=1;training=skillState(training,level);bindArts();updateSkillSlots();saveProgress();renderSkillBook();$('#art-tabs button').click();
 },sheet,learnArt);
 $('#skill-points').textContent='남은 스킬 포인트 '+training.points;
  list.replaceChildren(...skills.map(base=>{
    const skill=currentSkill(base.id), row=document.createElement('section');
    row.className='skill-entry';
    const header=document.createElement('strong');
    header.textContent=skill.icon+' '+skill.name+' · '+(unlocked(skill)?'등급 '+skill.rank+' / 현재 한도 '+limit(skill.nativeId,level):'잠김');
    const detail=document.createElement('p');
    detail.textContent=skill.source+' · '+skill.range+'m · 필요 Lv. '+skill.level+' · 마나 '+skill.cost+' · 재사용 '+skill.cooldown+'초 · '+description(skill);
    const improve=document.createElement('button');
    improve.type='button';improve.textContent='강화';const next=sheet.check(skill.nativeId);improve.disabled=!!next.reason;
  improve.textContent=next.reason||('강화 '+next.cost+'점');
    improve.onclick=()=>learnArt(skill.nativeId);
    const label=document.createElement('label');
    label.textContent=' 슬롯 ';
    const select=document.createElement('select');
    select.setAttribute('aria-label',skill.name+' 슬롯');
    select.disabled=!unlocked(skill);
    for(let i=0;i<4;i++)select.add(new Option(String(i+1),String(i)));
    select.value=String(training.order.indexOf(skill.id));
    select.onchange=()=>{
      const previous=training.order.indexOf(skill.id),next=Number(select.value);
      [training.order[previous],training.order[next]]=[training.order[next],training.order[previous]];
      updateSkillSlots();renderSkillBook();saveProgress();
    };
    label.append(select);
    row.append(header,detail,improve,label);return row;
  }));
}
function basicAttack(now,quiet=false) {
  if(inCity()){say('왕성 안전지대입니다');return false;}
  if (!skills) return false;
  if (!quiet && (!target?.hostile || target.defeated)) {
    const nearest=nearestMonster(skills[0].range,true);
    if(nearest) select(nearest);
  }
  return cast({damage:Math.max(6,Math.round(skills[0].damage*.76)),range:skills[0].range,cost:0},-1,now,quiet);
}

function nearestMonster(radius,practice=false,species=null) {
  let nearest, best=radius;
  for(const enemy of world.actors) {
    if(!reachable(enemy,radius) || (!practice && enemy.practice) || (species && enemy.species!==species)) continue;
    const d=distance(player.root.position,enemy.root.position);
    if(d<=best){best=d;nearest=enemy;}
  }
  return nearest;
}

function setAuto(enabled,species=null) {
  auto=enabled;
  questHunt=enabled?species:null;
  autoButton.setAttribute('aria-pressed',String(enabled));
}

function autoHunt(now) {
  combatAim.set(0,0);
  if (!auto || stickPointer!==null || movementKeys.some(key=>keys.has(key)) || now<dodgeUntil || panelOpen() || document.activeElement===$('#chat-entry')) return;
  const enemy=nearestMonster(questHunt?42:30,false,questHunt);
  if(!enemy) return;
  if(target!==enemy) select(enemy);
  const origin=player.root.position,goal=enemy.root.position;
  if (!reachable(enemy,skills[0].range)) {
    combatAim.set(goal.x-origin.x,goal.z-origin.z).normalize();
    return;
  }
  const priorities=[2,1,3,0];
  for(const id of priorities){
    const skill=currentSkill(id);
    if(skill.restore&&hp>=profile.maxHp*.8)continue;
    if(skill.radius&&skill.stagger&&targetsFor(skill).length<2&&!enemy.boss)continue;
    if(cast(skill,id,now,true))return;
  }
  basicAttack(now,true);
}

function dodge(now) {
  if(!player || respawnAt || now<dodgeReady) return;
  dodgeDirection.copy(velocity);
  if(dodgeDirection.lengthSq()<.2) dodgeDirection.set(-Math.sin(yaw),-Math.cos(yaw));
  dodgeDirection.normalize();
  dodgeUntil=now+DODGE_TIME;
  immuneUntil=Math.max(immuneUntil,dodgeUntil);
  nextDashFx=0;
  dodgeReady=now+2600;
}

function aim(event) {
  if (!profile) return;
  const rect = renderer.domElement.getBoundingClientRect();
  screen.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  ray.setFromCamera(screen, camera);
  const objects = world.actors.filter(a => a.root && !a.defeated).map(a => a.root);
  const hit = ray.intersectObjects(objects.concat(world.batches.flat().filter(batch=>batch.visible)), true)[0];
  if (!hit) return;
  if (hit.object.isInstancedMesh && hit.object.userData.spawns) {
    const distant=hit.object.userData.spawns[hit.instanceId];
    if (distant) {visitField(distant);say(distant.name+' · 접근 중');} return;
  }
  let object = hit.object;
  while (object && !object.userData.record) object = object.parent;
  if (object) select(object.userData.record);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth,innerHeight);
}

function resetStick() {
  stickPointer = null;
  stick.set(0, 0);
  $('#knob').style.transform = 'translate(-50%, -50%)';
}

function bindInputs() {
  const canvas = renderer.domElement;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (drag || !profile || (e.pointerType === 'mouse' && ![0, 2].includes(e.button))) return;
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
  const updateStick = e => {
    if (e.pointerId !== stickPointer) return;
    const rect = joy.getBoundingClientRect();
    const limit = rect.width * 0.32;
    stick.set((e.clientX - rect.left - rect.width / 2) / limit, (e.clientY - rect.top - rect.height / 2) / limit);
    if (stick.lengthSq() > 1) stick.normalize();
    knob.style.transform = 'translate(-50%, -50%) translate(' + stick.x * limit + 'px,' + stick.y * limit + 'px)';
  };
  joy.addEventListener('pointerdown', e => {
    if (!profile || stickPointer !== null || e.button !== 0) return;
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
    if (mobilePortrait() || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    const menu={m:'field-map',i:'inventory-open',c:'stats-open',k:'skills-open',g:'guild-open'}[key];
    if(menu&&!e.repeat){e.preventDefault();$('#'+menu).click();return;}
    if(panelOpen())return;
    if (key==='r' && !e.repeat) toggleMount();
    if (!inCity() && key === 'e' && !e.repeat) interactNearby();
    if (/^[1-4]$/.test(key) && !e.repeat) useSkill(Number(key) - 1);
    if (!e.repeat && e.code==='KeyF') basicAttack(performance.now());
    if (!e.repeat && e.code==='Space' && e.target===document.body) {e.preventDefault();dodge(performance.now());}
    if (movementKeys.includes(key) || key==='shift') {
      e.preventDefault();
      keys.add(key);
    }
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  $('#chat-entry').addEventListener('focus',()=>{keys.clear();resetStick();});
  addEventListener('blur', () => { keys.clear(); resetStick(); drag = null; });
  resetStick();
  slots.forEach((button, i) => button.addEventListener('click', () => useSkill(i)));
  attackButton.addEventListener('click',()=>basicAttack(performance.now()));
  dodgeButton.addEventListener('click',()=>dodge(performance.now()));
  autoButton.addEventListener('click',()=>{if(inCity()){say('왕성 안전지대입니다');return;}stopAutoMove();setAuto(!auto);});
  $('#inventory-open').addEventListener('click', () => {
    keys.clear();
    resetStick();
    toggleHudDialog($('#inventory'));
  });
  $('#field-map').addEventListener('click',()=>{expedition?.leave();if(inCity()){$('#crown-city .district').click();return;}keys.clear();resetStick();if ($('#field-dialog').open) $('#field-dialog').close();else openField();});
  $('#talk').addEventListener('click',talk);
  sound.bind($('#audio-settings'));
  for(const [button,dialog] of [['skills-open','skill-book'],['audio-open','audio-settings']]){
    $('#'+button).addEventListener('click',()=>{
      keys.clear();resetStick();
      if(dialog==='skill-book')renderSkillBook();
      toggleHudDialog($('#'+dialog));
    });
  }
  $('#quest-confirm').addEventListener('click',()=>{const action=talkAction;talkAction=null;action?.();});
  document.addEventListener('frontier-register',({detail:id})=>{
 const mount=catalogue.find(x=>x.slot==='mount'&&x.itemId===id);
 if(!mount||!tradeInventory||!Number.isInteger(id))return;
 if(growth.owned.includes(mount.id)){say('이미 등록한 탈것입니다.');return;}
 if(tradeInventory(id,-1,()=>{
  growth.owned.push(mount.id);growth.wearing.mount=mount.id;applyGrowth(growth,true);
 }))say(mount.name+' 등록 완료 · 탑승 버튼을 누르세요');
});
document.addEventListener('frontier-potion',e=>drink(e.detail));
  $('.quest').addEventListener('click', event=>{ if (!event.target.closest('#talk')) startGuide(true); });
  $('#landscape-fullscreen').addEventListener('click', enableLandscape);
  addEventListener('resize', () => {
    if (mobilePortrait()) { keys.clear(); resetStick(); drag=null; }
  });


}

function moveOnGround(position, x, z, limit) {
  if (x === position.x && z === position.z) return false;
  const height = world.ground(x, z);
  if (height === undefined || Math.abs(height - playerGround) > limit) return false;
  playerGround = height;
  position.x = x;
  position.z = z;
  return true;
}

function settlePlayer(dt) {
  const p = player.root.position;
  const delta = playerGround - p.y;
  if (Math.abs(delta) > .025) p.y = THREE.MathUtils.damp(p.y, playerGround, 18, dt);
}

function walk(dt,now) {
  const right = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft')) + stick.x;
  const forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown')) - stick.y;
  input.set(right, forward);
  if (input.lengthSq() > 1) input.normalize();
  if (input.lengthSq() < 0.004) input.set(0, 0);
  // Input belongs to the orbit heading, independent of spring and collision motion.
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const sprint = keys.has('shift') || stick.lengthSq() > .72;
  // Camera right is the cross product of forward and world up. Pointer Y increases down the screen.
  input.set(input.x * c - input.y * s, -input.x * s - input.y * c).multiplyScalar(sprint ? 6.6 : 3.4);
  if (now<dodgeUntil) input.copy(dodgeDirection).multiplyScalar(11);
  else if(routeAim.lengthSq()) input.copy(routeAim).multiplyScalar(6.6);
  else if(combatAim.lengthSq()) input.copy(combatAim).multiplyScalar(6.6);
  // Movement speed is supplied by the mount.
  if (riding&&now>=dodgeUntil) input.multiplyScalar(battleStats.mountRate);
  if(castMotion&&now<castMotion.until&&now>=dodgeUntil){
    const fraction=(now-castMotion.start)/(castMotion.until-castMotion.start);
    input.addScaledVector(castDirection,castMotion.push*7*(1-fraction));
  }
  const steering=autoMove && now>=dodgeUntil;
  if(steering) velocity.copy(routeAim).multiplyScalar(Math.min(input.length(),trail.remaining/dt || 0));
  else velocity.lerp(input,1-Math.exp(-(now<dodgeUntil?35:16)*dt));
  if (velocity.lengthSq() < (steering ? 1e-10 : 0.08)) {
    player.motion.play('idle');
    return;
  }
  const p = player.root.position;
  const previousX = p.x, previousZ = p.z;
  const x = previousX + velocity.x * dt, z = previousZ + velocity.y * dt;
  const limit = Math.max(0.24, dt * 11);
  if(steering){
    const count=Math.ceil(velocity.length()*dt/stride);
    for(let i=1;i<=count;i++){
      if(!moveOnGround(p,previousX+(x-previousX)*i/count,previousZ+(z-previousZ)*i/count,stepLimit))break;
    }
  }
  if (steering ? p.x!==previousX || p.z!==previousZ :
      moveOnGround(p,x,z,limit)||moveOnGround(p,x,p.z,limit)||moveOnGround(p,p.x,z,limit)) {
    face(player.root,p.x-previousX,p.z-previousZ,dt);
    player.motion.play(riding?'idle':velocity.lengthSq() > 19 ? 'run' : 'walk');
  }
}

const choices=[[910004,31015,31016],[910010,31017,8101,8102,8103,8104,8105,8106]];
let refreshBelt=()=>{},drink=()=>false;
function bindBelt(){
  const key='frontier.belt.'+playerId;
  let state={limits:[0,0],until:0};
  try{const data=JSON.parse(localStorage.getItem(key));if(data?.limits?.length===2)state=data;}catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(state));}catch{}};
  const belt=document.createElement('div'),settings=document.createElement('dialog');
  belt.id='belt';settings.id='belt-settings';settings.className='progress-modal';
  settings.innerHTML='<h3>물약 자동 사용</h3><p>설정한 비율 이하에서 사용 · HP 우선 · 물약별 공용 대기시간 적용</p>';
  const count=id=>items?.find(i=>i.id===id)?.count||0;
  const flasks=choices.map((ids,i)=>ids.includes(state.selected?.[i])?state.selected[i]:ids[0]);
 const buttons=flasks.map((id,i)=>{
    const label=i?'MP':'HP',button=document.createElement('button');
    button.onclick=()=>drink(flasks[i]);button.title=label+' 물약 사용';belt.append(button);
    const row=document.createElement('label'),select=document.createElement('select');
    row.textContent=label+' 물약 ';select.add(new Option('자동 끔','0'));
    for(let n=10;n<=90;n+=10)select.add(new Option(n+'%',n));
    select.value=state.limits[i];select.onchange=()=>{state.limits[i]=+select.value;persist()};
    const pick=document.createElement('select');
 for(const key of choices[i]){const p=rewardItem(key,profile.job.id);pick.add(new Option(p.name+' · '+(p.delay||8)+'초',String(key)))}
 pick.value=String(id);pick.onchange=()=>{flasks[i]=Number(pick.value);state.selected=flasks;persist()};
 select.className='threshold';pick.className='flask-type';row.append(pick,select);settings.append(row);return button;
  });
  const gear=document.createElement('button');gear.textContent='설정';gear.onclick=()=>settings.showModal();belt.append(gear);
  const done=document.createElement('button');done.textContent='확인';done.onclick=()=>settings.close();settings.append(done);
  $('#play-screen').append(belt,settings);
  drink=id=>{
    const i=choices.findIndex(ids=>ids.includes(id)),now=Date.now();
    if(i<0||!hp||respawnAt||now<state.until||!count(id)||!tradeInventory)return false;
    if(i?mp>=profile.maxMp:hp>=profile.maxHp)return false;
    return tradeInventory(id,-1,()=>{
      const p=rewardItem(id,profile.job.id);
     if(i)mp=Math.min(profile.maxMp,mp+(p.amount||35));else hp=Math.min(profile.maxHp,hp+(p.amount||45));
      state.until=now+(p.delay||8)*1000;persist();say(p.name+' 사용');
    });
  };
  let due=0;
  refreshBelt=now=>{
    if(now<due)return;due=now+150;
    const wait=Math.ceil((state.until-Date.now())/1000);
    buttons.forEach((button,i)=>{
      const id=flasks[i],limit=state.limits[i],qty=count(id);
      const text=(i?'MP ':'HP ')+qty+'\n'+(wait>0?wait+'초':limit?limit+'%':'수동');
      if(button.textContent!==text)button.textContent=text;
      button.disabled=!qty||wait>0;button.title=rewardItem(id,profile.job.id).name;
      if(limit&&qty&&wait<=0&&!panelOpen()&&(i?mp/profile.maxMp:hp/profile.maxHp)*100<=limit)drink(id);
    });
  };
}
let engagedUntil=0;
// Passing through a choke point must not pull a new pack. Existing fights
// and already telegraphed boss attacks still resolve normally.
function travelling(now){
  const goal=trail.target?.root?.position??trail.target;
  return autoMove && goal && now>engagedUntil && routeAim.lengthSq()>0 &&
    (!trail.target.hostile || distance(player.root.position,goal)>9);
}
function incoming(amount,now,magic=false) {
  engagedUntil=now+5000;
  if(respawnAt)return;
  if(now<immuneUntil){
    if(now-lastEvade>220){
      lastEvade=now;
      floating.show('EVADE · 무적 회피!',()=>player.root.position,'evade',940);
      chat?.system('공격을 무적 회피했습니다.');
    }
    return;
  }
  if(battleStats.evade>0&&Math.random()<battleStats.evade){
    floating.show('회피',()=>player.root.position,'evade');
    return;
  }
  if(buff?.nativeId===115)amount*=.8;
  if(buff?.nativeId===427){const absorbed=Math.min(Math.floor(mp),Math.ceil(amount*.4));mp-=absorbed;amount-=absorbed}
  const applied=Math.max(1,amount-(magic?battleStats.resist:battleStats.defense));
  hp=Math.max(0,hp-applied);
  floating.show('−'+applied,()=>player.root.position,'taken');
  shakeUntil=Math.max(shakeUntil,now+125);
  if(hp){player.motion.play('hit',true);return;}
  player.motion.play('die',true);
  respawnAt=now+Math.min(2200,1000*player.motion.duration('die'));
  velocity.set(0,0);
}

let bossPattern;
function updateBoss(now) {
  if(bossPattern && (bossPattern.enemy.defeated || now>=bossPattern.end)){
    const {enemy,ring}=bossPattern;
    const point=ring.position.clone();
    scene.remove(ring);
    ring.geometry.dispose();
    ring.material.dispose();
    bossPattern=null;
    if(!enemy.defeated){
      effects.burst(point,5.3,'ultimate');
      sound.play('ultimate');
      if(distance(point,player.root.position)<=5.3&&Math.abs(point.y-player.root.position.y)<3)incoming(21,now,true);
    }
  }
  if(bossPattern || respawnAt || travelling(now))return;
  const enemy=world.actors.find(e=>e.boss&&e.root&&!e.defeated&&now>=(e.patternAt??0)&&distance(e.root.position,player.root.position)<11);
  if(!enemy)return;
  enemy.patternAt=now+7300;
  const ring=marker(0xff5745,5.3);
  ring.position.copy(enemy.root.position);
  ring.position.y+=.2;
  bossPattern={enemy,ring,end:now+1050};
}

function enemies(dt,now) {
  updateBoss(now);
  for (const enemy of world.actors) {
    enemy.motion.update(dt,enemy.speed ?? 0);
    if(enemy.flash)enemy.flash.value=Math.max(0,(enemy.flashUntil-now)/155)||0;
    enemy.speed=0;
    const dot=enemy.affliction;
    if(dot && (enemy.defeated||now>dot.until||respawnAt))enemy.affliction=null;
    else if(dot && now>=dot.next){dot.next+=1000;damage(enemy,dot.power)}
    if (!profile || !enemy.hostile || enemy.practice || enemy.defeated || respawnAt) continue;
    if((enemy.staggerUntil??0)>performance.now())continue;
    const p = enemy.root.position, goal = player.root.position;
    const d = distance(p, goal);
    enemy.cool -= dt;
    if(travelling(now)){enemy.motion.play('idle');continue;}
    if(d<7 && Math.abs(p.y-goal.y)<4)engagedUntil=now+3500;
    if (d < 7 && Math.abs(p.y - goal.y) < 4 && d > 2) {
      face(enemy.root,goal.x-p.x,goal.z-p.z,dt);
      const moved=world.place(enemy.root, p.x + (goal.x - p.x) / d * dt * 2.1,
        p.z + (goal.z - p.z) / d * dt * 2.1, 0.33);
      enemy.x = p.x;
      enemy.z = p.z;
      enemy.speed=moved ? 2.1 : 0;
      enemy.motion.play(moved ? 'walk' : 'idle');
    } else if (d <= 2 && Math.abs(p.y - goal.y) < 2 && enemy.cool <= 0) {
      face(enemy.root,goal.x-p.x,goal.z-p.z,.15);
      enemy.cool = 1.8;
      enemy.motion.play('attack', true);
      incoming(enemy.attack??(enemy.boss?11:5),now);
    } else {
      if(d<=2 && Math.abs(p.y-goal.y)<2) face(enemy.root,goal.x-p.x,goal.z-p.z,dt);
      enemy.motion.play('idle');
    }
  }
}

const mobilePortrait = () => matchMedia('(pointer: coarse) and (orientation: portrait)').matches;

async function enableLandscape() {
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.(); } catch {}
  try { await globalThis.screen.orientation?.lock?.('landscape'); } catch {}
  $('#rotation-status').textContent = mobilePortrait() ? '기기를 직접 가로로 돌려 주세요.' : '';
}

function guideNpc() {
  return world.records.find(actor=>actor.guide);
}

function startGuide(move=false) {
    expedition?.leave();
  fieldGoal=null;
  const chapter=chapters[quest.chapter];
  if(!chapter) return;
  routeToGuide=quest.phase!=='active';
  const goal=routeToGuide ? guideNpc() : chapter.type==='visit' ? SANCTUARY :
    world.records.filter(actor=>actor.species===chapter.target&&!actor.defeated)
      .sort((a,b)=>distance(a,player.root.position)-distance(b,player.root.position))[0];
  if(goal){
    trail.start(goal);
    if(move){
      setAuto(false);
      autoMove=true;
      routeWatch=null;
      $('#auto-move-status').hidden=false;
    }
  }
  else say('주변이 잠잠합니다. 잠시 후 다시 살펴보세요.');
}

function refreshQuest() {
  const chapter=chapters[quest.chapter];
  $('#talk').hidden=!chapter;
  $('#quest-guide').disabled=!chapter;
  $('#quest-title').textContent=chapter ? (quest.chapter+1)+'장 · '+chapter.title : '황혼 평원 이야기 완료';
  $('#questText').textContent=!chapter ? '['+TITLE+'] 칭호를 획득했습니다.' :
    chapter.minLevel && levelFor(xp)<chapter.minLevel ? chapter.minLevel+'레벨에 개방 · 지도를 눌러 사냥터를 선택하세요.' :
    quest.phase==='available' ? GUIDE_NAME+'을 만나 퀘스트를 받으세요.' :
    quest.phase==='ready' ? GUIDE_NAME+'에게 돌아가 결과를 보고하세요.' :
    chapter.type==='visit' ? SANCTUARY.name+'에 도달하세요.' :
    chapter.name+' 처치 '+quest.progress+'/'+chapter.count+(chapter.target==='boar'?' · 발굽 확보':'');
}

function finishConversation() {
  const chapter=chapters[quest.chapter];
  if(!chapter || !atNpc(guideNpc()) || panelOpen()) return;
  keys.clear();
  resetStick();
  trail.stop();
  stopAutoMove();
  routeToGuide=false;
  if(chapter.minLevel && levelFor(xp)<chapter.minLevel){
    $('#quest-dialog-copy').textContent=chapter.minLevel+'레벨부터 수락할 수 있습니다. 지도에서 현재 레벨에 맞는 사냥터를 선택하세요.';
    $('#quest-confirm').textContent='확인';talkAction=null;$('#quest-dialog').showModal();return;
  }
  const claim=quest.phase==='ready' || (quest.phase==='available' && chapter.type==='talk');
  const accept=quest.phase==='available'&&!claim;
  $('#quest-dialog-copy').textContent=quest.phase==='ready' ?
    '여명의 요새가 네 공을 기억하겠다. 약속한 보상을 받아라.' :
    quest.phase==='active' ? '서두를 필요는 없다. 준비를 갖추고 임무를 마친 뒤 돌아와라.' : chapter.npc;
  $('#quest-confirm').textContent=claim?'보상 받기':accept?'퀘스트 수락':'확인';
  talkAction=claim?claimChapter:accept?()=>{
    quest.phase='active';
    refreshQuest();
    saveProgress();
    startGuide();
  }:null;
  $('#quest-dialog').showModal();
}

function talk() {
  const guide=guideNpc();
  if(guide && distance(guide,player.root.position)<=6) finishConversation();
  else if(guide) visitField(guide);
}

function claimChapter() {
  const chapter=chapters[quest.chapter];
  if(!chapter || (quest.phase!=='ready' && !(quest.phase==='available'&&chapter.type==='talk'))) return;
  quest=questState({chapter:quest.chapter+1,phase:'available',contract:quest.contract});
  if(quest.phase==='complete')setTimeout(()=>say('지도에서 케테르 왕성으로 이동해 경비대장에게 보고하세요'),2200);
  const before=levelFor(xp);
  const earned=earn(chapter.xp*battleStats.guildXp);
  if(growth.guild)growth.guild.xp+=16;
  sound.play('quest');
  if(levelFor(xp)>before)levelUp();
  gold+=chapter.gold;
  document.dispatchEvent(new CustomEvent('frontier-loot',{detail:chapter.rewards.map(id=>({...rewardItem(id,profile.job.id),count:id===910004?3:1}))}));
  progressHud();
  refreshQuest();
  saveProgress();
  const notice=chapter.title+' 완료 · 경험치 +'+earned+(chapter.gold?' · 골드 +'+chapter.gold:'');
  chat?.system(notice);
  say(notice);
  if(chapters[quest.chapter]) startGuide();
}

function recordObjective(record) {
  const chapter=chapters[quest.chapter];
  if(quest.phase!=='active'||!chapter||chapter.type!=='kill'||record.species!==chapter.target) return false;
  quest.progress=Math.min(chapter.count,quest.progress+1);
  if(quest.progress===chapter.count){
  quest.phase='ready';
  setAuto(false);combatAim.set(0,0);select(null);
  startGuide(true);
 }
  else if(trail.target?.defeated) startGuide();
  refreshQuest();
  return chapter.target==='boar';
}

function checkExploration(p) {
  if(quest.phase!=='active'||chapters[quest.chapter]?.type!=='visit'||distance(p,SANCTUARY)>SANCTUARY.radius) return;
  quest.progress=1;
  quest.phase='ready';
  refreshQuest();
  saveProgress();
  const automatic=autoMove;
  stopAutoMove();
  startGuide(true);
  say(SANCTUARY.name+' 발견');
}

function damage(record, amount, critical=false) {
  if(record.defeated) return;
  const now=performance.now(), point=record.root.position.clone();
  floating.show((critical?'치명타 ':'')+amount,point,critical?'critical':'normal');
  effects.burst(point,0,'slash');
  if (critical) effects.burst(point.clone().add(new THREE.Vector3(0, .42, 0)), 0, 'slash');
  stopUntil = Math.max(stopUntil, now + (critical ? 86 : 44));
  shakeUntil=Math.max(shakeUntil,now+(critical?190:135));
  impactAxis.subVectors(point,player.root.position).setY(0);
  if(impactAxis.lengthSq()<.0001)impactAxis.set(1,0,0);
  else impactAxis.normalize();
  record.flashUntil = now + (critical ? 175 : 102);
  if(record.flash)record.flash.value=1;
  engagedUntil=performance.now()+5000;
  record.hp = Math.max(0, record.hp - amount);
  if (!record.hp) {
    record.defeated = true;
    record.motion.play('die', true);
    sound.play('defeat');
    record.removeAt = performance.now() + Math.min(2200, 1000 * record.motion.duration('die'));
    mp = Math.min(profile.maxMp, mp + 5);
    if (!record.practice) {
      record.respawnAt=performance.now()+18000;
      const gain=Math.round((record.xp??(5+(record.level||1)*3))*battleStats.guildXp);
      if(growth.guild)growth.guild.xp+=8;
      const before=levelFor(xp);
      const earned=earn(gain);
      // earn updates both the chart total and the server save value.
      if(levelFor(xp)>before)levelUp();
      gold+=2+(record.level||1)+(growth.wearing.pet?2:0);
      progressHud();
      const drops=[{...rewardItem(900001,profile.job.id),count:growth.wearing.pet?2:1}];
      const found=fieldDrop(record.species,items,Math.random());
      if(found) drops.push({...rewardItem(found,profile.job.id),count:1});
      if(record.species==='expedition')expedition.kill();
        const advancedContract=countWatcher(quest.contract,record.species);
    if(advancedContract && quest.contract.phase==='ready' && quest.phase!=='ready'){
      const issuer=world.records.find(n=>n.id==='aran');if(issuer)visitField(issuer);
    }
    if(advancedContract) chat?.system('정찰 의뢰 · 감시병 '+quest.contract.kills+'/3'+(quest.contract.phase==='ready'?' · 아란에게 보고하세요.':''));
      if(recordObjective(record)) drops.push({...rewardItem(910007,profile.job.id),count:1});
      document.dispatchEvent(new CustomEvent('frontier-loot',{detail:drops}));
      saveProgress();
      const notice=record.name+' 처치 · 경험치 +'+earned+(growth.wearing.pet?' · 펫이 전리품 2개 회수':' · 전리품 +1');
      chat?.system(notice);
    }
  } else {
    record.motion.play("hit", true);
  }
  select(record);
}

function minimap() {
  $('#region-name').textContent=distance(player.root.position,START)<45 ? BASTION : distance(player.root.position,SANCTUARY)<23 ? SANCTUARY.name : '황혼 평원';
  const nearby=target ?? world.actors.find(record=>record.guide);
  $('#map-marker').textContent=nearby?.name ? nearby.name+' · 지도' : '사냥터 지도';
  const canvas = $('#minimap');
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const center = size / 2;
  const p = player.root.position;
  const scale = .52;
  ctx.fillStyle = '#1c2624';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 6) for (let x = 0; x < size; x += 6) {
    const height = world.ground(p.x + (x - center) / scale, p.z + (y - center) / scale);
    if (height === undefined) continue;
    ctx.fillStyle = 'hsl(83 21% ' + Math.max(19, Math.min(53, 19 + (height - 55) * .53)) + '%)';
    ctx.fillRect(x, y, 6, 6);
  }
  for (const r of [...world.actors,...world.distant]) {
    if (r.defeated) continue;
    const pos=r.root?.position??r.previewPosition;
    const x=center+(pos.x-p.x)*scale, y=center+(pos.z-p.z)*scale;
    ctx.fillStyle = r.hostile ? '#e78468' : r.guide ? '#ffe28a' : '#aee4db';
    ctx.beginPath();
    ctx.arc(x, y, r.guide ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  for(const point of [gate,trainingGate]){
    ctx.strokeStyle='#61faff';ctx.lineWidth=2;ctx.beginPath();
    ctx.arc(center+(point.x-p.x)*scale,center+(point.z-p.z)*scale,4,0,Math.PI*2);ctx.stroke();
  }
  ctx.save();
  ctx.translate(center, center);
  ctx.rotate(-yaw);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(-5, 6);
  ctx.lineTo(5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function updateCamera(dt) {
  const p = player.root.position;
  const shoulder = .58;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  cameraFocus.set(p.x + c * shoulder, p.y + 1.25 + (riding?.76:0), p.z - s * shoulder);
  shoulderTarget.set(cameraFocus.x + s * 6.1, p.y + 2.05 + pitch * 4.2, cameraFocus.z + c * 6.1);
  cameraArm.subVectors(shoulderTarget, cameraFocus);
  const distance = cameraArm.length();
  cameraArm.normalize();
  cameraRay.set(cameraFocus, cameraArm);
  let arm = distance;
  for (const box of world.obstacles) {
    // Ignore a volume containing the player, e.g. a walkable building interior.
    if (box.containsPoint(cameraFocus)) continue;
    const hit = cameraRay.intersectBox(box, hitPoint);
    if (hit) arm = Math.min(arm, Math.max(.6, hit.distanceTo(cameraFocus) - .26));
  }
  for (let t = .45; t < arm; t += .35) {
    cameraRay.at(t, hitPoint);
    const floor = world.ground(hitPoint.x, hitPoint.z);
    if (floor !== undefined && hitPoint.y - floor < .28) {
      arm = Math.max(.55, t - .25);
      break;
    }
  }
  cameraReach = cameraReady ? THREE.MathUtils.damp(cameraReach, arm, arm < cameraReach ? 18 : 5, dt) : arm;
  cameraRay.at(cameraReach, cameraPosition);
  if (!cameraReady) {
    camera.position.copy(cameraPosition);
    cameraTarget.copy(cameraFocus);
    cameraReady = true;
  } else {
    const damp = THREE.MathUtils.damp;
    camera.position.set(damp(camera.position.x, cameraPosition.x, 13, dt),
      damp(camera.position.y, cameraPosition.y, 13, dt), damp(camera.position.z, cameraPosition.z, 13, dt));
    cameraTarget.set(damp(cameraTarget.x, cameraFocus.x, 13, dt),
      damp(cameraTarget.y, cameraFocus.y, 13, dt), damp(cameraTarget.z, cameraFocus.z, 13, dt));
  }
  camera.lookAt(cameraTarget);
}

let steeringTime=0;
  function driveQuest(position,now){
  if(!autoMove)return;
  if(trail.failed){stopAutoMove();trail.stop();say('경로를 찾지 못했습니다. 다른 목적지를 선택하세요.');return}
  if(!trail.target){stopAutoMove();return}
  if(trail.search||!trail.points.length){routeAim.set(0,0);if(routeWatch)routeWatch.since=now;return}
  trail.direction(position,routeAim);
  if(!routeWatch || distance(position,routeWatch.position)>.65){
    routeWatch={position:position.clone(),since:now,attempt:0};
  }else if(now-routeWatch.since>1250){
    if(routeWatch.attempt>=2){trail.stop();
      stopAutoMove();
      say('자동 이동 경로가 막혔습니다. 위치를 옮긴 뒤 다시 시도하세요.');
    }else{
      trail.start(trail.target,routeWatch.attempt+1);
      routeWatch={position:position.clone(),since:now,attempt:routeWatch.attempt+1};
    }
  }
}

function frame(now) {
  if(inCity()){requestAnimationFrame(frame);return}
  const elapsed=last?Math.min(.05,(now-last)/1000):0;
  const dt=now<stopUntil?0:elapsed;
  last = now;
  if (respawnAt && now >= respawnAt) {
    respawnAt = 0;
    fieldGoal=null; routeToGuide=false;
    stopAutoMove();
    trail.stop();
    if(questHunt)setAuto(false);
    buff=null;
    hp = profile.maxHp;
    if(riding)toggleMount();
    expedition?.leave();world.place(player.root, START.x, START.z);
    playerGround = player.root.position.y;
    velocity.set(0, 0);
    cameraReady = false;
    say('기지에서 다시 일어났습니다');
  }
  if (dt>0 && !respawnAt && !mobilePortrait()) {
    if(autoMove && manualMovement()) stopAutoMove();
    if(!panelOpen() && document.activeElement!==$('#chat-entry')){
      const position=player.root.position;
      steeringTime+=dt*1000;driveQuest(position,steeringTime);
      if(autoMove) combatAim.set(0,0);
      else autoHunt(now);
      walk(dt,now);
    }
  }
  settlePlayer(dt);
  if (now >= layoutTimer) {
    for(const record of world.records) {
      if(!record.respawnAt || record.respawnAt>now || record.root) continue;
      record.respawnAt=0;
      record.defeated=false;
      record.hp=record.max;
      record.x=record.home.x;
      record.z=record.home.z;
    }
    world.updateActors(player.root.position,target);
    minimap();
    if(!expedition?.active)world.considerField(player.root.position, () => say('필드 일부를 불러오지 못했습니다'));
    layoutTimer = now + 250;
  }
  if(dt>0)enemies(dt,now);
  refreshBelt(now);
  if(now<dodgeUntil&&now>=nextDashFx){
    effects.burst(player.root.position,.72,'dash');
    nextDashFx=now+85;
  }
  let lift=now<dodgeUntil ? .14*Math.sin(Math.PI*(dodgeUntil-now)/DODGE_TIME) : 0;
  if(castMotion&&now>=castMotion.until)castMotion=null;
  if(castMotion){
    const phase=(now-castMotion.start)/(castMotion.until-castMotion.start);
    lift+=Math.sin(Math.PI*Math.max(0,Math.min(1,phase)))*castMotion.lift;
    if(now>=castMotion.trailAt){
      effects.burst(player.root.position,.6,'weapon');
      castMotion.trailAt=now+65;
    }
  }
  if(riding&&velocity.length()>3&&now>=nextDust){
    effects.burst(player.root.position,.7,'dash');nextDust=now+135;
  }
  player.motion.update(dt,velocity.length(),lift+(riding?1.22:0));
  player.vanity?.update(elapsed,now,velocity.length(),riding);
  effects.trace(castMotion ? player.equipment?.find(x=>!x.name.includes("quiver")) : null);
  mp = Math.min(profile.maxMp, mp + dt * 1.35);
  if(buff&&now>=buff.until)buff=null;
  if(!respawnAt)hp=Math.min(profile.maxHp,hp+battleStats.regen*dt);
  if (target && (!target.root || target.defeated)) select(null);
  if (target) {
    targetMarker.position.copy(target.root.position);
    targetMarker.position.y += 0.12;
  }
  const p=player.root.position;
  effects.update(elapsed,p,Boolean(buff),now);
  const boss=world.actors.some(enemy=>enemy.boss&&enemy.root&&!enemy.defeated&&distance(enemy.root.position,p)<22);
  sound.setRegion(boss?'lord':distance(p,START)<45?'bastion':'plains');
  updateCamera(dt);
  checkExploration(p);

    if(!panelOpen()&&!mobilePortrait()&&!respawnAt){
    const chapter=chapters[quest.chapter];
    const radius=fieldGoal===gate?2.7:routeToGuide||fieldGoal?.id==='aran'?5.9:fieldGoal?4:chapter?.type==='kill'?5:SANCTUARY.radius;
    trail.update(world,p,now,()=>{
      const automatic=autoMove;
      stopAutoMove();
      if(fieldGoal){
        const goal=fieldGoal;fieldGoal=null;
        if(goal.passage){expedition.advance(goal);return}
          if(goal===gate){enterCity();return}
        if(goal.guide || goal.trainer || serviceFor(goal)) visitField(goal);
        else if(goal.hostile && goal.root && !goal.defeated) select(goal);
        else say(goal.name+' 도착');
      } else if(routeToGuide) finishConversation();
      else if(automatic&&chapter?.type==='kill') setAuto(true,chapter.target);
    },radius,autoMove);
  }
  if(inCity()){requestAnimationFrame(frame);return}
  if(!panelOpen())expedition?.tick();
    gatePrompt.hidden=Math.min(distance(p,gate),distance(p,trainingGate))>5;
  gateRing.material.opacity=.74+.22*Math.sin(now*.004);
  const amplitude=Math.max(0,(shakeUntil-now)/190)*.049;
  shakes.copy(impactAxis).multiplyScalar(Math.sin(now*.12)*amplitude);
  shakes.y=Math.cos(now*.153)*amplitude*.56;
  camera.position.add(shakes);
  updateNameplates(world,camera,$('#nameplates'),quest.phase,quest.contract.phase);
  if(!expedition?.active)multiplayer?.update(elapsed,now,camera);
  floating.update(camera,now);
  sun.position.set(p.x - 12, p.y + 22, p.z + 11);
  sun.target.position.copy(p);
  if (now>=nextSaveAt) { nextSaveAt=now+5000;saveProgress(); }
  hud(now);
  composer.render(elapsed);
  camera.position.sub(shakes);
  camera.updateMatrixWorld();
  requestAnimationFrame(frame);
}

export async function enterVillage(selected, model, progress, saved=null) {
  profile = selected;
  profile.baseHp=profile.maxHp;
  profile.baseMp=profile.maxMp;
  growth=advancement(saved?.growth,levelFor(saved?.xp??0));
  battleStats=attributes(profile,growth);
  profile.maxHp=battleStats.maxHp;
  profile.maxMp=battleStats.maxMp;
  skills = profile.job.skills;
  hp = saved?.hp>0 ? Math.min(saved.hp,profile.maxHp) : profile.maxHp;
  mp = saved?.mp==null ? profile.maxMp : Math.min(saved.mp,profile.maxMp);
  xp=saved?.xp ?? 0;
  exactXP=experience(xp,saved?.growth?.exactXP).total;
  training=skillState(saved?.skills,levelFor(xp));bindArts();
  gold=saved?.gold ?? 0;
  playerId=saved?.id ?? globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  if (saved?.position) yaw=saved.position.yaw;
  scene = new THREE.Scene();
  effects=combatEffects(scene,profile.job.color);
  scene.background = new THREE.Color(0xa5b7ae);
  scene.fog = new THREE.FogExp2(scene.background, 0.0048);
  world = new World(scene);
  trail = new QuestTrail(scene);
  if (matchMedia('(pointer: coarse)').matches) globalThis.screen.orientation?.lock?.('landscape')?.catch(()=>{});
  targetMarker = marker(0xffd884, .83);
  targetMarker.visible = false;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setClearColor(scene.background);
    $('#game').appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xd4e8fa, 0x807055, 1.48));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.13;
    composer=makePipeline(renderer,scene,camera);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun = new THREE.DirectionalLight(0xffe2b9, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius=2;
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 55 });
    sun.shadow.normalBias = 0.035;
    sun.position.set(-5, 11, 4);
    scene.add(sun, sun.target);
    resize();
    addEventListener('resize', resize);
    const [equipment] = await Promise.all([loadEquipment(profile.job.id), world.initialize(progress)]);
    player = world.actor(model, 1.85, profile.job.color);
    attachEquipment(player, equipment);
    player.wearing=growth.wearing;
    vanity(player,growth.wearing,scene);
    items=await showInventory(profile,player,model,()=>({hp,mp}),saved?.items,value=>{items=value;applyGrowth(growth);saveProgress();},(trade,view)=>{tradeInventory=trade;bagView=view;});
    bindBelt();
  openField=fieldPanel({read:()=>({position:player.root.position,people:world.records,gold,items:bagView?.()||items,job:profile.job.id,contract:quest.contract}),go:visitField,exchange:fieldTrade,contractAction:fieldContract});
    applyGrowth(growth);
    progressionPanels({profile,avatar:model,actor:player,read:()=>growth,level:()=>levelFor(xp),items:()=>bagView?.()??items,
      write:state=>{applyGrowth(state,true);saveProgress();},notify:say,toggleMount});
    player.root.rotation.y = yaw + Math.PI;
    const spawn=saved?.hp===0 ? null : saved?.position;
    if(spawn && world.ground(spawn.x,spawn.z)===undefined) {
      world.fieldStarted=true;
      await Promise.allSettled([world.loadTile(true),world.loadProps(true)]);
    }
    if ((!spawn || !world.place(player.root,spawn.x,spawn.z)) && !world.place(player.root,START.x,START.z)) {
      throw new Error('Starting terrain unavailable');
    }
    playerGround = player.root.position.y;
    updateSkillSlots();
    floating=floatingText($('#battle-floats'));
    chat=setupChat({author:profile.name,onSay:text=>floating.show(text,()=>player.root.position,'speech',4200)});
    multiplayer=connectWorld({profile,world,scene,layer:$('#nameplates'),floating,read:()=>{
      const {x,y,z}=player.root.position;
      const speed=velocity.length();
      return {x,y,z,yaw:player.root.rotation.y,
        action:networkAction,motion:performance.now()<attackUntil?networkMotion:speed>4.35?'run':speed>.3?'walk':'idle',
        riding,wearing:growth.wearing.mount?{...growth.wearing,mount:'dusk-runner'}:growth.wearing,gear:networkEquipment(player.networkGear),guild:growth.guild?.name??''};
    }});
    document.addEventListener('frontier-loot',event=>{
      const loot=Array.isArray(event.detail)?event.detail:[event.detail];
      if(loot.some(item=>item?.name))sound.play('loot');
      for(const item of loot)if(item?.name)chat.system(item.name+' ×'+item.count+' 획득');
    });
    $('#heroName').textContent = profile.name;
    progressHud();
    $('#quest-speaker').textContent=GUIDE_NAME;
    quest=questState(saved?.quest);
    progressHud();
    refreshQuest();
    world.updateActors(player.root.position, null);
    minimap();
    bindInputs();
    saveEnabled=true;
    saveProgress(!saved);
    gateRing=marker(0x4bfaff,1.9);
  gateRing.position.set(gate.x,world.ground(gate.x,gate.z)+.18,gate.z);
  const arch=new THREE.Mesh(new THREE.TorusGeometry(1.55,.12,12,48),gateRing.material);
  arch.position.copy(gateRing.position);arch.position.y+=1.45;arch.rotation.y=Math.PI/2;scene.add(arch);
  expedition=expeditions({world,scene,player,travel:visitField,notify:say,canEnter:()=>!respawnAt&&!inCity(),reset(origin){
    fieldReturn=origin;keys.clear();resetStick();setAuto(false);stopAutoMove();trail.stop();select(null);
    fieldGoal=null;routeToGuide=false;combatAim.set(0,0);velocity.set(0,0);playerGround=player.root.position.y;cameraReady=false;layoutTimer=0;
  }});
  const portal=arch.clone();portal.position.set(trainingGate.x,world.ground(trainingGate.x,trainingGate.z)+1.6,trainingGate.z);
  portal.rotation.y=0;scene.add(portal);
  gatePrompt=document.createElement('button');gatePrompt.hidden=true;gatePrompt.textContent='케테르 왕성 · 포탈 입장';
  gatePrompt.style.cssText='position:absolute;bottom:26%;left:50%;transform:translateX(-50%);z-index:8;padding:12px;color:#aaffff;background:#112d40eb;pointer-events:auto';
  gatePrompt.onclick=()=>{if(Math.min(distance(player.root.position,gate),distance(player.root.position,trainingGate))<=5)enterCity()};$('#play-screen').append(gatePrompt);
  enterCity=capital(playerId,()=>quest.phase==='complete',rank=>{crownRank=rank},()=>{
      keys.clear();resetStick();setAuto(false);stopAutoMove();trail.stop();select(null);
    velocity.set(0,0);saveProgress();
   fieldReturn=player.root.position.clone();gatePrompt.hidden=true;$('#play-screen').classList.add('capital-active');
    $('#region-name').textContent='케테르 왕성';
  },player,()=>visitField(gate),{
    leave(){fieldReturn=null;minimap();keys.clear();resetStick();velocity.set(0,0);$('#play-screen').classList.remove('capital-active');},
    tick(now,dt,heading,p){
      const x=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))+stick.x;
      const z=Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'))+stick.y;
      const c=Math.cos(heading),s=Math.sin(heading);
      velocity.set(x*c+z*s,z*c-x*s).clampLength(0,1).multiplyScalar(6*(riding?battleStats.mountRate:1));
      if(now<dodgeUntil)velocity.copy(dodgeDirection).multiplyScalar(12);
      if(panelOpen()||mobilePortrait())velocity.set(0,0);
      if(buff&&now>=buff.until)buff=null;
      mp=Math.min(profile.maxMp,mp+dt*1.35);hud(now);
      $('#map-marker').textContent=Math.round(p.x)+' · '+Math.round(-p.z);
      return {x:velocity.x,z:velocity.y,manual:velocity.lengthSq()>.01,speed:velocity.length(),mounted:riding};
    }
  });
    nextSaveAt=performance.now()+5000;
    addEventListener('pagehide',()=>saveProgress());
    document.addEventListener('visibilitychange',()=>{if(document.hidden) saveProgress();});
    layoutTimer = 0;
    hud(performance.now());
    requestAnimationFrame(frame);
  } catch (error) {
    scene.clear();
    removeEventListener('resize', resize);
    if (renderer) {
      composer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
    profile = null;
    throw error;
  }
}
