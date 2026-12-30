import {withCells} from './cells.mjs'
import {lettering} from './lettering.mjs'
import {staticGlue} from './basis-wrapper.mjs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {build as compile} from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {kit,runtime,join,read,sig,sha,hash,obj,json,write,rel,safe,safeName,exists,walk,entries,stepDir,workspace,stage,toolEnvironment,logged,executable,copy,mkdir} from './job.mjs'
import {processGLB,alternative} from './gltf.mjs'
import {productionAudit,releaseCredits,needed,materialFile,typeface} from './audit.mjs'
import {examine} from '../view/program.mjs'
import {lanes,pageBytes,pageText,lightingLanes} from '../view/lanes.mjs'
import {getProject} from './project.mjs'
function viewFiles(style){
 const base=join(kit,'view'),files=new Map()
 function visit(f){
    if(files.has(f))return
    const file=join(base,safeName(f))
    files.set(f,sha(file))
    if(f.endsWith('.ts')||f.endsWith('.mjs')){
      const imports=read(file).matchAll(/(?:from\s*|import\s*)['"]\.\/([^'"]+)['"]/g)
      for(const [,k]of imports)visit(/\.(mjs|ts)$/.test(k)?k:k+'.ts')
    }
 }
 for(const f of [style+'.ts','play.ts','player.html'])visit(f)
 return Object.fromEntries(files)
}
function packed(p,frames=0){
 const source=fs.readFileSync(p)
 const arranged=frames?lightingLanes(source,frames):source
 const text=pageText(gzipSync(arranged,{level:9}))
 const decoded=gunzipSync(pageBytes(text))
 assert.equal(hash(frames?lightingLanes(decoded,frames,true):decoded),hash(source),'binary failed to round-trip')
 return text
}
function packModel(file){
 const source=fs.readFileSync(file)
 const filtered=lanes(source)
 const encoded=gzipSync(filtered,{level:8})
 // Every production build verifies the exact inverse, also for optional
 // codecs with extension buffer views. The GLB stored in the project is unmodified.
 const text=pageText(encoded)
 assert.equal(hash(lanes(gunzipSync(pageBytes(text)),true)),sha(file),'GLB byte layout failed to round-trip')
 return text
}
function raw(source){
 const s=pageText(source)
 assert.equal(hash(pageBytes(s)),hash(source),'font failed to round-trip')
 return s
}
export const py=n=>join(kit,'blender',n+'.py')
export async function blender(dir,script,args={},name=script){
 const job=json(join(dir,name+'.json.job'),{...args,runtime,output:dir})
 const env=toolEnvironment(join(dir,'tmp'))
 // A private Python startup directory, scoped to this Blender process.
 if(process.platform==='win32')env.PYTHONPATH=join(kit,'blender','host')
 await logged(executable('blender'),['-b','--factory-startup','--disable-autoexec','--offline-mode',...(['stage','keeper','bake_actor'].includes(script)?['--threads','1']:[]),'--python-use-system-env','--python-exit-code','3','--python',py(script),'--',job],join(dir,name+'.log'),env,env.TMP)
}
export const files=(dir,...names)=>names.map(n=>join(dir,n))
function bundleOutputs(d,items){return {outputs:files(d,...items)}}
const signatureOf=(...files)=>files.map(f=>sha(f))
export function sourceAssets(j){
 const list=obj(join(j.project,'assets.json'))
 const dir=join(j.project,'assets')
 for(const item of list){
   const p=safe(dir,join(dir,safeName(item.path)))
   assert(item.public===true&&exists(p)&&sha(p)===item.sha256&&item.bytes===fs.statSync(p).size,'missing, private or changed source')
 }
 assert(walk(dir).length===list.length,'unregistered input asset')
 return list
}
export async function bake(j,opt={}){
 const config=getProject(j)
 const {geometry,palette,seed,surfaces,style,cast}=config
 const model={geometry,palette,seed,surfaces}
 const sources=sourceAssets(j)
 const tool=sig(obj(join(kit,'tools.lock.json')).blender)
 const audit=productionAudit(config)
 const materials=audit.materials.filter(i=>!i.name.startsWith('people/')).map(x=>x.sha256)
 const recipe=join(j.project,'model.py'),actorPath=join(j.project,'choreography.json')
 const asset=key=>{
  if(!config[key])return
  const f=sources.find(x=>x.path===config[key]);assert(f,'undeclared editable file')
  return join(j.project,'assets',f.path)
 }
 const source=asset('modelSource')
 let relief
 if(config.relief&&(!opt.asset||['scene','light','relief'].includes(opt.asset))){
   const items=await stage(j,'relief',{settings:config.relief,tool,script:signatureOf(py('relief'),py('portable'))},async d=>{
     await blender(d,'relief',{settings:config.relief})
     const channels=['base','normal','orm','roughness','metal','occlusion','mask','relief']
     return {...bundleOutputs(d,['metal.blend','projection.json',...channels.map(n=>n+'.png')]),report:obj(join(d,'projection.json'))}
   })
   relief=join(j.at(items.dir),'metal.blend')
 }
 if(!opt.asset||opt.asset==='scene'||opt.asset==='light')await stage(j,'scene',{exportThreads:1,model,tool,materials,relief:relief&&sha(relief),source:source&&sha(source),scripts:signatureOf(py('stage'),py('portable'),py('tangent'),py('surfaces'),recipe)},async d=>{
   if(source)copy(source,join(d,'scene.blend'))
   else await blender(d,'stage',{model,recipe,relief,compressed:style==='relay',masterOnly:true},'model')
   // A fresh load avoids tessellation and tangent differences from the in-memory scene.
   await blender(d,'stage',{model,source:join(d,'scene.blend')})
   return {...bundleOutputs(d,['raw.glb','exporter.glb','scene.blend','blender.json']),report:obj(join(d,'blender.json'))}
 })
 if(!opt.asset||opt.asset==='scene')await mesh(j,'scene',false)
 if(cast&&(!opt.asset||opt.asset==='actor')){
   const actorSource=asset('actorSource')
   await stage(j,'performer',{exportThreads:1,tool,source:actorSource&&sha(actorSource),body:audit.materials.filter(x=>x.name.startsWith('people/')).map(x=>x.sha256),recipe:signatureOf(actorPath,py('portable'),py('keeper'),py('motion'),py('bake_actor'))},async d=>{
     await blender(d,'keeper',{choreography:actorPath,metadataOnly:!!actorSource})
     if(actorSource)copy(actorSource,join(d,'keeper.blend'))
     await blender(d,'bake_actor',{adopted:!!actorSource})
     return {...bundleOutputs(d,['raw.glb','keeper.blend','motion.json','fit.json','actor.json']),report:obj(join(d,'actor.json'))}
   })
   await mesh(j,'performer',true)
 }
 if(config.bounce&&(!opt.asset||opt.asset==='light')){
   const source=join(stepDir(j,'scene'),'scene.blend')
   await stage(j,'indirect',{source:sha(source),tool,lights:config.bounce,sun:config.light.power,script:sha(py('transfer'))},async d=>{
     await blender(d,'transfer',{source,config:config.bounce,power:config.light.power})
     return {...bundleOutputs(d,['field.bin','transfer.json']),report:obj(join(d,'transfer.json'))}
   })
 }
 if(opt.asset)assert(['scene','light','actor','relief'].includes(opt.asset),'unknown asset')
 return config
}
async function mesh(j,name,actor){
 const f=join(stepDir(j,name),'raw.glb')
 const expected=actor?{seconds:obj(join(stepDir(j,name),'motion.json')).seconds,expressionMeshes:obj(join(stepDir(j,name),'actor.json')).expressionMeshes||null}:null
 return stage(j,actor?'skin':'geometry',{expected,source:sha(f),code:sha(join(kit,'lib/gltf.mjs')),lock:sha(join(kit,'package-lock.json'))},async d=>{
   copy(f,join(d,'raw.glb'))
   const report=await processGLB(d,actor,expected)
   console.log(JSON.stringify(report).slice(0,480))
   return {...bundleOutputs(d,['world.glb','dedup.glb','mapping.json','raw.validation.json','world.validation.json']),report}
 })
}
export async function webBundle(j,config,mode='world',options={}){
 const style=config.style
 const rawFile=join(stepDir(j,'scene'),'raw.glb'),keep=join(stepDir(j,'geometry'),'world.glb')
 let mesh=mode==='raw'?rawFile:keep
 const basis=/^ktx2(-color|-normal|-orm)?$/.test(mode)
 let expectMaps=0
 if(basis){
   const group=mode.split('-')[1]||'all'
   const c=await stage(j,'option-'+mode,{source:sha(mesh),code:sha(join(kit,'lib/uastc.mjs')),encoder:sha(executable('basisu'))},async d=>{
      const to=join(d,'candidate.glb')
      const {uastc}=await import('./uastc.mjs')
      const report=await uastc(mesh,to,group)
      return {outputs:[to,json(join(d,'channels.json'),report)],report}
   })
   expectMaps=c.report.textures.length
   mesh=j.at(c.outputs[0].path)
 }
 if(['meshopt','reduce','quantize','resize'].includes(mode)){
   const c=await stage(j,'option-'+mode,{source:sha(mesh),code:sha(join(kit,'lib/gltf.mjs'))},async d=>{
     const to=join(d,'candidate.glb')
     const report=await alternative(mesh,to,mode)
     return {outputs:[to],report}
   })
   mesh=j.at(c.outputs[0].path)
 }
 const stylePath=join(kit,'view',style+'.ts')
 const landscape=needed(config).find(a=>a.name.endsWith('.hdr'))
 const hdr=landscape?materialFile(landscape):null
 const actor=config.cast?join(stepDir(j,mode==='raw'?'performer':'skin'),mode==='raw'?'raw.glb':'world.glb'):null
 const motion=config.cast?join(stepDir(j,'performer'),'motion.json'):null
 const field=config.bounce?join(stepDir(j,'indirect'),'field.bin'):null
 const story=options.program||obj(join(j.project,'story.json'))
 examine(config,story)
 const scripts=viewFiles(style)
 const originals=Object.keys(scripts).map(n=>read(join(kit,'view',n))).join('\n')
 const font=lettering(fs.readFileSync(join(runtime,typeface().file)),
   [originals,JSON.stringify({config,story}),releaseCredits({...config,basis,decoder:mode==='meshopt'})].join('\n'),
   {full:config.output.fullFont===true})
 const credits=releaseCredits({...config,basis,decoder:mode==='meshopt'},font.report)
 const inputs={config,mode,story,scene:sha(mesh),actor:actor&&sha(actor),motion:motion&&sha(motion),hdr:hdr&&sha(hdr),field:field&&sha(field),scripts,cells:style==='quay'?sha(join(kit,'lib/cells.mjs')):undefined,font:font.report,lettering:sha(join(kit,'lib/lettering.mjs')),lock:sha(join(kit,'package-lock.json')),pipeline:sha(join(kit,'lib/build.mjs')),glue:basis?sha(join(kit,'lib/basis-wrapper.mjs')):undefined,notice:hash(credits)}
 const web=await stage(j,(options.program?'rehearsal-':'web-')+mode,inputs,async d=>{
   const target=mkdir(join(d,'web'))
   const embedded={name:'world-local-basis',enforce:'pre',transform(src,id){
     if(style==='quay'&&id.replaceAll('\\','/').endsWith('/three/build/three.module.js'))return withCells(src)
     if(!id.replaceAll('\\','/').endsWith('/loaders/KTX2Loader.js'))return
     if(!basis)return 'export class KTX2Loader{}'
     // Keep all transcoder bytes local in the same page. Paths are known to this Three.js release.
     return src.replace(/new URL\( '\.\.\/libs\/basis\/(basis_transcoder\.(?:js|wasm))', import\.meta\.url \)\.toString\(\)/g,(_,file)=>{
       const data=(file.endsWith('.js')?staticGlue:p=>fs.readFileSync(p).toString('base64'))(join(kit,'node_modules/three/examples/jsm/libs/basis',file))
       return JSON.stringify('data:'+(file.endsWith('.js')?'text/javascript':'application/wasm')+';base64,'+data)
     })
   }}
   const result=await compile({configFile:false,plugins:[embedded],root:kit,cacheDir:join(d,'cache'),publicDir:false,logLevel:'warn',
    resolve:{alias:{'@style':stylePath}},
    define:{__USE_KTX__:JSON.stringify(basis),__USE_MESHOPT__:JSON.stringify(mode==='meshopt'),__CANDIDATE__:JSON.stringify(mode)},
    build:{target:'es2022',minify:'oxc',sourcemap:false,write:false,emptyOutDir:false,
     lib:{entry:join(kit,'view/play.ts'),formats:['iife'],name:'QuayPlayer'},
     rolldownOptions:{output:{codeSplitting:false}}}})
   const chunks=(Array.isArray(result)?result.flatMap(b=>b.output):result.output).filter(f=>f.type==='chunk')
   assert(chunks.length===1,'expected one local runtime')
   const js=chunks[0].code
   const payload={font:raw(font.bytes),config,story,expectMaps,fallback:basis||mode==='meshopt'?packModel(keep):undefined,world:packModel(mesh),sky:hdr?packed(hdr):undefined,actor:actor?packModel(actor):undefined,motion:motion?packed(motion):undefined,
     field:field?packed(field,config.bounce.states.length):undefined,transfer:field?obj(join(stepDir(j,'indirect'),'transfer.json')):undefined,credits}
   const shell=read(join(kit,'view/player.html'))
   const txt=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
   const page=shell.replace('@@NAME@@',()=>txt(config.title)).replace('@@INPUT@@',()=>JSON.stringify(payload).replaceAll('<','\\u003c')).replace('@@SCRIPT@@',()=>js.replace(/<\/script/gi,'<\\/script'))
   const html=write(join(target,'index.html'),page),notice=write(join(target,'THIRD_PARTY.txt'),credits)
   const bytes=Buffer.byteLength(page)
   assert(mode!=='world'||bytes<config.resourceBudget.packageMiB*1048576,'page over budget '+bytes+' / '+config.resourceBudget.packageMiB+' MiB')
   return {outputs:[html,notice],report:{bytes,mode,font:font.report,build:'self-contained',base:'relative',components:chunks[0].moduleIds?.map(n=>n.split('node_modules/').at(-1)).filter(n=>!n.includes(':')&&!n.startsWith('/'))?.length}}
 })
 return join(j.at(web.dir),'web','index.html')
}
export async function build(j,opt={}){
 const config=await bake(j)
 const mode=opt.variant||'world'
 assert(['raw','world','ktx2','ktx2-color','ktx2-normal','ktx2-orm','meshopt','reduce','quantize','resize','unbatched','uncascaded','lod'].includes(mode))
 const index=await webBundle(j,config,mode,opt)
 console.log('web '+rel(j.dir,index))
 return index
}
