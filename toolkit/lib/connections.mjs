import assert from 'node:assert/strict'
import * as THREE from 'three'
import {makeIO} from './gltf.mjs'

// Component screening in exported rest pose. Keep composite meshes together,
// including parts below dynamic parents. A broad-phase pass alone cannot
// establish support, so check the critical pairs on transformed triangles.
function shellParts(doc){
 const parts=[]
 for(const n of doc.getRoot().listScenes()[0].listChildren()){
  n.traverse(node=>{
   const mesh=node.getMesh()
   if(!mesh)return
   const matrix=new THREE.Matrix4().fromArray(node.getWorldMatrix())
   const box=new THREE.Box3()
   for(const p of mesh.listPrimitives()){
    const attr=p.getAttribute('POSITION')
    const b=new THREE.Box3(new THREE.Vector3().fromArray(attr.getMin([])),new THREE.Vector3().fromArray(attr.getMax([])))
    box.union(b.applyMatrix4(matrix))
   }
   const id=node.getExtras().worldID||node.getName()
   parts.push({id,extras:node.getExtras(),parent:node.getParentNode(),name:id.replace(/\.\d+$/,''),mesh,box,matrix})
  })
 }
 return parts
}
function faces(part){
 if(part.faces)return part.faces
 const list=[]
 for(const p of part.mesh.listPrimitives()){
  const attr=p.getAttribute('POSITION'),indices=p.getIndices()
  const points=Array.from({length:attr.getCount()},(_,i)=>new THREE.Vector3().fromArray(attr.getElement(i,[])).applyMatrix4(part.matrix))
  const count=(indices??attr).getCount()
  const v=i=>points[indices?indices.getScalar(i):i]
  for(let i=0;i<count;i+=3){
   const t=new THREE.Triangle(v(i),v(i+1),v(i+2))
   list.push({t,b:new THREE.Box3().setFromPoints([t.a,t.b,t.c])})
  }
 }
 return part.faces=list
}
// A segment enters a face or an actual vertex lands on the other surface
// within tolerance. The latter also covers coplanar, flush joints.
function touches(a,b,limit){
 if(!a.box.clone().expandByScalar(limit).intersectsBox(b.box))return false
 const out=new THREE.Vector3(),ray=new THREE.Ray()
 function edge(p,q,t){
   const len=p.distanceToSquared(q)
   if(t.closestPointToPoint(p,out).distanceToSquared(p)<=limit*limit)return true
   ray.origin.copy(p)
   ray.direction.subVectors(q,p).normalize()
   return !!(len&&ray.intersectTriangle(t.a,t.b,t.c,false,out)&&out.distanceToSquared(p)<=len)
 }
 const crosses=(t,f)=>edge(t.a,t.b,f)||edge(t.b,t.c,f)||edge(t.c,t.a,f)
 for(const u of faces(a)){
  const box=u.b.clone().expandByScalar(limit)
  if(!box.intersectsBox(b.box))continue
  for(const v of faces(b)){
   if(box.intersectsBox(v.b)&&(crosses(u.t,v.t)||crosses(v.t,u.t)))return true
  }
 }
 return false
}
const supports={
 'Rod socket':['Inner upright'],'Curtain rod':['Rod socket'],'Socket bead':['Rod socket'],
 'Curtain eye':['Curtain rod'],'Heading tab':['Curtain eye'],'Silk heading':['Heading tab'],
 'Curtain':['Silk heading'],'Silk hem':['Curtain'],'Bound silk edge':['Curtain'],
 'Winnower':['Tray cord'],
 'Winnower rim':['Winnower'],
 'Cane weft':['Winnower'],
 'Tray cord':['Under eave','Lintern beam'],
 'Dyers cloth':['Drying bar'],
 'Drying bar':['Rack arm'],
 'Rack arm':['Eave end grain'],
 'Rolled blind':['Blind warp'],
 'Blind header':['Blind warp'],
 'Blind foot tie':['Rolled blind'],
 'Blind warp':['Under eave','Lintern beam'],
 'Glaze jar':['Upper drying sill'],
 'Jar cork':['Glaze jar'],
 'Rail stud':['Balustrade'],
 'Tree curb':['Tree well'],
 'Tree well':['Far quay','Near continuation','Embankment'],
 'Root grass':['Tree well'],
 'Saddle head':['Saddle pin'],
 'Saddle pin':['Downspout clip'],
 'Saddle stud':['Downspout clip'],
 'Downspout clip':['Downspout'],
 'Copper band':['Porch post'],
 'Bracket arm':['Porch post'],'Carved rail':['Bracket arm'],'Knee pin':['Bracket arm'],'Knee rivet':['Knee pin'],
 'Outlet shadow':['Downspout'],
 'Access step':['Stair bearing'],
 'Stair newel':['Access step'],
 'Handrail shoe':['Access step'],
 'End stone':['Stair newel'],
 'Stair guard':['Stair newel'],
 'Baluster':['Arch fill'],
 'Stair bearing':['Bridge pier','Embankment','Far quay','Near continuation'],
 'Bridge pier':['Arch fill'],
 'Hinge shoe':['Inner upright'],'Hinge return':['Hinge shoe'],'Hinge socket':['Hinge return'],'Hinge pin':['Hinge socket'],
 'Caddy shoe':['Shelf'],'Tea caddy':['Caddy shoe'],'Tea lid':['Tea caddy'],'Lid lip':['Tea lid'],'Neck thread':['Tea caddy'],
 'Paper label':['Tea caddy'],'Tea scroll':['Paper label'],'Tea cork':['Lid lip'],'Parcel':['Shelf'],'Red cord':['Parcel'],
 'Cord bow':['Red cord','Parcel'],'Cord tail':['Cord bow','Parcel'],'Parcel crease':['Parcel'],
 'Sling':['Cap'],'Strainer foot':['Soakaway'],'Gully frame':['Strainer foot'],'Slotted gully':['Gully frame'],
 'Lapped outlet':['Nosing'],'Outlet rivet':['Lapped outlet'],'Drain spout':['Lapped outlet'],
 'Outlet flange':['Drain spout'],'Outlet bead':['Drain spout'],'Spout patina':['Drain spout'],'Drain bore':['Drain spout'],
 'Tie hook':['Inner upright'],'Tie clasp':['Tie hook'],'Dried leaf':['Bamboo tea scoop'],
 'Tongue and groove':['Side stretcher','Apron'],'Tassel band':['Tassel cap','Cinnabar bead'],'Handle':['Cap','Handle pad','Teapot'],'Grip':['Handle'],
 'Hanger':['Side hanger'],'Bank binding':['Mooring post'],
 'Counter peg':['Apron'],'Through peg':['Panel rail'],'Tenon':['Table leg'],'Table leg':['Apron'],
 'Sluice stud':['Lock reinforcement'],'Vertical grille':['Window rail'],'Escutcheon':['Lacquer stile'],
 'Bail collar':['Escutcheon'],'Bronze bail':['Bail collar'],'Grip rivet':['Bail collar'],'Screw':['Escutcheon'],
 'Hinge strap':['Lacquer stile'],'Rivet':['Meander'],'Peened stud':['Hinge strap','Strap tip'],
 'Drift':['Nosing'],'Name plaque':['Sign block'],'Lettering':['Name plaque'],'Shop strip':['Hanging sign'],
 'Inside stand':['Lamp shelf'],'Inside shade':['Inside stand'],'Lamp shelf':['Inner wall'],
 'Inner wall':['Floor joists'],'Outer house':['Outer bank'],'House ridge':['End wall'],
 'Lamp tie':['Lamp bracket','Ceiling tie','Under eave','Lintern beam','Hanger','Lantern bracket'],
 'Exposed rafter':['Roof underdeck'],'Eave end grain':['Roof underdeck'],'Porch post':['Lotus foot'],'Lotus foot':['Column pad']
}
function joints(parts,tolerance,table=supports){
 const contacts={},detached=[]
 for(const [label,mates] of Object.entries(table)){
  const parents=parts.filter(t=>mates.includes(t.name))
  contacts[label]=0
  for(const p of parts.filter(t=>t.name===label)){
   if(parents.some(t=>touches(p,t,tolerance)))contacts[label]++
   else detached.push(p.id)
  }
 }
 return {contacts,detached}
}
function connected(parts,epsilon){
 // Sweep and prune. Process each candidate once, release tessellations
 // behind the scan line. Peak memory scales with the open slab.
 const order=parts.slice().sort((a,b)=>a.box.min.x-b.box.min.x)
 for(const p of order){p.hits=[];p.candidates=[]}
 let active=[]
 for(const p of order){
  const box=p.box.clone().expandByScalar(epsilon)
  active=active.filter(k=>k.box.max.x>=box.min.x)
  for(const k of active)if(box.intersectsBox(k.box)){
    p.candidates.push(k);k.candidates.push(p)
  }
  active.push(p)
 }
 for(const a of order){
  for(const b of a.candidates){
    if(touches(a,b,epsilon)){a.hits.push(b);b.hits.push(a)}
  }
  for(const b of a.candidates)b.candidates.splice(b.candidates.indexOf(a),1)
  a.candidates=[];a.faces=null
 }
 const roots=new Set(),groups=[]
 for(const a of order){
   if(roots.has(a))continue
   const found=new Set([a]);for(const s of found){roots.add(s);for(const e of s.hits)found.add(e)}
   groups.push([...found])
 }
 return groups.sort((a,b)=>b.length-a.length)
}
function hinges(parts){
 const pins=parts.filter(t=>t.name==='Hinge pin')
 const straps=parts.filter(t=>t.name==='Hinge strap')
 assert(pins.length===4&&straps.length===4)
 let samples=0,error=0
 for(const s of straps){
  const pivot=s.parent.getWorldTranslation()
  const angle={ShutterL:-1.18,ShutterR:.936}[s.parent.getName()]
  assert(Number.isFinite(angle))
  const pin=pins.find(p=>touches(s,p,.00048))
  assert(pin,'hinge strap is not on pin')
  const c=pin.box.getCenter(new THREE.Vector3())
  error=Math.max(error,Math.hypot(c.x-pivot[0],c.z-pivot[2]))
  for(let i=0;i<=24;i++){
   const m=new THREE.Matrix4().makeTranslation(...pivot)
    .multiply(new THREE.Matrix4().makeRotationY(angle*i/24))
    .multiply(new THREE.Matrix4().makeTranslation(...pivot.map(x=>-x)))
   const test={...s,matrix:m.clone().multiply(s.matrix),box:s.box.clone().applyMatrix4(m),faces:null}
   assert(touches(test,pin,.00048),'shutter separates from pin in motion')
   samples++
  }
 }
 // The round pin is sampled by an even polygon. Its bounding centre lies on the axis.
 assert(error<.00048,'pivot differs from shaft')
 return {samples,maxOffsetMm:error*1000}
}

