'use strict';
const {createServer}=require('node:http');
const {createServer:createTlsServer}=require('node:https');
const {readFileSync}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const {WebSocketServer,WebSocket}=require('ws');
const {playerStore}=require('./frontier-store.cjs');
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
const gear=data=>Array.isArray(data)?[...new Set(data.filter(id=>[9601,9602,9603,9604,9605,501].includes(id)))]:[];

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
    if(req.method==='GET'&&path==='/health')return answer(200,{ok:true,web:true});
    if(!['/api/player/load','/api/player/save'].includes(path)){
      if(await web(req,res,path))return;
      return answer(404);
    }
    const hash=digest(req.headers.authorization?.slice(7));
    if(!req.headers.authorization?.startsWith('Bearer ')||!hash)return answer(401,{error:'credential'});
    try{
      if(req.method==='GET'&&path.endsWith('/load'))return answer(200,{player:await store.load(hash)});
      if(req.method!=='POST'||!path.endsWith('/save'))return answer(405);
      let size=0;const chunks=[];
      for await(const chunk of req){
        size+=chunk.length;if(size>maxBody)return answer(413);
        chunks.push(chunk);
      }
      let player;
      try{player=snapshot(JSON.parse(Buffer.concat(chunks)));}catch{}
      if(!player)return answer(400,{error:'snapshot'});
      return answer(await store.save(hash,player)?200:409,{ok:true});
    }catch(error){console.error('Player storage:',error.code||error.message);return answer(503,{error:'storage'});}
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
    let hash,profile,state,lastState=0,lastChat=0;
    ws.alive=true;
    const timeout=setTimeout(()=>ws.close(1008,'login required'),5000);
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('error',()=>{});
    ws.on('message',raw=>{
      let msg;try{msg=JSON.parse(raw);}catch{return;}
      if(!msg||typeof msg!=='object')return;
      if(!profile){
        const credential=digest(msg.token);
        if(msg.type!=='join'||!credential||!identity(msg))return ws.close(1008,'invalid join');
        hash=credential;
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
  playerStore().then(store=>{
    const port=Number(process.env.FRONTIER_PORT||8090),host=process.env.FRONTIER_BIND||'127.0.0.1';
    const server=makeServer(store);
    server.on('error',error=>{console.error(error.message);process.exit(1);});
    server.listen(port,host,()=>console.log('Frontier SQL storage and multiplayer listening on '+host+':'+port));
  }).catch(error=>{console.error(error.message);process.exit(1);});
}
module.exports={makeServer};
