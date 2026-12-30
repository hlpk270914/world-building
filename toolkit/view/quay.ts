import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {corridor,protectLens} from './nav'
import {garden} from './garden'
import {silkPrint,splitBamboo,teaLabel,paperCoordinates} from './craft'
import * as T from 'three'
import {eachMesh,canvasMap,batch,seed} from './core'
import type {Context,Fx} from './core'
import {river,animateBoat} from './river'
import {lighting,queuePortrait} from './sun'
import {contact,footings} from './contact'
import {cast} from './cast'
import {pilotStation} from './tailor'
// Original shop inscription. Coordinates carry brush pressure; for labels
// and the couplet the player uses the embedded OFL face.
const strokes:number[][][]=[
 [
 [19,12,1.7,26,13,6,53,11,3.9,73,8,5.7,81,10,3.1,69,11,1],
 [14,30,2.4,18,36,7.1,17,62,6.9,14,84,7.4,12,88,1.3],
 [17,34,1.1,30,32,4.7,68,27,4.6,83,25,6.1,87,28,7.6,84,36,5,83,71,7,82,86,8,78,91,7,64,80,.52],
 [46,14,5,51,18,8,50,26,5.8,49,57,6.4,48,87,5.2,47,91,.81],
 [26,41,.9,35,45,6,39,49,5.7,36,51,1.2],
 [24,60,1.6,33,64,6.1,37,69,6.1,34,70,.8],
 [57,38,.71,67,42,5.9,70,47,6,67,48,1.2],
 [57,55,1.3,69,60,6.1,72,65,5.6,69,66,1]
 ],[
 [18,9,.96,23,11,4.7,31,17,8,32,21,6,26,21,.41],
 [9,34,1.22,17,37,5.5,23,42,8.1,23,45,4.55,16,44,.53],
 [9,71,1.6,16,73,7.1,21,65,7.3,29,52,4.21,38,34,.66],
 [15,72,3.7,17,78,8.1,17,87,7,14,89,2],
 [38,23,2,44,24,6.2,68,20,4.5,83,17,6,91,19,5.6,89,21,1.7,75,21,.7],
 [60,22,4.8,66,26,8.6,64,39,6,63,65,7.7,63,81,8.2,59,89,8.1,42,77,.71]
 ],[
 [12,22,1.8,17,23,6.13,41,22,3.51,78,17,5.6,88,18,4.6,85,20,1.22],
 [30,9,3,35,13,7,35,29,5.6,36,34,1],
 [63,5,2.4,67,10,7.2,62,21,5,58,29,.95],
 [46,28,4.4,50,30,7,39,42,6.5,23,53,5.7,7,59,.58],
 [50,30,1.2,61,39,3.89,76,46,6.5,88,49,8.5,95,50,.81],
 [24,63,1.18,29,63,6.3,56,59,4,70,57,5.7,75,59,4.4,71,60,.7],
 [45,46,2,51,50,8.7,50,59,6.7,49,80,7.1,47,91,6.9,36,85,.67],
 [34,68,3.42,35,71,6.9,26,79,6.8,13,86,.54],
 [60,69,.85,70,72,5.56,79,79,8.1,78,83,3.41,73,81,.61]
 ],[
 [43,4,.8,48,7,6.6,50,12,5.5,49,15,1],
 [18,15,1.1,19,21,6.1,16,28,6.3,13,29,1.3],
 [21,19,1.2,37,17,4.43,71,14,3.88,81,13,5.2,86,17,6.46,76,25,.63],
 [28,30,1.6,36,30,4.5,63,27,3.85,69,26,5.23,72,28,1.1],
 [49,19,2,50,22,6.43,44,33,5.3,31,46,5.7,16,53,5,5,55,.54],
 [52,29,1.3,62,38,4.17,73,44,6,87,48,7.7,95,49,.55],
 [20,36,1.1,26,38,4.62,30,42,4.81,27,42,.7],
 [77,31,3,77,34,5.1,68,39,.84],
 [31,47,2,34,52,5.72,34,68,5.17,32,73,1],
 [33,48,1,50,47,3.59,62,45,4.4,66,48,5.78,64,56,4.47,64,67,5.36,62,70,1],
 [35,58,.94,42,58,3.96,57,55,3.3,63,55,1],
 [35,68,1.2,45,67,4.26,61,65,3.77,65,66,1.73],
 [48,68,3.46,51,72,5.9,50,86,6.4,47,93,5.83,38,86,.73],
 [32,74,3.07,32,78,6.31,24,84,5.89,13,87,.65],
 [63,73,1.1,73,77,5.2,81,84,7.46,81,87,3.6,77,86,.65]
 ]]
