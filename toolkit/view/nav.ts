import * as T from 'three'
type Rect=number[]
// Find a visibility path around the same expanded rectangles used for walking.
// Projecting through the navigable doors rather than through the service wall
// keeps the return from the tea room under the lintel. Only evaluated on input.
export function corridor(a:T.Vector3,b:T.Vector3,walls:Rect[],eye:number){
 const margin=.122
 const contains=([x,X,y,Y]:Rect,p:T.Vector3)=>x-margin<p.x&&p.x<X+margin&&y-margin<p.z&&p.z<Y+margin
 const blocks=walls.filter(r=>!contains(r,a)&&!contains(r,b))
 const visible=(from:T.Vector3,to:T.Vector3)=>{
   for(const [x,X,z,Z] of blocks){
     let t=0,u=1
     const slice=(l:number,h:number,p:number,d:number)=>{
       if(Math.abs(d)<1e-8)return p>l&&p<h
       const m=(l-p)/d,n=(h-p)/d
       t=Math.max(t,Math.min(m,n));u=Math.min(u,Math.max(m,n))
       return u>=t
     }
     if(slice(x-margin,X+margin,from.x,to.x-from.x)&&slice(z-margin,Z+margin,from.z,to.z-from.z))return false
   }
   return true
 }
 const corners:T.Vector3[]=[]
 for(const [x,X,z,Z]of blocks)for(const i of [x-.25,X+.25])for(const j of [z-.25,Z+.25]){
    const p=new T.Vector3(i,eye,j)
    if(!blocks.some(r=>contains(r,p)))corners.push(p)
 }
 function route(start:T.Vector3,end:T.Vector3){
   if(visible(start,end))return [start,end]
   const nodes=[start,end,...corners],open=new Set(nodes.keys())
   const costs=nodes.map(()=>Infinity),via=nodes.map(()=>-1)
   costs[0]=0
   while(open.size){
     let i=-1,best=Infinity
     for(const j of open)if(costs[j]<best){i=j;best=costs[j]}
     if(i<0)break
     if(i===1){
       const path:T.Vector3[]=[]
       for(let k=1;k>=0;k=via[k])path.push(nodes[k])
       return path.reverse()
     }
     open.delete(i)
     for(const j of open){
       const t=best+nodes[i].distanceTo(nodes[j])
       if(t<costs[j]&&visible(nodes[i],nodes[j])){via[j]=i;costs[j]=t}
     }
   }
   return [start,end]
 }
 return route(a,b)
}
export function connect(points:T.Vector3[]){
 const path=new T.CurvePath<T.Vector3>()
 for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i]
   if(a.distanceToSquared(b)<1e-12)continue
   if(i===points.length-1)path.add(new T.LineCurve3(a,b))
   else{
     const c=points[i+1],left=b.clone().lerp(a,Math.min(.26,.141/b.distanceTo(a)))
     const right=b.clone().lerp(c,Math.min(.26,.141/Math.max(1e-6,b.distanceTo(c))))
     path.add(new T.LineCurve3(a,left))
     path.add(new T.QuadraticBezierCurve3(left,b,right))
     points[i]=right
   }
 }
 return path
}

