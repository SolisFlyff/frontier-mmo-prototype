const scores={
  bastion:{step:.44,notes:[60,67,72,76,74,72,67,64,62,69,74,77,76,74,69,65],bass:[48,45,50,43],wave:'sine'},
  plains:{step:.34,notes:[57,64,69,64,60,67,72,67,55,62,67,62,59,65,71,65],bass:[45,48,43,47],wave:'triangle'},
  lord:{step:.24,notes:[50,57,58,57,53,60,62,60,49,56,57,56,52,59,61,59],bass:[38,41,37,40],wave:'triangle'},
};
const effects={
  blade:[420,115,.17,'sawtooth'],arrow:[1300,210,.17,'triangle'],magic:[320,890,.26,'sine'],
  area:[155,43,.43,'triangle'],buff:[420,920,.38,'sine'],ultimate:[115,28,.7,'triangle'],
  click:[460,330,.07,'sine'],quest:[392,784,.32,'triangle'],level:[523,1047,.5,'sine'],
};
const key='frontier.audio.v1';
const defaults={music:.37,sfx:.53,musicMuted:false,sfxMuted:false};
function settings(){
  try{
    const data=JSON.parse(localStorage.getItem(key));
    return {...defaults,...Object.fromEntries(Object.keys(defaults).filter(k=>typeof data?.[k]===typeof defaults[k])
      .map(k=>[k,typeof defaults[k]==='number'?Math.max(0,Math.min(1,data[k])):data[k]]))};
  }catch{return {...defaults};}
}

export class SoundManager{
  constructor(){
    this.settings=settings();
    this.region='bastion';
  }
  start(){
    if(!this.context){
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!Audio)return;
      this.context=new Audio();
      this.music=this.context.createGain();
      this.sfx=this.context.createGain();
      const limiter=this.context.createDynamicsCompressor();
      this.music.connect(limiter);
      this.sfx.connect(limiter);
      limiter.connect(this.context.destination);
      this.voices={};
      for(const zone of Object.keys(scores)){
        const gain=this.context.createGain();
        gain.gain.value=0;
        gain.connect(this.music);
        this.voices[zone]={gain,next:this.context.currentTime+.05,index:0};
      }
      this.mix();
      this.setRegion(this.region,true);
      this.timer=setInterval(()=>this.schedule(),90);
    }
    return this.context.resume().catch(()=>{});
  }
  mix(){
    if(!this.context)return;
    const s=this.settings,t=this.context.currentTime;
    this.music.gain.setTargetAtTime(s.musicMuted?0:s.music,t,.045);
    this.sfx.gain.setTargetAtTime(s.sfxMuted?0:s.sfx,t,.035);
  }
  setRegion(region,force=false){
    if(!scores[region]||(!force&&region===this.region))return;
    this.region=region;
    if(!this.context)return;
    for(const [name,voice] of Object.entries(this.voices)){
      voice.gain.gain.setTargetAtTime(name===region?1:0,this.context.currentTime,.48);
    }
  }
  tone(output,time,start,finish,life,wave,volume){
    const osc=this.context.createOscillator(),envelope=this.context.createGain();
    osc.type=wave;
    osc.frequency.setValueAtTime(start,time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20,finish),time+life);
    envelope.gain.setValueAtTime(.0001,time);
    envelope.gain.exponentialRampToValueAtTime(volume,time+Math.min(.035,life*.25));
    envelope.gain.exponentialRampToValueAtTime(.0001,time+life);
    osc.connect(envelope);envelope.connect(output);osc.start(time);osc.stop(time+life+.01);
    osc.onended=()=>{osc.disconnect();envelope.disconnect();};
  }
  schedule(){
    if(this.context.state!=='running')return;
    const now=this.context.currentTime;
    for(const [zone,voice] of Object.entries(this.voices)){
      const score=scores[zone];
      if(voice.next<now)voice.next=now+.025;
      while(voice.next<now+.2){
        const i=voice.index++,t=voice.next;
        voice.next+=score.step;
        const hz=note=>440*2**((note-69)/12);
        const melody=hz(score.notes[i%score.notes.length]);
        const bass=hz(score.bass[Math.floor(i/4)%score.bass.length]);
        this.tone(voice.gain,t,melody,melody,score.step*1.4,score.wave,.1);
        if(i%2===0)this.tone(voice.gain,t,bass,bass,score.step*2.4,'sine',.124);
        if(zone!=='bastion'&&i%4===0)this.tone(voice.gain,t,82,34,.22,'sine',.18);
      }
    }
  }
  play(name){
    const effect=effects[name];
    if(!effect||this.context?.state!=='running'||this.settings.sfxMuted)return;
    const [a,b,life,wave]=effect,t=this.context.currentTime+.006;
    this.tone(this.sfx,t,a,b,life,wave,wave==='sawtooth'?.10:.22);
    if(name==='quest'||name==='level') this.tone(this.sfx,t+.14,a*1.5,b*1.12,life*.75,'sine',.18);
  }
  bind(dialog){
    for(const kind of ['music','sfx']){
      const volume=dialog.querySelector('#audio-'+kind),mute=dialog.querySelector('#mute-'+kind);
      volume.value=this.settings[kind];
      mute.checked=this.settings[kind+'Muted'];
      const update=()=>{
        this.settings[kind]=Number(volume.value);
        this.settings[kind+'Muted']=mute.checked;
        try{localStorage.setItem(key,JSON.stringify(this.settings));}catch{}
        this.mix();
      };
      volume.addEventListener('input',update);
      mute.addEventListener('change',update);
    }
  }
}
export const sound=new SoundManager();