function lettering(c:CanvasRenderingContext2D,i:number,x:number,y:number){
 c.save();c.translate(x,y);c.scale(2.82,2.46);c.rotate([-.012,.018,-.033,.017][i]);c.translate(-50,-49)
 const rng=seed(310+i)
 for(const stroke of strokes[i]){
   const a=(n:number,j:number)=>stroke[Math.max(0,Math.min(n,stroke.length/3-1))*3+j]
   for(let k=0;k+1<stroke.length/3;k++){
     const n=Math.ceil(Math.hypot(a(k+1,0)-a(k,0),a(k+1,1)-a(k,1))*2.7)
     for(let t=0;t<n;t++){
       const f=t/n
       const interp=(j:number)=>{const p=a(k-1,j),q=a(k,j),r=a(k+1,j),s=a(k+2,j)
         return q+.5*f*((r-p)+f*(2*p-5*q+4*r-s+f*(3*(q-r)+s-p)))}
       const w=Math.max(.13,interp(2)*(.442+rng()*.061))
       c.beginPath();c.ellipse(interp(0),interp(1),w,w*.831,-.689,0,2*Math.PI);c.fill()
     }
   }
 }
 c.restore()
}
function typography(vertical:boolean,inscription:string){
 const W=vertical?384:1810,H=vertical?1612:312
 const map=canvasMap(W,H,c=>{
  c.fillStyle=vertical?'#decb98':'#31251c';c.fillRect(0,0,W,H)
  const ink=vertical?'#30231d':'#f2d098'
  c.strokeStyle=ink;c.lineWidth=5;c.strokeRect(18,18,W-36,H-36)
  c.lineWidth=2;c.strokeRect(28,28,W-56,H-56)
  c.fillStyle=ink;c.textAlign='center';c.textBaseline='middle';c.font='bold '+(vertical?218:210)+'px WorldText'
    ;[...inscription].forEach((s,i)=>vertical?c.fillText(s,W/2,H*.137+292*i):lettering(c,i,W*.154+i*421,H*.492))
  c.fillStyle='#aa3c25';c.fillRect(W-111,H-112,57,58);c.fillStyle='#f1d9aa';c.font='bold 42px WorldText';c.fillText('汀',W-83,H-79)
  let rnd=seed(132)
  for(let i=0;i<115000;i++){
   c.fillStyle=rnd()<.54?'#e7cb9133':'#1e231a20';c.fillRect(rnd()*W,rnd()*H,rnd()*4,rnd()*2)
  }
 })
 map.flipY=false;return map
}
// The r188 renderer calls the mesh's own frustum test for the main
// camera, each shadow face, and reflected cameras. Preserve the built-in
// coarse sphere. Then reject only a disjoint world-space box. This matters
// for a long shelf or roof whose sphere can cover several lamp cube faces.
// The editable hierarchy stays intact. Keep skinned/morphed, instanced and
// vertex-animated materials on their own culling paths.
function fitStaticBounds(o:T.Mesh){
 const g=o.geometry
 if(o instanceof T.InstancedMesh||o instanceof T.SkinnedMesh||o.morphTargetInfluences||Array.isArray(o.material))return
 if(/fern|silk|selvedge|leav|lichen|reedleaf|damask|linen|bark|willow|foliage/i.test(o.material.name))return
 if(!g.boundingBox)g.computeBoundingBox()
 if(!g.boundingBox||g.boundingBox.isEmpty())return
 const local=g.boundingBox.clone(),box=local.clone()
 const cached=new T.Matrix4().makeScale(0,0,0)
 const ordinary=o.intersectsFrustum.bind(o)
 o.intersectsFrustum=(frustum)=>{
   if(!ordinary(frustum))return false
   if(!cached.equals(o.matrixWorld)){
      cached.copy(o.matrixWorld)
      box.copy(local).applyMatrix4(cached).expandByScalar(.052)
   }
   return frustum.intersectsBox(box)
 }
}
// The colour pass needs its original UVs, material, tangents and stable IDs.
// In r188 the opaque PCF depth and distance passes only need positions and
// winding. Reindex the exact triangles into a separate, shadow-only layer.
// Neither image resolution nor the set of surfaces changes. Keep animated,
// transparent, cut-out, instanced and custom shadow casters on Three's path.
// Merge only bit-identical *position* records for depth drawing. Keep
// seam normals, tangents, colours and texcoords on the original colour mesh.
function compactDepth(source:number[],indices:number[]){
 const data=new Float32Array(source)
 const words=new Uint32Array(data.buffer)
 const count=data.length/3
 let size=16
 while(size<count*2)size*=2
 const slots=new Uint32Array(size),remap=new Uint32Array(count)
 let used=0
 for(let i=0;i<count;i++){
    const x=words[3*i],y=words[3*i+1],z=words[3*i+2]
    let key=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791)
    key=(key^(key>>>16))&(size-1)
    for(;;){
       const old=slots[key]-1
       if(old<0){
         const j=used++
         words[3*j]=x;words[3*j+1]=y;words[3*j+2]=z
         slots[key]=j+1;remap[i]=j;break
       }
       if(words[3*old]===x&&words[3*old+1]===y&&words[3*old+2]===z){remap[i]=old;break}
       key=(key+1)&(size-1)
    }
 }
 for(let i=0;i<indices.length;i++)indices[i]=remap[indices[i]]
 return new T.BufferAttribute(data.slice(0,3*used),3)
}
// Secondary views are several times smaller than the presentation image.
// Select a second index range without copying the vertex streams.
// Picking, collision, early depth and both discrete-GPU primary views
// always use the original range. Lite permits a projected-error choice
// outside the close-up zone. Protect UV seams on that path.
// No component pruning. The normal draw path remains valid without WASM.
import {MeshoptSimplifier as reducer} from 'meshoptimizer/simplifier'
function secondaryIndex(g:T.BufferGeometry,tolerance:number,ratio:number,keepSeams=false){
 const positions=g.getAttribute('position'),src=g.index
 if(!src||src.count<576||src.count%3||g.groups.length>0||g.drawRange.start!==0||g.drawRange.count!==Infinity)return
 let coords:Float32Array
 if(positions.itemSize===3&&!positions.normalized&&positions instanceof T.BufferAttribute&&positions.array instanceof Float32Array)coords=positions.array
 else{
   coords=new Float32Array(positions.count*3)
   for(let i=0;i<positions.count;i++){
     coords[i*3]=positions.getX(i);coords[i*3+1]=positions.getY(i);coords[i*3+2]=positions.getZ(i)
   }
 }
 const target=3*Math.max(12,Math.floor(src.count*ratio/3))
 const [low,error]=reducer.simplify(new Uint32Array(src.array),coords,3,target,tolerance,keepSeams?['ErrorAbsolute']:['ErrorAbsolute','Permissive'])
 if(!low.length||low.length>=src.count*.93||!(error<=tolerance*1.01))return
 return {low,error}
}
function depthLevel(g:T.BufferGeometry,eco:boolean){
 if(!eco)return
 const q=secondaryIndex(g,.0046,.126)
 if(!q)return
 const [remap,count]=reducer.compactMesh(q.low)
 const attr=g.getAttribute('position')
 const smaller=new T.BufferGeometry(),pos=new Float32Array(count*3)
 for(let i=0;i<remap.length;i++){
   const k=remap[i]
   if(k!==0xffffffff){
     pos[k*3]=attr.getX(i);pos[k*3+1]=attr.getY(i);pos[k*3+2]=attr.getZ(i)
   }
 }
 smaller.setIndex(new T.BufferAttribute(q.low,1))
 smaller.setAttribute('position',new T.BufferAttribute(pos,3));smaller.computeBoundingBox();smaller.computeBoundingSphere()
 return smaller
}
// A lock is a strip of paired vertices, not an unordered triangle soup.
// Retain the root, the tip, the winding and both sides of *every* lock.
// Check the actual exported strips. No inference from the vertex numbers.
function combedIndex(g:T.BufferGeometry,tolerance:number){
 const positions=g.getAttribute('position'),ix=g.index
 if(!ix||!positions||ix.count%6||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity)return
 const v=ix.array,span:number[]=[],edge:[number,number][]=[]
 const a=new T.Vector3(),b=new T.Vector3(),p=new T.Vector3()
 let worst=0,strands=0
 function limit(i:number,j:number){
    let split=0,error=-1
    for(let side=0;side<2;side++){
       a.fromBufferAttribute(positions,edge[i][side])
       b.fromBufferAttribute(positions,edge[j][side]).sub(a)
       const m=Math.max(1e-16,b.lengthSq())
       for(let h=i+1;h<j;h++){
         p.fromBufferAttribute(positions,edge[h][side]).sub(a)
         const t=T.MathUtils.clamp(p.dot(b)/m,0,1)
         const e=p.addScaledVector(b,-t).lengthSq()
         if(e>error){error=e;split=h}
       }
    }
    if(error>tolerance*tolerance){limit(i,split);limit(split,j);return}
    worst=Math.max(worst,error)
    span.push(edge[i][0],edge[i][1],edge[j][1],edge[i][0],edge[j][1],edge[j][0])
 }
 function finish(){
   if(edge.length<2)return
   limit(0,edge.length-1);strands++;edge.length=0
 }
 for(let k=0;k<v.length;k+=6){
   const fan=v[k]===v[k+3]&&v[k+2]===v[k+4]
   const flipped=v[k+1]===v[k+3]&&v[k+2]===v[k+5]
   if(!fan&&!flipped)return
   const last=edge.at(-1)
   if(last&&(last[0]!==v[k]||last[1]!==v[k+1]))finish()
   if(!edge.length)edge.push([v[k],v[k+1]])
   edge.push(fan?[v[k+5],v[k+2]]:[v[k+2],v[k+4]])
   if(edge.length>80)return
 }
 finish()
 if(!strands||span.length>=ix.count*.93)return
 return {low:new Uint32Array(span),error:Math.sqrt(worst),strands}
}
// PCF writes nearest depth. No colour blending, including on alpha-tested
// casters. Group their *submissions* by depth program while retaining the
// original drawables, per-light frustum tests, layers and material hooks.
// The camera, point cube and both sun cascades still traverse the same pose.
function shadowList(ctx:Context){
 const {renderer,scene}=ctx,map=renderer.shadowMap,submit=map.render
 if(T.REVISION!=='188'||map.type!==T.PCFShadowMap)return
 const list=new T.Scene(),entries=list.children
 // A map-type switch invalidates non-casters as well.
 list.traverse=scene.traverse.bind(scene)
 const buckets:T.Object3D[][]=[]
 const ids=new Map<string,T.Object3D[]>()
 const lookup:T.Object3D[][]=[]
 const fallback:T.Object3D[]=[];buckets.push(fallback)
 function caster(o:T.Object3D){
    if(!o.visible)return
    // Keep a caster with children as an intact subtree. The stock
    // traversal then draws its descendants once, in authored order.
    if(!o.castShadow||!(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points)){
       for(let i=0;i<o.children.length;i++)caster(o.children[i])
       return
    }
    let bin=lookup[o.id]
    if(!bin){
       const g=o.geometry,m=Array.isArray(o.material)?o.material[0]:o.material
       if(!m){fallback.push(o);return}
       const key=[o instanceof T.SkinnedMesh,o instanceof T.InstancedMesh,o instanceof T.BatchedMesh,
         g.morphAttributes.position?.length||0,!!g.morphAttributes.normal,!!g.morphAttributes.color,
         m.shadowSide??'d'+m.side,!!g.attributes.tangent,
         m.alphaTest||m.alphaToCoverage||m.displacementMap?m.id:'',o.customDistanceMaterial?.id,o.customDepthMaterial?.id].join('/')
       bin=ids.get(key)!
       if(!bin){bin=[];ids.set(key,bin);buckets.push(bin)}
       lookup[o.id]=bin
    }
    bin.push(o)
 }
 const warmup=new T.Scene()
 warmup.matrixWorldAutoUpdate=false
 map.render=function(lights,root,camera){
    if(root===warmup)root=scene
    if(root!==scene||!lights.length||(!map.autoUpdate&&!map.needsUpdate)||map.type!==T.PCFShadowMap)
       return submit.call(this,lights,root,camera)
    caster(scene)
    let at=0
    for(const bucket of buckets){
       for(let i=0;i<bucket.length;i++)entries[at++]=bucket[i]
       bucket.length=0
    }
    entries.length=at
    return submit.call(this,lights,list,camera)
 }
 // Borrow the real cameras and lights for a shadow-only pass. Traversal
 // of the light list happens in Three's normal render state, with the
 // original contacts, skin matrices and caster list, before colour.
 return {prime(){
    try{
       scene.traverseVisible(o=>{if(o instanceof T.Light)warmup.children.push(o)})
       renderer.render(warmup,ctx.cam)
    }finally{warmup.children.length=0}
 },dispose(){
    map.render=submit;entries.length=buckets.length=lookup.length=0;ids.clear()
 }}
}
// Keep the loading cover and the browser event loop live during mesh
// reduction. Take snapshots in traversal order, and yield only between
// complete records. No draw sees partly assembled index ranges.
function loadingSlices(){
 let deadline=performance.now()+140
 return ()=>{
    if(performance.now()<deadline)return
    return new Promise<void>(ready=>setTimeout(()=>{
       deadline=performance.now()+140;ready()
    },0))
 }
}
async function secondaryViews(ctx:Context,ambient:T.MeshDepthMaterial){
 const reuseShadow=shadowList(ctx)
 const {cam,renderer,scene}=ctx
 // This recipe binds immutable UV transforms on its surface maps.
 // Keep the original matrices and only skip the repeated trigonometry on
 // each material switch. Exclude animated water, point sprites and videos.
 const fixedUV=new Set<T.Texture>()
 scene.traverse(o=>{
    if(!(o instanceof T.Mesh)||Array.isArray(o.material)||!(o.material instanceof T.MeshStandardMaterial))return
    const m=o.material
    for(const t of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.alphaMap,m.aoMap,m.bumpMap,m.emissiveMap]){
       if(!t||!t.matrixAutoUpdate||t.isRenderTargetTexture||t instanceof T.VideoTexture||t.userData.animatedUV)continue
       t.updateMatrix();t.matrixAutoUpdate=false;fixedUV.add(t)
    }
 })
 const ranges=new Map<T.BufferGeometry,{count:number,first:number,error:number}>()
 const processed=new Set<T.BufferGeometry>()
 let original=0,lod=0,worst=0,locks=0,hairSource=0,hairReduced=0
 scene.updateMatrixWorld()
 const next=loadingSlices(),parts:T.Object3D[]=[]
 scene.traverse(o=>parts.push(o))
 function selectRange(o:T.Object3D){
   if(!(o instanceof T.Mesh)||o instanceof T.BatchedMesh||o instanceof T.InstancedMesh||!o.layers.isEnabled(0))return
   const g=o.geometry as T.BufferGeometry
   if(processed.has(g))return
   processed.add(g)
   const mat=String(o.material?.name||'')
   if(/^(tea|Eyes|Eyelashes|Eyebrows|Hair|Guard hairs|Sable undercoat)$/.test(mat))return
   const comb=/^(Soft black|Warm black|Dormant silver)$/.test(mat)
   if(comb&&!ctx.config.eco)return
   const scale=Math.max(1,o.matrixWorld.getMaxScaleOnAxis())
   const threshold=(o instanceof T.SkinnedMesh?.00118:.0032)*(ctx.config.eco?1:.668)/scale
   const coarse=comb?combedIndex(g,.00248/scale):undefined
   if(coarse){locks+=coarse.strands;hairSource+=g.index!.count/3;hairReduced+=coarse.low.length/3}
   const keepSeams=!!ctx.config.eco&&!o.userData.earlyExact&&!/^Skin|^Eyes/.test(mat)
   const q=comb?coarse:secondaryIndex(g,threshold,o instanceof T.SkinnedMesh?.172:.19,keepSeams)
   if(!q) return
   const ix=g.index!,first=ix.count,count=q.low.length
   const combined=ix.array instanceof Uint16Array?new Uint16Array(first+count):new Uint32Array(first+count)
   combined.set(ix.array);combined.set(q.low,first)
   g.setIndex(new T.BufferAttribute(combined,1));g.setDrawRange(0,first)
   ranges.set(g,{count,first,error:comb?0:q.error});worst=Math.max(worst,q.error*scale);original+=first/3;lod+=count/3
 }
 for(const o of parts){
   selectRange(o)
   const wait=next();if(wait)await wait
 }
 const draw=renderer.renderBufferDirect
 // Mirrors have a separate camera-space light array in Three. Preserve the
 // engine's program and uniform bindings per view rather than rewiring each
 // physical material on every crossing. Inherit the live material so that
 // pose-dependent maps, colour, exposure and fine surface uniforms stay live.
 const views=new Map<T.Material,Map<number,T.Material>>()
 function viewFor(m:T.Material,id:number,plain=false){
   let bank=views.get(m)
   if(!bank)views.set(m,bank=new Map())
   let v=bank.get(id)
   // Keep one ordinary material layout per shader class. The surface
   // textures, colours, transforms and callback closures remain shared.
   // Do not rewrap per-face slots or an extended material hierarchy.
   const shape=Object.getPrototypeOf(m)
   if(plain&&(m instanceof T.MeshDepthMaterial||m instanceof T.MeshDistanceMaterial)){
      if(!v||v.version!==m.version){
         if(!v){
            v=m instanceof T.MeshDepthMaterial?new T.MeshDepthMaterial():new T.MeshDistanceMaterial()
            bank.set(id,v)
         }
         // This bucket contains only opaque, undeformed PCF material
         // states. The source may change on each cube face. Keep its
         // current winding and never inherit a colour texture.
         const uuid=v.uuid
         Object.assign(v,m,{uuid,map:null,alphaMap:null,_listeners:(v as any)._listeners})
      }
      v.side=m.side;v.visible=m.visible
      return v
   }
   if((id===1||id>=32)&&(shape===T.MeshStandardMaterial.prototype||shape===T.MeshPhysicalMaterial.prototype)){
     const from=m as T.MeshStandardMaterial
     if(!v||v.version!==from.version){
       if(!v){
          v=shape===T.MeshPhysicalMaterial.prototype?new T.MeshPhysicalMaterial():new T.MeshStandardMaterial()
          bank.set(id,v)
       }
       const uuid=v.uuid
       Object.assign(v,from,{uuid,_listeners:(v as any)._listeners})
     }
     const view=v as T.MeshStandardMaterial
     view.emissiveIntensity=from.emissiveIntensity
     view.opacity=from.opacity;view.roughness=from.roughness;view.metalness=from.metalness
     view.side=from.side;view.envMapIntensity=from.envMapIntensity
     return v
   }
   if(!v){
     const stamp=new T.Material()
     v=Object.create(m,{
       id:{value:stamp.id},uuid:{value:stamp.uuid},
       _listeners:{writable:true,value:undefined}
     }) as T.Material
     bank.set(id,v)
   }
   return v
 }
 // Three issues two ordered draws for transparent double-sided surfaces.
 // Do not collapse them: both glass interfaces contribute to reflections.
 // A per-face slot avoids deriving full program parameters on each flip.
 const faces=new Map<T.Material,{source:number,revision:number}>()
 function twoSided(m:T.Material,view:number){
   let state=faces.get(m)
   if(!state)faces.set(m,state={source:m.version,revision:m.version})
   if(m.version!==state.source+1)state.revision++
   state.source=m.version
   const slot=viewFor(m,2+view*2+m.side)
   if(!Object.hasOwn(slot,'version')){
     const generation=state
     Object.defineProperty(slot,'version',{get:()=>generation.revision})
   }
   return slot
 }
 function select(camera:T.Camera,m:T.Material,o:T.Object3D,g:T.BufferGeometry){
    // A material shared by rig variants must not alternate between
    // morph channel counts on every draw. The layer, light version and
    // pose are still live. The solver leaves the source indices intact.
    const targets=g.morphAttributes.position?.length||0
    const signature=targets*4+Number(!!g.morphAttributes.normal)+2*Number(!!g.morphAttributes.color)
    if(m instanceof T.MeshDepthMaterial||m instanceof T.MeshDistanceMaterial){
       const style=Number(o instanceof T.SkinnedMesh)+2*Number(o instanceof T.InstancedMesh)+4*Number(o instanceof T.BatchedMesh)
       // An opaque shadow has no alpha rejection and writes only
       // depth. Keep texture bindings for cutouts, glass masks and any
       // custom depth program, including the multi-draw cells.
       const plain=camera!==cam&&m!==ambient&&!m.alphaTest&&!m.alphaHash&&!m.alphaToCoverage&&
         !m.displacementMap&&!m.clippingPlanes&&!('wireframe' in m&&m.wireframe)&&!o.customDepthMaterial&&!o.customDistanceMaterial
       const key=16+style+8*m.side+(plain?512:32*Number(!!m.map)+64*Number(!!m.alphaMap)+128*Number(m.alphaTest>0))+256*Number(!!g.attributes.tangent)+1024*signature
       const v=viewFor(m,key,plain)
       if(m instanceof T.MeshDistanceMaterial){
         const metadata=renderer.properties
         ;(metadata.get(v) as any).light=(metadata.get(m) as any).light
       }
       return v
    }
    if(!(m instanceof T.MeshStandardMaterial))return m
    if(m.transparent&&!m.forceSinglePass&&m.side!==T.DoubleSide&&(m.name==='glass'||m.name==='Hair'))return twoSided(m,Number(camera!==cam))
    if(signature!==0)return viewFor(m,32+signature*2+Number(camera!==cam))
    if(camera===cam)return m
    return viewFor(m,1)
 }
 // Retain one visible range per static cell. Only the colour submission
 // changes. Visibility, picking, shadow geometry and the original ID pass
 // continue to refer to the separate, full-resolution meshes.
 function colourCells(){
   if(T.REVISION!=='188'||!('worldCells' in renderer)||!renderer.extensions.has('WEBGL_multi_draw')||ctx.config.colourCells===false)return
   const world=ctx.world,unit=new T.Matrix4()
   if(!world.matrixWorld.equals(unit))return
   type Patch=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
   const families=new Map<string,Patch[]>()
   for(const o of world.children){
     if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh||o instanceof T.InstancedMesh||o instanceof T.BatchedMesh||
        !o.visible||!o.userData.earlyExact||!o.name.startsWith('batch ')||!o.matrixWorld.equals(unit)||o.castShadow||
        o.layers.mask!==1||!o.frustumCulled||o.children.length||o.userData.dynamic||o.animations.length)continue
     const m=o.material,g=o.geometry as T.BufferGeometry
     if(!(m instanceof T.MeshStandardMaterial)||m.transparent||m.alphaTest||m.alphaHash||m.polygonOffset||!g.index||
        g.groups.length||g.drawRange.start||Object.keys(g.morphAttributes).length)continue
     const attributes=Object.entries(g.attributes)
     if(attributes.some(([,v])=>!(v instanceof T.BufferAttribute)||v.normalized||!(v.array instanceof Float32Array)))continue
     const layout=attributes.map(([k,v])=>k+v.itemSize).sort()
     const key=[m.id,o.receiveShadow,o.renderOrder,...layout].join('/')
     let parts=families.get(key)
     if(!parts)families.set(key,parts=[])
     parts.push(o as Patch)
   }
   let meshes=0,surfaces=0,submitted=0
   const fr=new T.Frustum(),pv=new T.Matrix4()
   for(const parts of families.values()){
     if(parts.length<3)continue
     const mat=parts[0].material
     const merged=mergeGeometries(parts.map(o=>o.geometry),false)
     if(!merged||!merged.index)throw Error('Cannot assemble colour cells')
     const starts=new Int32Array(parts.length),counts=new Int32Array(parts.length)
     const queue={starts,counts,count:0}
     const pack=Object.assign(new T.Mesh(merged,mat),{worldCells:queue})
     pack.receiveShadow=parts[0].receiveShadow
     pack.name='Cells '+mat.name
     pack.renderOrder=parts[0].renderOrder
     pack.userData.colourCells=true;pack.matrixAutoUpdate=false
     let vertex=0,element=0
     const records=parts.map(o=>{
       const g=o.geometry,index=element,offset=vertex,low=ranges.get(g)
       const main=low?low.first:g.index!.count
       if(low&&low.first+low.count!==g.index!.count)throw Error('Colour cell range')
       vertex+=g.getAttribute('position').count
       element+=g.index!.count
       return {o,index,main,low,offset}
     })
     if(vertex!==merged.getAttribute('position').count||element!==merged.index.count)throw Error('Cell topology changed')
     merged.computeBoundingBox();merged.computeBoundingSphere()
     const bytes=merged.index.array.BYTES_PER_ELEMENT
     // The colour buffer stores both original and secondary ranges.
     // Preserve the original per-cell bounds and select by camera as in
     // the single-draw path. A reflection may project during the main view.
     pack.intersectsFrustum=f=>{
       for(const {o} of records)if(o.visible&&o.intersectsFrustum(f))return true
       return false
     }
     pack.onBeforeRender=(_r,_s,camera)=>{
        fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
        const reduced=ctx.config.secondary&&camera!==cam
        let at=0
        for(let h=0;h<records.length;h++){
           const {o,index,main,low}=records[h]
           if(!o.visible||!o.intersectsFrustum(fr))continue
           const use=reduced&&low
           starts[at]=(index+(use?low!.first:0))*bytes
           counts[at++]=use?low!.count:main
        }
        queue.count=at
     }
     for(const {o,offset,main} of records){
        // The lens still reads each original local index buffer. Share
        // the immutable position/UV/normal streams with the GPU batch.
        const g=o.geometry
        for(const [k,a]of Object.entries(g.attributes)){
           const dst=pack.geometry.getAttribute(k).array
           const first=offset*a.itemSize
           g.setAttribute(k,new T.BufferAttribute(dst.subarray(first,first+a.itemSize*a.count),a.itemSize,false))
        }
        o.userData.colourSource=true
        o.layers.disable(0)
        meshes++;submitted+=main/3
     }
     world.add(pack);surfaces++
   }
   return {surfaces,meshes,submitted}
 }
 const joined=colourCells()
 // Keep transparent sorting and per-surface visibility. Each fixed
 // pane contributes its back interface and then its front interface.
 // The reversed index range carries flipped normals, matching the two
 // standard passes. Only adjacent items in the actual view are batched.
 function glazing(){
   const world=ctx.world,limit=96
   if(T.REVISION!=='188'||!('worldCells' in renderer)||!renderer.extensions.has('WEBGL_multi_draw')||
      !world.matrixWorld.equals(new T.Matrix4())||ctx.config.paneCells===false)return
   type WindowPart=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
   const parts:WindowPart[]=[]
   const translation=new T.Matrix4()
   for(const obj of world.children){
     if(!(obj instanceof T.Mesh)||obj instanceof T.SkinnedMesh||obj instanceof T.InstancedMesh||
        obj instanceof T.BatchedMesh||obj.castShadow||!obj.receiveShadow||obj.userData.dynamic||
        obj.animations.length||obj.children.length||!/^Glass\d*$/.test(obj.name))continue
     const m=obj.material as T.MeshStandardMaterial,g=obj.geometry as T.BufferGeometry
     if(!(m instanceof T.MeshStandardMaterial)||m.name!=='glass'||!m.transparent||m.depthWrite||
        m.alphaTest||m.side!==T.DoubleSide||m.forceSinglePass||m.wireframe||m.displacementMap||
        !g.index||g.groups.length||g.drawRange.start||Object.keys(g.morphAttributes).length||
        ranges.has(g)||!g.attributes.normal||!g.attributes.position)continue
     const e=obj.matrixWorld.elements
     if(!obj.matrixWorld.equals(translation.makeTranslation(e[12],e[13],e[14])))continue
     if(parts.length&&parts[0].material!==m)continue
     if(parts.length<limit)parts.push(obj as WindowPart)
   }
   if(parts.length<3)return
   const original=parts[0].material,count=parts.length
   const packSize=parts.reduce((n,o)=>n+o.geometry.attributes.position.count*2,0)
   const pane=new T.BufferGeometry()
   const total=parts.reduce((n,o)=>n+o.geometry.index!.count*2,0)
   const ids:number[]=[],arr=new Float32Array(packSize*4)
   for(const [name,a] of Object.entries(parts[0].geometry.attributes)){
     for(const {geometry} of parts){
       const value=geometry.getAttribute(name)
       if(!value||a.itemSize!==value.itemSize||a.itemSize>4)return
     }
     pane.setAttribute(name,new T.BufferAttribute(new Float32Array(packSize*a.itemSize),a.itemSize))
   }
   const records=new Map<T.Object3D,{first:number,size:number,matrix:T.Matrix4}>()
   let offset=0
   for(const [i,o] of parts.entries()){
      const g=o.geometry,a=g.getAttribute('position'),indices=g.index!,size=indices.count
      const tr=o.matrixWorld.elements
      records.set(o,{first:ids.length,size:size*2,matrix:o.matrixWorld.clone()})
      for(const back of [true,false]){
        for(const [name,dst] of Object.entries(pane.attributes)){
           const src=g.getAttribute(name)
           for(let j=0;j<a.count;j++)for(let c=0;c<src.itemSize;c++){
             const raw=src.getComponent(j,c)
             const v=name==='position'?raw+tr[12+c]:name==='normal'&&back?-raw:raw
             dst.setComponent(j+offset,c,v)
           }
        }
        for(let j=0;j<a.count;j++){
          const w=(offset+j)*4
          arr[w]=a.getX(j);arr[w+1]=a.getY(j);arr[w+2]=a.getZ(j);arr[w+3]=i
        }
        for(let j=0;j<size;j+=3)ids.push(indices.getX(j)+offset,indices.getX(j+(back?2:1))+offset,indices.getX(j+(back?1:2))+offset)
        offset+=a.count
      }
   }
   if(ids.length!==total||offset!==packSize)throw Error('Window index range')
   pane.setIndex(ids);pane.setAttribute('_wbPane',new T.BufferAttribute(arr,4))
   const eyes=new Float32Array(count*3)
   const glass=viewFor(original,12) as T.MeshStandardMaterial
   glass.forceSinglePass=true;glass.side=T.FrontSide
   glass.customProgramCacheKey=()=>original.customProgramCacheKey()+'/pair/'+count
   glass.onBeforeCompile=(code,r)=>{
      original.onBeforeCompile.call(glass,code,r)
      const project='#include <project_vertex>'
      if(!code.vertexShader.includes(project)||!code.vertexShader.includes('wbLocal=position;'))throw Error('Window vertex contract')
      code.uniforms.wbEyePane={value:eyes}
      // The baking process preserves local coordinates for the
      // condensation. Match the original CPU camera translations
      // to retain precision for millimetre-scale glass edges.
      code.vertexShader='attribute vec4 _wbPane; uniform vec3 wbEyePane['+count+'];\n'+code.vertexShader
        .replace('wbLocal=position;','wbLocal=_wbPane.xyz;')
        .replace(project,`
          mat4 glassView=modelViewMatrix;
          glassView[3]=vec4(wbEyePane[int(_wbPane.w)],1.);
          vec4 mvPosition=glassView*vec4(_wbPane.xyz,1.);
          gl_Position=projectionMatrix*mvPosition;
        `)
   }
   const starts=new Int32Array(count),counts=new Int32Array(count)
   const queue={starts,counts,count:0},width=pane.index!.array.BYTES_PER_ELEMENT
   const pack=Object.assign(new T.Mesh(pane,glass),{worldCells:queue})
   pack.name='Window interfaces';pack.receiveShadow=true
   // Compile the paired shader alongside the scene, never enqueue it independently.
   pack.userData.colourCells=true;pack.visible=false;pack.layers.disableAll();world.add(pack)
   const mv=new T.Matrix4()
   const collect=(items:any[],first:number,eye:T.Camera)=>{
      let n=0
      for(let j=first;j<items.length&&n<count;j++){
         const {object:o,material,geometry,group}=items[j]
         const p=records.get(o)
         if(!p||material!==original||geometry!==o.geometry||group||!o.layers.test(eye.layers)||!o.matrixWorld.equals(p.matrix))break
         starts[n]=p.first*width;counts[n++]=p.size
      }
      if(n<2)return
      for(let i=0;i<count;i++){
         const e=mv.multiplyMatrices(eye.matrixWorldInverse,parts[i].matrixWorld).elements
         eyes[3*i]=e[12];eyes[3*i+1]=e[13];eyes[3*i+2]=e[14]
      }
      queue.count=n
      return pack
   }
   for(const o of parts)Object.assign(o,{worldPanes:collect})
   return {count,total,dispose(){
     for(const o of parts)Reflect.deleteProperty(o,'worldPanes')
     pack.removeFromParent();pane.dispose()
   }}
 }
 const windows=glazing()

 const eyeSpace=new T.Sphere()
 function atDistance(mesh:T.Object3D,g:T.BufferGeometry,error:number){
   // No higher than one nominal pixel of projected simplification error
   // at the nearest point on the object's enclosing sphere. Stay exact
   // for the principal faces and for any surface enclosing the eye.
   if(!ctx.config.eco||!(mesh instanceof T.Mesh)||!error)return false
   if(mesh.userData.earlyExact)return false
   if(mesh instanceof T.SkinnedMesh&&/^Skin|^Eyes/.test(mesh.material?.name))return false
   if(!g.boundingSphere)g.computeBoundingSphere()
   const bounds=mesh instanceof T.SkinnedMesh?mesh.boundingSphere:g.boundingSphere
   if(!bounds)return false
   eyeSpace.copy(bounds).applyMatrix4(mesh.matrixWorld).applyMatrix4(cam.matrixWorldInverse)
   const near=-eyeSpace.center.z-eyeSpace.radius
   const density=.5*renderer.domElement.height*cam.projectionMatrix.elements[5]
   return near>1.15&&error*mesh.matrixWorld.getMaxScaleOnAxis()*density<near*.98
 }
 renderer.renderBufferDirect=function(camera,root,g,m,o,group){
    const originalMaterial=m
    m=select(camera,m,o,g)
    const range=ctx.config.secondary&&ranges.get(g)
    if(!range||group||camera===cam&&originalMaterial!==ambient&&!atDistance(o,g,range.error))return draw.call(this,camera,root,g,m,o,group)
    g.setDrawRange(range.first,range.count)
    try{return draw.call(this,camera,root,g,m,o,group)}finally{g.setDrawRange(0,range.first)}
 }
 return {prime:reuseShadow?.prime,info:{original,lod,worst,joined,panes:windows?.count,meshes:ranges.size,locks,hairSource,hairReduced},dispose(){windows?.dispose();reuseShadow?.dispose();for(const t of fixedUV)t.matrixAutoUpdate=true;fixedUV.clear();renderer.renderBufferDirect=draw;ranges.clear();for(const bank of views.values())for(const m of bank.values())m.dispose();views.clear();faces.clear()}}
}
async function depthCells(ctx:Context,excluded:Set<T.Object3D>,ambient:T.MeshDepthMaterial){
 const {world,scene}=ctx
 const layer=29
 const lights:T.LightShadow[]=[],points:T.PointLight[]=[]
 scene.traverse(o=>{
    if((o instanceof T.PointLight||o instanceof T.DirectionalLight)&&o.castShadow)lights.push(o.shadow)
    if(o instanceof T.PointLight&&o.castShadow)points.push(o)
 })
 if(!lights.length||ctx.renderer.shadowMap.type!==T.PCFShadowMap)return null
 if(lights.some(s=>s.camera.layers.mask!==1))return null
 const group=new T.Group()
 group.name='Static shadow cells'
 type Cell={v:number[],tri:number[],seen:Map<number,number>,side:T.Side,exact:boolean}
 const blocks=new Map<number,Cell>(),p=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 let vertices=0,triangles=0,casters=0
 const affected:T.Mesh[]=[],sources:T.Mesh[]=[]
 const unit=new T.Matrix4()
 let saved=0
 world.updateWorldMatrix(true,true)
 const next=loadingSlices(),items:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[]
 eachMesh(world,o=>items.push(o))
 function includeCaster(o:typeof items[number]){
   if(!o.castShadow||o instanceof T.InstancedMesh||o instanceof T.SkinnedMesh||o.morphTargetInfluences||!o.layers.isEnabled(0))return
   for(let u:T.Object3D|null=o;u&&u!==scene;u=u.parent)
     if(u.userData.dynamic||u.animations.length||excluded.has(u)||!u.visible||u instanceof T.Bone)return
   const g=o.geometry,m=o.material
   if(!m.isMeshStandardMaterial||m.transparent||m.alphaTest||m.alphaMap||m.alphaToCoverage||m.displacementMap||m.shadowSide!=null||m.clipShadows||m.wireframe||!m.visible)return
   if(o.customDepthMaterial||o.customDistanceMaterial||o.matrixWorld.determinant()<=0||g.drawRange.start||g.drawRange.count!==Infinity)return
   if(/fern|silk|selvedge|leav|lichen|reedleaf|damask|linen|bark|willow|foliage/i.test(m.name))return
   const pos=g.getAttribute('position'),idx=g.index,count=idx?idx.count:pos.count
   if(!count||count%3)return
   const exact=o.matrixWorld.equals(unit)&&pos.array instanceof Float32Array&&!pos.normalized&&m.depthWrite&&o.layers.isEnabled(20)
   if(exact)sources.push(o)
   // Three's ordinary and distance depth shaders do not use rest attributes.
   const fetch=(point:T.Vector3,index:number)=>point.fromBufferAttribute(pos,index).applyMatrix4(o.matrixWorld)
   function emit(cell:Cell,v:T.Vector3,id:number){
     const source=vertices+id
     let mapped=cell.seen.get(source)
     if(mapped===undefined){
       mapped=cell.v.length/3;cell.seen.set(source,mapped)
       cell.v.push(v.x,v.y,v.z)
     }
     cell.tri.push(mapped)
   }
   for(let k=0;k<count;k+=3){
      const i=idx?idx.getX(k):k,j=idx?idx.getX(k+1):k+1,h=idx?idx.getX(k+2):k+2
      fetch(a,i);fetch(b,j);fetch(c,h)
      p.addVectors(a,b).add(c).multiplyScalar(1/3)
      // Split nearby walls finely for the travelling lamp. On the opposite
      // bank only the two solar cascades render these opaque structures.
      const near=p.x>-7.4&&p.x<4.96&&p.z<3.58&&p.z>-3.48
      const width=near?.794:5.8
      const ix=Math.floor((p.x+.897)/width),iz=Math.floor((p.z+1.092)/(near?.793:width))
      // Separate the steps, furniture, header and the roof. A single
      // vertical column can otherwise reach every face of a cube shadow.
      const slab=!near?0:p.y<.986?1:p.y<1.574?2:p.y<2.18?3:p.y<2.811?4:p.y<3.299?5:6
      if(Math.max(Math.abs(ix),Math.abs(iz))>480)throw Error('shadow cell coordinate range')
      // Keep the few long structural edges out of compact bevel
      // clusters. One cross-room triangle can enlarge an entire cell.
      const limit=near?.168:2.0
      const broad=a.distanceToSquared(b)>limit||a.distanceToSquared(c)>limit||b.distanceToSquared(c)>limit
      const key=(exact?268435456:0)+(broad?-(m.side+1):((slab*3+m.side)*1024+ix+512)*1024+iz+512)
      let cell=blocks.get(key)
      if(!cell){cell={v:[],tri:[],seen:new Map(),side:m.side,exact};blocks.set(key,cell)}
      emit(cell,a,i);emit(cell,b,j);emit(cell,c,h)
   }
   affected.push(o);casters++;vertices+=pos.count;triangles+=count/3
 }
 for(const o of items){
   includeCaster(o)
   const wait=next();if(wait)await wait
 }
 if(!casters)return null
 const pre=new T.Scene(),depthMaterials=new Map<T.Side,T.MeshDepthMaterial>()
 pre.matrixWorldAutoUpdate=false
 let depthFaces=0
 const {renderer,cam}=ctx
   // Shadow, ambient depth and early-Z share one packed buffer. The
   // last uses the exact range. Apply cell box and lamp radius culling before packing
   // the draws. A single multi-draw is one API submission, not one triangle.
   const multi=renderer.extensions.has('WEBGL_multi_draw')&&T.REVISION==='188'&&ctx.config.depthRanges!==false
   // The positions were transformed to world coordinates at packing
   // time. All instance transforms are identity. Keep the multi-draw
   // ranges but do not fetch and multiply a matrix per vertex.
   const fast=multi&&ctx.config.fixedDepth!==false
   const direct=<M extends T.Material>(m:M)=>{
     if(fast)m.onBeforeCompile=shader=>{
       shader.vertexShader='#undef USE_BATCHING\n'+shader.vertexShader
     }
     return m
   }
   // The contact material is shared with other objects. They are not
   // BatchedMeshes, so the additional undef has no effect on them.
   let anyExisting=false
   scene.traverse(o=>{if(o instanceof T.BatchedMesh)anyExisting=true})
   if(!anyExisting)direct(ambient)
   const earlyLayer=26
   const cohorts=new Map<number,{side:T.Side,exact:boolean,cells:T.BufferGeometry[]}>()
   const batches:T.BatchedMesh[]=[]
   const depthBins=async()=>{
     for(const {side,exact,cells} of cohorts.values()){
       const scaled:(T.BufferGeometry|undefined)[]=[]
       for(const g of cells){
         scaled.push(depthLevel(g,!!ctx.config.hasReduced))
         const wait=next();if(wait)await wait
       }
       const all=cells.concat(scaled.filter((g):g is T.BufferGeometry=>!!g))
       const count=all.reduce((sum,g)=>sum+g.getAttribute('position').count,0)
       const elements=all.reduce((sum,g)=>sum+g.index!.count,0)
       const material=exact?new T.MeshDepthMaterial({colorWrite:false,side}):new T.MeshBasicMaterial({side})
       const draw=new T.BatchedMesh(cells.length,count,elements,material)
       if(fast){
         direct(material)
         draw.customDepthMaterial=direct(new T.MeshDepthMaterial())
         draw.customDistanceMaterial=direct(new T.MeshDistanceMaterial())
       }
       draw.sortObjects=false;draw.perObjectFrustumCulled=false
       draw.name='Opaque depth · ranges'
       draw.matrixAutoUpdate=false
       draw.layers.set(layer)
       draw.castShadow=true
       if(exact){draw.layers.enable(20);draw.layers.enable(earlyLayer)}
       const table=cells.map((g,i)=>{
          const main=draw.addGeometry(g),id=draw.addInstance(main),proxy=scaled[i]
          const cheap=proxy?draw.addGeometry(proxy):main
         const bounds=g.boundingBox!.clone(),outer=bounds.clone().expandByScalar(.052)
         return {id,bounds,outer,main,cheap,sphere:g.boundingSphere!.clone()}
       })
       draw.computeBoundingBox();draw.computeBoundingSphere()
       draw.intersectsFrustum=f=>{
          const lamp=points.find(l=>f===l.shadow.getFrustum())?.shadow.camera
          let total=0
          const low=ctx.config.secondary&&(!!lamp||lights.some(s=>s.getFrustum()===f)||cam.layers.isEnabled(20))
          for(const entry of table){
            const which=low?entry.cheap:entry.main
            if(which!==draw.getGeometryIdAt(entry.id))draw.setGeometryIdAt(entry.id,which)
            const ok=(!lamp||entry.bounds.distanceToPoint(lamp.position)<=lamp.far+.06)&&
              f.intersectsSphere(entry.sphere)&&f.intersectsBox(entry.outer)
            draw.setVisibleAt(entry.id,ok)
            if(ok)total++
          }
          return total>0
       }
       group.add(draw);batches.push(draw)
       cells.length=0
     }
   }
 function prime(surface:T.WebGLRenderTarget|null=null){
    if(depthFaces===0||renderer.getRenderTarget()!==surface)return false
    const active=renderer.shadowMap.enabled
    const mask=cam.layers.mask
    try{
       renderer.shadowMap.enabled=false
       if(multi){
          // The opaque ranges are static with identity world matrices.
          // Keep the depth-only render state separate from the lit scene.
          cam.layers.set(earlyLayer)
          renderer.render(group,cam)
       }else renderer.render(pre,cam)
    }finally{
       cam.layers.mask=mask
       renderer.shadowMap.enabled=active
    }
    return true
 }
 function dispose(){for(const m of depthMaterials.values())m.dispose()}
 const colours=new Map<T.Side,T.MeshBasicMaterial>()
 let submitted=0
 for(const block of blocks.values()){
   const wait=next();if(wait)await wait
   const geom=new T.BufferGeometry()
   const compact=compactDepth(block.v,block.tri)
   saved+=block.v.length/3-compact.count
   geom.setAttribute('position',compact);geom.setIndex(block.tri)
   geom.computeBoundingBox();geom.computeBoundingSphere()
   if(multi){
      const key=(block.exact?4:0)+block.side
      if(!cohorts.has(key))cohorts.set(key,{side:block.side,exact:block.exact,cells:[]})
      cohorts.get(key)!.cells.push(geom)
      if(block.exact)depthFaces+=geom.index!.count/3
      submitted+=geom.index!.count/3
      continue
   }
   let mat=colours.get(block.side)
   if(!mat){mat=new T.MeshBasicMaterial({side:block.side});colours.set(block.side,mat)}
   const shell=new T.Mesh(geom,mat)
   shell.layers.set(layer);shell.castShadow=true;shell.name='Opaque depth'
   shell.matrixAutoUpdate=false
   fitStaticBounds(shell)
   const original=shell.intersectsFrustum.bind(shell)
   const bounds=geom.boundingBox!
   shell.intersectsFrustum=f=>{
     // A square cube face's far corners lie outside the photometric
     // range. The fragment shader applies zero light there.
     for(const light of points)if(f===light.shadow.getFrustum()){
       if(bounds.distanceToPoint(light.shadow.camera.position)>light.shadow.camera.far+.06)return false
       break
     }
     return original(f)
   }
   if(block.exact){
      // All saved positions are the same float32 values and use identity
      // transforms in the main pass. Never substitute the rounded product of
      // a node's matrix, even if its error seems invisible in world space.
      let early=depthMaterials.get(block.side)
      if(!early){
         early=new T.MeshDepthMaterial({colorWrite:false,side:block.side})
         depthMaterials.set(block.side,early)
      }
      const fill=new T.Mesh(geom,early)
      fill.matrixAutoUpdate=false;fill.matrixWorldAutoUpdate=false
      fill.intersectsFrustum=original
      pre.add(fill)
      depthFaces+=geom.index!.count/3
      shell.layers.enable(20)
   }
   group.add(shell);submitted+=geom.index!.count/3
 }
 if(multi)await depthBins()
 if(submitted!==triangles)throw Error('opaque shadow topology changed')
 for(const original of affected)original.castShadow=false
 scene.add(group)
 for(const light of lights)light.camera.layers.enable(layer)
 for(const o of sources){o.layers.disable(20);o.userData.earlyExact=true}
 return {prime,dispose,report:{casters,triangles,submitted,cells:blocks.size,lights:lights.length,saved,depthFaces,depthCells:multi?[...blocks.values()].filter(x=>x.exact).length:pre.children.length,multi,fast,batches:batches.length}}
}
// Only solid plaster quads can hide a posed part. An authored name or a
// box around a window is not sufficient. Verify two coplanar triangles
// in the source geometry sharing a full diagonal. Never apply the test
// to a shadow or mirror camera, or to the collision/raycast hierarchy.
function wallCover(ctx:Context){
 const {world,cam}=ctx
 type Patch={x0:number,x1:number,y0:number,y1:number,z:number}
 const panels:Patch[]=[]
 const pose=world.matrixWorld.clone()
 if(!ctx.skipBatch&&!ctx.gray)eachMesh(world,o=>{
   if(!/^(Plaster infill|Half wall|Rear lime wall)(?:\.\d+)?$/.test(o.userData.worldID||''))return
   const m=o.material,g=o.geometry,id=g.index,a=g.getAttribute('position')
   if(m.name!=='plaster'||m.side!==T.DoubleSide||m.transparent||m.opacity!==1||m.alphaMap||m.alphaTest||m.displacementMap||!m.depthWrite||!m.visible||!o.visible||!id||o instanceof T.InstancedMesh||o instanceof T.SkinnedMesh||o.morphTargetInfluences||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity)return
   for(let n:T.Object3D|null=o;n;n=n.parent)if(n.userData.dynamic||n.animations?.length||!n.visible)return
   const vertex=(k:number)=>new T.Vector3().fromBufferAttribute(a,id.getX(k)).applyMatrix4(o.matrixWorld)
   const halves=new Map<string,number>()
   for(let i=0;i<id.count;i+=3){
      const v=[vertex(i),vertex(i+1),vertex(i+2)]
      const r=new T.Box3().setFromPoints(v),{x:x0,y:y0,z}=r.min,{x:x1,y:y1}=r.max
      if(r.max.z!==z||x1-x0<.21||y1-y0<.21)continue
      if(v.some(p=>(p.x!==x0&&p.x!==x1)||(p.y!==y0&&p.y!==y1)))continue
      const bits=v.reduce((n,p)=>n|1<<((p.x===x1?1:0)+(p.y===y1?2:0)),0)
      if(![7,11,13,14].includes(bits))continue
      const key=[x0,x1,y0,y1,z].join('/'),old=halves.get(key)
      // The shared diagonal is either 0--3 or 1--2 in binary XY order.
      if(old!==undefined&&((old&bits)===9||(old&bits)===6)){
        panels.push({x0:x0+.012,x1:x1-.012,y0:y0+.012,y1:y1-.012,z})
        halves.delete(key)
      }else halves.set(key,bits)
   }
 })
 const view=new T.Frustum(),pv=new T.Matrix4(),eye=new T.Vector3(),aim=new T.Vector3()
 let active=false,occluded=0,tested=0
 function update(){
   tested=occluded=0
   active=panels.length>0&&world.matrixWorld.equals(pose)&&world.visible
   if(!active)return
   cam.getWorldPosition(eye);cam.getWorldDirection(aim)
   view.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
 }
 function hidden(f:T.Frustum,b:T.Box3){
   if(!active||b.isEmpty())return false
   for(let i=0;i<6;i++)if(!f.planes[i].equals(view.planes[i]))return false
   tested++
   const a=b.min,d=b.max
   const nearDepth=aim.x*((aim.x>=0?a.x:d.x)-eye.x)+aim.y*((aim.y>=0?a.y:d.y)-eye.y)+aim.z*((aim.z>=0?a.z:d.z)-eye.z)
   if(nearDepth<=cam.near+.02)return false
   for(const s of panels){
     const dz=s.z-eye.z
     if(dz>=0?a.z<s.z+.014:d.z>s.z-.014)continue
     // Project the eight corners to the wall from the camera origin.
     // Convexity covers the interior. Check both depth extrema against
     // the inset rectangle and fail open if the near plane could clip it.
     let inside=true
     for(let k=0;k<2;k++){
       const t=dz/((k?d.z:a.z)-eye.z)
       if(!(t>0&&t<1&&t*nearDepth>cam.near+.011&&
          eye.x+(a.x-eye.x)*t>s.x0&&eye.x+(d.x-eye.x)*t<s.x1&&
          eye.y+(a.y-eye.y)*t>s.y0&&eye.y+(d.y-eye.y)*t<s.y1)){
         inside=false;break
       }
     }
     if(inside){occluded++;return true}
   }
   return false
 }
 return {update,hidden,info:()=>({panels:panels.length,tested,occluded})}
}

