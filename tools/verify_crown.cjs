const exchange=require('../server/crown.cjs');
const assert=require('node:assert/strict');
const player={id:'a',quest:{phase:'complete',chapter:16},growth:{guild:{name:'Citadel'}}};
let now=Date.now(); Date.now=()=>now;
function actor(account){
  let version=0;
  return (action='view',data={})=>{
    const result=exchange(account,player,{action,version,...data},':memory:');
    version=result.version;return result;
  };
}
const a=actor('one'), b=actor('two');
const {code}=a('report',{id:'gate'});
b('report',{id:'gate'});
assert.throws(()=>b('withdraw'));
b('join',{code});a('deposit');assert.equal(b('withdraw').stones,3);
a('report',{id:'forge'});assert.equal(a('forge').rank,1);
a('report',{id:'keep'});assert.equal(a('report',{id:'gate'}).step,4);
const sale=a('sell',{price:10}).lots[0];
b('buy',sale);assert.throws(()=>b('buy',sale));
const lot=b('auction',{price:5}).lots[0];a('bid',lot);
now+=601000;assert.equal(b().coins,95);assert.equal(a().stones,6);
console.log('PASS campaign, forge, two accounts, vault, sale, auction');