// The exported ferry is authored around its moving origin. This test only
// considers stationary architecture and the shutters in their rest pose.
function planters(parts){
 const stationary=parts.filter(p=>{
   for(let parent=p.parent;parent;parent=parent.getParentNode())if(parent.getName()==='Ferry')return false
   return !p.name.startsWith('Pot dressing')&&!['Soil','Aspidistra'].includes(p.name)
 })
 const ground=['Paving stone','Interior floor','Far quay']
 const pots=stationary.filter(p=>p.name==='Glazed stoneware')
 const blades=parts.filter(p=>p.name==='Aspidistra')
 const dirt=parts.filter(p=>p.name==='Soil')
 const blocks=stationary.filter(p=>!ground.includes(p.name))
 assert.equal(pots.length,18)
 assert.equal(blades.length,pots.length)
 assert.equal(dirt.length,pots.length)
 function separated(p,others){
   return !others.some(q=>q!==p&&touches(p,q,.00048))
 }
 for(const p of pots){
   assert(separated(p,blocks),'stoneware through structure: '+p.id)
   assert(stationary.some(q=>ground.includes(q.name)&&touches(p,q,.00048)),'unsupported foot ring: '+p.id)
   assert(dirt.some(q=>touches(p,q,.00048)),'detached soil: '+p.id)
 }
 const bounds=[-18,0,18]
 let leaves=0
 for(const blade of blades){
   assert(dirt.some(q=>touches(blade,q,.00048)),'no soil beneath petioles: '+blade.id)
   const charts=[]
   let tips=0,roots=0,nt=0,nr=0
   for(const p of blade.mesh.listPrimitives()){
     const uv=p.getAttribute('TEXCOORD_0'),pos=p.getAttribute('POSITION'),keys=new Set(),d=[]
     for(let i=0;i<pos.getCount();i++){
       const [u,v]=uv.getElement(i,[])
       const y=new THREE.Vector3().fromArray(pos.getElement(i,[])).applyMatrix4(blade.matrix).y
       keys.add(Math.floor((u+.25)/2))
       if(v<.001){tips+=y;nt++}
       if(v>.999){roots+=y;nr++}
       d.push(THREE.MathUtils.smoothstep(1-v,.1,1))
     }
     assert.equal(keys.size,42,'individual leaf coordinates lost')
     leaves+=keys.size
     charts.push({pos,idx:p.getIndices(),d})
   }
   assert(nt&&nr&&tips/nt>roots/nr+.03,'leaf UVs must point from tip (0) to stem (1)')
   for(const mm of bounds){
     const test={...blade,box:blade.box.clone().expandByScalar(.018),faces:[]}
     for(const {pos,idx,d} of charts){
       const points=d.map((w,i)=>{
         const p=new THREE.Vector3().fromArray(pos.getElement(i,[])).applyMatrix4(blade.matrix)
         p.x+=w*mm/1000
         return p
       })
       const v=i=>points[idx?idx.getScalar(i):i]
       for(let i=0;i<(idx||pos).getCount();i+=3){
         const t=new THREE.Triangle(v(i),v(i+1),v(i+2))
         test.faces.push({t,b:new THREE.Box3().setFromPoints([t.a,t.b,t.c])})
       }
     }
     const clash=stationary.find(q=>touches(test,q,.00048))
     assert(!clash,blade.id+' touches '+clash?.id+' under '+mm+' mm lateral deflection')
   }
 }
 const pot=pots.find(p=>p.box.min.z>10)
 const curb=blocks.find(a=>['Coping','Coping lip'].includes(a.name)&&a.box.min.x<pot.box.min.x&&a.box.max.x>pot.box.min.x)
 const dz=curb.box.getCenter(new THREE.Vector3()).z-pot.box.getCenter(new THREE.Vector3()).z
 const move=new THREE.Vector3(0,0,dz),matrix=pot.matrix.clone()
 matrix.elements[14]+=dz
 assert(!separated({...pot,box:pot.box.clone().translate(move),matrix,faces:null},[curb]),'missing deliberate curb contact')
 const attempts=blades.reduce((s,p)=>s+p.extras.leafAttempts,0)
 const overlap=blades.reduce((s,p)=>s+p.extras.overlap,0)
 assert(attempts>=leaves&&Number.isInteger(attempts),'missing plant fit metadata')
 assert.equal(overlap,0,'leaf overlap detected by the Blender placement pass')
 return {pots:pots.length,leaves,boundsMm:bounds,tests:blades.length*bounds.length,attempts,overlap,negative:'foot ring through curb rejected'}
}

