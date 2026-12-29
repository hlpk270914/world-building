import {needed} from './audit.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import sharp from 'sharp'
import {join,kit,obj,read,sha,hash,sig,rel,safe,safeName,version,claim,workspace,exists,stage,stepDir,write,json,copy,finished,mkdir,entries,walk,now,logged,command,executable,toolEnvironment} from './job.mjs'
import {getProject} from './project.mjs'
import {build,blender,webBundle} from './build.mjs'
import {launch,driver,snap,interactive,pixels,serve} from './browser.mjs'
import {movie,projectPose,probe,playThrough,extract} from './movie.mjs'
export const hours=[6.5,12,16.75,18.5,20.5,23.5,2]
const label=h=>[Math.floor(h),Math.round(h*60)%60].map(i=>String(i).padStart(2,'0')).join('')
const display=o=>Object.entries(o).map(([k,v])=>k+'='+v).join(' ')
const proof=p=>p.outputs.map(x=>x.path)
const adapter=()=>sha(join(kit,'lib/review.mjs'))
export async function cut(p,dst,rect){
 const [left,top,width,height]=rect
 await sharp(p).extract({left,top,width,height}).png().toFile(dst)
 return dst
}
export function noteShots(c){
 const {phases={},time=13}=c.reviewDefaults??{}
 return Object.fromEntries(Object.keys(c.cameras).map(k=>[k,phases[k]??(k==='motion'?Math.min(3.52,c.output.seconds*.88):time)]))
}
export function fixed(c,id,opts={}){
 if(id==='tour')return projectPose(c,Number(opts.time??c.output.seconds*.45))
 assert(Object.hasOwn(c.cameras,id),'unknown shot '+id)
 return {width:c.output.width,height:c.output.height,quality:'high',locked:true,shot:id,time:Number(opts.time??noteShots(c)[id]),hour:Number(opts.hour??(c.diurnal?16.75:c.clock.startHour)),active:!(c.reviewDefaults?.closed??[]).includes(id)}
}
// A separate geometry pass gives the nearest *visible* point in metres
// and the covered fraction of the full canvas. The bounding rectangle is
// useful for locating the subject, not a substitute for silhouette area.
export async function measure(p,c,capture){
 const samples=[],trips=[]
 async function sample(id,target,photographic=false){
   const v=await p.evaluate(target=>window.__world.sight([target]),target)
   const key=v.objects[0]
   samples.push({id,photographic,...v})
   assert.deepEqual(v.canvas,[c.output.width,c.output.height])
   assert(key.nearestM&&key.pixels&&key.fraction<=1&&key.box&&key.meshes,'invisible target '+id)
   assert(key.probe?.errorMM!=null&&key.probe.errorMM<=2,'independent depth cross-check '+id+' '+JSON.stringify(key.probe))
   assert(photographic||v.inBounds&&v.clear!==false,'obstructed camera '+id)
   return key
 }
 await p.evaluate(()=>window.__world.reset())
 for(const {shot,target,lo,hi,photographic} of c.coverage||[]){
   const pose={...fixed(c,shot),weather:{...c.weather}}
   await p.evaluate(o=>window.__world.set(o),pose)
   const r=await sample(shot,target,photographic)
   assert(r.nearestM>=lo&&r.nearestM<=hi,'unexpected distance '+shot+' '+r.nearestM+'m')
 }
 for(const q of c.positionChecks||[]){
    const path=await p.evaluate(q=>{
       const a=window.__world
       a.set({camera:q.camera,time:q.time,hour:16.75,manual:true,locked:true,pause:false,active:q.active})
       const trace=[]
       let s=a.controls([],0),gap=0
       function add(){
         const last=trace.at(-1)
         if(last)gap=Math.max(gap,Math.hypot(...s.cam[0].map((v,i)=>v-last.eye[i])))
         trace.push({tick:s.ticks,eye:s.cam[0],slides:s.style.guard.slides})
       }
       add()
       sweep:for(const count of q.steps)for(let k=0;k<count;k++){
          s=q.stationary?a.step(1):a.controls(['KeyW'],1/60)
          add()
          if(q.stationary&&s.style.guard.slides>trace[0].slides)break sweep
       }
       const lens=s.style.guard
       return {trace,gap,slides:lens.slides-trace[0].slides,radius:lens.radius}
    },q)
    const name='near-'+safeName(q.id)
    await capture(name,{})
    const measured=await sample(name,q.target)
    trips.push({name,...path})
    assert(path.gap<=.07,'abrupt movement '+name+' '+path.gap)
    assert(path.trace.at(-1).tick-path.trace[0].tick===path.trace.length-1,'tick discontinuity '+name)
    assert(measured.nearestM>=path.radius-.002,'lens contact '+name)
    if(q.stationary||q.id==='shutter')assert(path.slides>0,'missed moving obstacle '+name)
 }
 await p.evaluate(()=>window.__world.reset())
 return {samples,trips}
}
// Changing the CPU event log alone does not prove that the GPU received
// any of the disturbances. Isolate one family of live shader inputs at
// a time. Replay the untouched frame immediately after each exposure.
async function checkWaves(p,c,dir){
 const boat=c.geometry.boat
 const {impacts}=await import('../view/stroke.mjs')
 const entry=impacts(boat).filter(e=>e.what==='oar').sort((a,b)=>Math.abs(a.point[0])-Math.abs(b.point[0]))[0]
 const drip=c.sounds.points.find(x=>x.what==='drip'&&x.outlet)
 assert(entry&&drip,'missing water contact cues')
 const [x,,z]=entry.point,[gx,gy,gz]=drip.outlet
 // Compare the same water patch with only the waves created by hull
 // motion suppressed. Keep geometry, oar, light, foam from the blade,
 // contact occlusion, wind and sky at the very same sampled time.
 const rate=(boat.from-boat.to)/boat.period,mid=boat.from/rate-(boat.offset||0)
 const patch=[[.538,1.853,boat.z-2.45],[0,.002,boat.z-.186],39]
 const settings=[
   ['oar',entry.at+.207,[[x-.984,.574,z-1.355],[x,.041,z],22]],
   ['cut',entry.at+.462,[[x-1.242,.913,z-1.63],[x-.751,.043,z+.216],31]],
   ['drip',drip.at+drip.lag+.181,[[gx+.632,.57,gz+1.47],[gx,.027,gz+.56*Math.sqrt(2*gy/9.81)],23]],
   ['rain',mid+7/rate,patch],
   ['wake',mid+4/rate,patch],
   ['wake-mid',mid+8/rate,patch],
   ['wake-late',mid+12/rate,patch],
   ['wake-far',mid+19/rate,patch],
   ['wake-before',mid-16/rate,patch]
 ]
 const result=[]
 for(const [kind,time,camera]of settings){
    const name=join(dir,'wave-'+kind),base=name+'-on.png',off=name+'-off.png',again=name+'-replay.png'
    const options={width:c.output.width,height:c.output.height,time,camera,weather:{...c.weather,wet:.86,...(kind==='rain'?{drizzle:.91}:{})},locked:true,manual:true,quality:'high',hour:12,active:true}
    const a=await snap(p,base,options)
    assert(a.style.water.sourceBinding,'detached wave uniforms')
    const frame=await p.evaluate(k=>window.__world.omitWave(k),kind.split('-')[0])
    write(off,Buffer.from(frame,'base64'))
    const b=await snap(p,again,options)
    assert.deepEqual(a.cam,b.cam);assert.equal(a.sim,b.sim)
    const diff=pixels(base,off),restore=pixels(base,again)
    const region=[Math.floor(.2*c.output.width),Math.floor(.2*c.output.height),Math.floor(.6*c.output.width),Math.floor(.6*c.output.height)]
    const local=pixels(base,off,region)
    if(!kind.includes('-'))assert(local.max>=8&&local.channelShareOver2>1e-5,'no visible water response for '+kind)
    assert(restore.max<=2&&restore.mae<.003,'wave control failed to restore')
    result.push({kind,sim:a.sim,options,diff,region,local,restore,source:sha(base),control:sha(off),replay:sha(again)})
 }
 const near=result.find(r=>r.kind==='wake'),far=result.find(r=>r.kind==='wake-far')
 assert.deepEqual(near.options.camera,far.options.camera)
 assert(far.local.mae<.25*near.local.mae,'stern wake persists after passage')
 assert(result.find(r=>r.kind==='wake-before').local.mae<.01,'hull disturbance ahead of bow')
 return result
}
async function checkInfusion(p,c,dir,tea,clip){
 // The pose, sloshing, lighting, camera and replay must agree on direct
 // seeks. Probe the moving surface itself, not only the rigid bowl.
 const frames=[]
 const probe=async(key,time,hour)=>{
    const u=Math.round(time*60)*clip.fps/60,j=Math.floor(u)
    const from=clip.bowl[j][0],to=clip.bowl[j+1][0]
    const point=from.map((x,k)=>x+(to[k]-x)*(u-j))
    point[1]+=c.geometry.floor
    const target=point.map((x,k)=>k===1?x+.036:x)
    const vector=hour===12?[.39,.746,.676]:[.138,.39,.862]
    const eye=target.map((x,k)=>x+1.56*vector[k]/Math.hypot(...vector))
    const path=join(dir,'bowl-'+key+'.png')
    const options={width:c.output.width,height:c.output.height,time,camera:[eye,target,hour===12?7.78:6.27],hour,locked:true,manual:true,active:true,quality:'high',weather:c.weather}
    const z=await snap(p,path,options),a=z.style.infusion
    assert(Math.hypot(...point.map((x,k)=>x-z.style.people.bowl[k]))<.00005,'served bowl did not follow motion')
    assert(a?.beads===3&&a.count>=500&&a.low>0&&a.high>a.low&&a.freeboard>.001,'check cup contents')
    const result={key,options,sim:z.sim,sha:sha(path),centre:point,liquid:a}
    frames.push(result)
    return result
 }
 const rest=await probe('rest',Math.max(0,tea.raise[0]-.21),12)
 const peak=rest.liquid.peakAt
 const moving=await probe('rise',peak,12)
 const lamp=await probe('lamp',peak,20.5)
 const settled=await probe('settled',Math.min(clip.seconds-.1,tea.land[1]+3.37),12)
 const again=await probe('return',peak,12)
 assert(rest.liquid.peak>.001&&Math.hypot(...moving.liquid.tilt)>.90*rest.liquid.peak,'tea did not follow hand acceleration')
 assert(Math.hypot(...rest.liquid.tilt)<.001&&Math.hypot(...settled.liquid.tilt)<.001,'liquid failed to settle')
 assert.deepEqual(moving.liquid,lamp.liquid,'clock altered liquid motion')
 assert.deepEqual(moving.liquid,again.liquid,'non-repeatable slosh')
 const replay=pixels(join(dir,'bowl-rise.png'),join(dir,'bowl-return.png'))
 assert(replay.mae<.003&&replay.max<=2,'cup frame did not replay')
 return {units:'metres, seconds, surface slopes along x and z',frames,replay}
}
// Translate parallel to a wall facing +Z. The selected plane moves by an
// integral number of source pixels. Read the compensating rectangle in GL.
// Occluders, view-dependent lobes and parallax are deliberately left intact.
export function wallSpec(arg){
 if(arg===undefined)return
 const parts=arg.split(',').map(s=>s.trim())
 assert(parts.length>=4&&parts.length<=6&&parts.every(v=>/^-?(?:\d+|\d*\.\d+)$/.test(v)&&Number.isFinite(+v)),'wall expects x,y,z,range[,range,range] in metres')
 const [x,y,z,...ranges]=parts.map(Number)
 assert(ranges.every(d=>d>=.47&&d<=35)&&new Set(ranges).size===ranges.length,'provide distinct distances from 0.47 to 35 metres')
 return {centre:[x,y,z],ranges}
}
export function wallDelta(a,b,peak){
 assert(a.length%4===0&&a.length>0,'expected RGBA data')
 assert.equal(a.length,b.length)
 assert.equal(peak.length*4,a.length*3)
 let sum=0,sq=0,max=0,ge2=0,gt5=0,gt15=0
 for(let i=0,j=0;i<a.length;i+=4,j+=3){
    let v=0
    for(let k=0;k<3;k++){
       const d=Math.abs(a[i+k]-b[i+k])
       sum+=d;sq+=d*d;v=Math.max(v,d)
       peak[j+k]=Math.max(peak[j+k],d)
    }
    if(v>=2)ge2++
    if(v>5)gt5++
    if(v>15)gt15++
    max=Math.max(max,v)
 }
 return {sum,sq,max,ge2,gt5,gt15}
}
async function wallRun(p,c,d,opts,spec){
 const [x,y,z]=spec.centre
 const count=26,width=320,height=764,metresPerPixel=.00108,shift=3
 const time=Number(opts.time??Math.min(13,c.output.seconds)),hour=Number(opts.hour??(c.diurnal?16.75:c.clock.startHour))
 const cases=[]
 // The high-quality noon control and both quality levels at the requested
 // hour stay separate. Never combine passes at different ranges.
 for(const [k,distance]of spec.ranges.entries()){
   const fov=2*Math.atan(540*metresPerPixel/distance)*180/Math.PI
   const settings=[['high',hour],['performance',hour]]
   if(k===0&&c.diurnal&&hour!==12)settings.unshift(['high',12])
   for(const [quality,localHour]of settings){
     const options={quality,hour:localHour,weather:c.weather,time,width:1920,height:1080,locked:true,active:true}
     const label='wall-'+String(cases.length)+'-'
     await p.evaluate(()=>window.__world.reset())
     const camera=[[x,y,z+distance],spec.centre,fov]
     const context=label+'context.png'
     const start=await snap(p,join(d,context),{...options,camera})
     assert.deepEqual(start.canvas,[1920,1080])
     let last
     const frames=[],peak=Buffer.alloc(width*height*3),images=[context]
     for(let i=0;i<count;i++){
       const offset=i*shift,at=x+offset*metresPerPixel
       const view={...options,camera:[[at,y,z+distance],[at,y,z],fov]}
       const encoded=await p.evaluate(({view,width,height,offset})=>{
          const gl=document.querySelector('canvas[aria-label]').getContext('webgl2')
          const s=window.__world.set(view)
          if(window.__failure||s.canvas[0]!==1920||s.canvas[1]!==1080||gl.getParameter(gl.FRAMEBUFFER_BINDING)!==null)throw Error('wrong target')
          const buf=new Uint8Array(width*height*4)
          gl.readPixels(960-width/2-offset,540-height/2,width,height,gl.RGBA,gl.UNSIGNED_BYTE,buf)
          if(gl.getError())throw Error('wall readback failed')
          const parts=[]
          for(let i=0;i<buf.length;i+=0x8000)parts.push(String.fromCharCode(...buf.subarray(i,i+0x8000)))
          return btoa(parts.join(''))
       },{view,width,height,offset})
       const a=Buffer.from(encoded,'base64')
       assert.equal(a.length,width*height*4)
       assert.equal(a[3],255,'opaque wall target required')
       if(i===0||i===count-1){
         const file=label+i+'.png'
         await sharp(a,{raw:{width,height,channels:4}}).flip().removeAlpha().png().toFile(join(d,file))
         images.push(file)
       }
       if(last)frames.push(wallDelta(last,a,peak))
       last=a
     }
     const suffix=label+'peak.png'
     await sharp(peak,{raw:{width,height,channels:3}}).flip().png().toFile(join(d,suffix))
     images.push(suffix)
     const total={sum:0,sq:0,max:0,ge2:0,gt5:0,gt15:0}
     for(const item of frames)for(const k in total)total[k]=k==='max'?Math.max(total[k],item[k]):total[k]+item[k]
     const N=frames.length*width*height
     cases.push({distance,camera,options,frames,total:{...total,N,mae:total.sum/(3*N),rms:Math.sqrt(total.sq/(3*N))},images:Object.fromEntries(images.map(name=>[name,sha(join(d,name))]))})
   }
 }
 await p.evaluate(()=>window.__world.reset())
 return {...spec,metresPerPixel,count,width,height,shift,method:'-Z view, +X travel. Adjacent-frame RGB absolute and squared sums, maxima, pixel counts by maximum channel. No gamma transform, blur or resampling. PNG peak stores unscaled per-channel maximum. Includes occlusion and specular motion. Inspect context before interpreting.',cases}
}
// A pair of fixed weather states can catch accidental shader motion on a
// solid part. Choose project ROIs for both motion and stationary controls.
async function windRun(p,c,d,settings){
 const tests=[]
 for(const {id,camera,time,hour,roi,min,max} of settings){
   const names=[],frames=[],proof=[]
   const [left,top,width,height]=roi
   for(const wind of [0,1]){
     await p.evaluate(()=>{window.__world.stop();window.__world.reset()})
     const weather={...c.weather,wind,drizzle:0}
     const label='wind-'+wind+'-'+id+'.png'
     const path=join(d,label)
     assert(!exists(path),'duplicate wind image')
     const s=await snap(p,path,{weather,width:1920,height:1080,quality:'high',camera,time,hour,locked:true,active:true})
     assert.deepEqual(s.canvas,[1920,1080])
     assert.equal(s.weather.wind,wind)
     const {wind:actual,...rest}=s.weather
     proof.push({camera:s.cam,time:s.sim,seed:s.seed,hour:s.hour,quality:s.quality,weather:rest})
     names.push([label,sha(path)])
     frames.push(await sharp(path).extract({left,top,width,height}).ensureAlpha().raw().toBuffer())
   }
   assert.deepEqual(proof[0],proof[1])
   const N=width*height
   assert(frames.every(b=>b.length===4*N))
   const total=wallDelta(frames[0],frames[1],Buffer.alloc(3*N))
   const ratio=total.gt5/N
   tests.push({id,roi,...proof[0],images:Object.fromEntries(names),N,total,ratio,min,max})
   assert(ratio>=min&&ratio<=max,'unexpected response to wind in '+id+' '+JSON.stringify({min,max,N,total}))
 }
 await p.evaluate(()=>window.__world.reset())
 return tests
}
export async function review(j,opts={}){
 const wall=wallSpec(opts.wall)
 const index=await build(j),c=getProject(j)
 const shots=opts.shot?[opts.shot]:Object.keys(c.cameras)
 const preset={wall,world:sha(index),code:adapter(),garment:sha(join(kit,'lib/garment.mjs')),library:sha(join(kit,'lib/connections.mjs')),browser:sha(join(kit,'lib/browser.mjs')),stills:!!opts.stills,gray:!!opts.gray,shots,hour:opts.hour,time:opts.time,full:!!opts.full,cycles:!!opts.cycles}
 const name=(opts.gray?'gray-':'')+'review'+(opts.shot?'-'+safeName(opts.shot).toLowerCase():'')
 const production=await stage(j,name,preset,async dir=>{
   const views={},summary={}
   await launch(dir,b=>driver(b,index,async (p,meta)=>{
     summary.driver=meta
     const capture=async(name,opts)=>{
       const file=join(dir,safeName(name)+'.png')
       const s=await snap(p,file,{weather:{...c.weather},...opts})
       assert.deepEqual(s.canvas,[c.output.width,c.output.height])
       views[name]={camera:s.cam,frame:s.sim,hash:sha(file),calls:s.calls,triangles:s.triangles,style:s.style}
     }
     for(const id of shots)await capture(id,fixed(c,id,opts))
     if(!opts.gray&&c.style==='quay'&&c.cast){
       const {makeIO}=await import('./gltf.mjs')
       const skin=await makeIO().read(join(stepDir(j,'skin'),'world.glb'))
       const cloth=skin.getRoot().listMaterials().find(m=>m.getName()==='Storm blue ramie')
       assert(cloth,'missing main costume')
       const source=cloth.getBaseColorFactor().slice(0,3)
       const displayed=views[shots[0]].style.people.coatLinear
       assert(displayed?.length&&displayed.every(rgb=>rgb.length===3&&rgb.every((v,k)=>Math.abs(v-source[k])<1e-6)),'viewer replaced authored costume colour')
       summary.costume={source,displayed}
     }
     if(opts.full){
       for(const h of (c.diurnal?hours:[12]))await capture('clock-'+label(h),fixed(c,'hero',{hour:h,time:13}))
       if(c.diurnal){
         for(const [name,h,wet] of [['noon',12,.16],['clearing',16.75,.94],['night',20.5,.75]])
           for(const id of ['eye','latch','bench','board','steps','hands','rear','inside','bow','wake','rower','palms','fronds'])if(c.cameras[id]){
             await capture(name+'-'+id,{...fixed(c,id,{hour:h}),weather:{...c.weather,wet}})
           }
       }
       if(c.style==='rain'&&!opts.gray){
          for(const id of ['hero','bicycle','bench','gutter','ridge','beads'])if(c.cameras[id])await capture('noon-'+id,fixed(c,id,{hour:12,time:3}))
          if(c.cameras.beads){
             for(const wet of [0,1])await capture('window-'+wet,{...fixed(c,'beads',{time:3,hour:12}),weather:{...c.weather,wet}})
             assert.deepEqual(views['window-0'].camera,views['window-1'].camera)
             const diff=pixels(join(dir,'window-0.png'),join(dir,'window-1.png'))
             assert(diff.mae>.01,'no response to wet glass')
             summary.glass=diff
          }
       }
       if(c.style==='lamp'&&!opts.gray){
          for(const active of [false,true])await capture(active?'raised':'lowered',{...fixed(c,'eye',{time:3,hour:20.5}),active})
          const pass=await p.evaluate(()=>{
            const a=window.__world
            a.reset();a.set({time:0,active:true,locked:true,hour:20.5,shot:'eye',manual:true})
            const samples=[],interval=90
            for(let i=0;i<4*interval;i++){
               if(i%interval===0)document.getElementById('action').click()
               const state=a.step(1,60),s=state.style
               samples.push([state.sim,state.active,s.level,s.coreHeight,s.clearance.plinthM,s.clearance.heartM,s.clearance.gimbalsM])
            }
            return samples
          })
          summary.gimbals={samples:pass.length,columns:['seconds','on','lift','heightM','plinthM','coreM','ringM'],minMetres:pass[0].slice(4).map((_,j)=>Math.min(...pass.map(r=>r[j+4])))}
          assert(pass.every((r,i)=>r[1]===(Math.floor(i/90)%2===1))&&pass[89][2]<.01&&pass.at(-1)[2]>.99,'lamp switch did not travel')
          assert(summary.gimbals.minMetres.every(v=>v>=.02),'insufficient clearance between moving assemblies')
          json(join(dir,'sweep.json'),{...summary.gimbals,trace:pass})
          await p.evaluate(()=>window.__world.reset())
       }
       if(!opts.gray&&(c.coverage||c.positionChecks))summary.ranges=await measure(p,c,capture)
       if(c.style==='quay'&&!opts.gray){
          if(c.geometry.bankTrees&&j.data.createdWith?.style==='quay'){
             const {gardenCheck}=await import('./connections.mjs')
             const data=await p.evaluate(()=>window.__world.reference(true).meshes.filter(m=>m.name==='Bark'||m.name==='Willow foliage'||m.name==='Stone fern').map(({name,index,position,transform,twig,uv})=>({name,index,position,transform,twig,uv})))
             summary.trees=await gardenCheck(join(stepDir(j,'geometry'),'world.glb'),data,c.geometry.bankTrees)
             const litter=views[shots[0]].style.litter
             const count=summary.trees.fallen
             assert(count>0&&litter?.specimens===count&&litter.tiles>0&&litter.tiles<=176&&litter.covered>0&&litter.active>0,'missing leaf contact mask')
             summary.litter=litter
          }
          // Hold illumination, time, and camera static. Isolate the two
          // controls, so a change in sunlight cannot stand in for patina.
          summary.surfacePairs=[]
          for(const [key,shots] of [['wet',['steps','board','pane']],['wear',['latch','weft','wood','joinery']]]){
            for(const id of shots.filter(k=>c.cameras[k])){
              const a=key+'-0-'+id,b=key+'-1-'+id
              for(const [name,v] of [[a,0],[b,1]])await capture(name,{...fixed(c,id,{time:13,hour:16.75}),weather:{...c.weather,[key]:v}})
              assert.deepEqual(views[a].camera,views[b].camera)
              const metric=pixels(join(dir,a+'.png'),join(dir,b+'.png'))
              summary.surfacePairs.push({id,key,metric})
            }
          }
       }
       for(let i=0;i<=Math.round(c.output.seconds*2);i++)await capture('track-'+String(i).padStart(3,'0'),projectPose(c,i/2))
       for(const id of ['hero','eye','wide'])if(c.cameras[id]){
         await capture('performance-'+id,{...fixed(c,id),quality:'performance'})
         await capture('matched-'+id,fixed(c,id))
         summary['quality-'+id]=pixels(join(dir,'performance-'+id+'.png'),join(dir,'matched-'+id+'.png'))
       }
       await p.evaluate(()=>window.__world.reset())
       summary.input=await interactive(p,dir)
       summary.replay=await replay(p,c,dir)
       if(c.style==='quay'&&c.output.seconds===20&&c.cameras.latch){
          if(c.business?.hours&&!opts.gray){
             // At 120x one output frame spans four seconds on the local clock.
             // Keep actors and camera fixed here. Walking continuity is sampled
             // separately in the real-time benchmark and in the tour.
             const hours=[...c.business.hours,24]
             summary.transitions=[]
             for(const [index,h] of hours.entries()){
               const frames=[]
               for(const [j,delta] of [-.12,-1/1800,0,1/1800,.12].entries()){
                  const id='transition-'+index+'-'+j
                  const hour=(h+delta+24)%24
                  await capture(id,fixed(c,'hero',{hour,time:13}))
                  const {warm,open,lights,day}=views[id].style
                  frames.push({id,hour,warm,open,lights,day})
               }
               const [a,b]=frames.slice(1,4).filter((_,i)=>i!==1)
               const pair=pixels(join(dir,a.id+'.png'),join(dir,b.id+'.png'))
               if((c.business.fadeHours??.1)>=.05)assert(Math.abs(a.warm-b.warm)<.018&&Math.abs(a.lights-b.lights)<.025,'abrupt light change')
               summary.transitions.push({hour:h,frames,pair})
             }
          }
          if(!opts.gray&&j.data.createdWith?.style==='quay')summary.localWaves=await checkWaves(p,c,dir)
          const {sit,tea,rise}=obj(join(j.project,'choreography.json'))
          const restTimes=[[sit[1],tea.reach[0]],[tea.release[1],rise[0]]].flatMap(([a,b])=>[.08,.34,.61,.96].map(k=>Math.round((a+k*(b-a))*60)/60))
          summary.contacts=await p.evaluate(t=>window.__world.contacts(t),restTimes)
          const fold=summary.contacts.sleeves
          const seconds=obj(join(stepDir(j,'performer'),'motion.json')).seconds
          assert(fold?.hz===60&&fold.seconds===seconds&&fold.poses===Math.ceil(seconds*60)+1,'incomplete arm sweep')
          assert.equal(fold.sides.length,2)
          for(const side of fold.sides){
             assert(side.samples===fold.poses&&side.adjusted>0&&side.elbowMM>0&&side.elbowMM<52,'missing or excessive sleeve deflection')
             assert(side.wristMM<.02&&side.wristDegrees<.02,'wrist drift on sleeve correction')
          }
          for(const key of ['keeper','pilot'])assert(fold.growth[key]>0,'missing jaw fibres on '+key)
          const lap=summary.contacts.lap
          assert.deepEqual(lap.frames.map(f=>f.t),restTimes)
          for(const row of lap.frames){
            assert.equal(new Set(row.results.map(r=>r.id)).size,10)
            for(const f of row.results){
              assert(f.distance<(/pinky|thumb/.test(f.id)?3.5:1.5),'exported hand floats at '+row.t+' '+f.id+' '+f.distance)
            }
          }
          for(const record of [summary.contacts.cup,summary.contacts.rod]){
             assert(record.observed>300&&record.held>100,'missing hand contact samples')
             assert(Number.isFinite(record.worst)&&Number.isFinite(record.widest)&&record.worst>=-1.5&&record.widest<=1.5,'actor contact regression')
          }
          const soles=summary.contacts.soles,dance=obj(join(stepDir(j,'performer'),'motion.json'))
          if(j.data.createdWith?.style==='quay')summary.infusion=await checkInfusion(p,c,dir,tea,dance)
          const look=summary.contacts.gaze
          if(dance.attention?.times?.length){
             assert(look&&look.hz===60&&look.trials.length===dance.attention.times.length,'incomplete eye targeting samples')
             for(const [i,span]of look.trials.entries()){
                assert.equal(span.target,dance.attention.times[i].target)
                const count=Math.floor(span.end*look.hz)-Math.ceil(span.start*look.hz)+1
                assert(count>0&&span.frames.length===count&&span.count===count,'missing eye samples')
                assert(span.maxDegrees<.65&&span.maxMM<4,'pupil or eye tracking failure at '+span.worstAt)
             }
          }
          const landings=[]
          assert(soles.hz===60&&soles.pavers>0&&soles.sides.length===2,'sole sampling')
          for(const [i,s] of soles.sides.entries()){
             let prior=false,support=0,stances=0
             for(let f=0;f<dance.seconds*soles.hz;f++){
                const key=f*dance.fps/soles.hz,b=Math.floor(key),t=key-b
                const get=k=>dance.footPhase[k][i][0]
                const planted=Math.abs((1-t)*get(b)+t*get(b+1))<.0000011
                if(planted){
                   support++
                   if(!prior){stances++;if(f>0)landings.push({foot:i?'right':'left',at:f/soles.hz})}
                }
                prior=planted
             }
             assert(s.stances===stances&&s.support===support&&s.support+s.swing===dance.seconds*soles.hz,'missed stance')
             assert(s.checked>10000&&s.probes>=24&&s.swing>0&&!s.unpaired,'no support samples')
             assert(s.flat>0&&s.toe>0&&s.heel>0&&s.flat+s.toe+s.heel===support,'no foot roll')
             assert(s.lowest>=-.75&&s.largest<.75&&s.heelLift<1.5&&s.foreLift<1.5&&s.travel<.35,'sole fit or slip regression')
          }
          const steps=dance.events.filter(e=>e.what==='foot')
          landings.sort((a,b)=>a.at-b.at)
          assert.equal(landings.length,steps.length)
          soles.cues=landings.map((p,i)=>{
             const cue=steps[i].at,delaySeconds=p.at-cue
             assert(Math.abs(delaySeconds)<1/dance.fps+.00001,'cue and planted time differ')
             return {...p,cue,delaySeconds}
          })
          const pilot=summary.contacts.pilot
          const sight=pilot.sight
          assert(sight?.period===c.geometry.boat.period&&sight.samples>=217&&sight.layers>=2,'pilot sight sampling or morph targets missing')
          assert(sight.peaks===sight.closures&&sight.peaks>0&&sight.open>sight.samples/2,'pilot blink schedule')
          assert(Number.isFinite(sight.maxError)&&sight.maxError<=.05&&sight.maxAngle>1&&sight.maxAngle<27,'pilot fixation or eye rotation '+JSON.stringify(sight))
          const {pilotDrape}=await import('./garment.mjs')
          pilot.cloth=await pilotDrape(join(stepDir(j,'skin'),'world.glb'),pilot)
          delete pilot.panels
          assert(pilot.times?.length===pilot.steps&&pilot.times.every((t,i,a)=>i===0||t>a[i-1]&&t-a[i-1]<=1/60+1e-8),'oar sampling gap')
          assert(Math.abs(pilot.times.at(-1)-pilot.times[0]-c.geometry.boat.oarCycle)<1e-7,'short oar cycle')
          const domains=pilot.clearance
          assert(domains?.canopyVertices>1000&&Math.min(...domains.sleeveVertices,...domains.skinVertices)>100,'missing pilot surfaces')
          for(const key of ['head-shaft',...['left','right'].flatMap(s=>['head','sleeve','crown','finger'].map(k=>k+'-'+s))]){
            const [lo,,hi]=pilot.frames[key]
            assert(Number.isFinite(lo)&&Number.isFinite(hi)&&lo>1&&hi>=lo,'pilot separation unverified '+key)
          }
          assert(pilot.phases.length>=25&&pilot.envelopeVertices>0,'skin bounds checks missing')
          assert(pilot.steps>100&&pilot.frames['arm-hat'][0]>0&&pilot.frames['hand-rig'][2]<1,'pilot reach or hat regression')
          assert(pilot.frames['hat-hair'][0]>0&&pilot.frames['welt-hair'][2]<13,'pilot headgear detached')
          for(const side of ['r','l']){
            for(const id of ['thumb','index','middle','ring','pinky']){
              for(const bone of ['01','02','03']){
                const [lo,,hi]=pilot.frames[id+'_'+bone+'_'+side]
                assert(Number.isFinite(lo)&&Number.isFinite(hi)&&lo>=-1.2&&(bone!=='03'||hi<=1.25),'scull contact regression '+id+' '+bone)
              }
            }
            assert(pilot.frames['hand_'+side][0]>=-1.2,'palm through scull')
          }
          summary.entrances=await p.evaluate(async()=>{const a=window.__world
const trials=[]
for(const [x,t] of [[.6,10],[-.35,4.1],[.4,17],[-.4,1.7]]){
 a.set({tour:t,time:t,locked:true,hour:18.5,manual:true,pause:false})
 const s=a.set({camera:[[x,2.36,-2.8],[x-.1,2.36,-4.41],46]})
 a.resumeTour()
 const way=[]
 let step=0,turn=0,prev=s.cam,door=[],end
 const dir=([eye,goal])=>goal.map((v,i)=>v-eye[i])
 for(let i=0;i<178;i++){
    const v=a.step(1,30),[p,g]=v.cam
    const distance=Math.hypot(...p.map((u,j)=>u-prev[0][j]))
    const heading=dir(v.cam),cos=dir(prev).reduce((t,d,j)=>t+heading[j]*d,0)
    const theta=Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI
    step=Math.max(step,distance)
    turn=Math.max(theta,turn)
    if(p[2]>=-1.445&&p[2]<=-1.048)door.push(p[0])
    if(i%14===0)way.push(p.map(n=>+n.toFixed(2)))
    prev=v.cam;end=v
    if(v.photo>t+.2)break
 }
 trials.push({x,t,step,turn,door,way,photo:end.photo})
}
return trials})
          for(const trip of summary.entrances){
             assert(trip.step<.205&&trip.turn<4.3,'abrupt return to guide')
             assert(trip.photo>trip.t+.16&&trip.door.length>=2,'return stalled')
             const [l,r]=trip.x>0?[2.68,3.78]:[-3.61,-2.53]
             assert(trip.door.every(x=>x>=l&&x<=r),'return went through service wall')
          }
          if(j.data.createdWith?.style==='quay'&&c.geometry.length===13.6)summary.walk=await shopWalk(p,c,capture)
          await p.evaluate(()=>window.__world.reset())
       }
     }
     summary.memory=await p.evaluate(()=>window.__world.memory())
     if(opts.full&&!opts.gray&&c.reviewDefaults?.windPairs?.length)summary.wind=await windRun(p,c,dir,c.reviewDefaults.windPairs)
     if(wall)summary.wall=await wallRun(p,c,dir,opts,wall)
   },{gray:!!opts.gray}))
   if(opts.gray){
      const neutral={frames:0,pixels:0,maxSpread:0}
      for(const id of Object.keys(views)){
         const rgb=await sharp(join(dir,id+'.png')).removeAlpha().toColourspace('srgb').raw().toBuffer()
         neutral.frames++
         neutral.pixels+=rgb.length/3
         for(let i=0;i<rgb.length;i+=3){
            const v=Math.max(rgb[i],rgb[i+1],rgb[i+2])-Math.min(rgb[i],rgb[i+1],rgb[i+2])
            neutral.maxSpread=Math.max(v,neutral.maxSpread)
         }
         assert(neutral.maxSpread<=1,'non-neutral lighting or coloured geometry in gray pass '+id)
      }
      summary.neutral=neutral
   }
   json(join(dir,'index.json'),{views,summary})
   const outputs=[join(dir,'index.json'),...Object.keys(views).map(n=>join(dir,n+'.png'))]
   for(const item of summary.wall?.cases||[])for(const image of Object.keys(item.images))outputs.push(join(dir,image))
   for(const item of summary.wind||[])for(const image of Object.keys(item.images))outputs.push(join(dir,image))
   if(summary.gimbals)outputs.push(join(dir,'sweep.json'))
   return {outputs,report:{views:Object.keys(views).length,device:summary.driver.initial.gpu,coldMs:summary.driver.coldMs,triangles:summary.driver.initial.triangles}}
 })
 console.log('review '+production.dir+' · '+production.report.views)
 if(opts.cycles)await reference(j,c,opts.shot||'hero',{...fixed(c,opts.shot||'hero',opts),gray:!!opts.gray})
 if(!opts.stills&&!opts.shot&&!opts.gray)await movie(j,index,{preview:true})
 return production
}
async function replay(p,c,dir){
 const steps=[{set:{...fixed(c,'hero'),manual:true},duration:0},{keys:['KeyW'],duration:.47},{keys:['KeyD'],duration:.21},{keys:['KeyA','KeyQ'],duration:.28}]
 const simulate=()=>p.evaluate(frames=>window.__world.replay(frames),steps)
 const a=await simulate(),b=await simulate()
 assert.deepEqual(a.map(x=>[x.cam,x.sim,x.hour]),b.map(x=>[x.cam,x.sim,x.hour]))
 const result=await p.evaluate(()=>{
  const a=window.__world,entries=[]
  for(const fps of [24,30,60,120]){
    a.reset();a.set({locked:false,hour:19+10/60,time:0})
    const s=a.step(fps*30,fps)
    entries.push({fps,hour:s.hour,sim:s.sim,boat:s.style?.ferry,lamp:s.style?.lamp})
  }
  return entries
 })
 for(const s of result)assert(Math.abs(s.hour-(20+10/60))<1e-6&&s.sim===30,'clock drift')
 assert(result.every(s=>JSON.stringify(s.boat)===JSON.stringify(result[0].boat)&&JSON.stringify(s.lamp)===JSON.stringify(result[0].lamp)))
 json(join(dir,'replay.json'),{steps,a,b,result})
 return result
}
// A real keyboard walk in the 13.6 m calibration scene. Only the starting
// pose is set. Subsequent movement goes through input events, turn and ticks.
export async function shopWalk(p,c,capture){
 const hop=await p.evaluate(()=>{
   const a=window.__world
   a.stop();const s=a.reset()
   const head=a.controls(['KeyW'],1/60)
   const step=Math.hypot(...s.cam[0].map((x,i)=>x-head.cam[0][i]))
   a.reset()
   return step
 })
 const hz=c.clock.hz,speed=c.movement.speed
 assert(hop<=speed/hz*1.25,'jump leaving the photographic viewpoint')
 const entry=2.12
 const start=await p.evaluate(t=>window.__world.set({tour:t,time:t,hour:20.5,locked:true,pause:false,manual:true}),entry)
 const data={entry,hop,start:start.cam,hz,speed,sequence:[],legs:[],mode:start.mode}
 const here=()=>p.evaluate(()=>window.__world.stats())
 const wait=async n=>{
   const x=await p.evaluate(n=>window.__world.step(n),n)
   assert(x.mode==='free'&&Math.abs(x.photo-entry)<1e-5,'guide must be detached')
   return x
 }
 async function face(x,y,z){
   const [a,g]=(await here()).cam
   const dx=x-a[0],dz=z-a[2]
   const yaw=Math.atan2(dx,-dz)-Math.atan2(g[0]-a[0],a[2]-g[2])
   const pitch=Math.asin(Math.min(1,Math.max(-1,g[1]-a[1])))-Math.atan2(y-a[1],Math.hypot(dx,dz))
   await p.evaluate(([x,y])=>window.__world.turn(x,y),[yaw,pitch])
   data.sequence.push({turn:[yaw,pitch]})
 }
 async function press(key,n){
   await p.keyboard.down(key)
   try{
     data.sequence.push({key,ticks:n})
     let r
     for(let left=n;left>0;left-=15){
        r=await wait(Math.min(left,15))
        data.legs.push([r.ticks,...r.cam[0]])
     }
     return r
   }finally{await p.keyboard.up(key)}
 }
 async function goto(x,z){
   const [u,v,w]=(await here()).cam[0]
   await face(x,v,z)
   const n=Math.round(Math.hypot(x-u,z-w)*hz/speed)
   const [xx,,zz]=(await press('w',n)).cam[0]
   assert(Math.hypot(xx-x,zz-z)<.04,'unexpected obstruction heading to '+[x,z]+' at '+[xx,zz])
 }
 const record=async name=>{await capture('walk-'+name,{});data.sequence.push({record:name})}
 await record('departure')
 const [sx,sy,sz]=start.cam[0]
 await goto(-4.147,1.689)
 const height=(await here()).cam[0][1]
 const dy=height-c.geometry.floor-c.movement.eye,nt=Math.round(Math.abs(dy)*hz/speed)
 if(nt)await press(dy>0?'q':'e',nt)
 await goto(-3.054,1.689)
 await goto(-3.054,-.686)
 await record('door')
 await goto(-3.054,-2.802)
 await goto(-.317,-2.802)
 await face(.068,1.996,.21);await record('inside')
 await goto(-3.054,-2.802)
 await goto(-3.054,1.667)
 await goto(-.109,1.667)
 await face(.043,1.93,-.198);await record('counter')
 await goto(-4.147,1.689)
 if(nt)await press(dy>0?'e':'q',nt)
 await goto(sx,sz)
 await face(...start.cam[1]);await record('return')
 const last=await here()
 data.gap=Math.hypot(...[sx,sy,sz].map((x,i)=>last.cam[0][i]-x))
 assert(data.gap<.05,'walk did not return')
 await p.evaluate(()=>window.__world.resumeTour())
 const resumed=await p.evaluate(n=>window.__world.step(n),Math.ceil(1.21*hz))
 assert(resumed.mode==='tour'&&resumed.photo>entry+.15)
 data.elapsed=last.elapsed-start.elapsed;data.joined=resumed.photo
 return data
}
export async function roam(j,opts){
 const index=await build(j),c=getProject(j)
 const angles=JSON.parse(opts.views)
 assert(Array.isArray(angles)&&angles.length>=2)
 const dir=workspace(j,'roam'),shots=[]
 await launch(dir,b=>driver(b,index,async page=>{
   for(const [i,camera] of angles.entries()){
     for(const h of [12,20.5]){
       const base={camera,hour:h,time:13.5,locked:true}
       const prefix='free-'+i+'-'+label(h)+'-'
       const frame=async k=>{const path=join(dir,prefix+k+'.png');shots.push([path.split(/[/\\]/).pop(),await snap(page,path,{})])}
       await page.evaluate(o=>window.__world.set(o),base)
       await frame('front')
       await page.evaluate(()=>window.__world.controls(['KeyA'],.37));await frame('left')
       await page.evaluate(()=>window.__world.controls(['KeyD'],.74));await frame('right')
       await page.evaluate(()=>window.__world.turn(Math.PI,0));await frame('reverse')
       await page.evaluate(()=>window.__world.turn(-Math.PI,0));await page.evaluate(()=>window.__world.controls(['KeyA'],.37));await frame('back')
     }
   }
 }))
 json(join(dir,'roam.json'),{candidate:sha(index),angles,shots})
 j.data.roam={key:sha(index),dir:rel(j.dir,dir)}
 console.log(j.data.roam)
}
export async function reference(j,c,id,o,handOff){
 const file=join(stepDir(j,'scene'),'scene.blend')
 const spec=id==='tour'?null:c.cameras[id]
 const actor=c.cast?join(stepDir(j,'performer'),'keeper.blend'):null
 const motion=c.cast?join(stepDir(j,'performer'),'motion.json'):null
 const view=join(stepDir(j,'web-world'),'web/index.html')
 const job={source:file,actor,motion,config:c,options:o,camera:spec||o.camera,samples:c.referenceSamples||24,images:needed(c).map(i=>i.name)}
 assert(job.camera,'reference needs resolved pose')
 const ref=await stage(j,'cycles-'+id,{world:sha(file),browser:sha(view),samples:job.samples,actor:actor&&sha(actor),options:o,camera:job.camera,light:c.light,source:sha(join(kit,'blender/reference.py'))},async dir=>{
   if(!handOff)await launch(dir,b=>driver(b,view,async p=>{
     handOff=await p.evaluate(o=>{const a=window.__world,stats=a.set(o);return {...a.reference(),stats}},o)
   },{gray:!!o.gray}))
   job.sync=json(join(dir,'phase.json'),handOff)
   await blender(dir,'reference',job)
   return {outputs:[join(dir,'cycles.png'),join(dir,'reference.json')],report:obj(join(dir,'reference.json'))}
 })
 return join(j.at(ref.dir),'cycles.png')
}
export async function compare(j,opts={}){
 const id=opts.shot||'hero',c=getProject(j)
 const index=await build(j),o=fixed(c,id,opts)
 let handOff
 const modes=['world','raw',...(opts.bypass?[opts.bypass]:[])]
 const urls=[]
 for(const mode of modes){assert(['world','raw','ktx2','ktx2-normal','ktx2-orm','ktx2-color','meshopt','quantize','reduce','resize','unbatched','uncascaded','lod'].includes(mode));urls.push(await webBundle(j,c,mode))}
 const dir=workspace(j,'compare'),record={id,recipe:o,variants:{},diff:{},notes:'Aligned browser images only. Unaligned photos must not be scored.'}
 const outputs=[]
 const roi=opts.roi?opts.roi.split(',').map(Number):[Math.floor(c.output.width/2)-300,Math.floor(c.output.height/2)-210,600,420]
 const track=async (mode,src)=>{
  const to=join(dir,mode+'.png')
  if(src!==to)copy(src,to)
  await cut(to,join(dir,mode+'-detail.png'),roi)
  if(mode!=='world'&&mode!=='cycles')record.diff[mode]={full:pixels(join(dir,'world.png'),to),roi:pixels(join(dir,'world.png'),to,roi)}
  outputs.push(mode)
 }
 const isolated=mkdir(join(dir,'异地 拷贝','web'))
 const cold=copy(index,join(isolated,'index.html'))
 await launch(dir,async browser=>{
   for(const [i,h] of [...urls,cold].entries()){
     const mode=modes[i]||'offline'
     const srv=mode==='world'?await serve(path.dirname(h),'/sub/path/'):null
     try{
       await driver(browser,srv?srv.url:h,async (p,meta)=>{
         const file=join(dir,mode+'.png')
         const state=await snap(p,file,o)
         if(mode==='world'){
            if(id==='tour')o.camera=state.cam
            if(!opts['no-cycles'])handOff=await p.evaluate(()=>{const a=window.__world;return {...a.reference(),stats:a.stats()}})
         }
         assert(!state.decoding?.fallback,'candidate failed back to original: '+state.decoding?.reason)
         record.variants[mode]={decoding:state.decoding,memory:await p.evaluate(()=>window.__world.memory().estimatedMiB),browser:meta.version,coldMs:meta.coldMs,gpu:state.gpu,draws:state.calls,triangles:state.triangles,frame:state.sim,cam:state.cam,bytes:fs.statSync(h).size}
         await track(mode,file)
       })
     }finally{srv?.close()}
   }
 })
 assert(record.diff.offline.full.mae<.32,'staged and offline differ')
 if(!opts['no-cycles'])await track('cycles',await reference(j,c,id,o,handOff))
 const encoded=j.data.steps.movie
 if(id==='tour'&&encoded&&encoded.inputs.image===sha(index)){
    const moviePath=join(j.at(encoded.dir),'tour.mp4'),t=Math.round(o.time*c.output.fps)/c.output.fps
    assert(Math.abs(t-o.time)<.00001,'request an exact encoded frame')
    await track('encoded',extract(moviePath,t,join(dir,'encoded.png')))
 }else{
    // A still outside the guided track is encoded as a separate static proof, never claimed as a movie frame.
    const single=join(dir,'still.mp4')
    command(executable('ffmpeg'),['-y','-v','error','-i',join(dir,'world.png'),'-frames:v','1','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709',single])
    await track('encoded-still',extract(single,0,join(dir,'encoded-still.png')))
 }
 json(join(dir,'comparison.json'),{...record,roi,outputs})
 j.data.comparisons??={};j.data.comparisons[id]={dir:rel(j.dir,dir),hash:sha(index),modes}
 console.log(JSON.stringify({dir:rel(j.dir,dir),diff:record.diff}))
}
function deliveryFiles(dir){
 return ['web/index.html','web/THIRD_PARTY.txt','tour.mp4','cover.png'].map(n=>join(dir,n))
}
export async function validateDelivery(j,base,dir,c,full=true){
 const copydir=mkdir(join(dir,'跨目录 离线 验收','独立成品'))
 const src=deliveryFiles(base),dest=deliveryFiles(copydir)
 for(const [i,file] of src.entries()){
  safe(base,file);copy(file,dest[i]);assert.equal(sha(file),sha(dest[i]))
 }
 const [h,,video,cover]=dest
 const media=probe(video,{...c.output,frames:c.output.fps*c.output.seconds})
 const view=await sharp(cover).metadata()
 assert(view.width===c.output.width&&view.height===c.output.height&&view.format==='png')
 const report={media}
 await launch(dir,async browser=>{
   const recipe={...fixed(c,'hero'),...(c.cover||{})}
   const play=async (p,meta)=>{
     const file=join(dir,'verified.png')
     await snap(p,file,recipe)
     const diff=pixels(cover,file)
     assert(diff.mae<.37,'offline cover changed')
     report.offline={meta,diff,controls:await interactive(p,dir)}
   }
   await driver(browser,h,play)
   const srv=await serve(path.dirname(h),'/case/sub/')
   try{
    await driver(browser,srv.url,async(p,meta)=>{
     const file=join(dir,'static.png')
     await snap(p,file,recipe)
     const diff=pixels(cover,file);assert(diff.mae<.37,'static cover changed')
     report.static={meta,diff}
    })
    const code=async t=>(await fetch(srv.url+t)).status
    for(const s of ['../../','../tour.mp4','%2e%2e%2findex.html','%5c..%5cworld.json','index.html/not-found','invalid'])assert.equal(await code(s),404)
   }finally{srv.close()}
 })
 if(full)report.play=await playThrough(video,dir)
 json(join(dir,'verification.json'),report)
 return report
}
export async function deliver(j,opts={}){
 const c=getProject(j),ver=version(opts.version||'v1.0.0')
 const index=await build(j)
 const result=await movie(j,index,{'interrupt-after':opts['interrupt-after'],'reserve-gib':opts['reserve-gib']})
 const key={image:sha(index),video:sha(result.path),ver,code:adapter(),cover:c.cover||null}
 const candidate=await stage(j,'delivery',key,async dir=>{
   const base=mkdir(join(dir,'output'))
   const [h,credits,f,cover]=deliveryFiles(base)
   copy(index,h);copy(join(path.dirname(index),'THIRD_PARTY.txt'),credits);copy(result.path,f)
   await launch(dir,b=>driver(b,h,async page=>{
     await snap(page,cover,{...fixed(c,'hero'),...(c.cover||{})},true)
   }))
   const report=await validateDelivery(j,base,dir,c)
   const record={ver,index:sha(h),video:sha(f),cover:sha(cover),media:report.media,offline:report.offline.controls,staticMAE:report.static.diff.mae,fullDecode:report.play.frames}
   return {outputs:[h,credits,f,cover,join(dir,'verification.json')],report:record}
 })
 const base=join(j.at(candidate.dir),'output')
 if(!opts['proof-only']){
    const final=safe(path.dirname(kit),join(finished,j.slug,ver))
    if(exists(final)){
      assert.deepEqual(entries(final),entries(base),'previous version protected')
    }else{
      mkdir(path.dirname(final))
      const tmp=safe(path.dirname(kit),final+'.preparing-'+j.rid)
      if(exists(tmp))assert(entries(tmp).every(e=>entries(base).some(a=>a.path===e.path&&e.sha256===a.sha256)))
      for(const [k,p] of deliveryFiles(base).entries()){
        const to=deliveryFiles(tmp)[k];if(!exists(to))copy(p,to)
      }
      assert.deepEqual(entries(base),entries(tmp));assert(!exists(final));fs.renameSync(tmp,final)
    }
    j.data.finished={version:ver,folder:rel(path.dirname(kit),final),files:entries(final),input:key}
 }
 console.log('delivery '+candidate.dir+' '+JSON.stringify(candidate.report))
 return candidate
}

