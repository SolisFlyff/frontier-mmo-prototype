import { rewardItem, watcherGoal } from './frontier-quests.js?v=companions1';
import { toggleHudDialog } from './hud-dialogs.js?v=accounts1';

export const destinations = [
  {id:'shore',name:'동쪽 해안',detail:'Lv. 3–7 · 해변 야영지',x:3910,z:-558},
  {id:'south',name:'남부 갯벌',detail:'Lv. 5–8 · 남쪽 모래톱',x:3940,z:-792},
  {id:'wolves',name:'동쪽 초소',detail:'황혼 늑대',x:3719,z:-554},
  {id:'boars',name:'보급로',detail:'붉은갈기 멧돼지',x:3734,z:-582},
  {id:'ruins',name:'무너진 성소',detail:'성소 감시병 · 평원 군주',x:3768.66,z:-557.76},
  {"id":"highland-map-0","name":"갈대 여울","detail":"Lv. 1–10","x":3664,"z":-629},
  {"id":"highland-map-1","name":"붉은 구릉","detail":"Lv. 11–20","x":3742,"z":-629},
  {"id":"highland-map-2","name":"잿빛 채석장","detail":"Lv. 21–30","x":3820,"z":-629},
  {"id":"highland-map-3","name":"서리 능선","detail":"Lv. 31–40","x":3900,"z":-629},
  {"id":"highland-map-4","name":"황혼 봉우리","detail":"Lv. 41–50","x":3980,"z":-629},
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
  nere:[{id:910004,price:6},{id:910010,price:6},{id:900001,price:-4}],
  sena:[{id:910004,price:6},{id:910010,price:6},{id:910002,price:22},{id:900001,price:-4}],
};
offers.sena.push({id:31005,price:500},{id:8851,price:10000000});
const chartStock=[31015,31016,31017,8101,8102,8103,8104,8105,8106].map(id=>rewardItem(id,0));
for(const vendor of [offers.sena,offers.nere])for(const {id,price} of chartStock)vendor.push({id,price});
const resale=new Map([[900001,4],[910004,2],[910010,2],[910002,9],[910008,12]]);
for(const {id,price} of chartStock)resale.set(id,Math.floor(price/4));
export function quote(npc, id, purse, items, job, sell=0) {
  if(sell){
    const stack=items?.find(i=>i.id===id),unit=resale.get(id);
    if(!offers[npc]||!unit||!Number.isSafeInteger(sell)||sell<1||!stack||stack.equipped||stack.count<sell)return null;
    return {gold:unit*sell,count:-sell};
  }
  const offer=offers[npc]?.find(entry=>entry.id===id);
  if (!offer || (offer.job!=null && offer.job!==job) || !Array.isArray(items)) return null;
  const held=items.find(item=>item.id===id);
  if (offer.price<0 && (!held?.count || held.equipped)) return null;
  const chart=chartStock.find(x=>x.id===id);
  if(chart)return (held?.count||0)>=chart.stack||offer.price>purse?null:{gold:-offer.price,count:1};
  if (offer.price>purse || (offer.price>0 && id!==910004 && id!==910010 && held?.count)) return null;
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
    dialog.classList.toggle('trading',!!offers[npc?.id]);
    heading.textContent=npc ? npc.name+' · '+serviceFor(npc) : '황혼 평원 지도';
    summary.textContent=npc && npc.id!=='aran' ? '소지금 '+state.gold+' 골드' : npc ? '평원 정찰대의 반복 의뢰' : '사냥터와 마을 사람';
    if (!npc) {
      for (const place of [...destinations,...state.people.filter(p=>serviceFor(p)||p.guide||p.trainer)]) {
        const meters=Math.ceil(Math.hypot(place.x-state.position.x,place.z-state.position.z));
        row(place.name,(place.detail||serviceFor(place)||place.title||'이야기 퀘스트')+' · '+meters+' m','길 안내',()=>guide(place));
      }
    } else if (npc.id==='aran') {
      const c=state.contract;
      row('성소의 감시병', '감시병 '+c.kills+'/'+watcherGoal+' · 보상 24 골드, 회복약 1개',
        c.phase==='ready'?'보상 받기':c.phase==='active'?'사냥터 안내':'의뢰 수락',()=>{
          if (c.phase==='active') return guide(destinations.find(p=>p.id==='ruins'));
          status.textContent=contractAction(npc); render();
        });
    } else {
      function column(label){
        const pane=document.createElement('li'),title=document.createElement('strong');
        title.textContent=label;pane.append(title);list.append(pane);return pane;
      }
      const shop=column('상점 · 구매'),bag=column('내 가방 · 판매');
      function tile(pane,item,detail,label,action,disabled){
        const button=document.createElement('button'),img=document.createElement('img'),caption=document.createElement('span');
        img.src=item.iconUrl||'public/icons/generic.svg';img.alt='';
        if(item.use==='mana')img.style.filter='hue-rotate(215deg)';
        caption.textContent=item.name;const sub=document.createElement('small');sub.textContent=detail;caption.append(sub);
        button.append(img,caption);button.disabled=disabled;button.onclick=action;
        button.setAttribute('aria-label',item.name+' '+label);pane.append(button);
      }
      for(const offer of offers[npc.id]){
        if(offer.price<0||offer.job!=null&&offer.job!==state.job)continue;
        const item=rewardItem(offer.id,state.job);
        const stat=item.use==='mount'?'영구 탑승 +35%':item.defense?'방어 +'+item.defense:item.maxAttack?'공격 +'+item.maxAttack:item.amount?(item.use==='mana'?'MP +':'HP +')+item.amount+' · '+item.delay+'초':item.use==='mana'?'MP +35':'HP +45';
        tile(shop,item,stat+' · '+offer.price+' G 구매','1개 구매',()=>{
          status.textContent=exchange(npc,item.id);render();
        },!quote(npc.id,item.id,state.gold,state.items,state.job));
      }
      for(const item of state.items||[]){
        if(!item.count||item.internal)continue;
        const unit=resale.get(item.id),locked=item.equipped||!unit;
        tile(bag,item,'×'+item.count+' · '+(item.equipped?'착용 중':unit?unit+' G 판매':'보호'),'판매',()=>{
          const confirm=document.createElement('dialog');confirm.className='progress-modal sale-box';
          confirm.innerHTML='<h3></h3><label>판매 수량 <input type="number" min="1" value="1" step="1"></label> <button>MAX</button><p></p><button>취소</button> <button>판매 확정</button>';
          confirm.querySelector('h3').textContent=item.name+' ×'+item.count;
          const input=confirm.querySelector('input'),[max,cancel,ok]=confirm.querySelectorAll('button');input.max=item.count;
          const update=()=>{ok.disabled=!input.value||!input.checkValidity();confirm.querySelector('p').textContent=ok.disabled?'수량을 확인하세요':input.value+'개 판매 · +'+unit*input.value+' G'};
          input.oninput=update;max.onclick=()=>{input.value=item.count;update()};cancel.onclick=()=>confirm.close();
          ok.onclick=()=>{update();if(ok.disabled)return;status.textContent=exchange(npc,item.id,Number(input.value));confirm.close();render()};
          confirm.onclose=()=>confirm.remove();dialog.append(confirm);update();confirm.showModal();
        },locked);
      }
    }
  }
  return function open(selected=null) {
    npc=selected; status.textContent='';render();
    if (!dialog.open) toggleHudDialog(dialog);
  };
}
