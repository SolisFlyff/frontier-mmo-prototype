import {backendBase,sessionCredential,accountSession} from './backend-client.js?v=accounts1';
import { advancement } from './frontier-progression.js?v=companions1';
import { questState } from './frontier-quests.js?v=companions1';

import { skillState } from './frontier-skills.js?v=companions1';

const storageKey=()=>{const login=accountSession()?.login;return login?'frontier.player.v1:'+login:'frontier.player.v1';};
const schema = 1;
const limit = 5_000_000_000;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const count = value => finite(value) ? Math.max(0, Math.min(limit, Math.trunc(value))) : 0;

export const levelFor = xp => 1 + Math.floor(Math.sqrt(count(xp) / 50));

function normalize(value) {
  if (!value || value.version !== schema || typeof value.id !== 'string' || value.id.length > 80 ||
      typeof value.name !== 'string' || !/^[\p{L}\p{N}_]{2,16}$/u.test(value.name) ||
      ![0,1,2].includes(value.race) || ![0,1,2,3,4,5].includes(value.job) ||
      !finite(value.updatedAt)) return null;
  const p = value.position;
  return {
    version:schema,id:value.id,name:value.name,race:value.race,job:value.job,
    updatedAt:value.updatedAt,xp:count(value.xp),gold:count(value.gold),
    quest:questState(value.quest),growth:advancement(value.growth,levelFor(value.xp)),skills:skillState(value.skills,levelFor(value.xp)),
    hp:finite(value.hp) ? Math.max(0,value.hp) : null,
    mp:finite(value.mp) ? Math.max(0,value.mp) : null,
    position:p && finite(p.x) && finite(p.z) && Math.abs(p.x)<100000 && Math.abs(p.z)<100000 ?
      {x:p.x,z:p.z,y:finite(p.y)?p.y:0,yaw:finite(p.yaw)?p.yaw:0} : null,
    items:Array.isArray(value.items) ? value.items.slice(0,128).filter(i=>i && Number.isSafeInteger(i.id) && i.id>0)
      .map(i=>({id:i.id,count:count(i.count),equipped:i.equipped===true})) : null,
  };
}

export function localPlayer() {
  try { return normalize(JSON.parse(localStorage.getItem(storageKey()))); }
  catch { return null; }
}

const backend=backendBase();
const apiBase=backend&&new URL('api/character/',backend);

let pending, syncing=false, retryAt=0;

async function upload() {
  const credential=apiBase&&sessionCredential();
  if(!credential || syncing || !pending || Date.now()<retryAt) return;
  syncing=true;
  const current=pending;
  pending=null;
  try {
    const response=await fetch(new URL(current.create?'create':'save',apiBase),{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:credential.authorization},
      body:JSON.stringify(current.player),keepalive:true,signal:AbortSignal.timeout(5000),
    });
    if(!response.ok&&response.status!==409){pending??=current;retryAt=Date.now()+30_000;}
  } catch { pending??=current;retryAt=Date.now()+30_000; }
  finally {
    syncing=false;
    if(pending && Date.now()>=retryAt) void upload();
  }
}

export async function loadCharacters() {
  const credential=apiBase&&sessionCredential(),local=localPlayer();
  const fallback=local?[local]:[];
  if(!credential)return fallback;
  try {
    const response=await fetch(new URL('load',apiBase),{cache:'no-store',
      headers:{Accept:'application/json',Authorization:credential.authorization},signal:AbortSignal.timeout(3500)});
    if(!response.ok)return fallback;
    const data=await response.json();
    const remote=Array.isArray(data.characters)?data.characters.map(normalize).filter(Boolean):[];
    if(local){
      const index=remote.findIndex(value=>value.id===local.id);
      if(index<0)remote.unshift(local);
      else if(local.updatedAt>remote[index].updatedAt)remote[index]=local;
    }
    return remote.sort((a,b)=>b.updatedAt-a.updatedAt);
  }catch{return fallback;}
}

export async function loadPlayer(){return (await loadCharacters())[0]??null;}

export function selectPlayer(value){
  const player=normalize(value);
  if(player)try{localStorage.setItem(storageKey(),JSON.stringify(player));}catch{}
}
export function writePlayer(snapshot, replace=false) {
  const player=normalize({...snapshot,version:schema,updatedAt:Date.now()});
  if(!player) return false;
  const current=localPlayer();
  if(current && current.id!==player.id && !replace) return false;
  let stored=true;
  try { localStorage.setItem(storageKey(),JSON.stringify(player)); }
  catch { stored=false; }
  pending={player,create:replace};
  void upload();
  return stored;
}
