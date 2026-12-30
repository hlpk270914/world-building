// Optional Chromium diagnosis for a sporadic long frame. It runs on
// its own page. Never mix traced and untraced measurements in a verdict.
import assert from 'node:assert/strict'
import {launch,driver,snap} from './browser.mjs'
import {build} from './build.mjs'
import {getProject} from './project.mjs'
import {stage,join,kit,sha,write,json,now} from './job.mjs'
import {cadence} from './benchmark.mjs'

const round=x=>Number(x.toFixed(4))
const events=/^(MajorGC|MinorGC|V8\.GC_MC_FINISH|V8\.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP|V8\.GCFinalizeMC|V8\.GCScavenger|BlinkGC\.CollectGarbage|CompileCode|V8\.CompileCode|V8\.DeoptimizeCode)$/
const near=(t,ms)=>Math.abs(t-ms)<1
const relevant=(a,start,end)=>a.ms>0&&a.at<end&&a.at+a.ms>start
export function describeFrames(rows,trace,clock){
 const a=trace.find(v=>v.name==='world-scan-begin')
 const b=trace.find(v=>v.name==='world-scan-end'&&v.pid===a?.pid&&v.tid===a?.tid)
 const origin=a?a.ts/1000-clock.before:null
 const drift=a&&b?round(b.ts/1000-origin-clock.after):null
 const aligned=Number.isFinite(drift)&&near(drift,0)
 // Only record durations and category names from this renderer.
 // Never copy trace args, source text, URIs, context IDs or stack paths.
 const timeline=aligned?trace.filter(v=>v.pid===a.pid&&events.test(v.name)&&v.dur>0)
   .map(v=>({name:v.name,at:round(v.ts/1000-origin-clock.zero),ms:round(v.dur/1000),main:v.tid===a.tid}))
   .sort((x,y)=>x.at-y.at):[]
 const ranked=rows.map((v,i)=>({i,ms:v[1]})).sort((a,b)=>b.ms-a.ms||a.i-b.i)
 const detail=ranked.filter((v,i)=>i<12||v.ms>33.4).map(({i})=>{
   const v=rows[i],end=v[0]*1000,start=end-v[1]
   const hit=timeline.filter(e=>relevant(e,start,end))
   const list=hit.filter(e=>e.main&&['MajorGC','MinorGC'].includes(e.name))
   const overlap=list.reduce((largest,e)=>Math.max(largest,Math.min(e.at+e.ms,end)-Math.max(e.at,start)),0)
   const length=e=>Math.min(e.at+e.ms,end)-Math.max(e.at,start)
   const top=list.sort((x,y)=>length(y)-length(x))[0]
   return {i,second:v[0],ms:v[1],u:v[2],sim:v[9],callback:v[22],programDelta:v[23],count:v[24],
     fencePollOfPrevious:rows[i-1]?.[12]??null,inFlight:v[13],collection:top?.name??null,
     longestGCOverlapMs:aligned?round(overlap):null,events:hit}
 })
 return {aligned,drift,detail,timeline}
}

