import {createHash}from'node:crypto'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import assert from 'node:assert/strict'
import fs from'node:fs'

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const med=(values,k=.5)=>[...values].sort((a,b)=>a-b)[Math.max(Math.ceil(values.length*k)-1,0)]
const stats=values=>[values.reduce((s,x)=>x<s?x:s,Infinity),med(values),med(values,.95),values.reduce((s,x)=>x>s?x:s,-Infinity)].map(x=>+x.toFixed(3))
export async function loadGeometry(file){
 const data=fs.readFileSync(file)
 const source=createHash('sha256').update(data).digest('hex')
 const end=20+data.readUInt32LE(12),meta=JSON.parse(data.subarray(20,end))
 assert(!meta.buffers.some(f=>f.uri)&&!meta.images?.some(o=>o.uri))
 // Preserve all animation, skin and morph channels. Materials are inert here.
 // Do not ask Node to create WebGL textures.
 for(let m of meta.materials)for(let k of Object.keys(m))if(k!=='name')delete m[k]
 delete meta.textures;delete meta.images
 const pre=JSON.stringify(meta),utf8=Buffer.from(pre+' '.repeat((4-Buffer.byteLength(pre)%4)%4))
 const out=Buffer.concat([data.subarray(0,20),utf8,data.subarray(end)])
 out.writeUInt32LE(out.length,8);out.writeUInt32LE(utf8.length,12)
 const {scene,animations}=await new GLTFLoader().parseAsync(out.buffer.slice(out.byteOffset,out.byteOffset+out.length),'')
 const objects=Object.create(null)
 scene.traverse(m=>{if(!m.isSkinnedMesh)return;objects[m.name]=m})
 const mixer=new T.AnimationMixer(scene)
 const clips=animations.map(a=>{const ac=mixer.clipAction(a);ac.setLoop(T.LoopOnce,1);ac.clampWhenFinished=true;ac.play();return ac})
 const sample=t=>{
   for(const ac of clips){ac.enabled=true;ac.paused=false;ac.time=t}
   mixer.update(0);scene.updateMatrixWorld(true)
 }
 return {source,scene,objects,sample}
}

// Partition the deformed triangles by the projection onto the waist
// meridian and the actual height span. Refit once for each sampled pose.
function sectorIndex(list,rings,angles){
 const rows=Array.from({length:rings.length},()=>Array.from({length:angles},()=>[]))
 for(let [role,m] of list.entries()){
    const pos=m.geometry.getAttribute('position')
    const index=m.geometry.index
    const points=Array.from({length:pos.count},(_,i)=>V().fromBufferAttribute(pos,i))
    const theta=points.map(p=>Math.atan2(p.x,p.z+.014)*(angles/(2*Math.PI)))
    for(let k=0;k<index.count;k+=3){
       const i0=index.getX(k),i1=index.getX(k+1),i2=index.getX(k+2)
       const a=points[i0],b=points[i1],c=points[i2]
       const minY=Math.min(a.y,b.y,c.y)-1e-8,maxY=Math.max(a.y,b.y,c.y)+1e-8
       if(maxY<rings[0]||minY>rings.at(-1))continue
       const m0=theta[i0]
       const m1=theta[i1]+angles*Math.round((m0-theta[i1])/angles)
       const m2=theta[i2]+angles*Math.round((m0-theta[i2])/angles)
       let l=Math.ceil(Math.min(m0,m1,m2)-1e-5),h=Math.floor(Math.max(m0,m1,m2)+1e-5)
       if(h-l>=angles*.49){l=0;h=angles-1}
       let item
       for(let j=0;j<rings.length;j++){
          if(minY>rings[j]||maxY<rings[j])continue
          for(let k=l;k<=h;k++)rows[j][(k+angles*2)%angles].push(item??={role,a,b,c})
       }
    }
 }
 return rows
}
const point=V()
const rayIndex=(ray,items)=>{
 let outside=Infinity,inner=Infinity,beneath=Infinity,nearest=Infinity
 for(const {role,a,b,c}of items)if(ray.intersectTriangle(a,b,c,false,point)){
   const v=point.distanceTo(ray.origin)
   if(!role){
     if(v<outside){
       if(outside-v>.0001)inner=outside
       outside=v
     }else if(v-outside>.0001&&v<inner)inner=v
   }else{
     if(v<nearest)nearest=v
     if(role===1&&v<beneath)beneath=v
   }
 }
 if(inner===Infinity)inner=undefined
 return {outside,inner,beneath,nearest}
}

function wrap({objects,sample},times){
 const roles=['Waist_sash','Tailored_jacket','Folded_placket','Rolled_piping','Placket_stitches']
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide})
 const parts=roles.map((name,k)=>{
   const mesh=objects[name]
   if(!mesh)throw Error('missing '+name)
   const {geometry:g}=mesh,p=g.attributes.position
   const keep=[]
   for(let j=0;j<g.index.count;j+=3){
     const ix=[g.index.getX(j),g.index.getX(j+1),g.index.getX(j+2)]
     // Partition by rest-space cuts, not world Y. Below this line a
     // sitting person's facing can lie centimetres in FRONT of the band
     // on the same ray. Test those faces by surface intersection below.
     if(ix.every(i=>p.getY(i)>.955&&p.getY(i)<1.1&&Math.abs(p.getX(i))<.23))keep.push(...ix)
   }
   const map=[...new Set(keep)],local=new Map(map.map((i,k)=>[i,k]))
   const dest=new T.BufferGeometry(),xyz=new T.Float32BufferAttribute(new Float32Array(map.length*3),3)
   dest.setIndex(keep.map(i=>local.get(i)));dest.setAttribute('position',xyz)
   return {name,mesh,map,xyz,visible:new T.Mesh(dest,mat)}
 })
 const report={restY:[.9705,.971,.98,.99,1.001,1.005,1.0068],angles:108,unit:'mm'}
 const view=parts.map(x=>x.visible),[band,jacket,...closure]=view
 function refresh(t){
   if(t!==null)sample(t)
   const skeleton=parts[0].mesh.skeleton
   function fromBone(name){
     const index=skeleton.bones.findIndex(o=>o.name===name)
     return skeleton.bones[index].matrixWorld.clone().multiply(skeleton.boneInverses[index])
   }
   const pose=fromBone('spine_01'),two=fromBone('spine_02')
   for(let i=0;i<16;i++)pose.elements[i]=pose.elements[i]*.8+two.elements[i]*.2
   pose.invert()
   for(const {mesh,map,xyz,visible} of parts){
      const p=V()
      for(let i=0;i<map.length;i++){
         if(t===null)p.fromBufferAttribute(mesh.geometry.attributes.position,map[i])
         else mesh.getVertexPosition(map[i],p).applyMatrix4(mesh.matrixWorld).applyMatrix4(pose)
         xyz.setXYZ(i,p.x,p.y,p.z)
      }
      visible.geometry.computeBoundingSphere()
   }
 }
 const hit=new T.Raycaster(),all=[],core=[],baseline=[]
 let missingInterior=0

 for(let t of times){
   refresh(t)
   const bins=sectorIndex(view,report.restY,report.angles)
   for(let h of report.restY)for(let i=0;i<report.angles;i++){
      let a=i*2*Math.PI/report.angles,s=Math.sin(a),c=Math.cos(a)
      hit.set(V(.305*s,h,.305*c-.014),V(-s,0,-c))
      const {outside,beneath,inner,nearest}=rayIndex(hit.ray,bins[report.restY.indexOf(h)][i])
      if(t===null||t===10.3||i%23===3&&h===.99&&Math.abs(t-Math.round(t))<.0001){
        const [bb,...tt]=view.map(mesh=>hit.intersectObject(mesh,false))
        const alt=bb.find(x=>x.distance-bb[0].distance>.0001)?.distance
        for(const [x,y]of [[bb[0].distance,outside],[alt,inner],[tt[0][0].distance,beneath],[Math.min(...tt.map(list=>list[0]?.distance??Infinity)),nearest]]){
          assert(x===y||Math.abs(x-y)<1e-7,'inconsistent intersection '+[t,i,h,x,y])
        }
      }
      assert(Number.isFinite(beneath)&&Number.isFinite(nearest)&&Number.isFinite(outside))
      const row=[(beneath-outside)*1000,(nearest-outside)*1000,inner===undefined?null:(nearest-inner)*1000].map(v=>v===null?null:+v.toFixed(4))
      if(t===null)baseline.push(row[0])
      all.push(row[1]);if(row[2]===null)missingInterior++
      if(row[2]!==null)core.push(row[2])
   }

 }
 report.result={poses:times.length,n:all.length,baseline:stats(baseline),outer:stats(all),inner:stats(core),innerN:core.length,missingInterior,through:all.filter(x=>x<0).length,lift:core.filter(v=>v>1).length}
 return report
}

