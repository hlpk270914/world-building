// Original Foley. Each transient is deterministic from its event ID. No samples or score.
import {impacts} from './stroke.mjs'
export const rate=48000
function noise(seed){let n=(seed|0)||113;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/2147483648-1}}
const cache=new Map()
export function waveform(type,variant=0){
 const key=type+'/'+variant
 if(cache.has(key))return cache.get(key)
 const kind=type==='oar'||type==='drip'||type==='lift',hard=type==='bowl'||type==='wood'
 const n=Math.floor(rate*(type==='clink'?1.23:kind?.81:hard?.46:.32)),buf=new Float32Array(n)
 const rnd=noise(138311+variant*492103)
 let slow=0,medium=0,smooth=0
 for(let i=0;i<n;i++){
  const t=i/rate,v=rnd(),tail=Math.max(0,1-i/n),u=Math.max(0,t-.073)
  slow+=.057*(v-slow);medium+=.35*(v-medium);smooth+=.016*(v-smooth)
  let x=0
  if(type==='clink'){
    // An unpitched brass shell and striking wire. Damped, non-harmonic
    // partials respond to one contact. There is no score or sample file.
    const contact=.937+.124*Math.cos(variant*2.6322)
    const p=t*(.997+.00776*(variant-3))
    const body=Math.sin(6841*p)*Math.exp(-p*4.8)+.731*Math.sin(10953*p)*Math.exp(-p*6.44)
    const edge=Math.sin(16451*p+.292)*Math.exp(-p*9.3)+.56*Math.sin(25187*p)*Math.exp(-p*13.51)
    const tap=(medium-slow)*Math.exp(-t*148)*.193+Math.sin(2347*p)*Math.exp(-p*81)*.064
    x=tap+contact*(.0298*body+.0187*edge)+.0044*Math.sin(6949*p)*Math.exp(-p*2.31)
  }else if(kind){
    const drops=.16*Math.sin(6.283*t*(371-126*t+21*variant))*Math.exp(-t*34)+.057*Math.sin(6.283*u*(973-524*u))*Math.exp(-u*46)
    x=(type==='drip'?.11:type==='lift'?.22:.56)*((medium-slow)*(.51+.26*Math.sin(63*t))*Math.exp(-4*t)+slow*1.86*Math.exp(-3*t)+drops)
  }else if(hard){
    const edge=type==='bowl'
    x=.32*medium*Math.exp(-t*175)+.27*Math.sin(6.283*t*(edge?604:175))*Math.exp(-t*36)
    x+=edge?.11*(Math.sin(14698*t)+.24*Math.sin(20231*t))*Math.exp(-t*13):.06*Math.sin(2394*t)*Math.exp(-t*57)
  }else{
    x=(slow*.35+.24*Math.sin(6.283*t*(91-103*t)))*Math.exp(-t*28)+(medium-slow)*.16*(Math.exp(-t*43)+Math.exp(-u*38)*Math.min(1,u*120))
  }
  buf[i]=x*tail*Math.min(1,i/70)
 }
 cache.set(key,buf);return buf
}
export function distanceMix(camera,target,point,doorways=[]){
 const dx=point[0]-camera[0],dy=point[1]-camera[1],dz=point[2]-camera[2]
 const x=target[0]-camera[0],z=target[2]-camera[2]
 const d=Math.hypot(dx,dy,dz)
 const pan=Math.max(-.94,Math.min(.94,(x*dz-z*dx)/Math.max(.01,Math.hypot(x,z)*d)))
 let occlusion=1
 for(const [wall,holes] of doorways){
   if((point[2]-wall)*(camera[2]-wall)>=0)continue
   const u=(wall-camera[2])/dz,ix=camera[0]+u*dx,iy=camera[1]+u*dy
   if(!holes.some(([a,b,h0,h1])=>ix>a&&ix<b&&iy>h0&&iy<h1))occlusion*=.26
 }
 return {volume:occlusion/(.91+.44*d+.019*d*d),pan,occlusion}
}
export function events(c,motion,story){
 const stage=c.geometry.floor||0
 return [...(motion?.events||[]).map(e=>({...e,cycle:motion.seconds,point:[e.point[0],e.point[1]+stage,e.point[2]]})),...impacts(c.geometry.boat),...(c.sounds?.points||[]),...(story?.soundSources||[])]
 .map((e,i)=>({...e,variation:(i+c.seed)%7,cycle:e.cycle||c.output.seconds}))
}
export function interval(list,from,to){
 const out=[]
 for(const e of list){
   for(let k=Math.max(0,Math.ceil((from-e.at)/e.cycle));k*e.cycle+e.at<to;k++){
     const stamp=k*e.cycle+e.at
     if(stamp>=from)out.push({...e,stamp})
   }
 }
 return out.sort((a,b)=>a.stamp-b.stamp)
}
export function atmosphere(seed,profile=''){
 // Equal-power overlap keeps the loop boundary at normal background level.
 const count=13*rate,pad=rate*.65,bed=new Float32Array(count+pad),rnd=noise(seed+98437)
 const high=profile==='alpine',lake=profile==='shore'
 let a=0,b=0,c=0,d=0,s=0
 for(let i=0;i<bed.length;i++){
   const t=i/rate,r=rnd()
   a+=.01*(r-a);b+=.14*(r-b);c+=.0012*(r-c)
   d+=.00338*(r-d);s+=.036*(r-s)
   const air=.667+.131*Math.sin(1.974*t)+.138*Math.cos(3.12*t+Math.sin(1.687*t))+.163*Math.sin(.863*t+.421)
   const breeze=high?.215*d+.013*(s-b)+.133*c:.137*a+.015*(b-a)+.177*c
   const wash=lake?.113*d*(.568+.421*Math.cos(2.377*t))+.016*(b-c):0
   bed[i]=(air*breeze+wash)
 }
 for(let i=0;i<pad;i++){
   const u=i/pad*Math.PI*.5
   bed[i]=Math.sin(u)*bed[i]+Math.cos(u)*bed[i+count]
 }
 return bed.subarray(0,count)
}
export function eventLevel(event,weather){
 if(event.residual)return Math.min(1,Math.max(0,weather.wet)*1.55)
 if(event.what==='clink')return Math.min(1,Math.max(0,weather.wind)*1.93)
 return 1
}
export function airLevel(hour,weather,cam,c){
 const edge=Math.min(1,Math.max(0,Math.min((hour-4.5)/.77,(21.44-hour)/.77)))
 const day=edge*edge*(3-2*edge)
 const outside=!c.sounds?.threshold||cam[2]>=c.sounds.threshold
 return (outside?1:.35)*(.54+.27*day)*(.59+.38*weather.wind+.4*weather.drizzle)
}
export function busLevel(c){
 const gain=Number(c.sounds?.gain??1)
 if(!(gain>0&&gain<=8))throw Error('Invalid effects bus trim')
 return 1.64*gain
}
export function soundtrack(c,motion,story,poses,seconds){
 const samples=Math.round(seconds*rate),wave=new Float32Array(samples*2),bed=atmosphere(c.seed,c.sounds?.bed)
 const location=t=>poses[Math.min(poses.length-1,Math.max(0,Math.floor(t*c.output.fps)))]
 for(let i=0;i<samples;i++){
   const p=location(i/rate)
   const gain=airLevel(p.hour,c.weather,p.cam[0],c)
   wave[i*2]=gain*bed[i%bed.length];wave[i*2+1]=gain*bed[(i+3005)%bed.length]
 }
 const hit=interval(events(c,motion,story),0,seconds)
 for(const e of hit){
   const start=Math.round(e.stamp*rate),buf=waveform(e.what,e.variation)
   const {cam}=location(e.stamp),{volume,pan,occlusion}=distanceMix(cam[0],cam[1],e.point,c.sounds?.walls)
   const gain=volume*eventLevel(e,c.weather)
   const left=gain*Math.sqrt((1-pan)*.5),right=gain*Math.sqrt((1+pan)*.5)
   let filtered=0
   for(let i=0;i<buf.length&&start+i<samples;i++){
     filtered+=occlusion*(buf[i]-filtered)
     wave[(start+i)*2]+=filtered*left;wave[(start+i)*2+1]+=filtered*right
   }
 }
 const pcm=new Int16Array(wave.length),trim=busLevel(c);let peak=0,rms=0
 for(let i=0;i<wave.length;i++){
   const y=.917*Math.tanh(wave[i]*trim/.917)
   peak=Math.max(peak,Math.abs(y));rms+=y*y;pcm[i]=Math.round(32765*y)
 }
 return {pcm,peak,rms:Math.sqrt(rms/wave.length),events:hit.map(e=>({second:e.stamp,sample:Math.round(e.stamp*rate),type:e.what}))}
}
