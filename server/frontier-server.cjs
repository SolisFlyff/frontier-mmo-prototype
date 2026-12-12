'use strict';
const {createServer}=require('node:http');
const {createServer:createTlsServer}=require('node:https');
const {readFileSync}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const {WebSocketServer,WebSocket}=require('ws');
const {playerStore}=require('./frontier-store.cjs');
const {failSafeStore}=require('./frontier-failsafe.cjs');
const {staticWeb}=require('./frontier-static.cjs');
const pathModule=require('node:path');

const maxBody=64*1024;
const names=/^[\p{L}\p{N}_]{2,16}$/u;
const guildNames=/^[\p{L}\p{N} _-]{2,16}$/u;
const validInt=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const digest=token=>typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)
  ?createHash('sha256').update(token).digest('hex'):null;
const slots={mount:'dusk-runner',pet:'spark-fox',wings:'dawn-fan',weapon:'tide-glow',costume:'ember-mantle'};
const looks=data=>Object.fromEntries(Object.entries(slots).filter(([slot,id])=>data?.[slot]===id));
const identity=p=>p&&typeof p.name==='string'&&names.test(p.name)&&validInt(p.race,0,2)&&validInt(p.job,0,5);
const gear=data=>Array.isArray(data)?[...new Set(data.filter(id=>[9601,9602,9603,9604,9605,501,701,703].includes(id)))]:[];

function snapshot(data){
  if(!identity(data)||data.version!==1||typeof data.id!=='string'||!data.id.length||data.id.length>80||
    !validInt(data.updatedAt,1,Date.now()+120000)||!validInt(data.xp,0,5e9)||!validInt(data.gold,0,5e9))return null;
  const level=1+Math.floor(Math.sqrt(data.xp/50));
  if(data.items!==null&&(!Array.isArray(data.items)||data.items.length>128||
    data.items.some(item=>!item||!validInt(item.id,1,Number.MAX_SAFE_INTEGER)||!validInt(item.count,0,5e9))))return null;
  if(data.growth&&(!validInt(data.growth.diamonds,0,1e6)||
    ['str','dex','vit','int'].some(key=>!validInt(data.growth.stats?.[key],0,(level-1)*5))))return null;
  return {version:1,id:data.id,name:data.name,race:data.race,job:data.job,level,updatedAt:data.updatedAt,
    xp:data.xp,gold:data.gold,hp:data.hp,mp:data.mp,position:data.position,items:data.items,
    growth:data.growth,quest:data.quest,skills:data.skills};
}