// Display calibration of the locked base textures. Preserve both the
// glTF colour factor and the source tint (linear RGB in the extras).
const calibration:Record<string,[string,string,number]>={
  slate:['#aaa9a2','#b7bcc0',1],cobbles:['#b7bdbf','#a1adb8',1],roof:['#2c343b','#60666c',1],
  lightwood:['#f9dfbf','#ffe8cc',2.76],beam:['#dbb09d','#c07f58',1],blackwood:['#7f6753','#796158',1],
  deck:['#c2a48d','#b8926d',1],plaster:['#ece6d4','#ffefdd',1.68],canopy:['#322c24','#c5b8a7',1]
}
function gain(m:T.MeshStandardMaterial){
 const spec=calibration[m.name]
 if(!spec)return
 const a=new T.Color(spec[0]),b=new T.Color(spec[1]).multiplyScalar(spec[2])
 m.color.multiply(new T.Color(b.r/a.r,b.g/a.g,b.b/a.b))
}
function prepare(ctx:Context){
 const done=new Set<T.Material>(),glaze:T.MeshStandardMaterial[]=[],lit:T.MeshStandardMaterial[]=[]
 const gray=new T.MeshStandardMaterial({color:'#acaaa4',roughness:.72,side:T.DoubleSide})
 const fabrics=new Map<string,T.MeshStandardMaterial>()
 const drapes=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>()
 const wind={rack:0,curtain:0,rigid:0}
 const glazes=new Map<T.Material,T.MeshStandardMaterial>()
 function storage(o:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,m:T.MeshStandardMaterial,id:string){
    let glaze=glazes.get(m)
    if(!glaze){
       glaze=m.clone();glaze.userData.vessel=true
       if(m.name==='ink'){glaze.color.set('#243132');glaze.roughness=.32}
       if(m.name==='lacquer')glaze.roughness=.306
       glazes.set(m,glaze)
    }
    o.material=glaze
    const g=o.geometry,pos=g.getAttribute('position')
    if(!g.boundingBox)g.computeBoundingBox()
    const b=g.boundingBox!,h=Math.max(.0005,b.max.y-b.min.y)
    const field=new T.BufferAttribute(new Float32Array(pos.count*4),4)
    const belly=id.startsWith('Tea caddy')
    for(let i=0;i<pos.count;i++){
       const t=(pos.getY(i)-b.min.y)/h
       field.setXYZW(i,pos.getX(i),pos.getZ(i),t,belly?1:0)
    }
    g.setAttribute('_wbWheel',field)
 }
 const posts=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>()
 const carved=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>()
 function roundPost(o:T.Mesh,m:T.MeshStandardMaterial){
    const arm=!!o.userData.filletStations
    const table=arm?carved:posts
    let finish=table.get(m)
    if(!finish){
       finish=m.clone();table.set(m,finish)
       finish.userData.turned=arm?'arch':'shaft'
       finish.normalScale.multiplyScalar(arm?.54:.564)
    }
    o.material=finish
 }
 const silks=new Map<string,T.MeshStandardMaterial>()
 const prints=new Map<number,T.CanvasTexture>()
 const scrolls=new T.MeshStandardMaterial({map:teaLabel(),roughness:.837})
 scrolls.name='Shop labels'
 let idx=0,idxLabel=0
 eachMesh(ctx.world,o=>{
   const m=o.material,n=m.name,id=o.userData.worldID||''
   o.castShadow=!['glow','wick','lampshade','bar','glass'].includes(n);o.receiveShadow=true
   if(ctx.gray&&n!=='glass'){o.material=gray;return}
   if(id.startsWith('Tea scroll')){
      paperCoordinates(o,o.userData.seal??(idxLabel++*5)%6)
      o.material=scrolls;return
   }
   // Dye alone is not a motion channel. The same indigo and selvedge
   // are used on tightly tied bundles and on fixed edges of the books.
   if(/^(?:Curtain|Bound silk edge|Silk hem|Silk heading|Heading tab)(?:\.\d+)?$/.test(id)){
      let drape=drapes.get(m)
      if(!drape){
         drape=m.clone()
         drape.userData.wbCloth='curtain'
         if(n==='silk')drape.side=T.DoubleSide
         drapes.set(m,drape)
      }
      wind.curtain++;o.material=drape;return
   }
   if(id.startsWith('Dyers cloth')){
      wind.rack++
      // Distance from the top of this cloth, measured before any batch
      // transform. Clamp the entire turn over the rod. All folds below
      // the first 58 mm are free to move.
      const g=o.geometry,p=g.getAttribute('position')
      const slack=new T.BufferAttribute(new Float32Array(p.count),1)
      let top=-Infinity
      for(let i=0;i<p.count;i++)top=Math.max(top,p.getY(i))
      for(let i=0;i<p.count;i++)slack.setX(i,T.MathUtils.smoothstep(top-p.getY(i),.058,.88))
      g.setAttribute('_wbHang',slack)
     let fabric=fabrics.get(n)
     if(!fabric){
       fabric=m.clone();fabric.name=n==='linen'?'linenChalk':'linenIndigo'
       fabric.userData.wbCloth='rack';fabric.side=T.DoubleSide;fabrics.set(n,fabric)
     }
     o.material=fabric;return
   }
   if(n==='selvedge'||n==='linenIndigo')wind.rigid++
   if(n==='bar'&&id===ctx.config.stern?.mantle&&!!id){
     // The work light has a frosted mantle. Its face must glow even
     // when the source is inside it and never hits an outward normal.
     const glass=m.clone()
     glass.name='Work globe'
     glass.emissive.set('#ffcc83')
     glass.roughness=.48
     glass.side=T.DoubleSide
     o.material=glass
     lit.push(glass)
     return
   }
   if(id.startsWith('Oiled silk')){
     const serial=Number(id.split('.')[1]||0)
     const design=n==='glow'?0:([1,0,2,1,2,1,0][serial]??(serial+Math.floor(serial/3))%3)
     const key=n+'-'+design,art=n==='glow'?-1:design
     let cloth=silks.get(key)
     if(!cloth){
       cloth=m.clone();silks.set(key,cloth);cloth.name='Shade '+n
       if(!prints.has(art))prints.set(art,silkPrint(n==='glow',design))
       cloth.map=prints.get(art)!;cloth.emissiveMap=cloth.map
       cloth.color.set('#ffebc5');cloth.emissive.set(n==='glow'?'#ffc369':design===1?'#ffb062':design===2?'#ff9353':'#ffa251')
       cloth.roughness=.814;cloth.side=T.DoubleSide
       lit.push(cloth)
     }
     o.material=cloth;return
   }
   if(id.startsWith('Lettering')||id.startsWith('Shop strip')){
     const v=!!id.startsWith('Shop')
     const map=typography(v,v?['春水煎新茗','小窗聽雨聲'][idx++]:'雨汀茶寮')
     map.anisotropy=8
     const relief=map.clone();relief.colorSpace=T.NoColorSpace;relief.needsUpdate=true
     o.material=new T.MeshStandardMaterial({map,roughness:v?.794:.48,bumpMap:relief,bumpScale:v?.0002:.0028});return
   }
   const shaft=((/^Porch post(?:\.\d+)?$/.test(id)&&n==='beam')||!!o.userData.filletStations)&&!!m.map&&!!o.geometry.getAttribute('uv')
   if((n==='celadon'||n==='china')&&!o.geometry.getAttribute('_wbPorcelain')){
      // Retain the local wheel chart across batching. Non-cup ceramics
      // carry the same attribute, with a zero radius. Units are metres.
      const g=o.geometry,pos=g.getAttribute('position')
      const wheel=new T.BufferAttribute(new Float32Array(pos.count*4),4)
      if(/^Teacup(?:\.\d+)?$/.test(id)){
         if(!g.boundingBox)g.computeBoundingBox()
         const b=g.boundingBox!,r=Math.max(.001,(b.max.x-b.min.x+b.max.z-b.min.z)*.25)
         const x=.5*(b.min.x+b.max.x),z=.5*(b.min.z+b.max.z)
         for(let i=0;i<pos.count;i++)wheel.setXYZW(i,pos.getX(i)-x,pos.getY(i)-b.min.y,pos.getZ(i)-z,r)
      }
      g.setAttribute('_wbPorcelain',wheel)
   }
   if(n==='copper'&&!o.geometry.getAttribute('_wbTool')){
     const g=o.geometry,p=g.getAttribute('position')
     const trace=new T.BufferAttribute(new Float32Array(p.count*4),4)
     const hand=/^Bronze bail(?:\.\d+)?$/.test(id)
     const plate=/^Escutcheon(?:\.\d+)?$/.test(id)
     if(hand||plate){
        if(!g.boundingBox)g.computeBoundingBox()
        const box=g.boundingBox!,center=box.getCenter(new T.Vector3())
        // Neutral coordinates measured on the 9.2 mm circular bar. The
        // two quarter turns have a 28 mm radius and an 85 mm straight.
        for(let j=0;j<p.count;j++){
           const x=p.getX(j)-center.x,y=p.getY(j)-center.y,z=p.getZ(j)
           if(plate){trace.setXYZW(j,x,y,z-center.z,2);continue}
           const u=Math.abs(y)-.0425,v=z-box.max.z+.0092+.028
           const capped=Math.max(0,u)
           const bend=Math.atan2(capped,Math.max(v,0))
           const along=Math.min(Math.abs(y),.0425)+.028*bend+Math.max(-v,0)
           const cast=u<=0?v-.028:Math.hypot(capped,Math.max(0,v))-.028
           trace.setXYZW(j,x,Math.sign(y)*along,cast,1)
        }
     }
     g.setAttribute('_wbTool',trace)
   }
   const caddy=/^(Tea caddy|Tea cork|Tea lid|Lid lip|Caddy shoe)(?:\.\d+)?$/.test(id)&&/^(ink|lacquer|pottery|earthenware)$/.test(n)
   if(done.has(m)){if(shaft)roundPost(o,m);if(caddy)storage(o,m,id);return}
   done.add(m)
   for(const t of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.aoMap])if(t)t.anisotropy=8
   if(m.userData.tint){
    // The shared JPEG also carries occlusion and roughness. Small
    // nonzero blue values on lime, clay, timber or rock are not metal.
    // Keep the R/G data and leave all standalone metal finishes alone.
    if(['fine_grained_wood','grey_plaster_02','mossy_stone_wall','rough_wood','seaworn_stone_tiles'].includes(m.userData.surface)){
       m.metalness=0
       m.metalnessMap=null
    }
    m.color.multiply(new T.Color().fromArray(m.userData.tint))
    gain(m)
    m.aoMapIntensity=.76
   }
   if(shaft)roundPost(o,m)
   if(caddy)storage(o,m,id)
   if(n==='glass'){m.opacity=.186;m.side=T.DoubleSide;m.transparent=true;m.depthWrite=false;m.roughness=.16;glaze.push(m)}
   if(['glow','wick','bar','lampshade','paperDusk','paperEmber'].includes(n))lit.push(m)
   if(n==='canopy'){const fibre=splitBamboo();m.roughness*=.671/.64;gain(m);m.map=fibre.map;m.normalMap=fibre.normal;m.normalScale.set(.71,.71)}
   if(n==='silk'||n==='fern'||n==='canopy')m.side=T.DoubleSide
   if(n==='tea'){m.roughness=.124;m.side=T.DoubleSide;m.metalness=0}
 })
 return {glaze,lit,wind}
}
function cupSlopes(motion:Context['motion'],radius:number){
 const positions:number[][]=motion.bowl.map((row:any)=>row[0]),fps=motion.fps
 const steps=8,dt=1/(fps*steps),n=positions.length-1
 // The bowl stays upright. Estimate the translating frame's acceleration
 // from the exported bake, including vertical motion. Two damped modes
 // are an approximation to slosh, not a general fluid simulation.
 const a=positions.map((p,i)=>p.map((q,k)=>i===0||i===n?0:
     (positions[i+1][k]+positions[i-1][k]-2*q)*fps*fps))
 const result=[[0,0]],length=radius*.674
 let x=0,z=0,vx=0,vz=0
 for(let i=0;i<n;i++)for(let k=1;k<=steps;k++){
    const u=(k-.5)/steps
    const force=(j:number)=>a[i][j]+(a[i+1][j]-a[i][j])*u
    const gravity=9.81+force(1)
    if(gravity<=0)throw Error('unsupported bowl acceleration')
    vx-=dt*((gravity*x+force(0))/length+8.85*vx)
    vz-=dt*((gravity*z+force(2))/length+8.85*vz)
    x+=vx*dt;z+=vz*dt
    result.push([x,z])
 }
 return result
}
// Inner wall of the turned bowl, in units of its nominal radius. Split at
// the same two shoulders as the lathe in the quay recipe.
function bore(y:number){
 return y<.47?.593+(.82-.593)*(y-.271)/.199:
    y<.79?.82+.102*(y-.47)/.32:.922+.012*(y-.79)/.129
}
function displacement(r:number,p:number,y:number,x:number,z:number,tiltX:number,tiltZ:number,level:number,out:T.Vector3){
 const rise=(x*tiltX+z*tiltZ)/r
 const base=y/r+level
 // Keep the radial fraction relative to the inner profile. Intersect the
 // inclined sheet with one linear wall segment at a time. In particular
 // the tiny overlap of the wet rim with the pot is never lost on a downswing.
 const mid=.102/.32
 let k=(.82+mid*(base-.47))/(p-mid*rise)
 const h=base+rise*k
 if(h<.47){
    const q=(.82-.593)/.199
    k=(.82+q*(base-.47))/(p-q*rise)
 }else if(h>.79){
    const q=.012/.129
    k=(.922+q*(base-.79))/(p-q*rise)
 }
 out.set(x*k,(base+rise*k)*r,z*k)
}
function steeping(ctx:Context,bowl:T.Group){
 const parts:T.Mesh[]=[]
 eachMesh(bowl,o=>{
    if(/^(Tea|Infusion bead)(?:\.\d+)?$/.test(o.userData.worldID||''))parts.push(o)
 })
 const disc=parts.find(o=>/^Tea(?:\.|$)/.test(o.userData.worldID))
 if(!disc)throw Error('missing bowl interface')
 const beads=parts.filter(o=>o!==disc).map(mesh=>({mesh,point:mesh.position.clone()}))
 parts.forEach(o=>o.userData.dynamic=true)
 const geo=disc.geometry
 const source=geo.getAttribute('position'),moving=new T.Float32BufferAttribute(new Float32Array(3*source.count),3)
 // Shared glTF accessors (especially normals) are read-only.
 geo.setAttribute('position',moving.setUsage(T.DynamicDrawUsage))
 geo.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(3*source.count),3).setUsage(T.DynamicDrawUsage))
 const v=new T.Vector3(),rest=Array.from({length:source.count},(_,i)=>new T.Vector3().fromBufferAttribute(source,i))
 const r=Math.max(...rest.map(p=>Math.hypot(p.x,p.z)))/.89
 if(Math.abs(r-.062)>.0001||Math.abs(Math.min(...rest.map(p=>p.y))/r-.646)>.001)throw Error('rebuild the carried bowl profile')
 const wall=rest.map(p=>bore(p.y/r))
 const curves=cupSlopes(ctx.motion,r),end=curves.length-1
 const peak=curves.reduce((largest,[x,z])=>Math.max(largest,Math.hypot(x,z)),0)
 const peakAt=curves.findIndex(([x,z])=>Math.hypot(x,z)===peak)/(8*ctx.motion.fps)
 if(!Number.isFinite(peak)||peak>.25)throw Error('revisit bowl headroom or hand acceleration')
 let lastX=NaN,lastZ=NaN,low=0,high=0
 function tick(t:number){
   const phase=(t%ctx.motion.seconds)*ctx.motion.fps*8
   const i=Math.min(end-1,Math.floor(phase)),s=phase-i
   const a=curves[i],b=curves[i+1]
   let tx=a[0]+(b[0]-a[0])*s,tz=a[1]+(b[1]-a[1])*s
   if(Math.abs(tx)+Math.abs(tz)<1.e-7)tx=tz=0
   if(lastX===tx&&lastZ===tz)return
   lastX=tx;lastZ=tz
   // Second-order volume correction for a flared wall.
   const shift=-.5*(.102/.32)*bore(.646)*(tx*tx+tz*tz)
   low=Infinity;high=-Infinity
   for(let j=0;j<rest.length;j++){
     const p=rest[j]
     displacement(r,wall[j],p.y,p.x,p.z,tx,tz,shift,v)
     moving.setXYZ(j,v.x,v.y,v.z)
     low=Math.min(low,v.y);high=Math.max(high,v.y)
   }
   for(const {mesh,point:p} of beads){
     displacement(r,bore(p.y/r),p.y,p.x,p.z,tx,tz,shift,mesh.position)
     mesh.updateMatrix()
   }
   if(high>=.918*r||low<=.304*r)throw Error('bowl level out of range')
   moving.needsUpdate=true
   geo.computeVertexNormals()
   geo.computeBoundingBox();geo.computeBoundingSphere()
 }
 tick(0)
 return {tick,info:()=>({tilt:[lastX,lastZ],low,high,freeboard:.919*r-high,count:rest.length,beads:beads.length,peak,peakAt})}
}
// Asset fetch and texture decoding can finish in different orders on two
// cold starts. Three's default opaque sort uses material.id, which reflects
// completion order. Use assembly order for exact-depth ties on coplanar trim.
// Preserve the renderer's grouping, depth and transparent ordering rules.
function orderSurfaces(ctx:Context){
 const materials:number[]=[],objects:number[]=[]
 let count=0,ink=0
 ctx.scene.traverse(o=>{
    objects[o.id]=++count
    if(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points)
       for(const m of Array.isArray(o.material)?o.material:[o.material]){
          if(!materials[m.id])materials[m.id]=++ink
       }
 })
 const code=(a:any)=>materials[a.material.id]??(ink+a.material.id)
 const key=(a:any)=>objects[a.id]??(count+a.id)
 const order=(a:any,b:any)=>a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder
 ctx.renderer.setOpaqueSort((a:any,b:any)=>order(a,b)||code(a)-code(b)||a.materialVariant-b.materialVariant||a.z-b.z||key(a)-key(b))
 // A negative global renderOrder puts the glass in front of even the
 // nearest hair. Use a separate depth key for each posed head. Preserve
 // the layering of the undercoat, scalp cards and strands only within
 // that head. Reproject for each mirror as well as the principal view.
 const headAt=new Map<T.Object3D,T.Bone>()
 const depth=new Map<T.Bone,number>()
 ctx.scene.traverse(o=>{
    if(!(o instanceof T.SkinnedMesh)||!o.material.transparent)return
    if(!/^(Hair|Sable undercoat|Soft black|Warm black|Dormant silver|Guard hairs|Eyelashes|Eyebrows)$/.test(o.material.name))return
    const bone=o.skeleton.getBoneByName('head')
    if(bone){headAt.set(o,bone);depth.set(bone,0)}
 })
 const point=new T.Vector4(),clip=new T.Matrix4()
 // Three r188 sorts by clip-space z, before the perspective divide.
 ctx.scene.onBeforeRender=(_renderer,_scene,eye)=>{
    clip.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    for(const head of depth.keys()){
       const w=head.matrixWorld.elements
       depth.set(head,point.set(w[12],w[13],w[14],1).applyMatrix4(clip).z)
    }
 }
 const plane=(item:any)=>{
    const bone=headAt.get(item.object)
    return bone?depth.get(bone)!:item.z
 }
 ctx.renderer.setTransparentSort((a:any,b:any)=>a.groupOrder-b.groupOrder||plane(b)-plane(a)||a.renderOrder-b.renderOrder||key(a)-key(b))
}

