export const GUIDE_NAME='숀돌레온';
export const BASTION='여명의 요새';
export const SANCTUARY={x:3768.66,z:-557.76,radius:9,name:'무너진 성소'};

export const chapters=[
  {title:'황혼의 부름',type:'talk',npc:'붉은 노을이 사흘째 지지 않는다. 요새 밖에서 돌아오지 않은 정찰병도 있어. 네가 평원으로 나서겠다면 우선 무기 상자를 받아라.',xp:30,gold:0,rewards:[910001]},
  {title:'초원의 위협 제거',type:'kill',target:'wolf',name:'황혼 늑대',count:3,npc:'늑대 무리가 동쪽 초소를 에워쌌다. 세 마리를 쓰러뜨려 순찰대가 지날 길을 열어 다오.',xp:45,gold:35,rewards:[910002]},
  {title:'보급로 확보',type:'kill',target:'boar',name:'붉은갈기 멧돼지',count:5,npc:'보급 수레가 붉은갈기 무리에 막혔다. 다섯 마리를 무찌르고 그 발굽을 증표로 가져와라.',xp:80,gold:0,rewards:[910003,910004]},
  {title:'고대 유적의 정찰',type:'visit',npc:'멧돼지들이 성소 쪽에서 달아났다고 한다. 무너진 성소까지 가서 어떤 일이 있는지 살펴봐라.',xp:90,gold:80,rewards:[910005]},
  {title:'황혼의 수호자',type:'kill',target:'lord',name:'타락한 평원 군주',count:1,npc:'정찰 기록을 보니 해가 지지 않는 이유를 알겠군. 성소 너머의 군주를 쓰러뜨려 평원에 밤을 돌려줘라.',xp:150,gold:0,rewards:[910006]},
  {"title":"얼어붙은 발자국","minLevel":40,"type":"kill","target":"highlands-40","name":"서리갈기 추격자","count":4,"npc":"서리 능선에서 서리갈기 추격자 4마리를 처치하고 내게 보고해 다오.","xp":2030,"gold":160,"rewards":[910004]},
  {"title":"사라진 척후대","minLevel":41,"type":"kill","target":"highlands-41","name":"봉우리 척후병","count":4,"npc":"황혼 봉우리에서 봉우리 척후병 4마리를 처치하고 내게 보고해 다오.","xp":2082,"gold":164,"rewards":[910004]},
  {"title":"끊어진 보급선","minLevel":42,"type":"kill","target":"highlands-42","name":"황혼의 약탈자","count":4,"npc":"황혼 봉우리에서 황혼의 약탈자 4마리를 처치하고 내게 보고해 다오.","xp":2134,"gold":168,"rewards":[910004]},
  {"title":"방패벽 돌파","minLevel":43,"type":"kill","target":"highlands-43","name":"잿빛 방패병","count":4,"npc":"황혼 봉우리에서 잿빛 방패병 4마리를 처치하고 내게 보고해 다오.","xp":2186,"gold":172,"rewards":[910004]},
  {"title":"매복지 정리","minLevel":44,"type":"kill","target":"highlands-44","name":"검은발톱 매복자","count":4,"npc":"황혼 봉우리에서 검은발톱 매복자 4마리를 처치하고 내게 보고해 다오.","xp":2238,"gold":176,"rewards":[910004]},
  {"title":"봉화 탈환","minLevel":45,"type":"kill","target":"highlands-45","name":"봉화 감시자","count":4,"npc":"황혼 봉우리에서 봉화 감시자 4마리를 처치하고 내게 보고해 다오.","xp":2290,"gold":180,"rewards":[910004]},
  {"title":"유적의 열쇠","minLevel":46,"type":"kill","target":"highlands-46","name":"유적의 집행관","count":4,"npc":"황혼 봉우리에서 유적의 집행관 4마리를 처치하고 내게 보고해 다오.","xp":2342,"gold":184,"rewards":[910004]},
  {"title":"균열 추적","minLevel":47,"type":"kill","target":"highlands-47","name":"균열의 추적자","count":4,"npc":"황혼 봉우리에서 균열의 추적자 4마리를 처치하고 내게 보고해 다오.","xp":2394,"gold":188,"rewards":[910004]},
  {"title":"흑요석 관문","minLevel":48,"type":"kill","target":"highlands-48","name":"흑요석 파수장","count":4,"npc":"황혼 봉우리에서 흑요석 파수장 4마리를 처치하고 내게 보고해 다오.","xp":2446,"gold":192,"rewards":[910004]},
  {"title":"마지막 근위대","minLevel":49,"type":"kill","target":"highlands-49","name":"황혼 근위대장","count":4,"npc":"황혼 봉우리에서 황혼 근위대장 4마리를 처치하고 내게 보고해 다오.","xp":2498,"gold":196,"rewards":[910004]},
  {"title":"황혼 봉우리 결전","minLevel":50,"type":"kill","target":"highlands-50","name":"황혼의 폭군","count":1,"npc":"황혼 봉우리에서 황혼의 폭군 1마리를 처치하고 내게 보고해 다오.","xp":4350,"gold":200,"rewards":[910003]},
];

