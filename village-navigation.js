import * as THREE from 'three';

const position = new THREE.Vector3();
const projected = new THREE.Vector3();
const plates = new Map();

export function updateNameplates(world, camera, layer, phase, contractPhase) {
  camera.updateMatrixWorld();
  const active = new Set();
  const occupied=[];
  const halfX=46/Math.max(1,layer.clientWidth),halfY=16/Math.max(1,layer.clientHeight);
  for (const actor of [...world.actors,...world.distant.slice(0,36)]) {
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

// Use the same conservative terrain step for planning and steering.
export const stride = .18;
export const stepLimit = .24;
function inside(box,x,y,z,pad=.28){
  return x>box.min.x-pad && x<box.max.x+pad && z>box.min.z-pad && z<box.max.z+pad && y+.95>box.min.y && y+.2<box.max.y;
}
function clear(world,boxes,a,b){
  const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/stride));
  let prev=world.ground(a.x,a.z);
  if(!Number.isFinite(prev))return false;
  for(let k=1;k<=n;k++){
    const x=a.x+(b.x-a.x)*k/n,z=a.z+(b.z-a.z)*k/n,y=world.ground(x,z);
    if(!Number.isFinite(y)||Math.abs(y-prev)>stepLimit||boxes.some(box=>inside(box,x,y,z)))return false;
    prev=y;
  }
  return true;
}
export function approach(world,a,b){
  // A vendor may stand inside its own stall. Other walls must not trigger arrival.
  const y=world.ground(b.x,b.z);
  return clear(world,world.obstacles.filter(box=>!inside(box,b.x,y,b.z)&&!inside(box,a.x,a.y,a.z)),a,b);
}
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

