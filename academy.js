import {arts,guilds} from './training-charts.js?v=companions1';
export const tier=count=>guilds.filter(t=>count>=t.need).at(-1)||guilds[0];
const byId=new Map(arts.map(a=>[a.id,a]));
const extra=new Map([[106,'상처 내기'],[208,'폭풍 공격'],[317,'무자비한 사격'],[410,'지옥불'],[518,'무자비한 공격'],[606,'모래 폭풍']]);
export function alternative(id,job,level){
 const a=byId.get(id);
 if(!a||!extra.has(id)||!(a.mask&(1<<job))||level<a.lv)return null;
 return {id:0,nativeId:id,source:a.name,name:extra.get(id),level:a.lv,icon:'✵',damage:Math.round(18+a.lv*.9),range:a.reach,radius:a.radius,cooldown:a.cd/1000,cost:a.mpType===1?Math.ceil(a.mp/650):a.mp,dot:[106,410].includes(id)?a.duration/1000:0};
}
export function limit(id,level){
 const a=byId.get(id);
 return a?Math.max(1,Math.min(a.cap,1+Math.floor((level-a.lv)/Math.max(1,a.step)))):1;
}
import {tree,grants,families} from './skill-tree.js?v=companions1';
export function trainingSheet(job,level,initial,history=[]){
 const ranks={},groups={},learned=[];
 let points=grants.slice(0,level).reduce((n,x)=>n+x,0);
 for(const s of initial)if(level>=s.level){
  // Mobile starter grants count towards the family total without charging twice.
  const id=s.nativeId,f=families[id];ranks[id]=1;
  groups[f]=(groups[f]||0)+(byId.get(id)?.ranks[0]?.[0]||0);
 }
 function check(id){
  const a=byId.get(id),rank=ranks[id]||0;
  if(!a||!(a.mask&(1<<job))||rank>=Math.max(1,a.cap)||!a.ranks[rank])return {reason:'수련 종료'};
  const [cost,need,prev]=a.ranks[rank],used=groups[families[id]]||0,lv=Math.max(1,a.lv+a.step*rank);
  const reason=level<lv?'필요 Lv. '+lv:a.parent&&(ranks[a.parent]||0)<prev?'선행 '+(byId.get(a.parent)?.name||a.parent)+' '+prev+'등급':used<need?'계열 투자 '+used+' / '+need:cost>points?'필요 '+cost+'점':'';
  return {reason,cost};
 }
 for(const id of history.slice(0,256)){
  const {reason,cost}=check(id);if(reason)continue;
  points-=cost;groups[families[id]]=(groups[families[id]]||0)+cost;
  ranks[id]=(ranks[id]||0)+1;learned.push(id);
 }
 return {ranks,groups,points,learned,check};
}
export function showArts(job,level,active,swap,sheet,learn){
 const root=document.getElementById('art-index');
 const slots=new Map(tree.filter(t=>t[0]===0&&t[1]===job).map(t=>[t[4],t[2]*100+t[3]]));
 const pos=a=>slots.get(a.id)??900;
 const rows=arts.filter(a=>a.mask&(1<<job)).sort((a,b)=>pos(a)-pos(b));
 root.replaceChildren();
 const labels=new Map(active.map(s=>[s.nativeId,s.name]));
 let tab=-1;
 for(const a of rows){
  const at=Math.floor(pos(a)/100);
  if(tab!==at){tab=at;const title=document.createElement('h3');title.textContent=at===9?'기타 기술':at===0?'공통 기술':'직업 계열 '+at;root.append(title);}
  const row=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('p');
  head.textContent='Lv. '+Math.max(1,a.lv)+'　'+(labels.get(a.id)||extra.get(a.id)||a.name)+(labels.has(a.id)?' · 장착':level<a.lv?' · 잠김':extra.has(a.id)?' · 전투 기술':' · 수련 전용');
  body.textContent=[a.name,'최대 '+Math.max(1,a.cap)+'등급',a.reach+'m','재사용 '+a.cd/1000+'초',a.parent?'선행 '+(byId.get(a.parent)?.name||a.parent):'',a.ranks.length?'등급별 수련 비용 '+a.ranks.map(r=>r[0]).join(' / '):''].filter(Boolean).join(' · ');
  const state=sheet.check(a.id),rank=sheet.ranks[a.id]||0;
  head.textContent+='　'+rank+'단계';if(!extra.has(a.id)&&!labels.has(a.id))body.textContent+=' · 계열 수련만 가능';
  const train=document.createElement('button');train.type='button';train.disabled=!!state.reason;
  train.textContent=state.reason||('수련 · '+state.cost+'점');train.onclick=()=>learn(a.id);
  body.textContent+=' · 계열 투자 '+(sheet.groups[families[a.id]]||0)+'점';
  row.append(head,body,train);row.dataset.art=a.id;
  if(extra.has(a.id)){
   const btn=document.createElement('button');btn.type='button';btn.disabled=!rank;
   const reset=active[0].nativeId===a.id;
   btn.textContent=reset?'기본 기술 복원':'첫 기술 교체 · '+active[0].name+' → '+extra.get(a.id);
   btn.onclick=()=>swap(reset?0:a.id);row.append(btn);
  }
  root.append(row);
 }
}
export function guildInfo(g){
 const count=g.members.length+1,t=tier(count),next=guilds[t.lv];
 document.getElementById('guild-summary').textContent='길드원 '+count+' / '+t.capacity+'명 · '+(next?'다음 등급까지 '+(next.need-count)+'명':'최고 등급');
 document.getElementById('guild-chart').replaceChildren(...guilds.map(x=>{const p=document.createElement('p');p.textContent=(t.lv===x.lv?'◆ ':'')+'Lv.'+x.lv+'　'+x.need+'~'+x.capacity+'명 · 창고 '+x.cabinets+' · 경비 '+x.guards+' · 용병 '+x.tactics;return p}));
}
