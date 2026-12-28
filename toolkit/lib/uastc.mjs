import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {KHRTextureBasisu} from '@gltf-transform/extensions'
import {write,hash,sha,executable,toolEnvironment,command,join,read,kit} from './job.mjs'
import {makeIO,signature,same,validate} from './gltf.mjs'

export async function uastc(src,dst,group='all'){
 const d=path.dirname(dst),io=makeIO(),doc=await io.read(src),r=doc.getRoot(),baseline=signature(doc)
 const textures=[],env=toolEnvironment(join(d,'tmp'))
 const exe=executable('basisu')
 const support=command(exe,['-version'],{env,cwd:d})
 assert(support.includes('OpenCL: 0')&&support.includes('Zstandard support: 1'))
 const channels=new Map()
 for(const m of r.listMaterials())for(const [slot,k]of Object.entries({BaseColor:'color',Normal:'normal',Emissive:'color',MetallicRoughness:'orm',Occlusion:'orm'})){
   const image=m['get'+slot+'Texture']()
   if(!image)continue
   assert(!channels.has(image)||channels.get(image)===k,'texture used with incompatible colour spaces')
   channels.set(image,k)
 }
 for(const [i,t]of r.listTextures().entries()){
    const kind=channels.get(t)
    if(!kind||group!=='all'&&group!==kind)continue
    const [w,h]=t.getSize()
    if(w%4||h%4)continue
    const original=t.getImage()
    const file='t'+i+'.png',out='t'+i+'.ktx2'
    // Decode once. Do not rotate or colour-convert data maps.
    await sharp(original).png().toFile(join(d,file))
    const flags=['-ktx2','-uastc','-uastc_level','3','-mipmap','-max_threads','6']
    if(kind!=='color')flags.push('-linear')
    if(kind==='normal')flags.push('-normal_map','-mip_renorm')
    command(exe,[...flags,'-file',file,'-output_file',out],{env,cwd:d})
    const validation=command(exe,['-validate','-file',out],{env,cwd:d})
    write(join(d,'t'+i+'.txt'),validation)
    const result=fs.readFileSync(join(d,out))
    assert(result.readUInt32LE(20)===w&&result.readUInt32LE(24)===h&&result.readUInt32LE(40)===Math.floor(Math.log2(Math.max(w,h)))+1)
    const dfd=result.readUInt32LE(48)
    assert.equal(result[dfd+14],kind==='color'?2:1,'incorrect KTX2 transfer function')
    textures.push({name:t.getName(),kind,w,h,flags,original:hash(original),bytes:original.length,ktx2:hash(result),ktxBytes:result.length,levels:result.readUInt32LE(40)})
    t.setImage(result).setMimeType('image/ktx2').setURI('')
 }
 assert(textures.length,'no texture in selected channel')
 doc.createExtension(KHRTextureBasisu).setRequired(true)
 const data=await io.writeBinary(doc),after=signature(await io.readBinary(data))
 // Geometry, skin, animations and every binding and sampler must be unchanged.
 for(const [i,m]of baseline.materials.entries())for(const k of Object.keys(m.textures)){
   const dst=after.materials[i].textures[k]
   if(dst&&dst[0]==='image/ktx2'){
     assert(m.textures[k]&&textures.some(t=>t.original===m.textures[k][1]&&t.ktx2===dst[1]))
     m.textures[k].splice(0,2,...dst.slice(0,2))
   }
 }
 same(baseline,after)
 const issues=await validate(data,d,'candidate')
 write(dst,data)
 return {type:'UASTC 4x4 + Zstandard',support,originalBytes:fs.statSync(src).size,bytes:data.length,textures,issues,release:false}
}
