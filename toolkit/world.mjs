#!/usr/bin/env node
import process from 'node:process'
import assert from 'node:assert/strict'
import path from 'node:path'
import {create,runTask,params,stepDir,join,obj,kit,rel,root,sha,publicSpec,now,workspace,json,exists,version,read,safeName} from './lib/job.mjs'

const help=`World · local production   ${publicSpec()}
从 toolkit 运行。<run> 表示 new 输出的项目短名/12位运行号。
  node world.mjs doctor [<run>]
  node world.mjs new <slug> --style blank|rain|lamp|quay|relay --seed 42
  node world.mjs audit --foss <run>
  node world.mjs bake <run> [--asset scene|actor|light|relief]
  node world.mjs adopt <run> --asset scene|actor
  node world.mjs build <run> [--variant raw|world|unbatched|uncascaded|lod|meshopt|ktx2|ktx2-color|ktx2-normal|ktx2-orm|resize|quantize|reduce]
  node world.mjs preview <run> [--seconds 300]
  node world.mjs edit <run> [--exposure 1.15] [--hour 6.5] [--sun 2.8] [--wet 0.95]
  node world.mjs review <run> [--full] [--gray] [--stills] [--shot hero] [--cycles]
  node world.mjs roam <run> --views <JSON双机位数组>
  node world.mjs compare <run> --shot hero [--bypass meshopt] [--time 8] [--roi x,y,w,h]
  node world.mjs benchmark <run> [--quick] [--only routes|day|night|clock] [--level high|performance]
  node world.mjs render <run> [--seconds 4] [--interrupt-after 12]
  node world.mjs resume <run>
  node world.mjs deliver <run> --version v1.0.0 [--proof-only]
  node world.mjs variants <run> [--only all|codecs|geometry|lod|meshopt|ktx2-normal]
  node world.mjs check <run> [--faults] [--sequence] [--manual]
  node world.mjs archive <run> --dry-run --version v1.0.0
  node world.mjs finalize <run> --approved v1.0.0
  node world.mjs restore <slug> --version v1.0.0 [--pin 主提交ID]
  node world.mjs status <run>
  node world.mjs catalog [--refresh]
  node world.mjs package
定稿与公开范围需由用户明确指定。常规构建、审片、交付均不会推送。`
const [op,...rest]=process.argv.slice(2)
const args=[],opts=Object.create(null)
const switches=new Set(['foss','full','gray','cycles','stills','no-cycles','dry-run','quick','faults','manual','sequence','proof-only','preview','headed','no-write','all','refresh'])
const values=new Set(['asset','style','seed','version','level','only','approved','time','hour','exposure','shot','sun','wet','seconds','interrupt-after','variant','camera','views','bypass','roi','pin','repeat','note','release'])
for(let i=0;i<rest.length;i++){
 const s=rest[i]
 if(!s.startsWith('--'))args.push(s)
 else{
  const name=s.slice(2)
  if(!(switches.has(name)||values.has(name))||opts[name]!==undefined)throw Error('unknown or duplicate option '+s)
  if(switches.has(name))opts[name]=true
  else{const val=rest[++i];assert(val&&!val.startsWith('--'),'missing value '+s);opts[name]=val}
 }
}
const target=args[0]
async function execute(j,name,o){
 const {beforeLoad}=await import('./lib/audit.mjs');beforeLoad()
 const {build,bake}=await import('./lib/build.mjs')
 switch(name){
 case 'doctor':{
   const {hostFacts,productionAudit}=await import('./lib/audit.mjs'),{checkGPU}=await import('./lib/browser.mjs')
   const d=workspace(j,'doctor')
   productionAudit({style:'blank'})
   const data={...hostFacts(),...(await checkGPU(d)),toolkit:publicSpec()}
   json(join(d,'device.json'),data)
   console.log(JSON.stringify({run:j.tag,...data},null,2));break
 }
 case 'audit':assert(o.foss,'use audit --foss <run>');return (await import('./lib/audit.mjs')).auditRun(j)
 case 'adopt':return (await import('./lib/release.mjs')).adopt(j,o.asset)
 case 'bake':return bake(j,o)
 case 'build':return build(j,o)
 case 'edit':return (await import('./lib/project.mjs')).adjust(j,o)
 case 'preview':{
    const file=await build(j,o),{serve}=await import('./lib/browser.mjs')
    const srv=await serve(path.dirname(file))
    console.log(srv.url+'index.html  ·  Ctrl+C 停止，仅本机可访问')
    await new Promise(resolve=>{
       const done=()=>{if(timer)clearTimeout(timer);srv.close();resolve()}
       const timer=o.seconds?setTimeout(done,Math.max(1,Number(o.seconds))*1000):null
       process.once('SIGINT',done);process.once('SIGTERM',done)
    })
    break
 }
 case 'review':case 'deliver':case 'compare':case 'roam':return (await import('./lib/review.mjs'))[name](j,o)
 case 'benchmark':return (await import('./lib/benchmark.mjs')).benchmark(j,o)
 case 'render':return (await import('./lib/movie.mjs')).movie(j,await build(j),o)
 case 'variants':return (await import('./lib/variants.mjs')).variants(j,o)
 case 'check':return (await import('./lib/checks.mjs')).check(j,o)
 case 'resume':{
   let next=j.prior?.op||'build'
   if(['publish','continue','archive','finalize','clean','restore'].includes(next))throw Error('Use the explicit release or restore command again after checking state.')
   if(!['bake','build','review','deliver','render','compare','roam','benchmark','check','variants'].includes(next))next='build'
   const more={...j.prior?.options,...o}
   delete more['interrupt-after']
   j.data.pending={op:next,options:more,start:now()}
   console.log('resume '+next+' · changed '+j.changes.length)
   return execute(j,next,more)
 }
 case 'archive':assert(o['dry-run'],'only dry-run allowed; finalize requires approval')
   return (await import('./lib/release.mjs')).preflight(j,version(o.version))
 case 'publish':case 'continue':return (await import('./lib/release.mjs')).publish(j,version(o.approved))
 default:throw Error('unsupported command '+name)
 }
}
async function main(){
 assert(args.length<=1,'expected one project or run ID')
 if(!op||['help','--help','-h'].includes(op))return console.log(help)
 if(op==='new')return (await import('./lib/project.mjs')).newProject(target,opts)
 if(['package','restore','finalize'].includes(op))(await import('./lib/audit.mjs')).beforeLoad()
 if(op==='catalog'){
   assert(!target&&Object.keys(opts).every(k=>k==='refresh'),'catalog takes only --refresh')
   return (await import('./lib/audit.mjs')).catalog(!!opts.refresh)
 }
 if(op==='package')return (await import('./lib/package.mjs')).distribute(opts)
 if(op==='restore')return (await import('./lib/release.mjs')).restore(target,version(opts.version),opts)
 if(op==='finalize')return (await import('./lib/release.mjs')).finalize(target,version(opts.approved))
 if(op==='status'){
    const {open}=await import('./lib/job.mjs'),j=open(target)
    console.log(JSON.stringify({id:j.tag,status:j.data.status,last:j.data.events.at(-1),steps:Object.fromEntries(Object.entries(j.data.steps).map(([k,x])=>[k,[x.key.slice(0,12),x.dir]])),finished:j.data.finished?.folder},null,2));return
 }
 let tag=target
 if(!tag&&op==='doctor')tag=create('device-check')
 return runTask(tag,op,opts,j=>execute(j,op,opts))
}
try{await main()}catch(e){
 const message=String(e?.message||e).replaceAll(process.env.USERPROFILE||'<none>','<home>').replace(/https?:\/\/[^/\s]*@/g,'<redacted-origin>/')
 console.error('World · '+message)
 if(process.env.WORLD_DIAGNOSTICS==='1')console.error(e.stack?.split('\n').slice(-5).join('\n'))
 process.exitCode=1
}
