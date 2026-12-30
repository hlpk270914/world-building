import {settleElbow} from './elbow.mjs'
import * as T from 'three'
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js'
import {eachMesh,seed} from './core'
import {panelPattern,rememberCut,rememberSleeve} from './ref'
import {fit,rushHat,fitPilot,pilotStation} from './tailor'
import type {Context} from './core'
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
function action(root:T.Object3D,clips:T.AnimationClip[]){
 const mixer=new T.AnimationMixer(root)
 for(const c of clips){
   const ac=mixer.clipAction(c)
   ac.setLoop(T.LoopOnce,1);ac.clampWhenFinished=true;ac.play()
 }
 return {mixer,move(t:number){
   for(const a of clips){const ac=mixer.clipAction(a);ac.enabled=true;ac.paused=false;ac.time=t}
   mixer.update(0)
 }}
}
// Ease the padded shoulders into the upper arm. Work in the rest
// coordinates shared by the jacket, both edges of the placket, toggles
// and their stitching. Leave a full band around the neck and wrists.
function settleCloth(root:T.Object3D){
 const {abs,exp,sin,tanh}=Math,step=T.MathUtils.smoothstep
 const bell=(v:number)=>exp(-v*v)
 const crease=(v:number)=>.688*bell(.79*(v+1.47))+.396*bell(.936*(v-1.39))-bell(v)
 function cloth(x:number,y:number,z:number,out:T.Vector3){
    const X=x*1000,H=y*1000,Z=z*1000,u=abs(X)
    const waist=step(H,1026,1146)
    const active=waist*(1-step(u,274,365))*(1-step(H,1291,1327)*(1-step(u,87,136)))
    if(active<1.e-6)return out.set(x,y,z)
    const side=tanh(X*.051)
    const panel=1-step(u,158,249),sleeve=step(u,139,233)
    const arch=step(H,1148,1308)
    const tip=step(u,88,253)*arch
    const ridge=bell((u-183)/65)*step(H,1265,1362)
    const inset=step(u,31,197)*(8.4+6.5*arch)+5.1*tip
    const peak=sleeve*step(H,1181,1328)
    const tight=step(u,208,278)*(u-466.+.694*(H-933.))
    const taper=step(u,175,284)*(H-1496.+1.081*u)
    const dx=-side*(inset-.627*ridge+.043*tight)
    const dy=-(12.6+1.42*side)*tip-(2.9-.64*side)*ridge-3.73*peak-.047*taper
    const front=step(Z,46,111)
    const back=1-step(Z,-114,-41)
    const bust=panel*(.58+.42*bell((H-1231)/74))
    const slope=-(front*13.42-back*8.71)*bust
    const sleeveDepth=-(Z-8)*.126*sleeve*step(H,1076,1203)
    const forward=tip*(8.7-1.7*side)
    const strain=step(u,32,162)*(1-step(u,182,234))
    const cross=H+23*sin(.0171*X+.312)-.082*X
    const shoulder=H-.298*u-4.9*side-9.4*sin(.031*X+1.63)
    const armhole=step(H,1138,1237)*strain
    const draw=armhole*(5.79*crease((shoulder-1207)/14)+4.76*crease((shoulder-1237-.106*X)/12.2))
    const slack=panel*(4.19*crease((cross-1112)/14.8)+5.23*crease((cross-1161+12.*side)/13.7))
    const backfold=panel*(4.12*crease((H-1134+.246*X-21*sin(.015*X+.69))/17.)+6.32*crease((H-1229-.21*u+8.3*side)/15.2))
    const relax=front*(draw+slack)-back*backfold
    const dz=slope+sleeveDepth+forward+relax
    return out.set(x+.001*active*dx,y+.001*active*dy,z+.001*active*dz)
 }
 const panels=new Set(['Storm blue ramie','Oat linen','Indigo binding','Knot buttons'])
 eachMesh(root,o=>{
   if(!panels.has(o.material.name))return
   const g=o.geometry
   if(!g.boundingBox)g.computeBoundingBox()
   const box=g.boundingBox!
   if(box.max.y<1.026||box.min.x>.368||box.max.x<-.368)return
   sculpt(o,cloth,false)
 })
}
// Plant the longest stubble on actual face triangles, including at the
// silhouette. Shorter growth stays in the filtered skin material. All
// chosen source triangles are rigidly weighted to the head. Their
// expression offsets transport the roots by barycentric interpolation.
function bristles(root:T.Object3D,variation:number,pilot:boolean){
 const model=root.getObjectByName('Face_and_hands')
 if(!(model instanceof T.SkinnedMesh)||!model.parent)return
 const source=model.geometry,p=source.getAttribute('position'),n=source.getAttribute('normal')
 const anchor=source.getAttribute('_rest')||p
 const joints=source.getAttribute('skinIndex'),weights=source.getAttribute('skinWeight'),ix=source.index
 const id=model.skeleton.bones.findIndex((b:T.Bone)=>b.name==='head')
 if(!source.morphTargetsRelative||!ix||id<0)return
 const dp=source.morphAttributes.position||[],travel:number[][]=dp.map(()=>[])
 const rand=seed(variation),step=T.MathUtils.smoothstep
 const {abs,sin,cos,sqrt}=Math
 const loc:number[]=[],norm:number[]=[],tone:number[]=[],tex:number[]=[],skin:number[]=[],mix:number[]=[],tri:number[]=[]
 const A=V(),B=V(),C=V(),U=V(),S=V(),T0=V(),N=V(),base=V(),growth=V(),across=V(),tmp=V(),color=new T.Color()
 const vintage=pilot?.685:.164
 const rigid=(i:number)=>joints.getX(i)===id&&weights.getX(i)>.99999
 let count=0
 for(let e=0;e<ix.count;e+=3){
   const a=ix.getX(e),y0=anchor.getY(a)
   if(y0<1.394||y0>1.504||anchor.getZ(a)<.022)continue
   const b=ix.getX(e+1),c=ix.getX(e+2)
   if(!rigid(a)||!rigid(b)||!rigid(c))continue
   A.fromBufferAttribute(p,a);B.fromBufferAttribute(p,b);C.fromBufferAttribute(p,c)
   const area=.5e6*U.subVectors(B,A).cross(S.subVectors(C,A)).length()
   if(!Number.isFinite(area)||area>73.)continue
   const budget=Math.floor((pilot?.99:.445)*area+rand())
   for(let k=0;k<budget;k++){
     const r=sqrt(rand()),v=rand(),u0=1-r,u1=(1-v)*r,u2=v*r
     const pull=(attr:T.BufferAttribute|T.InterleavedBufferAttribute,out:T.Vector3)=>
       out.fromBufferAttribute(attr,a).multiplyScalar(u0).addScaledVector(T0.fromBufferAttribute(attr,b),u1).addScaledVector(T0.fromBufferAttribute(attr,c),u2)
     const rest=pull(anchor,U),x=1000*rest.x,X=abs(x),H=1000*rest.y,Z=1000*rest.z
     if(H<1402||H>1493||Z<28||X>74)continue
     const jaw=1440+.67*Math.max(0,X-15)+1.99*sin(x*.226+.64)+2.24*cos(X*.42+H*.107)
     const baseDensity=(1-step(H-jaw,-4,10))*step(Z,28,60)*step(H,1402,1419)
     const line=1466.-.12*X+1.4*cos(X*.183)
     const lip=(1-step(abs(H-line),1.9,6.2))*(1-step(X,16,23))*step(Z,122,136)*(.27+.73*step(X,1.2,5.8))
     const chin=(1-step(abs(H-1437),2,5))*(1-step(X,5,14))*step(Z,111,136)
     const edge=step(X,49,65)*step(Z,29,51)*(1-step(H,1467,1492))
     const density=Math.max(.81*baseDensity,.89*edge,lip,chin)*(1.-.22*sin(H*.437+X*.147)*sin(.139*x-.34*H))
     if(rand()>density||X<27&&H>1441&&H<1459||H>1471&&X<40)continue
     pull(n,N).normalize()
     if(N.z<-.52||N.y>.61||N.x*x<-6.)continue
     pull(p,base)
     const side=x>0?1:-1
     growth.set(side*(.21+.62*lip)+.57*(rand()-.5),-1.,.16+.62*(rand()-.5))
     growth.addScaledVector(N,-growth.dot(N)).normalize()
     if(growth.lengthSq()<.91)continue
     across.crossVectors(N,growth).normalize()
     const slope=rand()*.437+.247
     growth.addScaledVector(N,slope).normalize()
     const grey=rand()<.026+.227*vintage
     const under=1.-step(H+.037*X,1413,1449.)
     const cheek=step(X,11.,49.)*(1-step(H,1452,1487))
     const length=(.52+.51*rand()+.72*rand())*(pilot?2.76+3.3*under+1.4*lip+.61*cheek:1.2)*(.43+.683*step(density,.14,.87))
     const half=(.062+.063*rand())*(pilot?1.14:.905)
     const brightness=grey?1.04+rand()*1.12:.47+rand()*.69
     color.set(grey?'#cec8c2':'#2b211d').multiplyScalar(brightness)
     for(let j=0;j<dp.length;j++){
       pull(dp[j],tmp)
       const out=travel[j]
       for(let m=0;m<4;m++)out.push(tmp.x,tmp.y,tmp.z)
     }
     const start=loc.length/3
     for(let t=0;t<2;t++)for(let side=0;side<2;side++){
       const width=(side?1:-1)*half*(t?.147:1.)
       tmp.copy(base).addScaledVector(N,-.000072).addScaledVector(growth,.001*t*length).addScaledVector(across,.001*width)
       loc.push(tmp.x,tmp.y,tmp.z);norm.push(N.x,N.y,N.z);tone.push(color.r,color.g,color.b);tex.push(side,t)
       skin.push(id,0,0,0);mix.push(1,0,0,0)
     }
     tri.push(start,start+1,start+3,start,start+3,start+2)
     count++
   }
 }
 if(!count)return
 const g=new T.BufferGeometry(),float=(v:number[],k=3)=>new T.Float32BufferAttribute(v,k)
 g.setAttribute('position',float(loc));g.setAttribute('uv',float(tex,2));g.setAttribute('normal',float(norm))
 g.setAttribute('color',float(tone));g.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));g.setAttribute('skinWeight',float(mix,4));g.setIndex(tri)
 if(dp.length){
    g.morphTargetsRelative=true
    g.morphAttributes.position=travel.map(v=>float(v))
 }
 const m=new T.MeshStandardMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,roughness:.79,opacity:pilot?.92:.771})
 m.forceSinglePass=true;m.name='Guard hairs'
 const mesh=new T.SkinnedMesh(g,m)
 mesh.bind(model.skeleton,model.bindMatrix);mesh.name='Jaw growth'
 mesh.morphTargetDictionary=model.morphTargetDictionary
 mesh.morphTargetInfluences=model.morphTargetInfluences
 mesh.matrix.copy(model.matrix);mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale)
 mesh.receiveShadow=true;model.parent.add(mesh)
 return count
}
// Shape this keeper's own combed part after fitting the other patrons.
// Deform the cap, rooted undercoat, guide ribbons and shadow geometry
// together at rest. Millimetre elevations only: no cut into the skull.
// Carry frames by the local differential to keep the normal map aligned.
function combKeeper(root:T.Object3D){
 const {sin,cos,abs,sqrt}=Math,step=T.MathUtils.smoothstep
 const ripple=(p:number)=>1/(1+p*p)
 function swept(x:number,y:number,z:number,out:T.Vector3){
    out.set(x,y,z)
    if(y<1.448)return out
    const t=y-1.556,u=z-.046
    const n=1/sqrt(x*x+(t+.018)**2+u*u+.00009)
    const top=step(t,-.021,.041)
    const crest=step(t,.002,.062)
    const forward=step(u,-.038,.085)
    const banks=x+.03+.231*(z-.124)+.0068*sin(.79-19*z)-.167*t
    const split=ripple(banks/.0071),left=1-step(banks,-.019,.013)
    const finger=banks+.0053*sin(44*t+16*u+.63)+.0027*sin(98*x-43*t)
    const curl=sin(137*finger+.93+36*t-11*u)
    const tuft=.00145*curl+.000835*sin(239*finger-49*u+.617)+.000354*cos(355*finger+19*t)
    const volume=(.00569-.00257*left+.00182*sin(46*x+32*t-39*u)+tuft)*(1-.54*split)
    const bank=top*(.613+.387*forward)*(.5*(volume+sqrt(volume*volume+.000002))+.00117)
    // Project the longitudinal bend onto the scalp tangent plane.
    const side=crest*(.0024+.01018*forward)*(.937-1.32*left)*(.617+.383*ripple((x-.01)/.038))
    const bend=top*forward*(-.0005-.00582*ripple((finger-.016)/.016))*(1-.92*split)
    // Break the smooth reflection along the lower back and temples.
    // Angles follow the actual head in the neutral mesh. Both sides of
    // a strip and the cap under it share one continuous displacement.
    const pole=x*x+u*u
    const roundBack=step(y,1.448,1.494)*(1-step(u,.011,.046))*step(pole,.0023,.0046)
    const bay=Math.atan2(x,-u)
    const arc=bay-.185*sin(27.31*t+.62*bay+.312)+.083*sin(49.17*t+.734*bay)-1.398*t
    const bunch=sin(11.*arc+.543*sin(12.*bay+26.54*t)+.412)+.571*sin(23.*arc-.76*sin(21.27*t+1.16*bay))
    const comb=sin(42.*arc+.928*sin(bay*5.22+43.94*t)+.29)
    const tier=sin(x*49.6+u*38.13+12.*t+.219)
    const hollow=1-step(t,-.046,.054)
    const fall=roundBack*(.00117*bunch+.000692*comb-.000658*hollow+.000713*tier)
    const hat=1.-step(z,.062,.096)
    const wave=hat*crest*(.00139*sin(202.*finger+14.87*u-.537)+.00094*sin(71.*x+13.4*t-66.4*u+.23)+.00052*sin(328.*finger-.818+6.84*cos(17.66*u+8.2*t)))
    const lock=hat*crest*step(u,-.044,.074)*ripple((banks-.027)/.046)
    const cross=.00259*lock*tier+.00174*roundBack*sin(4.*arc-27.12*t)
    const along=.00267*roundBack*sin(3.*bay+39.17*t-.33)+.00238*lock*sin(108.74*finger+8.64*u)
    const lift=bank+fall+wave-((x*(side+cross)+bend*(t+.018)+u*along)*n)
    return out.set(x+side+cross+lift*x*n,y+bend+lift*(t+.018)*n,z+along+lift*u*n)
 }
 const a=V(),b=V(),c=V(),p=V(),v=V(),w=V(),J=new T.Matrix3(),N=new T.Matrix3()
 const d=.00003125
 // Select descending strips by their actual root and terminal edge.
 // Project the lengthened ends onto the neutral forehead, using the front
 // triangle in a small spatial grid. No image-space strokes.
 const facets=new Map<number,number[][]>()
 const bin=(x:number)=>Math.floor(x*100)
 eachMesh(root,o=>{
   if(!o.material.name.startsWith('Skin'))return
   const g=o.geometry,p=g.getAttribute('position'),ix=g.index
   if(!ix)return
   for(let i=0;i<ix.count;i+=3){
     const a=ix.getX(i),b=ix.getX(i+1),c=ix.getX(i+2)
     const ax=p.getX(a),ay=p.getY(a),az=p.getZ(a)
     if(ay<1.508||ay>1.626||Math.abs(ax)>.106||az<.033)continue
     const bx=p.getX(b),by=p.getY(b),bz=p.getZ(b),cx=p.getX(c),cy=p.getY(c),cz=p.getZ(c)
     const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
     if(Math.abs(det)<1e-12)continue
     const tri=[ax,ay,az,(cy-ay)/det,(ax-cx)/det,(ay-by)/det,(bx-ax)/det,bz-az,cz-az]
     for(let x=bin(Math.min(ax,bx,cx));x<=bin(Math.max(ax,bx,cx));x++){
       for(let y=bin(Math.min(ay,by,cy));y<=bin(Math.max(ay,by,cy));y++){
         const key=32*y+x,list=facets.get(key)
         if(list)list.push(tri)
         else facets.set(key,[tri])
       }
     }
   }
 })
 const front=(x:number,y:number)=>{
    let peak=0
    for(const p of facets.get(32*bin(y)+bin(x))||[]){
       const i=(x-p[0])*p[3]+(y-p[1])*p[4]
       const j=(x-p[0])*p[5]+(y-p[1])*p[6]
       if(i>=-1e-5&&j>=-1e-5&&i+j<=1.00001)peak=Math.max(peak,p[2]+i*p[7]+j*p[8])
    }
    return peak
 }
 let released=0
 function loosen(q:T.BufferGeometry){
   const dst=q.getAttribute('position'),normal=q.getAttribute('normal'),tan=q.getAttribute('tangent')
   const ix=q.index!.array
   const path=Array.from({length:9},()=>V())
   const left:number[]=[],right:number[]=[],width:number[]=[]
   const u=V(),e=V(),ar=V(),nt=V(),tangent=V(),bias=V()
   for(let first=0,end=0;first<ix.length;first=end){
      end=first+6
      while(end<ix.length&&ix[end]===ix[end-1]&&ix[end+1]===ix[end-4])end+=6
      if(end-first!==48)continue
      const root=ix[first]
      if(dst.getY(root)<1.559||dst.getY(root)>1.582||dst.getZ(root)<.101)continue
      let good=true
      left[0]=root;right[0]=ix[first+1]
      for(let k=0;k<8;k++){
        const a=first+6*k
        if(ix[a]!==ix[a+3]||ix[a+2]!==ix[a+4]){good=false;break}
        left[k+1]=ix[a+5];right[k+1]=ix[a+2]
      }
      if(!good)continue
      for(let k=0;k<9;k++){
        u.fromBufferAttribute(dst,left[k]);e.fromBufferAttribute(dst,right[k])
        path[k].addVectors(u,e).multiplyScalar(.5)
        width[k]=.5*u.distanceTo(e)
      }
      const {x,y,z}=path[0],limit=path[8]
      if(limit.y-y>-.0024||Math.abs(x)>.051||z-front(x,y)>.0046||width[8]>width[0]*.27)continue
      const peak=(s:number,c:number)=>Math.exp(-(((x-s)/c)**2))
      const weight=.781*peak(.0198,.00714)+.74*peak(-.0298,.0092)+.514*peak(-.005,.0047)+.476*peak(.041,.005)
      const seed=.5+.5*sin(x*40279+y*17371)
      const amount=step(weight,.076,.761)*(.71+.29*seed)
      if(amount<.094)continue
      const bent=(x>-.027?1:-1)*amount
      const lose=amount*(.0062+.0104*weight+.0036*seed),flex=cos(194*x-37*y)
      for(let k=1;k<9;k++){
         const t=k/8,p=path[k],m=t*t*(2-t)
         const lift=p.z-front(p.x,p.y)
         p.x+=bent*((.0063+.0037*flex)*m+.0034*(flex+.62)*sin(3.14159*t))
         p.y-=lose*m
         const depth=front(p.x,p.y)
         if(depth<.081||lift>.017||p.y<1.538){good=false;break}
         p.z=depth+Math.max(.00026,Math.min(.0046,lift))+amount*(.00387*sin(t*Math.PI)+.00183*t)
      }
      if(!good)continue
      for(let i=1;i<9;i++){
         tangent.subVectors(path[Math.min(8,i+1)],path[i-1]).normalize()
         const point=path[i]
         nt.set(point.x,point.y-1.542,point.z-.047).normalize()
         ar.crossVectors(tangent,nt).normalize()
         bias.subVectors(e.fromBufferAttribute(dst,right[i]),u.fromBufferAttribute(dst,left[i]))
         if(ar.dot(bias)<0)ar.negate()
         nt.crossVectors(ar,tangent).normalize()
         const size=width[i]*(1+.181*amount)
         for(const j of [left[i],right[i]]){
            u.copy(point).addScaledVector(ar,j===left[i]?-size:size)
            dst.setXYZ(j,u.x,u.y,u.z);normal.setXYZ(j,nt.x,nt.y,nt.z)
            if(tan)tan.setXYZ(j,ar.x,ar.y,ar.z)
         }
      }
      released++
   }
 }
 const groom=['Soft black','Warm black','Dormant silver','Hair','Sable undercoat']
 eachMesh(root,o=>{
    if(!groom.includes(o.material.name))return
    const g=o.geometry,q=new T.BufferGeometry()
    if(!g.index||Object.keys(g.morphAttributes).length||g.groups.length)throw Error('keeper crown topology')
    q.name=g.name;q.setIndex(g.index)
    for(const [k,v] of Object.entries(g.attributes))q.setAttribute(k,v)
    const P=g.getAttribute('position'),U=g.getAttribute('normal'),Tg=g.getAttribute('tangent')
    const count=P.count
    const attr=(width:number)=>new T.BufferAttribute(new Float32Array(count*width),width)
    const dst=attr(3),norm=attr(3),tan=Tg?attr(4):null
    for(let i=0;i<count;i++){
       const x=P.getX(i),y=P.getY(i),z=P.getZ(i)
       swept(x,y,z,p);dst.setXYZ(i,p.x,p.y,p.z)
       v.fromBufferAttribute(U,i)
       if(tan)w.fromBufferAttribute(Tg,i)
       if(y>=1.448){
          swept(x+d,y,z,a).sub(p);swept(x,y+d,z,b).sub(p);swept(x,y,z+d,c).sub(p)
          J.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z).multiplyScalar(1/d)
          if(!(J.determinant()>.01))throw Error('reversed crown differential')
          v.applyMatrix3(N.copy(J).invert().transpose()).normalize()
          if(tan)w.applyMatrix3(J).normalize()
       }
       norm.setXYZ(i,v.x,v.y,v.z)
       if(tan)tan.setXYZW(i,w.x,w.y,w.z,Tg.getW(i))
    }
    if(/^(Warm black|Soft black|Dormant silver)$/.test(o.material.name)){
       // Lift a subset of existing guide locks between their two roots.
       // Transport both edges as a unit. Optional reorderers are allowed
       // to scramble the strip order: leave those strands untouched.
       const ix=g.index.array
       let strand=0
       for(let first=0,end=0;first<ix.length;first=end){
          end=first+6
          while(end<ix.length&&ix[end]===ix[end-1]&&ix[end+1]===ix[end-4])end+=6
          strand++
          if(end-first<24||end>ix.length)continue
          const id=ix[first],sy=P.getY(id)
          if(sy<1.451)continue
          let good=true
          for(let k=first;k<end;k+=6){
             if(ix[k]!==ix[k+3]||ix[k+2]!==ix[k+4]||Math.abs(ix[k]-ix[k+1])!==1||Math.abs(ix[k+5]-ix[k+2])!==1){good=false;break}
          }
          if(!good)continue
          const rand=(m:number)=>{const t=sin(strand*37.817+m*.612+sy*83)*35741.59;return t-Math.floor(t)}
          const z=rand(3),tilt=rand(12)-.5
          if(sy>=1.451&&sy<1.622&&P.getZ(id)<.071&&z>.181){
             // The short locks around the neck do not run in parallel.
             // Release both edges together. The attached ends remain fixed.
             const density=step(sy,1.451,1.483)*(1-step(P.getZ(id),.018,.071))
             const thickness=.00057+.00496*rand(7)**1.87
             const offset=(rand(6)-.5)*.0114,phase=rand(17)*6.28319
             const endLean=rand(14)-.5
             for(let k=first+6;k<end;k+=6){
               const x=ix[k],y=ix[k+1],t=(k-first)/(end-first)
               const mid=sin(Math.PI*t)*density
               const radius=mid*thickness*(.693+.349*sin(6.08*t+phase))
               const lean=mid*(offset*t+(.00081+.00121*endLean)*sin(t*4.5+phase))
               p.fromBufferAttribute(dst,x).sub(a.set(0,1.536,.044)).normalize()
               const dragX=p.z*lean,dragZ=-p.x*lean
               p.multiplyScalar(radius)
               p.x+=dragX;p.z+=dragZ;p.y+=endLean*mid*.00456
               for(const j of [x,y]){
                 b.fromBufferAttribute(dst,j).add(p);dst.setXYZ(j,b.x,b.y,b.z)
               }
             }
          }
          const front=P.getZ(id)>.097
          if(sy<1.556||z<(front?.612:.448))continue
          const dy=(front?.00055+.0085*((z-.612)/.388)**3:.00082+.0097*((z-.448)/.552)**3)*step(sy,1.556,1.582)
          for(let k=first+6;k<end;k+=6){
             const x=ix[k],y=ix[k+1],t=(k-first)/(end-first)
             const l=sin(Math.PI*t)*dy
             p.fromBufferAttribute(dst,x).sub(a.set(0,1.538,.046)).normalize()
             p.x+=1.18*tilt+.196*sin(t*4.8+rand(9)*6.28);p.z+=.62*tilt*sin(3*t)
             p.multiplyScalar(l)
             for(const j of [x,y]){
               b.fromBufferAttribute(dst,j).add(p);dst.setXYZ(j,b.x,b.y,b.z)
             }
          }
       }
    }
    q.setAttribute('position',dst);q.setAttribute('normal',norm)
    if(tan)q.setAttribute('tangent',tan)
    if(/^(Warm black|Soft black)$/.test(o.material.name))loosen(q)
    q.computeBoundingBox();q.computeBoundingSphere()
    o.geometry=q
 })
 // An imported mesh may have a different triangle order. Retain any
 // unrecognised guides exactly as loaded. Expose the count for review.
 root.userData.freeTips=released
}
// A narrow bridge and a heavier, windward cheek on the ferryman. Fit in
// his own head coordinates after the broader changes in tailor.fit. Keep
// the original chart for pigmentation and follicle placement.
function ferryPlanes(root:T.Object3D){
 const {exp,tanh,abs}=Math,step=T.MathUtils.smoothstep
 const warp=(x:number,y:number,z:number,out:T.Vector3)=>{
    out.set(x,y,z)
    if(y<=1.395||y>=1.517||z<=.033||abs(x)>.094)return out
    const X=x*1000,H=y*1000,Z=z*1000,u=abs(X),s=tanh(X*.147)
    const bell=(x:number,y:number,w:number,h:number)=>{
       const a=(u-x)/w,b=(H-y)/h
       return exp(-a*a-b*b)
    }
    const jaw=step(H,1395,1414)*(1.-step(H,1510,1517))*(1.-step(u,76,94))
    const rim=jaw*step(Z,33,104),front=jaw*step(Z,99,132)
    const shallow=bell(59,1465,22,22)
    const pull=bell(46,1444,23,12)
    const malar=bell(49,1493,19,10)
    const tendon=bell(48,1474,12,31)
    const edge=bell(72,1461,12,43)
    const mouth=bell(23,1443.5,11,9)
    const chin=bell(1,1416,23,11)
    const crease=bell(4,1428.9,14,4.3)
    const lips=bell(8,1443.8,16,6.87)
    const bridge=bell(0,1493.4,9.2,16.3)
    const tip=bell(1,1477.6,10.23,6.86)
    const wing=bell(16,1477.5,5.4,7.1)
    const arch=bell(11.7,1471.6,4.34,2.013)
    const ridge=20.3+.349*(1475-H)+1.14*s
    const fold=bell(ridge,1460,3.5,16.7)
    const cheek=bell(ridge+7,1462,8.61,19.72)
    const tearLine=1505.7+.0111*(u-36)*(u-36)+.53*s
    const pouch=bell(34,tearLine+4.28,15.31,3.64)
    const trough=bell(34,tearLine,16,2.91)
    const wingbone=bell(47,1501,15,7.29)
    const dx=rim*(s*(-3.36*shallow+1.26*pull-1.42*tendon-3.88*edge-.76*malar)
          -.839*pull+.5*edge+.59*malar)
       +front*(s*(1.42*chin+1.313*mouth+.61*wing)-.48*bridge-.888*tip+.46*lips)
    const dy=rim*(-1.654*shallow-1.24*pull+(.765+.89*s)*malar)
       +front*((-2.068-1.175*s)*mouth-1.49*chin+.222*crease-2.164*tip-.542*wing
          +.59*arch-.88*cheek+.491*lips*tanh((1443.8-H)*.392))
    const dz=rim*(-3.14*shallow-1.05*pull+(.969+.347*s)*malar-.678*tendon)
       +front*(1.01*chin-1.28*crease-1.52*mouth-.71*lips+2.037*bridge+2.281*tip
          +.838*wing-1.091*arch-.94*fold+1.26*cheek+.82*pouch-.41*trough+.65*wingbone)
    return out.set(x+dx*.001,y+dy*.001,z+dz*.001)
 }
 eachMesh(root,o=>{
   if(o.material.name.startsWith('Skin'))sculpt(o,warp,true)
 })
 // The low, translucent base contributes the shadow below individual
 // fibres. Change the distal sections only. The roots and both brow
 // channels follow the same mesh and retain the fitted placement.
 const brows=seed(661281)
 eachMesh(root,o=>{
    if(o.material.name==='Eyebrows')o.material.opacity=.296
    if(o.name!=='Brow_fibres')return
    const g=o.geometry,p=g.getAttribute('position'),tex=g.getAttribute('uv')
    if(!tex||p.count%10!==0)return
    for(let i=0;i<p.count;i++){
       if(tex.getY(i)!==1-((i%10)>>1)*.25||tex.getX(i)!==(i&1))return
    }
    const color=new Float32Array(p.count*3),tint=new T.Color()
    for(let i=0;i<p.count;i+=10){
       const x=p.getX(i),side=x>0?1:-1,a=step(abs(x),.014,.048)
       const sweep=.65+.51*a+.56*(brows()-.5)
       const lift=.59+.82*exp(-((abs(x)-.016)**2)/.000109)+.77*(brows()-.5)
       const fringe=(brows()-.464)*2.41-sweep*a+.42*side
       const white=brows()<.096
       tint.set(white?'#b3a9a0':'#261c19').multiplyScalar(.66+.93*brows())
       for(let k=0;k<10;k++){
          const j=i+k,t=1-tex.getY(j)
          p.setXYZ(j,p.getX(j)+.00048*t*t*sweep*side,
               p.getY(j)+.001*t*(lift+fringe*t),
               p.getZ(j)+.00126*t*(lift+.6*a))
          color.set([tint.r,tint.g,tint.b],j*3)
       }
    }
    o.material.color.set(0xffffff);o.material.vertexColors=true;o.material.opacity=.838
    g.setAttribute('color',new T.BufferAttribute(color,3))
    g.computeBoundingBox();g.computeBoundingSphere()
 })
}
// Reshape the keeper without changing the exported elbow and finger
// contacts. Units inside the field are millimetres in the neutral pose.
function expressionPlanes(root:T.Object3D){
 const {abs,exp,tanh}=Math,step=T.MathUtils.smoothstep
 const warp=(x:number,y:number,z:number,out:T.Vector3)=>{
    out.set(x,y,z)
    if(y<=1.398||y>=1.516||z<=.037||abs(x)>.091)return out
    const X=x*1000,H=y*1000,Z=z*1000,u=abs(X)
    const bell=(x:number,y:number,w:number,h:number)=>{
       const i=(u-x)/w,j=(H-y)/h
       return exp(-i*i-j*j)
    }
    const signed=tanh(X*.113)
    const protect=step(H,1398,1417)*(1-step(H,1505,1516))*(1-step(u,66,87))
    const rim=protect*step(Z,37,91)
    const front=protect*step(Z,96,129)
    const corner=bell(21.7,1451.52,10.61,9.96)
    const chin=bell(1.3,1422.4,23.64,13.44)
    const cheek=bell(38.,1495.6,16.9,12.8)
    const tendon=bell(48.,1457.,17.16,19.55)
    const wing=bell(12.66,1479.5,6.288,4.846)
    const span=bell(15.,1449.5,19.56,13.27)
    const fold=bell(4.68,1443.6,11.682,4.41)
    const upper=bell(4.21,1452.6,12.9,3.16)
    const bridge=bell(2.,1485.,9.63,13.31)
    const tip=bell(0.,1481.4,8.641,5.78)
    // Carry the plane down and back from the cheekbone, releasing it
    // into the jaw. Keep clear of the ear, the eye aperture and the mouth.
    // Parameters in millimetres in the neutral mesh.
    // Join the oblique trough to the upper cheek. The last few
    // millimetres of the lid retain the original closure targets.
    const orbital=step(Z,105,126)*step(u,10,19)*(1-step(u,42,54))
       *step(H,1485,1496)*(1-step(H,1514.06,1516.))
    const outer=u-29.72
    const hTrough=H-(1508.8+.0731*outer+.008*outer*outer+.43*signed)
    const lowerRoll=Math.exp(-((hTrough-4.9)**2)/11.-(outer**2)/163)
    const transition=Math.exp(-((hTrough+.15)**2)/23.-(outer**2)/194)
    const canine=bell(15.8,1453.6,7.91,7.56)
    const seal=bell(.0,1448.64,4.73,6.91)
    const commissure=bell(23.8,1449.12,6.48,7.55)
    const philtral=bell(4.46,1463.59,2.71,6.43)
    const cheekFold=bell(26.67-.41*(H-1452.),1464.,4.,12.49)
    const masseter=bell(51.3,1456.,18.44,14.12)
    const hollow=bell(41.13,1473.8,14.7,15.0)
    const surface=step(u,25,47)*(1.-step(u,61,70))*step(Z,33,58)
    const convergence=bell(38.1,1443.,14.73,13.11)
    const mentum=bell(22.26,1427.94,16.9,12.6)
    const jawPlane=protect*surface
    const sideX=jawPlane*(-(3.23-.31*signed)*masseter-1.986*hollow-.89*convergence)
    const chinX=front*(1.699*mentum-.33*chin)
    const dx=front*signed*(.66*canine+.55*commissure)
       +rim*(signed*(-.394*tendon-1.27*cheek-.329*chin)+.296*tendon-.73*chin)+signed*(sideX+chinX)
       +front*(signed*(1.293*corner+.478*span+.722*wing)-.73*bridge+.29*corner)
    const dy=front*(1.036*seal-.457*canine-(.768+.223*signed)*commissure-.372*upper)
       +rim*((.29+.58*signed)*tendon+(.27-.57*signed)*cheek-.795*chin)
       +jawPlane*((1.74-.559*signed)*masseter+.827*convergence)+.752*front*mentum
       +front*((.69-1.116*signed)*corner+.32*upper-.21*fold+.47*tip-.382*wing)
    const dz=orbital*((.714-.106*signed)*transition-(.622+.073*signed)*lowerRoll)
       +front*(.488*philtral+.21*canine+.15*seal-.513*commissure-.443*cheekFold+.299*wing)
       +rim*((.148+.149*signed)*tendon+(.673+.36*signed)*cheek+1.173*chin)
       -jawPlane*(1.356*hollow+.811*masseter+.984*convergence)
       +front*(.98*bell(12.7,1427.11,12.23,9.7)-.866*bell(2.8,1436.13,11.35,3.79))
       +front*(.65*tip-.14*bridge+.449*wing-.42*upper+.659*fold-1.071*corner
          -.641*bell(2.3,1438.1,14.2,4.021)-.48*bell(.0,1425.7,4.1,5.3))
    // The alar cartilage turns around the vestibule, and the inner
    // margin advances toward the tip. Move the actual surface and carry
    // the local mapping through the morph positions and their normals.
    const depth=(Z-145.19)/4.75
    const rel=(u-8.76+.663*depth-.176*signed)/4.22
    const trim=step(Z,135.3,140.7)*step(H,1470.3,1474.8)*(1.-step(H,1484.7,1493.4))
    const well=trim*exp(-rel*rel-depth*depth)
    const edge=bell(14.22,1478.83,3.93,4.85)*step(Z,135.97,143.18)
    const ring=bell(10.06,1478.76,7.43,5.9)*exp(-((Z-147.481)**2)/45)
    const convex=bell(9.17,1488.53,5.13,8.79)*step(Z,139.7,146.91)
    const crura=bell(3.61,1476.31,2.16,4.62)*step(Z,139.66,143.18)
    const asym=tip+.82*bridge+.21*convex
    const wingX=-well*(.946*depth+.95*rel+.714*depth*rel)+.516*edge+.294*convex
    const wingY=.32*well-.568*edge-.562*crura+.447*ring*depth+.57*convex
    const wingZ=well*(.43-.61*rel+.65*depth)+.472*tip-.181*edge-.49*convex
    const hollowX=front*(-.42*asym+signed*wingX)
    const hollowY=front*(wingY+signed*(.193*edge+.453*ring))
    const hollowZ=front*(wingZ+signed*(.246*convex-.231*edge))
    // Soften the transition from the upper lip to the philtrum.
    // The two upper lobes turn up very slightly at the centre and
    // meet different pulls at the corners. Keep the mucosa behind
    // them on the same displacement field through the lip seal.
    const mouthPlane=step(Z,112.,131.)*step(H,1401.,1414.)*(1.-step(H,1471.,1479.))
    const upperLip=bell(2.7,1457.27,15.6,7.23)
    const lowerLip=bell(3.1,1443.23,14.96,5.98)
    const cupidsBow=bell(4.92,1456.43,3.71,4.77)
    const split=bell(.1,1458.25,2.13,3.88)
    const cleft=bell(.2,1449.01,4.21,4.29)
    const sweep=bell(14.56,1450.21,6.71,6.21)
    const angle=bell(20.43,1451.87,6.8,6.6)
    const cheekPull=bell(30.2,1457.3,9.31,9.67)
    const tension=bell(7.25,1443.87,6.87,3.82)
    const chinPad=bell(4.3,1424.18,19.47,9.46)
    const lipX=mouthPlane*(signed*(-1.326*angle-.413*cheekPull-.331*sweep)-.159*cleft)
    const lipY=mouthPlane*((.773+.578*signed)*angle+.27*cheekPull-.708*sweep
                  +.552*cupidsBow-.327*split-.76*cleft+.306*lowerLip-.363*upperLip)
    const lipZ=mouthPlane*(-2.416*upperLip-1.631*lowerLip-.387*split+.37*cupidsBow
                  +.304*tension-.567*angle-.297*cheekPull+.666*chinPad-.543*cleft)
    return out.set(x+.001*(dx+hollowX+lipX),y+.001*(dy+hollowY+lipY),z+.001*(dz+hollowZ+lipZ))
 }
 eachMesh(root,o=>{
   if(o.material.name.startsWith('Skin'))sculpt(o,warp,true)
 })
}
// Apply one rest-space deformation to the basis, every relative target
// and the shading frame. Preserve the existing skin weights and UVs.
function sculpt(o:T.Mesh,warp:(x:number,y:number,z:number,out:T.Vector3)=>T.Vector3,face:boolean){
   const source=o.geometry,geom=source.clone(),p=source.getAttribute('position')
   const q=geom.getAttribute('position'),normal=geom.getAttribute('normal'),tan=geom.getAttribute('tangent')
   if(geom.morphAttributes.position?.length&&!geom.morphTargetsRelative)throw Error('Absolute expression channels')
   const dp=geom.morphAttributes.position??[],dn=geom.morphAttributes.normal??[]
   const point=V(),value=V(),a=V(),b=V(),c=V(),tp=V(),J=new T.Matrix3(),N=new T.Matrix3()
   const d=.00002
   for(let i=0;i<p.count;i++){
     const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
     if(face?(y<1.39||y>1.52||z<.024||Math.abs(x)>.1):(y<1.021||Math.abs(x)>.373))continue
     warp(x,y,z,point)
     warp(x+d,y,z,a).sub(point);warp(x,y+d,z,b).sub(point);warp(x,y,z+d,c).sub(point)
     J.set(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z).multiplyScalar(1/d)
     if(!(J.determinant()>.32))throw Error('Folding field')
     N.copy(J).invert().transpose()
     const n0=a.fromBufferAttribute(normal,i)
     const n1=b.copy(n0).applyMatrix3(N).normalize()
     for(const ch of dn){
       tp.fromBufferAttribute(ch,i).add(n0).applyMatrix3(N).normalize().sub(n1)
       ch.setXYZ(i,tp.x,tp.y,tp.z)
     }
     if(tan){
       tp.fromBufferAttribute(tan,i).applyMatrix3(J).normalize()
       tan.setXYZ(i,tp.x,tp.y,tp.z)
     }
     for(const ch of dp){
       warp(x+ch.getX(i),y+ch.getY(i),z+ch.getZ(i),value).sub(point)
       ch.setXYZ(i,value.x,value.y,value.z)
     }
     q.setXYZ(i,point.x,point.y,point.z)
     normal.setXYZ(i,n1.x,n1.y,n1.z)
   }
   if(face)geom.setAttribute('_rest',source.getAttribute('_rest')||p)
   rememberCut(geom,source)
   geom.computeBoundingBox();geom.computeBoundingSphere()
   o.geometry=geom
}
function skin(root:T.Object3D){
 const done=new Set()
 eachMesh(root,o=>{
   o.castShadow=true;o.receiveShadow=true
   // Use conservative dynamic bounds once the pose has been sampled.
   o.frustumCulled=false
   const m=o.material
   if(done.has(m))return
   done.add(m)
   if(m.map)m.map.anisotropy=8
   // Keep the actor's authored base-colour factors. Transfer the calibration
   // of the white-backed eye and hair maps as gains, never as replacements.
   if(m.name==='Eyes'){m.roughness*=.183/.26;m.color.multiply(new T.Color('#f1f0e7'))}
   const density=({'Soft black':.492,'Warm black':.561,'Dormant silver':.371,'Guard hairs':.462} as Record<string,number>)[m.name]
   if(density){
     m.side=T.DoubleSide;m.transparent=true;m.opacity=density;m.depthWrite=false;m.forceSinglePass=true;m.roughness=.767
     if(m.name==='Guard hairs')o.castShadow=false
   }
   if(m.name==='Sable undercoat'){
     if(!o.geometry.getAttribute('_bud'))throw Error('missing hairline coordinates')
     m.side=T.DoubleSide;m.transparent=true;m.depthWrite=false;m.forceSinglePass=true
     o.renderOrder=-2
   }
   if(m.name==='Hair'||m.name.startsWith('Eye')&&m.name!=='Eyes'){
     const hair=m.name==='Hair'
     m.alphaTest=hair?.012:.014;m.opacity=hair?1:m.name==='Eyelashes'?.687:.171
     m.alphaToCoverage=false;m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide
     // The opaque head provides the depth stop. Blend the fine ends of the
     // cut into its surface before drawing the outer wisps.
     if(hair){o.renderOrder=-1;const g=o.geometry;if(!g.getAttribute('_nape'))g.setAttribute('_nape',new T.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1),1))}
     if(m.name!=='Eyelashes'){
       m.roughness*=hair?.681/.62:.794/.62
       m.color.multiply(new T.Color(hair?'#806b60':'#49362f'))
     }
     if(m.name==='Eyebrows'){o.castShadow=false;m.forceSinglePass=true}
     if(m.name==='Eyelashes'){
       // Very fine tapered geometry. No dithered depth writes on the skin.
       m.forceSinglePass=true;o.castShadow=false
     }
   }
   if(m.name.startsWith('Skin'))m.roughness=.487
   if(m.name==='Shoes')m.roughness*=.81/.815
 })
}
function aim(bone:T.Object3D,joint:T.Object3D,target:T.Vector3){
 const pivot=bone.getWorldPosition(V()),dir=joint.getWorldPosition(V()).sub(pivot).normalize()
 const q=new T.Quaternion().setFromUnitVectors(dir,target.clone().sub(pivot).normalize())
 const p=bone.parent!.getWorldQuaternion(new T.Quaternion())
 bone.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p));bone.updateMatrixWorld(true)
}
function reach(arm:T.Object3D,elbow:T.Object3D,hand:T.Object3D,goal:T.Vector3,pole:T.Vector3){
 const origin=arm.getWorldPosition(V()),joint=elbow.getWorldPosition(V()),end=hand.getWorldPosition(V())
 const a=joint.distanceTo(origin),b=end.distanceTo(joint)
 const n=goal.clone().sub(origin).normalize(),d=Math.min(a+b-.00001,Math.max(.01,goal.distanceTo(origin)))
 const h=Math.max(-a,Math.min(a,(d*d+a*a-b*b)/(2*d)))
 const bend=pole.addScaledVector(n,-n.dot(pole)).normalize()
 const target=origin.clone().addScaledVector(n,h).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-h*h)))
 aim(arm,elbow,target);aim(elbow,hand,goal)
}
// Make a single frame about the tool axis. The back and sides of each
// finger curl along tangents to the shaft, independently of camera position.
function rotateWorld(bone:T.Object3D,q:T.Quaternion){
 const p=bone.parent!.getWorldQuaternion(new T.Quaternion())
 bone.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p));bone.updateMatrixWorld(true)
}
function toolGrip(chain:T.Object3D[],digits:T.Object3D[][],goal:T.Vector3,x:T.Vector3,up:T.Vector3,z:T.Vector3,i:number,r:number,tuning:number[],lift:number){
 const [a,e,h,m]=chain
 const side=i?1:-1
 const palmLength=m.getWorldPosition(V()).distanceTo(h.getWorldPosition(V()))
 const base=goal.clone().addScaledVector(up,r+tuning[0]*.001).addScaledVector(z,tuning[1]*.001)
 const wrist=base.clone().addScaledVector(z,palmLength*.975).addScaledVector(up,palmLength*.224)
 // Allocate the last centimetre of a high stroke to the shoulder girdle.
 // Rotate the clavicle about the sternum, preserving both arm lengths.
 const clavicle=a.parent!,u=a.getWorldPosition(V()),w=e.getWorldPosition(V()),end=h.getWorldPosition(V())
 const span=u.distanceTo(w)+w.distanceTo(end)
 if(u.distanceTo(wrist)>span-.007){
   const root=clavicle.getWorldPosition(V()),lever=u.sub(root),r=lever.length()
   const dir=wrist.clone().sub(root),d=dir.length()
   dir.normalize()
   const across=lever.dot(dir),cos=(d*d+r*r-(span-.004)**2)/(2*d)
   const delta=cos-across
   const next=T.MathUtils.clamp(across+.5*(delta+Math.sqrt(delta*delta+.000016)),-r+.0001,r-.0001)
   const tangent=lever.addScaledVector(dir,-across).normalize()
   aim(clavicle,a,root.addScaledVector(dir,next).addScaledVector(tangent,Math.sqrt(Math.max(0,r*r-next*next))))
 }
 reach(a,e,h,wrist,x.clone().multiplyScalar(-side*(1-.35*lift)).addScaledVector(up,-.46-.75*lift).addScaledVector(z,.572-.512*lift))
 aim(h,m,base)
 const lat=digits[1][0].getWorldPosition(V()).sub(digits[4][0].getWorldPosition(V()))
 const axis=m.getWorldPosition(V()).sub(h.getWorldPosition(V())).normalize()
 lat.addScaledVector(axis,-lat.dot(axis)).normalize()
 const want=x.clone().multiplyScalar(side)
 want.addScaledVector(axis,-axis.dot(want)).normalize()
 const theta=Math.atan2(axis.dot(lat.clone().cross(want)),lat.dot(want))
 rotateWorld(h,new T.Quaternion().setFromAxisAngle(axis,theta))
 let maximum=0,penetration=0
 for(const [k,d]of digits.entries()){
   for(let j=0;j<2;j++){
     const p=d[j].getWorldPosition(V()),rel=p.clone().sub(goal)
     const y=rel.dot(up),w=rel.dot(z)
     const distance=Math.max(.00001,Math.hypot(y,w))
     let dir
     if(k===0){
       const tip=goal.clone().addScaledVector(x,side*(j?.034:.044)).addScaledVector(up,j?-.015:.019).addScaledVector(z,r+.001*(j?tuning[3]:tuning[2]))
       dir=tip.sub(p)
     }else{
       const beta=Math.min(1,(r+tuning[k*3+1+j]*.001)/distance),cos=-Math.sqrt(1-beta*beta)
       dir=up.clone().multiplyScalar((cos*y+beta*w)/distance).addScaledVector(z,(cos*w-beta*y)/distance)
     }
     aim(d[j],d[j+1],p.clone().add(dir))
     const stop=d[j+1].getWorldPosition(V()),du=stop.clone().sub(p)
     const dy=du.dot(up),dz=du.dot(z)
     const a=T.MathUtils.clamp(-(dy*y+dz*w)/(dy*dy+dz*dz+.0000001),0,1)
     const min=Math.hypot(y+a*dy,w+a*dz)
     if(k!==0)penetration=Math.max(penetration,r-min)
     if(k===2&&j===0)maximum=Math.max(maximum,Math.abs(min-(r+tuning[k*3+1]*.001)))
   }
   const nail=d[2]
   rotateWorld(nail,new T.Quaternion().setFromAxisAngle(x,k===0?.321:tuning[k*3+3]))
 }
 return {error:maximum,penetration,wrist:wrist.distanceTo(h.getWorldPosition(V()))}
}
export function cast(ctx:Context,hull:T.Group,scull:T.Group,lamp:T.Group,pavements:T.Box3[],station:ReturnType<typeof pilotStation>,hidden:(f:T.Frustum,b:T.Box3)=>boolean){
 const model=ctx.actor,stage=ctx.config.geometry.floor
 const actor=model.scene as T.Group
 actor.position.y=stage;actor.userData.dynamic=true
 skin(actor);ctx.scene.add(actor)
 const dye=new Set<T.Color>()
 eachMesh(actor,o=>{if(o.material.name==='Storm blue ramie')dye.add(o.material.color)})
 const act=action(actor,model.animations)
 const motion=ctx.motion,bowl=ctx.world.getObjectByName('TeaBowl')!
 const touch=actor.getObjectByName('middle_01_l')!
 const feet=['foot_l','foot_r'].map(name=>actor.getObjectByName(name)!)
 const footBind=feet.map(n=>{
    let bind:T.Matrix4|undefined
    actor.traverse(o=>{
      if(!bind&&o instanceof T.SkinnedMesh){
         const j=o.skeleton.bones.indexOf(n as T.Bone)
         if(j>=0)bind=o.skeleton.boneInverses[j]
      }
    })
    if(!bind)throw Error('missing foot inverse')
    return bind as T.Matrix4
 })
 const heelBind=footBind.map(inv=>{const p=V().setFromMatrixPosition(inv.clone().invert());p.y-=motion.checks[0][2][1];p.z-=.022;return p})
 const heelLocal=heelBind.map((p,i)=>p.clone().applyMatrix4(footBind[i]))
 const toeLocal=heelBind.map((p,i)=>p.clone().add(V(Math.sign(p.x)*.004,.0004,.17)).applyMatrix4(footBind[i]))
 const face=actor.getObjectByName('head')!,hand=actor.getObjectByName('hand_r')!
 if(!face||!hand||!feet[0])throw Error('skeleton binding')
 const rower=clone(actor)
 rower.position.set(0,0,0);rower.name='Pilot';rower.userData.dynamic=true;hull.add(rower)
 const jacket=new T.MeshStandardMaterial({color:'#694a36',roughness:.82});jacket.name='Boat jacket'
 eachMesh(rower,o=>{
   if(o.material.name==='Storm blue ramie')o.material=jacket
   if(o.material.name==='Shoes'){o.material=o.material.clone();o.material.color.set('#372c22')}
 })
 fit(rower,ctx.config.portraits?.pilot)
 ferryPlanes(rower)
 const conical=rushHat(hull)
 // Per-side grip calibration in the project. First four values in mm
 // locate palm and thumb. Each digit adds two pad radii and a curl (rad).
 const binding:number[][]=ctx.config.handle
 if(!binding||binding.length!==2||binding.some(v=>v.length!==16||v.some(x=>!Number.isFinite(x))))throw Error('missing calibrated scull grip')
 const pilot=action(rower,model.animations)
 const b=(name:string)=>rower.getObjectByName(name)!
 const arms=['r','l'].map(side=>['upperarm_','lowerarm_','hand_','middle_01_'].map(key=>b(key+side)))
 const spine=[b('spine_01'),b('spine_02'),b('spine_03'),b('neck_01'),b('head')]
 const legs=['r','l'].map(side=>['thigh_','calf_','foot_'].map(n=>b(n+side)))
 const fingers=['r','l'].map(side=>['thumb','index','middle','ring','pinky'].map(n=>[1,2,3].map(idx=>b(n+'_0'+idx+'_'+side))))
 const links=[...new Set([b('clavicle_r'),b('clavicle_l'),...arms.flat(),...legs.flat(),...fingers.flat(2),...spine])],baseRotations=links.map(n=>n.quaternion.clone())
 const pilotFeet=b('pelvis'),skull=b('head')
 rower.rotation.y=3.158;rower.scale.setScalar(.96)
 // Fit the seated performance to the thwart. Then solve the two arms in the local oar frame.
 pilot.move(20.91)
 const origin=hull.worldToLocal(pilotFeet.getWorldPosition(V()))
 rower.position.add(V(station.mid.x+.002,station.seat.max.y+.087,station.mid.z-.065).sub(origin))
 rower.updateMatrixWorld(true)
 // The pilot has a dedicated grip pose. A change to the host's lap or tea
 // gesture must not rotate the oarsman's fingers around the shaft.
 links.forEach((n,i)=>{
   const pose=ctx.config.pilotPose?.[n.name]
   if(pose)baseRotations[i].fromArray(pose).normalize()
   else baseRotations[i].copy(n.quaternion)
 })
 // Solve in boat space. First plant both ankles, then use the
 // deformed outsoles to set their height over the inclined boards.
 function plant(hq:T.Quaternion){
   let gap=0
   for(const [i,[a,e,h]]of legs.entries()){
      const {foot,tilt}=station.pads[i]
      const q=tilt.clone().premultiply(hq).multiply(hq.clone().invert()).multiply(h.getWorldQuaternion(new T.Quaternion()))
      const landing=hull.localToWorld(foot.clone())
      reach(a,e,h,landing,V(i?-.22:.21,.12,-1).applyQuaternion(hq))
      h.quaternion.copy(e.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));h.updateMatrixWorld(true)
      gap=Math.max(gap,h.getWorldPosition(V()).distanceTo(landing))
   }
   return gap
 }
 const pilotSoles:T.SkinnedMesh[]=[]
 rower.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name==='Worked sole')pilotSoles.push(o)})
 if(pilotSoles.length!==1)throw Error('pilot outsole missing')
 function inspectSeat(){
   const local=hull.matrixWorld.clone().invert(),p=V(),probe=V()
   const deck=station.pads.map(v=>({id:v.id,samples:0,touching:0,near:Infinity,margin:Infinity}))
   const seat=['legr','legl'].map(id=>({id,samples:0,touching:0,near:Infinity}))
   const bench=station.seat
   for(const [part,o]of [pilotSoles[0],b('legr') as T.SkinnedMesh,b('legl') as T.SkinnedMesh].entries()){
      const matrix=local.clone().multiply(o.matrixWorld)
      for(let j=0;j<o.geometry.attributes.position.count;j++){
         o.getVertexPosition(j,p).applyMatrix4(matrix)
         if(!part){
            const i=p.x>station.mid.x?0:1
            const {box,toBoard}=station.pads[i],d=deck[i]
            probe.copy(p).applyMatrix4(toBoard)
            d.margin=Math.min(d.margin,probe.x-box.min.x,box.max.x-probe.x,probe.z-box.min.z,box.max.z-probe.z)
            const h=probe.y-box.max.y
            d.near=Math.min(d.near,h);d.samples++;if(h<.00065)d.touching++
         }else if(p.x>bench.min.x&&p.x<bench.max.x&&p.z>bench.min.z&&p.z<bench.max.z){
            const s=seat[part-1],h=p.y-bench.max.y
            s.near=Math.min(s.near,h);s.samples++;if(h<.00065)s.touching++
         }
      }
   }
   return {seat,deck}
 }
 function standBy(){
   links.forEach((n,i)=>n.quaternion.copy(baseRotations[i]));rower.updateMatrixWorld(true)
   plant(hull.getWorldQuaternion(new T.Quaternion()))
 }
 for(let pass=0;pass<2;pass++){
    standBy()
    for(const [i,d]of inspectSeat().deck.entries()){
       const pad=station.pads[i]
       if(d.margin<.003||!d.samples||Math.abs(d.near)>.029)throw Error('pilot foot outside '+d.id+' '+d.margin+' '+d.near)
       pad.foot.y+=(.00012-d.near)/pad.up.y
    }
 }
 standBy()
 fitPilot(rower,hull,station.seat.max.y)
 const seated=inspectSeat()
 const feetPos=[V(),V()],toes=[V(),V()]
 // A palm and five last phalanges on each side. Use the world transforms
 // after animation so the short contact penumbra travels with the pads.
 const pads=['l','r'].flatMap(k=>['middle_01','thumb_03','index_03','middle_03','ring_03','pinky_03'].map(id=>actor.getObjectByName(id+'_'+k)!))
 const padsPos=pads.map(()=>V())
 // Keep the occluders in bone space so the contact and projected
 // shadows separate naturally during pick-up, roll and release. Dimensions
 // are in metres. Test the three segments of each digit on the bowl hand.
 const teaDigits=['thumb','index','middle','ring','pinky'].map((digit,i)=>{
   const radii=[
      [.0121,.0115,.0094,.0079],[.0098,.0091,.0073,.0064],
      [.0106,.0094,.0082,.0068],[.0094,.0088,.0075,.0067],
      [.0087,.0076,.0064,.0056]
   ][i]
   const joints=[1,2,3].map(j=>actor.getObjectByName(digit+'_0'+j+'_l'))
   if(!joints.every(v=>v&&v instanceof T.Bone))throw Error('left digit articulations missing '+digit)
   return {radii,joints:joints as T.Bone[],tip:[.016,.0153,.0162,.015,.0128][i]}
 })
 const phalanx=teaDigits.flatMap(({radii})=>radii.map(r=>new T.Vector4(0,0,0,r)))
 const siteL=V()
 const traceLeft=()=>{
   for(let n=0;n<5;n++){
     const {joints,tip}=teaDigits[n]
     for(let p=0;p<4;p++){
       const axis=joints[Math.min(p,2)].matrixWorld
       siteL.set(0,p===3?tip:0,0).applyMatrix4(axis)
       const end=phalanx[n*4+p]
       end.set(siteL.x,siteL.y,siteL.z,end.w)
     }
   }
 }
 const lapPoints=Array.from({length:10},()=>new T.Vector4(0,0,0,0))
 const lapAnchors:{pad:number,at:T.Vector3,ref:T.Vector4}[]=[]
 // Conservative per-part bounds follow the evaluated rig. With non-negative
 // normalized skin weights, a vertex is inside the convex hull of its bone
 // images. Cover that hull by the union AABB. Sum all possible morph deltas
 // first, including simultaneous blink and expression tracks.
 type Bounds=Map<number,T.Box3>&{refit?:(box:T.Box3)=>void}
 const jointBounds=new WeakMap<T.BufferGeometry,Bounds>()
 let liveSleeves:ReturnType<typeof settleElbow>|undefined
 function influenceBoxes(g:T.BufferGeometry,vertices?:number[]){
   const saved=!vertices&&jointBounds.get(g)
   if(saved)return saved
   const perBone:Bounds=new Map<number,T.Box3>(),a=g.getAttribute('position')
   const idx=g.getAttribute('skinIndex'),weights=g.getAttribute('skinWeight')
   const base=V(),delta=V(),lo=V(),hi=V(),morph=g.morphAttributes.position||[]
   for(let j=0;j<(vertices?vertices.length:a.count);j++){
     const k=vertices?vertices[j]:j
     base.fromBufferAttribute(a,k);lo.copy(base);hi.copy(base)
     for(const d of morph){
       delta.fromBufferAttribute(d,k)
       if(!g.morphTargetsRelative)delta.sub(base)
       lo.x+=Math.min(0,delta.x);lo.y+=Math.min(0,delta.y);lo.z+=Math.min(0,delta.z)
       hi.x+=Math.max(0,delta.x);hi.y+=Math.max(0,delta.y);hi.z+=Math.max(0,delta.z)
     }
     let sum=0
     for(let m=0;m<weights.itemSize;m++){
       const w=weights.getComponent(k,m)
       if(w===0)continue
       if(w<0)throw Error('negative skeletal weight')
       sum+=w
       const joint=idx.getComponent(k,m)
       let box=perBone.get(joint)
       if(!box){box=new T.Box3();perBone.set(joint,box)}
       box.expandByPoint(lo);box.expandByPoint(hi)
     }
     if(!Number.isFinite(sum)||Math.abs(sum-1)>.00012)throw Error('unnormalized skin influences')
   }
   const refit=liveSleeves?.track(g,vertices)
   if(refit)perBone.refit=refit
   if(!vertices)jointBounds.set(g,perBone)
   return perBone
 }
 // A long sleeve or hair lock can be outside a camera or cube face
 // even when its coarse sphere overlaps it. Work from the same live
 // envelope used for the vertex checks. Keep a conservative fallback
 // when a morph extrapolates, or a caller moves a rig after evaluation.
 const tighter=new WeakMap<T.SkinnedMesh,{local:T.Box3,world:T.Box3,last:T.Matrix4}>()
 function dressBounds(root:T.Object3D){
   const parts:{mesh:T.SkinnedMesh,boxes:Bounds}[]=[]
   root.traverse(o=>{if(o instanceof T.SkinnedMesh){
     o.boundingSphere=new T.Sphere()
     o.frustumCulled=true
     const cache={local:new T.Box3(),world:new T.Box3(),last:new T.Matrix4()}
     tighter.set(o,cache)
     const coarse=o.intersectsFrustum.bind(o)
     o.intersectsFrustum=f=>coarse(f)&&(cache.world.isEmpty()||!cache.last.equals(o.matrixWorld)||(f.intersectsBox(cache.world)&&(!(f instanceof T.Frustum)||!hidden(f,cache.world))))
     parts.push({mesh:o,boxes:influenceBoxes(o.geometry)})
   }})
   const matrix=new T.Matrix4(),temp=new T.Box3(),local=new T.Box3()
   return ()=>{
     for(const {mesh,boxes} of parts){
       const boxState=tighter.get(mesh)!
       if(mesh.morphTargetInfluences?.some(x=>x<0||x>1)){
         boxState.local.makeEmpty();boxState.world.makeEmpty()
         mesh.computeBoundingSphere()
         continue
       }
       local.makeEmpty()
       for(const [n,box] of boxes){
         matrix.copy(mesh.bindMatrixInverse).multiply(mesh.skeleton.bones[n].matrixWorld)
           .multiply(mesh.skeleton.boneInverses[n]).multiply(mesh.bindMatrix)
         local.union(temp.copy(box).applyMatrix4(matrix))
       }
       boxes.refit?.(local)
       local.expandByScalar(.004).getBoundingSphere(mesh.boundingSphere!)
       boxState.local.copy(local);boxState.last.copy(mesh.matrixWorld)
       boxState.world.copy(local).applyMatrix4(boxState.last)
     }
   }
 }
 // Slow path for the review command. Validate real vertices after posing,
 // independently of the conservative box construction used during playback.
 function verifyEnvelopes(){
    let verified=0
    const p=V()
    for(const root of [actor,rower,...patrons.map(p=>p.guest)])if(root.visible)root.traverse(o=>{
      if(!(o instanceof T.SkinnedMesh))return
      const bounds=tighter.get(o)
      const count=o.geometry.getAttribute('position').count
      for(let i=0;i<count;i++){
        o.getVertexPosition(i,p)
        if(!o.boundingSphere?.containsPoint(p))throw Error('skinning bounds missed '+o.name+' vertex '+i)
        if(bounds&&!bounds.world.isEmpty()){
           if(!bounds.local.containsPoint(p)||!bounds.world.containsPoint(p.applyMatrix4(o.matrixWorld)))throw Error('live box missed '+o.name+' vertex '+i)
        }
      }
      verified+=count
    })
    return verified
 }
 const pilotHair=bristles(rower,238913,true)
 const pilotBounds=dressBounds(rower)
 let hatClearance=2
 function brim(){
   conical.updateMatrixWorld(true)
   const inverse=conical.matrixWorld.clone().invert()
   const upRadius=.267,tilt=.151/upRadius
   let clearance=2
   function check(p:T.Vector3,r:number){
      p.applyMatrix4(inverse)
      const u=Math.hypot(p.x,p.z),height=.0755-u*tilt-p.y
      const gap=u>upRadius?Math.hypot(u-upRadius,Math.min(0.,p.y+.0755)):height/Math.hypot(1,tilt)
      clearance=Math.min(clearance,gap-r)
   }
   for(let i=0;i<=16;i++)check(V(-.851+i*.05319,0,0).applyMatrix4(scull.matrixWorld),.0253)
   for(const side of fingers)for(const digit of side)for(const knuckle of digit)check(V().setFromMatrixPosition(knuckle.matrixWorld),.012)
   for(const [,elbow,h,m]of arms){
     const wrist=V().setFromMatrixPosition(h.matrixWorld)
     check(wrist.clone().lerp(V().setFromMatrixPosition(m.matrixWorld),.52),.039)
     check(wrist.clone().lerp(V().setFromMatrixPosition(elbow.matrixWorld),.27),.067)
   }
   return clearance
 }
 // Patrons share the fitted skeleton, but have independent sampled clips,
 // tailored colours, body scale and head motion. Only their occupancy follows
 // the sky clock. Walking, turning and sitting continue in real seconds.
 function patron(spec:any,index:number){
    const guest=clone(actor)
    guest.name='Visitor '+index
    eachMesh(guest,o=>{
      const name=o.material.name
      if(name==='Storm blue ramie'||name==='Indigo binding'||name==='Oat linen'||name.startsWith('Skin')){
        o.material=o.material.clone()
        if(name==='Storm blue ramie')o.material.color.set(spec.coat)
        else if(name==='Indigo binding')o.material.color.set(spec.sash)
        else if(name==='Oat linen')o.material.color.set(index?'#acb8a7':'#d1beb3')
        else o.material.color.multiply(new T.Color(index?'#e6dad0':'#ffefdf'))
      }
    })
    fit(guest,ctx.config.portraits?.[index?'east':'west'],!!ctx.gray)
    const scale=spec.scale,sign=spec.mirror?-1:1
    guest.scale.set(sign*scale,scale,scale)
    guest.position.set(spec.table[0]+.1*sign*scale,stage,spec.table[1]+.36*scale)
    ctx.scene.add(guest)
    const door=ctx.world.getObjectByName(spec.door)!
    const game=action(guest,model.animations),bounds=dressBounds(guest)
    game.move(0)
    const idle=new Map<T.Object3D,T.Quaternion>(),rightArm=guest.getObjectByName('upperarm_r')!
    rightArm.traverse(o=>{if(o instanceof T.Bone)idle.set(o,o.quaternion.clone())})
    const skull=guest.getObjectByName('head')!,root=guest.getObjectByName('pelvis')!
    const pivot=V(),hinge=door.position.clone()
    const savedHead=skull.quaternion.clone()
    let seated=false,known=false,at=0,phase='absent',origin=0,slot=0
    return {
     guest,game,clear(){known=false},
     tick(t:number,count:number,jump:boolean){
       const desired=count>index
       if(!known||jump){seated=desired;known=true;at=-99}
       if(seated!==desired){seated=desired;at=t}
       const age=t-at
       let walking=false,turn=0.,blend=0.
       if(seated){
         if(age<4.8){phase='arriving';slot=1.68+age;walking=true;blend=1}
         else if(age<7.9){phase='sitting';slot=Math.min(11.16,8.1+(age-4.8));blend=1.-T.MathUtils.smoothstep(slot,8.1,8.68)}
         else{phase='seated';slot=20.252+.913*Math.sin(t*.81+spec.phase);turn=.31*Math.sin(.89*t+spec.phase)}
       }else if(age<8.89){
         phase='leaving'
         if(age<2.69)slot=23.3+age
         else if(age<4.1){slot=28.01+age-2.69;blend=1}
         else{slot=29.44+age-4.1;walking=true;blend=1}
       }else phase='absent'
       guest.visible=phase!=='absent'
       if(!guest.visible){door.position.copy(hinge);return}
       skull.quaternion.copy(savedHead)
       game.move(slot)
       savedHead.copy(skull.quaternion)
       if(blend>0){
          for(const [joint,q]of idle)joint.quaternion.slerp(q,blend)
          if(walking)rightArm.rotateZ(.146*Math.sin((slot-1.68)*Math.PI/.48))
       }
       skull.rotateY(turn+.081*Math.sin(t*.91+spec.phase))
       skull.rotateX(.109+.083*Math.sin(1.31*t+spec.phase))
       const seatedAmount=T.MathUtils.smoothstep(slot,9.48,11.03)*(1-T.MathUtils.smoothstep(slot,23.3,24.95))
       guest.position.y=stage+seatedAmount*(.435-.47*scale)
       guest.updateMatrixWorld(true);bounds()
       pivot.setFromMatrixPosition(root.matrixWorld)
       const edge=Math.abs(pivot.x-door.position.x)
       door.position.z=hinge.z+1.186*(1-T.MathUtils.smoothstep(edge,.42,.98))
     },
     info(){return {visible:guest.visible,state:phase,position:pivot.toArray(),frame:slot,paint:spec.coat,scale:guest.scale.toArray(),door:door.position.toArray()}}
    }
 }
 const patrons:ReturnType<typeof patron>[]=(ctx.config.geometry.patrons||[]).map(patron)
 combKeeper(actor)
 expressionPlanes(actor)
 settleCloth(actor)
 const keeperHair=bristles(actor,491177,false)
 const elbowSleeves=settleElbow(actor.getObjectByName('Tailored_jacket'),T)
 liveSleeves=elbowSleeves
 rememberSleeve((actor.getObjectByName('Tailored_jacket') as T.Mesh).geometry,elbowSleeves.rest)
 const bodyBounds=dressBounds(actor)
 // Work on the neutral mesh coordinates. The keeper's cheek and
 // beard follow his exported six expressions as a single surface.
 eachMesh(actor,o=>{
    if(!o.material.name.startsWith('Skin'))return
    if(!o.geometry.hasAttribute('_rest'))o.geometry.setAttribute('_rest',o.geometry.getAttribute('position'))
    o.material.userData.portrait=[.172,.129]
 })
 // Shade the eye in the eyelid's coordinates. The eyeball moves under
 // the lid, so neither iris UVs nor its unposed position can locate it.
 // Each character owns its own material, including cloned visitor rigs.
 const eyeMaterials=new Set<T.Material>()
 for(const role of [actor,rower,...patrons.map(p=>p.guest)]){
   const surface:T.SkinnedMesh[]=[],globes:T.SkinnedMesh[]=[]
   role.traverse(o=>{
     if(!(o instanceof T.SkinnedMesh))return
     if(o.material.name.startsWith('Skin'))surface.push(o)
     if(o.material.name==='Eyes')globes.push(o)
   })
   if(surface.length!==1||globes.length!==1)throw Error('eye sockets require the matching face')
   const eye=globes[0],face=surface[0],bones=face.skeleton,index=bones.bones.findIndex(o=>o.name==='head')
   const keys=face.morphTargetDictionary!,left=keys['eye-left-closure'],right=keys['eye-right-closure']
   if(index<0||left===undefined||right===undefined)throw Error('missing eyelid rig')
   let mat=eye.material as T.MeshStandardMaterial
   if(eyeMaterials.has(mat))eye.material=mat=mat.clone()
   eyeMaterials.add(mat)
   const inverse=new T.Matrix4(),lids=new T.Vector2()
   Object.defineProperty(mat.userData,'socket',{value:{inverse,lids,brim:role===rower}})
   eye.onBeforeRender=()=>{
     inverse.multiplyMatrices(bones.bones[index].matrixWorld,bones.boneInverses[index]).invert()
     const morph=face.morphTargetInfluences!
     lids.set(morph[left],morph[right])
   }
 }

 let maxGap=0,tNow=0,segment='',ferryGap=0,wristGap=0,penetration=0,footGap=0
 const grip=V()
 // Solve after sampling the baked pose, before evaluating any visible
 // vertex. Interpolated bone rotations do not preserve the planted foot,
 // even when both keys on either side of a render time are exact.
 const stance=[false,false],rock=[0,0]
 const fitSole=feet.map((foot,i)=>{
    const knee=foot.parent!,hip=knee.parent!
    if(!knee.name.startsWith('calf_')||!hip.name.startsWith('thigh_'))throw Error('ankle hierarchy')
    const chain=[hip,knee,foot],baked=chain.map(n=>n.quaternion.clone())
    const pads:{offset:T.Vector3,fore:boolean}[]=[]
    actor.traverse(o=>{
       if(!(o instanceof T.SkinnedMesh)||o.material.name!=='Worked sole')return
       const a=o.geometry.getAttribute('position')
       for(let j=0;j<a.count;j++){
         if(Number(a.getX(j)<0)!==i||a.getY(j)>-.0095)continue
         const p=V().fromBufferAttribute(a,j).applyMatrix4(footBind[i])
         if(!pads.some(s=>p.distanceToSquared(s.offset)<1.e-8))pads.push({offset:p,fore:a.getZ(j)>.083})
       }
    })
    if(!pads.some(p=>p.fore)||!pads.some(p=>!p.fore))throw Error('missing foot samples')
    const tx=V(),axis=V(),aim=V()
    const rot=new T.Quaternion(),inv=new T.Quaternion(),roll=new T.Quaternion()
    const landing=V(),bends=V()
    const nearby:T.Box3[]=[]
    let fore=0,heel=0
    const plane=()=>{
       fore=heel=-Infinity
       for(const p of pads){
         tx.copy(p.offset).applyQuaternion(rot).add(landing)
         for(const s of nearby){
            if(tx.x<s.min.x||tx.x>s.max.x||tx.z<s.min.z||tx.z>s.max.z)continue
            const a=s.max.y-tx.y
            if(p.fore)fore=Math.max(fore,a)
            else heel=Math.max(heel,a)
         }
       }
    }
    return {
       restore(){chain.forEach((n,k)=>n.quaternion.copy(baked[k]))},
       project(goal:T.Vector3,h:number,theta:number){
         chain.forEach((n,k)=>baked[k].copy(n.quaternion))
         stance[i]=h<.0000011
         rock[i]=theta
         if(h>=.036)return
         foot.getWorldQuaternion(rot)
         const influence=1-T.MathUtils.smoothstep(h,.0001,.036)
         landing.copy(goal);landing.y-=h
         nearby.length=0
         for(const b of pavements){
           if(b.min.x<goal.x+.239&&b.max.x>goal.x-.239&&b.min.z<goal.z+.239&&b.max.z>goal.z-.239)nearby.push(b)
         }
         plane()
         if(!Number.isFinite(Math.max(heel,fore)))return
         if(Number.isFinite(heel)&&Number.isFinite(fore)){
            // Small pitch following differently dressed stones. Keep the
            // intentional toe-up pose in the swing, and limit the correction.
            const angle=T.MathUtils.clamp((fore-heel)/.157,-.017,.017)*(1-T.MathUtils.smoothstep(h,.00006,.005))*(1-T.MathUtils.smoothstep(Math.abs(theta),.0001,.029))
            axis.subVectors(toeLocal[i],heelLocal[i]).applyQuaternion(rot)
            axis.set(-axis.z,0,axis.x).normalize()
            rot.premultiply(roll.setFromAxisAngle(axis,angle))
            plane()
         }
         const top=Math.max(heel,fore)
         if(!Number.isFinite(top))return
         landing.y+=h+T.MathUtils.clamp(top+.000033,-.004,.004)
         foot.getWorldPosition(aim).lerp(landing,influence)
         knee.getWorldPosition(bends).sub(hip.getWorldPosition(tx))
         reach(hip,knee,foot,aim,bends)
         foot.quaternion.copy(knee.getWorldQuaternion(inv).invert().multiply(rot))
         foot.updateMatrixWorld(true)
       }
    }
 })
 // Keep a stable wrist transform while easing a lifted elbow down at
 // the seat. The shoulder and elbow rotate about the line to the wrist.
 // Restore the uncorrected two joints before each animation sample:
 // an unchanged mixer track need not be written a second time.
 const foldArm=['l','r'].map((side,i)=>{
    const prevElbow=V(),prevHand=V()
    const hand=actor.getObjectByName('hand_'+side)!,elbow=hand.parent!,shoulder=elbow.parent!
    if(elbow.name!=='lowerarm_'+side||shoulder.name!=='upperarm_'+side)throw Error('Elbow chain')
    const spine=actor.getObjectByName('spine_03')!
    const a=V(),axis=V(),outside=V(),swing=V(),wrist=new T.Quaternion(),turn=new T.Quaternion(),inv=new T.Quaternion()
    const wristLocal=new T.Quaternion(),original=shoulder.quaternion.clone(),end=hand.quaternion.clone()
    const sign=i?-1:1,step=T.MathUtils.smoothstep
    return {
     restore(){shoulder.quaternion.copy(original);hand.quaternion.copy(end)},
     adjust(t:number,test?:ArmTest){
       if(test)test.samples++
       original.copy(shoulder.quaternion);end.copy(hand.quaternion)
       const sit=step(t,9.33,10.42)*(1-step(t,23.96,24.87))
       if(!sit)return
       outside.setFromMatrixColumn(spine.matrixWorld,0).multiplyScalar(sign)
       const spread=swing.setFromMatrixPosition(elbow.matrixWorld).sub(a.setFromMatrixPosition(spine.matrixWorld)).dot(outside)
       const ease=step(spread,.236,.309)
       const amount=sit*ease*(.191+.009*sign)
       if(!amount)return
       if(test){prevHand.setFromMatrixPosition(hand.matrixWorld);prevElbow.setFromMatrixPosition(elbow.matrixWorld)}
       hand.getWorldQuaternion(wrist)
       axis.setFromMatrixPosition(hand.matrixWorld).sub(a.setFromMatrixPosition(shoulder.matrixWorld)).normalize()
       turn.setFromAxisAngle(axis,-sign*amount)
       shoulder.parent!.getWorldQuaternion(inv)
       shoulder.quaternion.premultiply(turn.premultiply(wristLocal.copy(inv).invert()).multiply(inv))
       shoulder.updateWorldMatrix(false,false)
       elbow.updateWorldMatrix(false,false)
       hand.quaternion.copy(elbow.getWorldQuaternion(inv).invert().multiply(wrist))
       hand.updateMatrixWorld(true)
       if(test){
          test.adjusted++
          const displacement=1000*prevElbow.distanceTo(swing.setFromMatrixPosition(elbow.matrixWorld))
          if(displacement>test.elbowMM){test.elbowMM=displacement;test.elbowAt=t}
          test.wristMM=Math.max(test.wristMM,1000*prevHand.distanceTo(swing.setFromMatrixPosition(hand.matrixWorld)))
          const radians=wrist.normalize().angleTo(hand.getWorldQuaternion(inv).normalize())
          test.wristDegrees=Math.max(test.wristDegrees,T.MathUtils.radToDeg(radians))
       }
     }
    }
 })
 // Measure both sides of the live adjustment, including the frames
 // where animation tracks repeat. The opt-in path uses the same bone
 // transforms and clip as normal play. Distances are in millimetres.
 type ArmTest={samples:number,adjusted:number,elbowMM:number,elbowAt:number,wristMM:number,wristDegrees:number}
 function checkArms(){
    const restore=tNow,hz=60,count=Math.ceil(motion.seconds*hz)
    const sides:ArmTest[]=foldArm.map(()=>({samples:0,adjusted:0,elbowMM:0,elbowAt:0,wristMM:0,wristDegrees:0}))
    try{
       for(let f=0;f<=count;f++)primary(Math.min(f/hz,motion.seconds),sides)
    }finally{primary(restore)}
    return {hz,poses:count+1,seconds:motion.seconds,sides,growth:{keeper:keeperHair,pilot:pilotHair}}
 }
 function primary(t:number,tests?:ArmTest[]){
   const s=t%motion.seconds;tNow=s
   segment=s<1.6?'lift':s<6.5?'walk':s<8.18?'place':s<9.52?'turn':s<11.1?'sit':s<23.3?'seated':s<25?'rise':'return'
   const index=Math.floor(s*motion.fps),k=s*motion.fps-index
   const [pa,ra,held]=motion.lantern[index],[pb,rb]=motion.lantern[index+1]
   fitSole.forEach(x=>x.restore())
   for(const arm of foldArm)arm.restore()
   act.move(s);actor.updateMatrixWorld(true)
   for(let i=0;i<foldArm.length;i++)foldArm[i].adjust(s,tests?.[i])
   // Use the pad, not the last joint, for the narrow contact shadow.
   // Blender's exported longitudinal bone direction is local +Y.
   const padOffset=[0,.0122,.0129,.0132,.0129,.0097]
   pads.forEach((part,i)=>padsPos[i].set(0,padOffset[i%6],0).applyMatrix4(part.matrixWorld))
   traceLeft()
   for(const {pad,at,ref}of lapAnchors)ref.w=1.-T.MathUtils.smoothstep(at.distanceTo(padsPos[pad]),.0035,.028)
   bowl.position.fromArray(motion.bowl[index][0]).lerp(V().fromArray(motion.bowl[index+1][0]),k);bowl.position.y+=stage
   
   lamp.position.fromArray(pa).lerp(V().fromArray(pb),k);lamp.position.y+=stage-.532
   lamp.rotation.y=held>.32?T.MathUtils.lerp(ra,rb,k):Math.PI/2
   feet.forEach((n,i)=>{
     n.getWorldPosition(feetPos[i])
     const goal=V().fromArray(motion.checks[index][i+2]).lerp(V().fromArray(motion.checks[index+1][i+2]),k)
     goal.y+=stage;maxGap=Math.max(maxGap,feetPos[i].distanceTo(goal))
     const step0=motion.footPhase[index][i],step1=motion.footPhase[index+1][i]
     fitSole[i].project(goal,T.MathUtils.lerp(step0[0],step1[0],k),T.MathUtils.lerp(step0[1],step1[1],k))
     // The shoe is rigid from the outsole to the lip. Transport two
     // support points by the actual foot rotation for the contact shadow.
     const mat=n.matrixWorld
     toes[i].copy(toeLocal[i]).applyMatrix4(mat)
     feetPos[i].copy(heelLocal[i]).applyMatrix4(mat)
   })
   grip.copy(lamp.position);grip.y+=.532
 }
 // Sample exported skinning in the same scene as the hands. Keep the
 // supporting and swinging parts of the gait separate. Track each sole in
 // world space for the whole stance, not only neighbouring frames.
 function soles(){
   let found:T.SkinnedMesh|undefined
   actor.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name==='Worked sole')found=o})
   if(!found||pavements.length<2)throw Error('floor or shoe geometry missing')
   const sole=found as T.SkinnedMesh,att=sole.geometry.getAttribute('position')
   const phases=feet.map((_,side)=>{
     const probes:{index:number,previous:T.Vector3,last:T.Vector3,fore:boolean}[]=[]
     for(let j=0;j<att.count;j++){
       const front=att.getZ(j)
       if(Number(att.getX(j)<0)!==side||att.getY(j)>-.0095||front>.002&&front<.093)continue
       probes.push({index:j,previous:V(),last:V(),fore:front>.09})
     }
     if(probes.length<12)throw Error('outsole probes')
     return {probes,planted:false,stable:false,report:{probes:probes.length,stances:0,support:0,swing:0,flat:0,heel:0,toe:0,rollMotion:0,peakFlatAt:0,largestAt:0,checked:0,lowest:Infinity,lowestAt:0,largest:0,foreLift:-Infinity,heelLift:-Infinity,travel:0,air:0,unpaired:0}}
   })
   const last=tNow,pts=V()
   try{
     for(let f=0;f<motion.seconds*60;f++){
       const t=f/60;primary(t)
       for(let side=0;side<2;side++){
         const a=phases[side],s=a.report
         const planted=stance[side],flat=planted&&Math.abs(rock[side])<.00001
         if(planted&&!a.planted)s.stances++
         let heel=Infinity,fore=Infinity,roll=0
         for(const pt of a.probes){
           sole.getVertexPosition(pt.index,pts).applyMatrix4(sole.matrixWorld)
           if(flat){
             if(!a.stable)pt.previous.copy(pts)
             const d=1000*pt.previous.distanceTo(pts)
             if(d>s.travel){s.travel=d;s.peakFlatAt=t}
           }
           const shift=1000*Math.hypot(pts.x-pt.last.x,pts.z-pt.last.z)
           pt.last.copy(pts)
           const slab=pavements.find(b=>pts.x>b.min.x&&pts.x<b.max.x&&pts.z>b.min.z&&pts.z<b.max.z)
           if(!slab)continue
           const gap=(pts.y-slab.max.y)*1000
           if(gap<Math.min(heel,fore))roll=shift
           s.checked++
           if(pt.fore)fore=Math.min(fore,gap);else heel=Math.min(heel,gap)
         }
         const near=Math.min(heel,fore)
         if(!Number.isFinite(near))throw Error('no paving below foot '+side+' '+t)
         if(near<s.lowest){s.lowest=near;s.lowestAt=t}
         if(planted){
           s.support++
           if(Math.abs(near)>s.largest){s.largest=Math.abs(near);s.largestAt=t}
           if(!Number.isFinite(heel)||!Number.isFinite(fore))s.unpaired++
           if(flat){
              s.flat++
              if(Number.isFinite(heel))s.heelLift=Math.max(s.heelLift,heel)
              if(Number.isFinite(fore))s.foreLift=Math.max(s.foreLift,fore)
           }else{
              if(rock[side]<0)s.heel++;else s.toe++
           }
           if(a.planted&&(!flat||!a.stable))s.rollMotion=Math.max(s.rollMotion,roll)
         }else{
           s.swing++
           s.air=Math.max(s.air,near)
         }
         a.planted=planted;a.stable=flat
       }
     }
   }finally{primary(last)}
   return {hz:60,units:'mm',pavers:pavements.length,method:'skinned heel and forefoot vertices to the flat tops of identified pavers. No claims for eased edges or mortar. Travel measures the largest 3D displacement of a probe per flat stance. rollMotion measures the peak horizontal frame displacement of the lowest valid point while rolling, a different quantity.',sides:phases.map(a=>a.report)}
 }
 // Inspect actual morphed, skinned positions, including half-frames.
 // A matching hand bone and prop pivot alone cannot demonstrate contact.
 // Measure the exported pupil centres after animation and skinning.
 // Vertices are interpolated at the centre of the dark patch in the texture,
 // independently of the motion solver. glTF reverses Blender's V coordinate.
 function eyeContact(){
   const spec=motion.attention
   if(!spec?.times?.length)return null
   const meshes:T.SkinnedMesh[]=[]
   actor.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name==='Eyes')meshes.push(o)})
   if(meshes.length!==1)throw Error('ambiguous iris geometry')
   const eye=meshes[0],geo=eye.geometry,uv=geo.getAttribute('uv'),ind=geo.index
   const n=ind?.count??uv.count
   function locate(side:string){
     const pivot=actor.getObjectByName('Look_'+side)
     if(!pivot)throw Error('missing pupil pivot '+side)
     const [s,t]=spec.pupilUV[side],q=V(s,1-t,0)
     for(let i=0;i<n;i+=3){
       const ids=[0,1,2].map(j=>ind?ind.getX(i+j):i+j)
       const [a,b,c]=ids.map(j=>V(uv.getX(j),uv.getY(j),0))
       const weight=T.Triangle.getBarycoord(q,a,b,c,V())
       if(!weight||Math.min(weight.x,weight.y,weight.z)<-.00002)continue
       const weights=weight.toArray(),pos=V(),v=V(),o=V()
       return (target:T.Vector3)=>{
          pos.set(0,0,0)
          ids.forEach((index,j)=>pos.addScaledVector(eye.getVertexPosition(index,v),weights[j]))
          pivot.getWorldPosition(o)
          pos.applyMatrix4(eye.matrixWorld).sub(o)
          if(!(pos.length()>.011&&pos.length()<.017))throw Error('wrong eye or texture orientation')
          const dir=v.copy(target).sub(o),angle=pos.angleTo(dir)
          return [angle*180/Math.PI,Math.sin(angle)*dir.length()*1000,pos.length()*1000]
       }
     }
     throw Error('pupil not found on iris '+side)
   }
   const probes=['l','r'].map(locate)
   const restore=tNow
   const trials=[]
   try{
     for(const entry of spec.times){
       const start=Math.max(0,entry.head[1],entry.eyes[1]),end=Math.min(motion.seconds,entry.head[2],entry.eyes[2])
       const frames:number[][]=[]
       for(let i=Math.ceil(start*60);i<=Math.floor(end*60);i++){
          const time=i/60
          primary(time)
          const target=entry.target==='bowl'?bowl.position.clone().add(V(0,spec.cupRise,0)):grip
          frames.push([time,...probes.flatMap(check=>check(target))])
       }
       if(!frames.length)throw Error('empty fixation')
       const angles=frames.flatMap(f=>[f[1],f[4]]).sort((a,b)=>a-b)
       const maxDegrees=angles.at(-1)!,maxMM=Math.max(...frames.flatMap(f=>[f[2],f[5]]))
       trials.push({target:entry.target,start,end,count:frames.length,medianDegrees:angles[angles.length/2],maxDegrees,maxMM,
         worstAt:frames.find(f=>f[1]===maxDegrees||f[4]===maxDegrees)?.[0],frames})
     }
   }finally{primary(restore)}
   return {hz:60,trials,pupilUV:spec.pupilUV,units:'seconds, left degrees / miss mm / radius mm, right degrees / miss mm / radius mm',
     method:'skin at barycentric pupil UV, from eyeball pivot towards handle or centre above cup base during simultaneous full tracking only. Includes blinks. Optical proxy, no visibility claim.'}
 }
 // Independently check the exported fingers in the renderer. Use actual
 // morph and skin weights and a box broad phase, not distances to joints.
 function fingerRest(body:T.SkinnedMesh,times:number[],strict=true){
   const w=body.geometry.getAttribute('skinWeight'),idx=body.geometry.getAttribute('skinIndex')
   const legs:T.SkinnedMesh[]=[]
   actor.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name==='Charcoal twill')legs.push(o)})
   if(legs.length!==2)throw Error('missing trouser panels')
   const set=new Map<string,number[]>()
   for(let n=0;n<idx.count;n++){
     let i=0
     for(let j=1;j<4;j++)if(w.getComponent(n,j)>w.getComponent(n,i))i=j
     const id=body.skeleton.bones[idx.getComponent(n,i)].name
     if(!/^(index|middle|ring|pinky|thumb)_03_[lr]$/.test(id))continue
     if(!set.has(id))set.set(id,[])
     set.get(id)!.push(n)
   }
   if(set.size!==10||Array.from(set.values()).some(ids=>ids.length<200))throw Error('incomplete distal samples')
   const groups=Array.from(set,([id,ids])=>({id,ids,pts:ids.map(()=>V()),box:new T.Box3(),pad:pads.findIndex(b=>b.name===id)}))
   const dst=V(),hit=V(),norm=V(),tri=new T.Triangle(),bounds=new T.Box3()
   const library=legs.map(o=>({o,points:Array.from({length:o.geometry.getAttribute('position').count},()=>V())}))
   const last=tNow,frames=[]
   try{
     for(const t of times){
       primary(t)
       for(const {o,points}of library)for(let i=0;i<points.length;i++){
         o.getVertexPosition(i,points[i]).applyMatrix4(o.matrixWorld)
       }
       const results=[]
       for(const {id,ids,pts,box,pad}of groups){
         for(let i=0;i<ids.length;i++)body.getVertexPosition(ids[i],pts[i]).applyMatrix4(body.matrixWorld)
         box.setFromPoints(pts).expandByScalar(.017)
         let gap=.017,probe=Infinity,checked=0,minAbs=Infinity
         let closest=V(),target=V()
         for(const {o,points} of library){
           const index=o.geometry.index
           const n=index?.count||points.length
           for(let k=0;k<n;k+=3){
             const a=points[index?index.getX(k):k],b=points[index?index.getX(k+1):k+1],c=points[index?index.getX(k+2):k+2]
             bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)
             if(!bounds.intersectsBox(box))continue
             tri.set(a,b,c)
             tri.getNormal(norm)
             if(norm.lengthSq()<.99)continue
             checked++
             for(const p of pts){
               if(bounds.distanceToPoint(p)>minAbs)continue
               tri.closestPointToPoint(p,hit)
               dst.subVectors(p,hit)
               const r=dst.length()
               if(r<minAbs){
                 minAbs=r;gap=dst.dot(norm)<0?-r:r
                 closest.copy(p);target.copy(hit)
               }
             }
             tri.closestPointToPoint(padsPos[pad],hit)
             probe=Math.min(probe,padsPos[pad].distanceTo(hit))
           }
         }
         if(!(minAbs<.017)||pad<0||!Number.isFinite(probe)){
            if(strict)throw Error('finger outside the expected surface neighbourhood '+id)
            continue
          }
          if(!strict){
            const ref=lapPoints[lapAnchors.length]
            ref.set(target.x,target.y,target.z,0)
            lapAnchors.push({pad,at:padsPos[pad].clone(),ref})
          }
         results.push({id,gap:gap*1000,distance:minAbs*1000,shadeAxis:probe*1000,offset:closest.distanceTo(padsPos[pad])*1000,tip:closest.toArray(),cloth:target.toArray(),checked,vertices:pts.length})
       }
       frames.push({t,results})
     }
   }finally{primary(last)}
   return {frames,units:'time s, tip/cloth XYZ m, distances mm',method:'Closest absolute distance between a distal vertex (highest weight) and either trouser surface in a 17 mm neighbourhood. Sign uses the corresponding triangle normal. This is not a penetration bound. Independent signed tests are performed on source frames.'}
 }
 function contacts(restTimes:number[]=[]){
   let surface:T.SkinnedMesh|undefined
   actor.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.material.name.startsWith('Skin'))surface=o})
   if(!surface)throw Error('no animated hand mesh')
   const body=surface as T.SkinnedMesh,pos=body.geometry.getAttribute('position')
   const indices:number[][]=[[],[]]
   for(let n=0;n<pos.count;n++){
      const x=pos.getX(n)
      if(Math.abs(x)>.302&&pos.getY(n)<1.34)indices[x<0?0:1].push(n)
   }
   const init=()=>({worst:Infinity,worstAt:0,widest:-Infinity,widestAt:0,held:0,observed:0})
   const rod=init(),cup=init()
   const rim=[[0,.51],[.086,.53],[.134,.48],[.209,.69],[.45,.874],[.783,.962],[.89,1],[.931,.989]]
   const outline=(y:number)=>{
     let i=1
     while(i<rim.length-1&&rim[i][0]<y)i++
     const [a,r]=rim[i-1],[b,s]=rim[i]
     return .062*T.MathUtils.lerp(r,s,T.MathUtils.clamp((y-a)/(b-a),0,1))
   }
   const sample=(record:ReturnType<typeof init>,t:number,dist:number,held:boolean)=>{
     record.observed++
     if(dist<record.worst){record.worst=dist;record.worstAt=t}
     if(!held)return
     record.held++
     if(dist>record.widest){record.widest=dist;record.widestAt=t}
   }
   const p=V()
   const restore=tNow
   try{
     for(let n=0;n<motion.seconds*60;n++){
       const t=n/60
       const tea=t>10.9&&t<17.8
       if(!tea&&t>8.85&&t<25.85||t>38.56)continue
       primary(t)
       const x=Math.cos(lamp.rotation.y),z=-Math.sin(lamp.rotation.y)
       let d=Infinity
       for(const j of indices[tea?1:0]){
         body.getVertexPosition(j,p)
         p.applyMatrix4(body.matrixWorld).sub(tea?bowl.position:grip)
         if(tea){
            const outside=Math.max(Math.hypot(p.x,p.z)-outline(p.y/.062),p.y-.057722,-p.y)
            d=Math.min(d,outside)
         }else{
            const outside=Math.max(Math.hypot(p.x*z-p.z*x,p.y)-.0083,Math.abs(p.x*x+p.z*z)-.092)
            d=Math.min(d,outside)
         }
       }
       const i=Math.floor(t*motion.fps)
       const held=tea?motion.bowl[i][1]>.045:motion.lantern[i][2]>.999
       sample(tea?cup:rod,t,d*1000,held)
     }
   }finally{primary(restore)}
   return {hz:60,units:'mm',method:'vertex clearance to cylinder and closed cup profile, no triangle intersection claim',vertices:indices.map(v=>v.length),rod,cup,gaze:eyeContact(),soles:soles(),lap:fingerRest(body,restTimes),sleeves:checkArms()}
 }
 // The pilot's seated pose comes from a fixed clip sample. The eyes,
 // lids, lashes and brow guard hairs have their own passage clock.
 // Resolve the iris landmark on the fitted mesh. Eyeball pivots and
 // facial proportions vary between the visitors and this rower.
 function pilotEyes(){
   const globes:T.SkinnedMesh[]=[],lids:{weights:number[],l:number,r:number}[]=[]
   rower.traverse(o=>{
      if(!(o instanceof T.SkinnedMesh))return
      if(o.material.name==='Eyes')globes.push(o)
      const keys=o.morphTargetDictionary,w=o.morphTargetInfluences
      if(!keys||!w)return
      const l=keys['eye-left-closure'],r=keys['eye-right-closure']
      if(l!==undefined&&r!==undefined)lids.push({weights:w,l,r})
   })
   if(globes.length!==1||lids.length<2)throw Error('Pilot needs both eyelids and lashes')
   const sphere=globes[0],g=sphere.geometry,uv=g.getAttribute('uv'),ind=g.index
   const q=new T.Quaternion(),e=V(),at=V(),p=V(),aim=V(),origin=V()
   const eyes=['l','r'].map(side=>{
     const pivot=b('Look_'+side)
     const basis=pivot.quaternion.clone()
     const [x,y]=motion.attention.pupilUV[side],site=V(x,1-y,0)
     for(let i=0;i<(ind?.count||uv.count);i+=3){
       const ids=[0,1,2].map(j=>ind?ind.getX(i+j):i+j)
       const [a,b0,c]=ids.map(j=>V(uv.getX(j),uv.getY(j),0))
       const weights=T.Triangle.getBarycoord(site,a,b0,c,V())
       if(!weights||Math.min(weights.x,weights.y,weights.z)<-.00002)continue
       const w=weights.toArray()
       const read=()=>{
          at.set(0,0,0)
          for(let j=0;j<3;j++)at.addScaledVector(sphere.getVertexPosition(ids[j],p),w[j])
          pivot.getWorldPosition(origin)
          return at.applyMatrix4(sphere.matrixWorld).sub(origin).normalize()
       }
       return {pivot,basis,read}
     }
     throw Error('Pilot iris chart '+side)
   })
   const smooth=T.MathUtils.smoothstep,period=ctx.config.geometry.boat.period
   const schedule=[.037,.126,.17,.251,.331,.377,.449,.512,.608,.699,.762,.846,.917,.978]
   const window=(t:number,from:number,to:number)=>smooth(t,from-.052,from+.043)*(1.-smooth(t,to-.028,to+.068))
   const target=V()
   let blink=0,limit=0
   const start=V(),front=V(),fixation=V()
   function update(t:number,strain:number){
      const clock=((t%period)+period)%period
      const u=clock/period,phase=u*Math.PI*2
      blink=0
      for(const event of schedule){
         const d=clock-event*period
         if(d>-.109&&d<.164)blink=Math.max(blink,smooth(d,-.098,-.014)*(1.-smooth(d,.023,.149)))
      }
      const pinch=.078*strain+.012*(1.+Math.sin(phase*17))
      for(const {weights,l,r} of lids){
         weights[l]=pinch+(.858-pinch)*blink
         weights[r]=.012+pinch+(.849-pinch)*blink
      }
      // The skiff travels towards decreasing x. The pilot faces the
      // landing beside the stern. Follow the bank for one fixating
      // interval, saccade to the next one, then glance down at the wake.
      // The interval count is integral so the first and last poses agree.
      const glance=window(clock,.173*period,.193*period)+window(clock,.326*period,.35*period)+window(clock,.752*period,.78*period)
      start.set(0,0,0);front.set(0,0,0)
      for(const eye of eyes){
         eye.pivot.quaternion.copy(eye.basis)
         eye.pivot.updateMatrixWorld(true)
         front.add(eye.read());start.add(origin)
      }
      start.multiplyScalar(.5);front.normalize()
      const jump=39*u+.266+.094*Math.sin(phase*6)
      const unit=jump-Math.floor(jump)
      const passed=unit-smooth(unit,.913,1.)
      const travel=ctx.config.geometry.boat.from-ctx.config.geometry.boat.to
      const slide=(passed-.471)*travel/39
      const depth=3.578+.162*Math.cos(phase*4)-1.292*glance
      const behind=2.974+slide+.118*Math.sin(phase*4-.72)-.96*glance
      // Constrain elevation by the actual eye opening as the back
      // pitches. Intersect the shared sightline with the local water
      // plane or the rise/run envelope of the five wet stone treads.
      const pitch=T.MathUtils.clamp(front.y+.016*Math.sin(phase*13)-.049*glance-.0035,-.467,-.136)
      const bearing=Math.atan2(front.x,-front.z)
      const angle=.66*bearing+.34*Math.atan2(behind,depth)+.017*Math.sin(phase*33)
      const reach=Math.sqrt(1.-pitch*pitch)
      fixation.set(reach*Math.sin(angle),pitch,-reach*Math.cos(angle))
      const run=.16/.34
      const wet=(start.y-.013)/(-pitch)
      const stone=(start.y-.96+(start.z-1.652)*run)/Math.max(.12,-pitch-run*fixation.z)
      target.copy(start).addScaledVector(fixation,Math.min(wet,stone))
      limit=0
      for(const eye of eyes){
         eye.read()
         e.copy(target).sub(origin).normalize()
         const radians=at.angleTo(e)
         limit=Math.max(limit,radians)
         q.setFromUnitVectors(at,e)
         if(radians>.503)q.identity().slerp(new T.Quaternion().setFromUnitVectors(at,e),.503/radians)
         rotateWorld(eye.pivot,q)
      }
   }
   function info(){
      const error=eyes.map(eye=>{
         eye.read()
         return at.angleTo(aim.copy(target).sub(origin))*180/Math.PI
      })
      return {blink,layers:lids.length,angle:limit*180/Math.PI,target:target.toArray(),error}
   }
   return {update,info,closures:schedule.map(u=>u*period)}
 }
 const attending=pilotEyes()
 function tick(t:number,count:number,seek:boolean){
   patrons.forEach(p=>p.tick(t,count,seek))
   primary(t)
   pilot.move(20.91)
   links.forEach((n,i)=>n.quaternion.copy(baseRotations[i]))
   rower.updateMatrixWorld(true)
   const hq=hull.getWorldQuaternion(new T.Quaternion())
   footGap=plant(hq)
   const catchPoint=scull.localToWorld(V(-.684,0,0))
   const exert=T.MathUtils.clamp(1.-(hull.worldToLocal(catchPoint).z+.49)/.198,0,1)
   const roll=-.124-.559*exert
   const xAxis=V(1,0,0).applyQuaternion(hq),yAxis=V(0,1,0).applyQuaternion(hq)
   // Drive the lateral weight transfer from the handle on the rising
   // stroke, independently of the camera, time of day and hull roll.
   // Above, worldToLocal has placed catchPoint in the boat frame.
   const bowDrift=T.MathUtils.smoothstep(catchPoint.y,.785,1.04)
   const zAxis=V(0,0,1).applyQuaternion(hq)
   rotateWorld(spine[0],new T.Quaternion().setFromAxisAngle(xAxis,roll*.55))
   rotateWorld(spine[1],new T.Quaternion().setFromAxisAngle(xAxis,roll*.291))
   rotateWorld(spine[2],new T.Quaternion().setFromAxisAngle(xAxis,roll*.159))
   rotateWorld(spine[3],new T.Quaternion().setFromAxisAngle(xAxis,-roll*.688))
   rotateWorld(spine[4],new T.Quaternion().setFromAxisAngle(yAxis,-.27+.173*Math.sin(t*.63)))
   // The left hand draws the oar high. Turn across the body and
   // counterturn the neck so the sleeve passes clear of chin and hat.
   rotateWorld(spine[0],new T.Quaternion().setFromAxisAngle(zAxis,-.14*bowDrift))
   rotateWorld(spine[0],new T.Quaternion().setFromAxisAngle(yAxis,-.21*bowDrift))
   rotateWorld(spine[3],new T.Quaternion().setFromAxisAngle(yAxis,.1701*bowDrift))
   rotateWorld(spine[1],new T.Quaternion().setFromAxisAngle(xAxis,.114*bowDrift))
   attending.update(t,exert)
   const lift=.017*Math.cos(t*2.3)
   conical.position.copy(hull.worldToLocal(skull.getWorldPosition(V()))).add(V(.009,.111,.022))
   conical.rotation.set(.272+lift+.176*exert,0,-.115-.104*exert)
   ferryGap=wristGap=penetration=0
   const axisX=V(1,0,0).applyQuaternion(scull.getWorldQuaternion(new T.Quaternion()))
   const z=axisX.clone().cross(V(0,1,0).applyQuaternion(hq)).normalize()
   const up=z.clone().cross(axisX)
   for(const [i,chain] of arms.entries()){
     const grip=scull.localToWorld(V(i?-.714:-.466,0,0))
     const result=toolGrip(chain,fingers[i],grip,axisX,up,z,i,.024,binding[i],i?bowDrift:0)
     ferryGap=Math.max(ferryGap,result.error)
     penetration=Math.max(penetration,result.penetration)
     wristGap=Math.max(wristGap,result.wrist)
   }
   hatClearance=brim()
   elbowSleeves.apply(tNow)
   bodyBounds();pilotBounds()
 }
 function crew(position:(t:number)=>void){
   const parts:T.SkinnedMesh[]=[]
   rower.traverse(o=>{if(o instanceof T.SkinnedMesh)parts.push(o)})
   const hand=parts.find(o=>(o.material as T.Material).name.startsWith('Skin'))!
   const hair=parts.find(o=>(o.material as T.Material).name==='Hair')!
   const rest=hand.geometry.getAttribute('position')
   const idx=hand.geometry.getAttribute('skinIndex'),w=hand.geometry.getAttribute('skinWeight')
   const groups=new Map<string,number[]>()
   for(let n=0;n<rest.count;n++){
     if(Math.abs(rest.getX(n))<.302||rest.getY(n)>1.34)continue
     let slot=0
     for(let m=1;m<4;m++)if(w.getComponent(n,m)>w.getComponent(n,slot))slot=m
     const id=hand.skeleton.bones[idx.getComponent(n,slot)].name
     if(!groups.has(id))groups.set(id,[])
     groups.get(id)!.push(n)
   }
   const frames:Record<string,number[]>={}
   const p=V(),M=new T.Matrix4()
   const sample=(name:string,v:number,t:number)=>{
     if(!Number.isFinite(v))throw Error('invalid measured clearance')
     const a=frames[name]||(frames[name]=[999,0,-999,0])
     if(v*1000<a[0]){a[0]=v*1000;a[1]=t}
     if(v*1000>a[2]){a[2]=v*1000;a[3]=t}
   }
   // Support of the selected skinned vertices, in the oar's rigid frame.
   // A positive gap along any axis separates all convex combinations,
   // including every triangle whose three vertices are in the selection.
   const headIds:number[]=[]
   for(let j=0;j<rest.count;j++)if(rest.getY(j)>1.394&&Math.abs(rest.getX(j))<.126)headIds.push(j)
   const head=headIds.map(()=>V()),arms=['r','l'].map(side=>[...groups].filter(([key])=>key.endsWith('_'+side)).flatMap(a=>a[1]))
   const armPos=arms.map(ids=>ids.map(()=>V()))
   if(Math.min(head.length,...arms.map(a=>a.length))<100)throw Error('missing pilot contact vertices')
   const axis=V(),support=V(),diff=V(),delta=V()
   function separation(other?:T.Vector3[],shape=head){
     // Minimise a point of the Minkowski difference. Keep the best verified
     // supporting plane bound even if iteration stops short of the optimum.
     diff.subVectors(shape[0],other?.[0]??V())
     let lower=-Infinity
     for(let k=0;k<19;k++){
       if(diff.lengthSq()<1e-16)break
       axis.copy(diff).normalize()
       let near=Infinity,far=-Infinity
       for(const v of shape){const h=axis.dot(v);if(h<near){near=h;support.copy(v)}}
       if(other){
         let extreme=other[0]
         for(const v of other){const h=axis.dot(v);if(h>far){far=h;extreme=v}}
         support.sub(extreme)
       }else{
         // Blade, pin ball, shaft, grip and lashings. Upper bound in metres.
         const radial=.080/Math.max(1e-12,Math.hypot(axis.y,axis.z))
         support.sub(delta.set(axis.x>0?1.566:-.864,axis.y*radial,axis.z*radial))
       }
       const bound=axis.dot(support)
       lower=Math.max(lower,bound)
       if(diff.length()-lower<.00006)break
       delta.subVectors(support,diff)
       const alpha=T.MathUtils.clamp(-diff.dot(delta)/Math.max(1e-16,delta.lengthSq()),0,1)
       diff.addScaledVector(delta,alpha)
     }
     return lower
   }
   // Outer sleeves include the hem, piping and both rows of cuff stitches.
   const upperParts=parts.filter(o=>['Boat jacket','Indigo binding','Oat linen'].includes((o.material as T.Material).name))
   const bounds=[-1,1].map(s=>upperParts.map(o=>{
     const p=o.geometry.getAttribute('position')
     const ids:number[]=[]
     for(let k=0;k<p.count;k++)if(p.getX(k)*s>=.25)ids.push(k)
     return {o,ids,points:ids.map(()=>V())}
   }).filter(g=>g.ids.length))
   const sleeves=bounds.map(groups=>groups.flatMap(q=>q.points))
   const canopy:T.Vector3[]=[]
   conical.updateMatrixWorld(true)
   const cap=new T.Matrix4().copy(conical.matrixWorld).invert()
   conical.traverse(o=>{
     if(!(o instanceof T.Mesh))return
     const att=o.geometry.getAttribute('position')
     const local=cap.clone().multiply(o.matrixWorld)
     for(let n=0;n<att.count;n++)canopy.push(V().fromBufferAttribute(att,n).applyMatrix4(local))
   })
   const shade=canopy.map(()=>V()),drape=new T.Matrix4(),shadeM=new T.Matrix4()
   const inverse=new T.Matrix4()
   function protectFace(t:number){
     inverse.copy(scull.matrixWorld).invert()
     shadeM.multiplyMatrices(inverse,conical.matrixWorld)
     for(let n=0;n<canopy.length;n++)shade[n].copy(canopy[n]).applyMatrix4(shadeM)
     for(let n=0;n<headIds.length;n++)hand.getVertexPosition(headIds[n],head[n]).applyMatrix4(M)
     sample('head-shaft',separation(),t)
     for(let side=0;side<2;side++){
       const ids=arms[side],points=armPos[side]
       for(let n=0;n<ids.length;n++)hand.getVertexPosition(ids[n],points[n]).applyMatrix4(M)
       sample(side?'head-left':'head-right',separation(points),t)
       for(const g of bounds[side]){
         drape.multiplyMatrices(inverse,g.o.matrixWorld)
         for(let n=0;n<g.ids.length;n++)g.o.getVertexPosition(g.ids[n],g.points[n]).applyMatrix4(drape)
       }
       const sleeve=sleeves[side]
       sample(side?'sleeve-left':'sleeve-right',separation(sleeve),t)
       sample(side?'crown-left':'crown-right',separation(sleeve,shade),t)
       sample(side?'finger-left':'finger-right',separation(points,shade),t)
     }
   }
   let envelopeVertices=0
   const phases=[0,1.28,2.79,4.73,6.512,7.84,8.61,9.54,10.664,11.49,12.711,13.81,14.55,15.75,16.31,17.47,18.219,19.1,21.18,23.03,24.86,27.71,30.08,32.03,37.8]
   for(const t of phases){
     position(t)
     envelopeVertices+=verifyEnvelopes()
   }
   // Sample in simulation seconds, including the instant of closure and
   // recovery on both sides. These tests never run in the live frame loop.
   const period=ctx.config.geometry.boat.period
   const views=new Set([...phases,...Array.from({length:217},(_,i)=>i*period/216)])
   for(const t of attending.closures)for(const d of [-.121,0,.182])views.add(t+d)
   const sight={method:'Pupil UV interpolated on the animated mesh. Error to a shared finite point in degrees. Does not test visibility through the lids or the scene.',period,samples:views.size,layers:attending.info().layers,closures:attending.closures.length,peaks:0,open:0,maxError:0,maxAngle:0,peakAt:0}
   for(const t of [...views].sort((a,b)=>a-b)){
     position(t)
     const state=attending.info()
     if(state.blink>.999&&attending.closures.includes(t))sight.peaks++
     if(state.blink<.001)sight.open++
     if(state.angle>sight.maxAngle)sight.peakAt=t
     sight.maxAngle=Math.max(sight.maxAngle,state.angle)
     sight.maxError=Math.max(sight.maxError,...state.error)
   }
   const start=17.12,end=start+ctx.config.geometry.boat.oarCycle
   const samples=new Set([start,end,18.8,18.956,19.114,19.2].filter(t=>t>=start&&t<=end))
   for(let i=Math.ceil(60*start);i<=Math.floor(60*end);i++)samples.add(i/60)
   const times=[...samples].sort((a,b)=>a-b)
   const drapeShots:{pose:Record<string,number[]>,weights:Record<string,number[]>}[]=[]
   const supports={seat:seated.seat.map(r=>({...r})),deck:seated.deck.map(r=>({...r}))}
   for(const t of times){
     position(t)
     const standing=inspectSeat()
     for(const id of ['seat','deck'] as const){
        for(const [i,r]of standing[id].entries()){
           const check=supports[id][i]
           if(Math.abs(check.near-r.near)>.00002||r.touching<12)throw Error('pilot contact drift '+r.id)
           check.near=Math.min(check.near,r.near)
           check.touching=Math.min(check.touching,r.touching)
        }
     }
     // Capture the exact post-IK pose in hull coordinates, before
     // fitting the working space for spatial triangle comparisons.
     const pose:Record<string,number[]>={},weights:Record<string,number[]>={}
     const hInv=hull.matrixWorld.clone().invert()
     for(const mesh of parts){
        if(mesh.morphTargetInfluences)weights[mesh.name]=mesh.morphTargetInfluences.slice()
        for(const [i,bone] of mesh.skeleton.bones.entries()){
           if(!pose[bone.name])pose[bone.name]=hInv.clone().multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix).elements
        }
     }
     drapeShots.push({pose,weights})
     M.copy(scull.matrixWorld).invert().multiply(hand.matrixWorld)
     protectFace(t)
     for(const [name,list] of groups){
       let gap=1
       for(const k of list){
         hand.getVertexPosition(k,p).applyMatrix4(M)
         const r=Math.max(.024,.023+.009*(p.x+.851)/1.999)
         gap=Math.min(gap,Math.max(Math.hypot(p.y,p.z)-r,-.851-p.x,p.x-1.148))
       }
       sample(name,gap,t)
     }
     M.copy(conical.matrixWorld).invert().multiply(hair.matrixWorld)
     let roof=1,inner=1,crown=1
     for(let k=0;k<hair.geometry.attributes.position.count;k++){
       hair.getVertexPosition(k,p).applyMatrix4(M)
       const r=Math.hypot(p.x,p.z),s=r/.267
       const v=.0755-.151*s+.0107*Math.sin(s*Math.PI)-.0049*Math.exp(-s*s*240)-p.y
       roof=Math.min(roof,v/1.149)
       inner=Math.min(inner,Math.hypot(r-.0905,.0156-p.y)-.0049,Math.hypot(r-.0932,Math.max(0.,-.001-p.y,p.y-.0156))-.0024)
       crown=Math.min(crown,.0706-p.y)
     }
     sample('hat-hair',roof,t);sample('welt-hair',inner,t);sample('centre',crown,t)
     sample('arm-hat',hatClearance,t)
     sample('hand-rig',wristGap,t)
   }
   for(const a of Object.values(frames))for(let k=0;k<a.length;k++)a[k]=Number(a[k].toFixed(3))
   return {steps:times.length,times,envelopeVertices,phases,sight,seated:supports,panels:{pattern:panelPattern(rower),shots:drapeShots},clearance:{sleeveVertices:sleeves.map(a=>a.length),canopyVertices:canopy.length,skinVertices:[head.length,...arms.map(a=>a.length)],method:'support-plane lower bound. Bind-space y > 1.394 m, abs(x) < .126 m vs both forearms/hands (y <= 1.34 m, abs(x) >= .302 m) separately and a .080 m radius oar envelope, x = [-.864,1.566] in oar coordinates. Also compares head vs sleeve mesh beyond abs(x) >= .25 m in bind space, and hat plus woven welt vs each arm and sleeve separately. At discrete poses only.'},units:'mm,s,mm,s',reading:'min / time / max / time. Skinned vertex to shaft by dominant bone. Nominal inner cone and band to hair cap.',frames}
 }
 // Sample the transported cloth at rest once per cast. Subsequent poses
 // fade the local occlusion independently as each fingertip withdraws.
 if(Number.isFinite(motion.lapTime))actor.traverse(o=>{
   if(o instanceof T.SkinnedMesh&&o.material.name.startsWith('Skin'))fingerRest(o,[motion.lapTime],false)
 })
 return {tick,contacts,crew,influenceBoxes,lapPoints,phalanx,pads:padsPos,toes,feet:feetPos,reset(){patrons.forEach(p=>p.clear())},info(){
    return {pose:segment,t:tNow,freeTips:actor.userData.freeTips,pilotSight:attending.info(),coatLinear:Array.from(dye,c=>c.toArray()),visitors:patrons.map(p=>p.info()),root:actor.getObjectByName('pelvis')!.getWorldPosition(V()).toArray(),eyes:face.getWorldPosition(V()).toArray(),
     bowl:bowl.position.toArray(),middle:touch.getWorldPosition(V()).toArray(),right:hand.getWorldPosition(V()).toArray(),grip:grip.toArray(),feet:feetPos.map(v=>v.toArray()),
     hatClearance,maxAnkleTrackErrorM:maxGap,rowFingerDistanceM:ferryGap,rowWristErrorM:wristGap,rowFootErrorM:footGap,shaftIntersectionM:penetration,clips:model.animations.map((a:any)=>[a.name,a.duration,a.tracks.length])}
 },dispose(){
   act.mixer.uncacheRoot(actor);pilot.mixer.uncacheRoot(rower)
   for(const {game,guest} of patrons)game.mixer.uncacheRoot(guest)
   for(const r of [rower,actor,...patrons.map(p=>p.guest)])r.traverse(o=>{if(o instanceof T.SkinnedMesh)o.skeleton.dispose()})
 }}
}