const bucket=v=>Math.floor(v*37.17)
const edge1=V(),edge2=V(),q=V(),s=V(),u=V(),d=V()
function crosses(a,b,A,B,C,sewn) {
 d.subVectors(b,a)
 edge1.subVectors(B,A)
 edge2.subVectors(C,A)
 q.crossVectors(d,edge2)
 const det=q.dot(edge1)
 if(Math.abs(det)<1e-14)return false
 s.subVectors(a,A)
 const x=q.dot(s)/det
 if(x<0||x>1)return false
 u.crossVectors(s,edge1)
 const y=d.dot(u)/det
 if(y<0||x+y>1)return false
 const t=edge2.dot(u)/det
 return sewn?t>1e-5&&t<.99999:t>=0&&t<=1
}
function overlaps(a,b,c,A,B,C,sewn=false){
 return crosses(a,b,A,B,C,sewn)||crosses(b,c,A,B,C,sewn)||crosses(c,a,A,B,C,sewn)||
        crosses(A,B,a,b,c,sewn)||crosses(B,C,a,b,c,sewn)||crosses(C,A,a,b,c,sewn)
}
function select(mesh,key,filter,section,accept){
 const g=mesh.geometry,p=g.attributes.position
 const keep=[],mapping=new Map(),pts=[],vertices=[]
 function remap(i){
   if(!mapping.has(i)){
     mapping.set(i,pts.length)
     pts.push(V());vertices.push(V().fromBufferAttribute(p,i))
   }
   return mapping.get(i)
 }
 for(let j=0;j<g.index.count;j+=3){
   const q=[g.index.getX(j),g.index.getX(j+1),g.index.getX(j+2)]
   if(accept&&!accept(q))continue
   if(section&&!section(q.reduce((u,i)=>u+g.attributes.uv.getX(i),0)/3))continue
   if(q.some(i=>filter(p.getX(i),p.getY(i),p.getZ(i)))){
     const ids=q.map(remap)
     keep.push({key,ix:ids[0],a:pts[ids[0]],b:pts[ids[1]],c:pts[ids[2]],x1:0,y1:0,z1:0,x2:0,y2:0,z2:0,last:0})
   }
 }
 const idx=[...mapping.keys()]
 return {mesh,key,keep,vertices,idx,pts}
}
const abc=p=>p.toArray().map(x=>Math.round(x*1000))
function set(part,pose,T){
 const {mesh,pts,idx,keep,vertices}=part
 for(let i=0;i<idx.length;i++){
   const p=pts[i]
   if(T!==null)mesh.getVertexPosition(idx[i],p).applyMatrix4(mesh.matrixWorld).applyMatrix4(pose)
   else p.copy(vertices[i])
 }
 for(const t of keep){
   const {a,b,c}=t
   t.x1=Math.min(a.x,b.x,c.x);t.y1=Math.min(a.y,b.y,c.y);t.z1=Math.min(a.z,b.z,c.z)
   t.x2=Math.max(a.x,b.x,c.x);t.y2=Math.max(a.y,b.y,c.y);t.z2=Math.max(a.z,b.z,c.z)
 }
}
let pass=0
function clash(coat,legs,sewn=false,cell=bucket){
 const cells=new Map()
 for(let f of coat.keep){
   for(let i=cell(f.x1);i<=cell(f.x2);i++)for(let j=cell(f.y1);j<=cell(f.y2);j++)for(let k=cell(f.z1);k<=cell(f.z2);k++){
     const id=i*65536+j*256+k
     if(!cells.has(id))cells.set(id,[])
     cells.get(id).push(f)
   }
 }
 let first=null
 let pairs=0
 for(let leg of legs)for(let g of leg.keep){
   if(!sewn&&g.y2<.356)continue
   pass++
   for(let i=cell(g.x1);i<=cell(g.x2);i++)for(let j=cell(g.y1);j<=cell(g.y2);j++)for(let k=cell(g.z1);k<=cell(g.z2);k++){
     const bin=cells.get(i*65536+j*256+k)
     if(bin)for(let f of bin){
       if(f.last===pass)continue
       f.last=pass
       if(g.x2<f.x1||g.x1>f.x2||g.y2<f.y1||g.y1>f.y2||g.z2<f.z1||g.z1>f.z2)continue
       if(!overlaps(g.a,g.b,g.c,f.a,f.b,f.c,sewn))continue
       pairs++
       if(!first)first={fixed:abc(f.a),moving:abc(g.a),part:leg.key}
     }
   }
 }
 return {pairs,first}
}

