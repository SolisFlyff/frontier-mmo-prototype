const schemas={
 maps:['지도','스폰 지점','NPC'],monsters:['몬스터','레벨','기본 EXP 값','맵 ID','드롭 규칙'],
 quests:['퀘스트','레벨','상위 ID','트리거 종류','트리거 ID','조건','목표','보상 규칙'],
 items:['아이템','레벨','분류','묶음','가격 값'],npc:['NPC','맵 ID','X','Y','Z'],
 levels:['성장','시작 누적 EXP','기준 누적 EXP','HP 기준','MP 기준']
};
const open=document.createElement('button');open.type='button';open.id='open-atlas';open.textContent='세계 도감';
document.querySelector('#field-summary').before(open);
const d=document.createElement('dialog');d.id='atlas';document.querySelector('#play-screen').append(d);
d.innerHTML=`<style>
#atlas{width:min(680px,94vw);padding:12px;border:2px ridge #bb955d;color:#f9e9c6;background:#211c17;max-height:88dvh;overflow:auto}
#atlas header,#atlas footer{display:flex;align-items:center;gap:8px}#atlas header{position:sticky;top:-12px;background:#211c17;padding:7px 0}
#atlas :is(input,select,button),#open-atlas{min-height:38px;border:1px solid #a2855b;background:#302921;color:#ffedbd;padding:5px 9px;border-radius:4px}
#atlas input{flex:1;min-width:0}#atlas output{flex:1;text-align:center}#atlas article{padding:9px 4px;border-bottom:1px solid #594932;font-size:13px;line-height:1.6}#atlas small{color:#c8bdaa}#atlas b{color:#ffdc91}#atlas button:disabled{opacity:.45}
</style><header><select aria-label="도감 분류"></select><input type="search" placeholder="이름 또는 ID" aria-label="도감 검색"><button>닫기</button></header><footer><button>이전</button><output></output><button>다음</button></footer><section></section>`;
const select=d.querySelector('select'),search=d.querySelector('input'),list=d.querySelector('section'),info=d.querySelector('output');
const [close,prev,next]=d.querySelectorAll('button');
for(const [k,[title]] of Object.entries(schemas))select.add(new Option(title,k));
const cache=new Map();let page=0,rows=[];
function draw(){
 const key=select.value,word=search.value.trim().toLowerCase();
 const matches=word?rows.filter(r=>String(r[0])===word||r[1].toLowerCase().includes(word)):rows;
 const start=page*16;prev.disabled=!page;next.disabled=start+16>=matches.length;
 info.textContent=matches.length?(start+1)+'–'+Math.min(start+16,matches.length)+' / '+matches.length:'검색 결과 없음';
 list.replaceChildren();d.scrollTop=0;
 for(const [id,name,...data] of matches.slice(start,start+16)){
  const row=document.createElement('article'),title=document.createElement('b'),meta=document.createElement('small');
  title.textContent=(name||'이름 미등록')+' · #'+id;
  meta.textContent=data.map((v,i)=>schemas[key][i+1]+' '+(v===''||v==null?'—':typeof v==='number'?v.toLocaleString('ko-KR'):v)).join('  ·  ');
  row.append(title,document.createElement('br'),meta);list.append(row);
 }
}
async function load(){
 const key=select.value;page=0;rows=[];search.value='';draw();info.textContent='불러오는 중…';
 try{
  if(!cache.has(key)){
   const res=await fetch('./public/atlas/'+key+'.json?v=1');if(!res.ok)throw Error(res.status);
   cache.set(key,await res.json());
  }
  if(key===select.value){rows=cache.get(key);draw()}
 }catch{if(key===select.value)info.textContent='자료를 불러오지 못했어'}
}
open.onclick=()=>{d.showModal();load()};close.onclick=()=>d.close();select.onchange=load;
search.oninput=()=>{page=0;draw()};prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};
d.onkeydown=e=>e.stopPropagation();
