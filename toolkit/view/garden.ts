import * as T from 'three'
import {seed,noise} from './core'
import type {Context} from './core'
const V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z),tau=Math.PI*2
type Point=T.Vector3
export class Stream{
 p:number[]=[];c:number[]=[];f:number[]=[];uv:number[]=[]
 bend:number[]=[];weight=0
 add(v:Point,c:T.Color,tone:number,u=0,w=0){
  this.bend.push(Math.round(this.weight*255));this.p.push(v.x,v.y,v.z);this.c.push(c.r*tone,c.g*tone,c.b*tone);this.uv.push(u,w)
 }
 quad(a:number,b:number,c:number,d:number){this.f.push(a,b,d,b,c,d)}
 segment(a:Point,b:Point,start:number,end:number,c:T.Color,n=7){
   const f=b.clone().sub(a).normalize(),s=f.clone().cross(Math.abs(f.y)>.95?V(1,0,0):V(0,1,0)).normalize(),g=f.clone().cross(s).normalize()
   const offset=this.p.length/3
   for(let i=0;i<=n;i++){
     const arg=tau*i/n,u=s.clone().multiplyScalar(Math.cos(arg)).addScaledVector(g,Math.sin(arg)),t=.68+.18*Math.cos(5*arg)+.12*Math.sin(2*arg)
     this.add(a.clone().addScaledVector(u,start),c,t,i/n,0);this.add(b.clone().addScaledVector(u,end),c,t+.06,i/n,1)
     if(i){const j=offset+i*2;this.quad(j-2,j,j+1,j-1)}
   }
 }
 // Transport one frame down a shoot. Neighbouring pieces share the
 // junction ring, including its normal, wind weight and end position.
 shoot(points:Point[],color:T.Color,anchor:boolean){
    const n=anchor?5:3,last=points.length-1
    let side=V(.874,.107,.471).normalize()
    for(let i=0;i<=last;i++){
       const t=i/last,center=points[i],r=anchor?.0152-.013*t:.0007+.00311*(1.-t**1.37)
       const f=points[Math.min(last,i+1)].clone().sub(points[Math.max(0,i-1)]).normalize()
       if(Math.abs(side.dot(f))>.99)side=Math.abs(f.y)>.92?V(1,0,0):V(0,1,0)
       side.addScaledVector(f,-side.dot(f)).normalize()
       const up=f.clone().cross(side),p=this.p.length/3
       this.weight=anchor?0:t*t
       for(let j=0;j<n;j++){
          const a=tau*j/n
          const tone=.72+.126*Math.cos(2*a+t)+.147*t
          this.add(center.clone().addScaledVector(side,Math.cos(a)*r).addScaledVector(up,Math.sin(a)*r),color,tone,j/n,t)
          const b=p+j,c=p+(j+1)%n
          if(i)this.quad(b-n,c-n,c,b)
       }
       if(i===last||!i)for(let k=1;k<n-1;k++)this.f.push(p,p+k+(i?0:1),p+k+(i?1:0))
    }
    this.weight=0
 }
 lance(start:Point,tip:Point,width:number,vein:Point,color:T.Color){
   const v=tip.clone().sub(start)
   const spin=Math.sin(start.x*72.1+start.y*49.94+tip.z*64.5+width*310)
   const bend=Math.cos(start.z*72.31+start.x*89.47)
   const axis=v.clone().normalize()
   const b=axis.clone().cross(vein).normalize(),up=b.clone().cross(axis)
   const turn=.384*spin+.236*bend,angle=.686*bend
   const xs=[0,.059,.129,.214,.332,.479,.619,.749,.846,.939,1]
   // A short petiole opens into an asymmetric lance. Three vertices
   // across each section preserve a raised midrib and transverse curl.
   for(const [j,t]of xs.entries()){
      const u=Math.max(0,(t-.059)/.941),waist=Math.sin(Math.PI*u)
      const w=width*(.056+.812*waist**.736*(1.242-.611*u))*(1-.382*u*u)
      const a=turn+angle*t,arch=Math.sin(Math.PI*t)
      const s=b.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a))
      const h=b.clone().multiplyScalar(-Math.sin(a)).addScaledVector(up,Math.cos(a))
      const p=start.clone().addScaledVector(v,t).addScaledVector(up,arch*v.length()*(.092+.053*spin))
        .addScaledVector(b,arch*width*(.318*bend+.457*spin*t))
      p.y+=arch*v.length()*(.078+.041*bend)
      const i=this.p.length/3,tone=.633+.486*t+.161*waist
      if(j===xs.length-1){this.add(tip,color,1.186,.5,1);this.f.push(i-3,i-2,i,i-2,i-1,i);continue}
      for(const k of [-1,0,1]){
         const offset=k*w*(1+.078*k*spin+.052*Math.sin(19.*t+spin*k))
         const relief=j<2?(k?-.435:j?.429:0):k?-.106:.058
         const pigment=j===0?.729:tone*(k?.937+.043*k*spin:1.078)
         this.add(p.clone().addScaledVector(s,offset).addScaledVector(h,w*relief),color,pigment,.5+.5*k,t)
      }
      if(j)for(const k of [i,i+1])this.quad(k-3,k-2,k+1,k)
   }
 }
 leaf(start:Point,tip:Point,width:number,vein:Point,color:T.Color,detail:boolean){
   const i=this.p.length/3,v=tip.clone().sub(start),b=v.clone().cross(vein).normalize().multiplyScalar(width)
   const p=start.clone().lerp(tip,.431)
   if(detail){
     const hanging=width<.029
     b.multiplyScalar(hanging?.824:.775)
     const fold=v.clone().cross(b).normalize().multiplyScalar(width)
     if(fold.y<0)fold.negate()
     const roll=Math.sin(start.x*72.1+start.y*49.94+tip.z*64.5+width*310)
     const tilt=Math.cos(start.z*72.31+start.x*89.47)
     const bend=hanging?.114+.079*roll:.126+.123*roll
     const side=(t:number,w:number,k:number)=>{
       const q=start.clone().addScaledVector(v,t)
       q.y+=bend*v.length()*Math.sin(Math.PI*t)
       q.addScaledVector(b,k*w+.14*roll*Math.sin(t*Math.PI)).addScaledVector(fold,k*w*(.113*tilt+.227*roll*t))
        if(!hanging)q.y+=.0121*w*tilt*Math.cos(t*Math.PI*3.25)
       return q
     }
     this.add(start,color,.547,.5,0)
     this.add(side(.172,.62,1),color,.769,.81,.172)
     this.add(side(.447,1,1),color,.98,1,.447)
     this.add(side(.753,.666,1),color,1.106,.833,.753)
     this.add(tip,color,1.222,.5,1)
     this.add(side(.778,.564,-1),color,1.155,.218,.778)
     this.add(side(.472,.904,-1),color,.946,.048,.472)
     this.add(side(.184,.647,-1),color,.695,.177,.184)
     this.add(side(.46,.0,0).addScaledVector(fold,.295),color,1.24,.5,.46)
     for(let n=0;n<8;n++)this.f.push(i+n,i+(n+1)%8,i+8)
   }else{
     p.y+=.173*v.length()
     b.multiplyScalar(.694)
     this.add(start,color,.62,.5,0);this.add(p.clone().add(b),color,.89,1,.53)
     this.add(tip,color,1.185,.5,1);this.add(p.clone().sub(b),color,1,0,.53)
     this.quad(i,i+1,i+2,i+3)
   }
 }
 finish(name:string,bark=false){
   const geometry=new T.BufferGeometry()
   if(this.bend.some(v=>v>0))geometry.setAttribute('_twig',new T.Uint8BufferAttribute(this.bend,1,true))
   geometry.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
   geometry.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
   geometry.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));geometry.setIndex(this.f)
   geometry.computeVertexNormals();geometry.computeBoundingSphere()
   const material=new T.MeshStandardMaterial({color:0xffffff,roughness:bark?.84:.718,metalness:0,vertexColors:true,side:T.DoubleSide})
   material.name=name
   const mesh=new T.Mesh(geometry,material);mesh.name=name
   mesh.receiveShadow=true;mesh.castShadow=true
   return mesh
 }
}
export function garden(ctx:Context,trees:number[][],quay=false){
 const {scene}=ctx,random=seed(ctx.config.seed+773)
 const rnd=(a:number,b:number)=>a+random()*(b-a)
 let trunk=new Stream()
 let foliage=new Stream(),tender=new Stream()
 const palette=['#617034','#829847','#758535','#4e632d','#405927','#50652b','#949537','#8d914a','#48582c','#2b472a'].map(s=>new T.Color(s))
 const wood=new T.Color('#615343'),bark2=new T.Color('#433425')
 function grove([x,y,z,h,type=0,full=1,east]:number[]){
   const base=V(x,y-.142,z)
   const incline=V(rnd(-.19,.19),1,rnd(-.15,.16))
   // Train the trunks out over the channel, before budding the branches.
   // Keep the original random draws so changing a building does not reseed the garden.
   const facing=z<6?1:-1
   if(quay){
     incline.z=facing*((facing<0?.336:.245)+.41*incline.z)
     if(east!==undefined)incline.x=-.062+.28*incline.x
     if(facing===1&&x<0)incline.x=-.083+.44*incline.x
   }
   const mid=base.clone().addScaledVector(incline,h*.43),peak=base.clone().addScaledVector(incline,h*.823)
   const radius=rnd(.017,.026)*h
   function shoot(p:Point){
     if(!quay)return p
     // The canopy reaches the water but leaves a corridor around the
     // ferry, the stone bridge and the awnings on both banks.
     const close=facing>0&&(Math.abs(x)<8.6)
     const low=facing<0?8.03:close?1.927:1.001
     const high=facing<0?10.516:4.62
     const ease=(s:number,edge:number)=>s<edge?edge+.37*(Math.exp((s-edge)/.37)-1.):s
     const q=ease(p.z,low+.37)
     p.z=-ease(-q,.37-high)
     if(east!==undefined)p.x=-ease(-p.x,.37-east)
     if(facing<0){
       const bridge=ctx.config.geometry.bridge
       p.x=x<bridge?-ease(-p.x,-bridge+2.02):ease(p.x,bridge+2.055)
     }
     return p
   }
   const character=Math.sin(x*2.317+z*1.671)
   const stemCurve=new T.CatmullRomCurve3([base,
      base.clone().lerp(mid,.168).add(V(.043*character,0,-.008*facing)),
      base.clone().lerp(mid,.498).add(V(.086+.10*character,0,-.087*facing)),
      base.clone().lerp(mid,.703).add(V(.162*character,0,-.013*facing)),
      mid,mid.clone().lerp(peak,.271).add(V(-.063*character,0,.072*facing)),
      mid.clone().lerp(peak,.728).add(V(.087*character,0,-.096*facing)),peak])
   if(quay){
     // A continuous cambium. Parallel transport the radial frame at each
     // bend and share every seam normal. The flutes taper into the roots.
     const rings=21,n=16
     let s=V(.944,0,.329)
     const heart=new T.Color('#705f49'),mist=new T.Color('#807662')
     for(let i=0;i<=rings;i++){
        const t=i/rings,p=stemCurve.getPoint(t),f=stemCurve.getTangent(t)
        s.addScaledVector(f,-s.dot(f)).normalize()
        const g=f.clone().cross(s).normalize(),v0=trunk.p.length/3
        for(let j=0;j<n;j++){
           const a=tau*j/n
           const rad=s.clone().multiplyScalar(Math.cos(a)).addScaledVector(g,Math.sin(a))
           const rib=.5+.5*Math.sin(5*a+.629*character+1.79*t+.639*Math.cos(9.3*t))
           const heartwood=1.107-.574*t-.315*t*t+.113*Math.sin(26.9*t+a*2.)*(1.-t)
           const burl=Math.exp(-186*(t-.471)**2)*Math.max(0,Math.cos(a-1.-character))**6
           const size=radius*(heartwood*(.848+.191*rib+.071*Math.cos(3*a+3.13*t))+
             (.515+.694*rib**3)*Math.exp(-t*21.)+.315*burl)
           const wedge=.571+.243*rib+.095*Math.cos(13.67*t+3.*a)+.098*Math.sin(a*3.+1.99)
           trunk.add(p.clone().addScaledVector(rad,size),heart.clone().lerp(mist,.351*rib),wedge,4+Math.cos(a),4+Math.sin(a))
           if(i>0){
             const b=v0+j,c=v0+(j+1)%n
             trunk.quad(b-n,c-n,c,b)
           }
        }
     }
     for(let j=1;j<n-1;j++){
       const index=trunk.p.length/3-n
       trunk.f.push(index,index+j,index+j+1)
     }
     const earth=y+.016
     for(let i=0;i<7;i++){
        const a=i*tau/7+.18*character
        const u=V(Math.cos(a),0,Math.sin(a))
        const ridge=V(x,earth-.006,z).addScaledVector(u,.173+.021*Math.sin(5.3*i))
        const tip=V(x,earth-.073,z).addScaledVector(u,.312+.063*Math.cos(3.81*i))
        const top=stemCurve.getPoint(.118+.04*Math.cos(i*13.3))
        trunk.segment(top,ridge,radius*.486,radius*.402,heart,8)
        trunk.segment(ridge,tip,radius*.398,radius*.162,heart,7)
     }
   }else{
     for(let i=0;i<6;i++){
      const t=i*tau/6
      const end=V(x+.375*Math.cos(t),y-.047,z+.37*Math.sin(t))
      trunk.segment(end,base.clone().addScaledVector(incline,radius*3),radius*.41,radius*.57,wood)
     }
     const elbow=base.clone().lerp(mid,.54).add(V(.186,0,-.082))
     trunk.segment(base,elbow,radius*1.56,radius*.96,bark2,10)
     trunk.segment(elbow,mid,radius,radius*.77,wood,9);trunk.segment(mid,peak,radius*.74,radius*.23,wood)
   }
   for(let i=0;i<9;i++){
     const phi=i*2.39996+rnd(-.26,.26)
     const a=quay?stemCurve.getPoint((4.+3.*i/10)/7):mid.clone().lerp(peak,i/10),u=V(Math.cos(phi),0,Math.sin(phi))
     if(quay)u.z=facing*(.332+.664*u.z)
     const side=h*(.302-i*.014)*rnd(.73,1.22)
     const knuckle=a.clone().addScaledVector(u,side*.49);knuckle.y+=h*rnd(.068,.134)
     const b=a.clone().addScaledVector(u,side);b.y+=h*rnd(.137,.226)
     shoot(knuckle);shoot(b)
     trunk.segment(a,knuckle,radius*(.45-i*.021),radius*.19,quay?wood:bark2);trunk.segment(knuckle,b,radius*.197,radius*.061,wood)
     const forks=full?7:4
     for(let j=0;j<forks;j++){
       const ang=phi+rnd(-1.51,1.51)
       const start=knuckle.clone().lerp(b,.127+.113*j)
       const end=start.clone().addScaledVector(V(Math.cos(ang),rnd(-.64,.67),Math.sin(ang)),h*rnd(.09,.182))
       shoot(end)
       // Arched twigs carry the upper leaves. Their outer shoots bend down
       // before branching into finer, independently curved leaders.
       const willow=quay&&type===1
       const willowArc=(u:number)=>{
          const p=start.clone().lerp(end,u)
          if(willow){
             p.y+=(.121+.076*Math.cos(ang+3.75*i))*4*u*(1-u)
             p.x+=.044*Math.sin(ang*7.23)*Math.sin(Math.PI*u)
             p.z+=.061*Math.cos(ang*5.7)*Math.sin(Math.PI*u)
          }
          return p
       }
       if(willow)end.y-=.116+.071*Math.cos(5*ang)
       const arc=willow?Array.from({length:9},(_,m)=>willowArc(m/8)):[]
       const seat=(t:number)=>{
          if(!willow)return willowArc(t)
          const k=Math.min(7,Math.floor(t*8))
          return arc[k].clone().lerp(arc[k+1],8*t-k)
       }
       if(willow){
         trunk.shoot(arc,wood,true)
         const crown=V(-Math.sin(ang),.038,Math.cos(ang))
         for(let m=0;m<16;m++){
            const t=(m+.63)/16.,spin=m*2.39996+ang+2.6*i
            const p=seat(t)
            const q=p.clone().add(V(.137*Math.cos(spin),(.147-.31*t)+.079*Math.sin(j+m*3.16),.109*Math.sin(spin)))
            const tone=(m*7+j*3+i*13)%palette.length
            foliage.leaf(p,q,.0181+.00394*Math.sin(33*spin),crown,palette[tone],!!full)
         }
       }else trunk.segment(start,end,.023,.008,wood,5)
       if(type===1){
          for(let k=0;k<(full?5:3);k++){
            const curl=rnd(.044,.136),len=h*rnd(.162,.439),n=full?18:11
            let p=seat(.143+.853*k/(full?4:2))
            const root=p.clone(),chain=[p]
            for(let l=1;l<=n;l++){
              const t=l/n
              const hook=t/(.103+t)
              const q=root.clone().add(V(curl*(Math.sin(t*3.71+ang*2)-Math.sin(ang*2))+k*.033*t+.166*Math.cos(ang)*hook,-len*t+.096*Math.sin(4.791*t),.26*t*Math.cos(ang+.45*k)+.131*Math.sin(ang)*hook))
              shoot(q)
              if(willow)chain.push(q)
              else trunk.segment(p,q,.0035,.002,wood,3)
              const rot=phi+l*2.39996+k
              const displacement=.071+.038*Math.cos(rot*4.63)
              const tip=q.clone().add(V(displacement*Math.sin(rot),-rnd(.106,.227),displacement*Math.cos(rot)))
              const width=rnd(.013,.023),colour=palette[Math.floor(random()*palette.length)]
              const tinge=.883+.149*Math.sin(ang*3.118+k*4.134)+.18*t
              const pigment=colour.clone().multiplyScalar(tinge)
              if(willow&&full&&Math.min(q.y,tip.y)<3.96){
                 tender.weight=t*t
                 tender.lance(q,tip,width,u,pigment)
              }else{
                 foliage.weight=willow?t*t:0
                 foliage.leaf(q,tip,width,u,pigment,!!full)
                 foliage.weight=0
              }
              p=q
            }
            if(willow)trunk.shoot(chain,wood,false)
          }
       }else{
          for(let k=0;k<(full?9:6);k++){
            const angle=k*2.399+ang
            const root=start.clone().lerp(end,rnd(.32,1))
            const tip=root.clone().addScaledVector(V(Math.cos(angle),rnd(-.92,.97),Math.sin(angle)),rnd(.21,.51))
            shoot(tip)
            trunk.segment(root,tip,.008,.002,wood,4)
            for(let l=0;l<(full?10:8);l++){
              const p=root.clone().lerp(tip,l/10),spin=angle+l*2.39996
              const q=p.clone().addScaledVector(V(Math.cos(spin),rnd(-1.3,.7),Math.sin(spin)),rnd(.119,.26))
              foliage.leaf(p,q,rnd(.038,.081),u,palette[Math.floor(random()*palette.length)],quay||!!full)
            }
          }
       }
     }
   }
 }
 const name=quay?'Willow foliage':'Lake leaves'
 const zones:{mesh:T.Mesh,detail:T.BufferGeometry,coarse:T.BufferGeometry,bend:number,sphere:T.Sphere}[]=[]
 const leaves:T.Mesh[]=[]
 for(const tree of trees){
   grove(tree)
    if(!ctx.lod&&!quay)continue
    if(quay){
      // Separate world bounds keep whole trees available for shadows and reflections.
      leaves.push(trunk.finish('Bark',true));trunk=new Stream()
    }
   const n=foliage.p.length/3,first=foliage.f.length
   for(const key of ['p','c','uv','bend'] as const)for(const v of tender[key])foliage[key].push(v)
   for(const k of tender.f)foliage.f.push(k+n)
   tender=new Stream()
   const mesh=foliage.finish(name)
   leaves.push(mesh)
    if(ctx.lod&&(tree[5]!==0||quay&&tree[4]===0)){
     // Fold only the raised midrib. Every leaf keeps its eight outline
     // vertices, colour, UV, angular spread and full-detail edge normals.
     const detail=mesh.geometry,coarse=new T.BufferGeometry()
     // Keep the lower willow shoots unchanged on both sides of the switch.
     if(n%9)throw Error('inconsistent leaf family')
     for(const [key,a] of Object.entries(detail.attributes)){
       const flat=a.array.slice(0,(a.count-n/9)*a.itemSize)
       for(let i=0;i<n/9;i++)flat.set(a.array.subarray(9*i*a.itemSize,(9*i+8)*a.itemSize),8*i*a.itemSize)
       flat.set(a.array.subarray(n*a.itemSize),8*n/9*a.itemSize)
       coarse.setAttribute(key,new T.BufferAttribute(flat,a.itemSize,a.normalized))
     }
     const ids=[]
     for(let i=0;i<n*8/9;i+=8)ids.push(i,i+1,i+7, i+1,i+2,i+7, i+2,i+6,i+7, i+2,i+3,i+6, i+3,i+5,i+6, i+3,i+4,i+5)
     for(let i=first;i<foliage.f.length;i++)ids.push(foliage.f[i]-n/9)
     coarse.setIndex(ids);coarse.computeBoundingSphere()
     zones.push({mesh,detail,coarse,bend:.34*(tree[4]===1?.022:.092),sphere:detail.boundingSphere!.clone()})
   }
   foliage=new Stream()
 }
 if(!ctx.lod&&!quay)leaves.push(foliage.finish(name))
 const objects=quay?leaves:[trunk.finish('Bark',true),...leaves]
 scene.add(...objects)
 if(quay){
    const weeds=new Stream()
    for(let j=0;j<77;j++){
      const x=rnd(-6.85,6.89),k=Math.floor(rnd(1,6)),y=.96-.16*k,z=1.75+.34*(k-1)
      if(Math.abs(x)<1.58||Math.abs(x-3)<.84)continue
      for(let i=0;i<17;i++){
        // Rosettes grow from the joint, not from the flat face of a slab.
        // Keep the external stream independent of tessellation and shader detail.
        const spread=.095+.069*Math.sin(x*7.)
        const whorl=i%4,wheel=i>>2
        let footing=x
        // Allow a fully inclined blade to clear the pier and the mooring.
        if(k===3||k===4)for(const post of [-5.99,-3.133,3.756,6.297]){
           const radius=(k===3?.225:.108)+.203+spread
           if(Math.abs(x-post)<radius)footing=post+Math.sign(x-post||1)*radius
        }
        let s=footing+spread*((whorl-1.6)*.57+.13*Math.sin(7*j+whorl*51.4))+rnd(-.006,.006)
        for(const at of [-5.5,-3.317,-1.134,1.049,3.232,5.415])if(Math.abs(s-at)<.027)s=at+Math.sign(s-at||1)*(.0295+.003*wheel)
        const start=V(s,y-.012,z+rnd(-.00083,.00037))
        const a=rnd(0,tau),scale=.813+.356*Math.cos(j*4.22)+.194*Math.sin(i*21.7)
        const reach=rnd(.022,.128)*scale,up=rnd(.045,.154)*scale
        const out=(rnd(.016,.098)*(.62+.38*Math.sin(a))+.017)*scale
        const hay=(j%4===2&&i%3===0)||i%11===1
        const width=rnd(.0029,.0091)*(.846+.266*scale)
        const color=hay?new T.Color('#927038'):palette[(i+j)%10]
        const turn=Math.sin(a*9.371+i*4.294),phase=7.851*i-j*1.73
        const arc=.016+reach*(hay?.496:.307)
        const curl=turn*(.581+.306*wheel)
        const sx=reach*Math.cos(a),sz=out+.019*scale
        const distance=Math.hypot(sx,sz),axis=V(-sz/distance,0,sx/distance)
        const center=(t:number)=>start.clone().add(V(
           sx*t*(.32+.68*t)+width*.77*Math.sin(Math.PI*t)*turn,
           (.012+up*(hay?.526:1))*t+arc*Math.sin(Math.PI*t*(hay?.976:1)),
           sz*t*(.32+.68*t)+.006*t))
        // One vertex per end, two tapered panels and a raised centre rib.
        // Parallel transport of the lateral axis keeps the tip from inverting.
        const rib=weeds.p.length/3
        weeds.add(start,color,.219,.5,0)
        const slices=18
        for(let h=1;h<slices;h++){
           const t=h/slices,p=center(t)
           const tangent=center(t+.001).sub(center(t-.001)).normalize()
           axis.addScaledVector(tangent,-axis.dot(tangent)).normalize()
           const r=axis.clone().applyAxisAngle(tangent,curl*t+.145*Math.sin(4.311*t+phase))
           const n=r.clone().cross(tangent).normalize()
           const side=width*Math.pow(Math.sin(t*Math.PI),.738)*(1.401-.966*t)
           const tone=.358+.765*(1-Math.exp(-3.6*t))
           for(let j=-1;j<=1;j++){
              const scallop=1+.071*j*Math.sin(12*t+phase)
              const q=p.clone().addScaledVector(r,side*j*scallop)
              if(!j)q.addScaledVector(n,side*(.321-.179*t))
              q.z=Math.max(q.z,z+.00053+.002*t)
              weeds.add(q,color,tone*(j?.879+.045*j:1.06),.5+j*.5,t)
           }
           const v=rib+1+(h-1)*3
           for(let u=v;u<v+2;u++)if(h===1)weeds.f.push(rib,u,u+1)
           else weeds.quad(u-3,u,u+1,u-2)
        }
        const e=weeds.p.length/3
        weeds.add(center(1),hay?color.clone().lerp(new T.Color('#bf9662'),.521):color,1.063,.5,1)
        weeds.f.push(e-3,e,e-2,e-2,e,e-1)
      }
    }
    const m=weeds.finish('Stone fern');objects.push(m);scene.add(m)
 }
 let changes=0,reclaimedBytes=0
 const axis=V(0,0,0),dir=V(0,0,0)
 function update(){
   if(!zones.length)return
   const {cam,renderer}=ctx
   cam.getWorldDirection(dir)
   const pixels=.5*renderer.domElement.height/Math.tan(cam.fov*Math.PI/360)
   for(const {mesh,detail,coarse,bend,sphere} of zones){
     const d=axis.copy(sphere.center).sub(cam.position).dot(dir)-sphere.radius
     const error=bend*pixels/Math.max(.01,d)
     // Hysteresis around one projected pixel. Do not drop geometry
     // behind the eye: reflections and shadow maps can still see it.
     const target=error<(mesh.geometry===coarse?.99:.82)?coarse:detail
     if(target===mesh.geometry)continue
     const old=mesh.geometry
     mesh.geometry=target
     reclaimedBytes+=(old.index?.array.byteLength||0)+Object.values(old.attributes).reduce((n,a)=>n+a.array.byteLength,0)
     old.dispose();changes++
   }
 }
 return {update,info:()=>({zones:zones.length,coarse:zones.filter(z=>z.mesh.geometry===z.coarse).length,changes,retiredBufferBytes:reclaimedBytes})}
}
