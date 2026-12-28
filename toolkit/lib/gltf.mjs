import {NodeIO,PropertyType} from '@gltf-transform/core'
import {ALL_EXTENSIONS,EXTMeshoptCompression} from '@gltf-transform/extensions'
import {dedup,quantize,simplify,weld} from '@gltf-transform/functions'
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import validator from 'gltf-validator'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {hash,sig,join,write,json} from './job.mjs'

export const makeIO=()=>new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})
const round=x=>Array.from(x,a=>+a.toFixed(6))
const pairs=(keys,fn)=>Object.fromEntries([...keys].sort().map(n=>[n,fn(n)]))
const sortNames=xs=>xs.sort((a,b)=>a.name.localeCompare(b.name))
const facts=a=>a?[a.getCount(),a.getType(),a.getComponentType(),a.getNormalized(),hash(a.getArray())]:null
function attribs(p){return pairs(p.listSemantics(),k=>facts(p.getAttribute(k)))}
function bound(m,k){
 const t=m['get'+k+'Texture'](),info=m['get'+k+'TextureInfo']()
 return t&&[t.getMimeType(),hash(t.getImage()),info.getTexCoord(),info.getWrapS(),info.getWrapT(),info.getMagFilter(),info.getMinFilter()]
}
export function signature(doc){
 const r=doc.getRoot()
 const primitives=p=>({mode:p.getMode(),indices:facts(p.getIndices()),attrs:attribs(p),morph:p.listTargets().map(attribs),material:p.getMaterial()?.getName()||null})
 const item=n=>({name:n.getName(),parent:n.getParentNode()?.getName()||null,extras:n.getExtras(),id:n.getExtras()?.worldID,collision:n.getExtras()?.collision,
  matrix:round(n.getMatrix()),weights:round(n.getWeights()),skin:n.getSkin()?.listJoints().map(j=>j.getName()),
  shapes:n.getMesh()?.getExtras()?.targetNames,meshes:n.getMesh()?.listPrimitives().map(primitives)})
 const materials=sortNames(r.listMaterials().map(m=>({name:m.getName(),color:round(m.getBaseColorFactor()),rough:m.getRoughnessFactor(),metal:m.getMetallicFactor(),
  emission:round(m.getEmissiveFactor()),alpha:[m.getAlphaMode(),m.getAlphaCutoff()],both:m.getDoubleSided(),
  normalScale:m.getNormalScale(),textures:pairs(['BaseColor','Emissive','MetallicRoughness','Occlusion','Normal'],k=>bound(m,k))})))
 const animations=sortNames(r.listAnimations().map(a=>({name:a.getName(),channels:sortNames(a.listChannels().map(c=>{
   const sampler=c.getSampler(),input=sampler.getInput(),t=input.getArray()
   return {name:c.getTargetNode().getName()+'/'+c.getTargetPath(),mode:sampler.getInterpolation(),time:facts(input),output:facts(sampler.getOutput()),start:t[0],end:t[t.length-1]}
 }))})))
 return {nodes:sortNames(r.listNodes().map(item)),skins:r.listSkins().map(s=>({root:s.getSkeleton()?.getName(),joints:s.listJoints().map(j=>j.getName()),inverse:facts(s.getInverseBindMatrices())})),materials,animations}
}
export function same(a,b){
 for(const k of ['nodes','skins','animations','materials'])if(!Object.is(a[k],b[k])&&sig(a[k])!==sig(b[k])){
   const i=a[k].findIndex((x,i)=>JSON.stringify(x)!==JSON.stringify(b[k][i]))
   throw Error('semantic regression in '+k+' '+(a[k][i]?.name||i))
 }
}
export async function validate(bytes,dir,tag){
 const report=await validator.validateBytes(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),{maxIssues:12000,writeTimestamp:false})
 if(dir)json(join(dir,tag+'.validation.json'),report)
 const failures=report.issues.messages.filter(x=>x.severity===0)
 if(report.issues.truncated||report.issues.numErrors)throw Error(tag+' failed glTF validation: '+failures.slice(0,3).map(i=>i.code+' '+i.pointer).join(', '))
 return {bytes:bytes.length,errors:report.issues.numErrors,warnings:report.issues.numWarnings,codes:[...new Set(report.issues.messages.filter(x=>x.severity===1).map(m=>m.code))],triangles:report.info?.totalTriangleCount}
}
// glTF writers may omit an almost-identity scale. On a joint this can
// change the rest matrix without changing any animation channels. Restore
// only an omitted original scale, by stable node index and name. Do this
// before BOTH checks, with the binary chunk untouched.
export function restoreUnitScales(original,candidate){
 const parse=glb=>{
   assert.equal(glb.readUInt32LE(0),0x46546c67)
   assert.equal(glb.readUInt32LE(4),2)
   assert.equal(glb.readUInt32LE(8),glb.length)
   assert.equal(glb.readUInt32LE(16),0x4e4f534a)
   const end=20+glb.readUInt32LE(12)
   assert(end<=glb.length&&end%4===0)
   return {root:JSON.parse(glb.subarray(20,end).toString('utf8')),end}
 }
 const {root,end}=parse(candidate),source=parse(original).root
 const repaired=[]
 assert.equal(root.nodes.length,source.nodes.length)
 for(const [i,old] of source.nodes.entries()){
   const n=root.nodes[i]
   assert.equal(old.name,n.name,'node order changed')
   if(!old.scale||n.scale||old.matrix||n.matrix)continue
   if(old.scale.length!==3||!old.scale.every(x=>Number.isFinite(x)&&Math.abs(x-1)<.00001))throw Error('scale loss outside writer epsilon')
   n.scale=old.scale
   repaired.push({index:i,name:n.name,scale:n.scale})
 }
 if(!repaired.length)return {data:candidate,repaired}
 const payload=Buffer.from(JSON.stringify(root),'utf8')
 const padding=Buffer.alloc((4-payload.length%4)%4,32)
 const result=Buffer.concat([candidate.subarray(0,20),payload,padding,candidate.subarray(end)])
 result.writeUInt32LE(result.length,8)
 result.writeUInt32LE(payload.length+padding.length,12)
 const check=parse(result)
 assert(result.subarray(check.end).equals(candidate.subarray(end)))
 for(const [i,n]of source.nodes.entries())for(const key of ['matrix','translation','rotation','scale']){
   assert.deepEqual(check.root.nodes[i][key],n[key],'actor transform changed '+i+' '+key)
 }
 return {data:result,repaired}
}
export async function processGLB(dir,actor=false,expected=null){
 await MeshoptDecoder.ready
 const raw=fs.readFileSync(join(dir,'raw.glb')),io=makeIO()
 const source=await validate(raw,dir,'raw'),doc=await io.readBinary(raw),before=signature(doc)
 if(actor){
   assert(before.skins.length&&before.skins.every(x=>x.joints.length>=50&&x.inverse),'missing skeleton')
   assert(before.nodes.some(n=>n.shapes?.length>=3),'lost morphs')
   const tracks=before.animations.flatMap(a=>a.channels)
   for(const channel of ['Root/translation','pelvis/translation','hand_r/rotation','foot_r/rotation','Face and hands/weights'])assert(tracks.some(c=>c.name===channel),'missing track '+channel)
   const end=expected?.seconds??tracks[0].end
   assert(end>0&&tracks.every(c=>Math.abs(c.start)<.00001&&Math.abs(c.end-end)<.00001),'frame range')
   if(expected?.expressionMeshes){
     for(const mesh of expected.expressionMeshes)assert(tracks.some(c=>c.name===mesh+'/weights'),'missing expressions '+mesh)
     assert(before.nodes.some(n=>n.meshes?.some(m=>Object.hasOwn(m.attrs,'_MICRO_AO'))),'missing rest occlusion channel')
     for(const n of before.nodes)for(const m of n.meshes||[])if(m.material==='Sable undercoat'){
       assert(m.attrs._BUD&&m.attrs._BUD[0]===m.attrs.POSITION[0]&&m.attrs._BUD[1]==='SCALAR','missing or incomplete hairline')
     }
   }
 }
 const guide=before.nodes.find(n=>n.name==='calibration 1m')
 if(guide){
   const p=doc.getRoot().listNodes().find(x=>x.getName()===guide.name).getMesh().listPrimitives()[0].getAttribute('POSITION')
   assert(Math.abs(p.getMax([])[1]-p.getMin([])[1]-1)<.00001&&guide.extras.measureM===1,'unit change')
   assert(before.nodes.some(n=>n.parent==='hinge')&&before.nodes.some(n=>n.name==='forward arrow'),'assembly change')
 }
 await doc.transform(dedup({propertyTypes:[PropertyType.ACCESSOR,PropertyType.MESH,PropertyType.TEXTURE]}))
 let data=Buffer.from(await io.writeBinary(doc)),candidate=data,status='accepted',repaired=[]
 try{
   if(actor)({data,repaired}=restoreUnitScales(raw,data))
   same(before,signature(await io.readBinary(data)))
   await validate(data,dir,'dedup')
   candidate=data
 }
 catch(e){status='fallback: '+e.message;candidate=raw}
 if(candidate===data&&data.length>=raw.length){status='fallback: no size benefit';candidate=raw}
 write(join(dir,'dedup.glb'),data)
 const optimized=await validate(candidate,dir,'world')
 same(before,signature(await io.readBinary(candidate)))
 write(join(dir,'world.glb'),candidate)
 const report={source,optimized,status,restoredScales:repaired.length,objects:before.nodes.length,materials:before.materials.length,animations:before.animations.map(x=>[x.name,x.channels.length]),collision:before.nodes.filter(n=>n.collision).map(n=>n.name),semanticSHA:sig(before)}
 json(join(dir,'mapping.json'),{report,repaired,...before})
 return report
}
export async function alternative(source,dst,mode){
 const io=makeIO();await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready])
 const bytes=fs.readFileSync(source),model=await io.readBinary(bytes),prior=signature(model)
 if(mode==='meshopt')model.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE})
 else if(mode==='quantize')await model.transform(quantize({quantizePosition:14,quantizeNormal:12,quantizeTexcoord:14}))
 else if(mode==='reduce')await model.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:.72,error:.001,lockBorder:true}))
 else if(mode==='resize'){
   for(const t of model.getRoot().listTextures()){
     const buffer=t.getImage(),img=sharp(buffer),meta=await img.metadata()
     if(meta.width<1024)continue
     const resized=img.resize({width:Math.floor(meta.width/2),kernel:'lanczos3'})
     t.setImage(await (meta.format==='png'?resized.png():resized.jpeg({quality:95,chromaSubsampling:'4:4:4'})).toBuffer())
   }
 }else throw Error('unknown candidate')
 const out=await io.writeBinary(model)
 const result=await io.readBinary(out)
 let semantic='equal'
 try{same(prior,signature(result))}catch(e){semantic=e.message}
 const data=await validate(out,null,mode)
 write(dst,out)
 return {type:mode,raw:bytes.length,...data,semantic,release:false,reason:'Candidate for same-view comparison only'}
}
