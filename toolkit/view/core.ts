import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
export type Shot=[number[],number[],number]
export type Weather={wet:number,wind:number,drizzle:number,wear?:number}
export type Config={title:string,subtitle:string,tag:string,style:string,seed:number,light:{sky:string,fill:string,sun:string,position:number[],power:number,ambient:number,density:number,exposure:number,fog:string,environment?:number,lunarDelayHours?:number},weather:Weather,cameras:Record<string,Shot>,tour:[string|Shot,number][],interaction:string[],output:{seconds:number,fps:number,width:number,height:number},quality:string,clock:{startHour:number,secondsPerDay:number,multiplier:number,hz:number,lock:boolean},geometry:Record<string,any>,movement:{speed:number,eye:number,maximumY?:number,bounds:number[]},[k:string]:any}
export type Context={freeLook?:boolean,liveSeed:number,scene:T.Scene,cam:T.PerspectiveCamera,renderer:T.WebGLRenderer,world:T.Group,config:Config,random:()=>number,gray:boolean,hemi:T.HemisphereLight,sun:T.DirectionalLight,lod:boolean,skipBatch:boolean,skipCascades:boolean,actor?:any,motion?:any,story:any,gradient?:{field:Float32Array,metadata:any},textures:Record<string,T.Texture>,hours:number,showcase:boolean}
export type Fx={primeLighting?:()=>void,afterFrame?:()=>void,primeDepth?:(surface?:T.WebGLRenderTarget|null)=>boolean,onFree?:()=>void,clear?:(p:T.Vector3)=>boolean,contacts?:(t?:number[])=>any,tick:(time:number,active:boolean,weather:Weather,quality:string,hour:number,delta:number)=>void,dispose:()=>void,describe?:()=>any,corridor?:(a:T.Vector3,b:T.Vector3)=>T.Vector3[],move?:(from:T.Vector3,to:T.Vector3)=>void,extraBytes?:()=>number,prepare?:()=>Promise<void>,jump?:(time:number,hour:number)=>void}
export function seed(n:number){return ()=>{n=(n+0x6D2B79F5)|0;let u=Math.imul(n^(n>>>15),1|n);u^=u+Math.imul(u^(u>>>7),61|u);return ((u^(u>>>14))>>>0)/4294967296}}
export function eachMesh(group:T.Object3D,fn:(o:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>)=>void){
  group.traverse(o=>{if(o instanceof T.Mesh&&!Array.isArray(o.material))fn(o)})
}
// Static layers are rebuilt only in memory. The GLB keeps editable names, colliders and pivots.
export function batch(root:T.Group,keep:(o:T.Mesh)=>boolean=()=>false,sector=0){
  root.updateWorldMatrix(true,true)
  const inv=root.matrixWorld.clone().invert()
  type Surface=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
 const bins=new Map<string,Surface[]>()
 const centres=new Map<Surface,T.Vector3>()
 const strips:{source:Surface,dimension:'x'|'y'|'z'}[]=[]
  eachMesh(root,o=>{
    let moving=false
    for(let p=o.parent;p&&p!==root;p=p.parent)if(p.userData.dynamic||p instanceof T.Bone||p.animations?.length||keep(p as T.Mesh))moving=true
    if(moving||o.userData.dynamic||o.animations?.length||keep(o)||o.material.transparent||o.userData.collision||o instanceof T.SkinnedMesh||o.morphTargetInfluences)return
    const centre=new T.Vector3()
    // Separate static groups on opposite banks, and keep the roof out of
    // the hand/fixture batches. A mirror gets its own frustum tests.
    if(sector){
       if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere()
       centre.copy(o.geometry.boundingSphere!.center).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
       if(o.geometry.index&&o.geometry.index.count>=18000&&o.geometry.drawRange.count===Infinity&&o.geometry.groups.length===0){
         const g=o.geometry
         if(!g.boundingBox)g.computeBoundingBox()
         const span=g.boundingBox!.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld)).getSize(new T.Vector3())
         const d=span.x>=span.y&&span.x>=span.z?'x':span.z>span.y?'z':'y'
         if(span[d]>6.8){
            strips.push({source:o,dimension:d});return
         }
       }
       centres.set(o,centre)
    }
    const cell=sector?[Math.round(centre.x/sector),centre.z<5.2?0:1,(centre.y>3.44&&Math.abs(centre.x)<8.75&&centre.z<2.6)].join('/'):''
    const key=[cell,o.material.uuid,o.castShadow,o.receiveShadow,!!o.geometry.index,...Object.keys(o.geometry.attributes).sort()].join()
    if(!bins.has(key))bins.set(key,[])
    bins.get(key)!.push(o)
  })
  // The eave can be a single mesh spanning the entire façade. Splitting
 // material batches alone cannot cull a single long mesh. Share its vertex
 // attributes, assign each intact triangle to exactly one spatial index
 // buffer, and fit local bounds to all three corners (even at a cut).
 for(const {source,dimension} of strips){
   const g=source.geometry,position=g.getAttribute('position'),idx=g.index!
   const p=new T.Vector3(),local=new T.Matrix4().multiplyMatrices(inv,source.matrixWorld)
   const cells=new Map<number,{indices:number[],bounds:T.Box3}>()
   const loc=(i:number)=>p.fromBufferAttribute(position,i)
   const axis=(i:number)=>loc(i).applyMatrix4(local)[dimension]
   for(let t=0;t<idx.count;t+=3){
      const a=idx.getX(t),b=idx.getX(t+1),c=idx.getX(t+2)
      const key=Math.floor((axis(a)+axis(b)+axis(c))/(3*1.76))
      let cell=cells.get(key)
      if(!cell){cell={indices:[],bounds:new T.Box3()};cells.set(key,cell)}
      cell.indices.push(a,b,c)
      cell.bounds.expandByPoint(loc(a)).expandByPoint(loc(b)).expandByPoint(loc(c))
   }
   let count=0
   for(const {indices,bounds} of cells.values()){
      const view=new T.BufferGeometry()
      for(const [name,attribute] of Object.entries(g.attributes))view.setAttribute(name,attribute)
      view.setIndex(indices)
      view.boundingBox=bounds
      view.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
      const draw=new T.Mesh(view,source.material)
      draw.name='span '+source.name;draw.userData.worldIDs=[source.userData.worldID]
      draw.matrixAutoUpdate=false;draw.matrix.copy(local);draw.matrixWorldNeedsUpdate=true
      draw.castShadow=source.castShadow;draw.receiveShadow=source.receiveShadow
      root.add(draw);count+=indices.length
   }
   if(count!==idx.count)throw Error('static triangle count changed')
   source.removeFromParent()
 }
 // Subdivide costly static batches along their longest centroid span.
 // Narrower bounds let the renderer cull a shelf independently per camera
 // (including reflected and shadow frusta). Do not split compact fittings.
 function subdivide(items:Surface[],depth=0):Surface[][]{
    if(!sector||items.length<2||depth>=4)return [items]
    let faces=0
    const bounds=new T.Box3()
    for(const m of items){
      faces+=(m.geometry.index?.count??m.geometry.getAttribute('position').count)/3
      bounds.expandByPoint(centres.get(m)!)
    }
    if(faces<10500)return [items]
    const span=bounds.getSize(new T.Vector3())
    const d=span.x>=span.y&&span.x>=span.z?'x':span.z>span.y?'z':'y'
    if(span[d]<2.37)return [items]
    const mid=(bounds.min[d]+bounds.max[d])*.5
    const left:Surface[]=[],right:Surface[]=[]
    for(const m of items)(centres.get(m)![d]<mid?left:right).push(m)
    return [...subdivide(left,depth+1),...subdivide(right,depth+1)]
 }
 for(const group of bins.values())for(const items of subdivide(group)){
    if(items.length<2)continue
    const gs=items.map(o=>{
      const g=o.geometry.clone()
      // The KHR_mesh_quantization extension permits a mixture of floating and
      // normalized integer UVs. Decode BEFORE matrix transforms to avoid wrapping
      // positions into the integer range after a node's scale is baked in.
      for(const [name,a] of Object.entries(g.attributes)){
        if(a.array instanceof Float32Array&&!a.normalized)continue
        const dst=new Float32Array(a.count*a.itemSize)
        for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)dst[i*a.itemSize+k]=a.getComponent(i,k)
        g.setAttribute(name,new T.BufferAttribute(dst,a.itemSize,false))
      }
      return g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
    })
    const combined=mergeGeometries(gs,false)
    if(!combined)throw Error('Batch failed')
    // Retire only temporary *clones* made here when merging large
    // geometry. Exclude arrays shared with a source or the final batch.
    const protect=new Set<ArrayBufferLike>()
    const arrays=(g:T.BufferGeometry)=>[...Object.values(g.attributes),g.index].flatMap(v=>v?[v.array.buffer]:[])
    for(const o of items)for(const a of arrays(o.geometry))protect.add(a)
    for(const a of arrays(combined))protect.add(a)
    for(const clone of gs)for(const a of arrays(clone)){
       if(a instanceof ArrayBuffer&&a.byteLength>=131072&&!protect.has(a)){
          const copy=a as ArrayBuffer & {transfer?:(length?:number)=>ArrayBuffer}
          if(typeof copy.transfer==='function')copy.transfer(0)
       }
    }
    const m=new T.Mesh(combined,items[0].material)
    m.name='batch '+items[0].material.name;m.castShadow=items[0].castShadow;m.receiveShadow=items[0].receiveShadow
    m.userData.worldIDs=items.map(o=>o.userData.worldID)
    root.add(m);items.forEach(o=>o.removeFromParent());gs.forEach(g=>g.dispose())
  }
}
export function canvasMap(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void,repeat=false){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d')!)
  const t=new T.CanvasTexture(canvas)
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=8
  return t
}
export function halo(color:string,intensity:number){
  const t=canvasMap(128,128,c=>{
    const grad=c.createRadialGradient(64,64,0,64,64,64)
    for(const [r,a] of [[0,1],[.06,.78],[.18,.36],[.48,.08],[1,0]])grad.addColorStop(r,'rgba(255,255,255,'+a+')')
    c.fillStyle=grad;c.fillRect(0,0,128,128)
  })
  const m=new T.SpriteMaterial({color,map:t,opacity:intensity,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
  return new T.Sprite(m)
}
export const noise=`
float hash12(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float vn(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);
}
float fb(vec2 p){
  mat2 r=mat2(1.73,1.15,-1.15,1.73);
  return .54*vn(p)+.263*vn(r*p)+.132*vn(r*r*p)+.065*vn(r*r*r*p);
}
`
export const skyVert=`varying vec3 ray;
void main(){
  ray=position;
  vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=clip.xyww;
}`
export function sky(scene:T.Scene,fragmentShader:string,uniforms:Record<string,T.IUniform>,late=false){
  const mat=new T.ShaderMaterial({vertexShader:skyVert,fragmentShader,uniforms,depthWrite:false,side:T.BackSide})
  const mesh=new T.Mesh(new T.SphereGeometry(24,32,16),mat)
  mesh.renderOrder=late?100:-100;mesh.frustumCulled=false;scene.add(mesh)
  return mat
}
export function release(scene:T.Scene,renderer:T.WebGLRenderer){
  const store=new Set<T.Texture|T.BufferGeometry|T.Material>()
  scene.traverse(o=>{
    if(o instanceof T.DirectionalLight||o instanceof T.PointLight||o instanceof T.SpotLight)o.shadow.dispose()
    // BatchedMesh owns its geometry as well as its matrix/indirect tables.
    if(o instanceof T.BatchedMesh)o.dispose()
    else if('geometry' in o&&o.geometry instanceof T.BufferGeometry)store.add(o.geometry)
    if(o.customDepthMaterial)store.add(o.customDepthMaterial)
    if(o.customDistanceMaterial)store.add(o.customDistanceMaterial)
    if(!('material' in o))return
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(m instanceof T.Material){
        for(const val of Object.values(m))if(val instanceof T.Texture)store.add(val)
        store.add(m)
      }
    }
  })
  store.forEach(v=>v.dispose());scene.clear();renderer.dispose()
}