// Test subsets of a single connected hand. Assign a triangle only where
// all three vertices agree on the dominant finger. Palm webs, contacts at
// an edge and sub-frame events still need inspection in motion.
function digitGroups(mesh){
 const sk=mesh.skeleton,{skinIndex:b,skinWeight:w}=mesh.geometry.attributes
 const labels=Array.from({length:b.count},(_,i)=>{
   let m=0,name=''
   for(let j=0;j<4;j++)if(w.getComponent(i,j)>m){
     m=w.getComponent(i,j);name=sk.bones[b.getComponent(i,j)].name
   }
   return name
 })
 return ['l','r'].map(k=>{
   const idx=sk.bones.findIndex(v=>v.name==='hand_'+k)
   assert(idx>=0,'missing wrist '+k)
   const list=['thumb','index','middle','ring','pinky'].map(name=>{
     const match=i=>labels[i].startsWith(name+'_')&&labels[i].endsWith('_'+k)
     const part=select(mesh,name+'_'+k,()=>true,null,ids=>ids.every(match))
     assert(part.keep.length>=1350,'missing digit '+part.key)
     return part
   })
   return {list}
 })
}
const digitCell=v=>Math.floor(v*132.23)
// Anchor coordinates are from the author's metre-space animation, not
// positions sampled back from this export. An incorrect sign at the root
// moves all joints together, defeating pose-only and bone-length checks.
function anchors(mesh,clip){
 const joints=['pelvis','head','foot_l','foot_r'].map(name=>mesh.skeleton.bones.find(b=>b.name===name))
 assert(joints.every(Boolean))
 const samples=clip.checks,p=V()
 let n=0,worst=null
 return {add(t){
   if(t===null||Math.abs(t*clip.fps-Math.round(t*clip.fps))>1e-5)return
   const i=Math.round(t*clip.fps)
   for(const [j,b] of joints.entries()){
     const mm=b.getWorldPosition(p).distanceTo(q.fromArray(samples[i][j]))*1000
     assert(Number.isFinite(mm))
     if(!worst||mm>worst.mm)worst={t,joint:b.name,mm}
   }
   n++
 },result(){
   return {frames:n,total:samples.length,points:n*joints.length,worst}
 }}
}
// Signed distance proxies measured on vertices only. Test the actual
// triangles independently. Full coverage requires both methods.
const ceramic=[[0,.51],[.086,.53],[.134,.48],[.209,.69],[.45,.874],[.783,.962],[.89,1],[.931,.989]]
function vessel(p){
 const y=p.y/.062,r=Math.hypot(p.x,p.z)
 let i=1
 while(i<ceramic.length-1&&ceramic[i][0]<y)i++
 const [a,r0]=ceramic[i-1],[b,r1]=ceramic[i]
 const shell=Math.max(r-.062*T.MathUtils.lerp(r0,r1,T.MathUtils.clamp((y-a)/(b-a),0,1)),p.y-.057722,-p.y)
 return Math.min(shell,Math.hypot(r-.062*.98,p.y-.906*.062)-.00135)
}
function gripEvidence(groups,clip){
 const centre=V(),prev=V(),probe=V()
 const traces={},low={}
 function add(t){
   if(t===null)return
   const time=Math.min(t*clip.fps,clip.seconds*clip.fps)
   const frame=Math.min(Math.floor(time),clip.lantern.length-2),w=time-frame
   for(const {list} of groups){
      const tea=list[0].key.endsWith('_l')
      const track=tea?clip.bowl:clip.lantern
      const [p,a,weight]=track[frame],[q,b]=track[frame+1]
      centre.fromArray(p).lerp(prev.fromArray(q),w)
      const held=tea?a>.045:weight>.999
      // Match the prop's interpolation and orientation in cast.ts.
      const theta=tea?0:weight>.32?T.MathUtils.lerp(a,b,w):Math.PI/2
      const sn=-Math.sin(theta),cs=Math.cos(theta)
      for(const part of list){
         let best=Infinity
         for(const vertex of part.pts){
           probe.subVectors(vertex,centre)
           const d=tea?vessel(probe):Math.max(Math.hypot(sn*probe.x-cs*probe.z,probe.y)-.0083,Math.abs(cs*probe.x+sn*probe.z)-.092)
           if(d<best)best=d
         }
         const k=part.key,mm=best*1000
         assert(Number.isFinite(mm))
         if(!low[k]||mm<low[k].mm)low[k]={mm,t}
         if(held)(traces[k]??=[]).push(mm)
      }
   }
 }
 function result(){
   return Object.fromEntries(Object.keys(low).map(k=>{
      const v=traces[k]||[]
      assert(v.length>0,'never held '+k)
      return [k,{closest:low[k],held:v.length,heldMM:stats(v)}]
   }))
 }
 return {add,result}
}
const identity=new T.Matrix4()
function digitTest(groups,t,records){
 for(const {list} of groups){
   for(const part of list)set(part,identity,t)
   for(let i=0;i<list.length-1;i++){
     const p=list[i],hit=clash(p,list.slice(i+1),true,digitCell)
     if(!hit.pairs)continue
     const x=records[p.key]??={frames:0,pairs:0,first:{t,...hit.first}}
     x.frames++;x.pairs+=hit.pairs
     if(hit.pairs>(x.peak?.pairs||0))x.peak={t,pairs:hit.pairs}
   }
 }
}
// This test covers a fitted garment, not generic collision detection.
// Both edge directions are evaluated. Coplanar overlaps, isolated tangency
// and any contact between sample instants are outside this test.
function lipCoverage(part,support){
 const w=461,h=117
 const density=10
 // Rasterise an orthographic window in the head's bind coordinates.
 // Follow the motion, including all influence weights and morphs.
 const x0=-23.031,y0=1444.014
 const depth=new Float32Array(w*h).fill(0)
 function plot(arr){
   for(let {a,b,c} of arr.keep){
     const i=1000*density,ax=a.x*i-x0*density,ay=a.y*i-y0*density
     const bx=b.x*i-x0*density,by=b.y*i-y0*density
     const cx=c.x*i-x0*density,cy=c.y*i-y0*density
     const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
     if(Math.abs(area)<.00000001)continue
     const x1=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x2=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)))
     const y1=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y2=Math.min(h-1,Math.floor(Math.max(ay,by,cy)))
     for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
       const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/area
       const v=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/area
       if(u<0||v<0||u+v>1)continue
       const d=1000*(a.z+u*(b.z-a.z)+v*(c.z-a.z))
       if(d>depth[x+y*w])depth[x+y*w]=d
     }
   }
 }
 plot(part)
 let prev=depth.slice(),count=0,lost=0,front=0,worst=null
 plot(support)
 for(let i=0;i<depth.length;i++){
   const x=x0+(i%w)/density,y=y0+Math.floor(i/w)/density
   if(prev[i]<100){
      count++
      if(depth[i]<100){lost++;if(!worst)worst=[x,y,depth[i]]}
   }else if(depth[i]>prev[i]+.0001){front++;if(!worst)worst=[x,y,prev[i],depth[i]]}
 }
 return {count,lost,front,worst}
}