function accessFlights(parts){
  // A pier used to rise through the last treads. Test walking surfaces,
  // not only the connected component of the supporting masonry.
  const flights=[]
  const stairs=parts.filter(p=>p.name==='Access step')
  assert.equal(stairs.length,24)
  for(const sign of [-1,1]){
    const rail=stairs.filter(p=>p.extras.stair===sign).sort((p,q)=>q.box.max.y-p.box.max.y)
    assert.equal(rail.length,12)
    const pier=parts.find(p=>p.name==='Bridge pier'&&p.box.intersectsBox(rail[0].box.clone().expandByScalar(2.39))&&Math.abs(p.box.min.z-rail[0].box.min.z)<2.3)
    assert(pier)
    const top=rail.map(p=>p.box.max.y)
    const grade=sign<0?.96:.921
    const rise=(3.248-grade)/13
    for(const [k,p] of rail.entries()){
      assert(Math.abs(top[k]-p.extras.seatHeight)<.0001,'stair transform')
      assert(Math.abs(top[k]+rise*(k+1)-3.248)<.0001,'nonuniform rise')
      assert(top[k]>pier.box.max.y+.12,'pier above approach')
      if(k){
        const going=sign*(p.box.min.z-rail[k-1].box.min.z)
        assert(going>.196&&going<.264,'uneven stair')
      }
      const side=p.box.getCenter(new THREE.Vector3())
      // Independently check the clear strip between the two newel rows.
      const strip=p.box.clone()
      strip.min.x=side.x-.813;strip.max.x=side.x+.813
      strip.min.y=top[k]+.002;strip.max.y+=1.82
      strip.min.z+=.038;strip.max.z-=.038
      const blockers=parts.filter(o=>o.box.intersectsBox(strip)&&faces(o).some(v=>strip.intersectsTriangle(v.t)))
      assert(!blockers.length,'obstructed tread '+p.id+' '+blockers.map(o=>o.id).join(','))
    }
    flights.push({side:sign,grade,stripWidth:1.626,inspectedHeight:1.82,insetM:.038,steps:top.length,rise,top,pierTop:pier.box.max.y})
  }
  return flights
}

// Check the actual browser blade mesh against the transformed landing geometry.
// Box tests include completely buried blades. Triangle tests cover contact with
// irregular fittings. Horizontal shifts bracket the expected movement, but do
// not constitute a continuous swept-volume test.
function checkBlades(parts,m){
  const unpack=value=>Uint8Array.from(Buffer.from(value,'base64')).buffer
  const pos=new Float32Array(unpack(m.position)),idx=new Uint32Array(unpack(m.index))
  const matrix=new THREE.Matrix4().fromArray(m.transform)
  const points=Array.from({length:pos.length/3},(_,k)=>new THREE.Vector3().fromArray(pos,3*k).applyMatrix4(matrix))
  const steps=18,stride=(steps-1)*3+2,indices=(steps-1)*12,leaves=points.length/stride
  assert(Number.isInteger(leaves)&&leaves>0&&idx.length===leaves*indices,'broken bank plant topology')
  const strict=parts.filter(p=>p.name==='Landing pier'||p.name==='Mooring post')
  assert.equal(strict.filter(p=>p.box.min.z<5).length,16,'near bank posts or piers missing')
  const fittings=parts.filter(p=>['Mooring line','Sleeve','Post rivet','Peened rim','Brass plug','Unravelled end','Dressed lip','Drift'].includes(p.name))
  const beds=parts.filter(p=>p.name==='Nosing'),drains=parts.filter(p=>p.name==='Limestone runnel')
  assert(beds.length&&drains.length)
  const offsets=[-4,0,4]
  const problem=[],stats={steps,leaves,triangles:idx.length/3,postsAndPiers:strict.length,hardware:fittings.length,offsetsMM:offsets,minAreaMM2:Infinity,minDrainClearanceMM:Infinity,maxSeamOffsetMM:0,minBoxClearanceMM:100}
  for(let id=0;id<leaves;id++){
    const anchor=points[id*stride],candidates=beds.filter(p=>Math.abs(p.box.max.y-anchor.y-.012)<.00025&&p.box.min.x-.006<=anchor.x&&anchor.x<=p.box.max.x+.006)
    const gap=Math.min(...candidates.map(p=>Math.abs(p.box.min.z-anchor.z)))
    stats.maxSeamOffsetMM=Math.max(stats.maxSeamOffsetMM,gap*1000)
    for(const p of drains)stats.minDrainClearanceMM=Math.min(stats.minDrainClearanceMM,(Math.abs(anchor.x-(p.box.min.x+p.box.max.x)*.5)-.021)*1000)
    if(gap>.0021)problem.push([id,'outside seam',anchor.toArray()])
    for(const mm of offsets){
      const shift=new THREE.Vector3(mm*.001,0,0)
      const vertices=points.slice(id*stride,(id+1)*stride).map(p=>p.clone().add(shift))
      const box=new THREE.Box3().setFromPoints(vertices)
      const blade={box,faces:[]}
      const arr=i=>vertices[idx[i]-id*stride]
      for(let i=id*indices;i<(id+1)*indices;i+=3){
        const t=new THREE.Triangle(arr(i),arr(i+1),arr(i+2))
        stats.minAreaMM2=Math.min(stats.minAreaMM2,1e6*t.getArea())
        blade.faces.push({t,b:new THREE.Box3().setFromPoints([t.a,t.b,t.c])})
      }
      for(const p of strict){
        if(!box.intersectsBox(p.box.clone().expandByScalar(stats.minBoxClearanceMM*.001)))continue
        const hit=mm=>{
          const bound=p.box.clone().expandByScalar(mm*.001)
          return blade.faces.some(f=>bound.intersectsTriangle(f.t))
        }
        if(hit(.5))problem.push([id,p.id,mm])
        if(hit(stats.minBoxClearanceMM)){
          let lo=0,hi=stats.minBoxClearanceMM
          for(let k=0;k<16;k++){
             let mid=(lo+hi)*.5
             if(hit(mid))hi=mid
             else lo=mid
          }
          stats.minBoxClearanceMM=lo
        }
      }
      for(const p of fittings)if(touches(blade,p,.0002))problem.push([id,p.id,mm])
    }
  }
  assert(!problem.length,'landing collision '+JSON.stringify(problem.slice(0,8)))
  assert(stats.minDrainClearanceMM>4&&stats.minAreaMM2>.0001,'invalid bank plant')
  return stats
}

