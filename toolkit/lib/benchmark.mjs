import fs from 'node:fs'
import os from 'node:os'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
import {command,toolEnvironment,join,kit,sha,sig,json,obj,read,write,now,rel,exists,stepDir,stage,workspace} from './job.mjs'
import {launch,driver,pixels,snap} from './browser.mjs'
import {build} from './build.mjs'
import {hands} from './controls.mjs'
import {getProject} from './project.mjs'
// Two coarse readings outside the measured interval. A switch between
// readings cannot be ruled out. Keep power source separate from timing.
function power(dir){
 try{
   const line=command('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus.ToString()'],
      {env:toolEnvironment(join(dir,'power')),timeout:12000})
   return {at:now(),line:['Online','Offline'].includes(line)?line:'unknown'}
 }catch{return {at:now(),line:'unknown'}}
}
// Optional read-only Windows telemetry. Struct offsets were checked
// against the x64 10.0.26100.0 d3dkmthk.h, ADAPTERINFO (20 bytes),
// QUERY_DEVICE_IDS and NODE/ADAPTER_PERFDATA. No SDK or vendor CLI
// is required to run the sampler. Zero/unavailable values become null.
// One lightweight child for the whole measurement. Requests do not
// accumulate. Closing the pipe or the parent ends the reader.
const sensor=String.raw`$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class WorldTelemetry {
 [StructLayout(LayoutKind.Sequential)] struct AdapterList { public uint count;public IntPtr items;}
 [StructLayout(LayoutKind.Sequential)] struct AdapterQuery { public uint handle, kind; public IntPtr value;public uint bytes;}
 [DllImport("gdi32.dll",ExactSpelling=true)] static extern int D3DKMTEnumAdapters2(ref AdapterList list);
 [DllImport("gdi32.dll",ExactSpelling=true)] static extern int D3DKMTQueryAdapterInfo(ref AdapterQuery query);
 [DllImport("gdi32.dll",ExactSpelling=true)] static extern int D3DKMTCloseAdapter(ref uint handle);
 static byte[] Read(uint handle,uint kind,int length){
   var b=new byte[length];var pin=GCHandle.Alloc(b,GCHandleType.Pinned);
   try{
     var q=new AdapterQuery{handle=handle,kind=kind,value=pin.AddrOfPinnedObject(),bytes=(uint)length};
     return D3DKMTQueryAdapterInfo(ref q)==0?b:null;
   }finally{pin.Free();}
 }
 static double? Frequency(byte[] b,int offset){return b==null||BitConverter.ToUInt64(b,offset)==0?null:(double?)(BitConverter.ToUInt64(b,offset)/1e6);}
 static double? Value(byte[] b,int offset,double unit=1){return b==null||BitConverter.ToUInt32(b,offset)==0?null:(double?)(BitConverter.ToUInt32(b,offset)/unit);}
 public static List<object> Poll(){
   var data=new List<object>();
   if(IntPtr.Size!=8)return data;
   var e=new AdapterList();
   if(D3DKMTEnumAdapters2(ref e)!=0||e.count==0||e.count>64)return data;
   var count=e.count;
   e.items=Marshal.AllocHGlobal((int)count*20);
   try{
     if(D3DKMTEnumAdapters2(ref e)!=0||e.count>count)return data;
     for(int i=0;i<e.count;i++){
       var h=(uint)Marshal.ReadInt32(e.items,i*20);
       try{
         var id=Read(h,31,28);var raw=Read(h,62,64);
         if(raw==null)continue;
         var cap=Read(h,63,40);var engine=Read(h,61,56);
         if(!Value(raw,56).HasValue && !Frequency(raw,8).HasValue && !Frequency(engine,8).HasValue)continue;
         data.Add(new {slot=i,pciVendor=Value(id,4),device=Value(id,8),
           tempC=Value(raw,56,10),warningC=Value(cap,32,10),
           coreMHz=Frequency(engine,8),maxMHz=Frequency(engine,16),
           vramMHz=Frequency(raw,8),maxVramMHz=Frequency(raw,16)});
       }finally{D3DKMTCloseAdapter(ref h);}
     }
   }finally{Marshal.FreeHGlobal(e.items);}
   return data;
 }
}
"@
while([Console]::ReadLine() -eq 'sample'){
  $sample = [WorldTelemetry]::Poll()
  [Console]::WriteLine((ConvertTo-Json -Depth 4 -Compress -InputObject @($sample)))
}`
function observeAdapters(dir,report){
 const samples=report.adapterSamples=[]
 report.sensor='unavailable'
 if(process.platform!=='win32'||process.arch!=='x64')return
 let proc
 try{
    proc=spawn('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',sensor],{
      windowsHide:true,cwd:kit,env:toolEnvironment(join(dir,'power')),stdio:['pipe','pipe','ignore']})
 }catch{return}
 let queued=false,sent,closed=false
 proc.stdin.on('error',()=>{closed=true})
 proc.stdout.on('error',()=>{closed=true})
 const done=new Promise(yes=>{
   proc.once('error',()=>{closed=true;yes()})
   proc.once('close',()=>{closed=true;yes()})
 })
 const lines=createInterface({input:proc.stdout,crlfDelay:Infinity})
 lines.on('line',line=>{
   if(!queued)return
   queued=false
   try{
     const devices=JSON.parse(line)
     if(!Array.isArray(devices)||!devices.length||devices.length>64)return
     samples.push({sent,received:now(),devices})
     report.sensor='Win32 D3DKMT, physical adapter 0 and engine 0 per device. Sample time bounded by send and receipt. Null if unavailable.'
   }catch{}
 })
 function request(){
    if(queued||closed||!proc.stdin.writable)return
    queued=true;sent=now();proc.stdin.write('sample\n')
 }
 request()
 const timer=setInterval(request,1500)
 return async ()=>{
    clearInterval(timer)
    proc.stdin.end()
    const timeout=setTimeout(()=>{if(!closed)proc.kill()},4000)
    try{await done}finally{clearTimeout(timeout);lines.close()}
 }
}
const percentile=(r,p)=>r[Math.max(0,Math.ceil(p*r.length)-1)]
const renderer=/NVIDIA GeForce RTX 4060 Laptop GPU/i
// A mean can hide the moment a second mirror enters the camera.
// Count each complete rolling second (a, a+1s]. The lowest count can
// only drop at the start or as a frame leaves the left-hand edge.
// Use integer microseconds to avoid losing a sample at an exact boundary.
export function cadence(rows){
 assert(rows.length>1,'route sample is too short')
 const time=rows.map(v=>Math.round(v[0]*1e6)),length=time.at(-1)
 assert(length>=1e6,'record at least a full second')
 let streak=0,longest=0,over20=0,lag=0,worstLag=0
 for(let i=0;i<rows.length;i++){
   const dt=rows[i][1]
   assert(Number.isFinite(dt)&&dt>0&&time[i]>(time[i-1]??0),'nonmonotone route clock')
   if(dt>20){over20++;streak++;lag+=dt}else{streak=0;lag=0}
   longest=Math.max(longest,streak);worstLag=Math.max(worstLag,lag)
 }
 let end=0,begin=0,minimum=Infinity,stop=0,scanned=0
 const rolling=(a,start)=>{
   while(end<time.length&&time[end]<=start+1e6)end++
   const count=end-a
   scanned++
   if(count<minimum){minimum=count;begin=a;stop=end}
 }
 rolling(0,0)
 for(let i=0;i<time.length&&time[i]<=length-1e6;i++)rolling(i+1,time[i])
 const from=time[begin-1]??0
 const window=rows.slice(begin,stop)
 function mean(group,k){return group.length?+(group.reduce((s,v)=>s+v[k],0)/group.length).toFixed(1):null}
 const stages=['colour','shadow','reflection','prepass'].map((name,i)=>{
   const k=14+i*2
   return {name,draws:mean(window,k),triangles:mean(window,k+1),
           routeDraws:mean(rows,k),routeTriangles:mean(rows,k+1)}
 })
 // A load signal describes where to look. It is not a per-pass timer.
 // The slow callback can land just AFTER the window it starved.
 // Count only submitted frames, but include any overlapping part of
 // this interval when choosing the pose for replay.
 let point=rows[begin],inside=null,overlap=-1
 for(let i=begin;i<time.length&&i<=stop;i++){
   const crossed=Math.max(0,Math.min(time[i],from+1e6)-Math.max(from,time[i-1]??0))
   if(crossed>overlap){overlap=crossed;point=rows[i]}
   if(i<stop)inside=Math.max(inside??0,rows[i][1])
 }
 return {minimum,scanned,fromSec:from/1e6,toSec:from/1e6+1,route:point[2],
         sim:point[9],maxInsideMs:inside,replayIntervalMs:point[1],overlapMs:overlap/1000,
         replaySec:point[0],spansEnd:point[0]>(from+1e6)/1e6,stages,over20,
         consecutiveOver20:longest,burstMs:+worstLag.toFixed(4)}
}
export function stableLite(metrics){
 return metrics.fps>=60&&metrics.p95<=16.7&&metrics.cadence.minimum>=60&&metrics.over50ms===0
}
function summarize(rows){
 const times=rows.map(r=>r[1]).sort((a,b)=>a-b),sum=times.reduce((x,y)=>x+y,0),mean=sum/times.length
 const slow=[...rows].sort((a,b)=>b[1]-a[1]).slice(0,15)
 const max=(i)=>Math.max(...rows.map(a=>a[i]))
 const values=i=>rows.map(a=>a[i]).filter(Number.isFinite).sort((a,b)=>a-b),scheduled=values(11),latency=values(12)
 return {cadence:cadence(rows),frames:times.length,elapsedMs:sum,fps:1000/mean,median:percentile(times,.50),p95:percentile(times,.95),p99:percentile(times,.99),
   maxMs:max(1),over33ms:rows.filter(x=>x[1]>33.4).length,over50ms:rows.filter(x=>x[1]>50).length,over100ms:rows.filter(x=>x[1]>100).length,peakCalls:max(3),peakTriangles:max(4),peakTextures:max(5),peakGeometry:max(6),peakJsHeap:max(7),scheduledP95:percentile(scheduled,.95),fencePollP95:percentile(latency,.95),peakInFlight:max(13),colourPeakCalls:max(14),colourPeakTriangles:max(15),shadowPeakCalls:max(16),shadowPeakTriangles:max(17),reflectionPeakCalls:max(18),reflectionPeakTriangles:max(19),prePeakCalls:max(20),prePeakTriangles:max(21),slow}
}
async function route(page,config,hour,level,seconds,warmup){
 return page.evaluate(async ({config,hour,level,seconds,warmup})=>{
   const a=window.__world
   const raf=()=>new Promise(resolve=>requestAnimationFrame(s=>resolve({scheduled:s,time:performance.now()})))
   const gl=document.querySelector('#stage canvas').getContext('webgl2'),pending=[]
   function poll(time){
      while(pending.length){
        const head=pending[0],v=gl.clientWaitSync(head.sync,0,0)
        if(v===gl.WAIT_FAILED)throw Error('frame fence failed')
        if(v===gl.TIMEOUT_EXPIRED)return
        head.row[12]=+(time-head.submit).toFixed(4)
        gl.deleteSync(head.sync);pending.shift()
      }
   }
   a.stop();a.reset()
   const home={locked:true,hour,quality:level,time:0,width:1920,height:1080,shot:'hero'}
   a.set(home)
   // Scan one complete camera and action pass in a short diagnostic.
   // Formal timings always retain the real out-and-back pace.
   const quick=seconds<60
   const cycle=quick?seconds:config.output.seconds*2
   const routeAt=s=>quick?Math.min(1,s/cycle):1-Math.abs((s%cycle)*2/cycle-1)
   let warmStart=performance.now()
   a.play()
   let current=warmStart
   while(current-warmStart<warmup*1000){
      a.glide(routeAt((current-warmStart)*.001*cycle/warmup));current=(await raf()).time
   }
   a.stop();a.set(home);a.glide(0)
   const initial=a.memory(),rows=[],stages=[]
   a.commitFrame();const before=await raf()
   const start=a.play(quick?Math.min(8,config.output.seconds/seconds):1),routeEpochMs=Date.now()+start-performance.now()
   let old=before.scheduled
   let last=start,id=a.stats().frame,missed=0,hidden=0,unfocused=0
   while(last-start<seconds*1000){
     const {time,scheduled}=await raf(),elapsed=(time-start)/1000
     poll(time)
     const s=a.stats()
     if(document.hidden)hidden++
     if(!document.hasFocus())unfocused++
     if(s.frame<=id){missed++;continue}
     if(time>last){
       const item=[+elapsed.toFixed(6),+(time-last).toFixed(4),+routeAt(Math.max(0,(last-start)*.001)).toFixed(5),s.calls,s.triangles,s.textures,s.geometries,performance.memory?.usedJSHeapSize||null,null,s.sim,s.frame,+(scheduled-old).toFixed(4),null,pending.length+1,s.passes.mainCalls,s.passes.mainTriangles,s.passes.shadowCalls,s.passes.shadowTriangles,s.passes.reflectedCalls,s.passes.reflectedTriangles,s.passes.preCalls,s.passes.preTriangles]
       const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
       if(!sync)throw Error('GPU fence missing')
       gl.flush();pending.push({row:item,submit:performance.now(),sync});rows.push(item)
     }
     old=scheduled
     if(stages.length*5<=elapsed)stages.push({elapsed,cam:s.cam,resources:[s.textures,s.geometries],phase:s.style?.people?.pose,light:s.style?.lights})
     id=s.frame;last=time;a.glide(routeAt(elapsed))
   }
   const final=a.stop(),memory=a.memory(),wallMs=performance.now()-start
   for(let i=0;i<360&&pending.length;i++)poll((await raf()).time)
   if(pending.length)throw Error('GPU stalled')
   return {hour,level,seconds,warmup,initial,memory,rows,stages,missed,hidden,unfocused,final,wallMs,routeEpochMs}
 },{config,hour,level,seconds,warmup})
}
async function cycle(page,dir,c){
 await page.evaluate(()=>{const a=window.__world;a.stop();a.reset();a.setPrompt(true)})
 await page.locator('#sound').click()
 await page.evaluate(()=>window.__world.setPrompt(false))
 const state=await page.evaluate(async ()=>{
   const a=window.__world
   const raf=()=>new Promise(r=>requestAnimationFrame(r))
   a.set({locked:false,hour:19+1/6,time:0,quality:'high',shot:'hero',rate:120,width:1920,height:1080})
   await raf()
   const checkpoints=[0,30,100,145,720],marks=[],history=[],issues=[]
   const visits=[],movement=[],levels=[],elapsedLighting=[]
   let priorLighting
   const t0=a.play()
   let tick=t0,previous=-1,slowest=0,previousSim=-1,frames=0,maxAnkle=0,maxGrip=0
   while(checkpoints.length){
     const s=a.stats(),wall=(tick-t0)/1000,elapsed=s.elapsed
     if(elapsed>=checkpoints[0]){
       const aim=checkpoints.shift()
       marks.push({target:aim,wall,elapsed,actualHour:s.hour,day:s.day,sim:s.sim,style:s.style,audio:s.audio,frame:s.frame})
     }
     const light=[s.style?.warm,s.style?.lights,s.style?.day,s.style?.wet]
     if(priorLighting){
       for(let i=0;i<light.length;i++)if(Math.abs(light[i]-priorLighting[i])>(levels[i]?.change??-1))levels[i]={change:Math.abs(light[i]-priorLighting[i]),at:elapsed,world:s.hour}
     }
     priorLighting=light
     for(const [actor,v]of (s.style?.people?.visitors||[]).entries()){
        const prev=movement[actor]
        if(!prev||v.state!==prev.state)visits.push({actor,state:v.state,elapsed,hour:s.hour,position:v.position,door:v.door,visible:v.visible})
        const delta=prev&&v.visible&&prev.visible?Math.hypot(...v.position.map((n,i)=>n-prev.position[i])):0
        const top=(prev?.max??0)<delta?{max:delta,at:elapsed,seconds:elapsed-prev.elapsed}:{max:prev?.max??0,at:prev?.at??0,seconds:prev?.seconds??0}
        movement[actor]={...top,state:v.state,position:v.position,visible:v.visible,elapsed}
     }
     if(previous!==Math.floor(elapsed)){
       elapsedLighting.push([elapsed,s.hour,...light])
       previous=Math.floor(elapsed)
       history.push([elapsed,wall,s.hour,s.day,s.sim,s.style?.lights,s.style?.day,s.style?.open,s.style?.traffic,s.style?.wet,s.style?.ferry,s.style?.lamp,s.audio.heard,s.textures,s.geometries])
     }
     if(s.sim<previousSim||Math.abs(wall-elapsed)>.14)issues.push([elapsed,wall,s.sim,previousSim])
     previousSim=s.sim;frames++
     maxAnkle=Math.max(maxAnkle,s.style?.people?.maxAnkleTrackErrorM||0)
     maxGrip=Math.max(maxGrip,s.style?.people?.rowFingerDistanceM||0)
     if(checkpoints.length){
       const n=await raf();slowest=Math.max(slowest,n-tick);tick=n
       if(tick-t0>760000)throw Error('real time tracking stalled')
     }
   }
   a.stop()
   const observation={t0,marks,history,issues,frames,slowest,maxAnkle,maxGrip,visits,movement,levels,elapsedLighting}
   const lock=a.set({hour:20.5,locked:true,shot:'wake'})
   await raf();const p=a.play()
   let w=p
   const lockTrace=[]
   while(w-p<60000){
     w=await raf()
     if(w-p>=lockTrace.length*500){
       const q=a.stats()
       lockTrace.push({wall:(w-p)*.001,hour:q.hour,lamp:q.style.lamp,ferry:q.style.ferry,t:q.sim,audio:q.audio.heard,wave:q.style.water})
     }
   }
   const later=a.stop()
   a.freeze(true);const f=a.stats();a.play()
   const pausedAt=performance.now();while(performance.now()-pausedAt<1800)await raf()
   const pause=a.stop()
   a.freeze(false);a.play()
   await raf();await raf()
   const resume=a.stop()
   return {observation,lock,lockTrace,later,secondsLocked:(w-p)/1000,f,pause,resume}
 })
 json(join(dir,'clock.json'),state)
 const r=state.observation
 for(const m of r.marks){
    const expected=19+1/6+m.elapsed/30
    m.errorWorldSeconds=Math.abs((m.actualHour+24*m.day-expected)*3600)
    m.delayRealMs=(m.elapsed-m.target)*1000
    assert(m.errorWorldSeconds<.01&&m.delayRealMs<250&&Math.abs(m.wall-m.elapsed)<.2,'clock marker out of tolerance')
 }
 assert.equal(r.issues.length,0)
 if(c.style==='quay'&&c.geometry.patrons?.length&&r.movement.length){
    assert(r.levels.every(q=>q.change<.14),'lighting discontinuity in continuous play')
    for(const [i,item]of r.movement.entries()){
      const phases=r.visits.filter(v=>v.actor===i).map(v=>v.state)
      if(c.business?.verifyVisits!==false&&c.business?.peak&&c.geometry.patrons.length<=2){
        for(const name of ['arriving','sitting','seated','leaving','absent'])assert(phases.includes(name),'missing visit phase '+name)
      }
      assert(item.max<.105+item.seconds*2.3,'discontinuous step during a visit')
    }
 }
 assert(state.secondsLocked>=60&&Math.abs(state.lock.hour-state.later.hour)<1e-6&&state.later.sim-state.lock.sim>59.94)
 assert.equal(state.f.sim,state.pause.sim)
 assert(state.resume.sim>state.pause.sim&&state.resume.sim-state.pause.sim<.23)
 assert(state.later.audio.heard>state.lock.audio.heard)
 assert.notDeepEqual(state.later.style.ferry,state.lock.style.ferry)
 assert(state.lockTrace.every(x=>Math.abs(x.hour-20.5)<1e-7))
 assert(Math.max(...state.lockTrace.map(x=>x.lamp[0]))-Math.min(...state.lockTrace.map(x=>x.lamp[0]))>.05,'no lantern motion during sky lock')
 json(join(dir,'clock.json'),state)
 return {marks:r.marks,frames:r.frames,maxAnkle:r.maxAnkle,maxGrip:r.maxGrip,secondsLocked:state.secondsLocked,pausedSim:state.pause.sim-state.f.sim,resumedSim:state.resume.sim-state.pause.sim}
}
// Measure the shipping HTML, including its normal HUD, outside inspection
// mode. Keep independent startup, keyboard events and adapter samples.
// Interactive input delivery depends on frame rate. Only the separate
// fixed-time replay is suitable for position-by-position equality.
async function controlsBenchmark(j,opt,index,c,levels){
 assert(!opt.quick&&c.diurnal&&c.cast&&c.cameras.wake,'controls use the full waterfront walk')
 const selection=opt['default-gpu']?'default':'performance'
 const key={index:sha(index),code:['benchmark','browser','controls'].map(f=>sha(join(kit,'lib',f+'.mjs'))),levels,selection,headed:!!opt.headed,nonce:opt.repeat||null}
 const receipt=await stage(j,'bench-controls-'+selection,key,async dir=>{
   const report={at:now(),version:1,runs:[],selection,web:key.index,script:key.code[2],
     rows:'elapsed ms,interval ms,frame,simulation s,eye xyz,look xyz,fov deg,submissions,triangles,mode,contact tests',
     marks:'elapsed ms,trusted event,code,x,y,deltaY,draw number since start',
     method:'Normal file URL. One sample per animation callback after a new draw with the HUD visible. Excludes preroll. Neither a presentation timestamp nor input latency.'}
   const outputs=[],stop=observeAdapters(dir,report)
   try{
     await launch(dir,b=>driver(b,index,async(page,meta)=>{
       const {gpu,canvas,programs,timing,pixelRatio,deviceRatio}=meta.initial
       const real=renderer.test(gpu)
       assert.deepEqual(canvas,[1920,1080]);assert.equal(pixelRatio,1)
       Object.assign(report,{initialQuality:meta.initial.quality,gpu,canvas,programs,timing,pixelRatio,deviceRatio,real,offline:meta.offline,errors:meta.errors,net:meta.net,browser:meta.version,coldMs:meta.coldMs})
       assert(!meta.initial.manual&&meta.offline,'normal offline page required')
       if(selection!=='default')assert(real,'the target discrete GPU was not active')
       const measured=selection==='default'&&!opt.level?[meta.initial.quality]:!opt.level&&meta.initial.quality==='performance'?['performance','high']:levels
       for(const level of measured){
         const begin=power(dir)
         const sample=await hands(page,level)
         sample.power=[begin,power(dir)]
         const csv=join(dir,level+'.csv')
         const header='elapsed_ms,dt_ms,frame,simulation_s,x,y,z,look_x,look_y,look_z,fov_deg,draws,triangles,mode,tests'
         write(csv,header+'\n'+sample.rows.map(row=>row.join(',')).join('\n')+'\n')
         delete sample.rows
         sample.csv={file:level+'.csv',sha256:sha(csv)}
         report.runs.push(sample)
         outputs.push(csv)
         console.log(JSON.stringify({selection,gpu,level,...sample.summary,gaps:sample.gaps}))
       }
     },{manual:false,profile:opt.level}),{headed:!!opt.headed,defaultGPU:selection==='default'})
   }finally{await stop?.()}
   report.until=now()
   outputs.push(json(join(dir,'controls.json'),report))
   return {outputs,report:{selection,renderer:report.gpu,coldMs:report.coldMs,readings:report.runs.map(s=>({quality:s.quality,...s.summary}))}}
 })
 console.log('benchmark '+receipt.dir)
 return receipt
}

