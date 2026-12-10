import * as THREE from 'three';

const position = new THREE.Vector3();
const projected = new THREE.Vector3();
const plates = new Map();

export function updateNameplates(world, camera, layer, guide, step) {
  camera.updateMatrixWorld();
  const active = new Set();
  for (const actor of world.actors) {
    if (!actor.root || actor.defeated) continue;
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
    const height = actor.hostile ? 2.04 : 2.10;
    position.copy(actor.root.position);
    position.y += height;
    projected.copy(position).project(camera);
    plate.hidden = projected.z < -1 || projected.z > 1 || Math.abs(projected.x)>1 || Math.abs(projected.y)>1;
    if (!plate.hidden) {
      plate.firstChild.textContent = actor.name === guide && step < 2 ? (step ? '?' : '!') : '';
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
const trailClearance = .5;

function surfacePoints(world, points) {
  const result = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    const steps = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z) / .25);
    for (let step = i === 1 ? 0 : 1; step <= steps; step++) {
      const t = step / steps;
      const x = THREE.MathUtils.lerp(a.x,b.x,t), z = THREE.MathUtils.lerp(a.z,b.z,t);
      const height = world.ground(x,z) ?? THREE.MathUtils.lerp(a.y,b.y,t);
      result.push(new THREE.Vector3(x,height+trailClearance,z));
    }
  }
  return result;
}
const neighbors = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

function route(world, start, goal) {
  const cells = new Map();
  function cell(i,j) {
    const key=i+','+j;
    if (!cells.has(key)) {
      const x=start.x+i*grid,z=start.z+j*grid,y=world.ground(x,z);
      const blocked=y===undefined || world.obstacles.some(box=>x>box.min.x-.28 && x<box.max.x+.28 &&
        z>box.min.z-.28 && z<box.max.z+.28 && y+.95>box.min.y && y+.2<box.max.y);
      cells.set(key,{i,j,x,y,z,blocked,cost:Infinity,closed:false});
    }
    return cells.get(key);
  }
  const meters = Math.hypot(goal.x-start.x,goal.z-start.z);
  // At conversation distance actors may stand inside their prop's coarse
  // bounding box. Sample the actual terrain for the short approach.
  if (meters <= 6) {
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
  for(let visited=0;open.length && visited<750;visited++){
    let best=0;
    for(let i=1;i<open.length;i++) if(open[i].cost+distance(open[i])<open[best].cost+distance(open[best])) best=i;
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
    this.line=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffdd78,transparent:true,opacity:.93,depthTest:false,depthWrite:false,toneMapped:false}));
    const arrow=new THREE.Shape().moveTo(-.24,-.18).lineTo(0,.36).lineTo(.24,-.18).lineTo(0,-.06).lineTo(-.24,-.18);
    const geometry=new THREE.ShapeGeometry(arrow);
    geometry.rotateX(-Math.PI/2);
    this.arrows=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({
      color:0xffd36e,side:THREE.DoubleSide,transparent:true,opacity:.95,depthWrite:false,depthTest:false,toneMapped:false,
    }),256);
    this.arrows.frustumCulled=false;
    this.line.renderOrder=100;
    this.arrows.renderOrder=101;
    this.group.add(this.line,this.arrows);
    this.group.visible=false;
    scene.add(this.group);
    this.distance=document.getElementById('quest-distance');
    this.anchor=new THREE.Vector3();
    this.dummy=new THREE.Object3D();
  }

  start(target) {
    this.target=target;
    this.due=0;
  }

  stop() {
    this.target=null;
    this.group.visible=false;
    this.distance.textContent='';
  }

  update(world, player, now, arrive) {
    if (!this.target) return;
    const target=this.target.root?.position ?? this.target;
    const meters=Math.hypot(target.x-player.x,target.z-player.z);
    this.distance.textContent=Math.ceil(meters)+' m'+(this.due && !this.group.visible ? ' · 경로를 찾는 중' : '');
    if(meters<=2.35){this.stop();arrive();return;}
    if(now<this.due || (this.group.visible && this.anchor.distanceTo(player)<.9 &&
      this.destination.distanceToSquared(new THREE.Vector3(target.x,0,target.z))<1)) return;
    this.due=now+450;
    this.anchor.copy(player);
    this.destination=new THREE.Vector3(target.x,0,target.z);
    const points=route(world,player,target);
    this.group.visible=points.length>1;
    if(!this.group.visible){this.distance.textContent+=' · 경로를 찾는 중';return;}
    this.distance.textContent=Math.ceil(meters)+' m';
    this.line.geometry.dispose();
    this.line.geometry=new THREE.BufferGeometry().setFromPoints(surfacePoints(world,points));
    this.arrows.count=Math.min(points.length-1,256);
    for(let i=0;i<this.arrows.count;i++){
      const point=points[i],next=points[i+1];
      this.dummy.position.copy(point).lerp(next,.55);
      this.dummy.position.y=(world.ground(this.dummy.position.x,this.dummy.position.z) ?? this.dummy.position.y)+trailClearance;
      this.dummy.rotation.y=Math.atan2(point.x-next.x,point.z-next.z);
      this.dummy.updateMatrix();
      this.arrows.setMatrixAt(i,this.dummy.matrix);
    }
    this.arrows.instanceMatrix.needsUpdate=true;
  }
}