// The walking map handles the feet. Protect the actual near plane separately,
// without boxing off a whole bay to hide a moving shutter or a seated person.
// Use the smallest enclosing sphere of the rectangular frustum near plane,
// plus 9 mm. Cinematography and inspection cameras do not use this constraint.
type Leaf={start:number,end:number,box:T.Box3,influences?:Map<number,T.Box3>&{refit?:(b:T.Box3)=>void}}
type Patch={leaves:Leaf[],epoch:number,bones?:Array<{epoch:number,transform:T.Matrix4}>}
export function protectLens(camera:T.PerspectiveCamera,roots:T.Object3D[],
   envelope:(g:T.BufferGeometry,vertices:number[])=>Map<number,T.Box3>){
 const caches=new WeakMap<T.Mesh,Patch>()
 const templates=new WeakMap<T.BufferGeometry,Leaf[]>()
 const posed=new WeakMap<T.SkinnedMesh,{frames:Uint32Array,positions:Float64Array}>()
 const parts:T.Mesh[]=[]
 for(const root of roots)root.traverse(o=>{
    if(o instanceof T.Mesh&&!(o instanceof T.InstancedMesh)&&!Array.isArray(o.material)&&
       o.material.visible&&(o.material.depthWrite||o.material.name==='glass')&&!o.material.isShaderMaterial)parts.push(o)
 })
 const radius=()=>{
    const h=Math.tan(camera.fov*Math.PI/360)/camera.zoom
    return camera.near*Math.hypot(1,h,h*camera.aspect)+.009
 }
 const p=new T.Vector3(),closest=p.clone(),offset=p.clone()
 const tri=new T.Triangle(),ball=new T.Sphere(),local=new T.Sphere(),tmp=new T.Box3()
 const inv=new T.Matrix4(),v=new T.Vector3(),edge=new T.Vector3()
 let epoch=0,last='',slides=0,tests=0
 function patch(o:T.Mesh,warm=false){
   const g=o.geometry,idx=g.index,pos=g.getAttribute('position')
   const n=idx?.count??pos.count
   let cache=caches.get(o)
   if(!cache){
     cache={leaves:[],epoch:-1}
     const rig=o instanceof T.SkinnedMesh
     // Compact groups of sequential faces in the original index order.
     // The leaf's bounds cover the complete face, including boundary vertices.
     const template=templates.get(g)
     if(template){
       cache.leaves=template.map(l=>({...l,box:l.box.clone()}))
     }else for(let i=0;i<n;i+=3*88){
       const end=Math.min(i+3*88,n),box=new T.Box3(),set=new Set<number>()
       for(let k=i;k<end;k++){
         const j=idx?idx.getX(k):k
         if(rig)set.add(j)
         else box.expandByPoint(v.fromBufferAttribute(pos,j))
       }
       cache.leaves.push({start:i,end,box,influences:rig?envelope(g,Array.from(set)):undefined})
     }
     if(rig&&!template)templates.set(g,cache.leaves)
     caches.set(o,cache)
   }
   if(warm)return cache.leaves
   if(cache.epoch!==epoch&&o instanceof T.SkinnedMesh){
     const bones=cache.bones??(cache.bones=[])
     for(const leaf of cache.leaves){
       leaf.box.makeEmpty()
       for(const [index,bb] of leaf.influences!){
         const joint=bones[index]??(bones[index]={epoch:-1,transform:new T.Matrix4()})
         if(joint.epoch!==epoch){
           joint.transform.copy(o.bindMatrixInverse).multiply(o.skeleton.bones[index].matrixWorld)
              .multiply(o.skeleton.boneInverses[index]).multiply(o.bindMatrix)
           joint.epoch=epoch
         }
         leaf.box.union(tmp.copy(bb).applyMatrix4(joint.transform))
       }
       leaf.influences!.refit?.(leaf.box)
       leaf.box.expandByScalar(.003)
     }
     cache.epoch=epoch
   }
   return cache.leaves
 }
 // Group skin weights before first contact so an approaching head of hair
 // cannot cause a just-in-time allocation spike. Share rest data across clones.
 for(const o of parts)if(o instanceof T.SkinnedMesh&&!templates.has(o.geometry))patch(o,true)
 // A frame may have several movement ticks and up to four slides per
 // tick. Keep exact per-mesh boxes, including the same skinned envelopes,
 // and reuse only within the same pose and enclosing query sphere.
 const indexBoxes=parts.map(mesh=>({
   mesh,box:new T.Box3(),local:new T.Box3(),world:new T.Matrix4(),ready:false
 }))
 const padded=new T.Sphere(),near:typeof indexBoxes=[]
 let volumeEpoch=-1,refits=0,queries=0
 function neighbours(eye:T.Vector3,r:number){
   queries++
   if(volumeEpoch===epoch&&padded.center.distanceTo(eye)+r+.000001<=padded.radius)return near
   volumeEpoch=epoch;refits++
   padded.center.copy(eye);padded.radius=r+.14
   near.length=0
   for(const item of indexBoxes){
     const {mesh:o,box}=item
     if(!o.visible)continue
     if(o instanceof T.SkinnedMesh&&o.boundingSphere){
       box.setFromCenterAndSize(o.boundingSphere.center,v.setScalar(o.boundingSphere.radius*2)).applyMatrix4(o.matrixWorld)
       item.ready=false
     }else{
       const g=o.geometry
       if(!g.boundingBox)g.computeBoundingBox()
       if(!item.ready||!item.world.equals(o.matrixWorld)||!item.local.equals(g.boundingBox!)){
         item.world.copy(o.matrixWorld);item.local.copy(g.boundingBox!)
         box.copy(item.local).applyMatrix4(item.world)
         item.ready=true
       }
     }
     if(box.intersectsSphere(padded))near.push(item)
   }
   return near
 }
 function overlap(eye:T.Vector3,r:number){
   let d=r*r
   ball.center.copy(eye);ball.radius=r
   for(const {mesh:o,box} of neighbours(eye,r)){
     if(!o.visible||!box.intersectsSphere(ball))continue
     const g=o.geometry
     const skinned=o instanceof T.SkinnedMesh
     let parent=o.parent
     while(parent&&parent.visible)parent=parent.parent
     if(parent)continue
     inv.copy(o.matrixWorld).invert()
     local.copy(ball).applyMatrix4(inv)
     const index=g.index
     let pose=skinned?posed.get(o):null
     if(skinned&&!pose){
       const count=g.getAttribute('position').count
       pose={positions:new Float64Array(3*count),frames:new Uint32Array(count)}
       posed.set(o,pose)
     }
     const vert=(k:number,out:T.Vector3)=>{
       const i=index?index.getX(k):k
       if(!pose)return o.getVertexPosition(i,out)
       if(pose.frames[i]===epoch)return out.fromArray(pose.positions,3*i)
       pose.frames[i]=epoch
       o.getVertexPosition(i,out).toArray(pose.positions,3*i)
       return out
     }
     for(const leaf of patch(o)){
       if(!leaf.box.intersectsSphere(local))continue
       for(let i=leaf.start;i<leaf.end;i+=3){
         vert(i,tri.a);vert(i+1,tri.b);vert(i+2,tri.c)
         if(!tmp.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c).intersectsSphere(local))continue
         tri.a.applyMatrix4(o.matrixWorld);tri.b.applyMatrix4(o.matrixWorld);tri.c.applyMatrix4(o.matrixWorld)
         tri.closestPointToPoint(eye,p);tests++
         const squared=p.distanceToSquared(eye)
         if(squared<d){
           d=squared;closest.copy(p)
           // Later triangles need only beat this candidate.
           ball.radius=Math.sqrt(d);local.radius=ball.radius*inv.getMaxScaleOnAxis()
           if(d<1e-12)tri.getNormal(edge)
           last=o.name||o.material.name
         }
       }
     }
   }
   if(d>=r*r)return false
   if(d<1e-12)offset.copy(edge)
   else offset.subVectors(eye,closest).normalize()
   offset.multiplyScalar(r-Math.sqrt(d)+.00025)
   return true
 }
 return {
   refresh(){
     // Refit animated leaves once per pose, not once per key tick.
     for(const r of roots)r.updateMatrixWorld(true)
     epoch++
   },
   resolve(eye:T.Vector3,allowed:(p:T.Vector3)=>boolean){
      if(epoch===0)return
      const r=radius()
      // Do not adjust the spectator to the far side of a wall.
      for(let i=0;i<4&&overlap(eye,r);i++){
         const q=eye.clone().add(offset)
         if(!allowed(q)){
           q.x=eye.x
           if(!allowed(q)){q.x=eye.x+offset.x;q.z=eye.z}
           if(!allowed(q)||q.distanceToSquared(eye)<1e-12)break
         }
         eye.copy(q);slides++
      }
   },
   ok(eye:T.Vector3){return !overlap(eye,radius()-.00001)},
   info(){return {radius:radius(),last,slides,tests,refits,queries}}
 }
}
