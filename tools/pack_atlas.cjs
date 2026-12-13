// Generate compact, read-only reference lists. No player tables, saves or bag writes.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const source=process.argv[2];
const load=k=>JSON.parse(fs.readFileSync(path.join(source,k+'.json'),'utf8'));
const counts=load('counts'),db={};
for(const [k,n] of Object.entries(counts)){
 const rows=load(k);assert.equal(rows.length,n,k);db[k]=rows;
}
const group=(rows,key)=>Map.groupBy(rows,r=>r[key]);
const index=(rows,key)=>new Map(rows.map(r=>[r[key],r]));
const levels=db.LEVEL.sort((a,b)=>a.bLevel-b.bLevel);
assert.deepEqual(levels.map(r=>r.dwEXP),JSON.parse(fs.readFileSync('native-levels.js','utf8').match(/thresholds=(\[[^\]]+\])/)[1]));
const spawn=index(db.MONSPAWN,'wID'),mon=index(db.MONSTER,'wID'),items=index(db.ITEM,'wItemID');
const links=group(db.MAPMON,'wMonID'),npc=group(db.NPC,'wMapID'),zones=group(db.MONSPAWN,'wMapID');
const drop=group(db.MONITEM,'wMonID'),terms=group(db.QUESTTERM,'dwQuestID'),rewards=group(db.QREWARD,'dwQuestID'),conditions=group(db.QCONDITION,'dwQuestID');
const maps=new Set(db.MAP.map(r=>r.wMapID));
const catalog={
 maps:[...maps].map(id=>[id,'Map '+id,zones.get(id)?.length||0,npc.get(id)?.length||0]),
 levels:levels.filter(r=>r.bLevel>0).map(r=>[r.bLevel,'Lv. '+r.bLevel,levels[r.bLevel-1].dwEXP,r.dwEXP,r.dwHP,r.dwMP]),
 quests:db.QUEST.map(r=>[r.dwQuestID,'Quest '+r.dwQuestID,r.bLevel,r.dwParentID,r.bTriggerType,r.dwTriggerID,...[conditions,terms,rewards].map(g=>g.get(r.dwQuestID)?.length||0)]),
 monsters:[...mon.values()].map(r=>[r.wID,r.szName||r.szName2||'',r.bLevel,r.wExp,[...new Set((links.get(r.wID)||[]).map(l=>spawn.get(l.wSpawnID)?.wMapID).filter(Number.isInteger))].join(', '),drop.get(r.wID)?.length||0]),
 items:[...items.values()].map(r=>[r.wItemID,r.szNAME||'',r.bLevel,r.bType,r.bStack,r.fPrice]),
 npc:db.NPC.map(r=>[r.wID,r.szName||'',r.wMapID,...[r.fPosX,r.fPosY,r.fPosZ].map(Math.round)])
};
fs.mkdirSync('public/atlas',{recursive:true});
for(const [key,data] of Object.entries(catalog)){
 assert(data.length&&data.every(row=>Number.isInteger(row[0])));
 data.sort((a,b)=>a[0]-b[0]);
 fs.writeFileSync('public/atlas/'+key+'.json',JSON.stringify(data)+'\n');
 console.log(key,data.length,data.filter(r=>r[1]).length);
}
