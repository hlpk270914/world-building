import assert from 'node:assert/strict'

// Normal file: page, as shipped, driven with real keyboard and pointer input.
// An interval is between two presentation callbacks with a new draw.
// This is not input-to-photon latency. Input dispatch is asynchronous.
export async function hands(page,quality,seconds=24,{fixedDrag=false}={}) {
 assert.equal(typeof fixedDrag,'boolean')
 assert(['high','performance','lite'].includes(quality))
 assert(Number.isFinite(seconds)&&seconds>=24&&seconds<=120)
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 await page.bringToFront()
 await page.keyboard.press('r')
 await page.waitForFunction(()=>window.__world.stats().mode==='view')
 const initial=await page.evaluate(()=>window.__world.stats())
 assert(!initial.manual)
 assert((quality==='lite')===(initial.quality==='lite'),'Use a new page for a change of renderer')
 const startSwitch=performance.now()
 if(initial.quality!==quality)await page.locator('#quality').click()
 await page.waitForFunction(q=>{const s=window.__world.stats();return !s.switching&&s.quality===q},quality,{timeout:180000})
 const switchMs=initial.quality===quality?null:performance.now()-startSwitch
 if(!(await page.evaluate(()=>window.__world.stats().locked)))await page.keyboard.press('l')
 const start=await page.evaluate(()=>{
  const s=window.__world.stats()
  return {url:(['','#high','#lite','#standard'].includes(location.hash))&&location.protocol==='file:',mode:location.hash||'automatic',locked:s.locked,manual:s.manual,gpu:s.gpu,canvas:s.canvas,view:s.cam,visible:!document.hidden}
 })
 assert(start.url&&start.visible&&!start.manual&&start.locked)
 assert.deepEqual(start.canvas,[1920,1080])
 const canvas=page.locator('#stage canvas')
 const bb=await canvas.boundingBox()
 assert(bb&&bb.width>=1919&&bb.height>=1079)
 await wait(3600)
 await page.evaluate(()=>{
   const a=window.__world
   if(window.__capture)throw Error('another capture')
   const s=a.stats(),begin=performance.now(),marks=[],rows=[],long=[]
   const when=performance.timeOrigin+begin
   let prev=begin,frame=s.frame,lastSim=s.sim,last=null,gaps=0,hidden=false
   const sample=()=>{
     let t=performance.now()
     const p=a.stats()
     if(p.frame!==frame) {
       const changed=p.frame-frame
       if(changed!==1)gaps++
       frame=p.frame
       const dt=t-prev
       const [eye,look,fov]=p.cam
       rows.push([+(t-begin).toFixed(4),+dt.toFixed(4),p.frame,+p.sim.toFixed(5),...eye.map(k=>+k.toFixed(6)),...look.map(k=>+k.toFixed(6)),fov,p.calls,p.triangles,p.mode,p.style?.guard?.tests??null])
       prev=t;lastSim=p.sim
     }
     if(document.hidden)hidden=true
     last=requestAnimationFrame(sample)
   }
   const mark=e=>{
     if(!e.isTrusted)return
     if(e.type==='pointermove'&&!e.buttons)return
     const at=performance.now()-begin
     marks.push([+at.toFixed(4),e.type,e.code??null,e.clientX??null,e.clientY??null,e.deltaY??null,frame-s.frame])
   }
   const kinds=['keydown','keyup','pointerdown','pointermove','pointerup','wheel']
   for(let k of kinds)window.addEventListener(k,mark,{capture:true,passive:true})
   const observer='PerformanceObserver'in window&&PerformanceObserver.supportedEntryTypes.includes('longtask')?
    new PerformanceObserver(list=>{for(let e of list.getEntries())if(e.startTime>=begin)long.push([e.startTime-begin,e.duration])}):null
   observer?.observe({type:'longtask'})
   window.__capture=()=>{
     cancelAnimationFrame(last)
     for(let k of kinds)window.removeEventListener(k,mark,true)
     observer?.disconnect()
     delete window.__capture
     const s=a.stats()
     return {when,hidden,gaps,rows,marks,long:observer?long:null,end:{quality:s.quality,mode:s.mode,cam:s.cam,sim:lastSim,textures:s.textures,geometries:s.geometries,programs:s.programs,guard:s.style?.guard}}
   }
   last=requestAnimationFrame(sample)
 })
 const begin=performance.now(),plan=[]
 const at=async (ms,key,fn)=>{
   const t=begin+ms
   if(performance.now()<t)await wait(Math.max(0,t-performance.now()))
   plan.push([key,ms,+(performance.now()-begin).toFixed(3)])
   if(fn)await fn()
 }
 const press=(ms,key,on)=>at(ms,(on?'+':'-')+key,()=>on?page.keyboard.down(key):page.keyboard.up(key))
 const sweep=async (ms,x,y,dx,dy,duration=1400)=>{
   await at(ms,'turn',async()=>{
     await page.mouse.move(x,y)
     await page.mouse.down()
   })
   let progress=0,last=0
   do {
     const time=performance.now()-begin-ms
     let i=Math.max(last+1,Math.ceil(60*time/duration))
     if(last===0)i=1
     // Optional matched input. Both runs receive the same twelve samples
     // per held drag, even if dispatch falls behind the planned clock.
     if(fixedDrag)i=last+5
     last=i;progress=Math.min(1,i/60)
     const u=progress*progress*(3-2*progress)
     const px=Math.round(x+u*dx),py=Math.round(y+u*dy)
     await at(ms+duration*progress,'pointer',()=>page.mouse.move(px,py))
     if(fixedDrag)plan.at(-1).push(px,py)
   }while(progress<1)
   await page.mouse.up()
 }
 await press(200,'w',true)
 await press(1390,'q',true)
 await press(1790,'q',false)
 await press(2650,'w',false)
 await sweep(3000,886,483,158,34,720)
 await press(4040,'a',true)
 await press(5500,'a',false)
 await sweep(5810,1480,486,-806,11)
 await press(7440,'d',true)
 await press(8690,'d',false)
 await sweep(9030,510,515,818,-12)
 await press(10600,'s',true)
 await press(11300,'s',false)
 await press(11550,'d',true)
 await press(13250,'d',false)
 await sweep(13620,1360,418,-746,52,950)
 await at(15080,'zoom close',()=>page.mouse.wheel(0,-260))
 await at(15760,'zoom out',()=>page.mouse.wheel(0,260))
 await sweep(16240,530,554,762,-103,940)
 await press(17650,'w',true)
 await press(18520,'w',false)
 await at(19070,'window',()=>page.keyboard.press('f'))
 await at(20170,'guide',()=>page.locator('#tour').click())
 await at(seconds*1000,'finish')
 const report=await page.evaluate(()=>window.__capture())
 const {rows,marks}=report
 assert(!report.hidden&&rows.length>30&&marks.filter(m=>m[1]==='pointermove').length>=12)
 assert(marks.some(r=>r[2]==='KeyW')&&marks.some(r=>r[1]==='wheel'))
 assert(rows.some(r=>r[13]==='free')&&rows.some(r=>r[13]==='tour'))
 assert(report.end.quality===quality)
 const stats=raw=>{
   assert(raw.length>3)
   const dt=raw.map(v=>v[1]).sort((a,b)=>a-b),sum=dt.reduce((x,v)=>x+v,0),rank=p=>dt[Math.ceil(dt.length*p)-1]
   return {n:raw.length,seconds:sum/1000,fps:1000*dt.length/sum,median:rank(.5),p95:rank(.95),p99:rank(.99),max:dt.at(-1),over33:dt.filter(a=>a>33.4).length,over50:dt.filter(a=>a>50).length,over100:dt.filter(a=>a>100).length}
 }
 const phases=[0,3000,5800,9000,10600,13600,17600,20100,1e9]
 const summary=stats(rows),segments=phases.slice(0,-1).map((from,i)=>{
   const span=rows.filter(r=>r[0]>=from&&r[0]<phases[i+1])
   return {from,to:i+2===phases.length?rows.at(-1)[0]:phases[i+1],sample:span.length,stats:span.length>3?stats(span):null}
 })
 assert(summary.seconds>=seconds-.65)
 const reach=Math.max(...rows.map(r=>Math.hypot(...start.view[0].map((q,k)=>q-r[4+k]))))
 assert(reach>.75)
 return {quality,switchMs,start,summary,segments,plan,reach,slow:rows.slice().sort((a,b)=>b[1]-a[1]).slice(0,12),...report}
}
