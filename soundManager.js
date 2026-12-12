// Each motif occupies two bars. The 24-bar arrangements are played in order.
const scores={
  bastion:{bpm:104,wave:'sine',chords:[[60,64,67],[57,60,64],[53,57,60],[55,59,62],[62,65,69],[64,67,71]],
    motifs:[[76,79,81,79,74,72,74,76],[72,76,79,77,76,74,71,74],[81,84,86,84,79,76,77,81],[77,76,74,72,71,74,76,72]],
    form:[0,1,2,3,0,1,2,3,4,5,2,3,1,4,2,3,0,5,2,3,4,3,2,0]},
  plains:{bpm:112,wave:'triangle',chords:[[57,60,64],[53,57,60],[60,64,67],[55,59,62],[62,65,69],[52,56,59]],
    motifs:[[69,72,76,74,72,69,67,69],[72,76,79,76,74,72,71,74],[76,79,81,84,83,79,76,74],[74,77,81,79,76,71,68,69]],
    form:[0,1,2,3,0,1,2,3,4,1,0,5,4,1,2,5,0,1,2,3,4,1,5,0]},
  lord:{bpm:120,wave:'triangle',chords:[[50,53,57],[46,50,53],[49,53,56],[45,48,52],[51,54,58],[45,49,52]],
    motifs:[[62,65,69,68,65,62,61,62],[58,62,65,69,68,65,64,61],[74,73,69,68,70,65,61,65],[70,73,77,76,73,69,64,62]],
    form:[0,1,2,3,0,1,4,5,0,4,1,5,2,4,1,5,0,1,2,3,4,2,5,0]},
};