// Cross-check the trees in the running browser against the exported
// building. Keep true foliage indices, so the test follows this camera's
// active LOD. Offsets deliberately cover more than normal light wind.
// Each pendant has one root vertex on the axis of every three-sided
// ring except the fixed anchor. Nodes share the same normalised byte
// with the branch. Evaluate the field at the actual float positions.
// This CPU check complements the moving colour and shadow captures.
export function checkShoots(meshes,trees){
 const decode=(str,Type)=>new Type(Uint8Array.from(Buffer.from(str,'base64')).buffer)
 const wind=(p,w,t)=>.014*w/255*Math.sin(.956*t+p[0]*1.35+p[2]*.876-.416*p[1])
 const probe=[0,1.51,3.211,4.43,6.65,13,14.37,15.5,16.56]
 const rows=[]
 for(const [tree,definition]of trees.entries()){
   if(definition[4]!==1)continue
   const bark=meshes[2*tree],leaves=meshes[2*tree+1]
   assert(bark.name==='Bark'&&leaves.name==='Willow foliage'&&bark.twig&&leaves.twig,'missing willow data')
   assert.deepEqual(bark.transform,leaves.transform,'independent shoot transform')
   const read=m=>{
     const pos=decode(m.position,Float32Array),w=decode(m.twig,Uint8Array),uv=decode(m.uv,Float32Array)
     const used=new Set(decode(m.index,Uint32Array))
     assert(pos.length===3*w.length&&uv.length===2*w.length,'missing wind weights')
     return {w,uv,p:i=>pos.subarray(i*3,i*3+3),used}
   }
   const b=read(bark),l=read(leaves)
   const spacing=.0001,key=(x,y,z)=>[Math.round(x/spacing),Math.round(y/spacing),Math.round(z/spacing)].join('/')
   const cells=new Map()
   let rings=0,matched=0,longest=0,rest=0,max=0,radius=Infinity
   for(let i=0;i<b.w.length;i++){
      const weight=b.w[i]
      if(!weight)continue
      const ring=[i,i+1,i+2].map(k=>{
         assert(b.w[k]===weight&&b.used.has(k),'broken shoot ring')
         return b.p(k)
      })
      const center=[0,1,2].map(j=>ring.reduce((s,v)=>s+v[j],0)/3)
      radius=Math.min(radius,...ring.map(p=>Math.hypot(...center.map((v,k)=>v-p[k]))))
      const cell=key(...center)
      if(!cells.has(cell))cells.set(cell,[])
      cells.get(cell).push({center,ring,weight,used:false})
      rings++;i+=2
   }
   for(let i=0;i<l.w.length;i++){
      if(!l.w[i]||l.uv[2*i+1]!==0||l.uv[2*i]!==.5)continue
      assert(l.used.has(i),'unreferenced petiole')
      const p=l.p(i)
      const seek=([x,y,z])=>{
         for(const u of [0,spacing,-spacing])for(const v of [0,spacing,-spacing])for(const s of [0,spacing,-spacing]){
            const list=cells.get(key(x+u,y+v,z+s))
            if(!list)continue
            const d=list.find(q=>!q.used&&Math.hypot(...q.center.map((x,k)=>x-p[k]))<.000008)
            if(d)return d
         }
      }
      const q=seek(p)
      assert(q&&l.w[i]===q.weight,'detached willow leaf '+tree+'/'+i)
      matched++;q.used=true
      const [x,y,z]=q.center.map((v,j)=>p[j]-v)
      rest=Math.max(rest,Math.hypot(x,y,z))
      for(const t of probe){
         const a=wind(p,q.weight,t),b=q.ring.reduce((a,r)=>a+wind(r,q.weight,t),0)/3
         longest=Math.max(longest,Math.abs(a));max=Math.max(max,Math.hypot(x+a-b,y,z))
      }
   }
   assert(rings>0&&matched===rings,'canopy node count '+tree+' '+matched+'/'+rings)
   assert(max<.00001&&max<radius*.02,'branch attachment under full wind')
   rows.push({tree,rings,matched,restMaximumMM:rest*1000,peakOffsetMM:max*1000,peakExcursionMM:longest*1000,minimumRadiusMM:radius*1000})
 }
 return {rows,probeSeconds:probe,wind:1,unit:'mm',method:'active LOD, centre of each moving ring versus blade base, wind field evaluated on exported browser buffers'}
}
export async function gardenCheck(glb,meshes,trees){
  const count=trees.length
  const parts=shellParts(await makeIO().read(glb))
  const ground=new Set(['Near continuation','Quay extension','Embankment','Far quay','Tree curb','Root grass','Tree well','Coping lip','Coping tail','Coping'])
  const architecture=parts.filter(p=>!ground.has(p.name))
  const result=[]
  const unpack=data=>Uint8Array.from(Buffer.from(data,'base64')).buffer
  const fern=meshes.filter(m=>m.name==='Stone fern')
  assert.equal(fern.length,1)
  const blades=checkBlades(parts,fern[0])
  meshes=meshes.filter(m=>m.name!=='Stone fern')
  assert.equal(meshes.filter(m=>m.name==='Bark').length,count)
  assert.equal(meshes.filter(m=>m.name==='Willow foliage').length,count)
  for(const [i,m]of meshes.entries()){
    const pos=new Float32Array(unpack(m.position)),idx=new Uint32Array(unpack(m.index))
    const branch=m.name==='Bark',tree=Math.floor(i/2)
    assert.equal(i%2===0,branch)
    const offsets=branch?[0]:[-24,0,24]
    const matrix=new THREE.Matrix4().fromArray(m.transform)
    const points=Array.from({length:pos.length/3},(_,k)=>new THREE.Vector3().fromArray(pos,3*k).applyMatrix4(matrix))
    // Mean of the first ring, centred on the tree instead of its flared bark.
    const origin=points.slice(0,16).reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/16)
    const bed=branch?parts.find(p=>p.name==='Tree well'&&p.box.containsPoint(new THREE.Vector3(origin.x,p.box.max.y-.012,origin.z))):null
    if(branch)assert(bed,'missing tree seat '+tree)
    assert(idx.length>0&&idx.length%3===0)
    let seated=false
    for(const mm of offsets){
      const n=2048*3,step=new THREE.Vector3(mm/1000,0,0)
      for(let k=0;k<idx.length;k+=n){
        const block={faces:[],box:new THREE.Box3()}
        for(let j=k;j<Math.min(idx.length,k+n);j+=3){
          const v=a=>points[idx[j+a]].clone().add(step)
          const t=new THREE.Triangle(v(0),v(1),v(2))
          const b=new THREE.Box3().setFromPoints([t.a,t.b,t.c])
          block.faces.push({t,b});block.box.union(b)
        }
        if(bed&&!seated)seated=touches(block,bed,.00048)
        for(const p of architecture){
          if(!block.box.clone().expandByScalar(.00048).intersectsBox(p.box))continue
          assert(!touches(block,p,.00048),'tree '+tree+' '+m.name+' versus '+p.id+' at '+mm+' mm')
        }
      }
    }
    if(branch)assert(seated,'floating tree '+tree)
    result.push({tree,mesh:m.name,triangles:idx.length/3,offsets,bed:bed?.id})
  }
  return {count,blades,shoots:checkShoots(meshes,trees),fallen:parts.filter(p=>p.name==='Drift').length,toleranceMM:.48,reference:'posed browser geometry, full opaque branch assembly, active leaf LOD, architecture at rest, rigid horizontal leaf offsets, soil and curb excluded from exclusion test',result}
}