function makeServer(store,env=process.env){
  const allowed=new Set((env.FRONTIER_ORIGINS||'https://solisflyff.github.io,http://localhost:8765,http://127.0.0.1:8765')
    .split(',').map(x=>x.trim()).filter(Boolean));
  allowed.add('https://m-game.duckdns.org');
  const web=staticWeb(pathModule.resolve(__dirname,'..'));
  const peers=new Map(), sockets=new WebSocketServer({noServer:true,maxPayload:4096});
  const send=(ws,data)=>{
    if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<128*1024)ws.send(JSON.stringify(data));
  };
  const broadcast=(sender,data)=>{for(const ws of peers.values())if(ws!==sender)send(ws,data);};
  const attempts=new Map();
  function limit(req){
    const now=Date.now();
    for(const [ip,bucket] of attempts)if(now>=bucket.until)attempts.delete(ip);
    const local=req.socket.remoteAddress==='127.0.0.1'||req.socket.remoteAddress==='::1';
    const ip=(local&&req.headers['x-forwarded-for']?.split(',')[0].trim())||req.socket.remoteAddress;
    const bucket=attempts.get(ip)||{count:0,until:now+60000};
    if(!attempts.has(ip)&&attempts.size>=2048)return false;
    attempts.set(ip,bucket);
    return ++bucket.count<=12;
  }
  async function body(req){
    let size=0;const chunks=[];
    for await(const chunk of req){
      size+=chunk.length;
      if(size>maxBody){const error=Error('payload');error.status=413;throw error;}
      chunks.push(chunk);
    }
    try{return JSON.parse(Buffer.concat(chunks));}
    catch{const error=Error('json');error.status=400;throw error;}
  }
  const handler=async(req,res)=>{
    const origin=req.headers.origin, path=new URL(req.url,'http://localhost').pathname;
    const answer=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(value===undefined?'':JSON.stringify(value));};
    if(origin&&!allowed.has(origin))return answer(403,{error:'origin'});
    if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
      return answer(204);
    }
    if(req.method==='GET'&&path==='/health')return answer(200,{ok:true,web:true,schema:"FrontierMMO",database:store.ready?.()===false?"waiting":"ready"});
    try{
      if(/^\/api\/account\/(login|register)$/.test(path)&&req.method==='POST'){
        if(!limit(req))return answer(429,{error:'rate'});
        const data=await body(req),name=data?.login?.toLowerCase?.(),password=data?.password;
        if(typeof name!=='string'||!/^[a-z0-9_]{3,32}$/.test(name)||typeof password!=='string'||
           password.length<10||password.length>128)return answer(400,{error:'credentials'});
        const register=path.endsWith('/register');
        const session=await store.authenticate(name,password,register);
        return session?answer(200,{token:session}):answer(register?409:401,{error:'credentials'});
      }
      const legacy=path.startsWith('/api/player/');
      if(!legacy&&!path.startsWith('/api/character/')&&path!=='/api/account/logout'){
        if(await web(req,res,path))return;
        return answer(404);
      }
      const [scheme,secret]=req.headers.authorization?.split(' ')||[];
      const key=digest(secret);
      if(!key||!['Bearer','Guest'].includes(scheme))return answer(401,{error:'credential'});
      const guest=scheme==='Guest'||legacy;
      const account=guest?key:await store.session(key);
      if(!account)return answer(401,{error:'session'});
      if(path==='/api/character/crown' && req.method==='POST'){
        const input=await body(req);
        const characters=await store.list(account,guest);
        const character=characters.find(entry=>entry.id===input?.playerId);
        if(!character)return answer(404,{error:'캐릭터 저장 후 새로고침하세요'});
        return answer(200,require('./crown.cjs')(account,character,input));
      }
      if(path==='/api/account/logout'&&req.method==='POST'&&!guest){
        await store.logout(key);
        return answer(204);
      }
      if(req.method==='GET'&&path.endsWith('/load')){
        const characters=await store.list(account,guest);
        return answer(200,{player:characters[0]||null,characters});
      }
      if(req.method!=='POST'||!/(save|create)$/.test(path))return answer(405);
      const player=snapshot(await body(req));
      if(!player)return answer(400,{error:'snapshot'});
      return answer(await store.save(account,player,path.endsWith('/create'))?200:409,{ok:true});
    }catch(error){
      if(error.status)return answer(error.status,{error:error.message});
      if(error.code==='FRONTIER_DB_WAIT')return answer(503,{error:'storage'});
      console.error('Player storage:',error.code||error.message);
      return answer(503,{error:'storage'});
    }
  };
  const tls=env.FRONTIER_TLS_CERT&&env.FRONTIER_TLS_KEY;
  const server=tls?createTlsServer({cert:readFileSync(env.FRONTIER_TLS_CERT),key:readFileSync(env.FRONTIER_TLS_KEY)},handler):createServer(handler);
  server.headersTimeout=10000;
  server.requestTimeout=15000;
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/world'||!allowed.has(req.headers.origin)||sockets.clients.size>=64){socket.destroy();return;}
    sockets.handleUpgrade(req,socket,head,ws=>sockets.emit('connection',ws));
  });
  sockets.on('connection',ws=>{
    const id=randomUUID();
    let hash,profile,state,joining=false,lastState=0,lastChat=0;
    ws.alive=true;
    const timeout=setTimeout(()=>ws.close(1008,'login required'),5000);
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('error',()=>{});
    ws.on('message',async raw=>{
      let msg;try{msg=JSON.parse(raw);}catch{return;}
      if(!msg||typeof msg!=='object')return;
      if(!profile){
        const credential=digest(msg.token);
        if(msg.type!=='join'||!credential||!identity(msg))return ws.close(1008,'invalid join');
        if(joining)return;
        joining=true;
        try{hash=msg.account===true?await store.session(credential):credential;}
        catch(error){
          if(error.code!=='FRONTIER_DB_WAIT')return ws.close(1011,'storage unavailable');
          hash='offline:'+credential;
        }
        if(!hash||ws.readyState!==WebSocket.OPEN)return ws.close(1008,'invalid session');
        peers.get(hash)?.close(4001,'new connection');
        profile={id,name:msg.name,race:msg.race,job:msg.job};
        peers.set(hash,ws);
        clearTimeout(timeout);
        send(ws,{type:'welcome'});
        for(const other of peers.values())if(other!==ws&&other.player)send(ws,{type:'player',player:other.player});
        return;
      }
      if(peers.get(hash)!==ws)return;
      const now=Date.now();
      if(msg.type==='state'&&now-lastState>=65&&[msg.x,msg.y,msg.z,msg.yaw].every(n=>Number.isFinite(n)&&Math.abs(n)<100000)){
        lastState=now;
        const wearing=looks(msg.wearing);
        state={...profile,x:msg.x,y:msg.y,z:msg.z,yaw:msg.yaw,wearing,gear:gear(msg.gear),
          guild:typeof msg.guild==='string'&&guildNames.test(msg.guild)?msg.guild:'',
          riding:msg.riding===true&&Boolean(wearing.mount),
          motion:['idle','walk','run','attack','skill'].includes(msg.motion)?msg.motion:'idle',
          action:validInt(msg.action,0,Number.MAX_SAFE_INTEGER)?msg.action:0};
        ws.player=state;
        broadcast(ws,{type:'player',player:state});
      }else if(msg.type==='chat'&&state&&now-lastChat>=750&&typeof msg.text==='string'){
        const text=msg.text.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160);
        if(!text)return;
        lastChat=now;
        broadcast(ws,{type:'chat',id,author:profile.name,text});
      }
    });
    ws.on('close',()=>{
      clearTimeout(timeout);
      if(profile){if(peers.get(hash)===ws)peers.delete(hash);broadcast(ws,{type:'leave',id});}
    });
  });
  const heartbeat=setInterval(()=>{
    for(const ws of sockets.clients){
      if(!ws.alive){ws.terminate();continue;}
      ws.alive=false;ws.ping();
    }
  },25000);
  heartbeat.unref();
  server.on('close',()=>{clearInterval(heartbeat);for(const ws of sockets.clients)ws.terminate();});
  return server;
}

if(require.main===module){
  const port=Number(process.env.FRONTIER_PORT||8090),host=process.env.FRONTIER_BIND||'127.0.0.1';
  const store=failSafeStore(playerStore);
  const server=makeServer(store);
  server.on('error',error=>{console.error('Frontier HTTP:',error.message);process.exitCode=1;});
  server.on('close',()=>store.stop());
  server.listen(port,host,()=>{
    console.log('Frontier web and multiplayer listening on '+host+':'+port);
    void store.start();
  });
}
module.exports={makeServer};