function checkMouth(objects){
 const mesh=objects.Face_and_hands,teeth=objects.Dental_arches
 if(!teeth){
   assert(!mesh.userData.refineProfile,'missing skinned dental arch')
   return null // legacy armatures had no inner dental mesh
 }
 const lips=select(mesh,'lips',(x,y,z)=>Math.abs(x)<.033&&y>1.425&&y<1.474&&z>.088)
 const arch=select(teeth,'teeth',()=>true)
 assert(teeth.geometry.attributes.color&&teeth.geometry.attributes.skinWeight,'lost dental pigment or joint weights')
 const bone=mesh.skeleton.bones.findIndex(k=>k.name==='head')
 assert(bone>=0,'missing head socket')
 const invBind=mesh.skeleton.boneInverses[bone],pose=new T.Matrix4()
 const report={arch:arch.keep.length,lips:lips.keep.length,checked:0,peak:0,first:null,failures:0,
   grid:{width:461,height:117,stepMM:.1,originMM:[-23.031,1444.014],depthLimitMM:100}}
 return {report,add(t){
   if(t!==null)pose.multiplyMatrices(mesh.skeleton.bones[bone].matrixWorld,invBind).invert()
   set(arch,pose,t);set(lips,pose,t)
   const c=lipCoverage(lips,arch)
   const hit=clash(lips,[arch],false,digitCell)
   report.checked++
   if(c.lost||c.front||hit.pairs){
     if(!report.first)report.first={t,...c,intersection:hit}
     report.failures++
   }
   if(c.count>report.peak){report.peak=c.count;report.when=t}
 }}
}

// Intersections alone cannot see a missing triangle at a neckline.
// Weld exported UV splits by rest position, retain only the two actual
// open edges and follow them in the moving upper torso's coordinates.
function neckline(o){
 const body=o.Face_and_hands,coat=o.Tailored_jacket
 const seam=[]
 function hem(mesh){
    const g=mesh.geometry,p=g.getAttribute('position'),idx=g.index.array
    const lookup=new Map(),pairs=new Map(),point=V(),index=new Int32Array(p.count)
    index.fill(-1)
    for(let i=0;i<p.count;i++){
       point.fromBufferAttribute(p,i)
       if(Math.abs(point.x)>.17||point.y<1.256||point.y>1.443)continue
       const k=[point.x,point.y,point.z].map(x=>Math.round(x*1e6)).join(',')
       if(!lookup.has(k))lookup.set(k,i)
       index[i]=lookup.get(k)
    }
    for(let k=0;k<idx.length;k+=3)for(let n=0;n<3;n++){
       const a=index[idx[k+n]],b=index[idx[k+(n+1)%3]]
       if(a<0||b<0||a===b)continue
       const key=Math.min(a,b)*p.count+Math.max(a,b)
       if(!pairs.has(key))pairs.set(key,{a,b,count:0})
       pairs.get(key).count++
    }
    const edges=[],ring=new Map()
    for(let {a,b,count}of pairs.values()){
       if(count!==1)continue
       const mid=point.fromBufferAttribute(p,a)
       if(Math.abs(mid.x)>.118||mid.y<1.277||mid.y>1.402)continue
       edges.push([a,b])
       for(let i of [a,b])ring.set(i,1+(ring.get(i)||0))
    }
    const lengths=[...ring.values()]
    assert(lengths.length>=36&&lengths.every(x=>x===2),'open or missing neck seam '+mesh.name)
    const visited=new Set(),queue=[...ring.keys()].slice(0,1)
    while(queue.length){
       const a=queue.pop()
       if(visited.has(a))continue
       visited.add(a)
       for(let [i,j]of edges)if(i===a||j===a)queue.push(i===a?j:i)
    }
    assert(visited.size===ring.size,'separate openings on '+mesh.name)
    if(mesh===coat)seam.push(...edges)
    return [...ring.keys()]
 }
 const at=V(),pose=new T.Matrix4(),sk=body.skeleton
 const anchor=sk.bones.findIndex(b=>b.name==='spine_03')
 assert(anchor>=0,'missing thoracic anchor')
 const lower=hem(body),upper=hem(coat)
  // Test the exposed boundary and edge midpoints against both layers.
  // All three garment rings have one rigid thoracic parent. This test
  // measures the material sandwich at bind time, not cloth simulation.
  function facing(){
    const point=(o,i)=>V().fromBufferAttribute(o.geometry.attributes.position,i)
    const g=o.Raised_collar
    function rigid(m,i){
      const a=m.geometry.attributes
      let share=0
      for(let j=0;j<4;j++){
        const joint=a.skinIndex.getComponent(i,j)
        if(m.skeleton.bones[joint]?.name==='spine_03')share+=a.skinWeight.getComponent(i,j)
      }
      assert(Math.abs(share-1)<.0001,'seam must follow thoracic anchor '+m.name)
    }
    const toFaces=m=>{
      const {index}=m.geometry,s=[]
      for(let i=0;i<m.geometry.attributes.position.count;i++)rigid(m,i)
      for(let k=0;k<index.count;k+=3){
         const a=[0,1,2].map(i=>point(m,index.getX(k+i)))
         if(Math.max(...a.map(p=>p.y))>1.32)s.push(a)
      }
      return s
    }
    const linen=toFaces(g),tape=toFaces(o.Collar_braid),details=[]
    for(const [a,b]of seam)for(const u of [0,.5]){
        rigid(coat,a)
        const p=point(coat,a).lerp(point(coat,b),u)
        const start=V(0,p.y,0),direction=p.clone().sub(start).normalize()
        const ray=new T.Ray(start,direction),hit=V()
        const collect=faces=>{
           const radii=[]
           for(const f of faces){
              if(ray.intersectTriangle(...f,false,hit))radii.push(start.distanceTo(hit)*1000)
           }
           return radii.sort((a,b)=>a-b)
        }
        const core=collect(linen),rim=collect(tape),edge=p.distanceTo(start)*1000
        const inner=core[0],outer=Math.max(core.at(-1)??0,rim.at(-1)??0)
        assert(core.length>=2&&rim.length,'missing facing at '+p.toArray())
        details.push({point:p.toArray(),edge,core,rim,clearance:edge-inner,wrap:outer-edge})
    }
    // Inspect the panel below its cut, where the binding parts above
    // the placket. The braided rim alone hides neither side of this slit.
    const cloth=[],faceResult=[]
    for(let k=0;k<coat.geometry.index.count;k+=3){
       const ids=[0,1,2].map(i=>coat.geometry.index.getX(k+i))
       const coords=ids.map(i=>point(coat,i))
       if(Math.max(...coords.map(p=>p.y))<1.352||Math.min(...coords.map(p=>p.y))>1.362||Math.max(...coords.map(p=>p.z))<.055)continue
       cloth.push({ids,coords})
    }
    for(let mm=1352;mm<=1362;mm++)for(let deg=4;deg<=22;deg++){
       const angle=deg*Math.PI/180
       const start=V(0,mm/1000,0)
       const ray=new T.Ray(start,V(Math.sin(angle),0,Math.cos(angle))),hit=V()
       const linenHits=[],coatHits=[]
       for(const tri of linen)if(ray.intersectTriangle(...tri,false,hit))linenHits.push(hit.distanceTo(start)*1000)
       for(const {ids,coords} of cloth)if(ray.intersectTriangle(...coords,false,hit)){
          for(const i of ids)rigid(coat,i)
          coatHits.push(hit.distanceTo(start)*1000)
       }
       assert(linenHits.length>=2&&coatHits.length>0,'missing linen or jacket in slit '+mm+' '+deg)
       faceResult.push({mm,deg,inside:Math.min(...coatHits)-Math.min(...linenHits),outside:Math.max(...linenHits)-Math.max(...coatHits)})
    }
    const side=k=>faceResult.reduce((a,b)=>a[k]<b[k]?a:b)
    const front={tested:faceResult.length,inside:side('inside'),outside:side('outside'),rejected:faceResult.filter(t=>Math.min(t.inside,t.outside)<.6).length}
    const range=k=>details.map(r=>r[k])
    const closest=k=>details.reduce((a,b)=>a[k]<b[k]?a:b)
    return {front,method:"Static vertex and midpoint samples along the welded jacket cut and a grid through the linen slit at heights 1352–1362 mm in 1 mm increments, 4–22 degrees from +Z towards +X in 1 degree increments. In bind space, signed radial distance to inner linen and outer envelope, along horizontal rays from the torso axis. All probes must follow spine_03. Does not certify full panel clearance.",unit:"mm",cuts:["min","p50","p95","max"],minimum:.6,tested:details.length,inner:closest('clearance'),outer:closest('wrap'),rejected:details.filter(r=>r.clearance<.6||r.wrap<.6).length,clearance:stats(range('clearance')),wrap:stats(range('wrap'))}
  }
 let lowest=Infinity
 const report={skin:lower.length,jacket:upper.length,facing:facing(),poses:0,minimumMM:.5,thin:0}
 function level(t,mesh,i){
    if(t===null)at.fromBufferAttribute(mesh.geometry.attributes.position,i)
    else mesh.getVertexPosition(i,at).applyMatrix4(mesh.matrixWorld).applyMatrix4(pose)
    return at.y*1000
 }
 return {report,add(t){
    if(t!==null)pose.multiplyMatrices(sk.bones[anchor].matrixWorld,sk.boneInverses[anchor]).invert()
    let tip=-Infinity,lip=Infinity
    for(let i of lower)tip=Math.max(tip,level(t,body,i))
    for(let i of upper)lip=Math.min(lip,level(t,coat,i))
    const margin=lip-tip
    assert(Number.isFinite(margin))
    const sample={t,mm:+margin.toFixed(4),skinTopMM:+tip.toFixed(4),jacketBaseMM:+lip.toFixed(4)}
    if(t===null)report.rest=sample
    if(margin<lowest){lowest=margin;report.closest=sample}
    if(margin<report.minimumMM)report.thin++
    report.poses++
 }}
}
function requireNeckline(report,n){
 assert.equal(report.poses,n,'missing seam samples')
 assert.equal(report.facing.front.tested,209,'incomplete slit probes')
 assert.equal(report.facing.front.rejected,0,'jacket exposed at the front of the collar '+JSON.stringify(report.facing.front))
 assert.equal(report.facing.tested,report.jacket*2,'incomplete inner collar probes')
 assert.equal(report.facing.rejected,0,'jacket protrusion at the collar '+JSON.stringify(report.facing))
 assert.equal(report.thin,0,'neck edge above the inside overlap '+JSON.stringify(report.closest))
}