// The awning is a small controlled specimen for end-grain projection.
// Verify the physical UV pitch on both end faces, the mip gutter, and
// continuous support against the underside of the roof, before and after
// packing. The face tree is triangulated, so compare each individual edge.
function timberEnds(parts){
 const rafters=parts.filter(t=>t.name==='Exposed rafter'),cells=new Set()
 let edges=0,minBorder=Infinity,maxError=0,faces=0
 for(const p of rafters){
   const primitive=p.mesh.listPrimitives().find(m=>m.getMaterial()?.getName()==='Heartwood')
   assert(primitive,p.id+' has no cut surface')
   const finish=primitive.getMaterial()
   assert(finish.getBaseColorTexture()&&finish.getNormalTexture()&&primitive.getAttribute('TANGENT'))
   const pos=primitive.getAttribute('POSITION'),uv=primitive.getAttribute('TEXCOORD_0'),index=primitive.getIndices()
   const length=(index||pos).getCount(),point=i=>index?index.getScalar(i):i
   const v=i=>new THREE.Vector3().fromArray(pos.getElement(point(i),[])).applyMatrix4(p.matrix)
   const u=i=>new THREE.Vector2().fromArray(uv.getElement(point(i),[]))
   const sections=new Set()
   for(let i=0;i<length;i+=3){
     const tri=[u(i),u(i+1),u(i+2)],world=[v(i),v(i+1),v(i+2)]
     const cell=tri.map(q=>Math.floor(2*q.x)+2*Math.floor(2*q.y))
     assert(cell[0]===cell[1]&&cell[0]===cell[2]&&cell[0]>=0&&cell[0]<=3,p.id+' spans atlas cells')
     cells.add(cell[0])
     sections.add(Math.round(world[0].z*1000))
     for(let k=0;k<3;k++){
       for(const a of tri[k].toArray()){
         assert(a>0&&a<1)
         minBorder=Math.min(minBorder,Math.abs(a-Math.round(2*a)/2)*768)
       }
       const pitch=tri[k].distanceTo(tri[(k+1)%3])*.320
       const metric=world[k].distanceTo(world[(k+1)%3])
       maxError=Math.max(maxError,Math.abs(pitch-metric))
       edges++
     }
   }
   assert.equal(sections.size,2,p.id+' must have both cross-sections')
   faces+=sections.size
 }
 assert.equal(rafters.length,37)
 assert(minBorder>18&&maxError<.00001&&cells.size===4,'texture coordinates on the rafter ends')
 return {rafters:rafters.length,faces,edges,atlas:768,cells:cells.size,minBorderPixels:minBorder,maximumEdgeErrorMM:maxError*1000}
}
// Check the two manufactured layouts in both exported meshes. Linked
// modifiers in Blender can preserve the topology while silently throwing
// away the cloth pattern. Measure distinct UV columns and rows as well as
// range. A single torn triangle must not be hidden in an average.
function patterns(parts){
 const result={}
 const sheets=parts.filter(v=>v.name==='Curtain'||v.name==='Bamboo awning')
 assert.equal(sheets.length,4)
 for(const part of sheets){
   const curtain=part.name==='Curtain'
   const axis=[new Set(),new Set()],lo=[Infinity,Infinity],hi=[-Infinity,-Infinity]
   const size=curtain?[112,64]:[14,32]
   const p=part.mesh.listPrimitives()[0],uv=p.getAttribute('TEXCOORD_0'),ix=p.getIndices()
   const count=ix?ix.getCount():uv.getCount()
   assert(part.extras.patternUV&&part.mesh.listPrimitives().length===1)
   assert.equal(count,12*(size[0]*size[1]+size[0]+size[1]))
   const points=Array.from({length:uv.getCount()},(_,k)=>uv.getElement(k,[]))
   for(const row of points)for(let a=0;a<2;a++){
     lo[a]=Math.min(lo[a],row[a]);hi[a]=Math.max(hi[a],row[a])
     axis[a].add(Math.round(row[a]*1e6))
   }
   const pt=i=>points[ix?ix.getScalar(i):i]
   let areaMin=Infinity,over=0,totalArea=0
   for(let i=0;i<count;i+=3){
      const [x,y]=pt(i),[u,v]=pt(i+1),[s,t]=pt(i+2)
      const area=Math.abs((u-x)*(t-y)-(s-x)*(v-y))*.5
      areaMin=Math.min(areaMin,area);totalArea+=area
      if(area<1e-12)over++
   }
   const span=hi.map((v,i)=>v-lo[i])
   const expected=curtain?[1,1]:[1.483*2.52,6.118]
   assert(span.every((v,i)=>Math.abs(v-expected[i])<.00001),part.id+' UV span '+span)
   assert(lo[1]>(curtain?-.000001:-5.119)&&hi[1]<=1.000001,part.id+' vertical domain')
   assert.equal(over,0,part.id+' collapsed pattern triangle')
   const columns=axis.map(v=>v.size)
   assert(columns.every((v,i)=>v>=size[i]+1))
   assert(totalArea>=expected[0]*expected[1]*2)
   result[part.id]={lo,hi,span,expected,columns,triangles:count/3,areaMin,totalArea,collapsed:over}
 }
 return result
}

// A connected prop can still penetrate its neighbour. Inspect real world
// vertices after export, without accepting a rotated local bounding box
// as proof. Topology is welded at the original 32-bit tuple (no epsilon).
function boundVolumes(parts,verify=true){
 const pick=name=>parts.filter(o=>o.name===name)
 const pointSet=o=>faces(o).flatMap(({t})=>[t.a,t.b,t.c])
 const shape=o=>new THREE.Box3().setFromPoints(pointSet(o))
 const books=pick('Ledger').sort((a,b)=>a.box.min.y-b.box.min.y)
 assert.equal(books.length,3,'three bound books')
 const board=pick('Tongue and groove').filter(p=>p.box.clone().expandByScalar(.002).intersectsBox(books[0].box))
 assert.equal(board.length,3,'counter slats')
 const base=shape(board[0]),counter=board.slice(1).reduce((b,p)=>b.union(shape(p)),base)
 const tray=pick('Tea boat').find(o=>o.box.intersectsBox(counter.clone().expandByScalar(.002)))
 assert(tray,'tea tray is missing from the counter')
 const pieces=[tray,...pick('Lip').filter(o=>o.box.intersectsBox(tray.box))]
 const edge=Math.max(...pieces.map(p=>shape(p).max.x))
 const mm=n=>+(n*1000).toFixed(4)
 function topology(o){
   const keys=new Map(),edges=new Map(),adj=new Map()
   const vertex=p=>{
     const key=[p.x,p.y,p.z].join('/')
     if(!keys.has(key)){keys.set(key,keys.size);adj.set(keys.size-1,new Set())}
     return keys.get(key)
   }
   function edge(a,b){
     const key=a<b?a+'/'+b:b+'/'+a
     let row=edges.get(key)||[0,0];row[0]++;row[1]+=a<b?1:-1;edges.set(key,row)
     adj.get(a).add(b);adj.get(b).add(a)
   }
   for(const {t} of faces(o)){
     const a=vertex(t.a),b=vertex(t.b),c=vertex(t.c)
     assert(t.getArea()>0,'collapsed binding face')
     edge(a,b);edge(b,c);edge(c,a)
   }
   const visit=new Set([0])
   for(const i of visit)for(const j of adj.get(i))visit.add(j)
   // For a connected orientable closed surface, one handle per bore.
   const closed=visit.size===keys.size&&[...edges.values()].every(([n,d])=>n===2&&!d)
   const chi=keys.size-edges.size+faces(o).length
   return {closed,vertices:keys.size,edges:edges.size,faces:faces(o).length,genus:closed?(2-chi)/2:null}
 }
 const data=books.map((o,k)=>{
    const stitches=pick('Stitch').filter(t=>o.parent?t.parent===o.parent:!t.parent&&Math.abs(t.box.getCenter(new THREE.Vector3()).y-o.box.max.y)<.002)
    const body=shape(o),all=stitches.reduce((box,t)=>box.union(shape(t)),body.clone())
    const supporting=k?[books[k-1]]:board
    const supportHeight=k?shape(books[k-1]).max.y:counter.max.y
    const rays=[-109,-36,37,110].map(z=>new THREE.Ray(
      new THREE.Vector3(.0745,.05,z*.001),new THREE.Vector3(0,-1,0)).applyMatrix4(o.matrix))
    const hit=new THREE.Vector3()
    const open=rays.filter(r=>!faces(o).some(({t})=>r.intersectTriangle(t.a,t.b,t.c,false,hit))).length
    const item={open,name:o.id,...topology(o),pieces:stitches.length,attached:stitches.filter(t=>touches(o,t,.00006)).length,
       support:!!supporting.find(p=>touches(o,p,.00006)),gapMM:mm(body.min.y-supportHeight),
       trayMM:mm(all.min.x-edge),outsideMM:mm(counter.max.x-all.max.x),
       crossings:pieces.filter(p=>touches(p,o,0)).map(p=>p.id),
       marginMM:mm(Math.min(all.min.y-body.min.y,body.max.y-all.max.y))}
    if(verify){
       assert(item.closed&&item.genus===4&&item.open===4&&o.extras.bindingHoles===4,'four through-holes per book')
       assert(item.pieces===9&&item.attached===9,'threads must sit on their own binding')
       assert(item.crossings.length===0&&item.trayMM>0&&item.outsideMM>0,'register collides with the tea tray or leaves the counter')
       assert(item.support&&Math.abs(item.gapMM)<.06&&item.marginMM>=-.06,'seating or thread protrusion')
    }
    return item
 })
 const trayGapMM=mm(shape(tray).min.y-counter.max.y)
 if(verify){
    assert.equal(pieces.length,5)
   const top=books[2],shift=new THREE.Vector3(-(data[2].trayMM+14)*.001,0,0)
   const moved={...top,faces:null,box:top.box.clone().translate(shift),matrix:top.matrix.clone().premultiply(new THREE.Matrix4().makeTranslation(shift.x,0,0))}
   assert(pieces.some(p=>touches(p,moved,0)),'shifted book should intersect the tray')
    assert(board.some(p=>touches(tray,p,.00006))&&Math.abs(trayGapMM)<.06,'tray not resting on the counter')
 }
 return {trayGapMM,edgeMM:mm(edge),toleranceMM:.06,books:data}
}

