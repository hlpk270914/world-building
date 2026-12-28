// Shared production and runtime contract. Hours wrap at midnight. Seconds in
// a shot and seconds since simulation start do not advance the sky by themselves.
export function during(h,range){
 const [a,b]=range
 return a<=b?h>=a&&h<b:h>=a||h<b
}
export function schedule(c,story,h){
 const active=(story?.events||[]).filter(e=>during(h,e.hours))
 const hours=story?.openHours?.length?story.openHours:c.business?[c.business.hours]:[[0,24]]
 const open=hours.some(r=>during(h,r))
 const state={open,guests:open?(c.business?.peak&&during(h,c.business.peak)?2:1):0,light:1,wet:1,events:active.map(e=>e.id)}
 for(const e of active){
   for(const k of ['light','wet','guests','open'])if(e[k]!=null)state[k]=e[k]
 }
 if(!state.open)state.guests=0
 return state
}
// Integrate the light state between clock boundaries. A centred cubic ramp
// is deterministic on seeks, including short events overlapping midnight.
// Occupancy and door schedules still follow precise half-open intervals.
export function atmosphere(c,story,h){
 const radius=c.business?.fadeHours??.1
 const live=schedule(c,story,h)
 const edges=[-radius,radius]
 const ranges=story?.openHours?.length?story.openHours:c.business?[c.business.hours]:[]
 for(const range of [...ranges,...(story?.events||[]).map(e=>e.hours)]){
    for(const hour of range){
       const d=((hour-h+36)%24)-12
       if(Math.abs(d)<radius)edges.push(d)
    }
 }
 if(edges.length===2||!radius)return {...live,warm:Number(live.open)}
 edges.sort((a,b)=>a-b)
 const smooth=d=>{const t=.5+.5*d/radius;return t*t*(3-2*t)}
 let warm=0,light=0,wet=0
 for(let i=1;i<edges.length;i++){
    const a=edges[i-1],b=edges[i]
    if(a===b)continue
    const s=schedule(c,story,(h+.5*(a+b)+24)%24),w=smooth(b)-smooth(a)
    warm+=(s.open?w:0);light+=s.light*w;wet+=s.wet*w
 }
 return {...live,warm,light,wet}
}
export function examine(c,story){
 const fade=c.business?.fadeHours
 if(fade!=null&&(!Number.isFinite(fade)||fade<0||fade>2))throw Error('invalid business fade')
 if(!story||story.schema!==1||!Array.isArray(story.shots))throw Error('story schema')
 const positive=(n,field)=>{if(!Number.isFinite(n)||n<=0)throw Error('positive '+field)}
 function range(x){
  if(!Array.isArray(x)||x.length!==2||x[0]===x[1]||x.some(n=>!Number.isFinite(n)||n<0||n>24))throw Error('invalid hours')
 }
 for(const a of story.openHours||[])range(a)
 const ids=new Set()
 function id(x){
   if(!x||typeof x!=='string'||ids.has(x))throw Error('missing or duplicate story id')
   ids.add(x)
 }
 for(const e of story.events||[]){
   id(e.id);range(e.hours)
   for(const k of ['light','wet','guests'])if(e[k]!=null&&(!Number.isFinite(e[k])||e[k]<0||e[k]>100))throw Error('invalid '+k)
   if(e.guests!=null&&!Number.isInteger(e.guests))throw Error('integer headcount')
   if(e.open!=null&&typeof e.open!=='boolean')throw Error('open flag')
 }
 for(const e of [...(story.soundSources||[]),...(story.waveSources||[])]){
   if(!e.point||e.point.length!==3||!e.point.every(Number.isFinite))throw Error('source position')
   positive(e.cycle,'cycle')
   if(!Number.isFinite(e.at)||e.at<0||e.at>=e.cycle)throw Error('event outside cycle')
 }
 for(const e of story.waveSources||[])positive(e.strength,'wave strength')
 for(const e of story.soundSources||[])if(!['wood','oar','lift','bowl','step','drip'].includes(e.what))throw Error('undefined sound')
 let total=0
 if(story.shots.length)positive(story.photographySeconds,'photographySeconds')
 const shots=story.shots.length?story.shots:[{id:'tour',path:c.tour,seconds:c.output.seconds}]
 const timeline=shots.map(s=>{
   id(s.id);positive(s.seconds,'shot seconds')
   if(s.active!=null&&typeof s.active!=='boolean')throw Error('shot interaction flag')
   if(s.continuous!=null&&typeof s.continuous!=='boolean')throw Error('continuous flag')
   if(Math.abs(s.seconds*c.output.fps-Math.round(s.seconds*c.output.fps))>1e-7)throw Error('Align the shot cut to a frame')
   const path=s.path
   if(!Array.isArray(path)||path.length<2||path[0][1]!==0||path.at(-1)[1]!==1)throw Error('camera endpoints')
   const views=path.map(([n,t],i)=>{
     if(!Number.isFinite(t)||i>0&&t<=path[i-1][1])throw Error('non-monotonic camera time')
     const v=typeof n==='string'?c.cameras[n]:n
     if(v?.length!==3||v[0]?.length!==3||v[1]?.length!==3||!v.flat().every(Number.isFinite)||v[2]<5||v[2]>=125||v[0].every((x,k)=>x===v[1][k]))throw Error('camera '+s.id)
     return v
   })
   const from=total
   total+=s.seconds
   return {id:s.id,from,to:total,active:s.active,views,knots:path.map(p=>p[1]),continuous:s.continuous!==false}
 })
 if(Math.abs(total-c.output.seconds)>1e-6||story.shots.length&&Math.abs(total-story.photographySeconds)>1e-6)throw Error('timeline and delivery lengths differ')
 return timeline
}
export function selectShot(timeline,t){
 const item=timeline.find(s=>s.to>t)||timeline.at(-1)
 const u=Math.min(1,Math.max(0,(t-item.from)/(item.to-item.from)))
 let i=0
 while(i+2<item.knots.length&&u>item.knots[i+1])i++
 const k=Math.min(1,Math.max(0,(u-item.knots[i])/(item.knots[i+1]-item.knots[i])))
 return {item,i,k,progress:(i+k)/(item.knots.length-1)}
}
