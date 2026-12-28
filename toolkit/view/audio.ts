import {airLevel,eventLevel,busLevel,atmosphere,distanceMix,events,interval,rate,waveform} from './foley.mjs'
export class Foley{
 c?:AudioContext;out?:GainNode;bed?:GainNode;src?:AudioBufferSourceNode
 last=-.001;muted=true;paused=false;heard=0;list;pending=new Set<AudioBufferSourceNode>()
 config:any;air?:AudioBuffer;airOrigin=0
 constructor(private infoSource:any){
  this.config={...infoSource.config}
  this.list=events(this.config,infoSource.motion,infoSource.story)
 }
 reseed(n:number,t:number){
   this.config.seed=n;this.list=events(this.config,this.infoSource.motion,this.infoSource.story)
   this.air=undefined;this.seek(t)
 }
 ambience(t:number){
    const c=this.c!
    if(!this.air){
       const mono=atmosphere(this.config.seed,this.config.sounds?.bed)
       const buffer=this.air=c.createBuffer(2,mono.length,rate)
       buffer.copyToChannel(mono,0)
       const right=buffer.getChannelData(1)
       right.set(mono.subarray(3005));right.set(mono.subarray(0,3005),mono.length-3005)
    }
    if(this.src){this.src.stop();this.src.disconnect()}
    const actor=this.src=c.createBufferSource()
    actor.buffer=this.air;actor.loop=true;actor.connect(this.bed!)
    this.airOrigin=c.currentTime-t
    actor.start(0,t%this.air.duration)
 }
 sample(pcm:Float32Array){
  const b=this.c!.createBuffer(1,pcm.length,rate);b.getChannelData(0).set(pcm)
  const s=this.c!.createBufferSource();s.buffer=b;return s
 }
 async unlock(){
  if(!this.c){
    const c=this.c=new AudioContext({sampleRate:rate,latencyHint:'interactive'})
    this.out=c.createGain();this.out.gain.value=0
    const limit=c.createWaveShaper()
    const profile=new Float32Array(4097)
    for(let i=0;i<profile.length;i++)profile[i]=.917*Math.tanh((i/2048-1)*3/.917)
    limit.curve=profile
    const headroom=c.createGain();headroom.gain.value=1/3
    this.out.connect(headroom).connect(limit).connect(c.destination)
    this.bed=c.createGain();this.bed.connect(this.out)
    this.ambience(Math.max(0,this.last))
  }
  this.muted=!this.muted
  if(!this.muted&&!this.paused){
    if(Math.abs(this.c.currentTime-this.airOrigin-this.last)>.125)this.ambience(Math.max(0,this.last))
    await this.c.resume()
  }
  this.gain()
 }
 gain(){if(this.c)this.out!.gain.setTargetAtTime(this.muted||this.paused?0:busLevel(this.config),this.c.currentTime,.012)}
 halt(flag:boolean){
   this.paused=flag;this.gain()
   if(!this.c)return
   if(flag)this.c.suspend()
   else if(!this.muted)this.c.resume()
 }
 seek(t:number){
   if(this.c&&(!this.air||Math.abs(this.last-t)>.025))this.ambience(Math.max(0,t))
   this.last=t-.00001;for(const s of this.pending){try{s.stop()}catch{}}this.pending.clear()}
 update(t:number,h:number,weather:any,cam:[number[],number[],number]){
   const c=this.c
   if(this.last>t||t-this.last>.24)this.seek(t)
   if(c&&!this.muted&&!this.paused){
    this.bed!.gain.setTargetAtTime(airLevel(h,weather,cam[0],this.config),c.currentTime,.13)
    for(const e of interval(this.list,this.last,t)){
      const {volume,pan,occlusion}=distanceMix(cam[0],cam[1],e.point,this.config.sounds?.walls)
      const s=this.sample(waveform(e.what,e.variation))
      const g=c.createGain(),p=c.createStereoPanner(),f=c.createBiquadFilter()
      p.pan.value=pan;g.gain.value=volume*eventLevel(e,weather);f.type='lowpass';f.frequency.value=occlusion<.9?1950:18500
      s.connect(f).connect(g).connect(p).connect(this.out!)
      s.start(0,Math.min(.22,Math.max(0,t-e.stamp)));this.pending.add(s);s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();p.disconnect();this.pending.delete(s)}
      this.heard++
    }
   }
   this.last=t
 }
 info(){return {state:this.c?.state||'locked',muted:this.muted,bedSeconds:this.air?.duration??0,pending:this.pending.size,heard:this.heard}}
 dispose(){this.src?.stop();this.c?.close()}
}
