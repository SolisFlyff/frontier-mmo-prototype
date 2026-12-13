import * as THREE from 'three';

function piece(group,geometry,color,x=0,y=0,z=0,glow=0){
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.62,metalness:.13,
    emissive:glow?color:0,emissiveIntensity:glow,side:THREE.DoubleSide}));
  mesh.position.set(x,y,z);mesh.castShadow=true;group.add(mesh);return mesh;
}
import {loadModel,rig as buildActor} from './village-world.js?v=companions1';
import {clone} from './vendor/SkeletonUtils.js';
const mounts={
 'horse-8851':['horse',2.16,0xb68868], 'horse-31005':['horse',2.16],
 'horse-8886':['white',2.26], 'dusk-runner':['flamingo',1.95],thunder:['inferno',2.45],
 'rose-horn':['unicorn',2.14,0xffb5dc], 'azure-horn':['unicorn',2.14,0x93cfff],
 'prism-horn':['unicorn',2.14]
};
function companion(parent,assets,wing=false){
 const group=new THREE.Group(),actors=[];
 parent.add(group);let disposed=false;
 const ready=Promise.all(assets.map(async ([name,height,tint])=>{
  const gltf=await loadModel('public/quality/companions/'+name+'.glb');
  if(disposed)return;
  if(wing){
   const root=clone(gltf.scene),mixer=new THREE.AnimationMixer(root);
   root.scale.setScalar(.79);
   root.traverse(m=>{if(!m.isMesh)return;m.frustumCulled=false;
    m.material=m.material.clone();m.material.transparent=true;m.material.depthWrite=false;
    m.material.side=THREE.DoubleSide;
    if(name==='aura'){m.material.blending=THREE.AdditiveBlending;m.material.opacity=.52;m.renderOrder=2;}
   });
   mixer.clipAction(gltf.animations[0]).play();
   actors.push({root,mixer,disposeStyle(){root.traverse(m=>{if(m.isMesh)m.material.dispose()})}});group.add(root);
  }else{
   const actor=buildActor(gltf,height);
   if(tint)actor.visual.traverse(m=>{if(m.isMesh)m.material.color?.multiply(new THREE.Color(tint))});
   actors.push(actor);group.add(actor.root);
  }
 })).then(()=>!disposed).catch(e=>{console.warn('Companion load',e);return false});
 function update(dt,speed){
  for(const a of actors){
   if(!a.motion){a.mixer.update(dt);continue;}
   a.motion.play(speed<.22?'idle':speed<4?'walk':'run');a.motion.update(dt,speed);
  }
 }
 function dispose(){disposed=true;group.removeFromParent();for(const a of actors){a.mixer.stopAllAction();a.root.traverse(m=>m.skeleton?.dispose());a.disposeStyle()}actors.length=0;}
 return Object.assign(group,{ready,advance:update,release:dispose});
}
function cape(){
  const root=new THREE.Group();
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-.36,0,0,.36,0,0,-.44,-.72,-.13,.44,-.72,-.13,0,-.84,-.19],3));
  geo.setIndex([0,2,1,2,3,1,2,4,3]);geo.computeVertexNormals();
  piece(root,geo,0xb85d51);
  return root;
}
function dispose(root){
  if(!root)return;
  root.removeFromParent();
  root.traverse(x=>{if(x.isMesh){x.geometry.dispose();x.material.dispose();}});
}
function spine(actor){
  let bone;
  actor.visual.traverse(part=>{if(!bone&&part.isSkinnedMesh)bone=part.skeleton.bones[6];});
  return bone;
}

export function vanity(actor,wearing,scene,isPreview=false){
  actor.vanity?.dispose();
  const socket=spine(actor);
  const back=wearing.wings&&socket?companion(socket,[['ice'],['aura']],true):null,cloth=wearing.costume?cape():null;
  if(back&&socket){back.position.z=-.13;socket.add(back);}
  if(cloth&&socket){cloth.position.set(0,.02,-.12);socket.add(cloth);}
  const horse=wearing.mount?companion(actor.root,[mounts[wearing.mount]||mounts['dusk-runner']]):null, pet=wearing.pet?companion(isPreview?actor.root:scene,[['fox',.76]]):null;
  if(horse){

    horse.visible=isPreview;
  }
  let placed=false;
  const petTarget=new THREE.Vector3();
  const hip=new THREE.Vector3(), axis=new THREE.Vector3(1,0,0);
  const riderRotation=new THREE.Quaternion();
  const riderLegs=new Set();
  actor.visual.traverse(part=>{
    if(part.isSkinnedMesh)for(const joint of part.skeleton.bones){
      if(joint.position.y>.025&&joint.position.y<.82)riderLegs.add(joint);
    }
  });
  const skinColors=new Map();
  function weapon(){
    if(!wearing.weapon)return;
    for(const model of actor.equipment??[])model.traverse(part=>{
      if(!part.isMesh)return;
      for(const m of Array.isArray(part.material)?part.material:[part.material]){
        if(!m.emissive||skinColors.has(m))continue;
        skinColors.set(m,[m.emissive.clone(),m.emissiveIntensity]);
        m.emissive.setHex(0x469fc3);m.emissiveIntensity=.63;
      }
    });
  }
  weapon();
  const rig={
    ready:Promise.all([horse,pet,back].filter(Boolean).map(o=>o.ready)).then(r=>r.every(Boolean)),
    get mountedPreview(){return Boolean(horse&&isPreview);},
    update(dt,time,speed,riding=false){
      if(horse){
        horse.visible=riding||isPreview;
        if(horse.visible)horse.advance(dt,isPreview?0:speed);
      }
      if(horse&&(riding||isPreview)){
        const bend=-.66;
        riderRotation.setFromAxisAngle(axis,bend);
        for(const joint of riderLegs){
          hip.set(joint.position.x,.87,joint.position.z*.14);
          joint.position.sub(hip).applyQuaternion(riderRotation).add(hip);
          joint.quaternion.premultiply(riderRotation);
        }
      }
      if(pet){
        petTarget.set(1.08,0,-1.12);
        if(!isPreview)petTarget.applyQuaternion(actor.root.quaternion).add(actor.root.position);
        const gap=pet.position.distanceTo(petTarget);
        if(!placed||gap>12||isPreview){pet.position.copy(petTarget);pet.rotation.y=isPreview?-.45:actor.root.rotation.y;placed=true;pet.advance(dt,0);}
        else if(gap>.12){
          const heading=Math.atan2(petTarget.x-pet.position.x,petTarget.z-pet.position.z),diff=heading-pet.rotation.y;
          pet.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-12*dt));
          const pace=Math.min(16,gap*5);pet.position.lerp(petTarget,Math.min(1,dt*pace/gap));pet.advance(dt,pace);
        }else pet.advance(dt,0);
      }
      back?.advance(dt,0);
    },
    refreshWeapon(){for(const m of skinColors.keys())skinColors.delete(m);weapon();},
    dispose(){
      for(const [m,[color,intensity]] of skinColors){m.emissive.copy(color);m.emissiveIntensity=intensity;}
      for(const obj of [back,horse,pet])obj?.release();dispose(cloth);
    }
  };
  actor.vanity=rig;
  return rig;
}
