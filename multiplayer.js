import * as THREE from 'three';
import {backendBase,sessionCredential} from './backend-client.js?v=accounts1';
import {loadModel} from './village-world.js?v=companions1';
import {loadEquipment,attachEquipment} from './village-equipment.js?v=companions1';
import {races,classes} from './village-roster.js?v=companions1';
import {vanity} from './frontier-vanity.js?v=companions1';

export function connectWorld({profile,world,scene,layer,floating,read}){
  const base=backendBase(),credential=base&&sessionCredential();
  if(!credential)return null;
  const url=new URL('world',base);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const peers=new Map(), project=new THREE.Vector3(), previous=new THREE.Vector3();
  let socket,lastSend=0,ready=false,retry=1000,timer,closed=false;

  function remove(id){
    const peer=peers.get(id);
    if(!peer)return;
    peers.delete(id);
    peer.label.remove();
    if(peer.actor){
      peer.actor.vanity?.dispose();
      attachEquipment(peer.actor,[]);
      peer.actor.mixer.stopAllAction();
      peer.actor.disposeStyle();
      peer.actor.root.removeFromParent();
    }
  }

  function updateLook(peer){
    const {actor,state}=peer;
    const key=JSON.stringify([state.gear,state.wearing]);
    if(!actor||peer.look===key)return;
    peer.look=key;
    loadEquipment(state.job,state.gear).then(parts=>{
      if(peers.get(state.id)!==peer||peer.look!==key)return;
      actor.vanity?.dispose();
      actor.vanity=null;
      attachEquipment(actor,parts);
      vanity(actor,state.wearing,scene);
    }).catch(()=>{if(peer.look===key)peer.look=null;});
  }

  function receive(state){
    let peer=peers.get(state.id);
    if(peer){
      peer.state=state;
      peer.caption.textContent=state.guild;
      updateLook(peer);
      return;
    }
    const label=document.createElement('div'),name=document.createElement('b'),caption=document.createElement('small');
    label.className='nameplate remote-player';
    label.hidden=true;
    name.textContent=state.name;
    caption.textContent=state.guild;
    label.append(name,caption);
    layer.append(label);
    peer={state,label,caption};
    peers.set(state.id,peer);
    const race=races[state.race],job=classes[state.job];
    loadModel(race.model).then(model=>{
      if(peers.get(state.id)!==peer)return;
      const current=peer.state;
      peer.actor=world.actor(model,1.85,job.color);
      peer.actor.root.position.set(current.x,current.y,current.z);
      peer.actor.root.rotation.y=current.yaw;
      updateLook(peer);
    }).catch(()=>remove(state.id));
  }

  function connect(){
    if(closed)return;
    socket=new WebSocket(url);
    socket.onopen=()=>socket.send(JSON.stringify({type:'join',token:credential.token,account:credential.account,name:profile.name,race:profile.race.id,job:profile.job.id}));
    socket.onmessage=event=>{
      let msg;try{msg=JSON.parse(event.data);}catch{return;}
      if(msg.type==='welcome'){ready=true;retry=1000;lastSend=0;}
      else if(msg.type==='player')receive(msg.player);
      else if(msg.type==='leave')remove(msg.id);
      else if(msg.type==='chat'){
        document.dispatchEvent(new CustomEvent('frontier:chat:incoming',{detail:msg}));
        const peer=peers.get(msg.id);
        if(peer?.actor)floating.show(msg.text,()=>peer.actor.root.position,'speech',4200);
      }
    };
    socket.onclose=event=>{
      ready=false;
      for(const id of peers.keys())remove(id);
      if(!closed&&event.code!==4001){
        timer=setTimeout(connect,retry);
        retry=Math.min(30000,retry*2);
      }
    };
  }
  const send=message=>{
    if(ready&&socket.readyState===WebSocket.OPEN&&socket.bufferedAmount<16384)socket.send(JSON.stringify(message));
  };
  document.addEventListener('frontier:chat:outgoing',event=>send({type:'chat',text:event.detail.text}));
  addEventListener('pagehide',event=>{if(!event.persisted){closed=true;clearTimeout(timer);socket.close();}});
  connect();

  return {
    update(dt,now,camera){
      if(ready&&now-lastSend>=100){lastSend=now;send({type:'state',...read()});}
      for(const peer of peers.values()){
        const {actor,state,label}=peer;
        if(!actor)continue;
        const root=actor.root,factor=1-Math.exp(-14*dt);
        previous.copy(root.position);
        project.set(state.x,state.y,state.z);
        if(root.position.distanceToSquared(project)>400)root.position.copy(project);
        else root.position.lerp(project,factor);
        const turn=state.yaw-root.rotation.y;
        root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*factor;
        const action=state.motion==='attack'||state.motion==='skill';
        if(!action||peer.action!==state.action){
          actor.motion.play(state.motion,action);
          if(action)peer.action=state.action;
        }
        const speed=Math.min(13,root.position.distanceTo(previous)/Math.max(.001,dt));
        actor.motion.update(dt,speed,state.riding?1.22:0);
        actor.vanity?.update(dt,now,speed,state.riding);
        project.copy(root.position);
        project.y+=state.riding?3.3:2.1;
        project.project(camera);
        label.hidden=project.z< -1||project.z>1||Math.abs(project.x)>1||Math.abs(project.y)>1;
        if(!label.hidden){
          label.style.left=(50+project.x*50)+'%';
          label.style.top=(50-project.y*50)+'%';
        }
      }
    },
  };
}