function overlap({objects:o,sample},times,clip){
 const stand=neckline(o)
 const oral=checkMouth(o)
 const groups=digitGroups(o.Face_and_hands),digits={}
 const grip=gripEvidence(groups,clip),base=anchors(o.Face_and_hands,clip)
 const coat=select(o.Tailored_jacket,'jacket',(x,y,z)=>y<1.038&&Math.abs(x)<.304)
 const legs=['legl','legr'].map(k=>select(o[k],k,(x,y,z)=>y>=.366))
 const hands=select(o.Face_and_hands,'hands',(x,y,z)=>Math.abs(x)>.234&&y<1.198)
 const belt=select(o.Waist_sash,'waist',()=>true)
 const front=['Tailored_jacket','Folded_placket','Rolled_piping','Placket_stitches','Silk_wrapped_toggles','Interlocked_cord']
 const loose=front.map(k=>select(o[k],k,(_x,y)=>y<=.955))
 // Test the three charts of the sewn jacket against each other. Shared
 // edges have intentional coincident vertices, unlike a hand on a leg.
 const bodice=select(o.Tailored_jacket,'bodice',(_,y)=>y>.768,u=>u<1.4)
 const arms=['l','r'].map((k,i)=>select(o.Tailored_jacket,'arm'+k,()=>true,u=>i?u>=2.08:u>=1.4&&u<2.08))
 const neck=select(o.Face_and_hands,'throat',(x,y)=>Math.abs(x)<.127&&y>1.266&&y<1.491)
 const collar=['Raised_collar','Collar_braid','Tailored_jacket'].map(k=>select(o[k],k+'Top',(x,y)=>Math.abs(x)<.149&&y>1.282))
 const support=[coat,...legs,hands,belt,...loose,bodice,...arms,neck,...collar]
 const faces=Object.fromEntries(support.map(p=>[p.key,p.keep.length]))
 assert(faces.jacket>=2000&&faces.hands>=12000&&faces.legl>=2800&&faces.legr>=2800,'missing collision surfaces')
 const s=coat.mesh.skeleton
 const pelvis=s.bones.findIndex(o=>o.name==='pelvis')
 assert(faces.bodice>=13000&&faces.arml>=14000&&faces.armr>=14000&&faces.throat>=11100&&collar.every(k=>k.keep.length>1500),'missing upper surfaces')
 const pairs=[
   ['trousers',coat,legs],['hands',coat,[hands]],['folds',belt,loose],
   ['touchL',legs[0],[hands]],['touchR',legs[1],[hands]],
   ['shoulderL',arms[0],[bodice],true],['shoulderR',arms[1],[bodice],true],
   ...collar.map(p=>[p.key,p,[neck]])]
 const results=Object.fromEntries(pairs.map(([name])=>[name,{frames:0,pairs:0}]))
 for(let t of times){
    if(t!==null)sample(t)
    const inv=s.bones[pelvis].matrixWorld.clone().multiply(s.boneInverses[pelvis]).invert()
    for(let p of support)set(p,inv,t)
    oral?.add(t)
    stand.add(t)
    digitTest(groups,t,digits)
    grip.add(t);base.add(t)
    for(let [name,first,targets,sewn]of pairs){
       const x=results[name],hit=clash(first,targets,sewn)
       if(!hit.pairs)continue
       x.pairs+=hit.pairs
       x.frames++
       if(!x.first)x.first={t,...hit.first}
       if(hit.pairs>(x.worst?.pairs||0))x.worst={t,pairs:hit.pairs}
    }
 }
 const fingerFaces=Object.fromEntries(groups.flatMap(g=>g.list.map(p=>[p.key,p.keep.length])))
 return {neck:stand.report,mouth:oral?.report||null,lap:{faces,poses:times.length,unit:'pelvis mm',...results},digits:{triangles:fingerFaces,poses:times.length,unit:'world mm',issues:digits,clearance:grip.result(),anchors:base.result()}}
}

