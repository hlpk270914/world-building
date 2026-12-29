// Publish a workflow update without opening, replacing or retagging a world.
// A kit tag is a direct child of the operator-pinned main commit. Only the
// allowlisted source set and a new immutable ZIP can change. No LFS commands.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join,root,hash,sha,create,runTask,workspace,now,copy,json,mkdir,write,publicSpec,version} from './job.mjs'
import {binding,remoteStatus,session,mockRemote} from './git.mjs'
import {archiveBytes,publicKit,archiveName,checkNames} from './package.mjs'
import {scanSnapshot,scan} from './guard.mjs'
import {catalog} from './audit.mjs'

const oid=/^[0-9a-f]{40}$/
const main='refs/heads/main',assets='refs/heads/assets'
const isSource=n=>['README.md','AGENTS.md','开始阅读.html'].includes(n)||n.startsWith('toolkit/')
function remote(s,tag){
 const result={}
 for(const line of s.git(s.dir,['ls-remote','--refs',s.origin,main,assets,tag]).split(/\r?\n/).filter(Boolean)){
    const [id,k]=line.split('\t')
    assert([main,assets,tag].includes(k)&&oid.test(id)&&!result[k],'unexpected reference')
    result[k]=id
 }
 assert(result[assets]&&result[main],'initialise through an approved world release first')
 return result
}
async function manifest(d,local){
 const stage=mkdir(join(d,'approved')),paths=publicKit(),bundle='releases/'+archiveName()
 for(const [name,file] of paths){
    assert(isSource(name),'outside allowlist')
    copy(file,join(stage,name))
 }
 const packed=archiveBytes(paths)
 if(!local)assert.equal(sha(join(root,archiveName())),hash(packed),'verify the exact workflow ZIP before shipping')
 const files=new Map(Array.from(paths,([n])=>[n,join(stage,n)]))
 assert(hash(archiveBytes(files))===hash(packed),'workflow changed while staging')
 files.set(bundle,write(join(stage,bundle),packed))
 const report=await scanSnapshot(d,stage,mkdir(join(d,'no-assets')))
 return {files,bundle,report,packageSHA:hash(packed),bytes:packed.length}
}
function publishIndex(s,base,tag,m){
 const repo=s.initialize('main')
 const prior=s.fetch(repo,main,base,{checkout:false,shallow:false})
 const old=prior.map(r=>r.name)
 assert(!old.includes(m.bundle),'existing release archive')
 for(const n of old)if(isSource(n))assert(m.files.has(n),'unrecognised path in upstream workflow '+n)
 const keys=new Set([...old,...m.files.keys()])
 checkNames([...keys])
 s.git(repo,['read-tree',base])
 const updates=[]
 for(const [n,f]of m.files){
    const id=s.git(repo,['hash-object','-w','--stdin'],{input:fs.readFileSync(f)})
    assert(oid.test(id))
    updates.push('100644 '+id+'\t'+n+'\0')
 }
 s.git(repo,['update-index','-z','--index-info'],{input:Buffer.from(updates.join(''))})
 const tree=s.git(repo,['write-tree'])
 const commit=s.git(repo,['commit-tree',tree,'-p',base,'-m','Toolkit '+tag.split('/').at(-1)])
 assert(oid.test(commit))
 for(const ref of [main,tag])s.git(repo,['update-ref',ref,commit,'0'.repeat(40)])
 ensureSame(s,repo,base,commit,m)
 scan(s.dir,repo,{git:true,rev:base+'..'+commit,env:s.env})
 s.target(repo)
 return {repo,commit}
}
function ensureSame(s,repo,base,commit,m){
 const parents=s.git(repo,['rev-list','-n','1','--parents',commit])
 assert.equal(parents,commit+' '+base,'unexpected workflow parent')
 const before=s.tree(repo,base),after=s.tree(repo,commit),table=new Map(after.map(v=>[v.name,v.oid]))
 const changed=s.git(repo,['diff-tree','-r','--no-commit-id','--name-only','-z',base,commit],{encoding:null}).toString('utf8').split('\0').filter(Boolean)
 assert(!before.some(v=>v.name===m.bundle)&&changed.includes(m.bundle))
 assert(changed.every(n=>m.files.has(n)),'unapproved change')
 for(const v of before)if(!m.files.has(v.name))assert.equal(table.get(v.name),v.oid,'protected blob changed')
 for(const [n,file] of m.files){
    assert(table.has(n),'missing workflow file')
    const content=s.git(repo,['cat-file','blob',table.get(n)],{encoding:null})
    assert.equal(hash(content),sha(file),'digest mismatch '+n)
 }
 assert.equal(table.size,new Set([...before.map(r=>r.name),...m.files.keys()]).size)
 return {sourceFiles:m.files.size-1,changed:changed.length,preserved:before.filter(v=>!m.files.has(v.name)).length,tree:table.size}
}
function verify(s,tag,parent,commit,m,assetHead){
 const h=remote(s,tag)
 assert(h[tag]===commit&&h[main]===commit&&h[assets]===assetHead,'verify exact public refs before continuing')
 const repo=s.initialize('confirm')
 s.fetch(repo,tag,commit,{checkout:false,shallow:false})
 return ensureSame(s,repo,parent,commit,m)
}
function advance(s,tag,initial,update){
 assert(!initial[tag],'immutable tag already exists')
 s.target(update.repo)
 assert.deepEqual(remote(s,tag),initial,'upstream moved')
 s.git(update.repo,['push','--atomic','--porcelain','origin',main+':'+main,tag+':'+tag])
}
async function rehearsal(d,tag,m){
 const url=mockRemote(d),seed=session(join(d,'initial'),url,'mock')
 const repo=seed.initialize('main')
 const demo=seed.git(repo,['hash-object','-w','--stdin'],{input:Buffer.from('local exercise\n')})
 seed.git(repo,['read-tree','--empty'])
 seed.git(repo,['update-index','--add','--cacheinfo','100644,'+demo+',worlds/retained/info.md'])
 const t=seed.git(repo,['write-tree'])
 const base=seed.git(repo,['commit-tree',t,'-m','local sample'])
 const a=seed.git(repo,['commit-tree',t,'-m','local asset head'])
 seed.git(repo,['push','origin',base+':'+main,a+':'+assets])
 const s=session(join(d,'write'),url,'mock'),initial=remote(s,tag)
 const result=publishIndex(s,base,tag,m)
 assert.throws(()=>advance(s,tag,{...initial,[main]:'0'.repeat(40)},result),/upstream moved/)
 advance(s,tag,initial,result)
 assert.throws(()=>advance(s,tag,remote(s,tag),result),/immutable tag/)
 const proof=verify(session(join(d,'verify'),url,'mock'),tag,base,result.commit,m,a)
 return {offline:true,staleHeadBlocked:true,duplicateTagBlocked:true,...proof}
}
export async function shipKit(base,opt){
 const dry=opt['dry-run']===true
 assert(Object.keys(opt).length===1&&(dry||opt.approved)&&(!dry||!base),'use release-kit --dry-run or an explicitly approved version and pinned main')
 const v=version('v'+publicSpec()),tag='refs/tags/toolkit/'+v
 if(!dry)assert(oid.test(base)&&v===opt.approved,'approved kit version and 40-digit base required')
 await catalog(false)
 const task=create('toolkit-update')
 console.log('workflow '+task)
 return runTask(task,'release-kit',{version:v,dry,base},async j=>{
    const d=workspace(j,'package'),m=await manifest(d,dry)
    const details={version:v,tag,package:m.bundle,sha256:m.packageSHA,bytes:m.bytes,scan:m.report,lfsBytes:0}
    let proof
    if(dry)proof=await rehearsal(d,tag,m)
    else{
       const b=binding(true),owner=await remoteStatus(b)
       const read=session(join(d,'read'),b.read),initial=remote(read,tag)
       let commit=initial[tag]
       if(!commit){
          assert.equal(initial[main],base,'upstream advanced since review')
          const s=session(join(d,'write'),b.push,'write')
          assert.deepEqual(remote(s,tag),initial,'SSH / HTTPS disagree')
          const plan=publishIndex(s,base,tag,m)
          commit=plan.commit
          json(join(d,'planned.json'),{...details,base,commit})
          console.log('planned '+commit)
          advance(s,tag,initial,plan)
          assert.deepEqual(remote(s,tag),{...initial,[main]:commit,[tag]:commit})
       }
       const test=session(join(d,'anonymous'),b.read)
       proof={owner,base,commit,assets:initial[assets],...verify(test,tag,base,commit,m,initial[assets]),anonymous:true}
    }
    const receipt={...details,...proof,completed:now()}
    json(join(d,'receipt.json'),receipt)
    console.log(JSON.stringify(receipt))
    return receipt
 })
}
