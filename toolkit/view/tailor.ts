import * as T from 'three'
import {eachMesh,canvasMap,seed} from './core'

type Model={build:number,temple:number,chin:number,age:number,beard:number,skin:string,hair:string,brow:string,cap?:string[]}
const smooth=T.MathUtils.smoothstep
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

// All four wear the same rig. Refit the rest shape at load so the new
// outlines, their normals, the depth pass and the cast shadows stay together.
// The keeper alone is the canonical asset. No resampling of a contact track.
export function fit(root:T.Object3D,d:Model,gray=false){
 if(!d)return
 const memo=new Map<T.Material,T.MeshStandardMaterial>()
 const scalp=new Set(['Soft black','Warm black','Dormant silver','Sable undercoat','Hair','Guard hairs'])
 const dyes=[new T.Color(d.skin),new T.Color(d.hair)]
 eachMesh(root,o=>{
   const source=o.material,n=source.name
   const body=n.startsWith('Skin'),strand=scalp.has(n)
   if(!body&&!strand&&!n.startsWith('Eye'))return
   if(!memo.has(source)){
     const m=source.clone()
     if(body){
       m.color.multiply(dyes[0])
       m.userData.portrait=[d.age,d.beard]
     }else if(n==='Eyebrows'){
       m.color.set(d.brow);m.opacity=.817
     }else if(n==='Hair')m.color.copy(dyes[1])
     else if(strand){
       const tint=n==='Dormant silver'?.91:n==='Warm black'?.44:.21
       m.color.lerp(dyes[1],tint*d.age)
     }
     memo.set(source,m)
   }
   o.material=memo.get(source)!
   const old=o.geometry,g=new T.BufferGeometry()
   g.setIndex(old.index)
   g.morphAttributes=old.morphAttributes
   g.morphTargetsRelative=old.morphTargetsRelative
   for(const [key,v]of Object.entries(old.attributes))g.setAttribute(key,v)
   const p=old.getAttribute('position')
   const q=new T.BufferAttribute(new Float32Array(p.count*3),3)
   for(let i=0;i<q.count;i++){
     const x=p.getX(i),h=p.getY(i),z=p.getZ(i)
     if(h<1.361||Math.abs(x)>.19){q.setXYZ(i,x,h,z);continue}
     const u=Math.abs(x)
     const pad=(cx:number,y:number,w:number,k:number)=>{
        const a=(u-cx)/w,b=(h-y)/k
        return Math.exp(-a*a-b*b)
     }
     const jaw=smooth(h,1.376,1.449)*(1-smooth(h,1.469,1.514))
     const front=smooth(z,.035,.128)
     const lower=pad(.012,1.435,.031,.023)*front
     const mound=pad(.046,1.48,.034,.037)
     const width=1+d.build*(.166*jaw+.072*mound)+d.temple*.091*smooth(h,1.441,1.515)
     const weight=d.build*(.00564*mound+.00242*jaw)
     const relief=d.chin*(.00687*lower+.0047*pad(.003,1.487,.016,.018)*front)
     const sag=d.age*front*(.00336*pad(.032,1.461,.017,.021)+.00159*mound)
     const length=d.chin*(.0052*lower+.0038*jaw*front)
     const top=smooth(h,1.562,1.643)
     q.setXYZ(i,x*width+.011*d.temple*top,
          h-length-sag-.014*top*d.age,
          z+weight+relief-.016*top*d.age)
     // Gather only the upper locks under a cap. The face and eye
     // sockets keep their fitted shape, including closure targets.
     if(strand&&d.cap&&h>1.525){
       const t=smooth(h,1.525,1.565)
       q.setXYZ(i,q.getX(i)*(1.-.153*t),q.getY(i)-.0065*t,(q.getZ(i)-.04)*(1.-.119*t)+.04)
     }
   }
   g.setAttribute('position',q)
   if(body)g.setAttribute('_rest',p)
   // Retain authored split normals for the very fine hair ribbons.
   if(body||n==='Eyes'){
     g.setAttribute('normal',new T.BufferAttribute(new Float32Array(p.count*3),3))
     g.computeVertexNormals()
   }
   if(old.groups.length)for(const t of old.groups)g.addGroup(t.start,t.count,t.materialIndex)
   o.geometry=g
 })
 if(d.cap)silkCap(root,d.cap,gray)
}