// Run the same digit-only test as the full garment pass, before baking
// imagery. A rest pose must be sampled before moving the skeleton. Never
// use the quick grid to approve the whole motion.
export async function inspectDigits(file,clip,quick=false){
 const hz=quick?6:60
 assert(clip.seconds>0&&clip.seconds<=120&&Number.isInteger(clip.seconds*hz))
 const {source,objects,sample}=await loadGeometry(file)
 const groups=digitGroups(objects.Face_and_hands)
 const triangles=Object.fromEntries(groups.flatMap(g=>g.list.map(p=>[p.key,p.keep.length])))
 const stats={},events=[]
 const times=[null,...Array.from({length:clip.seconds*hz+1},(_,i)=>i/hz)]
 for(let t of times){
    if(t!==null)sample(t)
    const strikes={}
    digitTest(groups,t,strikes)
    if(!Object.keys(strikes).length)continue
    const counts={}
    for(let [id,r] of Object.entries(strikes)){
       let x=stats[id]??={frames:0,pairs:0,first:r.first,peak:r.peak}
       x.frames++;x.pairs+=r.pairs
       if(r.peak.pairs>x.peak.pairs)x.peak=r.peak
       counts[id]=r.pairs
    }
    events.push({t,counts})
 }
 return {source,quick,hz,seconds:clip.seconds,frames:times.length-1,rest:true,
  triangles,stats,events,method:'Dominant bones on all three corners. Excludes webs and shared boundaries. Tests different fingers of each hand, not contact with cloth, props or the opposite hand. Issues attributed to the earlier finger in thumb-to-pinky order. Includes rest and both endpoints.'}
}