// Stationary panels, roof timbers, jars, shelves, stone and wood intercept
// light from the seven fixed silk pendants. Evaluate visibility from the
// actual mesh once while the scene loads. Keep moving lights and actors out
// of this cache. The carried lantern has its own live shadow pass.
function fixedVisibility(ctx:Context,lamps:T.PointLight[]){
 const {scene,world,renderer}=ctx
 if(ctx.gray)return null
 const side=256,rows=lamps.length,extent=1.164,mask=22
 if(rows!==7)throw Error('unexpected number of fixed pendants')
 const target=new T.WebGLRenderTarget(side*6,side*rows,{
   type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:true,
   minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:false})
 const angles=[
    [1,0,0,0,1,0],[-1,0,0,0,1,0],[0,1,0,0,0,-1],[0,-1,0,0,0,1],[0,0,1,0,1,0],[0,0,-1,0,1,0]]
 const view=new T.PerspectiveCamera(2*Math.atan(extent)*180/Math.PI,1,.035,10.25)
 view.layers.set(mask)
 const moments=new T.ShaderMaterial({
   side:T.DoubleSide,
   vertexShader:`
    varying vec3 wbOffset;
    void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*viewMatrix*p;
      wbOffset=p.xyz-cameraPosition;
    }`,
   fragmentShader:`
    varying vec3 wbOffset;
    void main(){
      float d=length(wbOffset);
      // The emitter includes the ribs, silk and both caps within 0.29m.
      if(d<.29)discard;
      float k=exp(2.13*(min(4.46,d)-2.23));
      gl_FragColor=vec4(k,k*k,-1./k,1./(k*k));
    }`})
 const shell=new T.Mesh(new T.BoxGeometry(10,10,10),moments)
 shell.layers.set(mask);shell.renderOrder=1000
 const keep:T.Mesh[]=[]
 const old=renderer.getRenderTarget(),override=scene.overrideMaterial,bg=scene.background
 const shadow=renderer.shadowMap.enabled
 try{
   world.updateWorldMatrix(true,true)
   eachMesh(world,o=>{
      if(o.material.transparent||o instanceof T.SkinnedMesh||o instanceof T.InstancedMesh)return
      for(let p:T.Object3D|null=o;p&&p!==world;p=p.parent)if(p.userData.dynamic||p.animations?.length)return
      // Exclude meshes in remote cells before material override.
      const g=o.geometry
      if(!g.boundingSphere)g.computeBoundingSphere()
      const b=g.boundingSphere!.clone().applyMatrix4(o.matrixWorld)
      if(lamps.every(light=>b.distanceToPoint(light.position)>4.42))return
      o.layers.enable(mask);keep.push(o)
   })
   scene.add(shell)
   renderer.shadowMap.enabled=false;scene.background=null;scene.overrideMaterial=moments
   target.scissorTest=true
   for(const [row,light]of lamps.entries()){
      view.position.copy(light.position);shell.position.copy(view.position)
      for(const [i,[x,y,z,a,b,c]] of angles.entries()){
         target.viewport.set(i*side,row*side,side,side);target.scissor.copy(target.viewport)
         view.up.set(a,b,c);view.lookAt(view.position.clone().add(new T.Vector3(x,y,z)))
         // Generate the filter hierarchy only after the 42nd face.
         target.texture.generateMipmaps=row===rows-1&&i===5
         renderer.setRenderTarget(target);renderer.render(scene,view)
      }
   }
   return {tex:target.texture,bytes:()=>target.width*target.height*(4+8*4/3),dispose:()=>target.dispose(),info:{side,rows,casters:keep.length}}
 }catch(error){target.dispose();throw error}
 finally{
   scene.remove(shell);shell.geometry.dispose();moments.dispose()
   scene.overrideMaterial=override;scene.background=bg;renderer.shadowMap.enabled=shadow
   for(const o of keep)o.layers.disable(mask)
   renderer.setRenderTarget(old)
 }
}

