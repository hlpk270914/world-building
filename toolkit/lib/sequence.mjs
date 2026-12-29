// Offline rehearsal. The ten-shot layout is an explicit fixture, never
// carried into a new project. No clip in this pass is a competition entry.
import assert from 'node:assert/strict'
import {join,obj,kit,json,sha,rel,workspace,now} from './job.mjs'
import {launch,driver,snap} from './browser.mjs'
import {webBundle} from './build.mjs'
import {examine} from '../view/program.mjs'

export async function rehearsal(j,c){
 assert(c.style==='quay'&&c.cast&&c.output.fps===30,'The crossing exercise expects the 30 fps quay fixture.')
 const script=obj(join(kit,'templates/sequence.json'))
 const config={...c,output:{...c.output,seconds:script.photographySeconds}}
 const plan=examine(config,script),section=plan.find(x=>x.id==='crossing')
 assert.equal(plan.length,10)
 assert.equal(section.to-section.from,18)
 const d=workspace(j,'rehearsal'),index=await webBundle(j,config,'world',{program:script})
 const report={started:now(),dir:rel(j.dir,d),html:sha(index),path:plan,stills:[]}
 console.log('Rehearsal '+report.dir)
 await launch(d,b=>driver(b,index,async (page,meta)=>{
    report.browser={offline:meta.offline,cold:meta.coldMs,gpu:meta.initial.gpu,version:meta.version}
    // Run the entire programme once at wall-clock speed, with browser audio.
    await page.evaluate(()=>{const a=window.__world;a.reset();a.setPrompt(true)})
    await page.locator('#sound').click()
    await page.waitForFunction(()=>window.__world.stats().audio.state==='running')
    report.live=await page.evaluate(async duration=>{
      const a=window.__world
      a.setPrompt(false)
      a.set({time:0,tour:0,locked:false,hour:19+1/6})
      const frame=()=>new Promise(r=>requestAnimationFrame(r))
      await frame()
      const start=a.play(),cuts=[],slow=[]
      let total=0,maxStep=0,prev,before,prior=start
      for(;;){
         const t=await frame(),s=a.stats()
         const dt=t-prior
         if(slow.length<10||dt>slow.at(-1).ms){
           slow.push({ms:dt,from:prior-start,to:t-start,shot:s.sequence,photo:s.photo})
           slow.sort((a,b)=>b.ms-a.ms)
           if(slow.length>10)slow.pop()
         }
         prior=t
         if(s.sequence!==prev){
            cuts.push([s.sequence,s.photo,s.sim,s.hour,s.audio.heard])
            prev=s.sequence
         }else if(before)maxStep=Math.max(maxStep,Math.hypot(...s.cam[0].map((x,i)=>x-before[i])))
         total++;before=s.cam[0]
         if(s.photo>=duration){
            a.stop()
            return {elapsed:(t-start)/1000,total,maxStep,cuts,slow,final:s}
         }
         if(t-start>1000*(duration+25))throw Error('shot clock stalled')
      }
    },config.output.seconds)
    report.live.timing=report.live.cuts.map(([id,actual],i)=>({
       id,actual,planned:plan[i]?.from??null,driftMs:plan[i]?(actual-plan[i].from)*1000:null
    }))
    json(join(d,'live.json'),report.live)
    assert.equal(report.live.cuts.length,plan.length)
    assert(report.live.elapsed>=config.output.seconds-.02&&report.live.elapsed<config.output.seconds+.3)
    for(const [i,[name,start]]of report.live.cuts.entries()){
       assert.equal(name,plan[i].id)
       assert(Math.abs(start-plan[i].from)<.25,'cut drift '+JSON.stringify(report.live.timing[i])+' — check live.json for concurrent load and long frames')
    }
    assert(report.live.final.audio.heard>0)
    // Walk the bridge again exactly once at 30 Hz. Include the cut into
    // the next shot to test the closed-open interval at its endpoint.
    const {from,to}=section,fps=c.output.fps
    const track=await page.evaluate(({from,to,fps})=>{
       const a=window.__world,rows=[]
       a.reset();a.set({time:from,tour:from,locked:true,hour:16.75})
       for(let k=0;k<(to-from)*fps;k++){
         const s=k?a.step(1,fps):a.stats()
         if(k%24===0)a.commitFrame()
         rows.push([s.sequence,s.photo,s.sim,s.cam,s.ticks,s.style.ferry])
       }
       a.commitFrame()
       return rows
    },{from,to,fps})
    json(join(d,'crossing.json'),track)
    assert.equal(track.length,540)
    let maxMove=0,maxPan=0,minEye=Infinity,maxEye=0,climb=0
    const dist=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]))
    const axis=([p,t])=>t.map((v,k)=>v-p[k])
    for(const [k,[id,photo,sim,cam,ticks]]of track.entries()){
       assert.equal(id,section.id)
       assert(Math.abs(photo-from-k/fps)<1e-7&&Math.abs(sim-photo)<1e-6)
       const [x,y,z]=cam[0]
       assert(Math.abs(x-c.geometry.bridge)<.84,'out of span')
       const dz=Math.abs(z-6.54)
       const floor=dz<=3.25?3.629-.381*(dz/3.25)**1.32:3.121-.198*Math.max(0,Math.floor((dz-3.329)/.39))
       minEye=Math.min(minEye,y-floor);maxEye=Math.max(maxEye,y-floor)
       if(k){
          const prior=track[k-1]
          maxMove=Math.max(maxMove,dist(cam[0],prior[3][0]))
          maxPan=Math.max(maxPan,dist(axis(cam),axis(prior[3])))
          climb+=dist(cam[0],prior[3][0])
          assert.equal(ticks-prior[4],2)
       }
    }
    report.crossing={frames:track.length,minEye,maxEye,climb,maxMove,maxPan}
    json(join(d,'motion.json'),report.crossing)
    assert(minEye>1.16&&maxEye<2.15&&maxMove<.067&&maxPan<.076,'bridge clearance or camera speed')
    for(const shot of plan){
       const samples=shot===section?Array.from({length:13},(_,k)=>k/13):[.08,.51,.92]
       for(const [i,f] of samples.entries()){
          const t=shot.from+(shot.to-shot.from)*f
          const path=shot.id+'-'+String(i).padStart(2,'0')+'.png'
          const state=await snap(page,join(d,path),{tour:t,time:t,locked:true,hour:16.75})
          assert.equal(state.sequence,shot.id)
          report.stills.push({path,shot:shot.id,time:t,cam:state.cam})
       }
    }
    report.reached=await page.evaluate(([from,to])=>{
       const a=window.__world
       const cuts=[a.set({time:from,tour:from}),a.set({time:to,tour:to})].map(s=>s.sequence)
       return {cuts,events:[1,8,19,21,23].map(hour=>{
           const s=a.set({hour})
           return [hour,s.activity,s.style.traffic,s.style.lights,s.style.water.impulses.length]
       })}
    },[from,to])
    assert.deepEqual(report.reached.cuts,['crossing',plan[plan.indexOf(section)+1].id])
    assert.equal(report.reached.events[2][2],2)
    assert.equal(report.reached.events[4][2],0)
    assert(report.reached.events[0][4]>15)
 }))
 json(join(d,'sequence.json'),report)
 const summary={dir:report.dir,seconds:report.live.elapsed,shots:report.live.cuts.length,stillCount:report.stills.length,...report.crossing}
 console.log(JSON.stringify(summary))
 return summary
}