async function measure(page,{quality,hour,seconds}){
 const ctrl=await page.context().newCDPSession(page)
 const trace=[]
 ctrl.on('Tracing.dataCollected',packet=>{
   for(const {name,ts,dur=0,ph,pid,tid} of packet.value){
     if(name==='world-scan-begin'||name==='world-scan-end'||(ph==='X'&&dur>=500&&events.test(name)))
       trace.push({name,ts,dur,pid,tid})
   }
 })
 const storage=async()=>{
   const q=await ctrl.send('Runtime.getHeapUsage')
   return {time:now(),js:q.usedSize,storage:q.backingStorageSize??null,embedder:q.embedderHeapUsedSize??null}
 }
 const beforeLoad=await storage()
 let result,active=false
 try{
   await ctrl.send('Tracing.start',{categories:'-*,blink.user_timing,v8,devtools.timeline,v8.gc,disabled-by-default-v8.gc',transferMode:'ReportEvents'})
   active=true
   result=await page.evaluate(async({quality,hour,seconds})=>{
     const a=window.__world,gl=document.querySelector('#stage canvas').getContext('webgl2')
     const original=window.requestAnimationFrame,nxt=original.bind(window)
     const next=()=>new Promise(resolve=>nxt(s=>resolve({s,t:performance.now()})))
     const route=s=>1-Math.abs((s%(seconds*2))/seconds-1)
     const home={locked:true,hour,quality,time:0,width:1920,height:1080,shot:'hero'}
     a.stop();a.reset();a.set(home)
     let warm=a.play(),tick=warm
     while(tick-warm<12000){
       a.glide(route((tick-warm)/12000*seconds*2))
       tick=(await next()).t
     }
     a.stop();a.set(home);a.glide(0);a.commitFrame()
     const rows=[],pending=[],clock={}
     let focus=true,missed=0,cost=0,count=0,live=true
     const read=t=>{
       while(pending.length){
          const q=pending[0],done=gl.clientWaitSync(q.sync,0,0)
          if(done===gl.TIMEOUT_EXPIRED)return
          if(done===gl.WAIT_FAILED)throw Error('frame fence failed')
          q.row[12]=+(t-q.submit).toFixed(4)
          gl.deleteSync(q.sync);pending.shift()
       }
     }
     // Only the player uses the wrapper. This outer loop uses the original.
     window.requestAnimationFrame=fn=>nxt(s=>{
       if(!live)return fn(s)
       const begin=performance.now()
       try{return fn(s)}finally{cost+=performance.now()-begin;count++}
     })
     try{
       await next()
       let prev=(await next()).s
       cost=count=0
       clock.before=performance.mark('world-scan-begin').startTime
       const start=clock.zero=a.play()
       let last=start,state=a.stats(),programs=state.programs,frame=state.frame
       while(last-start<60000){
         const {s,t}=await next()
         read(t)
         if(document.hidden||!document.hasFocus())focus=false
         const q=a.stats()
         if(q.frame<=frame){missed++;continue}
         const p=q.passes
         const row=[+((t-start)*.001).toFixed(6),+(t-last).toFixed(4),+route((last-start)*.001).toFixed(6),
           q.calls,q.triangles,q.textures,q.geometries,performance.memory?.usedJSHeapSize??null,null,q.sim,q.frame,
           +(s-prev).toFixed(4),null,pending.length+1,p.mainCalls,p.mainTriangles,p.shadowCalls,p.shadowTriangles,
           p.reflectedCalls,p.reflectedTriangles,p.preCalls,p.preTriangles,+cost.toFixed(4),q.programs-programs,count]
         const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
         if(!sync)throw Error('missing frame fence')
         gl.flush();pending.push({sync,row,submit:performance.now()})
         rows.push(row);programs=q.programs;frame=q.frame;prev=s;last=t;cost=count=0
         a.glide(route((t-start)*.001))
       }
       clock.after=performance.mark('world-scan-end').startTime
       a.stop();live=false
       for(let i=0;i<360&&pending.length;i++)read((await next()).t)
       if(pending.length)throw Error('GPU stalled')
       return {rows,clock,focus,missed,programs:[state.programs,programs]}
     }finally{
       live=false;window.requestAnimationFrame=original;a.stop()
       for(const q of pending)gl.deleteSync(q.sync)
     }
   },{quality,hour,seconds})
 }finally{
   if(active){
     const done=new Promise(resolve=>ctrl.once('Tracing.tracingComplete',resolve))
     await ctrl.send('Tracing.end');await done
   }
 }
 const after=await storage()
 await ctrl.detach()
 const {rows,clock,...rest}=result
 assert(rows.length&&rows.every(v=>v.length===25&&Number.isFinite(v[12])&&v[12]>=0&&Number.isFinite(v[23])&&v[3]===v[14]+v[16]+v[18]+v[20]))
 return {rows,...rest,heaps:[beforeLoad,after],cadence:cadence(rows),...describeFrames(rows,trace,clock)}
}
function reader(v){
 const d=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'—'
 const top=v.detail[0],count=v.detail.filter(q=>q.ms>50).length
 const show=({second,ms,u,sim,callback,inFlight,programDelta,collection,longestGCOverlapMs})=>
   '<tr>'+[d(second,4),d(ms),d(100*u),d(sim,3),d(callback),inFlight,programDelta,collection??'—',d(longestGCOverlapMs)]
     .map(x=>'<td>'+x+'</td>').join('')+'</tr>'
 const level={performance:'中档',lite:'低档',high:'最高档'}[v.quality]
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:">
 <title>检查停顿的位置</title><style>
 *{box-sizing:border-box}body{font:16px/1.75 system-ui,sans-serif;margin:auto;max-width:1120px;padding:16px 4% 50px;background:#f1f5fa;color:#263b53}
 h1,h2,b{color:#173955}h1{font-size:clamp(25px,4vw,40px);line-height:1.3}h2{font-size:21px}
 a{color:#155d98}img{display:block;max-width:100%;height:auto;margin:auto}article{padding:8px 3%;background:#fff;border-radius:14px;margin:18px 0}
 .box{overflow:auto}table{border-collapse:collapse;font-size:14px;white-space:nowrap;width:100%;font-variant-numeric:tabular-nums}
 th,td{text-align:right;padding:8px 10px;border-bottom:1px solid #d1dce5}th{color:#195a85;background:#e5eff9}
 </style><main><h1>${level} · ${v.hour===12?'正午':'夜间'} · 最长间隔 ${d(top.ms,1)} 毫秒</h1>
 <p>${v.uncapped?'独立不限帧':'日常节奏'} · 1920 × 1080 · ${v.started} · ${v.frames} 个间隔中有 ${count} 个超过 50 毫秒。${v.focus&&!v.missed?'':'存在失焦或缺帧。'}这是带有事件追踪的诊断，须另做原速实测。</p>
 <article><h2>主线程在做什么</h2>
 <p>${v.aligned?'起止时钟已经对齐。':'追踪时钟未对齐，内存回收列缺失。'}回调列是本页记录的脚本耗时，包含调用浏览器时的等待。程序增量来自相邻两次绘制，不能直接换算成编译时间。</p>
 <div class="box" tabindex="0"><table><thead><tr><th>结束 s</th><th>间隔 ms</th><th>导览 %</th><th>动作 s</th><th>回调 ms</th><th>在途数</th><th>程序增量</th><th>内存回收</th><th>重叠 ms</th></tr></thead><tbody>${v.detail.slice(0,18).map(show).join('')}</tbody></table></div>
 <p>表中列出最长的 ${Math.min(18,v.detail.length)} 帧。每行取主线程与该间隔重叠最多的一次内存回收，MajorGC 为大范围回收，MinorGC 为新生代回收。只纳入追踪中记录到的完整事件，最短 0.5 毫秒。不能将嵌套或并行耗时相加。</p></article>
 <article><h2>复拍最慢一帧</h2><a href="slow.png"><img src="slow.png" alt="最长绘制间隔对应的实机复拍图"></a>
 <p>在途数包括本帧和还未确认提交完毕的帧。记录的是轮询上界，不能直接当作 GPU 耗时。先换方向复走，再复测同一动作。若间隔与内存回收重合，查启动时临时数组的存活期和每帧新增的分配。用未追踪的完整路线检查修改效果。</p>
 <p><a href="frames.csv">所有帧</a>　<a href="trace.json">时间线、方法与设备</a></p></article></main></html>`
}
export async function traceFrame(j,opt){
 assert(Object.keys(opt).every(x=>['trace','only','level','repeat'].includes(x)),'pace --trace --level lite|performance|high --only day|night [--repeat ID]')
 const quality=opt.level,section=opt.only
 assert(['lite','performance','high'].includes(quality)&&['day','night'].includes(section),'provide one level and one time of day')
 const c=getProject(j)
 assert(c.style==='quay'&&c.output.seconds>0,'this diagnostic uses the waterfront timeline')
 const hour=section==='day'?12:20.5,uncapped=quality==='lite',seconds=c.output.seconds
 const pageFile=await build(j)
 const key={web:sha(pageFile),quality,hour,uncapped,seconds,repeat:opt.repeat??null,script:sha(import.meta.filename),
   driver:sha(join(kit,'lib/browser.mjs')),clock:sha(join(kit,'lib/benchmark.mjs'))}
 const receipt=await stage(j,'pace-trace-'+quality+'-'+section,key,async dir=>{
   const started=now()
   const data=await launch(dir,b=>driver(b,pageFile,async(page,meta)=>{
     const {canvas,gpu,pixelRatio}=meta.initial
     assert.deepEqual(canvas,[1920,1080])
     assert(meta.offline&&pixelRatio===1&&gpu.includes('4060 Laptop'),'diagnose on the target device')
     await page.bringToFront()
     const result=await measure(page,{quality,hour,seconds})
     const point=result.detail[0]
     await snap(page,join(dir,'slow.png'),{quality,hour,locked:true,time:point.sim,tour:point.u*seconds})
     assert(!meta.net.length&&!meta.errors.length)
     return {...result,version:meta.version,gpu,canvas,offline:true,coldMs:meta.coldMs}
   },{lite:uncapped}),{uncapped})
   const {rows,...summary}=data
   const cols='elapsed_s,frame_ms,route_u,draws,triangles,textures,geometries,heap_bytes,reserved,sim_s,frame,raf_ms,fence_completion_poll_upper_ms,in_flight,main_draws,main_triangles,shadow_draws,shadow_triangles,reflection_draws,reflection_triangles,pre_draws,pre_triangles,callback_ms,program_count_delta,callbacks'
   const file=write(join(dir,'frames.csv'),cols+'\n'+rows.map(r=>r.join(',')).join('\n')+'\n')
   const report={...key,started,finished:now(),...summary,frames:rows.length,csv:sha(file),image:sha(join(dir,'slow.png')),
      method:'Diagnostic only. 12 s warm-up followed by a full 60 s camera replay. Timestamps in milliseconds relative to start unless explicitly given in seconds. Heap readings before warm-up and after tracing are byte counts. Recorded GC events >=0.5 ms may be nested. The overlap is the longest intersection with a main-thread MajorGC or MinorGC. The interval includes script and browser delays. No display or causal claims.'}
   const brief={web:key.web,focus:report.focus,aligned:report.aligned,missed:report.missed,peak:report.detail[0].ms,
     over50:report.detail.filter(x=>x.ms>50).length,overlap:report.detail[0].longestGCOverlapMs}
   return {outputs:[file,join(dir,'slow.png'),json(join(dir,'trace.json'),report),write(join(dir,'trace.html'),reader(report))],report:brief}
 })
 console.log('单段诊断 · '+receipt.dir+'/trace.html')
 return receipt
}