export const TITLE='황혼의 개척자';

export const watcherGoal = 3;
export function normalizeContract(value) {
  if (!value || !['active','ready'].includes(value.phase)) return {phase:'available',kills:0};
  const kills = Math.min(watcherGoal, Math.max(0, Math.trunc(Number(value.kills)) || 0));
  return {phase:kills === watcherGoal ? 'ready' : 'active',kills};
}

export function questState(value) {
  if(!value || typeof value!=='object') return {chapter:0,phase:'available',progress:0,claimed:[],contract:normalizeContract(null)};
  const chapter=Number.isInteger(value.chapter) ? Math.max(0,Math.min(chapters.length,value.chapter)) : 0;
  const phase=chapter===chapters.length ? 'complete' :
    ['available','active','ready'].includes(value.phase) ? value.phase : 'available';
  const max=chapters[chapter]?.count ?? 1;
  const progress=Number.isInteger(value.progress) ? Math.max(0,Math.min(max,value.progress)) : 0;
  return {chapter,phase,progress,contract:normalizeContract(value.contract),claimed:Array.from({length:chapter},(_,i)=>i+1)};
}

const gearFor=[9601,9605,703,9604,9604,9604];
export const loot = {
  501:{name:'사냥 도끼',description:'수호기사의 한손 도끼.',iconUrl:'public/icons/axe.webp',slot:0,gear:true,level:1,minAttack:31,maxAttack:35,durability:1800},
  900001:{name:'노을결 파편',description:'황혼이 스민 광물. 평원의 사냥감이 떨어뜨립니다.',iconUrl:'public/icons/reward.webp'},
  910001:{name:'여명 순찰대 무기 상자',description:'상자를 열면 직업에 맞는 순찰대 무기를 받습니다.',iconUrl:'public/icons/reward.webp',use:'box'},
  910002:{name:'새벽매듭 흉갑',description:'여명의 요새에서 지급하는 가벼운 순찰용 흉갑.',iconUrl:'public/icons/chest-chain.webp',slot:5,gear:true,defense:12},
  // TITEMCHART wItemID, wUseValue, dwDelay, bStack, fPrice
  ...Object.fromEntries([
    [31015,'치유 물약','potion',4000,45,200,40],
    [31016,'최상급 치유 물약','potion',8000,20,200,80],
    [31017,'마나 물약','mana',4000,45,200,40],
    [8101,'소형 마나 물약','mana',600,60,30,50],
    [8102,'중형 마나 물약','mana',900,60,30,500],
    [8103,'대형 마나 물약','mana',1200,60,30,2500],
    [8104,'강력한 마나 물약','mana',2000,75,30,62500],
    [8105,'소형 마나 영약','mana',600,45,30,500],
    [8106,'대형 마나 영약','mana',1200,45,30,8000]
  ].map(([id,name,use,amount,delay,stack,price])=>[id,{name,use,amount,delay,stack,price,iconUrl:'public/icons/potion.webp',description:(use==='mana'?'MP':'HP')+' +'+amount+' · 공용 대기 '+delay+'초 · 최대 '+stack+'개'}])),
  31005:{name:'백마 소환권',description:'사용 시 백마 등록 · 이동 속도 +35% · 영구',use:'mount',iconUrl:'public/icons/reward.webp'},
  8851:{name:'갈색마 소환권',description:'사용 시 갈색마 등록 · 이동 속도 +35% · 영구',use:'mount',iconUrl:'public/icons/reward.webp'},
  910010:{name:'푸른샘 마나약',description:'즉시 마나를 35 회복합니다.',iconUrl:'public/icons/potion.webp',use:'mana'},
  910004:{name:'새벽이슬 회복약',description:'즉시 체력을 45 회복합니다.',iconUrl:'public/icons/potion.webp',use:'potion'},
  910005:{name:'성소의 전술 비망록',description:'사용하면 이 캐릭터의 공격 기술 피해가 4 증가합니다.',iconUrl:'public/icons/reward.webp',use:'book'},
  910006:{name:'평원 군주의 잿빛 인장',description:'타락한 평원 군주를 물리친 개척자에게 바치는 인장.',iconUrl:'public/icons/reward.webp'},
  910007:{name:'붉은갈기 발굽',description:'보급로를 되찾았다는 증표.',iconUrl:'public/icons/reward.webp'},
  910009:{name:'전술 각인',description:'성소의 비망록으로 얻은 기술 강화 기록.',iconUrl:'public/icons/reward.webp',internal:true},
};
export function rewardItem(id,job) {
  if(id===910003 || id===910008) {
    const rare=id===910003;
    return {id,name:rare?'노을강철 계승 무기':'여명 순찰대 무기',description:'직업에 맞춰 제작된 여명의 요새 무기.',
      iconUrl:'public/icons/'+['sword','dagger','bow','wand','wand','wand'][job]+'.webp',
      slot:job===2?2:job===1?1:0,gear:true,minAttack:rare?13:6,maxAttack:rare?20:9,visual:gearFor[job]};
  }
  return loot[id] ? {id,...loot[id]} : null;
}
