import * as THREE from 'three';

function piece(group,geometry,color,x=0,y=0,z=0,glow=0){
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.62,metalness:.13,
    emissive:glow?color:0,emissiveIntensity:glow,side:THREE.DoubleSide}));
  mesh.position.set(x,y,z);mesh.castShadow=true;group.add(mesh);return mesh;
}
function ball(group,color,x,y,z,sx,sy,sz,glow=0){
  const o=piece(group,new THREE.IcosahedronGeometry(1,1),color,x,y,z,glow);o.scale.set(sx,sy,sz);return o;
}
function mount(){
  const root=new THREE.Group(),hide=0x493145,brass=0xce9b60;
  ball(root,hide,0,.97,0,.46,.43,.88);
  ball(root,hide,0,1.23,.61,.24,.55,.31).rotation.x=.38;
  ball(root,hide,0,1.58,.92,.27,.25,.42);
  ball(root,0x241d30,0,1.46,.69,.25,.49,.12);
  ball(root,0x2f2033,0,1.32,-.82,.14,.38,.29);
  ball(root,brass,0,1.31,0,.42,.14,.49);
  for(const side of [-1,1]){
    const ear=piece(root,new THREE.ConeGeometry(.1,.28,4),hide,side*.15,1.85,.78);
    ear.rotation.z=-side*.26;
    ball(root,0xe2ab60,side*.19,1.65,1.07,.044,.038,.045,.46);
  }
  const legs=[];
  for(const x of [-.28,.28])for(const z of [-.54,.53]){
    const joint=new THREE.Group();joint.position.set(x,.82,z);root.add(joint);
    ball(joint,hide,0,-.32,0,.14,.45,.145);
    ball(joint,0x201924,0,-.71,.04,.13,.11,.16);
    legs.push(joint);
  }
  root.userData.legs=legs;
  return root;
}
function fox(){
  const root=new THREE.Group(),fire=0xe07946,cream=0xffe4a6;
  ball(root,fire,0,.18,0,.18,.17,.29);
  ball(root,fire,0,.3,.21,.19,.17,.17);
  ball(root,cream,0,.26,.34,.113,.08,.11);
  for(const x of [-.11,.11]){
    piece(root,new THREE.ConeGeometry(.08,.22,4),fire,x,.49,.18).rotation.z=x<0?.23:-.23;
    ball(root,0x251c32,x,.34,.34,.025,.027,.025);
  }
  const tail=ball(root,fire,.07,.26,-.28,.15,.145,.34);
  tail.rotation.x=-.48;
  ball(root,cream,.1,.38,-.48,.109,.11,.13,.32);
  return root;
}
function wings(){
  const root=new THREE.Group(),hinges=[];
  for(const side of [-1,1]){
    const hinge=new THREE.Group();
    root.add(hinge);hinges.push(hinge);
    for(let i=0;i<5;i++){
      const feather=piece(hinge,new THREE.ConeGeometry(.095,.53+i*.15,4),
        i%2?0x86cce5:0xdbc2f8,side*(.18+i*.13),.04+i*.1,-.04,.29);
      feather.rotation.z=-side*(.7+i*.105);
    }
  }
  root.userData.hinges=hinges;
  return root;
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
  const back=wearing.wings?wings():null,cloth=wearing.costume?cape():null;
  if(back&&socket){back.position.z=-.13;socket.add(back);}
  if(cloth&&socket){cloth.position.set(0,.02,-.12);socket.add(cloth);}
  const horse=wearing.mount?mount():null, pet=wearing.pet?fox():null;
  if(horse){
    actor.root.add(horse);
    horse.visible=isPreview;
  }
  if(pet)(isPreview?actor.root:scene).add(pet);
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
    get mountedPreview(){return Boolean(horse&&isPreview);},
    update(dt,time,speed,riding=false){
      if(horse){
        horse.visible=riding||isPreview;
        horse.userData.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(time*.009+i*Math.PI/2)*Math.min(.61,speed*.074);});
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
        petTarget.set(.94,.31+Math.sin(time*.005)*.12,-.74);
        if(!isPreview)petTarget.applyQuaternion(actor.root.quaternion).add(actor.root.position);
        pet.position.lerp(petTarget,1-Math.exp(-10*dt));
        pet.rotation.y=isPreview?-.45:actor.root.rotation.y;
      }
      if(back)back.userData.hinges.forEach((hinge,i)=>{
        hinge.rotation.y=(i?1:-1)*(.75-Math.min(.61,speed*.1)+Math.sin(time*.008)*.19);
      });
    },
    refreshWeapon(){for(const m of skinColors.keys())skinColors.delete(m);weapon();},
    dispose(){
      for(const [m,[color,intensity]] of skinColors){m.emissive.copy(color);m.emissiveIntensity=intensity;}
      for(const obj of [back,cloth,horse,pet])dispose(obj);
    }
  };
  actor.vanity=rig;
  return rig;
}
