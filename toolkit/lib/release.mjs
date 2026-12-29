import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {kit,local,runtime,root,runs,finished,read,join,obj,sha,hash,exists,rel,walk,write,safe,safeName,publicSpec,entries,copy,json,mkdir,stat,toolEnvironment,executable,now,command,runTask,create,open,stage,workspace,stepDir,claim,checkpoint,immutable,inventory,version,validateSlug,sig,valid,params} from './job.mjs'
import {auditRun,needed,materialFile,productionAudit,runtimeIndex} from './audit.mjs'
import {getProject,register} from './project.mjs'
import {build,blender,sourceAssets} from './build.mjs'
import {verifyFiles,allowance,sourceRule,scanSnapshot,scan} from './guard.mjs'
import {checkNames,archiveName,archiveBytes,publicKit,materialize} from './package.mjs'
import {session,makeBranch,pullProject,publicRefs,checkRefs,binding,remoteStatus,privateRoot,references,attributes} from './git.mjs'
import {protectResults,planFiles,checkFreeze,cleanRun} from './clean.mjs'
import {validateDelivery} from './review.mjs'
import {pixels,driver,launch,snap,interactive} from './browser.mjs'
import {makeIO,same,signature} from './gltf.mjs'

const profile=['world.json','model.py','intent.md','process.md','PROJECT.md','story.json','sources.json','assets.json']
const guide=slug=>'# '+slug+' · 复建\n\n先从可靠回执核对版本标签和主提交 ID。素材分支独立，通过 assets.lock.json 指定唯一提交。用户确认定稿和仓库后才能归档。使用安装好的对应版工具从工作区根目录运行 node toolkit/world.mjs restore '+slug+' --version <版本> --pin <确认的主提交>。完整步骤见 toolkit/README.md。\n'
const wf=n=>['README.md','AGENTS.md','开始阅读.html'].includes(n)||n.startsWith('toolkit/')
function named(j,v){
 const d=j.data.steps.delivery
 assert(d&&d.report.ver===v&&valid(j,d,d.key),'first deliver this version')
 const index=join(stepDir(j,'web-world'),'web/index.html')
 assert(sha(index)===d.report.index,'delivery outdated')
 protectResults(j)
 if(!j.data.finished)assert(getProject(j).style==='relay','real projects require a protected local delivery')
 return d
}
function verifySources(j,c){
 assert.equal(c.slug,j.slug)
 const list=sourceAssets(j)
 for(const item of list)sourceRule(item)
 const names=[...profile,...(c.cast?['choreography.json']:[]),...list.map(a=>'assets/'+a.path)]
 checkNames(names)
 assert.deepEqual(walk(j.project).map(f=>rel(j.project,f)).sort(),names.sort(),'source not on the project allowlist')
 for(const name of ['intent.md','process.md']){
    const body=read(join(j.project,name)).trim()
    assert(body.length>45&&!body.includes('独立确认后再做成片'),'write the intention and edited process before archiving')
 }
 const refs=needed(c).map(x=>({path:x.name,source:x.source,license:x.license,sha256:x.sha256}))
 assert.deepEqual(obj(join(j.project,'sources.json')),refs,'source registry differs from locked materials')
 return list
}
export function snapshot(j,d,v){
 const c=getProject(j),list=verifySources(j,c),prefix='worlds/'+j.slug
 const a=mkdir(join(d,'assets')),m=mkdir(join(d,'main'))
 const project=mkdir(join(m,prefix)),folder=mkdir(join(a,prefix))
 const assets=[]
 function add(src,name,purpose,info={}){
    const e=sourceRule({...info,path:safeName(name),purpose,public:true,terms:info.terms||'Original project source, redistribution approved for this archive',author:info.author||'World Toolkit project',
       source:info.source||'original',license:info.license||'original',sha256:sha(src),bytes:Number(stat(src).size)})
    const out=copy(src,safe(folder,join(folder,name)))
    assert.equal(sha(out),e.sha256);assets.push(e)
 }
 write(join(a,'.gitattributes'),attributes)
 for(const item of list)add(join(j.project,'assets',item.path),'registered/'+item.path,item.purpose,item)
 const sources=needed(c)
 for(const item of sources)add(materialFile(item),'materials/'+item.name,'editable PBR or character input',{source:item.source,license:item.license,terms:item.terms,author:item.author||item.publisher})
 const upstream=sources.length?{source:'original',license:'original',terms:'Original geometry and arrangements. Embedded third-party source materials retain CC0-1.0. See sources.json and the asset-level inventory.',author:'World Toolkit project + credited CC0 contributors'}:{}
 const include=(step,file,purpose,as=file)=>add(join(stepDir(j,step),file),'generated/'+as,purpose,upstream)
 include('scene','scene.blend','editable high resolution stage')
 include('scene','raw.glb','source export before lossless processing')
 include('geometry','world.glb','visually checked player model')
 if(c.cast){
   include('performer','keeper.blend','editable figure and choreography')
   include('performer','raw.glb','skin and animation export','actor-raw.glb')
   include('skin','world.glb','retained running figure','actor.glb')
   copy(join(stepDir(j,'performer'),'motion.json'),join(project,'generated','motion.json'))
 }
 if(c.relief){
    for(const n of ['metal.blend','base.png','normal.png','orm.png','metal.png','roughness.png','occlusion.png','mask.png','relief.png'])include('relief',n,'editable plate or baked surface','relief/'+n)
 }
 if(c.bounce){
   include('indirect','field.bin','linear indirect illumination samples')
   copy(join(stepDir(j,'indirect'),'transfer.json'),join(project,'generated','transfer.json'))
 }
 checkNames(assets.map(x=>x.path))
 verifyFiles(folder,assets,true)
 const paths=publicKit()
 const pack=archiveBytes(paths)
 const packagePath='releases/'+archiveName()
 write(join(m,packagePath),pack)
 for(const [n,file]of paths)copy(file,join(m,n))
 for(const n of profile.concat(c.cast?['choreography.json']:[]))copy(join(j.project,n),join(project,n))
 write(join(project,'RECOVER.md'),guide(j.slug))
 const metadata={slug:j.slug,version:v,workflow:publicSpec(),package:packagePath,zipSha256:hash(pack),project:entries(j.project).filter(x=>!x.path.startsWith('assets/')),runtime:getProject(j).output,
   sourceModel:j.data.steps.geometry.report.semanticSHA,renderTolerance:{meanAbsoluteRgb8:1.0,channelShareOver2:.05},comparison:'same camera, version, seed and GPU. Visual inspection required separately.'}
 json(join(project,'release.json'),metadata)
 return {a,m,project,assets,metadata}
}
function writeLocks(s,result,commit){
 const {project,assets,metadata}=result
 return json(join(project,'assets.lock.json'),{schema:1,version:metadata.version,commit,items:assets})
}
export async function preflight(j,v){
 const c=getProject(j)
 const view=await build(j),delivery=named(j,v)
 const audit=auditRun(j,true)
 const b=binding(true),origin=b.read,d=workspace(j,'release'),slug=j.slug
 const fixed=inventory(j,true)
 const frozen=json(join(d,'freeze.json'),fixed)
 const initial=snapshot(j,join(d,'snapshot'),v)
 const {m,a,assets,metadata}=initial
 const summary={slug,v,candidate:rel(j.dir,d),published:false,inventory:rel(j.dir,frozen),main:entries(m),assets,
     reasons:{toolkit:'versioned code and reusable presets',worlds:'editable source, dependencies and sanitized process',assets:'editable files and active binary data',work:'only after public rebuild, local playback and exact ledger match'},
     localCleanup:planFiles(j),blocked:null}
 const report=join(d,'preflight.json')
 json(report,summary)
 try{
   summary.quota=allowance(b,b.budget,assets)
   const s=session(join(d,'git'),origin,'read'),before=s.heads(slug,v)
   checkRefs(before,before)
   const repo=s.initialize('publication')
   const ar=makeBranch(s,repo,'assets',before.assets,a,slug,v,assets)
   writeLocks(s,initial,ar.commit)
   summary.screen=await scanSnapshot(d,m,a,s.env)
   const mr=makeBranch(s,repo,'main',before.main,m,slug,v)
   const commits={main:mr.commit,assets:ar.commit}
   summary.main=entries(m)
   const plan={slug,v,created:now(),repository:b.repository,repositoryId:b.repositoryId,before,commits,assets,objectIds:ar.objects,
     main:summary.main,metadata,freeze:rel(j.dir,frozen),freezeSha:sha(frozen),delivery:delivery.report,source:entries(j.project),quota:summary.quota}
   checkFreeze(j,fixed)
   const p=json(join(d,'plan.json'),plan)
   Object.assign(summary,{commits,before,eligible:true})
   json(report,summary)
   j.data.candidate={v,dir:rel(j.dir,d),plan:sha(p),commits}
   console.log(JSON.stringify({dryRun:true,run:j.tag,report:rel(j.dir,report),main:summary.main.length,assets:assets.length,zipBytes:Number(stat(join(m,metadata.package)).size),quota:summary.quota,commits,previous:before,neverDelete:'inputs, finished, toolkit, foreign runs'}))
   return plan
 }catch(e){summary.blocked=e.message.slice(0,480);json(report,summary);throw e}
}
function loadPlan(j,v){
 const x=j.data.candidate
 assert(x&&x.v===v,'archive --dry-run is required for this version')
 const d=j.at(x.dir),p=join(d,'plan.json')
 assert.equal(x.plan,sha(p),'preflight changed')
 const plan=obj(p)
 assert.equal(plan.v,v);assert.equal(plan.slug,j.slug)
 assert.equal(plan.freezeSha,sha(j.at(plan.freeze)))
 checkFreeze(j,obj(j.at(plan.freeze)))
 assert.deepEqual(entries(j.project),plan.source,'project changed, recheck')
 for(const [n,f]of publicKit())assert.equal(sha(f),plan.main.find(x=>x.path===n)?.sha256,'workflow changed after freeze '+n)
 verifyFiles(join(d,'snapshot/main'),plan.main)
 verifyFiles(join(d,'snapshot/assets/worlds',j.slug),plan.assets,true)
 named(j,v)
 return {d,plan}
}
function receipt(slug,v){
 const vault=privateRoot()
 return safe(vault,join(vault,'pins',validateSlug(slug),version(v)+'.json'))
}
function recordPin(plan){
 const p=receipt(plan.slug,plan.v)
 const val={repository:plan.repository,repositoryId:plan.repositoryId,commits:plan.commits,main:plan.main,metadata:plan.metadata}
 if(exists(p))assert.deepEqual(obj(p),val,'different pin already registered')
 else json(p,val)
}
export async function publish(j,v){
 assert(process.env.SSH_AUTH_SOCK&&process.env.GIT_SSH_COMMAND,'private publish entry only')
 const {d,plan}=loadPlan(j,v)
 const b=binding(true)
 assert.equal(plan.repositoryId,b.repositoryId)
 assert.equal(plan.repository,b.repository)
 const allowed=allowance(b,b.budget,plan.assets)
 const status=await remoteStatus(b)
 const gitDir=join(d,'git'),repo=join(gitDir,'publication')
 const s=session(gitDir,b.push,'write')
 const current=s.git(repo,['remote','get-url','--all','origin'])
 assert([b.read,b.push].includes(current))
 claim(j,gitDir)
 if(current===b.read){
   const r=session(gitDir,b.read,'read')
   r.target(repo)
   s.git(repo,['remote','set-url','origin',b.push])
 }
 s.target(repo)
 const expected=references(j.slug,v)
 const scans=workspace(j,'publish-scan')
 for(const key of ['assets','main']){
    const id=plan.commits[key]
    scan(scans,repo,{git:true,rev:plan.before[key]?plan.before[key]+'..'+id:id,env:s.env})
 }
 const before={at:now(),status,quota:allowed,expect:plan.commits}
 j.data.push=before;j.save()
 const updates=publicRefs(s,repo,plan)
 recordPin(plan)
 Object.assign(before,{verifiedRefs:updates,pushed:now()})
 console.log(JSON.stringify({approved:v,repository:b.repository,updates,uniqueLFS:allowed.unique,maximumBytes:allowed.bytes}))
}
function pin(slug,v,pinned){
 const p=receipt(slug,v),ref=exists(p)?obj(p):null
 if(ref){
   const b=binding()
   assert(b.repository===ref.repository&&b.repositoryId===ref.repositoryId)
   if(pinned)assert.equal(pinned,ref.commits.main,'pinned main mismatch')
 }
 const id=pinned||ref?.commits.main
 assert(/^[a-f0-9]{40}$/.test(id||''),'need trusted full main commit from release receipt')
 return {main:id,assets:ref?.commits.assets,files:ref?.main,metadata:ref?.metadata}
}
function verifySubset(base,files){
 const names=files.map(x=>x.path);checkNames(names)
 for(const item of files){
   const f=safe(base,join(base,item.path))
   assert(exists(f)&&Number(stat(f).size)===item.size&&sha(f)===item.sha256,'main snapshot differs '+item.path)
 }
}
export async function download(j,v,id,expected){
 const slug=j.slug,b=binding(true)
 const approval=pin(slug,v,id)
 const d=workspace(j,'public')
 const publicCheck=await remoteStatus(b),s=session(d,b.read,'read'),refs=references(slug,v)
 const observed=s.heads(slug,v)
 assert.equal(observed.worldTag,approval.main,'untrusted main ref')
 if(approval.assets)assert.equal(observed.assetTag,approval.assets,'untrusted assets ref')
 if(expected)checkRefs({},observed,expected.commits,true)
 const m=s.initialize('main'),a=s.initialize('assets')
 const mainTree=s.fetch(m,refs.worldTag,approval.main)
 const folder='worlds/'+slug+'/',src=join(m,folder)
 const files=expected?.main||approval.files
 if(files){
    verifySubset(m,files)
    const intended=files.map(i=>i.path).sort()
    const actual=mainTree.map(i=>i.name).filter(n=>wf(n)||n.startsWith(folder)||intended.includes(n))
    assert.deepEqual(actual.sort(),intended,'foreign or missing code file')
 }
 const lock=obj(join(src,'assets.lock.json')),metadata=obj(join(src,'release.json'))
 assert(lock.schema===1&&lock.version===v&&metadata.slug===slug&&metadata.version===v&&Array.isArray(lock.items))
 assert.equal(sha(safe(m,join(m,safeName(metadata.package)))),metadata.zipSha256)
 assert.equal(lock.commit,observed.assetTag)
 if(expected){assert.deepEqual(lock.items,expected.assets);assert.deepEqual(metadata,expected.metadata)}
 if(approval.metadata)assert.deepEqual(metadata,approval.metadata)
 assert.deepEqual(obj(join(m,'toolkit/package.json')).version,metadata.workflow)
 for(const item of lock.items)sourceRule(item)
 checkNames(lock.items.map(x=>x.path))
 allowance(b,b.budget,lock.items,{pulls:1})
 const assetsTree=s.fetch(a,refs.assetTag,lock.commit)
 assert.deepEqual(assetsTree.filter(t=>t.name.startsWith(folder)).map(t=>t.name.slice(folder.length)).sort(),lock.items.map(x=>x.path).sort())
 const assets=pullProject(s,a,slug,lock.items)
 const after=s.heads(slug,v)
 assert(after.worldTag===approval.main&&after.assetTag===lock.commit)
 if(expected)checkRefs({},after,expected.commits,true)
 const report={at:now(),remote:'public',repository:publicCheck.repository,method:'HTTPS, isolated Git configuration, project-only LFS, no alternates',
    commits:{main:approval.main,assets:lock.commit},sourceFiles:files?.length||mainTree.length,assets:lock.items.length,hashes:true,bytes:lock.items.reduce((n,x)=>n+x.bytes,0)}
 json(join(d,'download.json'),report)
 return {d,m,a,src,assets,metadata,lock,report}
}
export function bringSource(target,snapshot){
 const {src,assets,metadata,lock}=snapshot
 assert(!exists(target))
 mkdir(target)
 for(const item of metadata.project){
   assert([...profile,'choreography.json'].includes(item.path))
   copy(safe(src,join(src,item.path)),join(target,item.path))
 }
 for(const item of lock.items)if(item.path.startsWith('registered/')){
   const f=safe(assets,join(assets,safeName(item.path)))
   copy(f,safe(target,join(target,'assets',safeName(item.path.slice(11)))))
 }
 verifySubset(target,metadata.project)
 const all=obj(join(target,'assets.json'))
 verifyFiles(join(target,'assets'),all,true)
}
export async function restore(slug,v,opts={}){
 validateSlug(slug)
 const trust=pin(slug,v,opts.pin)
 const tag=create(slug)
 console.log('restore task '+tag)
 return runTask(tag,'restore',{version:v,pin:trust.main},async j=>{
   const readBack=await download(j,v,trust.main)
   claim(j,j.project)
   bringSource(j.project,readBack)
   const source=rel(j.dir,readBack.assets)
   const versioned=rel(j.dir,join(readBack.m,'toolkit'))
   const matches=Array.from(publicKit()).every(([n,p])=>exists(join(readBack.m,n))&&sha(p)===sha(join(readBack.m,n)))
   j.data.origin={...readBack.report,version:v,source,versioned,matches,project:entries(j.project)}
   console.log(JSON.stringify({tag,source,versioned,sameToolkit:matches,...readBack.report}))
   return tag
 })
}
export async function adopt(j,asset,options={}){
 assert(['scene','actor'].includes(asset),'asset must be scene or actor')
 const c=getProject(j),scene=asset==='scene'
 assert(scene||c.cast,'project has no performer')
 const name=scene?'scene.blend':'keeper.blend',key=scene?'modelSource':'actorSource'
 const dest='edit/'+name,active='project/assets/'+dest
 if(options.sha256!==undefined||options.original){
   // Only update a previously registered editable copy. Never discover or
   // silently mark a new file, external dependency or unknown asset as public.
   assert(options.original===true&&/^[a-f0-9]{64}$/.test(options.sha256||''),'confirm original edits with --original and --sha256')
   assert.equal(c[key],dest,'adopt the editable file first')
   const edits=j.at(active),manifest=j.at('project/assets.json'),log=j.at('project/process.md')
   const list=obj(manifest),item=list.find(x=>x.path===dest)
   assert(item?.public===true&&item.license==='original'&&item.source==='original','not a registered editable source')
   assert.equal(sha(edits),options.sha256,'unconfirmed file contents')
   assert.notEqual(item.sha256,options.sha256,'no change')
   const proof=workspace(j,'adopt')
   await blender(proof,'portable',{files:[edits]})
   assert.equal(sha(edits),options.sha256,'file changed during inspection')
   const before=item.sha256
   item.bytes=Number(stat(edits).size);item.sha256=options.sha256
   sourceRule(item);claim(j,manifest);claim(j,log)
   json(manifest,list)
   write(log,read(log)+'\n更新 '+asset+' 原创编辑副本。原校验值 '+before+'，新校验值 '+item.sha256+'。原有素材的许可及署名不变。\n')
   console.log('registered '+active+' '+item.sha256)
   return
 }
 assert(!c[key],'already active. For reviewed original edits use --original --sha256 <digest>')
 let original,how
 if(j.data.origin?.hashes){
   const n=j.data.origin.source+'/generated/'+name
   original=j.at(n)
   assert.equal(sha(original),j.data.files[n]?.sha256,'fetched file changed')
   how='pinned release'
 }else{
   const id=scene?'scene':'performer',step=j.data.steps[id]
   assert(step&&valid(j,step,step.key),'build a valid editable source first')
   original=join(stepDir(j,id),name)
   assert(step.outputs.some(o=>j.at(o.path)===original&&o.sha256===sha(original)),'unverified editable source')
   how='local build'
 }
 const p=j.at('project/world.json');claim(j,p)
 register(j,{path:dest,license:'original',public:true,source:'original',purpose:'editable '+asset+' from '+how,author:'Original project',terms:'Source project terms and attribution in sources.json apply'},fs.readFileSync(original))
 c[key]=dest;json(p,c)
 console.log('active editable file '+active)
}
const npmCli=()=>join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
export function lockedInstall(dst,d){
 const cli=npmCli()
 assert(exists(cli),'need npm adjacent to Node.js')
 const env=toolEnvironment(join(d,'tmp'))
 const temp=mkdir(join(d,'npm-tmp'))
 // Every tarball in this independent cache is checked by npm against package-lock SHA-512.
 const user=write(join(temp,'user.conf'),''),global=write(join(temp,'global.conf'),'')
 Object.assign(env,{HOME:temp,USERPROFILE:temp,APPDATA:temp,LOCALAPPDATA:temp,NPM_CONFIG_USERCONFIG:user,NPM_CONFIG_GLOBALCONFIG:global,NPM_CONFIG_UPDATE_NOTIFIER:'false'})
 assert(!exists(join(dst,'node_modules')))
 return command(process.execPath,[cli,'ci','--ignore-scripts','--no-fund','--no-audit','--prefer-online','--fetch-retries=3','--registry=https://registry.npmjs.org','--cache',join(temp,'cache')],{cwd:dst,env,timeout:1200000})
}
function physicalTools(to,download){
 const expected=runtimeIndex(obj(join(to,'build/runtime.lock.json')))
 const dest=mkdir(join(to,'.runtime'))
 const files=Object.keys(expected).filter(x=>!x.startsWith('node_modules/'))
 for(const k of ['blender','gitleaks','chromium','codecs','basisu'])if(exists(join(runtime,k,'origin.json')))files.push(k+'/origin.json')
 for(const n of files){
   const src=safe(runtime,join(runtime,safeName(n)))
   if(expected[n]&&!/^(?:codecs|basisu)\//.test(n))assert(sha(src)===expected[n],'binary cache differs')
   copy(src,safe(dest,join(dest,n)))
 }
 for(const item of download.lock.items.filter(x=>x.path.startsWith('materials/'))){
   const n=item.path
   const p=copy(join(download.assets,n),safe(dest,join(dest,n)))
   assert.equal(sha(p),item.sha256)
 }
 return dest
}
export async function isolatedRebuild(download,expected,base){
 const {d,m,assets,report}=download
 const rerun=mkdir(join(d,'rebuild')),to=mkdir(join(rerun,'toolkit'))
 for(const {path:n}of expected.main.filter(x=>wf(x.path)))copy(join(m,n),join(rerun,n))
 verifySubset(rerun,expected.main.filter(x=>wf(x.path)))
 const installed=lockedInstall(to,rerun)
 const bin=physicalTools(to,download)
 const env={...toolEnvironment(join(rerun,'tmp')),WORLD_RUNTIME:bin}
 const work=join(rerun,'source')
 bringSource(work,download)
 const launchStep=(args)=>command(process.execPath,args,{env,cwd:to,timeout:3600000})
 const init="import {create,runTask,claim,join} from './lib/job.mjs';import fs from 'node:fs';const t=create(process.argv[1]);await runTask(t,'restore',{},j=>{claim(j,j.project);fs.cpSync(process.argv[2],j.project,{recursive:true,force:false,errorOnExist:true})});console.log(t)"
 const run=launchStep(['--input-type=module','-e',init,expected.slug,work])
 assert(run.startsWith(expected.slug+'/')&&/^[0-9a-f]{12}$/.test(run.split('/')[1]))
 const commandLine=(op,...args)=>launchStep(['world.mjs',op,run,...args])
 const audit=JSON.parse(commandLine('audit','--foss'))
 const logs=[installed,commandLine('build'),commandLine('render','--seconds','2')]
 write(join(rerun,'rebuild.log'),logs.join('\n'))
 const dir=join(rerun,'runs',run)
 const {steps}=obj(join(dir,'state.json'))
 const web=join(dir,steps['web-world'].dir,'web/index.html')
 const cfg=obj(join(dir,'project/world.json'))
 const rebuilt=join(dir,steps.geometry.dir,'world.glb')
 const ref=join(assets,'generated/world.glb')
 const io=makeIO()
 const compare=async (a,b)=>{
   if(sha(a)===sha(b))return 'byte-exact'
   same(signature(await io.readBinary(fs.readFileSync(a))),signature(await io.readBinary(fs.readFileSync(b))))
   return 'semantic signature'
 }
 const model=await compare(rebuilt,ref)
 let performer
 if(cfg.cast){
   const p=join(dir,steps.performer.dir),motion=join(p,'motion.json')
   performer={skin:await compare(join(dir,steps.skin.dir,'world.glb'),join(assets,'generated/actor.glb')),
     raw:await compare(join(p,'raw.glb'),join(assets,'generated/actor-raw.glb')),motion:sha(motion)}
   assert.equal(performer.motion,sha(join(download.src,'generated/motion.json')),'actor timeline mismatch')
   // An artist source must survive packaging unchanged, including the editable rig.
   if(cfg.actorSource)assert.equal(sha(join(p,'keeper.blend')),sha(join(assets,'generated/keeper.blend')),'edited character replaced')
 }
 if(cfg.modelSource)assert.equal(sha(join(dir,steps.scene.dir,'scene.blend')),sha(join(assets,'generated/scene.blend')),'edited stage replaced')
 const blenderJob=mkdir(join(d,'roundtrip'))
 const high=join(assets,'generated/scene.blend')
 // Use only the editable file from the freshly fetched LFS object.
 const task=json(join(blenderJob,'edit.json'),{model:cfg,source:high,runtime:bin,output:blenderJob})
 const nativeHost=join(to,'blender','host')
 if(process.platform==='win32'&&exists(join(nativeHost,'sitecustomize.py')))env.PYTHONPATH=nativeHost
 const result=command(join(bin,'blender',obj(join(to,'tools.lock.json')).blender.exe),['-b','--factory-startup','--disable-autoexec','--python-use-system-env','--offline-mode','--threads','1','--python-exit-code','3','--python',join(to,'blender/stage.py'),'--',task],{env,cwd:env.TMP,timeout:1800000})
 write(join(blenderJob,'export.log'),result)
 const roundtrip=await compare(join(blenderJob,'raw.glb'),join(assets,'generated/raw.glb'))
 const video=(steps['sample-movie']||steps.movie).report.media
 assert(video.frames===Math.min(2,cfg.output.seconds)*cfg.output.fps&&video.channels===2)
 const player=await launch(rerun,b=>driver(b,web,async(page,meta)=>{
    const file=join(rerun,'checked.png')
    const {fixed}=await import('./review.mjs')
    const stats=await snap(page,file,{...fixed(cfg,'hero'),...(cfg.cover||{})})
    const diff=pixels(file,join(base,'cover.png')),lim=expected.metadata.renderTolerance
    assert(diff.mae<=lim.meanAbsoluteRgb8&&diff.channelShareOver2<=lim.channelShareOver2,'unexpected replay image difference')
    const controls=await interactive(page,rerun)
    return {gpu:stats.gpu,coldMs:meta.coldMs,diff,web:sha(web),controls}
 }))
 const proof={...report,model,performer,roundtrip,video,audit:{installed:audit.installed,materials:audit.materials},...player}
 json(join(d,'rebuild.json'),proof);return proof
}
export async function verifyRelease(j,v){
 const {plan}=loadPlan(j,v)
 assert(j.data.push?.verifiedRefs,'no public push receipt')
 const rootDir=j.data.finished?safe(root,join(root,j.data.finished.folder)):join(stepDir(j,'delivery'),'output')
 const fresh=await download(j,v,plan.commits.main,plan)
 const proof=await isolatedRebuild(fresh,plan,rootDir)
 const result=await validateDelivery(j,rootDir,workspace(j,'last-review'),getProject(j),true)
 assert(result.offline.controls.ok&&result.play.frames===plan.delivery.media.frames)
 loadPlan(j,v)
 j.data.recovered={...proof,final:true,snapshot:plan.freeze,checked:now(),copy:rel(j.dir,fresh.d)}
 console.log(JSON.stringify(j.data.recovered))
 return j.data.recovered
}
export async function finalize(tag,v){
 const j=open(tag)
 assert.equal(j.data.candidate?.v,v,'review the dry-run list before finalizing')
 if(!j.data.push?.verifiedRefs){
   const answer=command('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-File',join(kit,'private/with-key.ps1'),'-Action','publish','-Run',tag,'-Version',v],{timeout:1800000})
   console.log(answer)
 }
 if(!open(tag).data.recovered?.final)await runTask(tag,'finalize',{approved:v},x=>verifyRelease(x,v))
 const result=open(tag)
 assert.deepEqual(result.data.recovered.commits,result.data.candidate.commits)
 const remote=sessionForReceipt(result,v)
 await remoteStatus(binding())
 checkRefs({},remote.heads(result.slug,v),result.data.candidate.commits,true)
 loadPlan(result,v)
 console.log(await cleanRun(tag,{preview:true}))
 const receipt={commits:result.data.candidate.commits,proof:result.data.recovered,retained:result.data.finished?.folder,cleanup:await cleanRun(tag)}
 console.log(JSON.stringify(receipt));return receipt
}
function sessionForReceipt(j,v){
 const d=j.at(j.data.recovered.copy)
 return session(d,binding().read,'read')
}