function* route(world, start, goal, radius, grid) {
  // A cell only needs props within one diagonal step, including clearance.
  const props=new Map(),floor=world.ground(start.x,start.z);
  for(const box of world.obstacles){
    if(inside(box,start.x,floor,start.z))continue;
    for(let i=Math.floor((box.min.x-3)/16);i<=Math.floor((box.max.x+3)/16);i++)
      for(let j=Math.floor((box.min.z-3)/16);j<=Math.floor((box.max.z+3)/16);j++){
        const key=i*4096+j;
        if(!props.has(key))props.set(key,[]);
        props.get(key).push(box);
      }
  }
  const empty=[];
  // Prefer the open lanes between camps. Only enter the destination pack
  // on final approach, and allow a player already in danger to leave.
  const threats=(world.records||[]).filter(m=>m.hostile&&!m.practice&&!m.defeated);
  const camp=threats.some(t=>Math.hypot(goal.x-t.x,goal.z-t.z)<(t.boss?12:8)+radius);
  const buckets=new Map();
  for(const m of threats){
    for(let i=Math.floor((m.x-15)/24);i<=Math.floor((m.x+15)/24);i++)
      for(let j=Math.floor((m.z-15)/24);j<=Math.floor((m.z+15)/24);j++){
        const key=i*4096+j;
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push(m);
      }
  }
  function danger(x,z){
    let risk=0;
    const remaining=Math.hypot(x-goal.x,z-goal.z);
    for(const m of buckets.get(Math.floor(x/24)*4096+Math.floor(z/24))||[]){
      const range=m.boss?12:8;
      const d2=(m.x-x)**2+(m.z-z)**2;
      if(d2>(range+2)**2)continue;
      const d=Math.sqrt(d2);
      const final=camp && remaining<range+6;
      const escape=Math.hypot(start.x-m.x,start.z-m.z)<range;
      if(d<range && !escape && !final)risk+=4;
      risk+=Math.max(0,range+2-d)*(final ? .02 : escape ? 1 : .25);
    }
    // Bound the penalty of overlapping packs so a surrounded target
    // does not exhaust the search before the last approach.
    return Math.min(3,risk);
  }
  const cells = new Map();
  function cell(i,j) {
    const key=i+','+j;
    if (!cells.has(key)) {
      const x=start.x+i*grid,z=start.z+j*grid,y=world.ground(x,z);
      const obstacles=props.get(Math.floor(x/16)*4096+Math.floor(z/16))||empty;
      const blocked=!Number.isFinite(y)||obstacles.some(box=>inside(box,x,y,z));
      cells.set(key,{i,j,x,y,z,obstacles,blocked,risk:blocked?Infinity:danger(x,z),cost:Infinity,closed:false});
    }
    return cells.get(key);
  }
  const first=cell(0,0);
  first.cost=0;
  const distance=node=>Math.hypot(node.x-goal.x,node.z-goal.z);
  // Binary heap with lazy deletion of superseded path costs.
  const open=[];
  function push(node){
    const row={node,cost:node.cost,f:node.cost+1.8*distance(node)};
    let i=open.length;
    while(i && open[(i-1)>>1].f>row.f){open[i]=open[(i-1)>>1];i=(i-1)>>1}
    open[i]=row;
  }
  function pop(){
    const top=open[0],last=open.pop();
    if(open.length){
      let i=0;
      while(i*2+1<open.length){
        let j=i*2+1;
        if(open[j+1]?.f<open[j].f)j++;
        if(open[j].f>=last.f)break;
        open[i]=open[j];i=j;
      }
      open[i]=last;
    }
    return top;
  }
  push(first);
  let deadline=performance.now()+2;
  for(let visited=0;open.length && visited<(grid>1 && distance(first)<100?2400:18000);visited++){
    if(visited%4===0 && performance.now()>=deadline){yield;deadline=performance.now()+2}
    const {node:current,cost:queued}=pop();
    if(current.closed||current.cost!==queued)continue;
    current.closed=true;
    if(current!==first && distance(current)<=radius && approach(world,current,goal)) {
      const points=[];
      for(let node=current;node;node=node.parent) points.unshift(new THREE.Vector3(node.x,node.y,node.z));
      return points;
    }
    for(const [dx,dz] of neighbors){
      const next=cell(current.i+dx,current.j+dz);
      if(next.closed || next.blocked || Math.abs(next.y-current.y)>1.25) continue;
      if(dx&&dz&&(cell(current.i+dx,current.j).blocked || cell(current.i,current.j+dz).blocked)) continue;
      const cost=current.cost+grid*Math.hypot(dx,dz)*(1+next.risk);
      if(cost>=next.cost || !clear(world,current.obstacles,current,next)) continue;
      next.cost=cost;push(next);
      next.parent=current;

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

  start(target, retry=0) {
    this.search=null;this.failed=false;this.group.visible=false;
    this.retry=retry;
    this.checkAt=0;this.checkedStart=undefined;
    this.target=target;
    this.due=0;
    this.points=[];
    this.cursor=1;
  }

  stop() {
    this.search=null;this.failed=false;this.target=null;
    this.points=[];
    this.group.visible=false;
    this.distance.textContent='';
  }

  direction(player, out) {
    while(this.cursor<this.points.length){
      const point=this.points[this.cursor];
      out.set(point.x-player.x,point.z-player.z);
      this.remaining=out.length();
      if(this.remaining>.005) return out.normalize();
      this.cursor++;
    }
    return out.set(0,0);
  }

  update(world, player, now, arrive, radius=2.35, driving=false) {
    if (!this.target || this.failed) return;
    if(this.search && this.anchor.distanceTo(player)>1){this.search=null;this.due=0}
    const target=this.target.root?.position ?? this.target;
    const meters=Math.hypot(target.x-player.x,target.z-player.z);
    this.distance.textContent=Math.ceil(meters)+' m'+(this.due && !this.group.visible ? ' · 경로를 찾는 중' : '');
    if(meters<=radius && approach(world,player,target)){this.stop();arrive();return;}
    if(driving && this.cursor<this.points.length && now>=this.checkAt){
      this.checkAt=now+450;
      const shifted=Math.hypot(this.destination.x-target.x,this.destination.z-target.z)>3;
      const unsafe=this.checkedStart!==this.cursor && this.points.slice(this.cursor,this.cursor+4).some(p=>(world.records||[]).some(m=>{
        if(!m.hostile||m.practice||m.defeated)return false;
        const range=m.boss?11:7;
        return Math.hypot(m.x-p.x,m.z-p.z)<range && Math.hypot(m.x-player.x,m.z-player.z)>range+1 && Math.hypot(p.x-target.x,p.z-target.z)>range+6;
      }));
      if(shifted || (unsafe && now>=(this.replanAt||0))){this.replanAt=now+3500;const cursor=this.cursor;this.start(this.target);this.checkedStart=cursor}
    }
    if(driving && this.cursor<this.points.length){
      if(now>=this.due){
        this.due=now+250;
        this.draw(world,[player,...this.points.slice(this.cursor)]);
      }
      return;
    }
    if(!this.search && (now<this.due || (!driving && this.group.visible && this.anchor.distanceTo(player)<.9 &&
      this.destination.distanceToSquared(new THREE.Vector3(target.x,0,target.z))<1))) return;
    if(!this.search){
      this.anchor.copy(player);
      this.destination=new THREE.Vector3(target.x,0,target.z);
      this.search=route(world,this.anchor,this.destination,radius,[1.6,.8,.45][this.retry]);
    }
    const result=this.search.next();
    if(!result.done)return;
    this.search=null;
    const points=result.value;
    this.due=now+450;
    if(!points.length){
      if(this.retry>=2){this.failed=true;this.distance.textContent='경로 없음';return}
      this.retry++;
    }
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
