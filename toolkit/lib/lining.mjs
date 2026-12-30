// An independent skinning pass for the quay sleeve pattern. The cloth
// comes from the reviewed page's actual rest offsets. Solve the shoulders
// on the exported rig and check both arm chains against browser matrices.
import * as T from 'three'
import assert from 'node:assert/strict'
import {kit,stepDir,join,stage,obj,json,sha,hash,now} from './job.mjs'
import {getProject} from './project.mjs'
import {launch,driver} from './browser.mjs'
import {loadGeometry,inspectDigits} from './garment.mjs'
import {bake,build} from './build.mjs'
import {settleElbow} from '../view/elbow.mjs'

const V=(...xyz)=>new T.Vector3(...xyz)
const mm=p=>p.toArray().map(x=>Math.round(x*1000))
const targets=[0,3.1,6.2,9.4,10.4,10.6,11.7,13,13.4,14.5,17.1,20.4,23.95,24.45,24.9,31.5]
async function capture(dir,index){
 return launch(dir,b=>driver(b,index,async (p,meta)=>{
  const {offline,net,errors,initial,version}=meta
  const times=targets
  const input=await p.evaluate(times=>{
    const api=window.__world
    const poses=[]
    const charts=[]
    for(let t of times){
       api.set({time:t,shot:'eye',locked:true,active:true,quality:'high',hour:16.75})
       const {keeper}=api.reference()
       if(!keeper)throw Error('The selected web version has no garment charts')
       if(!keeper.cut?.pattern?.count||!keeper.cut?.points)throw Error('Unmeasured sleeve position')
       const surfaces=Object.fromEntries(Object.entries(keeper.surfaces).filter(([name])=>name!=='Face_and_hands'))
       surfaces.Tailored_jacket=keeper.cut.pattern
       charts.push(surfaces)
       poses.push({t,sim:api.stats().sim,pose:keeper.pose,points:keeper.cut.points,vertices:keeper.cut.vertices})
    }
    return {poses,charts}
  },times)
  assert(offline&&!net.length&&!errors.length)
  return {...input,browser:{offline,version,gpu:initial.gpu,canvas:initial.canvas}}
 }))
}