// Six pieces of silk sewn to a doubled sweatband. The hem sits above
// the eyebrows and falls behind the ears. Fit in the same coordinates
// as the hair, then attach the finished shell to the head joint.
function silkCap(root:T.Object3D,pattern:string[],gray:boolean){
 let face:T.SkinnedMesh|undefined
 root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name.startsWith('Skin'))face=o})
 if(!face||pattern.length!==4)throw Error('head and four cap colours required')
 const skeleton=face.skeleton,id=skeleton.bones.findIndex(b=>b.name==='head')
 if(id<0)throw Error('head rig')
 const dye=pattern.map(x=>new T.Color(x)),yarn=seed(3896)
 const pos:number[]=[],ink:number[]=[],idx:number[]=[],tau=2*Math.PI,N=120
 const vertex=(p:T.Vector3,k:number,strength=1)=>{
   const t=dye[k]
   pos.push(p.x,p.y,p.z)
   ink.push(t.r*strength,t.g*strength,t.b*strength)
 }
 const panel=(v:number,a:number)=>{
   const ca=Math.cos(a),sa=Math.sin(a),top=Math.sin(v*Math.PI*.5)
   const hem=1.551+.018*ca+.0032*sa+.0017*Math.sin(2*a+.8)
   const crest=1.675
   const y=hem+.023+top*(crest-hem-.023)
   const s=Math.cos(v*Math.PI*.5)
   const seam=Math.exp(-Math.pow(Math.sin(a*3.0+.17)/.086,2))
   const fold=Math.sin(6*a+v*.8)+.38*Math.cos(3*a+v*3.63)
   const e=1+.022*Math.sin(v*Math.PI)*fold-.017*seam+.007*Math.sin(a*9+v*3.1)
   return {hem,y,seam,sa,ca,p:V(-.001-.008*top+.084*sa*s*e,y,.039-.014*top+.111*ca*s*e)}
 }
 function strip(row:(u:number)=>void,first=false){
   const base=pos.length/3
   for(let j=0;j<N;j++){
     row(j*tau/N)
     if(!first){
       const i=base+j,n=base+(j+1)%N
       idx.push(i-N,n-N,i,  n-N,n,i)
     }
   }
 }
 const band=[
   [-.0135,.007,0],[-.0023,-.0002,0],[.0007,.0004,1],[.0021,.0017,1],
   [.0024,.0035,1],[.0022,.0041,2],[.0023,.0052,2],[.0021,.0057,1],
   [.0017,.0092,1],[.0021,.0126,1],[.0021,.016,1],[.0022,.0178,2],
   [.0023,.0188,2],[.0022,.0193,1],[.0021,.021,1],[.0014,.0226,1],[-.0013,.0232,0]
 ]
 for(let [n,[gap,above,k]]of band.entries())strip(a=>{
    const {sa,ca,hem}=panel(0,a)
    const lift=.00061*Math.sin(7*a+.43)*Math.sin(above*126)
    vertex(V(-.001+sa*(.084+gap+lift),hem+above,.039+ca*(.111+gap+lift)),k,.879+.12*yarn()+.119*Math.sin(18*a+above*57))
 },n===0)
 for(let n=0;n<=21;n++)strip(a=>{
    const {p,seam}=panel(n/21,a)
    const grain=.954+.09*yarn()+.063*Math.cos(a*3.+.37)
    vertex(p,0,grain*(1.-.46*seam))
 },n===0)
 // Silk-covered top button and a cabochon above the forehead.
 const boss=(p:T.Vector3,r:T.Vector3,k:number)=>{
   const loop=24
   for(let n=0;n<=12;n++){
     const v=(n/12-.5)*Math.PI,c=Math.cos(v),s=Math.sin(v)
     const start=pos.length/3
     for(let i=0;i<loop;i++){
       const u=tau*i/loop
       vertex(V(p.x+r.x*Math.sin(u)*c,p.y+r.y*s,p.z+r.z*Math.cos(u)*c),k,.98+.086*Math.cos(6*u))
       if(n){
         const a=start+i,b=start+(i+1)%loop
         idx.push(a-loop,b-loop,a, b-loop,b,a)
       }
     }
   }
 }
 boss(V(-.009,1.676,.025),V(.012,.008,.012),2)
 boss(V(-.009,1.68,.025),V(.009,.008,.009),1)
 boss(V(-.001,1.582,.152),V(.009,.0098,.003),2)
 boss(V(-.001,1.582,.154),V(.0068,.0077,.0031),3)
 const mesh=new T.BufferGeometry()
 mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 mesh.setIndex(idx);mesh.computeVertexNormals()
 mesh.applyMatrix4(skeleton.boneInverses[id].clone().multiply(face.bindMatrix))
 if(!gray)mesh.setAttribute('color',new T.Float32BufferAttribute(ink,3))
 const m=new T.MeshStandardMaterial({color:gray?0xb8b8b8:0xffffff,vertexColors:!gray,roughness:.713})
 if(!gray){
   // Continuous grain over the six panels. Mips integrate the yarns
   // when the guest recedes to the other side of the room.
   const uv:number[]=[],fibre=new Uint8Array(256*256*4)
   for(let i=0;i<pos.length;i+=3){
      const x=pos[i],y=pos[i+1]-1.55,z=pos[i+2]-.039
      uv.push(3.838*(x-.319*z+.17*y),3.919*(z+.891*y+.157*x))
   }
   mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
   for(let v=0;v<256;v++)for(let u=0;u<256;u++){
     const weave=(((u>>1)+(v>>1))%2?u:v)%2
     const i=4*(256*v+u)
     const thread=23*Math.sin(2*Math.PI*(u*35+v*2)/256)+39*weave
     const y=121+66*yarn()+thread+6*Math.sin(v*.319)
     fibre.set([y,y*.991,y*.983,255],i)
   }
   const map=new T.DataTexture(fibre,256,256)
   map.generateMipmaps=true
   map.wrapS=map.wrapT=T.RepeatWrapping
   map.minFilter=T.LinearMipmapLinearFilter
   map.magFilter=T.LinearFilter
   map.anisotropy=4;map.needsUpdate=true
   m.map=map
   m.color.setScalar(1.586)
 }
 m.name='Silk cap'
 const shell=new T.Mesh(mesh,m)
 shell.name='Panelled cap';shell.castShadow=true;shell.receiveShadow=true
 skeleton.bones[id].add(shell)
}

