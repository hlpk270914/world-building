import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {kit,root,runtime,local,join,exists,read,obj,sha,hash,sig,executable,command,walk,json,rel,workspace,safe,safeName,now,params,stat} from './job.mjs'

const permitted=new Set(['MIT','Apache-2.0','BSD-3-Clause','BSD-2-Clause','0BSD','ISC','MPL-2.0','LGPL-3.0-or-later','GPL-2.0-or-later','GPL-3.0-or-later','Zlib','CC0-1.0','OFL-1.1','Unlicense','BSL-1.0','GPL-3.0-with-GCC-exception','PSF-2.0','GPL-2.0-only','Artistic-2.0','bzip2-1.0.6','Unicode-3.0'])
export function screen(entry,material=false){
 const license=entry.license||''
 if(!license||!entry.source||!entry.terms||!(/^[a-f\d]{64}$/.test(entry.digest||'')||/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.digest||'')))return 'unverified'
 if(!/^https:\/\//.test(entry.source)&&entry.source!=='original')return 'rejected'
 if(entry.fee||entry.restricted||entry.onlineRequired||entry.redistributable===false||!license.split(' AND ').every(x=>permitted.has(x)))return 'rejected'
 if(material&&!['CC0-1.0','OFL-1.1'].includes(license))return 'rejected'
 return 'pass'
}
export function verifyLicense(item,material=false){
 const result=screen(item,material)
 assert(result==='pass',result+' '+(item.name||'missing name'))
 return item
}
export const filesFor=(mode)=>mode==='quay'?['fine_grained_wood','rough_wood','seaworn_stone_tiles','grey_plaster_02','mossy_stone_wall','kloofendal_misty_morning_puresky']:mode==='rain'?['fine_grained_wood','asphalt_02','seaworn_stone_tiles','kloofendal_misty_morning_puresky']:[]
export function needed(config){
 const use=config.textures||filesFor(config.style)
 const all=obj(join(kit,'materials.lock.json'))
 const results=all.filter(x=>config.cast&&x.name.startsWith('people/')||use.includes(x.name.split('-')[0]))
 for(const n of use)assert(results.some(x=>x.name.startsWith(n+'-')),'unlisted texture '+n)
 return results
}
function match(p,digest){
 assert(exists(p)&&stat(p).isFile()&&stat(p).nlink===1n&&sha(p)===digest,'hash or file mismatch '+path.basename(p))
}
export function materialFile(a){
 const loc=join(runtime,'materials'),p=safe(loc,join(loc,safeName(a.name)))
 match(p,a.sha256);assert(Number(stat(p).size)===a.bytes)
 return p
}
function npmRecords(deep){
 const lock=obj(join(kit,'package-lock.json')),user=obj(join(kit,'package.json')),data=[]
 assert.deepEqual(user.dependencies,lock.packages[''].dependencies,'npm lock differs')
 for(const [k,v] of Object.entries(lock.packages)){
   if(!k)continue
   const name=k.split('node_modules/').at(-1)
   assert(/^https:\/\/registry\.npmjs\.org\//.test(v.resolved)&&v.integrity.startsWith('sha512-'))
   const folder=join(kit,safeName(k)),installed=exists(folder)
   if(!installed&&!v.optional)throw Error('missing dependency '+k)
   const pkg=installed?obj(join(folder,'package.json')):{}
   if(installed)assert(pkg.version===v.version&&pkg.name===name,'npm package mismatch in '+k)
   let terms=installed?fs.readdirSync(folder).find(s=>/^(licen[sc]e|copying)(\.|$)/i.test(s)):null
   let files
   if(installed&&deep){
     files=walk(folder).filter(p=>!rel(folder,p).startsWith('node_modules/')).map(p=>[rel(folder,p),sha(p)]).sort()
   }
   const use=['three','meshoptimizer'].includes(name)
   data.push(verifyLicense({name,version:v.version,license:v.license,source:v.resolved,digest:v.integrity,
    terms:terms?k+'/'+terms:'https://spdx.org/licenses/'+v.license.split(' ')[0]+'.html',
    author:typeof pkg.author==='string'?pkg.author.replace(/<[^>]*>/g,'').trim():pkg.author?.name||'Upstream contributors',
    use:!installed?'optional, other target':use?'WebGL runtime or conditional decoder':'tool or type dependency',
    distributed:use,installed,modified:false,files:files?.length,treeDigest:files?sig(files):undefined,notice:use?'include upstream license':'local tool only'}))
 }
 return data
}
function imageTools(){
 const lock=obj(join(kit,'tools.lock.json')),list=[]
 for(const [k,v] of Object.entries(lock)){
   const file=executable(k)
   const proof=join(runtime,k,'origin.json')
   if(k==='codecs'){
     let ref=v
     if(exists(proof)){
       const b=obj(proof)
       assert(b.script===sha(join(kit,'build/cpu-codecs.sh'))&&b.sources===sha(join(kit,'sources.lock.json')),'codec recipe changed')
       ref=b
     }
     match(file,ref.executable);match(executable('ffprobe'),ref.ffprobe);match(join(runtime,k,'libwinpthread-1.dll'),ref.pthreads)
     const version=command(file,['-version'])
     assert(version.includes('ffmpeg version '+v.version)&&version.includes('--disable-network')&&version.includes('--disable-autodetect')&&version.includes('--enable-libx264')&&!/--enable-(nonfree|cuda|nvenc|amf|qsv|d3d|lib(?!x264))/.test(version),'unexpected codec build')
     list.push({name:'ffprobe',...v,digest:ref.ffprobe,distributed:false,modified:false,notice:'CPU verification',build:version.split(/\r?\n/).find(x=>x.startsWith('configuration'))})
   }else{
     const b=obj(proof)
     assert(v.sha256===b.sha256&&v.executable===b.executable,'unverified binary origin '+k)
     match(file,v.executable)
     if(k==='basisu'){
       assert(b.script===sha(join(kit,v.recipe)),'texture recipe changed')
       const info=command(file,['-version'])
       assert(info.includes('v'+v.version)&&info.includes('OpenCL: 0')&&info.includes('Zstandard support: 1'),'unsupported UASTC tool')
     }
     if(k==='chromium')assert(!exists(join(path.dirname(file),'d3dcompiler_47.dll')),'use the existing OS D3D compiler')
     if(k==='blender')assert(exists(join(runtime,k,v.licenseFile)))
   }
   list.push(verifyLicense({name:k,...v,digest:sha(file),distributed:false,modified:k==='chromium'?'omitted optional d3dcompiler_47.dll':false,notice:'use upstream license and matching sources for redistribution'}))
 }
 return list
}
export function hostComponents(){
 const catalog=obj(join(kit,'build/host.lock.json'))
 const observed=JSON.parse(command('pwsh',['-NoProfile','-NonInteractive','-File',join(kit,'build/check-host.ps1')]))
 const entries=catalog.items.map(i=>{
    verifyLicense({...i,digest:i.sha256})
    assert.equal(observed[i.name]?.sha256,i.sha256,'review changed host component '+i.name)
    return i
 })
 assert.equal(entries.length,Object.keys(observed).length)
 return entries
}
let validated=false
export function beforeLoad(){
 const file=join(kit,'build/runtime.lock.json')
 assert(exists(file),'reviewed binary list missing')
 verifyRuntime(obj(file),true)
 const host=obj(join(kit,'build/host.lock.json'))
 assert.equal(host.items.find(i=>i.name==='node').sha256,sha(process.execPath),'unreviewed Node executable')
 validated=true
}
// Exact WOFF2 face as shipped with Blender. The OpenType name table
// identifies Noto Sans CJK SC release 2.004 and its OFL distribution.
export function typeface(){
 const item=verifyLicense({
   name:'Noto Sans CJK SC Regular',version:'2.004',author:'© 2014-2021 Adobe (http://www.adobe.com/). Noto is a trademark of Google Inc.',
   source:obj(join(kit,'tools.lock.json')).blender.url,
   file:'blender/blender-5.2.6-windows-x64/5.2/datafiles/fonts/Noto Sans CJK Regular.woff2',
   digest:'264ed9286faf7d057e44574c98bb7ea566d337095474fadb1e6fe3bcad2d982b',
   license:'OFL-1.1',terms:'https://github.com/notofonts/noto-cjk/blob/main/Sans/LICENSE',
   licenseFile:'blender/blender-5.2.6-windows-x64/license/spdx/OFL-1.1.txt',
   licenseDigest:'0d4fe5bc00f05cd54c6f4cab983e1d4f412f000e4cb80fb58b913a5c1fb50cb2',
   purpose:'offline type and generated sign textures',modified:'Project-specific Quay Sans CJK SC subset by lib/lettering.mjs. The original is used for fullFont or when the subset does not fit.',distributed:true,
   inWorkflowZIP:false,notice:'Keep attribution, OFL terms and metadata. Subsets retain the OFL and use a different family name. The source WOFF2 is read-only.'
 },true)
 assert(sha(join(runtime,item.file))===item.digest&&sha(join(runtime,item.licenseFile))===item.licenseDigest,'font or OFL changed')
 return item
}
export function productionAudit(config,{deep=false}={}){
 if(!validated)beforeLoad()
 const tools=imageTools(),host=deep?hostComponents():undefined
 const ingredients=Object.entries(obj(join(kit,'sources.lock.json'))).map(([n,e])=>verifyLicense({name:n,...e,source:e.url,digest:e.sha256,modified:false,distributed:false,notice:'build source only'}))
 const npm=npmRecords(deep),materials=needed(config).map(a=>{
   materialFile(a)
   return verifyLicense({...a,digest:a.sha256,version:a.sha256,modified:'material recipe',distributed:true,notice:'credit provided, CC0'},true)
 })
 const extra=join(kit,'build/runtime.lock.json')
 if(config.cast){
   const origin=read(join(runtime,'mpfb/mpfb/blender_manifest.toml'))
   assert(origin.includes('2.0.18')&&origin.includes('GPL-3.0-or-later'))
   assert(read(join(runtime,'mpfb/LICENSE.ASSETS.md')).includes('CC0'))
 }
 assert(exists(extra),'no reviewed runtime manifest')
 const expected=obj(extra)
 verifyRuntime(expected,false)
 for(const item of npm.filter(x=>x.installed&&deep))assert(expected.npm[item.name+'@'+item.version]===item.treeDigest,'npm content changed '+item.name)
 return {schema:2,at:now(),scope:config.style,deep,host,zeroFee:true,tools,ingredients,npm,materials,fonts:[typeface()],
  limits:['OS, existing system drivers and background security injections are not packaged.','Pinned Windows x64 target. Upstream packages may include optional inactive backends. Only the CPU and WebGL paths in this audit are supported.','A missing source, hash or approved license is a stop. New tool versions require a reviewed lock.']}
}
export function auditRun(j,deep=true){
 const dir=workspace(j,'audit')
 const result=productionAudit(params(j),{deep})
 json(join(dir,'foss.json'),result)
 j.data.audit={file:rel(j.dir,join(dir,'foss.json')),at:result.at,deep}
 console.log(JSON.stringify({at:result.at,tools:result.tools.length,sourceArchives:result.ingredients.length,installed:result.npm.filter(o=>o.installed).length,materials:result.materials.length,report:j.data.audit.file}))
 return result
}
export function releaseCredits(config,font){
 const face=typeface()
 const changes=font?.modified?font.family+' · project subset of '+face.name+' by World Toolkit. OFL-1.1. Character map and unused outlines reduced, family renamed. Original copyrights and licence retained.\n'+font.sha256+'\n':''
 const raw=read(join(kit,'node_modules/three/LICENSE'))+'\n\n'+changes+[face.name+' '+face.version,face.author,face.terms,read(join(runtime,face.licenseFile))].join('\n')
 let mesh=''
 if(config.basis)mesh='\n\nKTX2Loader · Three.js / Basis Universal (Binomial LLC) / ktx-parse + zstddec (Don McCurdy) / Zstandard\n'+
   ['Apache-2.0','ktx-parse','zstddec','zstd','emscripten'].map(n=>read(join(kit,'notices',n+'.txt'))).join('\n')
 if(config.decoder||config.style==='quay')mesh+='\n\nmeshoptimizer\n'+read(join(kit,'node_modules/meshoptimizer/LICENSE.md'))
 const items=needed(config)
 return 'Three.js r188\n'+raw+mesh+(config.cast?'\n\nMPFB 2.0.18 · bundled core assets CC0-1.0. MPFB code is not in the player.\nhttps://github.com/makehumancommunity/mpfb2/blob/d0a32e57a7f915cb2f2b95410e2117648c7bbb7e/LICENSE.md\n':'')+
  (items.length?'\n\nMaterial references / CC0-1.0\n'+items.map(x=>[x.name,x.author,x.source,x.license,x.sha256].join('   ')).join('\n')+'\nhttps://creativecommons.org/publicdomain/zero/1.0/\n':'')
}
export function hostFacts(){
 const v=(exe,args)=>command(exe,args).split(/\r?\n/)[0]
 const b=join(local,'binding.json')
 const bound=exists(b)?obj(b):null
 const verified=bound&&bound.branch==='main'&&bound.assets==='assets'&&bound.read==='https://github.com/'+bound.repository+'.git'&&bound.push==='git@world-building-origin:'+bound.repository+'.git'
 const d=fs.statfsSync(root)
 return {date:now(),platform:process.platform,arch:process.arch,system:os.release(),cpu:os.cpus()[0].model,
 ramGiB:+(os.totalmem()/2**30).toFixed(2),freeGiB:+(d.bavail*d.bsize/2**30).toFixed(2),
 node:process.version,three:obj(join(kit,'node_modules/three/package.json')).version,git:v('git',['--version']),lfs:v('git',['lfs','version']),
 blender:v(executable('blender'),['--version']),ffmpeg:v(executable('ffmpeg'),['-version']),ffprobe:v(executable('ffprobe'),['-version']),gitleaks:v(executable('gitleaks'),['version']),
 binding:verified?'repository-specific mapping present; no network check':'missing or invalid',network:false}
}
export function trackedFiles(){
 const ignore=new Set(['blender/origin.json','chromium/origin.json','gitleaks/origin.json','codecs/origin.json','basisu/origin.json'])
 const folders=['blender','chromium','gitleaks','mpfb','codecs']
 if(exists(join(runtime,'basisu')))folders.push('basisu')
 const out={}
 const gather=(base,dir)=>{
   const d=join(base,dir)
   if(!exists(d))throw Error('incomplete installation '+dir)
   for(const e of fs.readdirSync(d,{recursive:true,withFileTypes:true})){
     const file=join(e.parentPath,e.name),name=rel(base,file)
     assert(!e.isSymbolicLink()&&(e.isFile()||e.isDirectory()),'unexpected linked component')
     if(!e.isFile()||ignore.has(name)||name==='node_modules/.package-lock.json')continue
     out[name]=file
   }
 }
 for(const n of folders)gather(runtime,n)
 gather(kit,'node_modules')
 return out
}
export function runtimeIndex(expected){
 // Do not use filenames as credential-like keys with digest values.
 // Explicit fields distinguish filenames, SHA-256 digests, and API keys.
 assert.equal(expected.format,2,'unexpected runtime lock version')
 const index=Object.create(null)
 for(const {path,sha256} of expected.binaries){
   assert(typeof path==='string'&&path&&!(path in index)&&/^[0-9a-f]{64}$/.test(sha256),'duplicate or invalid runtime entry')
   index[path]=sha256
 }
 return index
}
export function verifyRuntime(expected,deep,files=trackedFiles()){
 const index=runtimeIndex(expected)
 assert(expected.target===process.platform+'-'+process.arch,'unsupported platform')
 const set=new Set(Object.keys(index))
 for(const [k,f] of Object.entries(files)){
   assert(set.delete(k),'unreviewed dependency or plugin '+k)
   // Generated CPU tools have their own recipe and local binary digests.
   if(/^(codecs|basisu)\//.test(k))continue
   if(deep||/(chrome\.dll|io_scene_gltf2\/__init__\.py|mpfb\/mpfb\/__init__\.py|\.node|\.pyd|\.wasm)$/.test(k))match(f,index[k])
 }
 if(set.size)throw Error('component missing '+[...set][0])
}
export function seal(){
 const binaries=Object.entries(trackedFiles()).map(([path,file])=>({path,sha256:sha(file)}))
 return {format:2,target:'win32-x64',npm:Object.fromEntries(npmRecords(true).filter(x=>x.installed).map(x=>[x.name+'@'+x.version,x.treeDigest])),binaries}
}

// A fresh deep inspection is compared by content. Preserve the previous
// inspection timestamp and the immutable release ZIP on an identical rerun.
export function catalog(refresh=false){
 const materials=obj(join(kit,'materials.lock.json'))
 const report=productionAudit({style:'quay',cast:true,textures:[...new Set(materials.filter(t=>!t.entry).map(t=>t.name.split('-')[0]))]},{deep:true})
 for(const v of report.tools.concat(report.ingredients,report.host)){
  v.author=v.author||v.name+' upstream project and contributors'
  v.purpose=v.purpose||v.name
  v.sourceObligation='Not in the workflow archive. Refer to the pinned upstream terms when redistributing a tool.'
  v.shipped=false
 }
 for(const v of report.npm){
  v.inWorkflowZIP=false
  v.distributed=v.name==='three'?'bundled in web players':v.name==='meshoptimizer'?'quay secondary-view mesh simplifier and optional meshopt decoder variants':['ktx-parse','zstddec'].includes(v.name)?'only embedded Three.js adapter components in KTX variant':false
  v.attribution=v.notice=v.distributed?'Preserve the upstream notices in the web credits.':'Build dependency or other-platform optional package. No runtime redistribution.'
 }
 for(const v of report.materials){
  v.inWorkflowZIP=false;v.distributed='Selected derived textures or character meshes only in matching web players'
  v.purpose=v.channel||v.name;v.sourceObligation='CC0-1.0. Provide provenance. No website UI or previews.'
 }
 report.coverage={testedTarget:'Windows x64',policy:'Only locked host entry points and local open-source production tools. No remote computation. No new expenditure.',distribution:'Tools and npm modules excluded. Sources, lockfiles, adaptation code, build instructions and applicable notices in the workflow archive. Open web packages carry their own credits.',components:'build/runtime.lock.json',componentsDigest:sha(join(kit,'build/runtime.lock.json'))}
 report.scope='complete local toolkit including both CC0 presets and optional compression paths'
 report.transcoders=['basis_transcoder.js','basis_transcoder.wasm'].map(n=>({name:n,author:'Binomial and contributors',version:'three r188 copy',source:'https://github.com/mrdoob/three.js/blob/r188/examples/jsm/libs/basis/'+n,digest:sha(join(kit,'node_modules/three/examples/jsm/libs/basis',n)),license:'Apache-2.0',terms:'toolkit/notices/Apache-2.0.txt',purpose:'KTX2 optional embedded decoder',modified:n.endsWith('js')?'CSP patch by lib/basis-wrapper.mjs':false,distributed:'Only in KTX comparison builds',notice:'Retain Apache license and changes, JS loader notices. No binary in the workflow ZIP.'}))
 report.notices=['Apache-2.0','emscripten','zstd','ktx-parse','zstddec'].map(name=>({name,path:'notices/'+name+'.txt',sha256:sha(join(kit,'notices',name+'.txt')),role:'unmodified notice in workflow source and optional KTX2 pages'}))
 report.notices[1].source='https://raw.githubusercontent.com/emscripten-core/emscripten/main/LICENSE'
 report.notices[1].checked='2026-12-27'
 report.notices[1].license='MIT OR NCSA'
 const file=join(kit,'THIRD_PARTY.json')
 const prior=exists(file)?obj(file):null
 const equal=prior&&typeof prior.at==='string'&&sig({...prior,at:report.at})===sig(report)
 if(!equal){
    assert(refresh,'catalog differs. Review the sources, locked components and version before running catalog --refresh')
    json(file,report)
 }
 console.log(JSON.stringify({checked:report.at,catalogued:equal?prior.at:report.at,changed:!equal,
    host:report.host.length,tools:report.tools.length,ingredients:report.ingredients.length,
    installed:report.npm.filter(t=>t.installed).length,npm:report.npm.length,materials:report.materials.length,
    fonts:report.fonts.length,notices:report.notices.length,sha256:sha(file)}))
}