export async function measureGarment(file,clip,rate=clip.fps,stage){
 assert(Number.isInteger(rate)&&rate%clip.fps===0&&rate>=clip.fps&&rate<=120&&clip.seconds>0&&clip.seconds<=120)
 const data=await loadGeometry(file)
 const times=[null,...Array.from({length:Math.round(rate*clip.seconds)+1},(_,i)=>i/rate)]
 const waist=wrap(data,times)
 const {lap,digits,mouth,neck}=overlap(data,times,clip)
 const furniture=stage?await blocking(data,stage.file,clip,stage,times.slice(1)):null
 return {hash:data.source,rest:true,hz:rate,duration:clip.seconds,waist,lap,digits,mouth,neck,furniture}
}
export function requireGarment(report){
 const {waist:{result:a},lap,digits,furniture}=report
 requireNeckline(report.neck,lap.poses)
 if(report.mouth){
   assert.equal(report.mouth.checked,lap.poses)
   assert.equal(report.mouth.failures,0,'inner lip contact or open gap '+JSON.stringify(report.mouth.first))
 }
 assert.equal(digits.poses,lap.poses)
 assert.equal(digits.anchors.frames,digits.anchors.total)
 assert(digits.anchors.worst.mm<.02,'root or joint offset '+JSON.stringify(digits.anchors.worst))
 assert.equal(Object.keys(digits.clearance).length,10)
 for(const [k,x]of Object.entries(digits.clearance)){
   assert(x.closest.mm>=0&&x.heldMM[3]<2,'grip loss or intrusion '+k+' '+JSON.stringify(x))
 }
 assert.deepEqual(digits.issues,{},'intersecting fingers '+JSON.stringify(digits.issues))
 if(furniture){
   assert.deepEqual(furniture.contacts,{},'hand crosses a grip surface '+JSON.stringify(furniture.contacts))
   assert.deepEqual(furniture.issues,{},'unexpected actor / furniture contact '+JSON.stringify(furniture.issues))
   for(const key of ['legl','legr']){
     const {withinMM,nearestMM}=furniture.seated[key]
     assert(withinMM[0]>=25&&nearestMM[0]>=0&&nearestMM[3]<=.68,'unsupported '+key)
   }
 }
 assert.equal(a.through,0,'cloth extends beyond sash')
 assert.equal(a.missingInterior,0,'open sash')
 assert(a.inner[3]<3&&a.inner[0]>-3&&a.outer[0]>0,'detached or sunken sash')
 for(const [k,v]of Object.entries(lap))if(v&&typeof v==='object'&&k!=='faces')assert.equal(v.frames,0,'intersecting surfaces '+k+' at '+v.first?.t)
}

 // Coverage belongs to the 13.6 m quay recipe. These checks use the actual
 // animated GLBs before sub-millimetre sole adjustment in the viewer. They
 // cannot certify unrelated props, contacts between samples, or coplanar faces.
 async function blocking(performer,file,clip,options,times){
 const {floor,sit,rise}=options
 const data=await loadGeometry(file),group=data.scene
 group.position.y-=floor
 group.updateMatrixWorld(true)
 const items=[]
 const near=new T.Box3(V(-4.88,.002,-1.137),V(1.1,1.87,1.37))
 group.traverse(o=>{
  if(!o.isMesh)return
  const name=(o.userData.worldID||o.name).replace(/\.\d+$/,'')
  const b=new T.Box3().setFromObject(o),a=o.parent
  if(near.intersectsBox(b))items.push({o,b,name,group:a.userData.worldID||a.name})
 })
 const still=new Set('Apron|Bead|Counter peg|Ferrule|Foot ring|Knee|Saucer|Side stretcher|Stretcher|Table leg|Tenon|Tongue and groove|Table peg|Teacup|Tea boat|Tea|Tea slat|Glazed stoneware|Bamboo tea scoop|Celadon foot|Gilt rim|Porch post|Column pad|Inner upright|Service sill|Door saddle|Tea stand|Turned bead|Canelure|Water table'.split('|'))
 const meshes=performer.objects
 let rigs=Object.entries(meshes).filter(([name])=>/^(Face_and_hands|Cuff|leg[lr]|Shoes|Tailored_jacket|Folded_placket|Rolled_piping|Waist_sash|Silk_wrapped_toggles|Interlocked_cord)/.test(name))
 let parts=rigs.map(([name,m])=>select(m,name,(x,y,z)=>name==='Face_and_hands'?Math.abs(x)>.22:y<1.49))
 const unit=new T.Matrix4()
 const fixed=new Map()
 function partition(part,fixed){
  for(const a of part.keep){
    for(let i=bucket(a.x1);i<=bucket(a.x2);i++)for(let j=bucket(a.y1);j<=bucket(a.y2);j++)for(let k=bucket(a.z1);k<=bucket(a.z2);k++){
      let hash=i*65536+j*256+k
      let row=fixed.get(hash)
      if(!row){row=[];fixed.set(hash,row)}
      row.push(a)
    }
  }
 }
 const props={}
 for(let {o:m,name,group:g,b} of items){
  if(g!=='Scene'||!still.has(name))continue
  if(!m.geometry.index)m.geometry.setIndex(Array.from({length:m.geometry.attributes.position.count},(_,i)=>i))
  let part=select(m,m.name,()=>true)
  set(part,unit,0)
  partition(part,fixed)
  props[m.name]=[abc(b.min),abc(b.max)]
 }
 let stamp=0
 function clashes(objects,fixed,ceiling=1.25,ab=null){
  let data={}
  for(let p of objects)for(let f of p.keep){
     if(f.y1>ceiling||f.y2<.001)continue
     if(ab&&(ab.min.x>f.x2||ab.max.x<f.x1||ab.min.z>f.z2||ab.max.z<f.z1||ab.min.y>f.y2||ab.max.y<f.y1))continue
     stamp++
     for(let i=bucket(f.x1);i<=bucket(f.x2);i++)for(let j=bucket(f.y1);j<=bucket(f.y2);j++)for(let k=bucket(f.z1);k<=bucket(f.z2);k++){
       let list=fixed.get(i*65536+j*256+k)
       if(!list)continue
       for(let a of list){
         if(a.last===stamp)continue
         a.last=stamp
         if(a.x1>f.x2||a.x2<f.x1||a.y1>f.y2||a.y2<f.y1||a.z1>f.z2||a.z2<f.z1)continue
         if(!overlaps(f.a,f.b,f.c,a.a,a.b,a.c))continue
         let key=p.key+'/'+a.key
         let row=data[key]??={pairs:0,first:[abc(f.a),abc(a.a)],rest:abc(p.vertices[f.ix])}
         row.pairs++
       }
     }
  }
  return data
 }
 const holders=['TeaBowl','TravelLamp'].map(name=>{
  const obj=group.getObjectByName(name)
  const sub=items.filter(v=>v.group===name).map(({o:m,name:tag})=>select(m,name+'_'+tag,()=>true))
  assert(obj&&sub.length>0)
  return {name,obj,sub}
 })
 
 const surfaces=Object.values(props)
 assert(surfaces.length>=130&&parts.length>=18,'incomplete furniture or actor')
 const planks=Object.entries(props).filter(([k,box])=>k.startsWith('Tongue_and_groove')&&box[1][1]===435&&box[0][0]<-100).map(([,box])=>box)
 assert.equal(planks.length,2,'missing stool')
 const seats={legl:[],legr:[]}
 const out={geometry:data.source,poses:times.length,props:surfaces.length,
    heldTriangles:Object.fromEntries(holders.map(({name,sub})=>[name,sub.reduce((n,x)=>n+x.keep.length,0)])),
    actorFaces:Object.fromEntries(parts.map(x=>[x.key,x.keep.length])),
    seated:{},contacts:{},issues:{}}
 assert(out.heldTriangles.TeaBowl>2500&&out.heldTriangles.TravelLamp>6000)
 for(let t of times){
  performer.sample(t)
  for(let p of parts)set(p,unit,t)
  const hits=clashes(parts,fixed)
  for(let {name,obj,sub} of holders){
   const c=name==='TeaBowl'
   const time=Math.min(t*clip.fps,clip.seconds*clip.fps)
   let i=Math.min(Math.floor(time),clip.seconds*clip.fps-1),u=time-i
   const frames=c?clip.bowl:clip.lantern
   const [p,a,held]=frames[i],[q,b]=frames[i+1]
   obj.position.fromArray(p).lerp(V().fromArray(q),u);obj.position.y+=floor-(c?0:.532)
   if(!c)obj.rotation.y=held>.32?T.MathUtils.lerp(a,b,u):Math.PI/2
   obj.updateMatrixWorld(true)
   let bin=new Map(),bb=new T.Box3()
   for(let m of sub){
     set(m,unit,t)
     for(let v of m.pts)bb.expandByPoint(v)
     partition(m,bin)
   }
   const touches=clashes(parts,bin,1.9,bb)
   Object.assign(hits,touches)
   if((c&&obj.position.y-floor>clip.bowl[0][0][1]+.0001)||(!c&&obj.position.y-floor>clip.lantern[0][0][1]-.5319))Object.assign(hits,clashes(sub,fixed,1.2))
  }
 
  if(t>=sit[1]&&t<=rise[0])for(let p of parts)if(seats[p.key]){
    let n=0,min=Infinity
    for(let v of p.pts)for(let [lo,hi]of planks){
      // Exclude bevels and the gap between the two planks.
      if(v.x*1000<=lo[0]+5||v.x*1000>=hi[0]-5||v.z*1000<=lo[2]+5||v.z*1000>=hi[2]-5)continue
      const gap=v.y*1000-hi[1]
      min=Math.min(min,gap)
      if(gap<1)n++
    }
    assert(Number.isFinite(min),'lost seat at '+t)
    seats[p.key].push([min,n])
  }
  for(let [key,row]of Object.entries(hits)){
     // The grip, cup and gilded lip have separate skin clearance tests.
     // Keep the signed measurements and contact counts distinct.
     const allowed=/^Face_and_hands\/(TeaBowl_(Gilt rim|Teacup)|TravelLamp_Grip)$/.test(key)
     const r=allowed?out.contacts:out.issues
     const x=r[key]??={frames:0,from:t,to:t,worst:-1,pairs:0}
     x.frames++
     x.to=t
     if(row.pairs>x.pairs){x.worst=t;x.pairs=row.pairs;x.sample=row.first}
  }
 }
 for(const [key,rows]of Object.entries(seats)){
  assert(rows.length>0)
  out.seated[key]={frames:rows.length,nearestMM:stats(rows.map(r=>r[0])),withinMM:stats(rows.map(r=>r[1]))}
 }
 return out
}

