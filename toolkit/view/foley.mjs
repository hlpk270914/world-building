// Original Foley. Each transient is deterministic from its event ID. No samples or score.
import {impacts} from './stroke.mjs'
export const rate=48000
function noise(seed){let n=(seed|0)||113;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/2147483648-1}}
const cache=new Map()
// Local Foley. Air bubbles, the turbulent tail and the first impact
// are excited separately. Keep the contact timing stable across renders.
function scatter(out,what,variant){
 const rnd=noise((what==='lift'?22822:what==='foot'?87313:what==='drip'?46778:69872)+variant*289321),u=()=>.5+.5*rnd()
 const drip=what==='drip',lift=what==='lift',bowl=what==='bowl'
 function ring(at,freq,decay,gain,glide=0,attack=.00052){
    const first=Math.floor(at*rate),last=Math.min(out.length,first+Math.floor(rate*decay*7.1))
    for(let i=first;i<last;i++){
       const t=(i-first)/rate
       out[i]+=gain*Math.min(1,t/attack)*Math.sin(2*Math.PI*t*(freq+glide*t))*Math.exp(-t/decay)
    }
 }
 if(drip||lift||what==='oar'){
    const n=drip?2:lift?19:33
    for(let k=0;k<n;k++){
       const at=k===0?.001:(drip?.04:lift?.49:.38)*Math.pow(u(),1.71)+.004
       const f=k===0?(drip?1130+1100*u():255+136*u()):(drip?1880:540)+(drip?1400:2840)*u()**2
       const time=.003+13.3/f*(.57+.45*u())
       const weight=(k===0?.9:1)*(.56+.44*u())*(drip?.028:lift?.044:.052)
       ring(at,f,time,weight*(1-.81*at/.53),f*(.64+1.39*u()))
       ring(at+.00127,f*1.674,time*.64,weight*.221,f*2.)
    }
    if(!drip){
       ring(.038,114+30*u(),.051,lift?.022:.039,-42,.016)
       // Several independent grains spread the splash across the stroke.
       const count=lift?11:17
       for(let k=0;k<count;k++){
         const a=.004+.34*u()**1.48
         const len=.028+.136*u(),band=.053+.374*u(),level=(lift?.028:.044)*(.26+.8*u())
         let l=0,h=0
         const start=Math.round(a*rate)
         for(let j=0;j<len*rate&&start+j<out.length;j++){
           let r=rnd()
           h+=band*(r-h);l+=.024*(h-l)
           const p=j/(len*rate)
           out[start+j]+=level*(h-l)*p*(1-p)**2*6.75
         }
       }
    }
 }else if(what==='foot'){
    const delay=.055+.028*u()
    for(let k=0;k<14;k++){
       const f=90*(1+u()*.29)*1.228**k
       const decay=.027/(1+.08*k)+.009*u(),level=(.053+.033*u())/(1+.54*k)
       ring(.001+u()*.009,f,decay,level,-f*.841,.0027)
       ring(delay+u()*.009,f,decay*.93,.72*level,-f*.992,.003)
    }
    // Brief grit and cloth, scattered over heel and ball contacts.
    for(let k=0;k<24;k++)ring(.012+u()*.107,620+u()*2790,.0014+u()*.0023,.004+u()*.012)
 }else if(bowl||what==='wood'){
    const contact=bowl?.059:.143,drift=.94+.097*u()
    const modes=bowl?[[739,.028],[1824,.083],[3181,.053],[3953,.022],[5097,.034]]:
        [[128,.042],[207,.031],[409,.018],[614,.026],[978,.015],[2011,.008]]
    for(const [j,[f,decay]]of modes.entries()){
       const vol=contact/(1+.49*j)
       ring(u()*.0015,f*drift,decay,vol)
       ring(bowl?.015:.023,f*drift*1.011,decay*.8,vol*.37)
    }
    if(bowl)ring(.004,235,.028,.042)
    else ring(.066,542,.012,.016)
 }
}
export function waveform(type,variant=0){
 const key=type+'/'+variant
 if(cache.has(key))return cache.get(key)
 const kind=type==='oar'||type==='drip'||type==='lift',hard=type==='bowl'||type==='wood'
 const n=Math.floor(rate*(type==='clink'?1.23:kind?.81:hard?.46:.32)),buf=new Float32Array(n)
 const rnd=noise(138311+variant*492103)
 let slow=0,medium=0,smooth=0
 for(let i=0;i<n;i++){
  const t=i/rate,v=rnd(),tail=Math.max(0,1-i/n)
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
    const drip=type==='drip',lift=type==='lift'
    const roll=(1-Math.exp(-t*49))*Math.exp(-t*(lift?5.2:6.81))
    const split=1+.27*Math.sin(47*t+variant*.715)+.25*Math.cos(77*t+Math.sin(t*27))
    x=drip?(medium-slow)*.039*Math.exp(-t*165)+slow*.096*Math.exp(-t*73):
      (lift?.63:.93)*split*roll*(smooth*.793+slow*.44+(medium-slow)*.086)
  }else if(hard){
    const lag=Math.max(0,t-(type==='wood'?.026:.017))
    x=(.143*medium+.229*slow)*Math.exp(-t*245)+.061*medium*Math.exp(-lag*271)*Math.min(1,lag*1200)
  }else{
    const roll=.055+.021*(.5+.5*Math.sin(variant*2.28)),later=Math.max(0,t-roll)
    const heel=Math.exp(-t*(54+12*Math.cos(variant*2.76))),step=Math.exp(-later*27)*Math.min(1,later*114)
    const brush=(medium-slow)*.062+slow*.117+smooth*.222
    x=(.075*medium+.31*slow+.591*smooth)*heel+brush*step*(.84+.24*Math.cos(2.82*variant))
    x+=(medium-slow)*.018*Math.exp(-t*19)*(1-Math.exp(-t*62))
  }
  buf[i]=x*tail*Math.min(1,i/70)
 }
 if(type!=='clink')scatter(buf,type,variant)
 if(type==='foot'||type==='wood'||type==='bowl'){
   // A short, diffuse cluster from the stone and overhanging timber.
   // The secondary arrivals are weaker and duller than the direct hit.
   const direct=buf.slice()
   for(const [i,lag]of [.0093,.0146,.0228,.0316,.0396,.0526,.0683,.0836,.1442].entries()){
     let carry=0
     const level=.106*(i%3===2?-1:1)/(1+.29*i)
     for(let j=0,delay=Math.round(lag*rate);j+delay<buf.length;j++){
       carry+=.165*(direct[j]-carry)
       buf[j+delay]+=level*carry
     }
   }
   if(type==='foot'){
     const body=.83+.128*Math.sin(variant*3.761)
     for(let j=0;j<buf.length;j++)buf[j]*=body
   }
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
 const high=profile==='alpine',lake=profile==='shore',canal=profile==='canal'
 let a=0,b=0,c=0,d=0,s=0
 for(let i=0;i<bed.length;i++){
   const t=i/rate,r=rnd()
   a+=.01*(r-a);b+=.14*(r-b);c+=.0012*(r-c)
   d+=.00338*(r-d);s+=.036*(r-s)
   const air=.667+.131*Math.sin(1.974*t)+.138*Math.cos(3.12*t+Math.sin(1.687*t))+.163*Math.sin(.863*t+.421)
   const breeze=high?.215*d+.013*(s-b)+.133*c:.137*a+.015*(b-a)+.177*c
   const wash=lake?.113*d*(.568+.421*Math.cos(2.377*t))+.016*(b-c):0
   const far=canal?(.095*s+.133*d-.084*c)*(.771+.158*Math.sin(.81*t)+.113*Math.cos(4.77*t))+.012*(b-s):0
   bed[i]=canal?(air*breeze*.65+far*(.47+.16*Math.cos(t*2.83))+.022*c):air*breeze+wash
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
