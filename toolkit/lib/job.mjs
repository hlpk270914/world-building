import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomBytes} from 'node:crypto'
import {spawnSync,spawn} from 'node:child_process'
import assert from 'node:assert/strict'
export const kit=path.resolve(import.meta.dirname,'..'),root=path.dirname(kit)
export const join=path.join,exists=fs.existsSync,stat=p=>fs.lstatSync(p,{bigint:true})
export const runtime=process.env.WORLD_RUNTIME?path.resolve(process.env.WORLD_RUNTIME):join(kit,'.runtime')
export const runs=join(root,'runs'),finished=join(root,'finished'),reg=join(runs,'.owners')
export const local=join(process.env.LOCALAPPDATA||os.homedir(),'WorldBuilding')
export const now=()=>new Date().toISOString(),id=()=>randomBytes(6).toString('hex')
export const slash=p=>p.replaceAll('\\','/'),rel=(r,p)=>slash(path.relative(r,p))
export const obj=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),read=p=>fs.readFileSync(p,'utf8')
export const hash=data=>createHash('sha256').update(data).digest('hex'),sig=data=>hash(JSON.stringify(data))
export function sha(file){
 if(fs.statSync(file).size<4*1024*1024)return hash(fs.readFileSync(file))
 const h=createHash('sha256'),handle=fs.openSync(file,'r'),buf=Buffer.allocUnsafe(1024*1024)
 try{for(let n;(n=fs.readSync(handle,buf));)h.update(buf.subarray(0,n));return h.digest('hex')}finally{fs.closeSync(handle)}
}
export function identity(p){const s=stat(p);return [s.dev,s.ino,s.nlink,s.size,s.mtimeNs].join('-')}
export function below(base,p,allow=false){
 const to=path.resolve(p),d=path.relative(path.resolve(base),to)
 if((!allow&&!d)||d==='..'||d.startsWith('..'+path.sep)||path.isAbsolute(d)||d.includes(':')||d.includes('\0'))throw Error('outside allowed location')
 return to
}
export function safeName(s){
 if(!s||s.includes('\\')||s.includes(':')||s.split('/').some(x=>!x||x==='.'||x==='..'||/[. ]$|[\x00-\x1f<>?"*|]/.test(x)||/^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(x)))throw Error('invalid relative name')
 return s
}
export function safe(base,p,allow=false){
 const a=below(base,p,allow)
 let here=path.resolve(base)
 for(const bit of ['',...path.relative(here,a).split(path.sep).filter(Boolean)]){
   if(bit)here=path.join(here,bit)
   let s
   try{s=stat(here)}catch(e){if(e.code==='ENOENT')continue;throw e}
   if(s.isSymbolicLink()||(!s.isFile()&&!s.isDirectory())||s.isFile()&&s.nlink!==1n||fs.realpathSync.native(here).toLowerCase()!==here.toLowerCase())throw Error('link, device or alias rejected: '+rel(base,here))
 }
 return a
}
export function mkdir(p){fs.mkdirSync(p,{recursive:true});return p}
export function write(p,s){mkdir(path.dirname(p));const t=p+'.'+id()+'.part';fs.writeFileSync(t,s,{flag:'wx'});fs.renameSync(t,p);return p}
export function json(p,v){return write(p,JSON.stringify(v,null,2)+'\n')}
export function copy(a,b){mkdir(path.dirname(b));fs.copyFileSync(a,b,fs.constants.COPYFILE_EXCL);return b}
export function walk(dir,dirs=false){
 const out=[]
 function step(p){for(const x of fs.readdirSync(p,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const f=path.join(p,x.name)
   if(x.isSymbolicLink())throw Error('reparse point rejected: '+rel(dir,f))
   if(x.isDirectory()){if(dirs)out.push(f);step(f)}
   else if(x.isFile()&&stat(f).nlink===1n)out.push(f)
   else throw Error('hard link or unknown object: '+rel(dir,f))
 }}
 if(exists(dir)){if(stat(dir).isSymbolicLink())throw Error('link root');step(dir)}
 return out
}
export const entries=(dir)=>walk(dir).map(p=>({path:rel(dir,p),size:Number(stat(p).size),sha256:sha(p)}))
export function validateSlug(s){assert(/^[a-z][a-z0-9-]{1,40}$/.test(s||''),'slug must be 2–41 safe lowercase characters');return safeName(s)}
export function version(s){assert(/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s||''),'version must be vX.Y.Z');return s}
export function runPath(tag){
 const run=slash(tag||'').replace(/^\.\//,'').replace(/^runs\//,'')
 const [slug,rid,extra]=run.split('/')
 validateSlug(slug);assert(/^[0-9a-f]{12}$/.test(rid||'')&&!extra&&run===slug+'/'+rid,'expected slug/run-id')
 return {slug,rid,tag:run,dir:safe(root,join(runs,slug,rid)),record:safe(root,join(reg,rid+'.json'))}
}
export function command(exe,args=[],options={}){
 const r=spawnSync(exe,args,{cwd:kit,encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:600000,...options})
 if(r.error)throw r.error
 if(r.status!==0)throw Error((path.basename(exe)+' exited '+r.status+' '+(r.stderr||r.stdout||'').slice(-1600)).replaceAll(os.homedir(),'<home>'))
 return (r.stdout||'').trim()
}
export async function logged(exe,args,log,env,cwd=kit){
 mkdir(path.dirname(log));const fd=fs.openSync(log,'w')
 try{await new Promise((res,rej)=>{
   const p=spawn(exe,args,{windowsHide:true,cwd,env,stdio:['ignore',fd,fd]})
   p.once('error',rej);p.once('close',s=>s===0?res():rej(Error(path.basename(exe)+' exited '+s+' · '+log+'\n'+read(log).slice(-1150))))
 })}finally{fs.closeSync(fd)}
}
export function executable(k){
 const name=k==='ffprobe'||k==='ffmpeg'?'codecs':k,spec=obj(join(kit,'tools.lock.json'))[name]
 assert(spec,'Missing runtime entry '+k)
 let file=join(runtime,name,spec.exe)
 if(k==='ffprobe')file=join(path.dirname(file),'ffprobe.exe')
 return file
}
export function toolEnvironment(tmp){
 mkdir(tmp)
 const allow=/^(systemroot|windir|programfiles(\(x86\))?|comspec|pathext|processor_architecture|number_of_processors|path|userprofile|systemdrive|localappdata|appdata|os|commonprogramfiles|homedrive|homepath|lang|psmodulepath)$/i
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.test(k)))
 return {...env,TMP:tmp,TEMP:tmp,TMPDIR:tmp,BLENDER_USER_RESOURCES:join(tmp,'blender'),BLENDER_USER_CONFIG:join(tmp,'blender','config'),PYTHONDONTWRITEBYTECODE:'1',PYTHONNOUSERSITE:'1',PYTHONPYCACHEPREFIX:join(tmp,'no-cache'),PYTHONUTF8:'1',NO_COLOR:'1',WORLD_RUNTIME:runtime}
}
const historySize=120
function inspectFile(p,old,force){
 const s=stat(p)
 const key=identity(p)
 if(s.isDirectory())return {dir:true,id:[s.dev,s.ino].join('-')}
 const value=!force&&old?.id===key?old.sha256:sha(p)
 if(key!==identity(p))throw Error('concurrent write')
 return {size:Number(s.size),id:key,sha256:value}
}
export function inventory(j,force=false){
 const result={}
 for(const p of walk(j.dir,true)){const n=rel(j.dir,p);safeName(n);result[n]=inspectFile(p,j.data.files[n],force)}
 return result
}
function compareInventory(j,current,review=false){
 const changed=[]
 for(const [n,f] of Object.entries(current)){
   const old=j.data.files[n]
   if(!old)throw Error('unknown file or directory: '+n)
   if(f.dir){if(old.id!==f.id)throw Error('replaced folder: '+n);continue}
   if(old.id!==f.id||old.sha256!==f.sha256)changed.push(n)
 }
 for(const n of Object.keys(j.data.files))if(!current[n])changed.push(n)
 if(changed.length&&!review)throw Error('changed since snapshot: '+changed.slice(0,4))
 return changed
}
export function immutable(j){return compareInventory(j,inventory(j,true))}
export function create(slug){
 validateSlug(slug)
 const info=runPath(slug+'/'+id())
 mkdir(safe(root,reg));mkdir(safe(root,path.dirname(info.dir)));fs.mkdirSync(info.dir)
 const data={schema:2,slug,rid:info.rid,born:now(),rootId:inspectFile(info.dir).id,status:'new',files:{},steps:{},history:[],events:[]}
 json(info.record,data);return info.tag
}
export function open(tag){
 const info=runPath(tag),data=obj(info.record)
 assert(data.rid===info.rid&&data.slug===info.slug&&inspectFile(info.dir).id===data.rootId,'untrusted run owner')
 return {...info,data,project:join(info.dir,'project'),at(n){return safe(this.dir,join(this.dir,safeName(n)))},save(){json(this.record,this.data)}}
}
export function workspace(j,role){
 assert(/^[a-z0-9-]+$/.test(role))
 const n='work/'+role+'-'+id(),out=j.at(n)
 j.allocations.add(n);mkdir(out);return out
}
export function claim(j,p){
 const n=rel(j.dir,safe(j.dir,p));safeName(n)
 j.allocations.add(n)
}
// Stage ownership before recording any successful exit. A concurrent edit
// stays on disk under its previous ledger identity. Unknown paths remain
// unclaimed. This isolates a failed operation without losing the already
// allocated work needed to inspect and retry the same step.
export function reconcile(j){
 const files=inventory(j),conflicts=[]
 const roots=Array.from(j.allocations)
 for(const n of Object.keys(files)){
   if(j.data.files[n])continue
   const ok=roots.some(x=>n===x||n.startsWith(x+'/')||x.startsWith(n+'/'))
   if(!ok){
     conflicts.push('unregistered output '+n)
     delete files[n]
   }
 }
 for(const [n,old] of Object.entries(j.startFiles||{})){
   if(roots.some(x=>n===x||n.startsWith(x+'/')))continue
   if(files[n]?.id===old.id)continue
   conflicts.push('concurrent edit '+n)
   files[n]=old
 }
 return {files,conflicts}
}
function commitOwned(j){
 const {files,conflicts}=reconcile(j)
 if(conflicts.length)throw Error(conflicts.slice(0,4).join(' · '))
 j.data.files=files;j.startFiles=files;j.save()
}
function finishOperation(j,failure){
 const event=j.data.events.at(-1)
 let snapshot
 try{
   snapshot=reconcile(j)
   if(snapshot.conflicts.length)throw Error(snapshot.conflicts.slice(0,4).join(' · '))
 }catch(error){
   failure=error
 }
 const message=failure?String(failure.message??failure).slice(0,480):''
 Object.assign(event,{end:now(),exitCode:failure?1:0})
 if(failure){event.error=message;j.data.status='error'}
 else {j.data.status='ok';delete j.data.pending}
 if(snapshot){
   const {files,...state}=j.data
   const visible=j.at('state.json'),events=j.at('events.jsonl')
   json(visible,state)
   fs.appendFileSync(events,JSON.stringify(event)+'\n')
   snapshot.files['state.json']=inspectFile(visible)
   snapshot.files['events.jsonl']=inspectFile(events)
   j.data.files=snapshot.files
 }
 j.save()
 if(failure)throw failure
}
export async function runTask(tag,op,options,fn){
 const j=open(tag),lock=j.record+'.lock'
 j.allocations=new Set(['state.json','events.jsonl'])
 if(exists(lock)){
   const active=obj(lock)
   let alive=true;try{process.kill(active.pid,0)}catch(e){alive=e.code!=='ESRCH'}
   if(alive||op!=='resume'||active.rid!==j.rid)throw Error('task lock, verify process before resume')
   fs.unlinkSync(lock)
 }
 fs.writeFileSync(lock,JSON.stringify({pid:process.pid,rid:j.rid}),{flag:'wx'})
 let began=false,failure
 try{
   const snap=inventory(j),changed=compareInventory(j,snap,true)
   if(changed.some(n=>!n.startsWith('project/')&&!n.startsWith('work/')))throw Error('unrecognized modification: '+changed.join(','))
   if(changed.length&&['publish','continue','finalize','archive','clean'].includes(op))throw Error('run resume and review first: '+changed.slice(0,5))
   j.startFiles=snap;j.changes=changed;j.options=options
   j.prior=j.data.pending
   j.data.pending={op,options,start:now()};j.data.status='running'
   j.data.events.push({op,start:now(),changed})
   j.data.events=j.data.events.slice(-historySize);j.save();began=true
   return await fn(j)
 }catch(e){
   if(!began)throw e
   failure=e instanceof Error?e:Error(String(e))
 }finally{
   try{
     if(began)finishOperation(j,failure)
   }finally{if(exists(lock)&&obj(lock).pid===process.pid)fs.unlinkSync(lock)}
 }
}
export function valid(j,step,digest){
 return !!step&&step.key===digest&&step.outputs.every(({path:n,sha256})=>{const p=j.at(n);return exists(p)&&sha(p)===sha256})
}
export async function stage(j,name,inputs,fn){
 const key=sig(inputs)
 const old=j.data.steps[name]
 if(valid(j,old,key)){console.log('reuse '+name+' '+key.slice(0,12));return old}
 const cached=j.data.history.findLast(x=>x.name===name&&valid(j,x,key))
 if(cached){j.data.steps[name]=cached;console.log('restore '+name+' '+key.slice(0,12));if(old)j.data.history.push(old);commitOwned(j);return cached}
 const dir=workspace(j,name),started=now()
 console.log('build '+name+' '+key.slice(0,12))
 const {outputs,report}=await fn(dir)
 const meta={name,key,inputs,started,ended:now(),dir:rel(j.dir,dir),outputs:outputs.map(p=>({path:rel(j.dir,p),size:Number(stat(p).size),sha256:sha(p)})),report}
 if(old)j.data.history.push(old)
 j.data.steps[name]=meta
 commitOwned(j)
 return meta
}
export function checkpoint(j){commitOwned(j)}
export const stepDir=(j,key)=>j.at(j.data.steps[key].dir)
export const params=j=>obj(j.at('project/world.json'))
export const publicSpec=()=>obj(join(kit,'package.json')).version
export const refs=(j)=>Object.fromEntries(Object.entries(j.data.steps).map(([k,v])=>[k,v.key]))
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
