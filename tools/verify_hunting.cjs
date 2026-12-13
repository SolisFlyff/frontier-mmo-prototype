'use strict';
// Isolated browser test of the real static client. Only the backend origin is stubbed.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn,spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {staticWeb}=require('../server/frontier-static.cjs');
const root=path.resolve(__dirname,'..');
async function browserScenario() {
  const $ = selector => document.querySelector(selector);
  addEventListener('error',e=>fetch('/__stage',{method:'POST',body:String(e.message)+' '+e.lineno}),{once:true});
  const note = message => fetch('/__stage', {method:'POST', body:message});
  function check(condition, label) {
    if (!condition) throw Error(label);
  }
  async function until(test, label, timeout=50000) {
    const deadline=performance.now()+timeout;
    while (!test()) {
      if (performance.now()>deadline) throw Error(label+' '+$('#quest-distance')?.textContent+' '+$('#crown-city header')?.textContent);
      await new Promise(resolve=>setTimeout(resolve,200));
    }
  }
  const choiceButton = label => [...document.querySelectorAll('#field-choices button')]
    .find(button=>button.getAttribute('aria-label')===label);
  function choice(name,action) {
    const button=choiceButton(name+' '+action);
    check(button&&!button.disabled,'missing or disabled: '+name+' '+action);
    button.click();
  }
  let visitedCity=false;
  async function openNpc(name) {
    if(!visitedCity){
      $('#field-map').click();
      $('#open-atlas').click();
 const filter=$('#atlas select');
 for(const [kind,count] of Object.entries({maps:100,quests:6261,monsters:3534,items:7706,npc:2623,levels:125})){
  filter.value=kind;filter.dispatchEvent(new Event('change'));
  await until(()=>$('#atlas output').textContent.endsWith('/ '+count),'atlas '+kind,12000);
  check(document.querySelectorAll('#atlas article').length===16,'atlas pagination');
 }
 const query=$('#atlas input');query.value='125';query.dispatchEvent(new Event('input'));
 check($('#atlas article').textContent.includes('125'),'level search');
 $('#atlas').close();await note('PASS atlas all six categories and search');
 $('#crown-enter').click();
      await note('walking to portal');
      const monitor=setInterval(()=>note('gate '+$('#quest-distance').textContent+' '+$('#auto-move-status').hidden),7000);
      check($('#crown-city').hidden,'map bypassed portal');
      await until(()=>!$('#crown-city').hidden,'walking to Keter portal',90000);
      clearInterval(monitor);await note('portal reached');
      check($('#crown-city').tagName==='SECTION' && $('#crown-city canvas') && document.querySelectorAll('#crown-city nav button').length===6,'capital entry');
      await until(()=>$('#crown-city canvas')?.dataset.ready==='true','Keter render',90000);
      for(const element of [$('#joy'),$('#skills .skill'),$('#skills-open')]){
  const r=element.getBoundingClientRect();
  check(element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),'city hit '+element.id+' '+element.className);
 }
 const before=$('#map-marker').textContent;
 window.dispatchEvent(new KeyboardEvent('keydown',{key:'d'}));
 try{await until(()=>$('#map-marker').textContent!==before,'city movement',9000)}finally{window.dispatchEvent(new KeyboardEvent('keyup',{key:'d'}))}
 $('#skills-open').click();check($('#skill-book').open,'city skills');$('#skill-book').close();
 await note('Keter movement, shared controls, skill book PASS');
 $('#crown-city nav button:last-child').click();
      await note('Keter map loaded, six destinations and palace selected');
      $('#back-field').click();check($('#crown-city').hidden,'return portal');
      $('#field-map').click();
      await until(()=>!$('#exp-enter').disabled,'expedition list');
      $('#exp-enter').click();await until(()=>!$('#exp-leave').parentElement.hidden,'instance arrival');
      $('#exp-leave').click();check($('#exp-leave').parentElement.hidden,'instance return');
      const pick=$('#exp-enter').previousElementSibling;
      check(pick.options.length===38,'field and dungeon count');
      for(let i=15;i<38;i++){
        $('#field-map').click();pick.selectedIndex=i;$('#exp-enter').click();
        check(!$('#exp-leave').parentElement.hidden && $('#exp-leave').parentElement.querySelector('select').length,'missing adjacent portal '+i);
        $('#exp-leave').click();
      }
      await note('PASS expedition portal and return, 23 connected fields');
      visitedCity=true;
    }
    $('#field-map').click();
    choice(name,'길 안내');
  }
  try {
    const {World,loadModel}=await import('./village-world.js?v=gates1');
    const {loadEquipment}=await import('./village-equipment.js?v=saddle1');
    const {buildProfile,races,classes}=await import('./village-roster.js?v=saddle1');
    const {enterVillage}=await import('./village-game.js?v=gates1');
    const {localPlayer}=await import('./saveManager.js?v=saddle1');
    let field;
    const layout=World.prototype.updateActors;
    World.prototype.updateActors=function(...args) {
      const result=layout.apply(this,args);
      field=this;
      return result;
    };
    const restored=sessionStorage.getItem('hunting-test-resume')==='1';
    const profile=buildProfile('초소궁수',races[0],classes[2]);
    const fixture={id:'field-ui-fixture',name:profile.name,race:0,job:2,xp:0,gold:44,hp:30,mp:1,
      position:{x:3710,y:0,z:-544,yaw:-1.28},quest:{chapter:1,phase:'active',progress:2},
      items:[{id:9603,count:1,equipped:true},{id:900001,count:2,equipped:false},{id:31005,count:1,equipped:false}]};
    $('#title-screen').hidden=true;
    $('#play-screen').hidden=false;
    await note(restored?'reloading saved archer':'loading actual game modules');
    await enterVillage(profile,await loadModel(profile.race.model),note,restored?localPlayer():fixture);
    check(field,'world did not enter');
    const item=id=>localPlayer().items.find(i=>i.id===id);
    check(item(701)?.equipped&&!item(9603),'legacy archer migration');
    check(field.actors.filter(m=>m.hostile).length<=16,'near monster rig budget');
    check(field.distant.some(r=>Math.hypot(r.x-3710,r.z+544)>76),'distant monsters missing');
    check(field.batches.flat().some(m=>m.count>0&&m.geometry.attributes.position.count),'distant geometry');
    if (restored) {
      check(localPlayer().growth.exactXP===Number(sessionStorage.getItem('chartXp')),'chart XP changed on reload');
      check(item(910002)?.equipped&&item(910004)?.count>=1,'equipment after reload');
      check(localPlayer().quest.contract.phase==='active'&&localPlayer().quest.phase==='ready','quests after reload');
      check(localPlayer().gold>=6,'gold after reload');
      check(localPlayer().growth.guild?.notice==='Field notice' && localPlayer().growth.wearing.mount==='rose-horn','guild and mount persistence');
 await note('RESUMED equipment, gold and both quests');
      await fetch('/__done',{method:'POST',body:'PASS'});
      return;
    }
    const expected=[['sword'],['dagger-right','dagger-left'],['small-bow','archer-quiver'],['cane'],['cane'],['cane']];
    for (let job=0;job<expected.length;job++) {
      const parts=await loadEquipment(job);
      for(const name of expected[job]) check(parts.some(p=>p.name===name),'job '+job+' missing '+name);
      if(job===2)check(parts.find(p=>p.name==='small-bow').bone===126,'left hand socket');
    }
    const {QuestTrail}=await import('./village-navigation.js?v=coast4');
    const {destinations}=await import('./frontier-field.js?v=saddle1');
    const {Scene,Vector3}=await import('three');
    const {vanity}=await import('./frontier-vanity.js?v=saddle1');
    const {combatEffects}=await import('./combatEffects.js?v=saddle1');
    const dummy=new Scene(),socket=new Scene(),stage=new Scene();
    const actor={root:dummy,visual:{traverse:fn=>fn({isSkinnedMesh:true,skeleton:{bones:Array(7).fill(socket)}})}};
    const appearance=vanity(actor,{pet:true,wings:true,mount:true},stage,true);
    check(await appearance.ready,'native GLB loading');appearance.update(.016,200,6,true);
    check(dummy.children.filter(o=>o.children.length).length===2&&socket.children[0].children.length===2&&socket.children.length===1&&appearance.mountedPreview,'companion equipment');
    appearance.dispose();
 const worldRig=await import('./village-world.js?v=gates1');
 for(const [i,mount] of ['horse-8851','horse-8886','dusk-runner','thunder','rose-horn'].entries()){
  const body=worldRig.rig(await worldRig.loadModel('public/quality/actors/Character_'+[1087358,1087409,1087342][i%3]+'.glb'));
  const gear=vanity(body,{mount,wings:true,costume:true},stage);
  check(await gear.ready,'load '+mount);
  const carrier=body.root.children.find(o=>o.seat);
  check(carrier,'missing saddle '+mount);
  let joints;body.visual.traverse(obj=>{if(obj.isSkinnedMesh)joints=obj.skeleton.bones});
  const atRest=joints[22].position.clone(),first=new Vector3();let travel=0;
  for(let j=0;j<25;j++){
   body.motion.update(.04);gear.update(.04,j*40,6,true);
   const seat=carrier.seat.getWorldPosition(new Vector3());
   check(body.visual.getWorldPosition(new Vector3()).distanceTo(seat)<.001,'seat '+mount);
   if(!j)first.copy(seat);travel=Math.max(travel,first.distanceTo(seat));
   check(joints[5].position.z>.15&&joints[22].position.y<-.25,'bent knees '+mount);
  }
  check(travel>.001,'moving socket '+mount);
  gear.update(.04,1200,0,false);check(joints[22].position.distanceTo(atRest)<.05,'dismount '+mount);gear.dispose();
 }
 await note('five moving saddles, three character models and dismount PASS');
    const fx=combatEffects(stage,0x4488ff),baseCount=stage.children.length;
    for(const id of [100,200,325,400,514,600])fx.cast(new Vector3(),new Vector3(4,0,2),id,0xffaaee);
    fx.update(.05,new Vector3(),false,40);check(stage.children.length===baseCount+6,'skill visuals');
    fx.update(.5,new Vector3(),false,540);check(stage.children.length===baseCount,'effect cleanup');
    await note('horse, nine tails, wings, class effects and cleanup verified');
    const probe=new QuestTrail(new Scene());
    function plan(...args){
      let slices=0;
      do{probe.update(...args);check(++slices<5000,'planner did not finish')}while(probe.search);
    }
    const start=new Vector3(3664.405,field.ground(3664.405,-557.2542),-557.2542);
    for (const goal of [...destinations,field.records.find(r=>r.id==='sena')]) {
      probe.start(goal);plan(field,start,1,()=>{},4,true);
      check(probe.points.length>1,'no walkable route from village to '+goal.id);
    }
    // Start within conversation range, but behind a wall. The only opening
    // is too narrow and offset for the coarse grid.
    const wall=(lo,hi)=>({min:{x:-.2,y:-1,z:lo},max:{x:.2,y:3,z:hi}});
    const terrain=(x,z)=>Math.abs(x)<=8 && Math.abs(z)<=8 ? 0 : undefined;
    const courtyard={obstacles:[wall(-9,3.6),wall(4.4,9)],ground:terrain};
    const origin=new Vector3(-1.5,0,0), gateGoal=new Vector3(1.5,0,0);
    const premature=()=>{throw Error('arrival through wall')};
    probe.start(gateGoal);
    plan(courtyard,origin,1,premature,4,true);
    plan(courtyard,origin,501,premature,4,true);
    check(probe.points.some(p=>p.z>=3.88 && p.z<=4.12),'missed narrow gate');
    check(probe.points.at(-1).x>.48,'stopped on wrong side of gate');
    probe.start(gateGoal);
    plan({obstacles:[],ground:(x,z)=>Math.abs(x)<.3 && z<3 ? 1 : terrain(x,z)},origin,1,premature,1,true);
    check(probe.points.some(p=>p.z>=3),'cut across raised terrain');
    await note('wall, narrow gate retry and terrain detour verified');
    const missed=[],began=performance.now();
    for(const mob of field.records.filter(m=>m.id?.startsWith('highlands-'))){
      check(field.ground(mob.x,mob.z)<92,'mountain spawn '+mob.id);
      if(!mob.id.endsWith('-0'))continue;
      probe.start(mob);plan(field,start,1,()=>{},5,true);
      if(!probe.points.length)missed.push(mob.level);
    }
    check(!missed.length,'unreachable '+missed.join(','));
    await note('flat spawns and 50 hunting routes verified in '+Math.round(performance.now()-began)+'ms');
    probe.start(new Vector3(30,0,0));
    const blocked={obstacles:[],ground:terrain};
    for(let k=0;k<3;k++)plan(blocked,origin,1+500*k,premature,1,true);
    check(probe.failed && !probe.search,'no terminal failure');
    probe.update(blocked,origin,8000,premature,1,true);
    check(!probe.search && probe.failed,'restarted blocked search');
    probe.stop();
    $('#skills-open').click();$('#art-tabs').children[1].click();
 check($('#art-index').children.length>=30 && !$('#art-index').hidden,'skill chart');
 $('#skill-book').close();$('#guild-open').click();$('#guild-name').value='FieldTest';$('#guild-create').requestSubmit();
 $('#guild-tabs').children[2].click();check($('#guild-chart').children.length===10,'guild tiers');
 $('#guild-tabs').children[1].click();$('#guild-notice').value='Field notice';$('#guild-save-notice').click();$('#guild-dialog').close();
 $('#inventory-open').click();$('#inventory-items [data-item="31005"]').click();$('#inventory-action').click();
 check(!item(31005)&&localPlayer().growth.wearing.mount==='horse-31005','voucher consumption');$('#inventory').close();
 await note('white horse voucher consumed and equipped');
 $('#shop-open').click();const horse=Array.from($('#shop-list').children).find(b=>b.textContent.includes('유니콘'));
 horse.click();$('#shop-buy').click();$('#shop-dialog').close();
 check(localPlayer().growth.wearing.mount==='rose-horn','mount purchase');
 $('#mount-toggle').click();check($('#mount-toggle').getAttribute('aria-pressed')==='true','ride');$('#mount-toggle').click();
 await note('guild, class index, purchase and riding verified');
 const left=$('#joy').getBoundingClientRect(), right=$('#skills').getBoundingClientRect();
    check(left.width>=60 && right.left>left.right,'landscape control overlap');
    await note('six class loadouts, native bow, distant actors, village-to-field paths and landscape controls verified');
    await until(()=>document.querySelectorAll('.nameplate').length>3,'NPC and monster nameplates');
    await openNpc('보급병 세아');
    choice('노을결 파편','판매');
    const sale=$('.sale-box');sale.querySelector('button').click();
    check(sale.querySelector('input').value==='2'&&localPlayer().gold===44,'MAX preview');
    sale.querySelector('button:last-child').click();
    check(localPlayer().gold===52&&!item(900001),'sale settlement');
    choice('새벽매듭 흉갑','1개 구매');
    choice('새벽이슬 회복약','1개 구매');
    choice('새벽이슬 회복약','1개 구매');
    choice('푸른샘 마나약','1개 구매');
    choice('푸른샘 마나약','1개 구매');
    check(localPlayer().gold===6&&item(910004).count===2,'purchase settlement');
    check(choiceButton('새벽매듭 흉갑 1개 구매').disabled,'duplicate gear purchase');
    $('#field-dialog').close();
    $('#belt button:last-child').click();
    const pick=$('#belt-settings .flask-type');check(pick.options.length===3,'health chart selection');
 pick.value='31015';pick.onchange();check(pick.value==='31015','chart flask');pick.value='910004';pick.onchange();
 const limit=$('#belt-settings .threshold');limit.value='90';limit.onchange();
    $('#belt-settings').close();
    await until(()=>item(910004)?.count===1,'automatic HP potion',7000);
    limit.value='0';limit.onchange();
    document.dispatchEvent(new CustomEvent('frontier-potion',{detail:910010}));
    check(item(910010).count===2,'shared cooldown bypass');
    await note('MAX settlement, auto HP and shared MP cooldown verified');
    $('#inventory-open').click();
    $('#inventory-items [data-item="910002"]').click();
    $('#inventory-action').click();
    check(item(910002).equipped,'equip purchased armor');
    $('#inventory').close();
    await openNpc('아란');
    choice('성소의 감시병','의뢰 수락');
    check(localPlayer().quest.contract.phase==='active','accept field quest');
    $('#field-dialog').close();
    await note('sold shard, bought potion and armor, equipped chest, accepted contract');
    $('.quest').click();
    await until(()=>$('#quest-distance').textContent.includes('m')||localPlayer().quest.phase==='ready','quest distance/path');
    await until(()=>localPlayer().quest.phase==='ready','wolf combat did not complete',110000);
    check(localPlayer().quest.progress===3&&item(900001).count>=1,'wolf drops and kill credit');
    check(localPlayer().growth.exactXP>0,'chart XP was not saved');
    sessionStorage.setItem('chartXp',String(localPlayer().growth.exactXP));
    await until(()=>$('#quest-dialog').open,'automatic return to guide after last wolf',90000);
 await note('PASS wolf hunt, automatic NPC return and report dialog');
 $('#quest-dialog').close();
    sessionStorage.setItem('hunting-test-resume','1');
    location.reload();
  } catch (error) {
    await fetch('/__done',{method:'POST',body:'FAIL '+(error.stack||error)});
  }
}

