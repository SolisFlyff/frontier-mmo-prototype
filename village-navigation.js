import * as THREE from 'three';

const position = new THREE.Vector3();
const projected = new THREE.Vector3();
const plates = new Map();

export function updateNameplates(world, camera, layer, phase, contractPhase) {
  camera.updateMatrixWorld();
  const active = new Set();
  const occupied=[];
  const halfX=46/Math.max(1,layer.clientWidth),halfY=16/Math.max(1,layer.clientHeight);
  for (const actor of [...world.actors,...world.distant]) {
    if (actor.defeated) continue;
    active.add(actor);
    let plate = plates.get(actor);
    if (!plate) {
      plate = document.createElement('div');
      plate.className = 'nameplate' + (actor.hostile ? ' hostile' : '');
      const name = document.createElement('b');
      name.textContent = actor.name;
      const caption = document.createElement('small');
      caption.textContent = actor.title || (actor.level ? 'Lv. ' + actor.level : actor.hostile ? '몬스터' : 'NPC');
      const mark = document.createElement('span');
      plate.append(mark, name, caption);
      layer.append(plate);
      plates.set(actor, plate);
    }
    const far=!actor.root;
    plate.classList.toggle('distant',far);
    const height = actor.boss ? 3.4 : actor.hostile ? 2.04 : 2.10;
    position.copy(actor.root?.position??actor.previewPosition);
    position.y += height;
    projected.copy(position).project(camera);
    plate.hidden = projected.z < -1 || projected.z > 1 || Math.abs(projected.x)>1 || Math.abs(projected.y)>1;
    if (!plate.hidden && far && occupied.some(([x,y])=>Math.abs(x-projected.x)<halfX*2 && Math.abs(y-projected.y)<halfY*2)) plate.hidden=true;
    if (!plate.hidden) {
      occupied.push([projected.x,projected.y]);
      const markerPhase=actor.guide?phase:actor.id==='aran'?contractPhase:'';
      plate.firstChild.textContent=markerPhase==='available'?'!':markerPhase==='ready'?'?':'';
      plate.firstChild.dataset.phase=markerPhase;
      plate.style.left = (projected.x*50+50)+'%';
      plate.style.top = (50-projected.y*50)+'%';
      plate.style.zIndex = String(1000-Math.floor(position.distanceTo(camera.position)));
    }
  }
  for (const [actor,plate] of plates) {
    if (!active.has(actor)) { plate.remove(); plates.delete(actor); }
  }
}

const grid = 1.6;
const trailClearance = .8;
const markerSpacing = 1.5;

function arrowSamples(points) {
  const samples = [];
  let remaining = markerSpacing / 2;
  for (let i=1; i<points.length; i++) {
    const from=points[i-1], to=points[i];
    const length=Math.hypot(to.x-from.x,to.z-from.z);
    if (length < 1e-6) continue;
    for (; remaining <= length; remaining+=markerSpacing) {
      samples.push({
        position: from.clone().lerp(to,remaining/length),
        heading: Math.atan2(to.x-from.x,to.z-from.z),
      });
    }
    remaining-=length;
  }
  return samples;
}

const neighbors = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

function route(world, start, goal, avoidProps=true) {
  const obstacles=avoidProps ? world.obstacles.filter(box=>!box.containsPoint(start)) : [];
  const cells = new Map();
  function cell(i,j) {
    const key=i+','+j;
    if (!cells.has(key)) {
      const x=start.x+i*grid,z=start.z+j*grid,y=world.ground(x,z);
      const blocked=y===undefined || obstacles.some(box=>x>box.min.x-.28 && x<box.max.x+.28 &&
        z>box.min.z-.28 && z<box.max.z+.28 && y+.95>box.min.y && y+.2<box.max.y);
      cells.set(key,{i,j,x,y,z,blocked,cost:Infinity,closed:false});
    }
    return cells.get(key);
  }
  const meters = Math.hypot(goal.x-start.x,goal.z-start.z);
  // At conversation distance actors may stand inside their prop's coarse
  // bounding box. Sample the actual terrain for the short approach.
  if (meters > 0 && meters <= 6 && !avoidProps) {
    const count = Math.ceil(meters / .75);
    const points = [];
    for (let i=0;i<=count;i++) {
      const x=start.x+(goal.x-start.x)*i/count,z=start.z+(goal.z-start.z)*i/count;
      const y=world.ground(x,z);
      if (y===undefined || (points.length && Math.abs(y-points.at(-1).y)>1.25)) break;
      points.push(new THREE.Vector3(x,y,z));
    }
    if (points.length===count+1) return points;
  }
  const first=cell(0,0);
  first.cost=0;
  const distance=node=>Math.hypot(node.x-goal.x,node.z-goal.z);
  const open=[first];
  for(let visited=0;open.length && visited<5000;visited++){
    let best=0;
    for(let i=1;i<open.length;i++) if(open[i].cost+1.4*distance(open[i])<open[best].cost+1.4*distance(open[best])) best=i;
    const current=open.splice(best,1)[0];
    if(current.closed) continue;
    current.closed=true;
    if(current!==first && distance(current)<=2.2) {
      const points=[];
      for(let node=current;node;node=node.parent) points.unshift(new THREE.Vector3(node.x,node.y,node.z));
      return points;
    }
    for(const [dx,dz] of neighbors){
      const next=cell(current.i+dx,current.j+dz);
      if(next.closed || next.blocked || Math.abs(next.y-current.y)>1.25) continue;
      if(dx&&dz&&(cell(current.i+dx,current.j).blocked || cell(current.i,current.j+dz).blocked)) continue;
      const cost=current.cost+grid*Math.hypot(dx,dz);
      if(cost>=next.cost) continue;
      next.cost=cost;
      next.parent=current;
      open.push(next);
    }
  }
  return [];
}

