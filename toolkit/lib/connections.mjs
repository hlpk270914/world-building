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
  const stride=23,leaves=points.length/stride
  assert(Number.isInteger(leaves)&&leaves>0&&idx.length===leaves*84,'broken bank plant topology')
  const strict=parts.filter(p=>p.name==='Landing pier'||p.name==='Mooring post')
  assert.equal(strict.filter(p=>p.box.min.z<5).length,16,'near bank posts or piers missing')
  const fittings=parts.filter(p=>['Mooring line','Sleeve','Post rivet','Peened rim','Brass plug','Unravelled end','Dressed lip'].includes(p.name))
  const beds=parts.filter(p=>p.name==='Nosing'),drains=parts.filter(p=>p.name==='Limestone runnel')
  assert(beds.length&&drains.length)
  const offsets=[-4,0,4]
  const problem=[],stats={leaves,triangles:idx.length/3,postsAndPiers:strict.length,hardware:fittings.length,offsetsMM:offsets,minAreaMM2:Infinity,minDrainClearanceMM:Infinity,maxSeamOffsetMM:0,minBoxClearanceMM:100}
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
      for(let i=id*84;i<(id+1)*84;i+=3){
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
export async function gardenCheck(glb,meshes,count){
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
  return {count,blades,toleranceMM:.48,reference:'posed browser geometry, full opaque branch assembly, active leaf LOD, architecture at rest, rigid horizontal leaf offsets, soil and curb excluded from exclusion test',result}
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
 return {...summary,patterns:patterns(parts),ends:timberEnds(parts),access:accessFlights(parts),plants:planters(parts),hinges:hinges(parts),negative:'unseated peg rejected'}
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