// A broad rice-straw hat. The crown and hem are slightly curved. Real
// splints and a laced edge show from below and in the river reflection.
export function rushHat(hull:T.Group){
 const rnd=seed(738),tau=2*Math.PI
 const tex=canvasMap(1536,384,c=>{
    let a=.5
    for(let i=0;i<1536;i++){
      a=a*.74+rnd()*.26
      c.fillStyle='hsl('+(32+9*rnd())+' 39% '+(24+37*a+14*rnd())+'%)'
      c.fillRect(i,0,1,384)
    }
    for(let j=0;j<48;j++)for(let i=0;i<192;i++){
      const x=i*8,y=j*8
      c.fillStyle=(i+j)%2?'#ffd9981c':'#37120024'
      c.fillRect(x,y,8,8)
      c.fillStyle='#46291766';c.fillRect(x,y,8,(i+j)%2?2:1)
      c.fillStyle='#ffefa532';c.fillRect(x,y+2,8,1)
      if((i+j)%2){c.fillStyle='#34180c74';c.fillRect(x,y,1.6,8)}
    }
    for(let j of [8,19,42,45]){
      c.fillStyle='#35211482';c.fillRect(0,j*8-4,1536,6)
      c.fillStyle='#d09b5957';c.fillRect(0,j*8,1536,2)
    }
    for(let i=0;i<750;i++){
      const x=1536*rnd(),y=384*rnd()
      c.fillStyle=rnd()<.48?'#18060035':'#ffdfb426';c.fillRect(x,y,.9+rnd(),9+41*rnd())
    }
 },true)
 const grain=tex.clone();grain.colorSpace=T.NoColorSpace;grain.needsUpdate=true
 const cloth=new T.MeshStandardMaterial({map:tex,bumpMap:grain,bumpScale:.0008,color:'#e7cea2',side:T.DoubleSide,roughness:.876})
 cloth.name='reed'
 const pos:number[]=[],uv:number[]=[],faces:number[]=[]
 function at(a:number,v:number){
    const strip=Math.sin(5*a+v*2)+.51*Math.cos(7*a-v)+.17*Math.sin(18*a)
    const r=.267*v+.0019*v*strip
    const h=.0755-.151*v+.0107*Math.sin(v*Math.PI)-.0049*Math.exp(-v*v*240)+.0029*v*v*strip
    return V(r*Math.cos(a),h,r*Math.sin(a))
 }
 const n=144,rings=26
 for(let i=0;i<=n;i++)for(let j=0;j<=rings;j++){
   const v=j/rings
   pos.push(...at(i*tau/n,v).toArray())
   uv.push(i/n,1-v)
   if(i&&j){
     const z=i*(rings+1)+j
     faces.push(z-rings-2,z-1,z,z-rings-2,z,z-rings-1)
   }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(faces);g.computeVertexNormals()
 const conical=new T.Mesh(g,cloth)
 conical.name='Rush hat';conical.castShadow=conical.receiveShadow=true;hull.add(conical)
 const reed:number[]=[],tint:number[]=[],f:number[]=[]
 function wire(list:T.Vector3[],w:number,c:string,radial=5){
    const base=reed.length/3
    const col=new T.Color(c)
    let tangent=V(0,0,1)
    for(let i=0;i<list.length;i++){
      const along=list[Math.min(list.length-1,i+1)].clone().sub(list[Math.max(0,i-1)]).normalize()
      const axis=along.clone().cross(Math.abs(tangent.dot(along))>.995?V(0,1,0):tangent).normalize()
      tangent=axis.clone().cross(along).normalize()
      for(let k=0;k<radial;k++){
         const a=tau*k/radial
         const p=list[i].clone().addScaledVector(tangent,w*Math.sin(a)).addScaledVector(axis,w*Math.cos(a))
         reed.push(...p.toArray());tint.push(...col.toArray())
         if(i){
           const x=base+(i-1)*radial+k,y=base+(i-1)*radial+(k+1)%radial
           f.push(x,x+radial,y+radial,x,y+radial,y)
         }
      }
    }
 }
 for(const [s,dy,w]of[[1,0,.0047],[.988,.004,.0018],[.42,-.006,.0036],[.89,-.004,.0029],[.339,-.018,.0049],[.16,.003,.0031]]){
   wire(Array.from({length:129},(_,i)=>at(tau*i/128,s).add(V(0,dy,0))),w,s===.988?'#b38251':'#59341c',7)
 }
 for(let i=0;i<32;i++){
   const a=tau*i/32
   wire(Array.from({length:17},(_,j)=>at(a+.008*Math.sin(j*.41),.034+.0598*j).add(V(0,-.0036,0))),.0026,i%2?'#906336':'#aa7841')
 }
 // Woven inner sweatband. Ribs bear on the band; eight loops
 // anchor it to the underside of the crown.
 for(let i=0;i<8;i++){
    const a=i*tau/8
    wire([at(a,.44).add(V(0,-.0034,0)),at(a,.34).add(V(0,-.018,0)),at(a,.298).add(V(0,-.016,0)),at(a,.226).add(V(0,-.003,0))],.0031,'#80572e')
 }
 for(let i=0;i<6;i++){
    wire(Array.from({length:81},(_,j)=>at(j*tau/80,.339+.002*i).add(V(0,-.018-.0032*i,0))),.0024,i===0||i===5?'#413528':i%2?'#876041':'#825532',6)
 }
 for(let i=0;i<96;i++){
   const a=tau*i/96
   const p=at(a,.997),q=V(Math.cos(a),0,Math.sin(a))
   wire(Array.from({length:11},(_,j)=>{
     const u=tau*j/10
     return p.clone().addScaledVector(q,.0059*Math.sin(u)).add(V(-.003*u*Math.sin(a),.0062*Math.cos(u),.003*u*Math.cos(a)))
   }),.00138,i%5?'#bb9252':'#9c7844',4)
 }
 // Square knots at the crown secure cut ends under a smaller woven plug.
 for(let i=0;i<7;i++){
    const v=.012+i*.021
    wire(Array.from({length:25},(_,j)=>at(tau*j/24,v).add(V(0,.0032,0))),.0036,i%2?'#645037':'#775832')
 }
 const rods=new T.BufferGeometry()
 rods.setAttribute('position',new T.Float32BufferAttribute(reed,3));rods.setAttribute('color',new T.Float32BufferAttribute(tint,3))
 rods.setIndex(f);rods.computeVertexNormals()
 const band=new T.Mesh(rods,new T.MeshStandardMaterial({vertexColors:true,roughness:.756,side:T.DoubleSide}))
 band.material.name='Hat welt';band.castShadow=band.receiveShadow=true;conical.add(band)
 return conical
}

// Read the actual local planes before static batching folds their
// object transforms into the geometry. Both shoes follow the camber.
export function pilotStation(hull:T.Object3D){
 hull.updateWorldMatrix(true,true)
 const inv=hull.matrixWorld.clone().invert()
 const seat=new T.Box3()
 const boards:{id:string,box:T.Box3,center:T.Vector3,up:T.Vector3,toBoard:T.Matrix4}[]=[]
 eachMesh(hull,o=>{
    const id=o.userData.worldID||''
    if(!/^(Thwart plank(?:\.\d+)?|Oarsman seat)$/.test(id))return
    const local=inv.clone().multiply(o.matrixWorld)
    o.geometry.computeBoundingBox()
    const box=o.geometry.boundingBox!.clone()
    if(id==='Oarsman seat'){seat.copy(box).applyMatrix4(local);return}
    const center=box.getCenter(V());center.y=box.max.y
    boards.push({id,center:center.applyMatrix4(local),box,up:V(0,1,0).transformDirection(local),toBoard:local.invert()})
 })
 if(seat.isEmpty()||boards.length<2)throw Error('pilot supports missing')
 const mid=seat.getCenter(V())
 const pads=[1,-1].map(sign=>{
    const x=mid.x+sign*.171
    const board=boards.reduce((a,b)=>Math.abs(a.center.x-x)<Math.abs(b.center.x-x)?a:b)
    if(board.up.y<.91)throw Error('pilot deck tilt')
    const foot=board.center.clone().add(V(-.01*sign,.079,0))
    foot.z=mid.z-.315
    const tilt=new T.Quaternion().setFromUnitVectors(V(0,1,0),board.up)
    return {...board,foot,tilt}
 })
 return {mid,pads,seat}
}
// Transport the original normal and weave tangent by the change in
// the area-weighted geometric normal. Shared UV cuts retain the same
// normal on either side while each tangent follows its own island.
function recutNormals(g:T.BufferGeometry,copy:T.BufferGeometry){
 const src=g.getAttribute('position'),dst=copy.getAttribute('position')
 const original=g.getAttribute('normal'),strand=g.getAttribute('tangent'),tri=g.index!
 const groups=new Map<string,{before:T.Vector3,after:T.Vector3}>()
 const at=Array.from({length:src.count},(_,i)=>{
    const id=[src.getX(i),src.getY(i),src.getZ(i),original.getX(i),original.getY(i),original.getZ(i)].map(x=>Math.round(x*1e5)).join('/')
    let entry=groups.get(id)
    if(!entry){entry={before:V(),after:V()};groups.set(id,entry)}
    return entry
 })
 const a=V(),b=V(),c=V()
 for(const [key,p] of [['before',src],['after',dst]] as const){
   for(let j=0;j<tri.count;j+=3){
     const x=tri.getX(j),y=tri.getX(j+1),z=tri.getX(j+2)
     a.fromBufferAttribute(p,x)
     b.fromBufferAttribute(p,y).sub(a)
     b.cross(c.fromBufferAttribute(p,z).sub(a))
     at[x][key].add(b);at[y][key].add(b);at[z][key].add(b)
   }
 }
 const rotation=new T.Quaternion()
 const normal=new T.BufferAttribute(new Float32Array(src.count*3),3)
 const tangent=new T.BufferAttribute(new Float32Array(src.count*4),4)
 for(let i=0;i<src.count;i++){
   const {before,after}=at[i]
   if(before.lengthSq()>1e-22&&after.lengthSq()>1e-22)rotation.setFromUnitVectors(before.normalize(),after.normalize())
   else rotation.identity()
   a.fromBufferAttribute(original,i).applyQuaternion(rotation).normalize()
   b.fromBufferAttribute(strand,i).applyQuaternion(rotation).normalize()
   normal.setXYZ(i,a.x,a.y,a.z)
   tangent.setXYZW(i,b.x,b.y,b.z,strand.getW(i))
 }
 copy.setAttribute('normal',normal);copy.setAttribute('tangent',tangent)
}

// The lower front remains in the pilot's seated frame throughout
// the stroke. Refit a diffuse contact term to its actual surface.
function hemShade(root:T.Object3D,local:T.Matrix4){
 const coat=root.getObjectByName('Tailored_jacket') as T.SkinnedMesh
 const m=local.clone().multiply(coat.matrixWorld)
 const sheet=coat.geometry,uv=sheet.getAttribute('uv'),p=sheet.getAttribute('position')
 const cells=new Map<number,T.Vector3[]>()
 const id=(i:number,j:number,k:number)=>i*65536+j*256+k
 const bin=(v:number)=>Math.floor(v/.047)
 for(let i=0;i<p.count;i++){
   if(p.getY(i)>1.01||uv.getX(i)>1.4)continue
   const v=coat.getVertexPosition(i,V()).applyMatrix4(m)
   const n=id(bin(v.x),bin(v.y),bin(v.z))
   if(!cells.has(n))cells.set(n,[])
   cells.get(n)!.push(v)
 }
 for(const key of ['legl','legr']){
   const leg=root.getObjectByName(key) as T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>
   const M=local.clone().multiply(leg.matrixWorld),v=V()
   const pos=leg.geometry.getAttribute('position')
   const rgb=new T.BufferAttribute(new Float32Array(3*pos.count).fill(1),3)
   for(let n=0;n<pos.count;n++){
      if(pos.getY(n)<.481)continue
      leg.getVertexPosition(n,v).applyMatrix4(M)
      let r2=.047**2
      const x=bin(v.x),y=bin(v.y),z=bin(v.z)
      for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
         const nearby=cells.get(id(i,j,k))
         if(nearby)for(const q of nearby)r2=Math.min(r2,q.distanceToSquared(v))
      }
      const shade=1.-T.MathUtils.smoothstep(Math.sqrt(r2),.001,.046)
      rgb.setXYZ(n,1.-.736*shade,1.-.708*shade,1.-.685*shade)
   }
   leg.geometry.setAttribute('color',rgb)
   leg.material=leg.material.clone()
   leg.material.vertexColors=true
 }
}