export class QuestTrail {
  constructor(scene) {
    this.group=new THREE.Group();
    this.group.name='quest-trail';
    const arrow=new THREE.Shape().moveTo(-.40,-.23).lineTo(0,.40).lineTo(.40,-.23)
      .lineTo(.24,-.23).lineTo(0,.12).lineTo(-.24,-.23).closePath();
    const geometry=new THREE.ExtrudeGeometry(arrow,{depth:.09,bevelEnabled:true,
      bevelThickness:.025,bevelSize:.025,bevelSegments:1,curveSegments:1});
    geometry.rotateX(Math.PI/2);
    const material=new THREE.MeshBasicMaterial({color:0xffdf6a,transparent:true,opacity:.98,
      depthTest:false,depthWrite:false,toneMapped:false});
    const glow=new THREE.MeshBasicMaterial({color:0xffaf48,transparent:true,opacity:.25,
      depthTest:false,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending});
    this.arrows=new THREE.InstancedMesh(geometry,material,256);
    this.glow=new THREE.InstancedMesh(geometry,glow,256);
    for (const mesh of [this.glow,this.arrows]) {
      mesh.frustumCulled=false;
      mesh.renderOrder=999;
      this.group.add(mesh);
    }
    this.group.visible=false;
    scene.add(this.group);
    this.distance=document.getElementById('quest-distance');
    this.anchor=new THREE.Vector3();
    this.dummy=new THREE.Object3D();
  }

  start(target) {
    this.target=target;
    this.due=0;
    this.points=[];
    this.cursor=1;
  }

  stop() {
    this.target=null;
    this.points=[];
    this.group.visible=false;
    this.distance.textContent='';
  }

  direction(player, out) {
    while(this.cursor<this.points.length){
      const point=this.points[this.cursor];
      out.set(point.x-player.x,point.z-player.z);
      if(out.lengthSq()>.25**2) return out.normalize();
      this.cursor++;
    }
    return out.set(0,0);
  }

  update(world, player, now, arrive, radius=2.35, driving=false) {
    if (!this.target) return;
    const target=this.target.root?.position ?? this.target;
    const meters=Math.hypot(target.x-player.x,target.z-player.z);
    this.distance.textContent=Math.ceil(meters)+' m'+(this.due && !this.group.visible ? ' · 경로를 찾는 중' : '');
    if(meters<=radius){this.stop();arrive();return;}
    if(driving && this.cursor<this.points.length){
      if(now>=this.due){
        this.due=now+250;
        this.draw(world,[player,...this.points.slice(this.cursor)]);
      }
      return;
    }
    if(now<this.due || (!driving && this.group.visible && this.anchor.distanceTo(player)<.9 &&
      this.destination.distanceToSquared(new THREE.Vector3(target.x,0,target.z))<1)) return;
    this.due=now+450;
    this.anchor.copy(player);
    this.destination=new THREE.Vector3(target.x,0,target.z);
    const preferred=route(world,player,target);
    const points=preferred.length || driving ? preferred : route(world,player,target,false);
    this.points=points;
    this.cursor=1;
    this.group.visible=points.length>1;
    if(!this.group.visible){this.distance.textContent+=' · 경로를 찾는 중';return;}
    this.distance.textContent=Math.ceil(meters)+' m';
    this.draw(world,points);
  }

  draw(world,points) {
    const samples=arrowSamples(points);
    this.glow.count=this.arrows.count=Math.min(samples.length,256);
    for(let i=0;i<this.arrows.count;i++){
      const {position,heading}=samples[i];
      this.dummy.position.copy(position);
      this.dummy.position.y=(world.ground(position.x,position.z) ?? position.y)+trailClearance;
      this.dummy.rotation.y=heading;
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.arrows.setMatrixAt(i,this.dummy.matrix);
      this.dummy.scale.set(1.38,1,1.38);
      this.dummy.updateMatrix();
      this.glow.setMatrixAt(i,this.dummy.matrix);
    }
    this.arrows.instanceMatrix.needsUpdate=this.glow.instanceMatrix.needsUpdate=true;
  }
}
