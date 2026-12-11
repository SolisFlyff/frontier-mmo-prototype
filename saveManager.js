import {backendBase,guestToken} from './backend-client.js?v=multi1';
import { advancement } from './frontier-progression.js?v=expansion1';
import { questState } from './frontier-quests.js?v=expansion1';

import { skillState } from './frontier-skills.js?v=expansion1';

const key = 'frontier.player.v1';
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
  try { return normalize(JSON.parse(localStorage.getItem(key))); }
  catch { return null; }
}

const backend=backendBase();
const apiBase=backend&&new URL('api/player/',backend);
const token=apiBase&&guestToken();
let pending, syncing=false, retryAt=0;

async function upload() {
  if(!token || syncing || !pending || Date.now()<retryAt) return;
  syncing=true;
  const current=pending;
  pending=null;
  try {
    const response=await fetch(new URL('save',apiBase),{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(current),keepalive:true,signal:AbortSignal.timeout(5000),
    });
    if(!response.ok&&response.status!==409){pending??=current;retryAt=Date.now()+30_000;}
  } catch { pending??=current;retryAt=Date.now()+30_000; }
  finally {
    syncing=false;
    if(pending && Date.now()>=retryAt) void upload();
  }
}

export async function loadPlayer() {
  if(!token) return localPlayer();
  try {
    const response=await fetch(new URL('load',apiBase),{cache:'no-store',
      headers:{Accept:'application/json',Authorization:'Bearer '+token},signal:AbortSignal.timeout(3000)});
    if(response.status===404 || response.status===405) retryAt=Date.now()+60_000;
    if(response.ok && response.headers.get('content-type')?.includes('application/json')){
      const data=await response.json();
      const remote=normalize(data?.player ?? data), local=localPlayer();
      if(remote && (!local || remote.updatedAt>local.updatedAt)){
        try { localStorage.setItem(key,JSON.stringify(remote)); } catch {}
        return remote;
      }
    }
  } catch {}
  return localPlayer();
}

export function writePlayer(snapshot, replace=false) {
  const player=normalize({...snapshot,version:schema,updatedAt:Date.now()});
  if(!player) return false;
  const current=localPlayer();
  if(current && current.id!==player.id && !replace) return false;
  let stored=true;
  try { localStorage.setItem(key,JSON.stringify(player)); }
  catch { stored=false; }
  pending=player;
  void upload();
  return stored;
}