// Dress the pilot in his own seated cut. Each thigh stays in the
// same position relative to the boat while the trunk rolls over it.
// Preserve the original mesh and its animation for all other people.
export function fitPilot(root:T.Object3D,boat:T.Object3D,seat:number){
 const local=boat.matrixWorld.clone().invert()
 const front=new Set(['Waist_sash','Tailored_jacket','Folded_placket','Rolled_piping','Placket_stitches','Silk_wrapped_toggles','Interlocked_cord'])
 const S=T.MathUtils.smoothstep
 root.traverse(o=>{
   if(!(o instanceof T.SkinnedMesh))return
   const leg=o.name==='legl'||o.name==='legr'
   if(!leg&&!front.has(o.name))return
   const g:T.BufferGeometry=o.geometry,copy=new T.BufferGeometry()
   copy.setIndex(g.index);copy.morphAttributes=g.morphAttributes
   copy.morphTargetsRelative=g.morphTargetsRelative
   if(!copy.morphTargetsRelative&&copy.morphAttributes.position?.length)throw Error('pilot needs relative cloth channels')
   for(const [key,a] of Object.entries(g.attributes)){
     if(key!=='position'&&key!=='skinWeight'&&key!=='skinIndex'){copy.setAttribute(key,a);continue}
     const count=a.count*a.itemSize
     const data=key==='skinIndex'?new Uint16Array(count):new Float32Array(count)
     for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)data[i*a.itemSize+j]=a.getComponent(i,j)
     copy.setAttribute(key,new T.BufferAttribute(data,a.itemSize))
   }
   const p=copy.getAttribute('position'),ids=copy.getAttribute('skinIndex'),weights=copy.getAttribute('skinWeight')
   const at=o.skeleton.bones.findIndex(b=>b.name==='pelvis')
   if(at<0)throw Error('pilot pelvis missing')
   const shell=o.name==='Tailored_jacket'
   const A=local.clone().multiply(o.matrixWorld).multiply(o.bindMatrixInverse)
   const joint=o.skeleton.bones.map((b,i)=>A.clone().multiply(b.matrixWorld).multiply(o.skeleton.boneInverses[i]).multiply(o.bindMatrix))
   const M=new T.Matrix4(),v=V(),base=V()
   for(let i=0;i<p.count;i++){
     base.fromBufferAttribute(p,i)
     const {x,y,z}=base
     if(leg){
       if(y<.392)continue
       // Invert the actual mixed bone transform, including the existing
       // pressure shape. Preserve sole registration and the bent knee.
       M.elements.fill(0)
       for(let k=0;k<4;k++){
          const w=weights.getComponent(i,k)
          if(w===0)continue
          const b=joint[ids.getComponent(i,k)].elements
          for(let j=0;j<16;j++)M.elements[j]+=b[j]*w
       }
       o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld).applyMatrix4(local)
       const support=S(v.z,-.046,.003)
       const patch=seat+.00012
       const cushion=v.y-patch
       const lift=cushion<-.001?0:cushion<.004?(cushion+.001)**2/.01:cushion-.0015
       const bound=(patch+lift-v.y)*(1-S(cushion,.005,.028))
       const lap=S(v.z,-.236,-.046)*(1-S(v.z,.046,.219))
       const relax=lap*S(v.y,.521,.631)
       const delta=support*bound-0.023*relax
       if(Math.abs(delta)<1e-9)continue
       if(Math.abs(M.determinant())<1e-8)throw Error('singular pilot weights')
       const back=M.invert().elements
       p.setXYZ(i,x+back[4]*delta,y+back[5]*delta,z+back[6]*delta)
       continue
     }
     if(shell&&g.attributes.uv.getX(i)>1.4){
       const t=1.-g.attributes.uv.getY(i),left=x>0
       // Reserve the extra cloth on the compressed side of each armhole.
       const [dx,dy,dz]=left?[.016,-.020,.013]:[.045,.003,.002]
       const amount=S(t,0,0.047)*(1-S(t,0.097,0.211))*(left?S(z,-.026,.068):1-S(y,1.181,1.261))

       p.setXYZ(i,x+(left?1:-1)*dx*amount,y+dy*amount,z+dz*amount)
       continue
     }
     if(y>=1.131)continue
     // Hold the hip and the wrap low. Spread the bending moment over
     // the fabric above the sash, instead of pulling it into the thigh.
     const rigid=1.-S(y,1.014,1.131)
     if(rigid>0){
       let channel=-1,least=1.
       for(let k=0;k<4;k++){
          if(ids.getComponent(i,k)===at){channel=k;break}
          if(weights.getComponent(i,k)<least){channel=k;least=weights.getComponent(i,k)}
       }
       for(let k=0;k<4;k++)weights.setComponent(i,k,(1.-rigid)*weights.getComponent(i,k))
       weights.setComponent(i,channel,weights.getComponent(i,channel)+rigid)
       ids.setComponent(i,channel,at)
     }
     if(y>.957)continue
     const flank=S(Math.abs(x),.147,.197)
     const u=1.-S(y,.891,.957)
     const lip=S(z,.004,.096)
     const pad=S(Math.abs(x),.008,.108)
     const lift=u*(0.015+0.007*pad)*lip
     const ease=u*(0.011+.006*flank)*lip
     const flare=flank*(1-S(y,.844,.961))*0.012
     const x0=Math.abs(x),fluted=S(x0,.125,.178),edge=1.-S(y,.786,.947)
     const weighted=fluted*(1.-S(x0,.181,.217))
     const belly=(16*(1.-S(x0,.026,.078))+6.3*S(x0,.079,.132)+5*S(x,.0,.086))*S(z,.024,.093)
     const drop=(32*weighted+belly)*.001
     const drape=.001*(26*S(x0,.171,.208)+8*(1.-S(Math.abs(z),.009,.092)))
     p.setXYZ(i,x+Math.sign(x)*(flare-drape*edge),y+lift-edge*drop,z+ease)
   }
   recutNormals(g,copy)
   if(!copy.getAttribute('position').count)throw Error('empty pilot panel')
   Object.defineProperty(copy.userData,'pattern',{value:g.getAttribute('position')})
   o.geometry=copy
 })
 hemShade(root,local)
}
