'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
let db;
function exchange(account, player, request, file=path.join(require('node:os').homedir(),'frontier-crown.sqlite')) {
  if(!db){
    db=new DatabaseSync(file);
    db.exec('CREATE TABLE IF NOT EXISTS treasury (id INTEGER PRIMARY KEY, data TEXT)');
  }
  const key=account+':'+player.id;
  const state=JSON.parse(db.prepare('SELECT data FROM treasury WHERE id=1').get()?.data || '{"users":{},"lots":[],"vaults":{}}');
  const {users,lots,vaults}=state;
  const hero=users[key] ??= {coins:0, stones:0, rank:0, step:0, version:0};
  const guild=player.growth?.guild?.name;
  const bank=guild && typeof guild==='string' ? vaults['guild:'+guild] ??= {stock:0, members:[key], code:randomUUID()} : null;
  const member=bank?.members.includes(key);
  const check=(ok,message='조건을 확인해 주세요')=>{if(!ok)throw Object.assign(new Error(message),{status:409})};
  const now=Date.now();
  for(const lot of [...lots]){
    if(lot.end && lot.end<=now){
      if(lot.bidder)users[lot.owner].coins+=lot.price;
      users[lot.bidder || lot.owner].stones++;
      lots.splice(lots.indexOf(lot),1);
    }
  }
  const {action,id,price}=request;
  if(action!=='view')check(request.version===hero.version,'목록을 갱신해 주세요');
  const lot=lots.find(entry=>entry.id===id);
  switch(action){
    case 'view': break;
    case 'join': check(bank && !member && request.code===bank.code); bank.members.push(key); break;
    case 'deposit': check(member && hero.stones>0); hero.stones--; bank.stock++; break;
    case 'withdraw': check(member && bank.stock>0); bank.stock--; hero.stones++; break;
    case 'report':
      check(player.quest?.phase==='complete' && player.quest.chapter>=16,'황혼의 폭군 퀘스트를 먼저 완료하세요');
      check(['gate','forge','keep','gate'][hero.step]===id);
      if(hero.step===2)check(hero.rank>0,'무기 각인을 강화하세요');
      hero.step++; hero.coins+=100; hero.stones+=2; break;
    case 'forge': {
      const cost=20*(hero.rank+1);
      check(hero.rank<10 && hero.stones>0 && hero.coins>=cost);
      hero.coins-=cost; hero.stones--; hero.rank++; break;
    }
    case 'auction': case 'sell':
      check(hero.stones>0 && Number.isSafeInteger(price) && price>0 && price<=100000);
      hero.stones--; lots.push({id:randomUUID(),owner:key,price,end:action==='auction'?now+600000:0});break;
    case 'cancel': check(lot?.owner===key && !lot.bidder); hero.stones++; lots.splice(lots.indexOf(lot),1);break;
    case 'buy': case 'bid':
      check(lot && lot.owner!==key && lot.bidder!==key && Boolean(lot.end)===(action==='bid'));
      check(price===lot.price+(lot.bidder?1:0) && hero.coins>=price,'가격이나 잔액을 확인하세요');
      hero.coins-=price;
      if(lot.end){
        if(lot.bidder)users[lot.bidder].coins+=lot.price;
        lot.bidder=key; lot.price=price;
      }else{
        users[lot.owner].coins+=price; hero.stones++; lots.splice(lots.indexOf(lot),1);
      }
      break;
    default: check(false);
  }
  if(action!=='view') hero.version++;
  db.prepare('INSERT OR REPLACE INTO treasury VALUES(1,?)').run(JSON.stringify(state));
  return {...hero, guild, member, stock:member?bank.stock:null, code:bank?.members[0]===key?bank.code:null,
    lots:lots.map(({id,owner,price,end,bidder})=>({id,own:owner===key,leading:bidder===key,price,end,bids:!!bidder}))};
}
module.exports=exchange;