// The outside of each shaft, shoe and band must unwrap continuously in
// azimuth and along the meridian. Check the actual corner attributes after
// export, excluding hidden flat caps and allowing a single turn at the join.
// On the closed copper profile the return across the buried inside edge may
// jump in V. The U period and all triangle derivatives must still agree.
function postSections(parts,verify=true){
 const reports={},turn=x=>x-Math.round(x)
 for(const [kind,expected] of [['Porch post',6],['Lotus foot',6],['Copper band',24]]){
  const items=parts.filter(p=>p.name===kind),ring=kind==='Copper band'
  const result=reports[kind]={count:items.length,sideTriangles:0,radialSegments:[],profileRows:[],maxChordErrorMm:0,discontinuities:0,maxOffset:0,maxGradientError:0}
  for(const part of items){
    const {turnSpan:span,radialSegments,profileRows}=part.extras
    const seen=new Map(),angles=new Set(),positive=new Set()
    let side=0,radius=0
    for(const prim of part.mesh.listPrimitives()){
       const xyz=prim.getAttribute('POSITION'),tex=prim.getAttribute('TEXCOORD_0'),idx=prim.getIndices()
       const row=Array.from({length:xyz.getCount()},(_,j)=>{
          const [x,y,z]=xyz.getElement(j,[]),[u,v]=tex.getElement(j,[])
          const r=Math.hypot(x,z),a=Math.atan2(z,x)/(2*Math.PI)
          return {key:[x,y,z].join(','),y,a,r,u,v}
       })
       const lo=xyz.getMin([])[1],hi=xyz.getMax([])[1]
       for(let j=0;j<(idx??xyz).getCount();j+=3){
         const vs=[0,1,2].map(k=>row[idx?idx.getScalar(j+k):j+k])
         if(!ring&&[lo,hi].some(h=>vs.every(p=>Math.abs(h-p.y)<1e-7)))continue
         side++
         for(const [i,p] of vs.entries()){
            const q=vs[(i+1)%3],other=seen.get(p.key)
            angles.add(Math.abs(p.a)<1e-7?0:(p.a+1)%1)
            if(Math.abs(p.a)<1e-7)positive.add(p.key)
            radius=Math.max(radius,p.r)
            if(!other)seen.set(p.key,{u:p.u,v:p.v,gap:0})
            else other.gap=Math.max(other.gap,Math.abs(turn(p.u-other.u)),ring?0:Math.abs(turn(p.v-other.v)))
            const du=Math.abs(p.u-q.u+turn(p.a-q.a))
            const dv=span?Math.abs(Math.abs(p.v-q.v)-Math.hypot(p.r-q.r,p.y-q.y)/span):0
            result.maxGradientError=Math.max(result.maxGradientError,du,dv)
         }
       }
    }
    const rays=[...angles].sort((a,b)=>a-b).filter((a,i,v)=>!i||a-v[i-1]>1e-6)
    const n=rays.length,m=positive.size
    if(!result.radialSegments.includes(n))result.radialSegments.push(n)
    if(!result.profileRows.includes(m))result.profileRows.push(m)
    result.sideTriangles+=side
    for(const {gap} of seen.values()){
       result.maxOffset=Math.max(result.maxOffset,gap)
       if(gap>1e-5)result.discontinuities++
    }
    result.maxChordErrorMm=Math.max(result.maxChordErrorMm,radius*(1-Math.cos(Math.PI/n))*1000)
    if(verify){
       assert(span>0&&n>3&&m>=2,'missing section data '+part.id)
       assert.equal(radialSegments,n,part.id)
       assert(rays.every((a,i)=>Math.abs(a-i/n)<1e-6),'irregular rim '+part.id)
       assert.equal(profileRows,m,part.id)
       assert.equal(side,2*n*(m-(ring?0:1)),part.id)
       assert.equal(seen.size,n*m,part.id)
    }
  }
  if(verify){
    assert.equal(result.count,expected,kind)
    assert.equal(result.discontinuities,0,'texture jump on '+kind)
    assert(result.maxChordErrorMm<.2&&result.maxGradientError<1e-5,'coarse rim or skewed UV on '+kind)
  }
  for(const k of ['maxChordErrorMm','maxOffset','maxGradientError'])result[k]=+result[k].toPrecision(6)
 }
 return reports
}

function checkPostSections(parts){
 const result=postSections(parts)
 const p=parts.find(p=>p.name==='Porch post')
 const uv=p.mesh.listPrimitives()[0].getAttribute('TEXCOORD_0').getArray()
 const before=uv.slice()
 try{
    // Reintroduce a cropped circumference on a single post, in memory.
    for(let i=0;i<uv.length;i+=2)uv[i]*=.45
    assert.throws(()=>postSections(parts),/texture jump on Porch post/)
 }finally{uv.set(before)}
 return {sections:result,negative:'cropped turn rejected'}
}