// Blend shapes are relative, so for a given vertex the rest correction
// has the form c0 + sum(w[j] * c[j+1]). Recover the coefficients from
// the actual viewer. Rank checks prevent treating dependent
// animation channels as independently observed. Keep excess samples
// and test the reconstructed curve against each one.
function coefficients(weights){
 const n=weights.length,d=weights[0].length
 const rows=weights.map((row,i)=>[...row,...weights.map((_,j)=>+(i===j))])
 const pivots=[],skips=[]
 for(let k=0;k<d;k++){
    let pivot=pivots.length
    for(let j=pivot+1;j<n;j++)if(Math.abs(rows[j][k])>Math.abs(rows[pivot][k]))pivot=j
    if(pivot===n||Math.abs(rows[pivot][k])<1e-7){skips.push(k);continue}
    const row=rows[pivot],divisor=row[k]
    rows[pivot]=rows[pivots.length];rows[pivots.length]=row
    for(let j=0;j<d+n;j++)row[j]/=divisor
    for(let other of rows)if(other!==row){
       const mul=other[k]
       for(let j=0;j<d+n;j++)other[j]-=row[j]*mul
    }
    pivots.push(k)
 }
 const inverse=Array.from({length:d},()=>Array(n).fill(0))
 for(let i=0;i<pivots.length;i++)inverse[pivots[i]]=rows[i].slice(d)
 assert(pivots.length&&n>pivots.length,'need independent garment checks')
 // Ensure that the assumed dependencies hold throughout playback.
 const covered=v=>skips.every(k=>Math.abs(v[k]-pivots.reduce((sum,a,i)=>sum+v[a]*rows[i][k],0))<1e-6)
 return {inverse,covered,rank:pivots.length}
}
function dress(objects,{charts,poses},sample){
 const cuts={},checks=[]
 for(let n of Object.keys(charts[0])){
   const mesh=objects[n],g=mesh.geometry,pos=g.attributes.position
   const fields=[pos,...(g.morphAttributes.position||[])]
   assert(fields.length===1||g.morphTargetsRelative,'absolute channels')
   const readWeights=()=>[1,...(mesh.morphTargetInfluences||[])]
   const weights=poses.map(({sim})=>{sample(sim);return readWeights()})
   const {inverse,covered,rank}=coefficients(weights)
   assert.equal(fields.length,inverse.length)
   if(fields.length>rank)checks.push(()=>assert(covered(readWeights()),'unobserved cloth channel '+n))
   const map=new Map()
   for(let i=0;i<pos.count;i++){
     const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].join('/')
     if(!map.has(key))map.set(key,[])
     map.get(key).push(i)
   }
   // UV splits may repeat a position. A change at a repeated position
   // must be unambiguous on every sampled pose.
   const ids=new Set()
   const series=charts.map(chart=>{
      const {offsets,count}=chart[n],b=Buffer.from(offsets,'base64')
      assert(count>0&&b.length===24*count)
      const f=new Float32Array(b.buffer,b.byteOffset,count*6)
      const delta=new Float32Array(pos.count*3)
      const used=new Set()
      for(let i=0;i<f.length;i+=6){
         const points=map.get(f.subarray(i,i+3).join('/'))
         assert(points,'unmatched anchor in '+n)
         for(let j of points){
            if(used.has(j)){
              for(let k=0;k<3;k++)assert(Math.abs(delta[3*j+k]-f[i+3+k])<1.e-8,'ambiguous seam: '+n)
            }else{
              delta.set(f.subarray(i+3,i+6),3*j)
              used.add(j);ids.add(j)
            }
         }
      }
      assert.equal(used.size,count,'unexpected vertex split: '+n)
      return delta
   })
   let peak=0
   for(let i of ids){
      for(let k=0;k<3;k++){
        const dx=series.map(v=>v[i*3+k])
        const delta=inverse.map(v=>v.reduce((s,m,j)=>s+m*dx[j],0))
        for(let j=0;j<fields.length;j++){
          const attr=fields[j],old=attr.getComponent(i,k)
          attr.setComponent(i,k,old+delta[j])
          delta[j]=attr.getComponent(i,k)-old
        }
        for(let j=0;j<weights.length;j++){
          const diff=weights[j].reduce((s,w,h)=>s+w*delta[h],0)-dx[j]
          peak=Math.max(peak,Math.abs(diff)*1000)
        }
      }
   }
   // Below 1 micrometre in each axis on the observed poses.
   assert(peak<.001,'rest calibration mismatch '+n+' '+peak+' mm')
   cuts[n]={vertices:ids.size,channels:fields.length-1,rank,componentMM:peak}
 }
 assert(cuts.Tailored_jacket&&cuts.Cuff_braid)
 return {cuts,verify:()=>{for(let check of checks)check()}}
}
function solver(scene,side,sign){
 const end=scene.getObjectByName('hand_'+side),joint=end.parent,root=joint.parent
 const chest=scene.getObjectByName('spine_03')
 assert(root.name==='upperarm_'+side&&joint.name==='lowerarm_'+side&&chest)
 const p=V(),a=V(),el=V(),axis=V(),right=V(),v=V()
 const q=new T.Quaternion(),r=new T.Quaternion(),w=new T.Quaternion(),back=new T.Quaternion()
 const start=root.quaternion.clone(),tip=end.quaternion.clone()
 const s=T.MathUtils.smoothstep
 const metrics={adjusted:0,elbowMM:0,elbowAt:0,wristMM:0,wristDegrees:0}
 return {metrics,restore(){root.quaternion.copy(start);end.quaternion.copy(tip)},solve(t){
   start.copy(root.quaternion);tip.copy(end.quaternion)
   const blend=s(t,9.33,10.42)*(1-s(t,23.96,24.87))
   if(!blend)return
   joint.getWorldPosition(el);chest.getWorldPosition(a)
   right.setFromMatrixColumn(chest.matrixWorld,0).multiplyScalar(sign)
   const gap=v.subVectors(el,a).dot(right)
   const angle=-sign*blend*s(gap,.236,.309)*(.191+.009*sign)
   if(!angle)return
   end.getWorldPosition(p);end.getWorldQuaternion(q)
   root.getWorldPosition(a)
   axis.subVectors(p,a).normalize()
   root.parent.getWorldQuaternion(back)
   // Convert the signed world-space rotation about the shoulder/wrist
   // line to the pre-rotation of the local upper arm.
   r.setFromAxisAngle(axis,angle)
   root.quaternion.premultiply(w.copy(back).invert().multiply(r).multiply(back))
   root.updateWorldMatrix(false,true)
   end.quaternion.copy(joint.getWorldQuaternion(w).invert().multiply(q))
   end.updateMatrixWorld(true)
   metrics.adjusted++
   const dist=el.distanceTo(joint.getWorldPosition(v))*1000
   if(dist>metrics.elbowMM){metrics.elbowMM=dist;metrics.elbowAt=t}
   metrics.wristMM=Math.max(metrics.wristMM,1000*p.distanceTo(end.getWorldPosition(v)))
   metrics.wristDegrees=Math.max(metrics.wristDegrees,T.MathUtils.radToDeg(q.normalize().angleTo(end.getWorldQuaternion(w).normalize())))
 }}
}
function verifyArm(scene,obj,target){
 const inv=scene.matrixWorld.clone().invert(),skel=obj.skeleton
 assert.equal(Object.keys(target).length,6)
 const markers=[V(),V(.1,0,0),V(0,.1,0),V(0,0,.1)]
 let worst=0
 for(let [key,m]of Object.entries(target)){
   const i=skel.bones.findIndex(b=>b.name===key)
   assert(i>=0)
   const expected=new T.Matrix4().fromArray(m)
   const actual=inv.clone().multiply(skel.bones[i].matrixWorld).multiply(skel.boneInverses[i]).multiply(obj.bindMatrix)
   for(let p of markers)worst=Math.max(worst,1000*p.clone().applyMatrix4(expected).distanceTo(p.clone().applyMatrix4(actual)))
 }
 return worst
}
function compareFold(scene,coat,{points,vertices}){
 const a=Buffer.from(points,'base64')
 const p=coat.geometry.attributes.position
 assert.equal(vertices,p.count)
 assert.equal(a.length,12*p.count)
 const xyz=new Float32Array(a.buffer,a.byteOffset,3*vertices)
 const inv=scene.matrixWorld.clone().invert().multiply(coat.matrixWorld)
 const v=V(),w=V()
 let max=0
 for(let i=0;i<p.count;i++){
   coat.getVertexPosition(i,v).applyMatrix4(inv)
   max=Math.max(max,v.distanceToSquared(w.fromArray(xyz,i*3)))
 }
 return Math.sqrt(max)*1000
}
export async function probeLining(file,motion,live,quick=false){
 const {source,scene,objects:o,sample}=await loadGeometry(file)
 const {cuts,verify}=dress(o,live,sample),parts=Object.values(o)
 const bend=settleElbow(o.Tailored_jacket,T)
 const sleevesRig=[solver(scene,'l',1),solver(scene,'r',-1)]
 function pose(t){
   for(let side of sleevesRig)side.restore()
   sample(t);verify()
   for(let side of sleevesRig)side.solve(t)
   bend.apply(t)
 }
 const agreement=live.poses.map(({t,sim,pose:target,...coat})=>{
   assert(Math.abs(sim-t)<.009)
   pose(sim)
   return {t,sim,markerMM:verifyArm(scene,o.Face_and_hands,target),foldMM:compareFold(scene,o.Tailored_jacket,coat),vertices:coat.vertices}
 })
 const maxFoldMM=Math.max(...agreement.map(v=>v.foldMM))
 assert(maxFoldMM<.04,'viewer and CPU sleeve differ by '+maxFoldMM+' mm')
 const maxArmMM=Math.max(...agreement.map(v=>v.markerMM))
 assert(maxArmMM<=.15,'web and independent sleeve pose differ by '+maxArmMM+' mm')
 for(let {metrics:m}of sleevesRig)Object.assign(m,{adjusted:0,elbowMM:0,elbowAt:0,wristMM:0,wristDegrees:0})
 let pins=null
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
  if(sewn?t<=1e-5||t>=.99999:t<1e-7||t>1-1e-7)return false
  if(pins)pins.push(a.clone().lerp(b,t))
  return true
 }
 function overlaps(a,b,c,A,B,C,sewn=false){
  return crosses(a,b,A,B,C,sewn)||crosses(b,c,A,B,C,sewn)||crosses(c,a,A,B,C,sewn)||
         crosses(A,B,a,b,c,sewn)||crosses(B,C,a,b,c,sewn)||crosses(C,A,a,b,c,sewn)
 }
 function select(mesh,key,filter,section){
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
    if(section&&!section(q.reduce((u,i)=>u+g.attributes.uv.getX(i),0)/3))continue
    if(q.some(i=>filter(p.getX(i),p.getY(i),p.getZ(i)))){
      const ids=q.map(remap)
      keep.push({key,ids,ix:ids[0],a:pts[ids[0]],b:pts[ids[1]],c:pts[ids[2]],x1:0,y1:0,z1:0,x2:0,y2:0,z2:0,last:0})
    }
  }
  const idx=[...mapping.keys()]
  return {mesh,key,keep,vertices,idx,pts}
 }
 const abc=mm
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
 function clash(coat,legs,sewn=false){
  const cells=new Map()
  for(let f of coat.keep){
    for(let i=bucket(f.x1);i<=bucket(f.x2);i++)for(let j=bucket(f.y1);j<=bucket(f.y2);j++)for(let k=bucket(f.z1);k<=bucket(f.z2);k++){
      const id=i*65536+j*256+k
      if(!cells.has(id))cells.set(id,[])
      cells.get(id).push(f)
    }
  }
  let first=null
  let pairs=0
  for(let leg of legs)for(let g of leg.keep){
    if(!sewn&&g.y2<.356)continue // Outside the upper-body contact band.
    pass++
    for(let i=bucket(g.x1);i<=bucket(g.x2);i++)for(let j=bucket(g.y1);j<=bucket(g.y2);j++)for(let k=bucket(g.z1);k<=bucket(g.z2);k++){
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
 // Nonadjacent faces on the same chart. Use the welded neutral
 // positions to detect neighbours, never the moving positions. A
 // common edge is an intended seam, not a crossing. As in the
 // bodice check, coplanar faces are not counted.
 function selfPairs(panel){
    const sweep=panel.sweep??=(panel.keep.slice()),rest=panel.vertices
    const shared=(f,g)=>{
      for(let i=0;i<3;i++)for(let j=0;j<3;j++){
        if(rest[f.ids[i]].distanceToSquared(rest[g.ids[j]])<1e-13)return true
      }
      return false
    }
    sweep.sort((a,b)=>a.x1-b.x1)
    let pairs=0
    for(let i=0;i<sweep.length;i++){
      const f=sweep[i]
      for(let j=i+1;j<sweep.length;j++){
         const g=sweep[j]
         if(g.x1>f.x2)break
         if(g.y2<f.y1||g.y1>f.y2||g.z2<f.z1||g.z1>f.z2||shared(f,g))continue
         if(overlaps(g.a,g.b,g.c,f.a,f.b,f.c,true))pairs++
      }
    }
    return pairs
 }
 const coat=o.Tailored_jacket
 const bod=select(coat,'bodice',(_,y)=>y>.779,u=>u<1.4)
 const sleeves=['l','r'].map((key,i)=>select(coat,'arm'+key,()=>true,u=>i?u>=2.08:u>=1.4&&u<2.08))
 const neck=select(o.Face_and_hands,'neck',(x,y)=>Math.abs(x)<.127&&y>1.266&&y<1.491)
 const collar=['Raised_collar','Collar_braid','Tailored_jacket'].map(k=>select(o[k],k+'Top',(x,y)=>Math.abs(x)<.149&&y>1.282))
 const hand=select(o.Face_and_hands,'hand',(x,y)=>Math.abs(x)>.234&&y<1.198)
 const waist=select(o.Waist_sash,'waist',()=>true)
 const cuff=parts.filter(x=>x.name.startsWith('Cuff')).map(x=>select(x,x.name,()=>true))
 const legs=['legl','legr'].map(k=>select(o[k],k,(x,y)=>y>.512))
 const tests=[
   ['arms',bod,sleeves,true],['sash',waist,sleeves],['cuffs',bod,cuff],['cuff-sash',waist,cuff],
   ['neck',neck,collar],['arm-hand',hand,sleeves],['legsL',legs[0],sleeves],['legsR',legs[1],sleeves]]
 
 // Test the posed jacket, folded cuffs, braid and torso.
 // Build a coarse tree once on the first contact pose. Refit its boxes
 // every pose, without deriving any part of the lookup from the camera.
 const subs=[...sleeves,bod,...cuff],inv=new T.Matrix4()
 function hierarchy(fs){
  if(fs.length<=16)return {fs,box:new T.Box3()}
  const region=new T.Box3().makeEmpty()
  for(let f of fs)region.expandByPoint(f.a)
  const m=region.getSize(V()),k=m.x>m.y&&m.x>m.z?'x':m.y>m.z?'y':'z'
  fs.sort((a,b)=>a.a[k]-b.a[k])
  const i=fs.length>>1
  const left=hierarchy(fs.slice(0,i)),right=hierarchy(fs.slice(i))
  return {left,right,box:new T.Box3()}
 }
 let ref
 const adjust=f=>{
  const b=f.box
  if(f.fs){
    b.makeEmpty()
    for(let t of f.fs)b.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
  }else b.copy(adjust(f.left)).union(adjust(f.right))
  return b
 }
 const ray=new T.Ray(),where=new T.Vector3()
 function blocked(node){
  if(!ray.intersectsBox(node.box))return false
  if(node.fs){
   for(let f of node.fs)if(ray.intersectTriangle(f.a,f.b,f.c,false,where))return true
   return false
  }
  return blocked(node.left)||blocked(node.right)
 }
 const N=401
 const dirs=Array.from({length:N},(_,i)=>{
   let y=(i+.5)*2/N-1,r=Math.sqrt(1-y*y),a=i*2.399963229728653
   return V(r*Math.cos(a),y,r*Math.sin(a))
 })
 let total=0,leaks=0,rays=0,exposed=0,scope=0,samples=[],entries=[],passage={min:Infinity}
 const rim=[[0,.51],[.086,.53],[.134,.48],[.209,.69],[.45,.874],[.783,.962],[.89,1],[.931,.989]]
 function cupgap(p){
   let y=p.y/.062,i=1
   while(i<rim.length-1&&rim[i][0]<y)i++
   let [a,r]=rim[i-1],[b,s]=rim[i]
   let R=.062*T.MathUtils.lerp(r,s,T.MathUtils.clamp((y-a)/(b-a),0,1))
   return Math.max(Math.hypot(p.x,p.z)-R,p.y-.057722,-p.y)
 }
 // Each position is expressed relative to the unshifted character root.
 const timepoints=quick?targets:Array.from({length:Math.ceil(motion.seconds*60)+1},(_,i)=>Math.min(i/60,motion.seconds))
 const group=Object.fromEntries(tests.map(([name])=>[name,{poses:0,pairs:0,peak:0}]))
 const regions=[...new Set(tests.flatMap(([,a,b])=>[a,...b]))]
 const counts=Object.fromEntries(regions.map(p=>[p.key,p.keep.length]))
 assert(cuff.length>0&&Object.values(counts).every(n=>n>0))
 const folds=sleeves.map(p=>({side:p.key,faces:p.keep.length,pairs:0,poses:0,peak:0}))
 let outside=false
 for(let t of timepoints){
  pose(t)
  for(let part of regions)set(part,inv,t)
  pins=null
  for(let [k,sleeve] of sleeves.entries()){
    const n=selfPairs(sleeve),f=folds[k]
    if(n){f.pairs+=n;f.poses++;if(f.peak<n){f.peak=n;f.at=t}}
  }
  if(!outside){
    ref=hierarchy([...subs,hand,waist,...legs].flatMap(p=>p.keep))
    adjust(ref)
    ray.origin.copy(ref.box.max).addScalar(.01);ray.direction.set(0,1,0)
    assert(!blocked(ref));outside=true
  }
  const frame=t*motion.fps,i=Math.floor(frame)
  if(t>9.3&&t<18.1){
    const center=V().fromArray(motion.bowl[i][0]).lerp(V().fromArray(motion.bowl[i+1][0]),frame-i)
    const relative=V()
    for(let obj of subs)for(let point of obj.pts){
       if(point.distanceToSquared(center)>.035)continue
       const v=cupgap(relative.subVectors(point,center))*1000
       if(v<passage.min)passage={min:v,at:t,object:obj.key,v:mm(relative)}
    }
  }
  for(let [name,fixed,others,sewn]of tests){
    pins=name==='arm-hand'?[]:null
    const hit=clash(fixed,others,sewn)
    if(!hit.pairs)continue
    const item=group[name]
    item.poses++;item.pairs+=hit.pairs
    if(hit.pairs>item.peak){item.peak=hit.pairs;item.at=t;item.first=hit.first}
    if(name!=='arm-hand')continue
    assert.equal(hit.pairs,pins.length)
    adjust(ref)
    const unique=new Map(pins.map(p=>[mm(p).join(' '),p]))
    let seen=0,witness=0
    scope++;total+=pins.length
    const prefix=samples.length
    for(let loc of unique.values()){
       let found=0
       for(let dir of dirs){
          // Leave the intersecting face before testing the rest of the garment.
          ray.origin.copy(loc).addScaledVector(dir,.000012)
          ray.direction.copy(dir);rays++
          if(blocked(ref))continue
          if(!found&&samples.length-prefix<2&&samples.length<24)samples.push({t,p:loc.toArray(),dir:dir.toArray()})
          seen++;found++
       }
       if(found)witness++
    }
    leaks+=seen;exposed+=witness
    entries.push({t,count:pins.length,bins:unique.size,seen,witness})
  }
 }
 const bins=entries.reduce((v,q)=>v+q.bins,0)
 assert.equal(rays,bins*N)
 assert.equal(total,group['arm-hand'].pairs)
 const arms=sleevesRig.map(v=>v.metrics)
 const rejected=Object.entries(group).filter(([k,v])=>k!=='arm-hand'&&v.pairs>0).map(([k])=>k)
 if(leaks)rejected.push('exposed arm')
 if(folds.some(k=>k.pairs>0))rejected.push('sleeve fold')
 if(!Number.isFinite(passage.min)||passage.min<=0)rejected.push('cup profile')
 if(arms.some(t=>!t.adjusted||t.wristMM>=.02||t.wristDegrees>=.02||t.elbowMM<=0||t.elbowMM>=52))rejected.push('arm reach')
 return {source,quick,hz:quick?null:60,seconds:motion.seconds,poses:timepoints.length,arms,agreement,maxArmMM,maxFoldMM,folds,cuts,counts,group,coverage:{N,scope,total,bins,rays,leaks,exposed,passage,examples:samples,entries,openRayControl:outside},rejected,
  method:'Quay UV panels and regional skin masks. The shared bending model is recomputed on a separately imported rig. Compare every jacket vertex in actor coordinates at the reference poses. Self checks exclude triangles sharing a welded rest vertex. One non-coplanar edge contact per triangle pair, rounded to 1 mm bins per pose. Emit 401 Fibonacci directions 12 micrometres off each representative. Blockers include both sleeves, bodice, both cuffs, partial arm and leg surfaces and sash. Cup test uses nearby cloth vertices against an upright radius profile, in mm. Finite sampling cannot certify unseen regions, every view, every pose or a minimum clearance.'}
}


// Check finger edits against the exported skeleton without a web rebuild,
// GPU or the cost of the full body, furniture and lighting passes.
export async function fingers(j,o={}){
 assert(Object.keys(o).every(k=>k==='quick'),'use fingers <run> [--quick]')
 const c=getProject(j)
 assert(c.style==='quay'&&c.cast,'requires the fitted quay character')
 await bake(j,{asset:'actor'})
 const file=join(stepDir(j,'skin'),'world.glb'),clip=join(stepDir(j,'performer'),'motion.json')
 const quick=!!o.quick
 const inputs={quick,skin:sha(file),motion:sha(clip),command:sha(import.meta.filename),geometry:sha(join(kit,'lib/garment.mjs')),lock:sha(join(kit,'package-lock.json'))}
 const run=await stage(j,quick?'fingers-quick':'fingers',inputs,async d=>{
    const began=now()
    const r=await inspectDigits(file,obj(clip),quick)
    assert.equal(r.source,inputs.skin)
    const report={...r,motion:inputs.motion,began,ended:now()}
    const target=json(join(d,'fingers.json'),report)
    const bad=r.events.length
    console.log(JSON.stringify({quick,hz:r.hz,frames:r.frames,rest:r.rest,affected:bad,stats:r.stats}))
    assert.equal(bad,0,'intersecting fingers, see '+d.split(/[\\/]/).at(-1)+'/fingers.json')
    return {outputs:[target],report:{quick,hz:r.hz,frames:r.frames,rest:r.rest,affected:bad}}
 })
 console.log(JSON.stringify({dir:run.dir,...run.report}))
 return run
}

// Keep this outside the game's hot loop. Re-run after changing the cloth,
// motion or capture code. Never reuse the short survey as full evidence.
export async function lining(j,o={}){
 const config=getProject(j)
 assert(config.style==='quay'&&config.cast,'requires a fitted quay character')
 const index=await build(j),file=join(stepDir(j,'skin'),'world.glb')
 const path=join(stepDir(j,'performer'),'motion.json'),motion=obj(path)
 assert(motion.seconds>=32&&motion.fps>0&&motion.bowl?.length,'requires the quay tea sequence')
 const quick=!!o.quick
 const tag=quick?'lining-quick':'lining'
 const inputs={quick,web:sha(index),skin:sha(file),motion:sha(path),checks:sha(import.meta.filename),fold:sha(join(kit,'view/elbow.mjs')),loader:sha(join(kit,'lib/garment.mjs')),browser:sha(join(kit,'lib/browser.mjs'))}
 const run=await stage(j,tag,inputs,async dir=>{
   const began=now()
   const payload=await capture(dir,index)
   const report=await probeLining(file,motion,payload,quick)
   const result={...report,began,ended:now(),web:inputs.web,motion:inputs.motion,poseSource:hash(JSON.stringify(payload.poses)),clothSource:hash(JSON.stringify(payload.charts)),browser:payload.browser}
   const target=json(join(dir,'lining.json'),result)
   assert.deepEqual(report.rejected,[],'review sleeve exposure, arm reach and seams: '+report.rejected.join(', '))
   return {outputs:[target],report:{poses:report.poses,markersMM:report.maxArmMM,foldMM:report.maxFoldMM,self:report.folds.map(f=>f.pairs),crossings:report.coverage.total,probes:report.coverage.rays,exposed:report.coverage.exposed,cupMM:report.coverage.passage.min,quick}}
 })
 console.log(JSON.stringify({dir:run.dir,...run.report}))
}