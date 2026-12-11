const designs=[
  ['새벽쐐기','성환의 파문','철빛 서약','여명성벽 붕락'],
  ['무월 찌르기','잔영의 수레바퀴','무음의 맹세','검은 실금 폭풍'],
  ['은깃 관통','초승깃 소나기','순풍의 각인','지평선 깃폭우'],
  ['노을편 작렬','성운 고리','청휘의 결속','붉은 하늘 균열'],
  ['백광의 쐐기','빛씨 파문','새벽숨 축복','열두 빛기둥'],
  ['들숨가시','뿌리별 소용돌이','푸른 수액의 숨','대지맥 일깨우기'],
];
const icons=['✦','◉','✧','✺'];
export const unlocks=[1,2,3,5];
export function makeSkills(job){
  const ranged=job>=2;
  const specs=[
    {damage:ranged?15:17,cost:3,cooldown:.7,range:ranged?20:3.3},
    {damage:25,cost:9,cooldown:6,range:ranged?20:4,radius:4.5},
    {cost:8,cooldown:24,duration:15,healOverTime:job===4},
    {damage:57,cost:19,cooldown:24,range:ranged?22:5,radius:7.5,stagger:1.15},
  ];
  return designs[job].map((name,id)=>({name,id,icon:icons[id],level:unlocks[id],...specs[id]}));
}
export function skillState(input,level){
  const ranks=unlocks.map((unlock,i)=>Number.isInteger(input?.ranks?.[i])&&level>=unlock ?
    Math.max(1,Math.min(5,input.ranks[i])) : 1);
  let budget=Math.max(0,level-1);
  for(let i=0;i<4;i++){
    const spent=Math.min(budget,ranks[i]-1);
    ranks[i]=1+spent;
    budget-=spent;
  }
  const order=[];
  for(const id of Array.isArray(input?.order)?input.order:[]) if(unlocks[id]!==undefined&&Number.isInteger(id)&&!order.includes(id))order.push(id);
  for(let i=0;i<4;i++)if(!order.includes(i))order.push(i);
  return {ranks,order,points:budget};
}
export function power(skill,rank){
  const extra=rank-1;
  return {...skill,rank,damage:skill.damage?Math.round(skill.damage*(1+.17*extra)):0,
    radius:skill.radius?skill.radius+.55*extra:0,duration:skill.duration?skill.duration+2*extra:0};
}
export function description(skill){
  if(skill.duration)return skill.healOverTime ?
    skill.duration+'초 동안 초당 체력 3 회복' : skill.duration+'초 동안 공격력 22%, 이동 속도 18% 증가, 치명타 확률 18%';
  return '피해 '+skill.damage+(skill.radius?' · 반경 '+skill.radius.toFixed(1)+'m':' · 단일 대상')+
    (skill.stagger?' · 경직 '+skill.stagger+'초':'');
}
