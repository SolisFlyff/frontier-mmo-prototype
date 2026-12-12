import * as THREE from 'three';

export function combatEffects(scene, tint) {
  const baseTint=tint;
  const effects=[], path=[], tip = new THREE.Vector3();
  const ribbonGeometry=new THREE.BufferGeometry();
  const ribbon=new THREE.Line(ribbonGeometry,new THREE.LineBasicMaterial({
    color:0xb6efff,transparent:true,opacity:.92,depthWrite:false,blending:THREE.AdditiveBlending,
  }));
  ribbon.frustumCulled=false;ribbon.visible=false;scene.add(ribbon);
  function trace(weapon){
    if(!weapon){
      path.length=0;ribbon.visible=false;return;
    }
    weapon.localToWorld(tip.set(.44,0,0));
    if(path.length>0&&path.at(-1).distanceToSquared(tip)<.0013)return;
    path.push(tip.clone());
    if(path.length>11)path.shift();
    ribbon.geometry.dispose();
    ribbon.geometry=new THREE.BufferGeometry().setFromPoints(path);
    ribbon.visible=path.length>1;
  }
  const flights=[];
  function cast(from,to,id,color){
    const a=from.clone(),b=to.clone();a.y+=1.2;b.y+=1;
    const melee=id<300,bolt=id===325;
    const shape=melee?new THREE.TorusGeometry(1,.045,5,24,Math.PI*1.4):new THREE.OctahedronGeometry(.18);
    const mesh=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));
    if(melee){mesh.rotation.x=1.2;mesh.rotation.y=.45}
    else{mesh.position.copy(a);mesh.lookAt(b);mesh.scale.z=id<400?5:1.8}
    if(bolt){a.copy(b);a.y+=7;mesh.position.copy(a);mesh.lookAt(b)}
    scene.add(mesh);flights.push({mesh,a,b,melee,age:0});
  }
  function burst(origin,radius,type,tintOverride){
    const tint=tintOverride??baseTint;
    const span=radius||1.05;
    const ring=new THREE.Mesh(new THREE.RingGeometry(.89,1,48),
      new THREE.MeshBasicMaterial({color:tint,transparent:true,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
    ring.rotation.x=-Math.PI/2;
    ring.position.copy(origin);
    ring.position.y+=.18;
    scene.add(ring);
    const count=type==='ultimate'?80:type==='area'?50:type==='dash'?11:20;
    const geometry=new THREE.BufferGeometry();
    const data=new Float32Array(count*3);
    const vectors=[];
    for(let i=0;i<count;i++){
      const angle=i/count*Math.PI*2;
      const speed=span*(.32+Math.random()*.86);
      vectors.push([Math.cos(angle)*speed,.6+Math.random()*2.5,Math.sin(angle)*speed]);
    }
    geometry.setAttribute('position',new THREE.BufferAttribute(data,3));
    const particles=new THREE.Points(geometry,new THREE.PointsMaterial({color:tint,size:type==='ultimate'?.27:.16,
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    particles.position.copy(origin);
    particles.position.y+=radius?.36:.95;
    particles.frustumCulled=false;
    scene.add(particles);
    let fracture;
    if(type==='ultimate'||type==='area'){
      const lines=[];
      const branches=type==='ultimate'?16:11;
      for(let k=0;k<branches;k++){
        const angle=k/branches*Math.PI*2;
        let x=0,z=0;
        for(let i=1;i<=4;i++){
          const radius=span*i*.235, offset=(i%2?1:-1)*.065;
          const nextX=Math.cos(angle+offset)*radius,nextZ=Math.sin(angle+offset)*radius;
          lines.push(x,0,z,nextX,0,nextZ);x=nextX;z=nextZ;
        }
      }
      const decalGeometry=new THREE.BufferGeometry();
      decalGeometry.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
      fracture=new THREE.LineSegments(decalGeometry,new THREE.LineBasicMaterial({color:tint,transparent:true,
        opacity:.72,depthWrite:false,blending:THREE.AdditiveBlending}));
      fracture.position.copy(origin);
      fracture.position.y+=.24;
      scene.add(fracture);
    }
    let streak;
    if(type==='level'||type==='slash'||type==='weapon'){
      const geo=type==='level'?new THREE.CylinderGeometry(.23,.42,3.4,12,1,true):
        new THREE.TorusGeometry(.59,.038,7,30,Math.PI*.84);
      streak=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:type==='level'?0xffd35d:0xffead5,
        transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
      streak.position.copy(origin);
      streak.position.y+=type==='level'?1.7:1.05;
      if(type!=='level')streak.rotation.set(.18,.48,.55);
      scene.add(streak);
    }
    effects.push({ring,particles,streak,fracture,data,vectors,span,time:0,life:type==='level'?1.6:type==='ultimate'?1.05:type==='dash'?.26:.59});
  }
  const aura=new THREE.Group();
  for(let i=0;i<3;i++){
    const mesh=new THREE.Mesh(new THREE.TorusGeometry(.62+i*.1,.022,8,48),
      new THREE.MeshBasicMaterial({color:i%2?tint:0xffe8a0,transparent:true,opacity:.6,depthWrite:false,blending:THREE.AdditiveBlending}));
    mesh.rotation.x=Math.PI/2;
    aura.add(mesh);
  }
  aura.visible=false;
  scene.add(aura);
  return {burst,cast,trace,update(dt,position,buffed,now){
    for(let i=flights.length-1;i>=0;i--){
      const f=flights[i],m=f.mesh,t=(f.age+=dt)/.28;
      if(t>=1){scene.remove(m);m.geometry.dispose();m.material.dispose();flights.splice(i,1);continue}
      m.position.lerpVectors(f.a,f.b,t);m.rotation.z+=dt*14;m.material.opacity=Math.min(1,4*(1-t));
      if(f.melee)m.scale.setScalar(.6+t);
    }
    aura.visible=buffed;
    if(buffed){
      aura.position.copy(position);
      for(let i=0;i<3;i++) aura.children[i].position.y=.4+i*.46+Math.sin(now*.006+i)*.18;
    }
    for(let i=effects.length-1;i>=0;i--){
      const effect=effects[i], t=(effect.time+=dt)/effect.life;
      if(t>=1){
        for(const object of [effect.ring,effect.particles,effect.streak,effect.fracture].filter(Boolean)){
          scene.remove(object);object.geometry.dispose();object.material.dispose();
        }
        effects.splice(i,1);continue;
      }
      effect.ring.scale.setScalar(Math.max(.1,effect.span*(1-(1-t)**2)));
      effect.ring.material.opacity=(1-t)*.9;
      effect.particles.material.opacity=1-t;
      if(effect.fracture)effect.fracture.material.opacity=(1-t)*.72;
      if(effect.streak){effect.streak.material.opacity=(1-t)*.8;effect.streak.scale.setScalar(.78+t*.65);}
      effect.vectors.forEach(([x,y,z],j)=>{
        effect.data[j*3]=x*t;effect.data[j*3+1]=y*Math.sin(t*Math.PI);effect.data[j*3+2]=z*t;
      });
      effect.particles.geometry.attributes.position.needsUpdate=true;
    }
  }};
}
