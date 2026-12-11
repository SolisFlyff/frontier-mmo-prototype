import {backendOrigin} from './backend-config.js?v=multi1';

const localHosts=new Set(['localhost','127.0.0.1','[::1]']);
export function backendBase(){
  try{
    if(!backendOrigin&&location.hostname.endsWith('.github.io'))return null;
    const url=backendOrigin ? new URL(backendOrigin) : new URL('./',import.meta.url);
    if(url.username||url.password||url.search||url.hash) return null;
    if(url.protocol==='https:' || (url.protocol==='http:'&&localHosts.has(url.hostname)))return url;
  }catch{}
  return null;
}

export function guestToken(){
  try{
    const key='frontier.guest.v1';
    const saved=localStorage.getItem(key);
    if(/^[a-f0-9]{64}$/.test(saved??''))return saved;
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    const token=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(key,token);
    return token;
  }catch{return null;}
}

const sessionKey='frontier.account.v1';
export function accountSession(){
  try{
    const saved=JSON.parse(localStorage.getItem(sessionKey));
    return /^[a-z0-9_]{3,32}$/.test(saved?.login??'')&&/^[a-f0-9]{64}$/.test(saved?.token??'')?saved:null;
  }catch{return null;}
}

export function sessionCredential(){
  const account=accountSession();
  return account ? {token:account.token,account:true,authorization:'Bearer '+account.token} :
    ((token)=>token?{token,account:false,authorization:'Guest '+token}:null)(guestToken());
}

export async function signIn(login,password,register){
  const base=backendBase();
  if(!base)throw new Error('offline');
  const response=await fetch(new URL('api/account/'+(register?'register':'login'),base),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login,password}),
    signal:AbortSignal.timeout(6000),
  });
  if(!response.ok)throw new Error(String(response.status));
  const {token}=await response.json();
  localStorage.setItem(sessionKey,JSON.stringify({login:login.toLowerCase(),token}));
}
export async function signOut(){
  const base=backendBase(),account=accountSession();
  localStorage.removeItem(sessionKey);
  if(!base||!account)return;
  await fetch(new URL('api/account/logout',base),{method:'POST',headers:{Authorization:'Bearer '+account.token},
    signal:AbortSignal.timeout(3000)}).catch(()=>{});
}
