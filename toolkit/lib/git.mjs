import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {get} from 'node:https'
import assert from 'node:assert/strict'
import {kit,local,root,runs,reg,safe,safeName,join,exists,mkdir,obj,json,sha,read,hash,sig,copy,write,walk,rel,slash,toolEnvironment,command,now,validateSlug,version} from './job.mjs'
import {allowance,verifyFiles,scan} from './guard.mjs'
import {checkNames} from './package.mjs'

const gitExe=path.join(process.env.ProgramFiles,'Git','cmd','git.exe')
const sha1=/^[a-f\d]{40}$/
const host='world-building-origin'
export const references=(slug,v)=>({main:'refs/heads/main',assets:'refs/heads/assets',worldTag:'refs/tags/world/'+validateSlug(slug)+'/'+version(v),assetTag:'refs/tags/assets/'+slug+'/'+v})
export function privateRoot(){
 const direct=fs.lstatSync(local,{bigint:true})
 assert(direct.isDirectory()&&!direct.isSymbolicLink(),'unexpected private root')
 const real=fs.realpathSync.native(local)
 // Packaged Windows applications can have per-application local storage.
 if(real.toLowerCase()!==local.toLowerCase()){
   const relative=rel(process.env.LOCALAPPDATA,real)
   assert(/^Packages\/[a-z0-9_.-]+\/LocalCache\/Local\/WorldBuilding$/i.test(relative),'unrecognized private app storage')
   safe(process.env.LOCALAPPDATA,real)
   const actual=fs.lstatSync(real,{bigint:true})
   assert(actual.dev===direct.dev&&actual.ino===direct.ino,'private folder identity changed')
 }
 return real
}
export function binding(writeAccess=false){
 const store=privateRoot()
 const b=obj(safe(store,join(store,'binding.json')))
 const r=b.repository
 assert(/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9._-]{0,95}$/i.test(r)&&Number.isSafeInteger(b.repositoryId)&&b.repositoryId>0)
 assert(b.branch==='main'&&b.assets==='assets'&&b.read==='https://github.com/'+r+'.git'&&b.push==='git@'+host+':'+r+'.git','repository binding mismatch')
 if(writeAccess){
   const budget=obj(safe(store,join(store,'budget.json')))
   for(const [file,key]of [['known_hosts','knownHostsSha256'],['ssh_config','sshConfigSha256']]){
     assert.equal(sha(safe(store,join(store,file))),budget[key]?.toLowerCase(),'SSH verification changed')
   }
   b.budget=budget
 }
 return b
}
export async function remoteStatus(b){
 const endpoint='https://api.github.com/repos/'+b.repository
 const info=await new Promise((resolve,reject)=>{
   const req=get(endpoint,{headers:{'User-Agent':'World-building-offline-release','Accept':'application/vnd.github+json'},timeout:30000},res=>{
     if(res.statusCode!==200){res.resume();reject(Error('public repository check failed, HTTP '+res.statusCode));return}
     let data=''
     res.setEncoding('utf8');res.on('data',s=>{data+=s;if(data.length>900000)req.destroy(Error('metadata too large'))})
     res.on('end',()=>{try{resolve(JSON.parse(data))}catch(e){reject(e)}})
   })
   req.on('timeout',()=>req.destroy(Error('repository check timeout')));req.on('error',reject)
 })
 assert(info.id===b.repositoryId&&info.full_name===b.repository&&info.visibility==='public'&&!info.private&&!info.archived&&!info.disabled&&info.default_branch==='main'&&info.clone_url===b.read&&info.owner.login===b.repository.split('/')[0],'unexpected repository identity or visibility')
 return {checked:now(),id:info.id,repository:b.repository,visibility:info.visibility,defaultBranch:info.default_branch}
}
export function isolatedEnv(dir,access='read'){
 const env=toolEnvironment(mkdir(join(dir,'tmp')))
 const home=mkdir(join(dir,'home'))
 const gitBase=path.dirname(path.dirname(gitExe))
 Object.assign(env,{HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,XDG_CONFIG_HOME:home,
   GIT_CONFIG_GLOBAL:'NUL',GIT_CONFIG_NOSYSTEM:'1',GIT_ATTR_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0',
   GIT_LFS_SKIP_SMUDGE:'1',GIT_NO_REPLACE_OBJECTS:'1',GCM_INTERACTIVE:'never',GIT_ALLOW_PROTOCOL:access==='mock'?'file':access==='write'?'ssh:https':'https',
   GIT_AUTHOR_NAME:'World Toolkit',GIT_AUTHOR_EMAIL:'world-toolkit@example.invalid',
   GIT_COMMITTER_NAME:'World Toolkit',GIT_COMMITTER_EMAIL:'world-toolkit@example.invalid'})
 env.Path=[join(gitBase,'cmd'),join(gitBase,'mingw64/bin'),join(gitBase,'usr/bin'),path.dirname(process.execPath),join(process.env.SystemRoot,'System32')].join(';')
 if('PATH'in env)delete env.PATH
 if(access==='write'){
   const expected='"'+slash(join(gitBase,'usr/bin/ssh.exe'))+'" -F "'+slash(join(local,'ssh_config'))+'"'
   assert(process.env.SSH_AUTH_SOCK&&process.env.GIT_SSH_COMMAND===expected,'use the dedicated with-key wrapper')
   Object.assign(env,{SSH_AUTH_SOCK:process.env.SSH_AUTH_SOCK,GIT_SSH_COMMAND:expected,GIT_SSH_VARIANT:'ssh'})
 }
 return env
}
const baseArgs=['-c','core.autocrlf=false','-c','core.longpaths=true','-c','credential.helper=','-c','credential.interactive=false',
 '-c','http.sslBackend=schannel','-c','http.followRedirects=false','-c','http.sslVerify=true','-c','core.quotePath=false','-c','fetch.fsckObjects=true',
 '-c','protocol.ext.allow=never','-c','lfs.concurrenttransfers=2','-c','lfs.transfer.maxretries=2','-c','lfs.activitytimeout=120','-c','lfs.fetchrecentalways=false']
