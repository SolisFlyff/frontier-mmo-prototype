import {tier} from './academy.js?v=companions1';
export const statKeys=['str','dex','vit','int'];
export const statLabels={str:'힘 STR',dex:'민첩 DEX',vit:'체력 VIT',int:'지능 INT'};
export const statInfo={
  str:'물리 피해와 치명타 피해', dex:'시전 속도, 치명타 확률과 회피율',
  vit:'최대 체력, 물리·마법 방어력과 자연 회복', int:'마법·기술 피해와 최대 마나',
};
const emblems=['✦','◆','☾','❖','✶'];
export {emblems};
export const catalogue=[
  {id:'ember-mantle',slot:'costume',name:'노을직조 망토',icon:'◆',price:130,description:'노을빛을 머금은 짧은 어깨 망토.'},
  {id:'tide-glow',slot:'weapon',name:'물빛결 무기 외형',icon:'✧',price:115,description:'현재 무기에 청록색 광택을 입힙니다.'},
  // item ID, TPETCHART key (race 0), monster ID, speed percent
  ...[
    ['dusk-runner','플라밍고',null,512,31004,50,250],
    ['horse-8851','갈색마',8851,256,31001,35,150],
    ['horse-31005','백마',31005,1024,31010,35,150],
    ['horse-8886','백색 준마',8886,3328,31020,75,350],
    ['thunder','천둥마',null,768,31007,75,350],
    ['rose-horn','분홍 유니콘',null,1536,31855,100,500],
    ['azure-horn','푸른 유니콘',null,2048,31857,100,500],
    ['prism-horn','무지개 유니콘',null,2816,31859,100,500]
  ].map(([id,name,itemId,petId,monsterId,speed,price])=>({id,name,itemId,petId,monsterId,speed,price,slot:'mount',icon:'♞',
    description:name+' · 이동 속도 +'+speed+'% · '+(itemId?'아이템 #'+itemId:'소환수')+' · 소환 #'+petId})),
  {id:'spark-fox',slot:'pet',nativeId:31191,name:'흑구미호',icon:'✶',price:180,description:'아홉 꼬리의 동행 펫 · 전리품 추가 회수.'},
  {id:'dawn-fan',slot:'wings',nativeId:25009,name:'얼음 날개',icon:'❖',price:210,description:'달릴 때 펼쳐지는 얼음 결정 날개.'},
];
const bounded=(value,max)=>Number.isSafeInteger(value)?Math.max(0,Math.min(max,value)):0;
export function advancement(data,level){
  let left=(level-1)*5;
  const stats={};
  for(const key of statKeys){stats[key]=bounded(data?.stats?.[key],left);left-=stats[key];}
  const known=new Map(catalogue.map(item=>[item.id,item]));
  const owned=[...new Set(Array.isArray(data?.owned)?data.owned.filter(id=>known.has(id)):[])];
  const wearing={};
  for(const id of owned){const slot=known.get(id).slot;if(data?.wearing?.[slot]===id)wearing[slot]=id;}
  const raw=data?.guild;
  const guild=typeof raw?.name==='string' && /^[\p{L}\p{N} _-]{2,16}$/u.test(raw.name) ? {
    name:raw.name,emblem:emblems.includes(raw.emblem)?raw.emblem:emblems[0],
    notice:typeof raw.notice==='string'?raw.notice.slice(0,160):'',xp:bounded(raw.xp,1000000),
    members:Array.isArray(raw.members)?raw.members.slice(0,99).flatMap(member=>
      typeof member?.name==='string'&&/^[\p{L}\p{N}_]{2,16}$/u.test(member.name) ?
        [{name:member.name,rank:member.rank==='officer'?'officer':'member',
          level:Math.max(1,bounded(member.level,125)),job:bounded(member.job,5)}]:[]):[],
  }:null;
  return {stats,left,owned,wearing,guild,exactXP:Number.isSafeInteger(data?.exactXP)?data.exactXP:undefined,diamonds:Number.isSafeInteger(data?.diamonds)?bounded(data.diamonds,1000000):1000};
}
export function attributes(profile,state,items=[]){
  const {str,dex,vit,int}=state.stats;
  const worn=(items??[]).filter(row=>row.equipped);
  const total=key=>worn.reduce((sum,row)=>sum+(row[key]||0),0);
  const armor=total('defense')*.12;
  const weapon=(total('minAttack')+total('maxAttack'))/2;
  const focus=(total('minMagic')+total('maxMagic'))/2;
  const guild=state.guild ? tier(state.guild.members.length+1).lv : 0;
  return {
    weapon,focus:focus||weapon,physical:str*.65, magic:int*.78, defense:vit*.19+armor, resist:vit*.15+total('magicDefense')*.12,
    critical:Math.min(.48,.05+dex*.006),critDamage:1.5+str*.014,
    evade:Math.min(.27,dex*.004), haste:1+Math.min(.65,dex*.009),
    regen:vit*.065,speed:6.6,mountRate:1+(catalogue.find(x=>x.id===state.wearing.mount)?.speed||0)/100,
    maxHp:profile.baseHp+vit*6,maxMp:profile.baseMp+int*4,
    guildLevel:guild,guildXp:guild?1.04:1,guildAttack:guild?1.025:1,
  };
}
