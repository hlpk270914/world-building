import * as T from 'three'
import {eachMesh} from './core'
import type {Context} from './core'
// The reference render uses the live rest correction at its exact
// expression phase. Retain the original charts only during review.
const bases=new WeakMap<T.BufferGeometry,T.BufferGeometry>()
export function rememberCut(edited:T.BufferGeometry,source:T.BufferGeometry){
 if(typeof location!=='undefined'&&new URLSearchParams(location.hash.slice(1)).has('review'))bases.set(edited,source)
}

const fittings=new WeakMap<T.BufferGeometry,T.BufferAttribute>()
export function rememberSleeve(g:T.BufferGeometry,rest:Float32Array){
 if(bases.has(g))fittings.set(g,new T.BufferAttribute(rest,3))
}
function keeperFit(person:T.Object3D,encode:(a:ArrayBufferView)=>string){
 const inverse=person.matrixWorld.clone().invert()
 let cut:{pattern:{count:number,offsets:string},points:string,vertices:number}|undefined
 const pose:Record<string,number[]>={},surfaces:Record<string,any>={}
 eachMesh(person,o=>{
    if(!(o instanceof T.SkinnedMesh))return
    for(const [j,bone] of o.skeleton.bones.entries()){
       if(!/^(upperarm|lowerarm|hand)_[lr]$/.test(bone.name)||pose[bone.name])continue
       pose[bone.name]=inverse.clone().multiply(bone.matrixWorld).multiply(o.skeleton.boneInverses[j]).multiply(o.bindMatrix).toArray()
    }
    const g=o.geometry,src=bases.get(g)
    if(!src)return
    const p=src.getAttribute('position'),q=g.getAttribute('position')
    const a=src.morphAttributes.position||[],b=g.morphAttributes.position||[],weights=o.morphTargetInfluences||[]
    if(q.count!==p.count||a.length!==b.length||a.length!==weights.length||a.length&&!src.morphTargetsRelative)throw Error('Changed rest chart '+o.name)
    // Preserve the source to live displacements for the high-poly pass.
    // Animation-dependent curvature is measured independently from the
    // neutral chart and MUST NOT be interpolated as a morph target.
    function sample(buffer:T.BufferAttribute|T.InterleavedBufferAttribute){
       const indices:number[]=[],at=new T.Vector3(),dx=new T.Vector3(),dm=new T.Vector3(),ds=new T.Vector3()
       // Forward only the displacements, measured on the neutral shape.
       // Blender retains the source topology, smoothing, weights and shaders.
       for(let i=0;i<p.count;i++){
          at.fromBufferAttribute(p,i)
          dx.fromBufferAttribute(buffer,i).sub(at)
          for(let k=0;k<a.length;k++)if(weights[k]){
             dm.fromBufferAttribute(b[k],i).sub(ds.fromBufferAttribute(a[k],i))
             dx.addScaledVector(dm,weights[k])
          }
          if(dx.lengthSq()<=1e-16)continue
          indices.push(at.x,at.y,at.z,dx.x,dx.y,dx.z)
       }
       return {count:indices.length/6,offsets:encode(new Float32Array(indices))}
    }
    const current=sample(q)
    if(current.count){
       if(o.name in surfaces)throw Error('Duplicate cut '+o.name)
       surfaces[o.name]=current
    }
    const chart=fittings.get(g)
    if(chart){
       if(o.name!=='Tailored_jacket'||cut)throw Error('Ambiguous coat pattern')
       const points=new Float32Array(3*p.count),v=new T.Vector3()
       const local=inverse.clone().multiply(o.matrixWorld)
       for(let i=0;i<p.count;i++){
         o.getVertexPosition(i,v).applyMatrix4(local)
         v.toArray(points,i*3)
       }
       cut={pattern:sample(chart),points:encode(points),vertices:p.count}
    }
 })
 if(Object.keys(pose).length!==6||!surfaces.Tailored_jacket||!surfaces.Face_and_hands)throw Error('Incomplete keeper fit')
 if(!cut)throw Error('Missing sleeve reference')
 return {pose,surfaces,cut}
}