// Walk the actual side chart on the overhanging corbels. Every turn of
// the bevel has two edges at the hidden join. The cheek caps meet the
// chart only at the outermost pair of rings. Check geometric closure
// separately, including every pin, so a coincident box cannot seat a rail.
function bracketSections(parts,strict=true){
 const list=name=>parts.filter(p=>p.name===name)
 const result={arms:0,rails:0,pins:0,studs:0,sideTriangles:0,closed:0,negativeFaces:0}
 const labels={'Bracket arm':'arms','Carved rail':'rails','Knee pin':'pins','Knee rivet':'studs'}
 const items=parts.filter(p=>Object.hasOwn(labels,p.name))
 for(const part of items){
    result[labels[part.name]]++
    const {filletStations:n,filletRings:m}=part.extras
    const seen=new Map(),welded=new Map(),edges=new Map()
    let count=0,tris=0,negative=0
    for(const p of part.mesh.listPrimitives()){
       const pos=p.getAttribute('POSITION'),uv=p.getAttribute('TEXCOORD_0'),index=p.getIndices(),normal=p.getAttribute('NORMAL')
       const low=pos.getMin([])[2],high=pos.getMax([])[2]
       const vs=Array.from({length:pos.getCount()},(_,i)=>{
          const xyz=pos.getElement(i,[]),key=xyz.join(',')
          if(!welded.has(key))welded.set(key,welded.size)
          return {v:new THREE.Vector3(...xyz),n:new THREE.Vector3(...normal.getElement(i,[])),u:uv.getElement(i,[]),id:welded.get(key)}
       })
       for(let k=0;k<(index||pos).getCount();k+=3){
          const tri=[0,1,2].map(j=>vs[index?index.getScalar(k+j):k+j])
          const t=new THREE.Triangle(...tri.map(p=>p.v))
          const nn=t.getNormal(new THREE.Vector3())
          if(!t.getArea()||n&&tri.reduce((s,p)=>s+nn.dot(p.n),0)<=0)negative++
          tris++
          const side=n&&![low,high].some(z=>tri.every(p=>Math.abs(p.v.z-z)<1e-7))
          if(side)count++
          for(const [i,p] of tri.entries()){
             const a=p.id,b=tri[(i+1)%3].id
             const key=a<b?a+'-'+b:b+'-'+a
             const e=edges.get(key)||[0,0]
             edges.set(key,[e[0]+1,e[1]+(a<b?1:-1)])
             if(!side)continue
             const s=seen.get(a)||new Set()
             s.add(p.u.join(','))
             seen.set(a,s)
          }
       }
    }
    if(strict){
       assert.equal(negative,0,'inverted faces on '+part.id)
       assert.equal(welded.size-edges.size+tris,2,'open shell '+part.id)
       assert([...edges.values()].every(([k,s])=>k===2&&!s),'unpaired edge '+part.id)
    }
    const seams=[...seen.values()].filter(s=>s.size>1)
    if(part.name==='Bracket arm'||part.name==='Carved rail'){
       if(strict){
         assert(n>=48&&m>=8,'missing moulded profile on '+part.id)
         assert.equal(seen.size,n*m,part.id)
         assert.equal(count,2*n*(m-1),part.id)
         assert.equal(seams.length,m,'multiple chart seams on '+part.id)
         assert(seams.every(s=>s.size===2),'overlapping edge coordinates on '+part.id)
       }
       result.sideTriangles+=count
    }
    result.negativeFaces+=negative
    if(welded.size-edges.size+tris===2&&[...edges.values()].every(([k,s])=>k===2&&!s))result.closed++
    if(!strict&&negative)console.log(part.id,negative)
 }
 if(strict){
    assert.equal(result.arms,12)
    assert.equal(result.rails,24)
    assert.equal(result.pins,24)
    assert.equal(result.studs,48)
    for(const p of list('Bracket arm'))for(const other of ['Porch post','Lintel']){
       assert(list(other).some(q=>touches(p,q,.00048)),p.id+' lost bearing against '+other)
    }
 }
 return result
}


// Measure the stone itself after export. End caps, sloping floors and grate
// seats are hidden at a distance. Neither a material tag nor a recipe width
// establishes a clear channel in the runtime geometry.
function measureQuay(parts,strict=true){
 const byName=n=>parts.filter(p=>p.name===n)
 const x=p=>(p.box.min.x+p.box.max.x)*.5
 const z=p=>(p.box.min.z+p.box.max.z)*.5
 const toMM=t=>Math.round(t*1e6)/1e3
 const ordered=list=>list.sort((a,b)=>x(a)-x(b))
 const grates=ordered(byName('Soakaway'))
 assert.equal(grates.length,6)
 const channels=grates.map(x),courses=[],slivers=[],recesses=[],gaps=[],bearings=[],cuts=[],falls=[]
 for(let row=-1;row<6;row++){
    const slabs=ordered(row<0?byName('Paving stone').filter(p=>p.box.max.z>1.7):byName('Nosing').filter(p=>p.extras.step===row))
    assert(slabs.length>=9)
    const widths=slabs.map(p=>toMM(p.box.max.x-p.box.min.x))
    const joints=[],slots=[]
    for(const [i,p] of slabs.entries()){
      if(widths[i]<275)slivers.push(p.id)
      if(i===0)continue
      const a=slabs[i-1].box.max.x,b=p.box.min.x,mid=(a+b)*.5
      const width=toMM(b-a),axis=channels.find(q=>q>a&&q<b)
      if(axis!==undefined){
         slots.push(width)
         cuts.push({row,axisMM:toMM(axis),errorMM:toMM(mid-axis),widthMM:width})
      }else{
         gaps.push(width)
         joints.push(mid)
      }
    }
    assert.equal(slots.length,channels.length,'drain missed a course')
    const prev=courses.at(-1)
    const lap=prev?Math.min(...joints.flatMap(v=>prev.joints.map(q=>Math.abs(q-v)))):null
    courses.push({row,count:slabs.length,shortestMM:Math.min(...widths),joints,lapMM:lap===null?null:toMM(lap)})
 }
 const maxErrorMM=Math.max(...cuts.map(v=>Math.abs(v.errorMM)))
 const badSlots=cuts.filter(v=>Math.abs(v.widthMM-42)>.01||Math.abs(v.errorMM)>.01)
 if(strict){
   assert.equal(slivers.length,0,'masonry offcuts in quay '+slivers.join(', '))
   assert.equal(badSlots.length,0,'irregular drain '+JSON.stringify(badSlots))
   assert(gaps.every(g=>Math.abs(g-8)<.01),'open mortar joint')
   assert(Math.min(...courses.map(v=>v.shortestMM))>=287.99,'too narrow a landing stone')
 }
 const floors=byName('Limestone runnel'),cheeks=byName('Damp backing')
 const lips=byName('Dressed lip'),outlets=byName('Lapped outlet')
 const facesAt=p=>faces(p).flatMap(({t})=>[t.a,t.b,t.c])
 function support(p,items){
   const count=items.filter(t=>touches(p,t,.00048)).length
   if(!count)bearings.push(p.id)
   return count
 }
 for(const g of grates){
    const group=items=>items.filter(p=>Math.abs(x(p)-x(g))<.035).sort((a,b)=>z(a)-z(b))
    const floor=group(floors),back=group(cheeks)
    assert.equal(floor.length,6,'missing chute')
    assert.equal(back.length,6)
    for(let i=0;i<6;i++){
       const p=floor[i],q=back[i]
       support(q,[p]);support(q,[i?floor[i-1]:g])
       const stones=byName('Nosing').filter(o=>o.extras.step===i)
       if(support(p,stones)===1)bearings.push(p.id+' lacks second foot')
       if(strict){
         const v=facesAt(p)
         const line=v.filter(a=>Math.abs(a.x-x(g))<.0002)
         const top=points=>Math.max(...points.map(a=>a.y))
         const ledges=v.filter(u=>Math.abs(Math.abs(u.x-x(g))-.019)<.0002)
         function height(points,station){
            const h=top(points.filter(a=>Math.abs(a.z-station)<.0002))
            assert(Number.isFinite(h),'channel section missing')
            return h
         }
         const hi=height(line,p.box.min.z),lo=height(line,p.box.max.z)
         recesses.push(toMM(height(ledges,p.box.min.z)-hi))
         falls.push(toMM(hi-lo))
       }
    }
    for(const p of group(lips))support(p,floor)
    for(const p of group(outlets)){
       const seats=support(p,byName('Nosing').filter(o=>o.extras.step===4))
       if(seats===1)bearings.push(p.id+' single seat')
    }
 }
 if(strict){
   assert.equal(floors.length,36)
   assert.equal(cheeks.length,36)
   assert.equal(lips.length,60)
   assert.equal(outlets.length,6)
   assert.equal(bearings.length,0,'unsupported channels '+bearings)
   assert(recesses.every(v=>v>=8.9&&v<=11.6),'section depth')
   assert(falls.every(v=>v>10&&v<15),'insufficient fall at lip')
 }
 const range=a=>a.length?[Math.min(...a),Math.max(...a)]:null
 return {courses:courses.map(({joints,...summary})=>summary),slabs:courses.reduce((n,s)=>n+s.count,0),
    shortestMM:Math.min(...courses.map(v=>v.shortestMM)),slivers,bearings,
    slots:cuts.length,badSlots,maxErrorMM,widthMM:range(cuts.map(v=>v.widthMM)),
    joints:gaps.length,gapMM:range(gaps),recessMM:range(recesses),dropMM:range(falls),
    channels:floors.length,backs:cheeks.length,lips:lips.length,outlets:outlets.length}
}


