import * as T from 'three'
import {eachMesh,canvasMap,seed} from './core'

type Model={build:number,temple:number,chin:number,age:number,beard:number,skin:string,hair:string,brow:string}
const smooth=T.MathUtils.smoothstep
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

// All four wear the same rig. Refit the rest shape at load so the new
// outlines, their normals, the depth pass and the cast shadows stay together.
// The keeper alone is the canonical asset. No resampling of a contact track.
export function fit(root:T.Object3D,d:Model){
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
