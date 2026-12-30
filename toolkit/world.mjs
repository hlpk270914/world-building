#!/usr/bin/env node
import process from 'node:process'
import assert from 'node:assert/strict'
import path from 'node:path'
import {create,runTask,params,stepDir,join,obj,kit,rel,root,sha,publicSpec,now,workspace,json,exists,version,read,safeName} from './lib/job.mjs'

const help=`World · local production   ${publicSpec()}
从 toolkit 运行。<run> 表示 new 输出的项目短名/12位运行号。
  node world.mjs doctor [<run>]
  node world.mjs space [<run>]    只读空间明细
  node world.mjs space <run> --seconds 96 [--reserve-gib 24]    按最近构建预估母版占用
  node world.mjs new <slug> --style blank|rain|lamp|quay|relay --seed 42
  node world.mjs audit --foss <run>
  node world.mjs bake <run> [--asset scene|actor|light|relief]
  node world.mjs adopt <run> --asset scene|actor [--original --sha256 <new-blend-hash>]
  node world.mjs build <run> [--variant raw|world|unbatched|uncascaded|lod|meshopt|ktx2|ktx2-color|ktx2-normal|ktx2-orm|resize|quantize|reduce]
  node world.mjs preview <run> [--seconds 300]
  node world.mjs edit <run> [--exposure 1.15] [--hour 6.5] [--sun 2.8] [--wet 0.95]
  node world.mjs review <run> [--full] [--gray] [--stills] [--shot hero] [--cycles] [--wall x,y,z,d1,d2]
  node world.mjs roam <run> --views <JSON双机位数组>
  node world.mjs compare <run> --shot hero [--bypass meshopt] [--time 8] [--roi x,y,w,h]
  node world.mjs pace <run> [--quick] [--repeat new-id] [--proof-only] [--against pace-folder]
  node world.mjs pace <run> --input [--fixed-drag] [--headed] [--repeat new-id]
  node world.mjs pace <run> --read-input latest|pace-input-目录短号   只读拖动与相机记录
  node world.mjs pace <run> --trace --only day|night --level lite|performance|high [--repeat new-id]
  node world.mjs benchmark <run> [--quick] [--only routes|day|night|clock] [--level high|performance] [--repeat new-id]
  node world.mjs benchmark <run> --only routes --level lite [--default-gpu | --uncapped] [--repeat new-id]
  node world.mjs benchmark <run> --only controls [--default-gpu] [--level high|performance|lite] [--repeat new-id]
  node world.mjs render <run> [--seconds 4] [--interrupt-after 12] [--reserve-gib N]
  node world.mjs resume <run> [--reserve-gib N]
  node world.mjs deliver <run> --version v1.0.0 [--proof-only] [--reserve-gib N]
  node world.mjs variants <run> [--only all|codecs|geometry|lod|meshopt|ktx2-normal]
  node world.mjs fingers <run> [--quick]
  node world.mjs lining <run> [--quick]
  node world.mjs buffers <run>     临水预设，独立检查两条加载路径
  node world.mjs check <run> [--faults] [--sequence] [--manual]
  node world.mjs archive <run> --dry-run --version v1.0.0
  node world.mjs finalize <run> --approved v1.0.0
  node world.mjs restore <slug> --version v1.0.0 [--pin 主提交ID]
  node world.mjs status <run>
  node world.mjs catalog [--refresh]
  node world.mjs package
  node world.mjs release-kit --dry-run   ·  只在本地演练工作流更新
定稿与公开范围需由用户明确指定。常规构建、审片、交付均不会推送。`
const [op,...rest]=process.argv.slice(2)
const args=[],opts=Object.create(null)
const switches=new Set(['original','foss','full','gray','cycles','stills','no-cycles','dry-run','quick','faults','manual','sequence','default-gpu','uncapped','input','fixed-drag','trace','proof-only','preview','headed','no-write','all','refresh'])
const values=new Set(['sha256','asset','style','seed','version','level','only','approved','time','hour','exposure','shot','sun','wet','seconds','interrupt-after','reserve-gib','variant','camera','views','bypass','wall','roi','pin','repeat','against','read-input','note','release'])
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
if(op==='buffers')assert(!Object.keys(opts).length,'buffers takes just a single run ID')
if(opts['read-input']!==undefined)assert(op==='pace'&&Object.keys(opts).length===1,'--read-input is read-only and takes no other flags')
if(opts.input)assert(op==='pace','--input requires pace')
if(opts['fixed-drag'])assert(opts.input&&!opts.trace,'--fixed-drag requires pace --input')
if(opts.trace)assert(op==='pace','--trace requires pace')
if(opts.against!==undefined)assert(op==='pace'&&/^pace-(?:quick-)?[a-f0-9]{12}$/.test(opts.against),'--against expects a local pace report folder name')
if(opts.wall!==undefined)assert(op==='review'&&opts.full&&!opts.gray,'wall requires a full colour review')
if(opts.uncapped)assert(op==='benchmark'&&opts.level==='lite'&&!opts['default-gpu']&&['day','night','routes'].includes(opts.only),'--uncapped requires a discrete-GPU lite day, night or routes measurement')
if(opts['default-gpu'])assert(op==='benchmark'&&(opts.only==='controls'||opts.level==='lite'),'default-gpu requires interactive controls or the lite route')
if(opts['reserve-gib']!==undefined){
 assert(['deliver','render','resume','space'].includes(op),'frame reserve only applies to movies or planning')
 const value=opts['reserve-gib']
 assert(/^(0|[1-9]\d*)(\.\d+)?$/.test(value)&&Number.isFinite(+value*2**30),'invalid frame reserve in GiB')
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
 case 'adopt':return (await import('./lib/release.mjs')).adopt(j,o.asset,o)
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
 case 'pace':return o.trace?(await import('./lib/profiling.mjs')).traceFrame(j,o):(await import('./lib/pacing.mjs')).pace(j,o)
 case 'benchmark':return (await import('./lib/benchmark.mjs')).benchmark(j,o)
 case 'render':return (await import('./lib/movie.mjs')).movie(j,await build(j),o)
 case 'variants':return (await import('./lib/variants.mjs')).variants(j,o)
 case 'fingers':return (await import('./lib/lining.mjs')).fingers(j,o)
 case 'lining':return (await import('./lib/lining.mjs')).lining(j,o)
 case 'buffers':{
   assert(!Object.keys(o).length,'buffers takes just a single run ID')
   const config=(await import('./lib/project.mjs')).getProject(j)
   assert(config.style==='quay'&&j.data.createdWith?.style==='quay','buffers requires a quay project')
   const index=await build(j),d=workspace(j,'buffers')
   const {checkBufferLifetime}=await import('./lib/checks.mjs')
   const report=await checkBufferLifetime(index,d)
   const file=json(join(d,'buffers.json'),report)
   // A focused replay never replaces the full check record.
   console.log(JSON.stringify({file:rel(j.dir,file),web:report.web,sha256:sha(file),shots:report.shots.length,completeCheck:false}))
   return report
 }
 case 'check':return (await import('./lib/checks.mjs')).check(j,o)
 case 'resume':{
   let next=j.prior?.op||'build'
   if(['publish','continue','archive','finalize','clean','restore'].includes(next))throw Error('Use the explicit release or restore command again after checking state.')
   if(!['bake','build','review','deliver','render','compare','roam','benchmark','pace','check','variants','fingers','lining','buffers'].includes(next))next='build'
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
// Use only the longest sealed full-rate set for the current web checkpoint.
// Different sample lengths generally overlap. Adding them would overweight
// the opening frames. Never mix a preview, a previous build or a live index.
function forecast(j,sets,free,gib){
 const web=j.data.steps?.['web-world']
 const sha256=web?.outputs.find(x=>x.path===web.dir+'/web/index.html')?.sha256
 const missing=reason=>({available:false,reason})
 if(!sha256)return missing('请先构建主版本网页，再用同版本的原生画幅片段预估。')
 const {width,height,fps,reserveGiB=0}=web.inputs.config.output
 assert([width,height,fps].every(v=>Number.isSafeInteger(v)&&v>0),'invalid output dimensions')
 const frames=Math.round(+opts.seconds*fps)
 const reserved=Math.ceil(Number(opts['reserve-gib']??reserveGiB)*2**30)
 const raw=frames*width*height*4
 assert([frames,reserved,raw].every(n=>Number.isSafeInteger(n)&&n>=0)&&frames>0,'invalid planning range')
 const meta={web:sha256,width,height,fps,seconds:+opts.seconds,frames,rawRGBABytes:raw,reservedBytes:reserved,freeBytes:free}
 const sample=sets.filter(x=>x.index===sha256&&x.width===width&&x.height===height&&x.fps===fps&&x.skip===1&&x.ready>0)
   .sort((a,b)=>b.ready-a.ready)[0]
 if(!sample)return {...meta,...missing('没有符合条件的原尺寸逐帧记录。先试渲一段并重新运行。原始 RGBA 字节数仅作参照。')}
 const sizes=[],base=sample.folder+'/'
 for(const [n,f]of Object.entries(j.data.files)){
    if(!f.dir&&n.startsWith(base)&&/^f\d{6,}\.png$/.test(n.slice(base.length)))sizes.push(f.size)
 }
 sizes.sort((a,b)=>a-b)
 const total=sizes.reduce((x,y)=>x+y,0)
 if(!total||sizes.length!==sample.ready||total!==sample.storage.storedBytes)
   return {...meta,...missing('帧数或大小与已登记摘要不一致，请先检查该项。')}
 const estimate=n=>{
   const bytes=Math.ceil(frames*n)
   assert(Number.isSafeInteger(bytes)&&Number.isSafeInteger(free-reserved-bytes),'estimate too large')
   return {bytes,GiB:gib(bytes),afterReserveBytes:free-reserved-bytes,afterReserveGiB:gib(free-reserved-bytes)}
 }
 const mean=total/sizes.length,peak=sizes.at(-1)
 return {...meta,available:true,source:sample.folder,count:sizes.length,sampleBytes:total,
    meanBytes:mean,largestBytes:peak,atMean:estimate(mean),atLargest:estimate(peak),
    basis:'只估算另写完整母版 PNG 的字节数。以最近一次主版本网页的相同尺寸与帧率为准，取已登记帧数最多的一组。按平均帧大小和样本最大帧分别外推，最大帧不保证上界。预留后余额为负表示该情形下空间不足。不扣减旧帧，不含声音、索引、编码、缓存、打包或其他进程。不会启动渲染或锁定空间。'}
}
// Inventory the last sealed checkpoints without creating a run, hashing
// gigabytes of render frames or walking any user's unregistered files.
// No entry here is a deletion candidate without a separate preflight.
async function inventory(target){
 const {reg,safe,open,stat,hash}=await import('./lib/job.mjs')
 const {default:fs}=await import('node:fs')
 const device=fs.statfsSync(root,{bigint:true})
 const free=Number(device.bavail*device.bsize),runs=[]
 const gib=n=>+(n/1073741824).toFixed(3)
 function inspect(j){
   const totals=new Map(),blobs=new Map()
   let bytes=0,duplicates=0,count=0
   const dirs=new Set(Object.values(j.data.steps||{}).map(x=>x.dir))
   for(const [file,o]of Object.entries(j.data.files)){
     if(o.dir)continue
     assert(Number.isSafeInteger(o.size)&&o.size>=0&&/^[0-9a-f]{64}$/.test(o.sha256),'malformed ledger size or digest')
     const [parent,stage]=file.split('/')
     const area=parent==='work'&&stage?stage.replace(/-[0-9a-f]{12}$/,''):parent==='project'?'project':'other'
     const group=totals.get(area)||{area,files:0,bytes:0,inCurrentStages:0}
     group.files++;group.bytes+=o.size;bytes+=o.size;count++
     if(dirs.has('work/'+stage))group.inCurrentStages+=o.size
     totals.set(area,group)
     if(blobs.has(o.sha256)){
       assert.equal(blobs.get(o.sha256),o.size,'inconsistent recorded file lengths')
       duplicates+=o.size
     }else blobs.set(o.sha256,o.size)
   }
   // Read only known atomic frame indexes within this owner's run.
   // Never enumerate browser scratch or open the frames themselves.
   const frameSets=[],samples=[]
   for(const p of new Set(Object.values(j.data.frameLedgers||{}))){
     assert(/^work\/frames-[0-9a-f]{12}$/.test(p),'invalid frame directory')
     const file=j.at(p+'/frames.json')
     if(!exists(file)||stat(file).size>8n*1024n*1024n)continue
     const body=fs.readFileSync(file),x=JSON.parse(body.toString('utf8').replace(/^\uFEFF/,''))
     if(x.schema!==2)continue
     const {storedBytes,canvasBytes}=x.storage
     assert([storedBytes,canvasBytes,x.ready,x.total].every(n=>Number.isSafeInteger(n)&&n>=0)
         &&storedBytes<=canvasBytes&&x.ready<=x.total,'invalid frame summary')
     if(opts.seconds&&j.data.files[p+'/frames.json']?.sha256===hash(body))samples.push({...x,folder:p})
     frameSets.push({directory:p,ready:x.ready,total:x.total,storedBytes,canvasBytes,
       estimateForRemaining:x.ready?Math.ceil(storedBytes*(x.total-x.ready)/x.ready):null})
   }
   const plan=opts.seconds?{plan:forecast(j,samples,free,gib)}:{}
   runs.push({run:j.tag,...plan,...(frameSets.length?{frameSets}:{}),state:j.data.status,locked:exists(j.record+'.lock'),files:count,
     bytes,GiB:gib(bytes),repeatedBytes:duplicates,largest:[...totals.values()].sort((a,b)=>b.bytes-a.bytes).slice(0,target?totals.size:4)})
 }
 if(target)inspect(open(target))
 else if(exists(reg)){
   for(const id of fs.readdirSync(safe(root,reg)).sort()){
     if(!/^[0-9a-f]{12}\.json$/.test(id))continue
     const f=safe(reg,join(reg,id))
     assert(stat(f).isFile(),'invalid ledger entry')
     const row=obj(f)
     assert.equal(row.rid+'.json',id)
     inspect(open(row.slug+'/'+row.rid))
   }
 }
 runs.sort((a,b)=>b.bytes-a.bytes)
 const registered=runs.reduce((n,u)=>n+u.bytes,0)
 console.log(JSON.stringify({at:now(),free,freeGiB:gib(free),registered,registeredGiB:gib(registered),
   basis:'可用空间取当前工作卷。其余按各任务上次登记的文件逻辑字节计，含工作目录和项目。排除安装项、成品、未登记实验区和尚未登记的文件。重复字节只在同一任务内按哈希统计。另列新版逐帧索引的最近检查点，剩余帧空间按已存 PNG 的平均值估算，不含编码与缓存。未检查可删除性。',runs},null,2))
}
async function main(){
 assert(args.length<=1,'expected one project or run ID')
 if(!op||['help','--help','-h'].includes(op))return console.log(help)
 if(op==='pace'&&opts['read-input']){
   const {readInput}=await import('./lib/response.mjs')
   console.log(JSON.stringify(readInput(target,opts['read-input']),null,2))
   return
 }
 if(op==='space'){
   if(Object.keys(opts).length){
     assert(target&&Object.keys(opts).every(k=>['seconds','reserve-gib'].includes(k))&&
       /^(0|[1-9]\d*)(\.\d+)?$/.test(opts.seconds)&&+opts.seconds>0&&Number.isSafeInteger(Math.ceil(+opts.seconds*1e6)),
       'use space <run> --seconds <positive seconds> [--reserve-gib N]')
   }
   return inventory(target)
 }
 if(op==='new')return (await import('./lib/project.mjs')).newProject(target,opts)
 if(['package','restore','finalize','release-kit'].includes(op))(await import('./lib/audit.mjs')).beforeLoad()
 if(op==='catalog'){
   assert(!target&&Object.keys(opts).every(k=>k==='refresh'),'catalog takes only --refresh')
   return (await import('./lib/audit.mjs')).catalog(!!opts.refresh)
 }
 if(op==='release-kit')return (await import('./lib/kit-release.mjs')).shipKit(target,opts)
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
