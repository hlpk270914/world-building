import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {zipSync,unzipSync} from 'fflate'
import {kit,root,read,join,obj,sha,hash,exists,rel,walk,write,safe,safeName,publicSpec,entries,copy,json,mkdir,stat} from './job.mjs'

const files={
 '':'AGENTS.md README.md THIRD_PARTY.md THIRD_PARTY.json world.mjs play.mjs bootstrap.ps1 package.json package-lock.json materials.lock.json tools.lock.json sources.lock.json tsconfig.json',
 blender:'host/sitecustomize.py bake_actor.py fitting.py hangers.py keeper.py motion.py portable.py reference.py relief.py stage.py surfaces.py tangent.py transfer.py',
 build:'metadata.lock.json host.lock.json check-host.ps1 cpu-codecs.sh cpu-textures.ps1 runtime.lock.json',
 notices:'Apache-2.0.txt ktx-parse.txt zstddec.txt zstd.txt emscripten.txt',
 lib:'audit.mjs basis-wrapper.mjs benchmark.mjs book.mjs browser.mjs build.mjs cells.mjs checks.mjs clean.mjs connections.mjs controls.mjs garment.mjs git.mjs kit-release.mjs gltf.mjs guard.mjs job.mjs lettering.mjs lining.mjs movie.mjs package.mjs pacing.mjs profiling.mjs project.mjs release.mjs response.mjs review.mjs sequence.mjs uastc.mjs variants.mjs',
 presets:'blank.json blank.py keeper.json lamp.json lamp.md lamp.py quay.json quay.md quay.py rain.json rain.md rain.py relay.json relay.md relay.py',
 manual:'archive.html production.html quality.html realtime.html sources.html style.css references.json',
 private:'askpass.ps1 bind.ps1 prune.ps1 record-limit.ps1 with-key.ps1',
 templates:'PROJECT.md story.json sequence.json player-ui.mjs',
 view:'audio.ts blank.ts cast.ts contact.ts core.ts craft.ts elbow.mjs foley.mjs garden.ts lake.ts lamp.ts lanes.mjs nav.ts play.ts player.html prints.ts program.mjs quay.ts rain.ts ref.ts relay.ts river.ts stroke.mjs sun.ts tailor.ts valley.ts world.d.ts'
}
export function publicKit(){
 const paths=new Map()
 for(const [dir,list] of Object.entries(files)){
   for(const name of list.split(' ').filter(Boolean)){
     const p=safe(kit,join(kit,dir,name))
     assert(exists(p)&&stat(p).isFile(),'missing workflow component '+name)
     paths.set(rel(root,p),p)
   }
   if(dir)for(const p of walk(join(kit,dir)))assert(paths.has(rel(root,p)),'unreviewed workflow addition '+rel(root,p))
 }
 for(const name of ['AGENTS.md','开始阅读.html','README.md']){
   const p=safe(root,join(root,name));assert(exists(p),'missing guide '+name);paths.set(name,p)
 }
 return paths
}
export function checkNames(keys){
 const seen=new Set()
 for(const n of keys){
   safeName(n)
   const k=n.normalize('NFC').toLowerCase()
   assert(!k.split('/').some(v=>['__proto__','constructor','prototype','.git','.svn'].includes(v))&&!seen.has(k),'unsafe or duplicate archive name')
   seen.add(k)
 }
}
export function archiveBytes(paths,manifest='文件清单.sha256'){
 const zip=Object.create(null),sums=[]
 checkNames([...paths.keys(),manifest])
 const when=new Date(2020,0,1,0,0,0)
 for(const [n,p] of [...paths.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)){
    const data=fs.readFileSync(p)
    zip[n]=[data,{mtime:when,level:/\.(zip|mp4|png|webp|jpe?g)$/i.test(n)?0:7}]
    sums.push(hash(data)+'  '+n)
 }
 zip[manifest]=[Buffer.from(sums.join('\n')+'\n'),{mtime:when,level:7}]
 const out=Buffer.from(zipSync(zip))
 const check=unzipSync(out)
 assert.equal(Object.keys(check).length,Object.keys(zip).length)
 for(const [n,[data]]of Object.entries(zip))assert(hash(check[n])===hash(data),'archive integrity '+n)
 return out
}
export function materialize(body,empty){
 assert(!exists(empty)||!fs.readdirSync(empty).length,'extract only to an empty directory')
 const files=unzipSync(body)
 const names=Object.keys(files);checkNames(names)
 mkdir(empty)
 for(const n of names)write(safe(empty,join(empty,n)),files[n])
 return names
}
export const archiveName=()=>'world-toolkit-v'+publicSpec()+'.zip'
export function distribute(opt={}){
 const names=publicKit()
 const data=archiveBytes(names)
 const dst=safe(root,join(root,archiveName()))
 if(exists(dst))assert.equal(sha(dst),hash(data),'existing package differs, use a new version')
 else write(dst,data)
 console.log(JSON.stringify({version:publicSpec(),path:rel(root,dst),bytes:data.length,files:names.size+1,sha256:hash(data)}))
 return dst
}