export async function benchmark(j,opt={}){
 const lite=opt.level==='lite',defaultGPU=!!opt['default-gpu'],uncapped=!!opt.uncapped
 if(uncapped)assert(lite&&!defaultGPU&&['routes','day','night'].includes(opt.only),'uncapped is for the discrete GPU route only')
 assert(!defaultGPU||opt.only==='controls'||lite,'default-gpu requires controls or lite')
 const index=await build(j),c=getProject(j)
 const quick=!!opt.quick
 const sections=opt.only==='day'?[12]:opt.only==='night'?[20.5]:[12,20.5]
 const levels=opt.level?[opt.level]:['high','performance']
 if(lite)assert(c.style==='quay'&&['controls','day','night','routes'].includes(opt.only),'lite requires a specific waterfront route or controls')
 for(const level of levels)assert(['high','performance','lite'].includes(level))
 if(opt.only==='controls')return controlsBenchmark(j,opt,index,c,levels)
 const duration=quick?Math.max(9,Math.min(59,Math.ceil(c.output.seconds/8))):60,warm=quick?3:12
 if(opt.only)assert(['day','night','clock','routes'].includes(opt.only),'unsupported measurement')
 if(opt.only==='clock')assert(!quick&&c.cast&&c.diurnal&&c.cameras.wake,'full water scene required')
 const runClock=!!c.cast&&c.diurnal&&!quick&&(!opt.only||opt.only==='clock')
 const step=(quick?'quick-benchmark':opt.only?'bench-'+opt.only:'benchmark')+(lite?'-lite':'')+(uncapped?'-uncapped':'')
 const receipt=await stage(j,step,{index:sha(index),script:sha(join(kit,'lib/benchmark.mjs')),driver:sha(join(kit,'lib/browser.mjs')),levels,sections,duration,warm,runClock,defaultGPU,uncapped,headed:!!opt.headed,nonce:opt.repeat||null},async dir=>{
   const report={at:now(),runs:[],liveClock:null,uncapped,
     pacing:uncapped?'Isolated Chromium, disable-frame-rate-limit and disable-gpu-vsync. GPU throughput including frame submissions. No screen presentation claim.':'Default browser frame pacing, no display setting changed.',
     routeMode:quick?'single accelerated camera pass, action clock up to 8x, diagnostic only':'real-time camera out and back',
     rule:'Lite 4060 Laptop, 1920x1080. For each hour after warmup, use uncapped runs >=60 s with mean >=60, every full rolling second >=60, nearest-rank P95 <=16.7 ms and zero intervals above 50 ms. Inspect default playback separately.',
     resourceSampling:'Three renderer counters, JS heap and process-independent available RAM samples. GPU allocation is estimated, not a vendor telemetry reading.',host:[]}
   const outputs=[]
   const endSensors=observeAdapters(dir,report)
   const monitor=setInterval(()=>report.host.push({at:now(),availableBytes:os.freemem(),rssHarnessBytes:process.memoryUsage().rss}),1500)
   try{
    await launch(dir,b=>driver(b,index,async(page,meta)=>{
      report.driver=meta
      const initial=meta.initial
      assert.deepEqual(initial.canvas,[1920,1080])
      const is4060=renderer.test(initial.gpu)
      const real=is4060&&!defaultGPU
      report.targetRenderer=real;report.request=defaultGPU?'Browser-selected, compatibility only':'RTX 4060 Laptop'
      assert.equal(!!initial.eco,lite,'unexpected rendering profile');assert.equal(initial.pixelRatio,1)
      if(!quick&&!defaultGPU&&!real)throw Error('the requested physical GPU was not active')
      if(opt.only!=='clock')for(const hour of sections){
       for(const level of levels){
        const name=level+'-'+String(hour).replace('.','h')
        const startPower=power(dir)
        const data=await route(page,c,hour,level,duration,warm)
        assert.equal(data.final.quality,level,'quality drift')
        const summary=summarize(data.rows)
        summary.minPhysicalFree=Math.min(...report.host.map(s=>s.availableBytes))
        const eligible=!quick&&real&&data.hidden===0&&data.unfocused===0&&data.missed===0&&summary.elapsedMs>=60000&&data.final.canvas[0]===1920&&data.final.canvas[1]===1080&&data.final.pixelRatio===1
        const row={name,real,routeEpochMs:data.routeEpochMs,power:[startPower,power(dir)],quality:level,hour,...summary,memoryMiB:data.memory.estimatedMiB,from:data.initial.estimatedMiB,
           hidden:data.hidden,unfocused:data.unfocused,eligible,
           lastTextures:data.final.textures,lastGeometries:data.final.geometries,meetsHigh:level==='high'&&eligible&&summary.p95<=33.4&&summary.fps>=29.95,
           meetsMedium:level==='performance'&&eligible&&summary.p95<=33.4&&summary.fps>=29.95,
           meetsLite:lite&&is4060&&eligible&&uncapped&&stableLite(summary),
           compatibilityOnly:lite&&defaultGPU,uncapped,missed:data.missed,scanSpeed:quick?Math.min(8,c.output.seconds/duration):1,
           near60:eligible&&summary.fps>=59.4,steady60:eligible&&stableLite(summary)&&uncapped}
        assert(summary.elapsedMs>=duration*1000-.01,'short route')
        for(const r of data.rows){
          assert(r.length===22&&r.slice(14).every(v=>Number.isSafeInteger(v)&&v>=0),'unexpected draw tally')
          assert(r[3]===r[14]+r[16]+r[18]+r[20]&&r[4]===r[15]+r[17]+r[19]+r[21],'pass tallies do not match this presentation')
        }
        const table=join(dir,name+'.csv')
        write(table,'s,frame_ms,route_u,draws,triangles,textures,geometries,js_heap_bytes,reserved,sim_s,frame,raf_interval_ms,fence_completion_poll_upper_ms,in_flight,colour_draws,colour_triangles,shadow_draws,shadow_triangles,reflection_draws,reflection_triangles,pre_draws,pre_triangles\n'+data.rows.map(a=>a.join(',')).join('\n')+'\n')
        delete data.rows
        json(join(dir,name+'.json'),data)
        outputs.push(table,join(dir,name+'.json'))
        const still=join(dir,name+'.png')
        await snap(page,still,{time:13,tour:Math.min(13,c.output.seconds*.65),quality:level,hour,locked:true})
        outputs.push(still)
        const slow=row.slow[0]
        const slowfile=join(dir,name+'-slow.png')
        await snap(page,slowfile,{time:slow[9],tour:slow[2]*c.output.seconds,hour,quality:level,locked:true});outputs.push(slowfile)
        row.slowFrame=slowfile.split(/[/\\]/).pop()
        // Replay the same pose on the same tier. A burst can occur
        // somewhere other than the longest individual interval.
        const burst=join(dir,name+'-window.png')
        const {sim,route:u}=row.cadence
        await snap(page,burst,{time:sim,tour:u*c.output.seconds,hour,quality:level,locked:true})
        outputs.push(burst)
        row.windowFrame=burst.split(/[/\\]/).pop()
        report.runs.push(row)
        console.log(JSON.stringify({name,measuredSeconds:summary.elapsedMs/1000,frames:summary.frames,fps:row.fps,median:row.median,p95:row.p95,minRollingSecond:row.cadence.minimum,worstAtSec:row.cadence.fromSec,uncapped,meetsLite:row.meetsLite,estimatedMiB:row.memoryMiB}))
       }
       if(levels.length===2){
        const [a,b]=report.runs.slice(-2)
        b.sameFrameVsHigh=pixels(join(dir,a.name+'.png'),join(dir,b.name+'.png'))
       }
      }
      if(runClock){
         console.log('real 720 s + 60 s lock starting '+now())
         const startPower=power(dir)
         report.liveClock=await cycle(page,dir,c)
         report.clockPower=[startPower,power(dir)]
         outputs.push(join(dir,'clock.json'));console.log('clock completed '+now())
      }
    },{lite}),{headed:!!opt.headed,defaultGPU,uncapped})
   }finally{clearInterval(monitor);await endSensors?.()}
   report.finished=now()
   outputs.push(json(join(dir,'benchmark.json'),report))
   return {outputs,report:{passes:report.runs.filter(x=>x.meetsHigh||x.meetsMedium||x.meetsLite).length,measured:report.runs.length,clock:!!report.liveClock,routeSeconds:duration,renderer:report.driver.initial.gpu}}
 })
 console.log('benchmark '+receipt.dir)
 return receipt
}
