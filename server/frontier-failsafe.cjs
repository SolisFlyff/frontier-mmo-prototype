'use strict';

const offline=()=>Object.assign(new Error('Storage unavailable'),{code:'FRONTIER_DB_WAIT'});
const connectionErrors=new Set(['ECONNCLOSED','ENOTOPEN','ECONNRESET','ECONNREFUSED','ETIMEOUT','ESOCKET','ELOGIN','ENOCONN']);
const connectionStates=new Set(['08001','08003','08006','08S01','HYT00','HYT01']);
const lost=error=>[error,error?.originalError,error?.cause].some(e=>
  e&&(connectionErrors.has(e.code)||connectionStates.has(e.sqlstate)||connectionStates.has(e.state)));

function failSafeStore(open,{retryMs=15000,log=console.log}={}){
  let active=null,timer=null,running=false,stopped=false,waitingLogged=false;
  function waiting(){
    if(!waitingLogged)log('[DB 대기중] 브라우저 저장으로 계속 플레이할 수 있습니다. SQL 연결을 다시 시도합니다.');
    waitingLogged=true;
  }
  function schedule(){
    if(stopped||timer)return;
    timer=setTimeout(()=>{timer=null;void connect();},retryMs);
    timer.unref();
  }
  function close(store){Promise.resolve().then(()=>store.close?.()).catch(()=>{});}
  function disconnect(store){
    if(active!==store)return;
    active=null;
    waiting();
    close(store);
    schedule();
  }
  async function connect(){
    if(stopped||running||active)return;
    running=true;
    try{
      const store=await open();
      if(stopped){close(store);return;}
      active=store;
      waitingLogged=false;
      store.onDisconnect?.(()=>disconnect(store));
      log('[DB 연결됨] SQL 자동 저장을 사용할 수 있습니다.');
    }catch{
      waiting();
      schedule();
    }finally{running=false;}
  }
  function method(name){
    return async(...args)=>{
      const store=active;
      if(!store)throw offline();
      try{return await store[name](...args);}
      catch(error){
        if(lost(error)||active!==store){disconnect(store);throw offline();}
        throw error;
      }
    };
  }
  return {
    start:connect,
    stop(){stopped=true;clearTimeout(timer);if(active)close(active);active=null;},
    ready:()=>Boolean(active),
    list:method('list'),save:method('save'),authenticate:method('authenticate'),
    session:method('session'),logout:method('logout'),
  };
}
module.exports={failSafeStore};