// The pilot uses the same topology as the keeper with his own fit,
// arm reach and leg targets. Rebuild the evaluated pilot, never the
// keeper's seated clip. Reuse the exported index/UV and morph data.
export async function pilotDrape(file,pilot){
 const {source,objects:o}=await loadGeometry(file)
 const {pattern,shots}=pilot.panels
 const decode=(s,T)=>new T(Uint8Array.from(Buffer.from(s,'base64')).buffer)
 assert.equal(pilot.times.length,shots.length)
 assert.deepEqual(Object.keys(pattern).sort(),['Folded_placket','Interlocked_cord','Placket_stitches','Rolled_piping','Silk_wrapped_toggles','Tailored_jacket','Waist_sash','legl','legr'].sort())
 const metrics={}
 for(const [key,p]of Object.entries(pattern)){
   const m=o[key],g=m.geometry
   assert.deepEqual(p.bones,m.skeleton.bones.map(b=>b.name))
   const before=decode(p.original,Float32Array),after=decode(p.positions,Float32Array)
   const ids=decode(p.index,Uint16Array),w=decode(p.weights,Float32Array)
   const rest=g.attributes.position,n=rest.count
   assert(before.length===3*n&&after.length===before.length&&ids.length===4*n&&w.length===ids.length)
   let changed=0,peak=0,reweighted=0
   for(let i=0;i<n;i++){
      const j=3*i,k=4*i
      const dx=after[j]-before[j],dy=after[j+1]-before[j+1],dz=after[j+2]-before[j+2]
      const mm=1e3*Math.hypot(dx,dy,dz)
      assert(Number.isFinite(mm)&&mm<100,'invalid pilot panel delta')
      for(let a=0;a<3;a++)assert.equal(rest.getComponent(i,a),before[j+a],'wrong pilot basis '+key)
      if(mm>.001)changed++
      peak=Math.max(peak,mm)
      let sum=0,different=false
      for(let h=0;h<4;h++){
         assert(w[k+h]>=0&&ids[k+h]<p.bones.length)
         sum+=w[k+h]
         if(Math.abs(g.attributes.skinWeight.getComponent(i,h)-w[k+h])>1e-6||w[k+h]&&ids[k+h]!==g.attributes.skinIndex.getComponent(i,h))different=true
      }
      assert(Math.abs(sum-1)<.00012,'non-unit pilot weights')
      if(different)reweighted++
   }
   metrics[key]={n,changed,reweighted,maxShiftMM:peak}
   g.setAttribute('position',new T.BufferAttribute(after,3))
   g.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
   g.setAttribute('skinWeight',new T.BufferAttribute(w,4))
 }
 assert(metrics.Tailored_jacket.changed>1000&&metrics.Waist_sash.reweighted>100)
 const coat=select(o.Tailored_jacket,'jacket',(x,y)=>y<1.108&&Math.abs(x)<.304)
 const legs=['legl','legr'].map(k=>select(o[k],k,(_,y)=>y>=.366))
 const belt=select(o.Waist_sash,'waist',()=>true)
 const front=['Folded_placket','Rolled_piping','Placket_stitches','Silk_wrapped_toggles','Interlocked_cord']
 const loose=front.map(k=>select(o[k],k,(_x,y)=>y<=1.015))
 const below=['Tailored_jacket',...front].map(k=>select(o[k],k+'Lower',(_,y)=>y<=.955))
 const bodice=select(o.Tailored_jacket,'bodice',(_,y)=>y>.768,u=>u<1.4)
 const arms=['l','r'].map((k,i)=>select(o.Tailored_jacket,'arm'+k,()=>true,u=>i?u>=2.08:u>=1.4&&u<2.08))
 const hands=select(o.Face_and_hands,'hands',(x,y)=>Math.abs(x)>.234&&y<1.198)
 const pairs=[['trousers',coat,legs],['waist',belt,below],['leftFacing',legs[0],loose],['rightFacing',legs[1],loose],['knees',belt,legs],
   ['leftCap',arms[0],[bodice],true],['rightCap',arms[1],[bodice],true],['hands',bodice,[hands]],['elbows',arms[0],[arms[1]]],['legs',legs[0],[legs[1]]]]
 const all=[...new Set(pairs.flatMap(([,p,parts])=>[p,...parts]))]
 const faces=Object.fromEntries(all.map(p=>[p.key,p.keep.length]))
 assert(faces.bodice>12000&&faces.jacket>2000&&faces.arml>14000&&faces.armr>14000&&faces.legl>2800&&faces.legr>2800&&faces.hands>12000)
 const bones=new Set(),meshes=new Set(all.map(p=>p.mesh))
 for(const m of meshes){
   m.skeleton.bones.forEach(b=>bones.add(b))
   m.skeleton.boneInverses.forEach(b=>b.identity())
   m.bindMatrix.identity();m.bindMatrixInverse.identity();m.matrixWorld.identity()
 }
 const counters=Object.fromEntries(pairs.map(([k])=>[k,{frames:0,pairs:0}]))
 const inv=new T.Matrix4()
 for(const [index,{pose,weights}] of shots.entries()){
   const t=pilot.times[index]
   for(const b of bones){
      assert(pose[b.name]?.every(Number.isFinite),'missing pilot bone '+b.name)
      b.matrixWorld.fromArray(pose[b.name])
   }
   for(const m of meshes)if(m.morphTargetInfluences){
      const w=weights[m.name]
      assert(w?.length===m.morphTargetInfluences.length&&w.every(Number.isFinite),'missing pilot shape '+m.name)
      m.morphTargetInfluences=w
   }
   inv.fromArray(pose.pelvis).invert()
   for(const p of all)set(p,inv,t)
   for(const [k,p,targets,sewn]of pairs){
      const x=counters[k],hit=clash(p,targets,sewn)
      if(hit.pairs){
         x.frames++;x.pairs+=hit.pairs
         if(!x.first)x.first={t,...hit.first}
      }
   }
 }
 const report={source,metrics,faces,counters,poses:shots.length,
   method:'Runtime pilot cut, captured armature and weights over one sculling cycle. Selected noncoplanar triangle crossings, sewn edges excluded at the sleeve. Shoe and seat probes in hull or board space. Not continuous collision detection.'}
 for(const [key,row]of Object.entries(counters))assert(!row.frames,'pilot '+key+' contact '+JSON.stringify(row))
 for(const row of [...pilot.seated.seat,...pilot.seated.deck]){
   assert(row.samples>100&&row.touching>=12&&row.near>=0&&row.near<=.00065,'pilot support '+row.id)
   if('margin'in row)assert(row.margin>=.003,'sole outside plank '+row.id)
 }
 return report
}