// Copy only the edited pilot panels. The original high-resolution
// Blender mesh receives the corresponding rest offsets before posing.
export function panelPattern(person:T.Object3D){
 const parts:Record<string,any>={}
 function pack(a:ArrayBufferView){
    const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
    if((bytes as any).toBase64)return (bytes as any).toBase64()
    let s=''
    for(let i=0;i<bytes.length;i+=4096)s+=String.fromCharCode(...bytes.subarray(i,i+4096))
    return btoa(s)
 }
 eachMesh(person,o=>{
   if(!(o instanceof T.SkinnedMesh))return
   const g=o.geometry,old=g.userData.pattern as T.BufferAttribute|undefined
   if(!old)return
   const original=new Float32Array(old.count*3)
   for(let i=0;i<old.count;i++){
     original[3*i]=old.getX(i);original[3*i+1]=old.getY(i);original[3*i+2]=old.getZ(i)
   }
   parts[o.name]={original:pack(original),positions:pack(g.getAttribute('position').array),
     index:pack(g.getAttribute('skinIndex').array),weights:pack(g.getAttribute('skinWeight').array),
     bones:o.skeleton.bones.map(b=>b.name)}
 })
 return parts
}

// Pass editable sources, not a screenshot, to the offline reference renderer.
// Matrices, authored art (only pre-lighting textures) and the seed-grown meshes.
export function synchronize(ctx:Context,shoots=false){
 const {world,scene,cam,renderer}=ctx
 scene.updateMatrixWorld(true)
 const moving:any={},lights:any[]=[],paint:any={},meshes:any[]=[],pilot:any={}
 const b64=(a:Uint8Array)=>{
    if((a as any).toBase64)return (a as any).toBase64()
    let s=''
    for(let i=0;i<a.length;i+=4096)s+=String.fromCharCode(...a.subarray(i,i+4096))
    return btoa(s)
 }
 function encode(a:ArrayBufferView){
    return b64(new Uint8Array(a.buffer,a.byteOffset,a.byteLength))
 }
 const paints:any=[],paintID=new Map()
 const getArt=(tex:T.Texture)=>{
    if(paintID.has(tex.uuid))return paintID.get(tex.uuid)
    let result:any
    const im=tex.image as any
    if(im instanceof HTMLCanvasElement)result={png:im.toDataURL('image/png').split(',')[1],flipY:tex.flipY}
    else if(im.data instanceof Uint8Array)result={bytes:encode(im.data),width:im.width,height:im.height,flipY:tex.flipY}
    if(!result)return
    paintID.set(tex.uuid,paints.length)
    return paints.push(result)-1
 }
 world.traverse(o=>{if(o.userData.dynamic&&o.userData.worldID)moving[o.userData.worldID]=o.matrixWorld.elements})
 scene.traverse(o=>{
    if(o instanceof T.PointLight)lights.push({kind:'POINT',color:o.color.toArray(),intensity:o.intensity,position:o.getWorldPosition(new T.Vector3()).toArray()})
    if(o instanceof T.DirectionalLight)lights.push({kind:'SUN',color:o.color.toArray(),intensity:o.intensity,position:o.position.clone().sub(o.target.position).normalize().toArray()})
 })
 eachMesh(scene,o=>{
    const m=o.material,name=o.name==='Rush hat'?o.name:m.name
    if(m.map&&(m.map.image instanceof HTMLCanvasElement||name==='canopy')){
       for(const id of o.userData.worldIDs||[o.userData.worldID])if(id)paint[id]={map:getArt(m.map),normal:name==='canopy'&&m.normalMap?getArt(m.normalMap):null,emission:m.emissiveIntensity,color:m.color.toArray(),shade:m.emissive.toArray(),name}
    }
    if(!['Bark','Willow foliage','Stone fern','Lake leaves','Rush hat','Hat welt'].includes(name))return
    const g=o.geometry,pos=g.getAttribute('position'),index=g.index
    const twig=shoots&&g.getAttribute('_twig')
    meshes.push({name,...(twig?{twig:encode(twig.array),uv:encode(g.getAttribute('uv').array)}:{}),transform:o.matrixWorld.elements,position:encode(pos.array),index:index?encode(new Uint32Array(index.array.subarray(g.drawRange.start,g.drawRange.start+Math.min(index.count,g.drawRange.count)))):null,
      colors:g.getAttribute('color')?encode(g.getAttribute('color').array):null,defaultColor:m.color.toArray()})
 })
 const background:any[]=[]
 for(const person of scene.children){
    if(person.name!=='Pilot'&&!person.name.startsWith('Visitor '))continue
    if(person.visible)record(person)
 }
 const rower=scene.getObjectByName('Pilot')
 if(rower)record(rower)
 function record(person:T.Object3D){
   const inverse=person.matrixWorld.clone().invert()
   const data:any={name:person.name,pose:{},weights:{},root:person.matrixWorld.elements}
   eachMesh(person,o=>{
     if(!(o instanceof T.SkinnedMesh))return
     if(['Storm blue ramie','Boat jacket'].includes(o.material.name))data.coat=o.material.color.toArray()
     if(o.morphTargetInfluences&&o.morphTargetDictionary){
       for(const [key,index] of Object.entries(o.morphTargetDictionary))data.weights[key]=o.morphTargetInfluences[index]
     }
     for(const [i,bone]of o.skeleton.bones.entries()){
       if(data.pose[bone.name])continue
       data.pose[bone.name]=inverse.clone().multiply(bone.matrixWorld).multiply(o.skeleton.boneInverses[i]).multiply(o.bindMatrix).elements
     }
   })
   if(person.name==='Pilot'){
     Object.assign(pilot,data.pose)
     if(!shoots)data.pattern=panelPattern(person)
   }
   background.push(data)
 }
 const hemi={sky:ctx.hemi.color.toArray(),ground:ctx.hemi.groundColor.toArray(),strength:ctx.hemi.intensity}
 const keeper=!shoots&&ctx.actor&&ctx.config.style==='quay'?keeperFit(ctx.actor.scene,encode):undefined
 return {hemi,moving,lights,paint,paints,meshes,pilot,background,keeper,exposure:renderer.toneMappingExposure,environment:scene.environmentIntensity,gray:ctx.gray,cam:[cam.position.toArray(),cam.getWorldDirection(new T.Vector3()).add(cam.position).toArray(),cam.fov]}
}