const hz=note=>440*2**((note-69)/12);
const leadSteps=[0,1,3,6];
const effects={
  blade:[[620,90,.16,'triangle',.17]],
  arrow:[[1800,280,.16,'sine',.18]],
  magic:[[310,960,.20,'sine',.15],[600,1740,.14,'triangle',.07]],
  area:[[125,37,.37,'triangle',.25],[76,28,.29,'sine',.25]],
  ultimate:[[97,27,.55,'triangle',.28],[200,46,.39,'sine',.21]],
  buff:[[420,920,.38,'sine',.18]],
  defeat:[[170,43,.32,'triangle',.16],[280,76,.24,'sine',.11]],
  loot:[[932,932,.18,'sine',.15],[1397,1397,.24,'triangle',.12,.065],[1865,1865,.18,'sine',.10,.115]],
  click:[[460,330,.07,'sine',.13]],
  quest:[[392,784,.32,'triangle',.16],[588,878,.25,'sine',.12,.14]],
  level:[[523,1047,.5,'sine',.17],[784,1174,.38,'sine',.12,.14]],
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
      this.noiseBuffer=this.context.createBuffer(1,this.context.sampleRate,this.context.sampleRate);
      const samples=this.noiseBuffer.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
      this.voices={};
      for(const zone of Object.keys(scores)){
        const gain=this.context.createGain();
        gain.gain.value=0;
        gain.connect(this.music);
        this.voices[zone]={gain,next:this.context.currentTime+.05,index:0,from:0,to:0,fadeAt:0};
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
      const now=this.context.currentTime;
      const amount=Math.max(0,Math.min(1,(now-voice.fadeAt)/1.5));
      voice.from=voice.from+(voice.to-voice.from)*amount;
      voice.to=name===region?1:0;
      voice.fadeAt=now;
      const gain=voice.gain.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(force?voice.to:voice.from,now);
      if(force) voice.from=voice.to;
      else gain.linearRampToValueAtTime(voice.to,now+1.5);
    }
  }
  tone(output,time,start,finish,life,wave,volume,attack=.025){
    const osc=this.context.createOscillator(),envelope=this.context.createGain();
    osc.type=wave;
    osc.frequency.setValueAtTime(start,time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20,finish),time+life);
    envelope.gain.setValueAtTime(.0001,time);
    envelope.gain.exponentialRampToValueAtTime(volume,time+Math.min(attack,life*.4));
    envelope.gain.exponentialRampToValueAtTime(.0001,time+life);
    osc.connect(envelope);envelope.connect(output);osc.start(time);osc.stop(time+life+.01);
    osc.onended=()=>{osc.disconnect();envelope.disconnect();};
  }
  noise(output,time,life,frequency,volume){
    const source=this.context.createBufferSource(),filter=this.context.createBiquadFilter();
    const envelope=this.context.createGain();
    source.buffer=this.noiseBuffer;
    filter.type='bandpass';
    filter.frequency.value=frequency;
    filter.Q.value=.75;
    envelope.gain.setValueAtTime(volume,time);
    envelope.gain.exponentialRampToValueAtTime(.0001,time+life);
    source.connect(filter);filter.connect(envelope);envelope.connect(output);
    source.start(time,Math.random()*(1-life),life);
    source.onended=()=>{source.disconnect();filter.disconnect();envelope.disconnect();};
  }

  schedule(){
    if(this.context.state!=='running')return;
    const now=this.context.currentTime;
    for(const [zone,voice] of Object.entries(this.voices)){
      const score=scores[zone],step=30/score.bpm;
      if(voice.next<now){
        const skipped=Math.ceil((now-voice.next)/step);
        voice.next+=skipped*step;
        voice.index+=skipped;
      }
      while(voice.next<now+.23){
        const index=voice.index++,t=voice.next;
        voice.next+=step;
        if(!voice.to&&(!voice.from||t>voice.fadeAt+1.5))continue;
        const bar=Math.floor(index/8)%score.form.length,beat=index%8;
        const chord=score.chords[score.form[bar]],out=voice.gain;
        const village=zone==='bastion',boss=zone==='lord';
        const phrase=score.motifs[Math.floor(bar/2)%score.motifs.length];
        const melody=leadSteps.indexOf(beat);
        const note=(m,life,wave,volume,attack)=>this.tone(out,t,hz(m),hz(m),life,wave,volume,attack);
        if(melody>=0){
          const pitch=phrase[melody+4*(bar%2)];
          note(pitch,step*(beat===3?2.8:1.65),score.wave,.115,village?.07:.025);
          if(village)note(pitch+12,step*.87,'sine',.030,.009);
          else note(pitch-12,step*1.4,'sine',.045,.025);
        }
        note(chord[[0,1,2,1,0,2,1,2][beat]]+12,step*1.55,village?'triangle':'sine',beat%2?.035:.056,.009);
        if(beat===0)for(const pitch of chord)note(pitch,step*7.5,'triangle',.038,.42);
        if(beat===0||beat===4||(!village&&beat===7))note(chord[0]-(beat===4?5:12),step*(village?3.8:2.2),'sine',village?.13:.17);
        if(!village&&(beat===0||beat===4||(boss&&beat===6)))this.tone(out,t,110,37,.24,'sine',.23,.012);
        if(!village&&(beat===2||beat===6))this.noise(out,t,.18,1480,.20);
        if(beat%2||!village)this.noise(out,t,.055,village?4800:6500,village?.038:.080);
      }
    }
  }

  play(name,texture){
    if(this.context?.state!=='running'||this.settings.sfxMuted)return;
    const t=this.context.currentTime+.006;
    if(name==='impact'||name==='critical'){
      const critical=name==='critical';
      // Stagger the crack, body resonance and breath so hits stay distinct on phone speakers.
      const pitch = .88 + Math.random() * .24;
      const weight = critical ? 1.22 : 1;
      const out = this.sfx;
      this.noise(out, t, .064, (texture === 'arrow' ? 3400 : 2100) * pitch, .31 * weight);
      this.tone(out, t, 245 * pitch, 67, .22, 'sine', .32 * weight, .003);
      this.noise(out, t + .009, .19, 590 * pitch, .36 * weight);
      this.tone(out, t + .013, 370 * pitch, 114, .12, 'triangle', .14, .004);
      if (critical || Math.random() < .35) {
        const breath = t + .042;
        this.noise(out, breath, .31, 890 * pitch, .15);
        for (const harmonic of [1, 2, 3]) {
          this.tone(out, breath, 184 * pitch * harmonic, 78 * pitch * harmonic,
            .32, 'triangle', .095 / harmonic, .024);
        }
      }
      if (critical) {
        this.tone(out, t + .04, 140, 42, .34, 'sine', .29, .006);
        this.noise(out, t + .048, .16, 1450 * pitch, .25);
      }
      return;
    }
    for(const [a,b,life,wave,volume,delay=0] of effects[name]??[]){
      this.tone(this.sfx,t+delay,a,b,life,wave,volume,.013);
    }
    if(name==='blade'||name==='arrow')this.noise(this.sfx,t,.14,name==='arrow'?4100:1600,.16);
    if(name==='area'||name==='ultimate')this.noise(this.sfx,t,.32,420,.27);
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
