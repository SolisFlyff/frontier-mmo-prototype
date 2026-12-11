import * as THREE from 'three';

export function combatEffects(scene, tint) {
  const effects=[];
  function burst(origin,radius,type){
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
    let streak;
    if(type==='level'||type==='slash'){
      const geo=type==='level'?new THREE.CylinderGeometry(.23,.42,3.4,12,1,true):
        new THREE.TorusGeometry(.59,.038,7,30,Math.PI*.84);
      streak=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:type==='level'?0xffd35d:0xffead5,
        transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
      streak.position.copy(origin);
      streak.position.y+=type==='level'?1.7:1.05;
      if(type==='slash')streak.rotation.set(.18,.48,.55);
      scene.add(streak);
    }
    effects.push({ring,particles,streak,data,vectors,span,time:0,life:type==='level'?1.6:type==='ultimate'?1.05:type==='dash'?.26:.59});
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
  return {burst,update(dt,position,buffed,now){
    aura.visible=buffed;
    if(buffed){
      aura.position.copy(position);
      for(let i=0;i<3;i++) aura.children[i].position.y=.4+i*.46+Math.sin(now*.006+i)*.18;
    }
    for(let i=effects.length-1;i>=0;i--){
      const effect=effects[i], t=(effect.time+=dt)/effect.life;
      if(t>=1){
        for(const object of [effect.ring,effect.particles,effect.streak].filter(Boolean)){
          scene.remove(object);object.geometry.dispose();object.material.dispose();
        }
        effects.splice(i,1);continue;
      }
      effect.ring.scale.setScalar(Math.max(.1,effect.span*(1-(1-t)**2)));
      effect.ring.material.opacity=(1-t)*.9;
      effect.particles.material.opacity=1-t;
      if(effect.streak){effect.streak.material.opacity=(1-t)*.8;effect.streak.scale.setScalar(.78+t*.65);}
      effect.vectors.forEach(([x,y,z],j)=>{
        effect.data[j*3]=x*t;effect.data[j*3+1]=y*Math.sin(t*Math.PI);effect.data[j*3+2]=z*t;
      });
      effect.particles.geometry.attributes.position.needsUpdate=true;
    }
  }};
}