// Real near-field litter. Weld only identical positions split for UVs
// and normals. Trace both sides of the surface and check the bearing panel.
function fallenLeaves(parts,strict=true){
 const items=parts.filter(p=>p.name==='Drift')
 const adjacent=parts.filter(p=>['Landing pier','Mooring post','Dressed lip','Mooring line','Lapped outlet','Slotted gully','Limestone runnel'].includes(p.name))
 const slabs=parts.filter(p=>p.name==='Nosing')
 const check={leaves:items.length,unseated:[],collisions:[],closed:0,triangles:0,lowMM:Infinity,highMM:-Infinity,minAreaMM2:Infinity,finishes:{}}
 for(const [i,p] of items.entries()){
    const edges=new Map(),vertices=new Set()
    const name=p.mesh.listPrimitives()[0].getMaterial().getName()
    check.finishes[name]=(check.finishes[name]||0)+1
    for(const {t} of faces(p)){
      check.minAreaMM2=Math.min(check.minAreaMM2,t.getArea()*1e6)
      check.triangles++
      const abc=[t.a,t.b,t.c].map(v=>v.toArray().join(' '))
      for(let k=0;k<3;k++){
        const a=abc[k],b=abc[(k+1)%3]
        vertices.add(a)
        const id=a<b?a+'='+b:b+'='+a
        const e=edges.get(id)||[0,0]
        e[0]++
        e[1]+=a<b?1:-1
        edges.set(id,e)
      }
    }
    if(vertices.size-edges.size+faces(p).length===2&&[...edges.values()].every(([n,d])=>n===2&&!d))check.closed++
    const support=slabs.filter(t=>touches(p,t,.00048))
    if(support.length!==1)check.unseated.push(p.id)
    if(support.length){
      const mm=(p.box.min.y-support[0].box.max.y)*1000
      check.lowMM=Math.min(check.lowMM,mm)
      check.highMM=Math.max(check.highMM,mm)
    }
    for(const q of [...items.slice(0,i),...adjacent])if(touches(p,q,.0002))check.collisions.push([p.id,q.id])
 }
 if(strict){
   assert(items.length>0)
   assert.equal(check.closed,items.length,'open leaf')
   assert.equal(check.triangles,items.length*108)
   assert(check.minAreaMM2>.0001&&check.lowMM>=-.01&&check.highMM<=.2,'invalid section')
   assert.deepEqual(check.unseated,[],'missing stone contact')
   assert.deepEqual(check.collisions,[],'intersecting leaves or hardware')
 }
 return check
}

export async function contactCheck(glb){
 const parts=shellParts(await makeIO().read(glb))
 const checked=joints(parts,.00048)
 const islands=connected(parts,.001)
 const loose=islands.slice(1).map(g=>g.slice(0,3).map(p=>p.id))
 const summary={meshes:parts.length,components:islands.length,contactToleranceMm:.48,graphToleranceMm:1,loose,...checked}
 if(loose.length||checked.detached.length)console.log(JSON.stringify(summary))
 assert.equal(islands.length,1,'disconnected rest-pose geometry in the quay fixture')
 assert.equal(checked.detached.length,0,'a fitting has lost its intended mount')
 assert(Object.values(checked.contacts).every(n=>n>0),'missing fitting')
 const peg=parts.find(p=>p.name==='Counter peg')
 const shifted=peg.matrix.clone()
 shifted.elements[13]-=.26
 const offset=new THREE.Vector3(0,-.26,0)
 const moved={...peg,box:peg.box.clone().translate(offset),matrix:shifted,faces:null}
 assert(!parts.some(p=>p.name==='Apron'&&touches(moved,p,.00048)))
 const litter=fallenLeaves(parts)
 const drainage=measureQuay(parts)
 const leaf=parts.find(p=>p.name==='Drift'),gutter=parts.find(p=>p.name==='Limestone runnel')
 assert(leaf&&gutter)
 assert.throws(()=>fallenLeaves([...parts,leaf]),/intersecting leaves/)
 assert.throws(()=>measureQuay(parts.filter(p=>p!==gutter)),/missing chute/)
 const stone=parts.find(p=>p.name==='Nosing')
 const trimmed={...stone,box:stone.box.clone()}
 trimmed.box.max.x-=.022
 assert.throws(()=>measureQuay(parts.map(p=>p===stone?trimmed:p)),/mortar joint|irregular drain|too narrow|masonry offcuts/)
 return {...summary,drainage,litter,refused:['duplicate leaf','missing chute','short stone'],brackets:bracketSections(parts),columns:checkPostSections(parts),books:boundVolumes(parts),patterns:patterns(parts),ends:timberEnds(parts),access:accessFlights(parts),plants:planters(parts),hinges:hinges(parts),negative:'unseated peg rejected'}
}

const fixtureMates={
 rain:{
  'bench leg':['bench bracket'],'bench bracket':['slab'],'seat slat':['seat base'],
  'seat washer':['seat slat'],'coach bolt':['seat washer'],'back slat':['stud'],
  'seat isolator':['backrest'],'stud':['back slat'],'glass clip':['side'],'glass gasket':['side'],
  'drain crossbar':['drain lip'],'tire':['slab'],'sidewall':['tire'],'spoke':['rim'],'crank':['crank spindle'],
  'tread':['pedal shaft'],'chainring':['spider'],'chain':['chainring'],'fork':['spindle'],
  'spider':['crank spindle','spindle'],'pedal shaft':['crank'],'handgrip':['handlebars']
 },
 lamp:{
  'fluted standard':['floor'],'bracket':['fluted standard'],'column inlay':['fluted standard'],
  'baluster':['balustrade'],'globe plinth':['floor'],'satellite':['meridian'],
  'pointer':['loop'],'dial':['loop'],'star line':['rising star'],'stone setting':['rising star']
 }
}
export async function fixtureCheck(glb,style){
 assert(Object.hasOwn(fixtureMates,style))
 const parts=shellParts(await makeIO().read(glb))
 const checked=joints(parts,.00048,fixtureMates[style])
 const groups=connected(parts,.001)
 if(style==='rain'){
   const feet=parts.filter(p=>p.name==='spacer')
   const hardware=parts.filter(p=>['seat washer','coach bolt'].includes(p.name))
   assert(feet.length&&hardware.length)
   for(const pad of feet)for(const item of hardware){
      assert(!touches(pad,item,.001),'washer intersects armrest mount '+item.id)
      const gap=pad.box.distanceToPoint(item.box.getCenter(new THREE.Vector3()))-item.box.getSize(new THREE.Vector3()).z*.5
      assert(gap>=.003,'front row washer too close to pad '+item.id)
   }
 }
 // A moving assembly must be internally connected and separate from its peers.
 const floats=groups.slice(1).map(g=>{
   const roots=[...new Set(g.map(t=>t.parent?.getName()))]
   assert.equal(roots.length,1,'an island crosses multiple moving origins')
   return roots[0]
 }).sort()
 const expected=style==='lamp'?['axis0','axis1','axis2','orbit0','orbit1','orbit2','sunstone']:[]
 assert.deepEqual(floats,expected,'check the moving origins')
 assert(Object.values(checked.contacts).every(n=>n>0),'missing named support on '+style+JSON.stringify(checked))
 assert.equal(checked.detached.length,0,'unseated fixture '+checked.detached.join(', '))
 return {meshes:parts.length,components:groups.length,graphToleranceMm:1,contactToleranceMm:.48,floats,...checked}
}