function trimFailure(s){
 return String(s).replace(/(?:https|ssh):\/\/[^\s'"]+/gi,'<remote>').replaceAll(os.homedir(),'<home>').replace(/(?:authorization|token|password|private key).*/gi,'[redacted]').slice(-720)
}
export function session(dir,origin,access='read'){
 safe(runs,dir);mkdir(dir)
 if(access==='mock'){
   assert(origin.startsWith('file:///'))
   assert(origin===pathToFileURL(safe(runs,join(dir,'..','mock.git'))).href||origin===pathToFileURL(safe(runs,join(dir,'..','..','mock.git'))).href,'mock must be inside private test run')
 }else assert.equal(origin,binding(access==='write')[access==='write'?'push':'read'])
 const env=isolatedEnv(dir,access),empty=mkdir(join(dir,'empty'))
 function git(cwd,args,o={}){
   safe(dir,cwd,true)
   const r=spawnSync(gitExe,[...baseArgs,'-c','core.hooksPath='+slash(empty),...args],{cwd,encoding:'utf8',env,windowsHide:true,timeout:600000,maxBuffer:64*1024*1024,...o})
   if(r.error)throw r.error
   if(r.status!==0)throw Error('git '+args[0]+' failed '+trimFailure(r.stderr||r.stdout||''))
   return o.encoding===null?r.stdout:r.stdout.trim()
 }
 function heads(slug,v){
   const keys=references(slug,v),out={}
   const s=git(dir,['ls-remote','--refs',origin,...Object.values(keys)])
   for(const line of s.split(/\r?\n/).filter(Boolean)){
     const [oid,ref]=line.split('\t')
     const key=Object.keys(keys).find(k=>keys[k]===ref)
     assert(key&&sha1.test(oid)&&!out[key],'unexpected remote reference')
     out[key]=oid
   }
   return out
 }
 function target(repo){
   assert.equal(git(repo,['remote']),'origin')
   for(const flag of [[],['--push']])assert.equal(git(repo,['remote','get-url',...flag,'--all','origin']),origin)
   assert(!exists(join(repo,'.git/objects/info/alternates'))&&!exists(join(repo,'.lfsconfig'))&&!exists(join(repo,'.gitmodules')))
 }
 function initialize(name){
   const repo=join(dir,safeName(name))
   assert(!exists(repo),'fresh copy required')
   mkdir(repo)
   git(repo,['init','--quiet','--template='+slash(empty),'--initial-branch='+name,'.'])
   git(repo,['remote','add','origin',origin])
   git(repo,['config','core.autocrlf','false'])
   git(repo,['config','core.longpaths','true'])
   git(repo,['config','lfs.storage',slash(join(repo,'.git/lfs'))])
   target(repo);return repo
 }
 function tree(repo,ref='HEAD'){
   const raw=git(repo,['ls-tree','-rz','--full-tree',ref],{encoding:null})
   const rows=raw.toString('utf8').split('\0').filter(Boolean).map(l=>{
     const m=l.match(/^100(?:644|755) blob ([a-f\d]{40})\t(.+)$/)
     assert(m,'links or submodules forbidden')
     const n=safeName(m[2])
     assert(!/(?:^|\/)(\.git(?:modules)?|\.lfsconfig|\.github|\.gitleaks.*|\.env)(?:\/|$)/i.test(n),'forbidden remote configuration')
     return {oid:m[1],name:n}
   })
   checkNames(rows.map(x=>x.name))
   return rows
 }
 function fetch(repo,ref,expected,{checkout=true,shallow=true}={}){
   assert(sha1.test(expected),'invalid expected commit')
   target(repo)
   git(repo,['fetch','--no-tags','--no-recurse-submodules',...(shallow?['--depth=1']:[]),'origin',ref])
   assert.equal(git(repo,['rev-parse','FETCH_HEAD']),expected,'concurrent ref update')
   assert.equal(git(repo,['cat-file','-t',expected]),'commit')
   const items=tree(repo,expected)
   if(checkout)git(repo,['checkout','--quiet','--detach',expected])
   target(repo)
   return items
 }
 return {dir,env,empty,origin,access,git,target,initialize,heads,tree,fetch}
}
export function checkRefs(before,next,commit,strict=false){
 const expected=commit&&{main:commit.main,assets:commit.assets,worldTag:commit.main,assetTag:commit.assets}
 for(const k of ['main','assets','worldTag','assetTag']){
   const v=next[k]
   if(expected&&v===expected[k])continue
   if(k.endsWith('Tag')&&v)throw Error('immutable tag already exists')
   if(strict||before[k]!==v)throw Error('remote conflict: '+k)
 }
}
export function mockRemote(dir){
 const bare=join(dir,'mock.git'),env=isolatedEnv(dir,'mock')
 assert(!exists(bare))
 command(gitExe,[...baseArgs,'init','--bare','--template='+slash(mkdir(join(dir,'empty'))),'--initial-branch=main',bare],{cwd:dir,env})
 return pathToFileURL(bare).href
}
export const attributes='worlds/** filter=lfs diff=lfs merge=lfs -text\n'
export const pointer=entry=>'version https://git-lfs.github.com/spec/v1\noid sha256:'+entry.sha256+'\nsize '+entry.bytes+'\n'
export function lfsPath(repo,oid){
 assert(/^[a-f\d]{64}$/.test(oid))
 return join(repo,'.git/lfs/objects',oid.slice(0,2),oid.slice(2,4),oid)
}
export function makeBranch(s,repo,branch,base,snapshot,slug,v,assets=[]){
 const {git}=s
 const isAssets=branch==='assets',prefix='worlds/'+slug+'/'
 const keys=references(slug,v)
 const previous=base?s.fetch(repo,keys[branch],base,{checkout:false,shallow:false}):[]
 git(repo,base?['read-tree',base]:['read-tree','--empty'])
 const replaced=previous.filter(it=>it.name.startsWith(prefix)||!isAssets&&it.name.startsWith('toolkit/'))
 if(replaced.length)git(repo,['update-index','--force-remove','-z','--stdin'],{input:Buffer.from(replaced.map(x=>x.name+'\0').join(''))})
 const names=walk(snapshot).map(p=>rel(snapshot,p))
 checkNames(names)
 const updates=[],objectIds=new Set()
 for(const n of names){
   const from=join(snapshot,n)
   const existing=previous.find(x=>x.name===n)
   let input
   if(isAssets&&n!=='.gitattributes'){
     assert(n.startsWith(prefix),'asset outside project')
     const item=assets.find(i=>i.path===n.slice(prefix.length))
     assert(item&&sha(from)===item.sha256)
     const dst=lfsPath(repo,item.sha256)
     if(!exists(dst))copy(from,dst)
     assert(sha(dst)===item.sha256);objectIds.add(item.sha256)
     input=Buffer.from(pointer(item))
   }else input=fs.readFileSync(from)
   const oid=git(repo,['hash-object','-w','--stdin'],{input})
   assert(sha1.test(oid))
   if(existing&&!replaced.includes(existing)&&existing.oid!==oid&&!['README.md','AGENTS.md','开始阅读.html'].includes(n))throw Error('existing file conflict '+n)
   updates.push('100644 '+oid+'\t'+n+'\0')
 }
 git(repo,['update-index','-z','--index-info'],{input:Buffer.from(updates.join(''))})
 const tree=git(repo,['write-tree'])
 const commit=git(repo,['commit-tree',tree,...base?['-p',base]:[],'-m',branch+' · '+slug+' '+v])
 assert(sha1.test(commit))
 git(repo,['update-ref',keys[branch],commit,'0'.repeat(40)])
 git(repo,['update-ref',isAssets?keys.assetTag:keys.worldTag,commit,'0'.repeat(40)])
 const after=s.tree(repo,commit)
 assert(after.length===new Set([...previous.filter(x=>!replaced.includes(x)).map(x=>x.name),...names]).size)
 for(const item of previous)if(!replaced.includes(item)&&!names.includes(item.name))assert(after.some(x=>x.name===item.name&&x.oid===item.oid),'unrelated history altered')
 scan(s.dir,repo,{git:true,rev:base?base+'..'+commit:commit,env:s.env})
 return {commit,objects:[...objectIds],count:after.length}
}
export function publicRefs(s,repo,plan){
 const {git}=s,{slug,v,before,commits,assets,objectIds}=plan
 const keys=references(slug,v)
 s.target(repo)
 for(const [k,ref]of Object.entries(keys)){
   const actual=git(repo,['rev-parse',ref])
   assert.equal(actual,['main','worldTag'].includes(k)?commits.main:commits.assets,'local candidate changed')
 }
 const current=s.heads(slug,v)
 checkRefs(before,current,commits)
 const pending=['assets','main','assetTag','worldTag'].filter(k=>current[k]!==commits[['main','worldTag'].includes(k)?'main':'assets'])
 if(!pending.length)return current
 const summary=new Set(assets.map(x=>x.sha256))
 assert(objectIds.length===summary.size&&objectIds.every(x=>summary.has(x)&&sha(lfsPath(repo,x))===x))
 if(s.access==='write')allowance(binding(),binding(true).budget,assets)
 else assert.equal(s.access,'mock')
 // No repository hooks. Only transfer the exact OIDs already checked in the candidate.
 for(let i=0;i<objectIds.length;i+=100)git(repo,['lfs','push','--object-id','origin',...objectIds.slice(i,i+100)])
 const fresh=s.heads(slug,v);checkRefs(before,fresh,commits)
 const push=(selection,atomic)=>git(repo,['push','--no-verify','--porcelain',...atomic?['--atomic']:[],'origin',...selection.map(k=>keys[k]+':'+keys[k])])
 try{push(pending,true)}
 catch(e){
   if(!/does not support.*atomic|atomic.*not supported/i.test(e.message))throw e
   for(const k of pending){checkRefs(before,s.heads(slug,v),commits);push([k],false)}
 }
 const after=s.heads(slug,v)
 checkRefs(before,after,commits,true)
 return after
}
export function pullProject(s,repo,slug,assets){
 const {git}=s,base='worlds/'+validateSlug(slug)+'/',folder=join(repo,base)
 s.target(repo)
 assert(read(join(repo,'.gitattributes'))===attributes,'invalid LFS attributes')
 assert(!exists(join(repo,'.git/lfs/objects'))||!walk(join(repo,'.git/lfs/objects')).length,'non-empty LFS cache')
 const entries=walk(folder)
 assert.equal(entries.length,assets.length,'missing or undeclared pointer')
 for(const item of assets){
   const p=safe(folder,join(folder,safeName(item.path)))
   assert(read(p)===pointer(item),'unexpected LFS pointer '+item.path)
 }
 assert(['mock','read'].includes(s.access))
 if(s.access==='read')allowance(binding(),binding(true).budget,assets,{pulls:1})
 // Local configuration applies only inside this temporary, empty clone.
 for(const [key,val] of [['filter.lfs.process','git-lfs filter-process'],['filter.lfs.clean','git-lfs clean -- %f'],['filter.lfs.smudge','git-lfs smudge -- %f'],['filter.lfs.required','true']])git(repo,['config',key,val])
 const env={...s.env};delete env.GIT_LFS_SKIP_SMUDGE
 git(repo,['lfs','pull','--include='+base+'**','--exclude=','origin'],{env})
 verifyFiles(folder,assets,true)
 for(const item of assets)assert(sha(lfsPath(repo,item.sha256))===item.sha256,'unverified local LFS object')
 return folder
}
