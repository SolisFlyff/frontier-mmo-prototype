import { rewardItem, watcherGoal } from './frontier-quests.js?v=hunt3';
import { toggleHudDialog } from './hud-dialogs.js?v=accounts1';

export const destinations = [
  {id:'wolves',name:'동쪽 초소',detail:'황혼 늑대',x:3719,z:-554},
  {id:'boars',name:'보급로',detail:'붉은갈기 멧돼지',x:3734,z:-582},
  {id:'ruins',name:'무너진 성소',detail:'성소 감시병 · 평원 군주',x:3768.66,z:-557.76},
  {"id":"highland-map-0","name":"갈대 여울","detail":"Lv. 1–10","x":3694.805,"z":-496.454},
  {"id":"highland-map-1","name":"붉은 구릉","detail":"Lv. 11–20","x":3755.605,"z":-499.654},
  {"id":"highland-map-2","name":"잿빛 채석장","detail":"Lv. 21–30","x":3779.605,"z":-501.254},
  {"id":"highland-map-3","name":"서리 능선","detail":"Lv. 31–40","x":3810.005,"z":-509.254},
  {"id":"highland-map-4","name":"황혼 봉우리","detail":"Lv. 41–50","x":3819.605,"z":-624.454},
];
const services = {rima:'장비 상점',nere:'회복약 상점',aran:'정찰 의뢰',sena:'초소 보급 상점'};
export const serviceFor = npc => services[npc?.id];
export function countWatcher(contract, species) {
  if (contract.phase !== 'active' || species !== 'watcher') return false;
  contract.kills = Math.min(watcherGoal, contract.kills + 1);
  if (contract.kills === watcherGoal) contract.phase = 'ready';
  return true;
}
const offers = {
  rima:[{id:501,price:20,job:0},{id:910008,price:28},{id:910002,price:22},{id:900001,price:-4}],
  nere:[{id:910004,price:6},{id:900001,price:-4}],
  sena:[{id:910004,price:6},{id:910002,price:22},{id:900001,price:-4}],
};
export function quote(npc, id, purse, items, job) {
  const offer=offers[npc]?.find(entry=>entry.id===id);
  if (!offer || (offer.job!=null && offer.job!==job) || !Array.isArray(items)) return null;
  const held=items.find(item=>item.id===id);
  if (offer.price<0 && (!held?.count || held.equipped)) return null;
  if (offer.price>purse || (offer.price>0 && id!==910004 && held?.count)) return null;
  return {gold:-offer.price,count:offer.price<0?-1:1};
}
export function fieldDrop(species,items,roll) {
  const owns=id=>items?.some(item=>item.id===id && item.count>0);
  if (species==='lord' && !owns(910003)) return 910003;
  if (species==='boar' && roll<.12 && !owns(910002)) return 910002;
  if ((species==='wolf'||species==='watcher') && roll<.18) return 910004;
  return null;
}
export function fieldPanel({read, go, exchange, contractAction}) {
  const dialog=document.getElementById('field-dialog');
  const heading=document.getElementById('field-heading');
  const summary=document.getElementById('field-summary');
  const list=document.getElementById('field-choices');
  const status=document.getElementById('field-feedback');
  let npc=null;
  function row(name, description, label, act, disabled=false) {
    const li=document.createElement('li'), body=document.createElement('div');
    const title=document.createElement('strong'), detail=document.createElement('small');
    const button=document.createElement('button');
    title.textContent=name; detail.textContent=description;
    button.type='button'; button.textContent=label; button.disabled=disabled;
    button.setAttribute('aria-label',name+' '+label); button.onclick=act;
    body.append(title,detail); li.append(body,button); list.append(li);
  }
  function guide(goal) { dialog.close(); go(goal); }
  function render() {
    const state=read();
    list.replaceChildren();
    heading.textContent=npc ? npc.name+' · '+serviceFor(npc) : '황혼 평원 지도';
    summary.textContent=npc && npc.id!=='aran' ? '소지금 '+state.gold+' 골드' : npc ? '평원 정찰대의 반복 의뢰' : '사냥터와 마을 사람';
    if (!npc) {
      for (const place of [...destinations,...state.people.filter(p=>serviceFor(p)||p.guide)]) {
        const meters=Math.ceil(Math.hypot(place.x-state.position.x,place.z-state.position.z));
        row(place.name,(place.detail||serviceFor(place)||'이야기 퀘스트')+' · '+meters+' m','길 안내',()=>guide(place));
      }
    } else if (npc.id==='aran') {
      const c=state.contract;
      row('성소의 감시병', '감시병 '+c.kills+'/'+watcherGoal+' · 보상 24 골드, 회복약 1개',
        c.phase==='ready'?'보상 받기':c.phase==='active'?'사냥터 안내':'의뢰 수락',()=>{
          if (c.phase==='active') return guide(destinations[2]);
          status.textContent=contractAction(npc); render();
        });
    } else {
      for (const offer of offers[npc.id]||[]) {
        if (offer.job!=null && offer.job!==state.job) continue;
        const item=rewardItem(offer.id,state.job);
        const held=state.items?.find(i=>i.id===offer.id)?.count||0;
        const label=offer.price<0?'1개 판매':'1개 구매';
        const stats=item.defense?'방어 +'+item.defense:item.maxAttack?'공격 '+item.minAttack+'–'+item.maxAttack:item.use==='potion'?'체력 +45':'사냥 전리품';
        row(item.name,stats+' · '+Math.abs(offer.price)+' 골드 · 보유 '+held,label,()=>{
          status.textContent=exchange(npc,offer.id); render();
        },!quote(npc.id,offer.id,state.gold,state.items,state.job));
      }
    }
  }
  return function open(selected=null) {
    npc=selected; status.textContent='';render();
    if (!dialog.open) toggleHudDialog(dialog);
  };
}
