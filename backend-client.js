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
