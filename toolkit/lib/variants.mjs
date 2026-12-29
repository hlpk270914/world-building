// Same-phase, full-resolution A/B comparisons. No optimisation is
// promoted into the default build by this diagnostic command.
import assert from 'node:assert/strict'
import {sha,stat,rel,workspace,join,json,stepDir,now,checkpoint} from './job.mjs'
import {build,webBundle} from './build.mjs'
import {launch,driver,pixels,snap} from './browser.mjs'
import {fixed} from './review.mjs'
import {getProject} from './project.mjs'

const atlas=['ktx2-color','ktx2-normal','ktx2-orm','meshopt']
const others=['resize','reduce','quantize','unbatched','uncascaded']
const probes=[
 [[-6.43,1.766,-3.01],[3.841,3.79,11.6],67],
 [[-6.04,1.29,3.412],[4.37,3.23,11.173],49],
 [[6.391,2.25,1.495],[-8.654,3.2,.702],62],
 [[1.134,2.451,-2.945],[-2.12,3.45,11.69],69],
 [[-5.96,1.42,4.726],[-7.89,2.978,.844],32]
]
function views(c,lod){
 const sequence=Object.fromEntries(['latch','steps','bench','eye','rower'].map((k,i)=>[k,fixed(c,k,{hour:[16.75,12,20.5,16.75,20.5][i]})]))
 if(lod)for(const [i,camera]of probes.entries())sequence['pass'+i]={camera,time:7.2,hour:12,quality:'high',locked:true,active:true}
 return sequence
}
async function travel(page,cams,n){
 const laps=await page.evaluate(({cams,n})=>{
   const rows=[]
   for(let k=0;k<n;k++){
     const frames=[]
     for(const o of cams){
       const a=window.__world,s=a.set(o),z=s.style.zones
       frames.push([s.geometries,s.textures,z.coarse,z.changes,z.retiredBufferBytes,s.programs])
     }
     rows.push(frames)
   }
   return rows
 },{cams,n})
 let previous=laps[0][0]
 const first=laps[1]
 for(const row of laps)for(const [i,r]of row.entries()){
   assert(r[3]>=previous[3]&&r[4]>=previous[4])
   assert.equal(r[2],first[i][2])
   if(row!==laps[0])for(let k of [0,1,5])assert.equal(r[k],first[i][k],'resource count drift at revisit '+i)
   previous=r
 }
 const start=laps[0][0]
 assert(previous[3]-start[3]>=2*(n-1)&&previous[4]>start[4],'no disposals seen')
 return {columns:['geometries','textures','coarse','changes','retiredBufferBytes','programs'],laps}
}
export async function variants(j,opt={}){
 const c=getProject(j),which=opt.only||'all'
 assert(c.style==='quay','variants needs the quay review rig. Use compare --bypass for another project.')
 const all=[...atlas,...others,'lod']
 const modes=which==='all'?all:which==='codecs'?atlas:which==='geometry'?others:[which]
 for(const k of modes)assert(all.includes(k)||k==='ktx2','unknown variant '+k)
 const index=await build(j)
 const d=workspace(j,'variants'),cases=views(c,modes.includes('lod'))
 const report={started:now(),base:sha(index),geometry:sha(join(stepDir(j,'geometry'),'world.glb')),actor:sha(join(stepDir(j,'skin'),'world.glb')),cases,selected:modes,results:{}}
 const save=()=>json(join(d,'matrix.json'),report)
 const sample=async (b,k,file,noDecoder=false)=>{
    const id=k+(noDecoder?'-fallback':'')
    console.log('measure '+id)
    const findings=await driver(b,file,async(p,m)=>{
      const decoding=m.initial.decoding
      assert(m.offline&&decoding.variant===k)
      const basis=k.startsWith('ktx2')
      if(noDecoder){
        assert(decoding.fallback)
        assert.match(decoding.reason,basis?/setKTX2Loader/:/setMeshoptDecoder/)
      }else{
        assert(!decoding.fallback,decoding.reason)
        if(basis)assert(decoding.maps>0&&decoding.formats.length>0)
      }
      const r={at:m.at,gpu:m.initial.gpu,version:m.version,coldMs:m.coldMs,bytes:Number(stat(file).size),html:sha(file),decoding,offline:m.offline,net:m.net,errors:m.errors,shots:{}}
      const stress=[]
      for(const [name,o]of Object.entries(cases)){
        if(name.startsWith('pass')){
          if(k!=='world'&&k!=='lod')continue
          stress.push(o)
        }
        const png=join(d,id+'-'+name+'.png')
        const s=await snap(p,png,o)
        const view=Object.fromEntries(['cam','sim','seed','hour','canvas','quality','weather','active','pixelRatio'].map(tag=>[tag,s[tag]]))
        assert.deepEqual(view.canvas,[1920,1080])
        const delta=k==='world'?undefined:pixels(join(d,'world-'+name+'.png'),png)
        if(k!=='world')assert.deepEqual(view,report.results.world.shots[name].view)
        if(noDecoder)assert(delta.mae<.32&&delta.channelShareOver2<.01,'unexpected visual change on recovery')
        r.shots[name]={file:id+'-'+name+'.png',view,sha256:sha(png),delta,passes:s.passes,calls:s.calls,triangles:s.triangles,geometries:s.geometries,textures:s.textures,zones:s.style.zones}
        if(k==='world'||k==='quantize'){
           const liquid=s.style.infusion
           assert(liquid?.beads===3&&liquid.count>=500&&liquid.freeboard>.001,'cup surface missing or above rim')
           r.shots[name].liquid=liquid
           if(k==='quantize')assert.deepEqual(liquid,report.results.world.shots[name].liquid,'metric frame changed after quantization')
        }
      }
      if(modes.includes('quantize')&&(k==='world'||k==='quantize')){
        // Directly seek to peak acceleration. World-space silhouette alone
        // cannot validate a simulation reading metre-scale vertex buffers.
        const time=r.shots.eye.liquid.peakAt
        const {sim,style}=await p.evaluate(o=>window.__world.set(o),{...cases.eye,time})
        const a=style.infusion
        assert(a.peak>.001&&Math.hypot(...a.tilt)>.90*a.peak&&a.freeboard>.001,'peak infusion failed')
        r.cup={sim,surface:a,centre:style.people.bowl}
        if(k==='quantize'){
          assert.deepEqual(r.cup,report.results.world.cup,'cup did not travel in its original metric frame')
          r.precision=j.data.steps['option-quantize'].report.precision
          assert(r.precision?.metricNodes>0&&r.precision?.packedMeshes>0,'missing mesh frame audit')
        }
      }
      if(k==='lod')r.stress=await travel(p,stress,14)
      r.memory=await p.evaluate(()=>window.__world.memory())
      return r
    },{noDecoder})
    report.results[id]=findings
    save()
 }
 console.log('results '+rel(j.dir,d))
 // Stage all build checkpoints before opening the profile: Chromium
 // holds exclusive handles while running. Keep inventory checks intact.
 const alternatives=new Map()
 for(const k of modes)alternatives.set(k,await webBundle(j,c,k))
 await launch(d,async b=>{
   await sample(b,'world',index)
   for(const k of modes){
      const candidate=alternatives.get(k)
      await sample(b,k,candidate)
      if(k==='ktx2-normal'||k==='ktx2'||k==='meshopt')await sample(b,k,candidate,true)
   }
 })
 assert.equal(report.base,sha(index))
 report.ended=now()
 const receipt=save()
 j.data.variants={dir:rel(j.dir,d),receipt:sha(receipt),web:report.base,modes}
 checkpoint(j)
 console.log(JSON.stringify({dir:rel(j.dir,d),measured:Object.keys(report.results),control:report.base}))
 return report
}