// Diagnostic geometry pass only. The colour render, adjustable lights and
// screen-space effects stay untouched. Preserve posed transforms including
// skin, morphs and instance matrices. R = subject ID, G/B = radial mm.
// Opaque depth writers only. No material-specific displacement, refraction,
// alpha sheets, reflection, blur or MSAA. Pixels are indicative geometry
// coverage, not image segmentation or a perceptual score.
type Target={id:string,actor?:boolean,root?:string,materials?:string[]}
export function sight(ctx:Context,targets:Target[]){
 const {scene,renderer,cam}=ctx
 if(!targets.length||targets.length>254||new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('invalid subject list')
 const size=renderer.getDrawingBufferSize(new T.Vector2()),w=size.x,h=size.y
 const out=new T.WebGLRenderTarget(w,h,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,samples:0})
 const idScene=new T.Scene(),shaders=new Map<string,T.ShaderMaterial>()
 idScene.background=new T.Color(0)
 const shader=(i:number,side:T.Side)=>{
   const k=i+'-'+side
   let m=shaders.get(k)
   if(!m){
     m=new T.ShaderMaterial({side,toneMapped:false,
       uniforms:{subject:{value:i/255}},
       vertexShader:`
         #include <common>
         #include <morphtarget_pars_vertex>
         #include <skinning_pars_vertex>
         varying vec3 diagnosticPosition;
         void main(){
           #include <morphinstance_vertex>
           #include <morphcolor_vertex>
           #include <skinbase_vertex>
           #include <begin_vertex>
           #include <morphtarget_vertex>
           #include <skinning_vertex>
           #include <project_vertex>
           diagnosticPosition=mvPosition.xyz;
         }`,
       fragmentShader:`
         uniform float subject;
         varying vec3 diagnosticPosition;
         void main(){
           float z=min(65535.0,floor(length(diagnosticPosition)*1000.0+.5));
           gl_FragColor=vec4(subject,floor(z/256.0)/255.0,mod(z,256.0)/255.0,1.);
         }`})
     shaders.set(k,m)
   }
   return m
 }
 const candidates=targets.map(()=>[] as T.Mesh[])
 const results=targets.map(t=>({...t,meshes:0,pixels:0,x0:w,x1:-1,y0:h,y1:-1,nearest:65535}))
 const old=renderer.getRenderTarget(),data=new Uint8Array(w*h*4)
 try{
   scene.updateMatrixWorld(true)
   scene.traverseVisible(o=>{
     if(!(o instanceof T.Mesh)||Array.isArray(o.material))return
     const m=o.material
     if(!m.visible||m.transparent||!m.depthWrite||m.isShaderMaterial||o.userData.colourCells||(!o.layers.test(cam.layers)&&!o.userData.colourSource))return
     const roots:string[]=[]
     let actor=false
     for(let p:T.Object3D|null=o;p;p=p.parent){roots.push(p.name);if(p===ctx.actor?.scene)actor=true}
     const t=targets.findIndex(t=>(!t.actor||actor)&&(!t.root||roots.includes(t.root))&&(!t.materials||t.materials.includes(m.name)))
     if(t>=0){results[t].meshes++;candidates[t].push(o)}
     const mat=shader(1+t,m.side)
     let mesh:T.Mesh
     if(o instanceof T.SkinnedMesh){
       const copy=new T.SkinnedMesh(o.geometry,mat)
       copy.bindMode=o.bindMode;copy.skeleton=o.skeleton
       copy.bindMatrix.copy(o.bindMatrix);copy.bindMatrixInverse.copy(o.bindMatrixInverse)
       mesh=copy
     }else if(o instanceof T.InstancedMesh){
       // World fixtures normally batch by index. Keep any custom instances
       // with their original transforms.
       const copy=new T.InstancedMesh(o.geometry,mat,0)
       copy.count=o.count;copy.instanceMatrix=o.instanceMatrix;mesh=copy
     }else mesh=new T.Mesh(o.geometry,mat)
     mesh.morphTargetInfluences=o.morphTargetInfluences
     mesh.matrixAutoUpdate=false;mesh.matrix.copy(o.matrixWorld)
     mesh.frustumCulled=false
     idScene.add(mesh)
   })
   renderer.setRenderTarget(out);renderer.render(idScene,cam)
   renderer.readRenderTargetPixels(out,0,0,w,h,data)
   for(let p=0;p<data.length;p+=4){
     const i=data[p]-1
     if(i<0)continue
     const x=(p/4)%w,y=h-1-Math.floor(p/(4*w)),r=results[i]
     r.pixels++
     r.x0=Math.min(r.x0,x);r.y0=Math.min(r.y0,y)
     r.x1=Math.max(r.x1,x);r.y1=Math.max(r.y1,y)
     r.nearest=Math.min(r.nearest,256*data[p+1]+data[p+2])
   }
   // Independent CPU ray against the original posed target. Keep a pixel
   // near the centre of its silhouette, away from small rasterization edges.
   const ray=new T.Raycaster()
   ray.near=cam.near;ray.far=cam.far
   function verify(i:number){
     const r=results[i]
     if(r.pixels<40)return null
     let nearest=Infinity,pixel=-1
     const mx=.5*(r.x0+r.x1),my=.5*(r.y0+r.y1)
     for(let y=Math.max(1,r.y0);y<=Math.min(h-2,r.y1);y+=2){
       let k=((h-1-y)*w+Math.max(1,r.x0))*4
       for(let x=Math.max(1,r.x0);x<=Math.min(w-2,r.x1);x+=2,k+=8){
         if(data[k]!==i+1)continue
         const distance=(x-mx)**2+(y-my)**2
         if(distance>=nearest||data[k+4]!==i+1||data[k-4]!==i+1||data[k+w*4]!==i+1||data[k-w*4]!==i+1)continue
         nearest=distance;pixel=k
       }
     }
     if(pixel===-1)return null
     const x=pixel/4%w,y=h-1-Math.floor(pixel/(4*w))
     ray.setFromCamera(new T.Vector2((x+.5)*2/w-1,1-(y+.5)*2/h),cam)
     const hit=ray.intersectObjects(candidates[i],false)[0],mm=data[pixel+1]*256+data[pixel+2]
     return {x,y,mm,rayM:hit?.distance??null,errorMM:hit?Math.abs(hit.distance*1e3-mm):null}
   }
   return {method:'opaque-depth-v1',canvas:[w,h],eye:cam.position.toArray(),fov:cam.fov,near:cam.near,
    objects:results.map(({nearest,x0,y0,x1,y1,...r},i)=>({...r,probe:verify(i),
      fraction:r.pixels/(w*h),box:r.pixels?[x0,y0,x1+1-x0,y1+1-y0]:null,nearestM:nearest<65535?nearest*.001:null}))}
 }finally{
   renderer.setRenderTarget(old);out.dispose()
   idScene.clear();shaders.forEach(m=>m.dispose())
 }
}
