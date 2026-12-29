import {NodeIO,PropertyType} from '@gltf-transform/core'
import {ALL_EXTENSIONS,EXTMeshoptCompression} from '@gltf-transform/extensions'
import {dedup,quantize,simplify,weld,prune} from '@gltf-transform/functions'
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
// The rehearsal bakes every skeleton in a shared metre frame. In glTF,
// parenting a skinned mesh does not by itself move its deformed vertices.
// Retain the Blender hierarchy, but require static identity mesh frames.
// Motion belongs to joints and expression weights in this actor adapter.
export function checkActorFrame(root){
 const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
 const channels=root.listAnimations().flatMap(a=>a.listChannels())
 const drives=new Set(channels.filter(c=>c.getTargetPath()!=='weights').map(c=>c.getTargetNode()))
 const skins=root.listNodes().filter(n=>n.getSkin()&&n.getMesh())
 assert(skins.length,'actor has no skinned mesh')
 const parents=new Set(),checked=new Set()
 for(const mesh of skins){
   for(let n=mesh;n&&!checked.has(n);n=n.getParentNode()){
     checked.add(n)
     const m=n.getMatrix()
     if(!I.every((v,i)=>Math.abs(m[i]-v)<=1e-7)||drives.has(n))
       throw Error('actor mesh frame must be static identity: '+n.getName()+' (bake movement into joints)')
     const parent=n.getParentNode()
     if(parent)parents.add(parent)
   }
 }
 return {meshes:skins.length,belowParent:skins.filter(n=>n.getParentNode()).length,
   frames:checked.size,parents:Array.from(parents,n=>n.getName()).sort(),
   expressionChannels:channels.filter(c=>c.getTargetPath()==='weights'&&checked.has(c.getTargetNode())).length}
}
// Only the tailored profile uses the two calibrated sleeve islands.
// Keep the pattern in unrotated metres, independent of textile grain.
export function checkSleeves(root){
 const nodes=root.listNodes()
 const shell=nodes.find(n=>n.getName()==='Tailored jacket'&&n.getSkin())
 const mesh=shell?.getMesh(),names=mesh?.getExtras().targetNames
 if(!names?.includes('Shoulder l')&&!nodes.some(n=>n.getExtras().refineProfile))return null
 const controls=['Elbow l','Elbow r','Hip l','Hip r','Shoulder l','Shoulder r']
 assert.deepEqual(names?.slice(0,6),controls,'wrong sleeve controls')
 const panels=mesh.listPrimitives()
 assert.equal(panels.length,1,'split sleeve pattern')
 const p=panels[0],uv=p.getAttribute('TEXCOORD_0'),xyz=p.getAttribute('POSITION')
 assert(uv&&xyz&&uv.getCount()===xyz.getCount(),'incomplete sleeve pattern')
 assert(p.listTargets().length>=controls.length,'missing sleeve deformation')
 for(const i of [0,1,4,5]){
    const a=p.listTargets()[i].getAttribute('POSITION')
    assert(a&&a.getCount()===xyz.getCount(),'missing sleeve control '+controls[i])
 }
 const panelsUV=[]
 for(const [side,dir,start,end]of [['l',1,1.4,2.08],['r',-1,2.08,3]]){
    let lo=Infinity,hi=-Infinity,cap=0,count=0,cuff=0
    for(let i=0;i<uv.getCount();i++){
       const [u,v]=uv.getElement(i,[]),d=1-v
       if(u<start||u>=end)continue
       assert(xyz.getElement(i,[])[0]*dir>0,'mirrored sleeve chart')
       assert(d>=-.001&&d<.88,'sleeve outside pattern')
       if(d>=.008&&d<.095)cap++
       if(d>.397)cuff++
       lo=Math.min(lo,u);hi=Math.max(hi,u);count++
    }
    assert(hi-lo>.18&&hi-lo<.74&&cap>0&&cuff>0,'missing sleeve panel '+side)
    panelsUV.push({side,lo,width:hi-lo,count,cap,cuff})
 }
 return {controls,panelsUV}
}
// Inspect the exported rest-frame chart before it becomes our reference.
// No normal map is required on bare procedural fibres or vertex pigment.
// The fitted garment and body charts are part of this adapter's contract.
export function checkActorSurface(root){
 let charts=0,triangles=0,vertices=0,maxAbsDot=0,maxUnitError=0
 const uncharted=[]
 // A legacy keeper has no mouth interior. The subdivided portrait
 // profile is newer and must include a pigmented, weighted dental arch.
 const nodes=root.listNodes()
 const face=nodes.find(n=>n.getName()==='Face and hands'&&n.getMesh()&&n.getSkin())
 if(face?.getExtras().refineProfile){
   const teeth=nodes.filter(n=>n.getName()==='Dental arches')
   const primitives=teeth[0]?.getMesh()?.listPrimitives()
   assert(teeth.length===1&&teeth[0].getSkin()&&primitives?.length===1,'missing skinned dental arch')
   const p=primitives[0],count=p.getAttribute('POSITION')?.getCount()
   assert(count&&p.getIndices()?.getCount()&&p.getMode()===4,'empty dental arch')
   for(const key of ['COLOR_0','NORMAL','JOINTS_0','WEIGHTS_0'])
     assert.equal(p.getAttribute(key)?.getCount(),count,'incomplete dental arch attribute '+key)
   const tint=p.getAttribute('COLOR_0')
   assert(['VEC3','VEC4'].includes(tint.getType()),'invalid dental pigment')
 }
 for(const n of root.listNodes()){
   if(!n.getSkin()||!n.getMesh())continue
   for(const p of n.getMesh().listPrimitives()){
     const material=p.getMaterial(),id=n.getName()+'/'+material?.getName()
     const normal=p.getAttribute('NORMAL'),tangent=p.getAttribute('TANGENT'),uv=p.getAttribute('TEXCOORD_0')
     if(!uv&&!tangent&&!material?.getNormalTexture()&&!material?.getBaseColorTexture()&&
        ['Combed hair','Dental arches'].includes(n.getName())){
       uncharted.push(id)
       continue
     }
     const count=p.getAttribute('POSITION').getCount(),indices=p.getIndices()?.getArray()
     assert(p.getMode()===4&&indices&&indices.length%3===0,'actor chart needs indexed triangles '+id)
     const expect=(a,type)=>a?.getType()===type&&a.getCount()===count&&a.getComponentType()===5126
     assert(expect(uv,'VEC2'),'missing actor UV '+id)
     assert(expect(normal,'VEC3')&&expect(tangent,'VEC4'),'missing actor tangent frame '+id)
     const xy=uv.getArray(),t=tangent.getArray(),v=normal.getArray()
     for(let k=0;k<indices.length;k+=3){
       const a=2*indices[k],b=2*indices[k+1],c=2*indices[k+2]
       const area=(xy[b]-xy[a])*(xy[c+1]-xy[a+1])-(xy[c]-xy[a])*(xy[b+1]-xy[a+1])
       if(!(Number.isFinite(area)&&Math.abs(area)>1e-13))throw Error('collapsed actor UV '+id+' face '+k/3)
     }
     for(let i=0;i<count;i++){
       const j=i*3,k=i*4
       const dot=Math.abs(t[k]*v[j]+t[k+1]*v[j+1]+t[k+2]*v[j+2])
       const norm=Math.max(Math.abs(Math.hypot(t[k],t[k+1],t[k+2])-1),Math.abs(Math.hypot(v[j],v[j+1],v[j+2])-1))
       if(!(norm<.001&&dot<.001&&Math.abs(t[k+3])===1))throw Error('invalid actor tangent frame '+id+' vertex '+i)
       maxAbsDot=Math.max(maxAbsDot,dot)
       maxUnitError=Math.max(maxUnitError,norm)
     }
     charts++;vertices+=count;triangles+=indices.length/3
   }
 }
 assert(charts>0,'actor has no UV chart')
 return {charts,triangles,vertices,maxAbsDot,maxUnitError,sleeves:checkSleeves(root),uncharted:uncharted.sort()}
}
export async function processGLB(dir,actor=false,expected=null){
 await MeshoptDecoder.ready
 const raw=fs.readFileSync(join(dir,'raw.glb')),io=makeIO()
 const source=await validate(raw,dir,'raw'),doc=await io.readBinary(raw),before=signature(doc)
 const frame=actor?checkActorFrame(doc.getRoot()):null
 const surface=actor?checkActorSurface(doc.getRoot()):null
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
   const test=await io.readBinary(data)
   if(actor){
      assert.deepEqual(checkActorFrame(test.getRoot()),frame)
      assert.deepEqual(checkActorSurface(test.getRoot()),surface)
    }
   same(before,signature(test))
   await validate(data,dir,'dedup')
   candidate=data
 }
 catch(e){status='fallback: '+e.message;candidate=raw}
 if(candidate===data&&data.length>=raw.length){status='fallback: no size benefit';candidate=raw}
 write(join(dir,'dedup.glb'),data)
 const optimized=await validate(candidate,dir,'world')
 same(before,signature(await io.readBinary(candidate)))
 write(join(dir,'world.glb'),candidate)
 const report={source,optimized,status,...(actor?{frame,surface}:{}),restoredScales:repaired.length,objects:before.nodes.length,materials:before.materials.length,animations:before.animations.map(x=>[x.name,x.channels.length]),collision:before.nodes.filter(n=>n.collision).map(n=>n.name),semanticSHA:sig(before)}
 json(join(dir,'mapping.json'),{report,repaired,...before})
 return report
}
// Position quantization normally moves each mesh origin and writes a compensating
// transform on its node. Rendering a rigid model survives that change. A solver
// reading a tea surface, a contact or a textile in *local metres* does not.
// Keep the whole shared mesh in its authored frame when any user needs it.
function metricGeometry(root){
 const usesMetres=n=>{
   for(let a=n;a;a=a.getParentNode()){
     const e=a.getExtras()
     if(e.dynamic||e.metricFrame||e.dye!=null||e.seal!=null||e.contact)return true
   }
   return false
 }
 const all=root.listNodes().filter(n=>n.getMesh())
 const meshes=new Set(all.filter(usesMetres).map(n=>n.getMesh()))
 return {meshes,nodes:all.filter(n=>meshes.has(n.getMesh()))}
}
function frameDigest(nodes){
 return sig(nodes.map(n=>[n.getName(),n.getParentNode()?.getName(),n.getTranslation(),n.getRotation(),n.getScale(),
  n.getMesh().listPrimitives().map(p=>[p.getMode(),p.getMaterial()?.getName(),facts(p.getIndices()),attribs(p)])]))
}
async function trialPrecision(model){
 const root=model.getRoot(),{meshes,nodes}=metricGeometry(root)
 const digest=frameDigest(nodes),saved=nodes.map(n=>[n,[...n.getTranslation()],[...n.getRotation()],[...n.getScale()]])
 const animated=new Set(root.listAnimations().flatMap(a=>a.listChannels().map(c=>c.getTargetNode())))
 for(const n of nodes)assert(!n.getSkin()&&!n.getExtension('EXT_mesh_gpu_instancing')&&!n.listChildren().length&&!animated.has(n),'metric frame needs a separate leaf mesh')
 const preserved=[]
 for(const mesh of meshes)for(const p of mesh.listPrimitives()){
   assert(!p.listTargets().length,'avoid quantizing a metric morph target')
   // Keep an untouched primitive while the transform is working. Do not let
   // integer index packing modify a retained or shared accessor in place.
   const copy=p.clone()
   if(p.getIndices())copy.setIndices(p.getIndices().clone())
   mesh.removePrimitive(p).addPrimitive(copy)
   preserved.push([mesh,p,copy])
 }
 const logger=model.getLogger(),warnings=new Map()
 model.setLogger({debug:m=>logger.debug(m),info:m=>logger.info(m),error:m=>logger.error(m),warn:m=>{
    warnings.set(m,(warnings.get(m)||0)+1)
    if(warnings.get(m)===1)logger.warn(m)
 }})
 try{
   await model.transform(quantize({quantizePosition:14,quantizeNormal:12,quantizeTexcoord:14,cleanup:false}))
 }finally{model.setLogger(logger)}
 for(const [mesh,p,copy]of preserved){mesh.removePrimitive(copy).addPrimitive(p);copy.dispose()}
 for(const [n,t,r,s]of saved)n.setTranslation(t).setRotation(r).setScale(s)
 // Run the ordinary glTF Transform quantize cleanup after reattaching the
 // original primitives, so unused candidates cannot enter the GLB.
 const propertyTypes=[PropertyType.ACCESSOR,PropertyType.SKIN,PropertyType.MATERIAL]
 await model.transform(prune({propertyTypes,keepAttributes:true,keepIndices:true,keepLeaves:true,keepSolidTextures:true}),
   dedup({propertyTypes,keepUniqueNames:true}))
 assert.equal(frameDigest(nodes),digest,'changed metric frame')
 return {metricNodes:nodes.length,metricMeshes:meshes.size,digest,warnings:[...warnings]}
}
export async function alternative(source,dst,mode){
 let precision
 const io=makeIO();await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready])
 const bytes=fs.readFileSync(source),model=await io.readBinary(bytes),prior=signature(model)
 if(mode==='meshopt')model.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE})
 else if(mode==='quantize')precision=await trialPrecision(model)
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
 if(precision){
   const root=result.getRoot(),{meshes,nodes}=metricGeometry(root)
   assert.equal(meshes.size,precision.metricMeshes);assert.equal(nodes.length,precision.metricNodes)
   assert.equal(frameDigest(nodes),precision.digest,'metric frame roundtrip')
   precision.packedMeshes=root.listMeshes().filter(m=>m.listPrimitives().some(p=>p.getAttribute('POSITION')?.getNormalized())).length
   assert(precision.packedMeshes,'no static mesh available for the precision trial')
 }
 let semantic='equal'
 try{same(prior,signature(result))}catch(e){semantic=e.message}
 const data=await validate(out,null,mode)
 write(dst,out)
 return {type:mode,raw:bytes.length,...data,semantic,precision,release:false,reason:'Candidate for same-view comparison only'}
}