decorate.queuePortrait=queuePortrait
export function decorate(ctx:Context):Fx{
 const {scene,config,world,gray}=ctx
 const get=(name:string)=>{const o=world.getObjectByName(name);if(!o)throw Error('assembly '+name);return o as T.Group}
 const left=get('ShutterL'),right=get('ShutterR'),ferry=get('Ferry'),scull=get('Scull'),lamp=get('TravelLamp')
 const gates=[get('LockEast'),get('LockWest')]
 const vessel=get('TeaBowl'),head=ctx.actor.scene.getObjectByName('head')!
 const infusion=steeping(ctx,vessel)
 // A light displaced toward the rower's arm escapes the lamp and
 // clips cloth and skin. Validate in the mantle's own local axes
 // before merging the opaque surfaces. The emitter must stay inside
 // the central part of its frosted enclosure for the entire ride.
 if(config.stern?.mantle){
    let found=0
    ferry.updateWorldMatrix(true,true)
    const source=ferry.localToWorld(new T.Vector3().fromArray(config.stern.position))
    eachMesh(ferry,o=>{
       if(o.userData.worldID!==config.stern.mantle)return
       const p=o.worldToLocal(source.clone())
       o.geometry.computeBoundingBox()
       const bb=o.geometry.boundingBox!
       const c=bb.getCenter(new T.Vector3()),sz=bb.getSize(new T.Vector3())
       if(Math.min(sz.x,sz.y,sz.z)<=0||!bb.containsPoint(p)||
          Math.hypot((p.x-c.x)/sz.x,(p.z-c.z)/sz.z)>.24||
          Math.abs(p.y-c.y)>.33*sz.y)throw Error('emitter outside work lamp')
       found++
    })
    if(found!==1)throw Error('missing or ambiguous work lamp mantle')
 }
 const finishes=prepare(ctx)
 const soles=footings(ctx)
 // Extract footprints before combining surfaces. The top boards include
 // the narrow side stand. Do not approximate an entire bay by a single box.
 const walls=[
   [-7.11,-3.764,-1.395,-1.083],[-2.377,2.513,-1.419,-1.063],[3.93,7,-1.419,-1.063]
 ]
 // Isolate the horizontal top of each slab while the transformed vertices
 // are still available separately. A probe outside the flat face (mortar
 // or eased edge) is not counted as a contact on the top plane.
 const pavements:T.Box3[]=[]
 world.updateWorldMatrix(true,true)
 eachMesh(world,o=>{
    if(o.userData.contact!=='floor'||!String(o.userData.worldID).startsWith('Paving stone'))return
    const p=new T.Vector3(),flat=new T.Box3(),attr=o.geometry.getAttribute('position')
    let y=-Infinity
    for(let i=0;i<attr.count;i++)y=Math.max(y,p.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld).y)
    for(let i=0;i<attr.count;i++){
      p.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld)
      if(Math.abs(p.y-y)<.000003)flat.expandByPoint(p)
    }
    if(flat.max.x-flat.min.x>.03&&flat.max.z-flat.min.z>.03)pavements.push(flat)
 })
 const blockers=wallCover(ctx)
 const footprints:Record<string,number>={}
 const edge=new T.Box3()
 const [leftEdge,rightEdge,insideEdge,canalEdge]=config.movement.bounds
 world.updateWorldMatrix(true,true)
 eachMesh(world,o=>{
    const label=String(o.userData.worldID||o.name).replace(/\.\d+$/,'')
    if(!/^(Tongue and groove|Shelf|Glazed stoneware|Column pad|Downspout|Mooring post)$/.test(label))return
    edge.setFromObject(o,true)
    const {min,max}=edge
    if(max.x<leftEdge||min.x>rightEdge||max.z<insideEdge||min.z>canalEdge)return
    if(walls.some(([a,b,c,d])=>Math.abs(a-min.x)+Math.abs(b-max.x)+Math.abs(c-min.z)+Math.abs(d-max.z)<.0001))return
    walls.push([min.x,max.x,min.z,max.z])
    footprints[label]=(footprints[label]||0)+1
 })
 const station=pilotStation(ferry)
 if(!ctx.skipBatch){
   for(const group of [left,right,scull,ferry,lamp,get('TeaBowl'),...gates,get('EastPanel'),get('WestPanel')])batch(group)
   batch(world,undefined,9.4)
   eachMesh(world,o=>{
     for(let n:T.Object3D|null=o;n&&n!==world;n=n.parent)if(n.userData.dynamic||n.animations?.length)return
     fitStaticBounds(o)
   })
 }
 const grove=garden(ctx,ctx.config.geometry.bankTrees,true)
 const actors=cast(ctx,ferry,scull,lamp,pavements,station,blockers.hidden)
 if(config.eco){
   eachMesh(scene,o=>{
      const m=o.material
      for(const tex of [m.map,m.normalMap,m.aoMap,m.roughnessMap,m.metalnessMap,m.emissiveMap]){
        if(tex&&tex.anisotropy>2)tex.anisotropy=2
      }
   })
 }
 const lens=protectLens(ctx.cam,[world,ctx.actor.scene,...scene.children.filter(o=>o.name.startsWith('Visitor '))],actors.influenceBoxes)
 const allowed=(v:T.Vector3)=>clear(v.x,v.z)
 eachMesh(lamp,o=>{o.castShadow=false})
 const glow=new T.PointLight('#ffb054',1.52,2.36,1.84);scene.add(glow)
 glow.castShadow=true;glow.shadow.mapSize.setScalar(ctx.config.eco?192:384);glow.shadow.camera.near=.034;glow.shadow.camera.far=2.45
 glow.shadow.normalBias=.009;glow.shadow.bias=-.00118
 // Derive light positions from the mounted objects, including edits to the
 // original model. Keep source order stable for high / realtime comparisons.
 const drops=new Map<string,T.Object3D>()
 world.traverse(o=>{
   if(/^Pendant(?:\.\d+)?$/.test(o.userData.worldID||''))drops.set(o.userData.worldID,o)
 })
 const warm=[1,2,5,0,4,6,3].map(i=>{
    const base=drops.get(i?'Pendant.'+String(i).padStart(3,'0'):'Pendant')
    if(!base)throw Error('Missing suspended lantern '+i)
    const l=new T.PointLight('#ffb56b',1.98,4.38,1.78)
    base.getWorldPosition(l.position);l.position.y+=.238;scene.add(l);return l
 })
 const bow=new T.PointLight('#ffb163',1.45,2.81,1.88);bow.position.set(-2.535,1.06,0);ferry.add(bow)
 const work=config.stern
 const stern=work?new T.PointLight(work.color,0,1.61,1.813):null
 if(stern){stern.position.fromArray(work.position);ferry.add(stern)}
 const occlusion=contact(ctx)
 const shadows=fixedVisibility(ctx,warm)
 const env=lighting(ctx,{uniforms:{...occlusion.uniforms,wbFixed:{value:shadows?.tex??null}}})
 occlusion.connect(env.uniforms,shadows?.tex??null,warm)
 env.install(scene)
 let aux:Awaited<ReturnType<typeof secondaryViews>>|undefined
 const buildDepth=()=>ctx.skipBatch||gray?null:depthCells(ctx,new Set([left,right,ferry,scull,lamp,get('TeaBowl'),...gates,get('EastPanel'),get('WestPanel')]),occlusion.material)
 let depth:Awaited<ReturnType<typeof depthCells>>=null
 const water=river(ctx,env.uniforms)
 orderSurfaces(ctx)
 const clear=(x:number,z:number)=>!walls.some(([xa,xb,za,zb])=>x>xa-.143&&x<xb+.143&&z>za-.143&&z<zb+.143)
 let previous=true,angle=1,lastTime=-1,phase=0,wet=0
 const origin=new T.Vector3()
 // A draw computes a single pose. Ambient occlusion, early depth, the
 // camera, and both mirrors read those same bone matrices. Invalidate
 // by draw serial, not by time — a seek or interaction can change a pose
 // at exactly the same clock tick. Do not cache developer probes.
 let serial=0,shared=false
 const restore=new Map<T.Skeleton,()=>void>()
 const sharePose=!gray&&config.sharePose!==false&&T.REVISION==='188'
 if(sharePose)scene.traverse(o=>{
   if(!(o instanceof T.SkinnedMesh)||restore.has(o.skeleton))return
   const sk=o.skeleton,prepare=sk.update
   let last=-1
   restore.set(sk,prepare)
   sk.update=function(){
     if(shared&&last===serial)return
     prepare.call(this)
     last=shared?serial:-1
   }
 })
 let wasAuto=true
 function unlock(){
   if(shared){scene.matrixWorldAutoUpdate=wasAuto;shared=false}
 }
 return {
  afterFrame:unlock,
  async prepare(){
    if(reducer.supported&&!ctx.skipBatch&&!gray){
      try{await reducer.ready;config.hasReduced=true}catch{config.hasReduced=false}
    }
    depth=await buildDepth()
    if(config.hasReduced)aux=await secondaryViews(ctx,occlusion.material)
    orderSurfaces(ctx)
  },
  primeLighting:()=>aux?.prime?.(),
  primeDepth:(surface?:T.WebGLRenderTarget|null)=>depth?.prime(surface)??false,
  tick(t,active,w,quality,h,dt){
   if(ctx.showcase&&Math.abs(t-lastTime)>.12||lastTime<0)angle=active?1:0
   if(active!==previous&&ctx.showcase&&dt===0)angle=active?1:0
   else angle+=((active?1:0)-angle)*(1-Math.exp(-6.3*dt))
   previous=active;lastTime=t
   left.rotation.y=-1.18*angle;right.rotation.y=.936*angle
   grove.update()
   config.secondary=quality!=='high'&&!!config.hasReduced
   env.update(t,h,w,quality)
   const observation=env.flight,live=gray?0:observation.electric
   const bs=animateBoat(ferry,scull,config.geometry.boat,t);phase=bs.phase
   for(const [i,gate]of gates.entries()){
     const [x,a,b]=config.geometry.boat.locks[i]
     const crossing=ferry.position.x*Math.sign(x)
     // Only lift as the boat approaches the gate, and close behind the oar.
     const visible=T.MathUtils.smoothstep(crossing,Math.abs(x)-8.1,Math.abs(x)-4.28)
     gate.position.y=3.29*visible*(1-T.MathUtils.smoothstep(crossing,a,b))
   }
   actors.tick(t,observation.guests,dt>.36);infusion.tick(t)
   if(ctx.freeLook){
     lens.refresh()
     lens.resolve(ctx.cam.position,allowed);ctx.cam.updateMatrixWorld()
   }
   glow.position.copy(lamp.position);glow.position.y+=.186
   origin.copy(glow.position)
   const e=env.uniforms
   e.wbHull.value.copy(ferry.matrixWorld).invert()
   e.wbCup.value.copy(vessel.position);e.wbHead.value.setFromMatrixPosition(head.matrixWorld)
   // A single flatten per pose feeds every material, including mirrors.
   // Update the shared arrays in place after all constraints are solved.
   for(let i=0;i<warm.length;i++)warm[i].position.toArray(e.wbPend.value,3*i)
   for(let i=0;i<actors.pads.length;i++)actors.pads[i].toArray(e.wbPads.value,3*i)
   for(let i=0;i<actors.lapPoints.length;i++)actors.lapPoints[i].toArray(e.wbLap.value,4*i)
   for(let i=0;i<actors.phalanx.length;i++)actors.phalanx[i].toArray(e.wbLeft.value,4*i)
   for(let i=0;i<actors.toes.length;i++)actors.toes[i].toArray(e.wbToes.value,3*i)
   e.wbFootL.value.copy(actors.feet[0]);e.wbFootR.value.copy(actors.feet[1]);e.wbLamp.value.copy(glow.position)
   glow.intensity=gray?0:(.184+live*.556)*(1+.025*Math.sin(t*11.2)+.012*Math.sin(t*24.1))
   const spill=live*(.446+.534*observation.warm)+.026
   warm.forEach((l,i)=>{
     const inside=i===2||i===4||i===5
     const level=inside?(.238+.745*observation.warm):1
     l.intensity=gray?0:inside?level*(.897+(i===2?2.18:i===4?4.85:3.87)*live):1.596*spill
   })
   bow.intensity=gray?0:.52+live*2.83
   if(stern)stern.intensity=gray?0:work.output*(.043+.957*live)*(.991+.014*Math.sin(8.517*t))
   for(const m of finishes.lit)m.emissiveIntensity=gray?0:m.name==='paperDusk'?.002+live*.094:m.name==='paperEmber'?.007+live*.328:m.name==='Shade glow'?.184+.69*live:m.name==='Work globe'?.042+1.472*live:m.name==='bar'?.011+.451*live:m.name.startsWith('Shade')?.086+.853*live:.19+.96*live
   wet=e.wbWet.value
   blockers.update()
   water.tick(t,observation.day,w,quality,observation.sun,observation.light,observation.sky,origin,glow.intensity)
   if(sharePose){
     wasAuto=scene.matrixWorldAutoUpdate
     if(wasAuto)scene.updateMatrixWorld()
     scene.matrixWorldAutoUpdate=false
     serial++;shared=true
   }
   occlusion.render(quality==='high')
  },
  jump(){actors.reset()},
  corridor(from,to){
    const y=config.geometry.floor+config.movement.eye
    const parts=walls.map(r=>[...r])
    if(from.z<-1.11&&to.z>-1.11){
      const door=new T.Vector3(from.x<0?-3.057:3.221,y,-1.242)
      return [...corridor(from,door,parts,y).slice(0,-1),...corridor(door,to,parts,y)]
    }
    return corridor(from,to,parts,y)
  },
  onFree:lens.refresh,
  clear(p){lens.refresh();return allowed(p)&&lens.ok(p)},
  move(from,to){
   if(!clear(to.x,to.z)){
    if(clear(from.x,to.z))to.x=from.x
    else if(clear(to.x,from.z))to.z=from.z
    else to.copy(from)
   }
   const floor=(z:number)=>T.MathUtils.clamp(.96-.16*Math.max(0,(z-1.652)/.34),0,.96)
   to.y=Math.max(.18+floor(to.z),to.y+floor(to.z)-floor(from.z))
   if(to.z<-1.18)to.y=Math.min(3.69,to.y)
   lens.resolve(to,allowed)
  },
  contacts(times?:number[]){
    const grip=actors.contacts(times)
    const pose=(t:number)=>{
      animateBoat(ferry,scull,config.geometry.boat,t)
      actors.tick(t,env.flight.guests,false)
    }
    try{return {...grip,pilot:actors.crew(pose)}}finally{pose(Math.max(0,lastTime))}
  },
  describe(){return {soles,litter:ctx.textures.occlusion.userData.litter,footprints,wind:finishes.wind,secondary:aux?.info,depth:depth?.report,fixed:shadows?.info,blockers:blockers.info(),guard:lens.info(),zones:grove.info(),people:actors.info(),infusion:infusion.info(),open:env.flight.open,warm:env.flight.warm,traffic:env.flight.guests,lamp:glow.position.toArray(),ferry:ferry.position.toArray(),gates:gates.map(g=>g.position.y),phase,day:env.flight.day,lights:env.flight.electric,wet,angle,water:water.state()}},
  extraBytes:()=>water.memory()+occlusion.bytes()+(shadows?.bytes()||0),dispose(){unlock();for(const [sk,update] of restore)sk.update=update;restore.clear();aux?.dispose();depth?.dispose();shadows?.dispose();occlusion.dispose();water.dispose();env.dispose();actors.dispose()}
 }
}