async function verify(){
  const {thresholds,progress,award}=await import('../native-levels.js');
  const {makeSkills}=await import('../frontier-skills.js');
  for(let i=1;i<=125;i++){
    const base=50*(i-1)**2;
    assert.equal(progress(base).total,thresholds[i-1]);
    const end=award(base,thresholds[i]-1,1);
    assert.equal(end.legacy,50*i*i);
    assert.equal(progress(end.legacy,end.total).total,thresholds[i]);
  }
  const skills=Array.from({length:6},(_,i)=>makeSkills(i)).flat();
  assert.equal(new Set(skills.map(s=>s.nativeId)).size,24);
  assert.ok(skills.every(s=>s.cooldown>0&&s.range>0&&s.cost>=0));
  const ac=await import('../academy.js'),chart=await import('../training-charts.js');
 assert.equal(chart.arts.length,204);assert.equal(chart.arts.reduce((n,s)=>n+s.ranks.length,0),719);
 for(const [job,id] of [106,208,317,410,518,606].entries()){
  const a=chart.arts.find(s=>s.id===id);
  assert.equal(ac.alternative(id,job,a.lv-1),null);assert.equal(ac.alternative(id,(job+1)%6,125),null);
  assert.equal(ac.alternative(id,job,a.lv).cooldown,a.cd/1000);
  const {families,tree}=await import('../skill-tree.js');assert.equal(tree.length,748);
  const base=makeSkills(job),history=[];
  for(let pass=0;pass<10;pass++){
   const sheet=ac.trainingSheet(job,125,base,history);
   for(const s of chart.arts)if(families[s.id]===families[id]&&!sheet.check(s.id).reason)history.push(s.id);
  }
  assert.ok(ac.trainingSheet(job,125,base,history).ranks[id],'unreachable '+id);
  assert.equal(ac.trainingSheet(job,2,base,[]).points,2);
  assert.equal(ac.trainingSheet(job,3,base,[]).points,2);
 }
 assert.equal(ac.tier(9).capacity,30);assert.equal(ac.tier(10).lv,2);assert.equal(ac.tier(70).capacity,100);
 console.log('PASS 125 levels, 204 skills, 719 rank rows, 6 alternatives and guild thresholds');
  for(const file of fs.readdirSync(root).filter(f=>f.endsWith('.js'))){
    const result=spawnSync(process.execPath,['--check',path.join(root,file)],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
  }
  for(const name of ['small-bow','hunting-bow']){
    const b=fs.readFileSync(path.join(root,'public/quality/equipment',name+'.glb'));
    assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
    const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
    assert.ok(doc.meshes[0].primitives.length&&doc.images[0].bufferView!=null);
  }
  const field=await import(pathToFileURL(path.join(root,'frontier-field.js')));
  const quests=await import(pathToFileURL(path.join(root,'frontier-quests.js')));
  const monsters=JSON.parse(fs.readFileSync(path.join(root,'public/village/monsters.json')));
  const levels=new Set(monsters.map(m=>m.level));
  for(let level=1;level<=50;level++)assert.ok(levels.has(level),'monster level '+level);
  const campaign=quests.chapters.filter(q=>q.minLevel);
  assert.deepEqual(campaign.map(q=>q.minLevel),Array.from({length:11},(_,i)=>i+40));
  for(const q of campaign)assert.ok(monsters.some(m=>m.species===q.target && m.level===q.minLevel));
  assert.equal(quests.questState({chapter:5,phase:'complete'}).phase,'available');
  const c=quests.questState({chapter:2,phase:'active',progress:1}).contract;
  assert.equal(c.phase,'available');c.phase='active';
  assert.equal(field.countWatcher(c,'wolf'),false);
  for(let i=0;i<3;i++)assert.equal(field.countWatcher(c,'watcher'),true);
  assert.equal(c.phase,'ready');assert.equal(field.countWatcher(c,'watcher'),false);
  assert.deepEqual(quests.questState({chapter:3,contract:c}).contract,c);
  assert.deepEqual(field.quote('sena',31005,500,[],0),{gold:-500,count:1});
 assert.equal(field.quote('sena',31005,500,[{id:31005,count:1}],0),null);
 assert.deepEqual(field.quote('sena',31015,40,[],0),{gold:-40,count:1});
 assert.equal(field.quote('sena',8101,50,[{id:8101,count:30}],0),null);
 assert.equal(field.quote('nere',910004,5,[],2),null);
  assert.equal(field.quote('sena',900001,0,[],2),null);
  assert.equal(field.quote('rima',501,200,[],2),null);
  assert.deepEqual(field.quote('rima',501,20,[],0),{gold:-20,count:1});
  assert.equal(field.fieldDrop('lord',[],1),910003);
  assert.equal(field.fieldDrop('boar',[],0),910002);
  console.log('PASS modules, GLB geometry and textures, quest persistence, drops and vendor prices');
  if(!process.argv.includes('--browser'))return;
  const exe=process.env.FRONTIER_TEST_BROWSER||path.join(process.env['ProgramFiles(x86)']||'','Microsoft/Edge/Application/msedge.exe');
  assert.ok(fs.existsSync(exe),'Set FRONTIER_TEST_BROWSER to a Chromium browser');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'frontier-field-test-'));
  const serve=staticWeb(root);
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script type="module">[\s\S]*?<\/script>/,()=>'<script type="module">('+browserScenario.toString()+')()</script>');
  let finish;
  const done=new Promise(resolve=>finish=resolve);
  const server=http.createServer(async(req,res)=>{
    try{
      const name=new URL(req.url,'http://localhost').pathname;
      if(name==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(html);return;}
      // Software-rendered VMs can sample frames while retaining all simulation ticks.
      if(name==='/village-game.js' && process.argv.includes('--sample-frames')){
        res.writeHead(200,{'content-type':'text/javascript'});
        res.end(fs.readFileSync(path.join(root,'village-game.js'),'utf8').replace('composer.render(elapsed);','if(!(globalThis.frameCount++ % 24))composer.render(elapsed);').replace('function frame(now)', 'globalThis.frameCount=0;function frame(now)'));return;
      }
      if(name==='/backend-config.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end("export const backendOrigin='offline-test';");return;}
      if(name==='/__stage'||name==='/__done'){
        let message='';for await(const chunk of req)message+=chunk;
        console.log(message);res.end('ok');if(name==='/__done')finish(message);return;
      }
      if(!await serve(req,res,name)){res.writeHead(404);res.end();}
    }catch(e){res.writeHead(500);res.end(String(e));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const child=spawn(exe,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
    '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--window-size=800,480',
    '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore',windowsHide:true});
  child.on('error',e=>finish('FAIL '+e.message));child.on('exit',code=>finish('FAIL browser exited '+code));
  const timeout=setTimeout(()=>finish('FAIL browser timed out'),280000);
  try{assert.equal(await done,'PASS');}
  finally{clearTimeout(timeout);child.kill();server.close();server.closeAllConnections();
    if(path.dirname(profile)===os.tmpdir()&&path.basename(profile).startsWith('frontier-field-test-')){
      try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200});}catch{}
    }
  }
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
