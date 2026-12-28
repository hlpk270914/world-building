import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join,kit,root,runs,reg,obj,sha,exists,stat,json,now,runPath,open,safe,identity,sig,inventory,immutable,command,entries,toolEnvironment} from './job.mjs'

export function planFiles(j){
 const out=Object.entries(j.data.files).map(([path,v])=>({path,...v,reason:path.startsWith('project/')?'recoverable project after verified release':'generated only for this run'}))
 return {count:out.filter(x=>!x.dir).length,bytes:out.reduce((s,e)=>s+(e.size||0),0),inventory:out}
}
export function checkFreeze(j,files){
 for(const [n,entry] of Object.entries(files)){
   if(n==='events.jsonl'||n==='state.json')continue
   const p=j.at(n)
   assert(exists(p),'frozen file missing '+n)
   const s=stat(p)
   if(entry.dir)assert(s.isDirectory()&&[s.dev,s.ino].join('-')===entry.id,'directory changed '+n)
   else assert(identity(p)===entry.id&&sha(p)===entry.sha256,'file changed after freeze '+n)
 }
}
export function protectResults(j){
 const d=j.data.finished
 if(d){
   const p=safe(root,join(root,d.folder))
   assert.equal(p,join(root,'finished',j.slug,d.version))
   assert.deepEqual(entries(p),d.files,'finished version changed')
 }
}
export function checkTicket(data){
 const proof=data.recovered
 assert(proof?.remote==='public'&&proof.commits?.main?.length===40&&proof.commits?.assets?.length===40&&proof.hashes&&proof.web&&proof.video&&proof.model&&proof.controls&&proof.final,'no complete public recovery proof')
 assert(!data.pending&&data.status==='ok','unresolved operation')
}
export async function cleanRun(tag,{preview=false}={}){
 const info=runPath(tag),{rid,record,dir,slug}=info
 const lock=record+'.lock',ticket=safe(root,join(reg,rid+'.prune.json'))
 assert(!exists(lock),'active task')
 fs.writeFileSync(lock,JSON.stringify({pid:process.pid,rid,op:'prune'}),{flag:'wx'})
 try{
   const data=obj(record)
   assert(data.rid===rid&&data.slug===slug)
   const again=exists(ticket)
   const old=again&&obj(ticket)
   if(again)assert(old.ledger===sha(record)&&old.rid===rid&&old.slug===slug,'previous ticket no longer applies')
   if(!preview)checkTicket(data)
   if(exists(dir)){
     const j=open(tag)
     protectResults(j)
     if(!again||!old.verified)immutable(j)
     else for(const [path,f]of Object.entries(inventory(j,true)))assert.deepEqual(f,data.files[path],'changed since stopped cleanup '+path)
     if(!again&&data.recovered?.snapshot)checkFreeze(j,obj(j.at(data.recovered.snapshot)))
   }else assert(again&&old.verified,'missing run directory')
   const plan={rid,slug,at:now(),ledger:sha(record),verified:!preview,resuming:!!old?.verified}
   if(preview&&old?.verified)throw Error('complete prior transaction first')
   json(ticket,plan)
   const args=['-NoLogo','-NoProfile','-NonInteractive','-File',join(kit,'private/prune.ps1'),'-Id',rid,'-PlanHash',sha(ticket)]
   if(!preview)args.push('-Apply')
   const r=command('pwsh',args,{timeout:3600000,env:toolEnvironment(reg)})
   if(preview)return r
   assert(!exists(dir)&&!exists(record)&&!exists(ticket))
   return JSON.parse(r)
 }finally{
   if(exists(lock)&&obj(lock).pid===process.pid)fs.unlinkSync(lock)
   if(preview&&exists(ticket)&&!obj(ticket).verified)fs.unlinkSync(ticket)
 }
}
