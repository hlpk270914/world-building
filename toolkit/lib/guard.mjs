import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {zstdDecompressSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {kit,runtime,root,read,join,obj,sha,hash,exists,rel,walk,write,safe,safeName,publicSpec,entries,copy,json,mkdir,stat,toolEnvironment,executable,now} from './job.mjs'
import {blender} from './build.mjs'

export const maxGit=50*1024*1024
const MiB=1024*1024
export function allowance(owner,budget,items,{pulls=3,reserve=25*MiB,at=Date.now()}={}){
 assert(budget&&budget.repositoryId===owner.repositoryId&&budget.owner===owner.repository.split('/')[0],'unverified LFS owner or budget')
 const from=Date.parse(budget.asOf),to=Date.parse(budget.expires)
 assert(from<=at&&at<to&&to-from<=86400000,'LFS budget must be verified within the last 24 hours')
 assert(budget.usageBlocked===true&&budget.hardLimitUSD===0,'LFS must have a verified hard stop at USD 0')
 const {storageGB,storageUsedGB,bandwidthGB,bandwidthUsedGB,sampleLimitBytes}=budget
 assert([storageGB,storageUsedGB,bandwidthGB,bandwidthUsedGB,sampleLimitBytes,pulls,reserve].every(n=>Number.isFinite(n)&&n>=0),'unknown allowance')
 const unique=new Map(items.map(i=>[i.sha256,i.bytes]))
 let bytes=0
 for(const [oid,size]of unique){
   assert(/^[a-f0-9]{64}$/.test(oid)&&Number.isSafeInteger(size)&&size>0&&size<2e9,'invalid or oversized LFS file')
   bytes+=size
 }
 assert(bytes>0&&bytes<=sampleLimitBytes,'LFS exceeds reviewed per-release limit')
 const freeStore=Math.floor((storageGB-storageUsedGB)*1e9),freeNetwork=Math.floor((bandwidthGB-bandwidthUsedGB)*1e9)
 assert(bytes+reserve<=freeStore&&bytes*pulls+reserve<=freeNetwork,'LFS quota too small for new objects and replay')
 return {verified:budget.asOf,expires:budget.expires,unique:unique.size,bytes,pulls,bandwidthBytes:bytes*pulls,spareBytes:reserve,freeStore,freeNetwork,hardStop:0,
  note:'Counts all candidate versions, including anything already present. Public downloads count against owner bandwidth. No workflows or automated downloads. The hard stop must stay active.'}
}
export function sourceRule(entry){
 const {path:n,bytes,sha256,source,author,license,purpose,terms}=entry
 safeName(n)
 assert(/^[a-f0-9]{64}$/.test(sha256)&&Number.isSafeInteger(bytes)&&bytes>0,'source metadata missing')
 assert(author&&purpose&&terms&&entry.public===true,'unconfirmed source')
 assert(license==='original'&&source==='original'||['CC0-1.0','OFL-1.1'].includes(license)&&/^https:\/\//.test(source),'redistribution not established')
 if(/\.(obj|mhmat|mhclo|mhw)$/i.test(n)){
   const origin=obj(join(kit,'materials.lock.json')).find(x=>n==='materials/'+x.name)
   assert(origin&&origin.name.startsWith('people/')&&origin.source===source&&origin.sha256===sha256&&origin.bytes===bytes&&origin.license===license&&license==='CC0-1.0'&&origin.terms===terms,'unregistered human source')
 }else assert(/\.(blend|glb|hdr|exr|png|jpe?g|webp|wav|ogg|flac|woff2?|otf|ttf|ktx2|bin)$/i.test(n),'unreviewed asset format')
 return entry
}
export function inspectStrings(bytes,label,extra=[]){
 const data=Buffer.from(bytes)
 const privateRoots=[root,os.homedir(),...extra].filter(x=>x&&x.length>=5)
 for(const p of privateRoots)for(const t of new Set([p,p.replaceAll('\\','/'),p.replaceAll('\\','\\\\')])){
   for(const enc of ['utf8','utf16le'])assert(data.indexOf(Buffer.from(t,enc))<0,'private path in '+label)
 }
 const s=data.toString('latin1')
 assert(!/(?:[a-z]:[\\/](?:users|documents and settings|windows|temp|programdata|program files)[\\/]|\/(?:Users|home)\/[a-z_][a-z_0-9.-]{1,40}\/|-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|https?:\/\/[^\s\/]{3,90}@)/i.test(s),'personal data or private credentials in '+label)
 if(/\.(glb|blend|json|txt|md)$/i.test(label))assert(!/(?:^|[\x00\s"'])(?:[a-z]:[\\/][^?*|:<>\x00\r\n"']{2,}|\\\\[^\\\s]{2,}\\[^\s]{2,})/i.test(s),'absolute address in '+label)
}
export function blendBytes(src){
 const buf=Buffer.from(src)
 if(buf.subarray(0,7).toString()==='BLENDER')return buf
 const frames=[];let i=0,length=0
 while(i+4<buf.length&&buf.readUInt32LE(i)===0xfd2fb528){
   const {buffer,engine}=zstdDecompressSync(buf.subarray(i),{info:true,maxOutputLength:256*MiB})
   assert(engine.bytesWritten>0,'invalid zstd stream')
   i+=engine.bytesWritten;length+=buffer.length;frames.push(buffer)
   assert(length<2048*MiB,'inspect large projects per asset')
 }
 if(i!==buf.length){
   assert(i+17<=buf.length&&buf.readUInt32LE(i)===0x184d2a5e&&i+8+buf.readUInt32LE(i+4)===buf.length&&buf.readUInt32LE(buf.length-4)===0x8f92eab1,'unknown Blender file trailer')
   assert(buf.readUInt32LE(buf.length-9)===frames.length,'incomplete seek table')
 }
 const out=Buffer.concat(frames)
 assert(out.subarray(0,7).toString()==='BLENDER'&&out.subarray(-48).includes(Buffer.from('ENDB')),'incomplete blend file')
 return out
}
async function imageRights(data,label){
 const meta=await sharp(data).metadata()
 const review=obj(join(kit,'build/metadata.lock.json'))
 const reviewed=review.images[hash(data)]||{}
 const msg='image metadata needs review '+label
 assert(!meta.xmp&&!(meta.comments?.length),msg)
 for(const k of ['exif','iptc','icc']){
   if(!meta[k])continue
   const h=hash(meta[k])
   assert(reviewed[k]===h||k==='exif'&&h===review.resolutionOnly,msg+' '+k)
 }
}
export async function inspectAsset(file,name,scanDir){
 const buf=fs.readFileSync(file)
 inspectStrings(buf,name)
 if(/\.blend$/i.test(name)){
   const raw=blendBytes(buf)
   inspectStrings(raw,name)
   write(join(scanDir,'sources',hash(raw)+'.txt'),fragments(raw))
 }else if(/\.glb$/i.test(name)){
   assert(buf.readUInt32LE(0)===0x46546c67&&buf.readUInt32LE(8)===buf.length)
   const n=buf.readUInt32LE(12),doc=JSON.parse(buf.subarray(20,20+n).toString())
   assert(!doc.buffers?.some(b=>b.uri)&&!doc.images?.some(i=>i.uri),'external glTF data')
   for(const item of doc.images||[]){
     const v=doc.bufferViews[item.bufferView],start=28+n+(v.byteOffset||0)
     if(!item.mimeType?.includes('ktx2'))await imageRights(buf.subarray(start,start+v.byteLength),name)
   }
   write(join(scanDir,'sources',hash(buf)+'.json'),JSON.stringify(doc,null,2))
 }else if(/\.(jpe?g|png|webp)$/i.test(name))await imageRights(buf,name)
}
const fragments=data=>data.toString('latin1').match(/[\x20-\x7e]{5,}/g)?.join('\n')||''
export function verifyFiles(dir,items,assets=false){
 const found=walk(dir)
 assert(found.length===items.length,'unexpected file count or missing asset')
 const paths=new Set(found.map(x=>rel(dir,x)))
 for(const item of items){
   const name=safeName(item.path)
   if(assets)sourceRule(item)
   const f=safe(dir,join(dir,name))
   assert(paths.delete(name)&&exists(f),'absent source '+name)
   const size=Number(stat(f).size)
   if(assets&&size<1024)assert(!read(f).startsWith('version https://git-lfs.github.com/spec/'),'LFS pointer instead of data')
   assert(size===(item.size??item.bytes)&&sha(f)===item.sha256,'size or SHA-256 mismatch '+name)
 }
 assert(!paths.size)
}
export function scan(dir,target,{git=false,rev='',env=toolEnvironment(join(dir,'tmp')),expect=false}={}){
 const exe=executable('gitleaks')
 const report=join(dir,'scan-'+hash(target+rev).slice(0,16)+'.json')
 const args=[git?'git':'dir','--no-banner','--no-color','--redact=100','--max-archive-depth=2','--max-decode-depth=2','--report-format=json','--report-path='+report,'--exit-code=41']
 if(git)args.push('--log-opts='+rev)
 args.push(target)
 const res=spawnSync(exe,args,{windowsHide:true,encoding:'utf8',cwd:dir,env,timeout:180000,maxBuffer:4*MiB})
 if(res.error)throw res.error
 if(![0,41].includes(res.status))throw Error('gitleaks unavailable, code '+res.status)
 if(res.status===41){
   const issues=obj(report).map(x=>x.RuleID+' · '+path.basename(x.File)+':'+x.StartLine)
   if(expect)return issues
   throw Error('secret scan blocked publication '+issues.slice(0,6).join(', '))
 }
 assert(!expect,'expected credential sample was missed')
 return []
}
export async function scanSnapshot(dir,main,assets,env){
 const stage=mkdir(join(dir,'inspection'))
 const blends=[]
 for(const p of walk(assets)){
   if(path.basename(p)==='.gitattributes')continue
   if(p.endsWith('.blend'))blends.push(p)
   await inspectAsset(p,rel(assets,p),stage)
 }
 if(blends.length)await blender(stage,'portable',{files:blends})
 for(const p of walk(main)){
   const n=rel(main,p)
   assert(Number(stat(p).size)<maxGit,'regular Git warning at 50 MiB '+n)
   if(!/\.zip$/.test(n))inspectStrings(fs.readFileSync(p),n)
 }
 for(const f of [main,assets,join(stage,'sources')])if(exists(f))scan(dir,f,{env})
 return {at:now(),main:walk(main).length,assets:walk(assets).length,blends:blends.length?obj(join(stage,'inspection.json')):[],secretHits:0}
}
