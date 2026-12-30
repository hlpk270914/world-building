// Compress the inner arc of a sewn sleeve as the forearm flexes.
// The material coordinates are lengths along and around the two sleeve
// charts. Use the two posed bones to construct a tangent fillet in metres.
// Its radius is limited by the cuff. Anchor at the sewn shoulder seam and the hem.
// Return corrections to bind coordinates so all passes see the same cloth.
export function settleElbow(coat,T){
 const V=(...v)=>new T.Vector3(...v),M=()=>new T.Matrix4(),step=T.MathUtils.smoothstep
 const g=coat.geometry,src=g.attributes,channels=coat.morphTargetDictionary
 const {uv,skinWeight:weights,skinIndex:joint}=src
 const {bones,boneInverses:bind}=coat.skeleton
 const pelvis=bones.findIndex(b=>b.name==='pelvis')
 if(pelvis<0||!g.morphTargetsRelative||!coat.bindMatrix.equals(M()))throw Error('Jacket bind pose')
 function copy(a){
   const width=a.itemSize,out=new Float32Array(width*a.count)
   for(let i=0;i<a.count;i++)for(let j=0;j<width;j++)out[i*width+j]=a.getComponent(i,j)
   return out
 }
 // Keep the authored tangent attribute intact. This cloth is lit
 // from its geometric normal and fragment derivatives, with no normal
 // map, anisotropy or tangent input on its material.
 const fabric=coat.material
 if(fabric.normalMap||fabric.anisotropy||fabric.clearcoatNormalMap)throw Error('Tangent-space jacket requires a dynamic tangent basis')
 const rest=copy(src.position),count=rest.length,normal=copy(src.normal)
 const dynamic=(k,array,width)=>{
    const a=new T.BufferAttribute(array.slice(),width)
    a.setUsage(T.DynamicDrawUsage)
    g.setAttribute(k,a);return a
 }
 const position=dynamic('position',rest,3),norm=dynamic('normal',normal,3)
 const pos=position.array,normals=norm.array
 const gp=g.morphAttributes.position,gn=g.morphAttributes.normal
 const inv=M(),eps=1.e-12
 const smooth=new Float32Array(count),posed=new Float32Array(count)
 const ids=new Int32Array(count/3).fill(-1)
 const seams=new Map()
 const sides=['l','r'].map((side,k)=>{
   const sg=k?-1:1,el=channels['Elbow '+side],sh=channels['Shoulder '+side]
   if(!gp[el]||!gp[sh]||!gn[el]||!gn[sh])throw Error('Jacket pressure channels')
   const ep=copy(gp[el]),sp=copy(gp[sh]),en=copy(gn[el]),sn=copy(gn[sh])
   const indices=['upperarm_','lowerarm_','hand_'].map(tag=>bones.findIndex(b=>b.name===tag+side))
   const [a,b,c]=indices.map(n=>bones[n])
   const start=k?2.26:1.45
   let first=Infinity,last=-Infinity
   for(let i=0;i<uv.count;i++){
     const u=uv.getX(i)
     if(u>start-.025&&u<start+.63){first=Math.min(first,u);last=Math.max(last,u)}
   }
   if(last-first<.45||last-first>.51)throw Error('Upper arm seam')
   const pivots=indices.map(n=>V().setFromMatrixPosition(bind[n].clone().invert()))
   const upward=V(0,0,sg)
   const u0=upward.clone().cross(pivots[0].clone().sub(pivots[1])).normalize()
   const u1=upward.clone().cross(pivots[1].clone().sub(pivots[2])).normalize()
   const groups=new Map(),saved=new Array(uv.count),high=[]
   const collar=bones.findIndex(b=>b.name==='clavicle_'+side),spine=bones.findIndex(b=>b.name==='spine_03')
   if(collar<0||spine<0)throw Error('Shoulder joint')
   for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),w=uv.getY(i)
      if(u<first||u>last)continue
      const v=w-(k?.006*(1-step(w,.729,.814)):0)
      if(v<.536)continue
      if(w>=.768)high.push(i)
      let share=0,fore=0,back=0,neck=0
      for(let h=0;h<4;h++){
        let n=joint.getComponent(i,h),r=weights.getComponent(i,h)
        if(n===indices[0])share+=r
        if(n===indices[1])fore+=r
        if(n===collar)neck+=r
        if(n===spine)back+=r
      }
      if(Math.abs(share+fore+back+neck-1)>1.e-5)throw Error('Sleeve chart crosses an unrelated joint '+v)
      const key=w+'/'+share+'/'+fore+'/'+back+'/'+neck
      let row=groups.get(key)
      if(!row){
        const q=v-.7212,f=Math.abs(q),t=q*(.773+.181*step(f,.02,.151))
        const side=1-step(v,.765,.867)
        row={v,t,s:Math.abs(t),sign:t<0?-1:1,twist:step(t,-.131,.122),
          mix:step(v,.539,.591)*(1-step(v,.821,.892)),
          recoil:.027*step(v,.535,.593)*side,gate:step(v,.539,.562)*(1-step(v,.963,1)),
          high:w>=.768,ridge:.021*step(w,.78,.877)*(1-step(w,.919,.986)),
          width:.067+.009*step(t,-.165,-.091)+.003*Math.cos(t*38),
          share,fore,neck,torso:back,indices:[],forward:M(),back:M()}
        groups.set(key,row)
      }
      const j=3*i
      const pointKey=rest[j]+'/'+rest[j+1]+'/'+rest[j+2]
      if(!seams.has(pointKey))seams.set(pointKey,j)
      ids[i]=seams.get(pointKey)
      const f=(u-first)/(last-first)
      const rotation=-2*Math.PI*((f<.00001||f>.99999)?0:f)
      row.indices.push(j);saved[i]=rotation
   }
   // The sleeve is attached to a spine/clavicle blend above the armhole.
   // The last ring stays on the bodice. Keep folds along the length of
   // each material strip, including both copies of the chart seam.
   const warp=[]
   high.sort((a,b)=>uv.getX(a)-uv.getX(b))
   for(let i of high){
      if(!warp.length||uv.getX(i)-uv.getX(warp[warp.length-1][0])>.002)warp.push([])
      warp[warp.length-1].push(i)
   }
   for(let group of warp)group.sort((a,b)=>uv.getY(a)-uv.getY(b))
   const offsets=[0],ordered=[]
   for(let group of warp){
      if(group.length<3||uv.getY(group[group.length-1])<.999)throw Error('Open shoulder span')
      for(let i of group)ordered.push(i*3)
      offsets.push(ordered.length)
   }
   const rows=[...groups.values()]
   if(!rows.length)throw Error('Missing sleeve')
   for(let row of rows){
      row.vertices=Int32Array.from(row.indices)
      row.ct=Float64Array.from(row.indices,j=>Math.cos(saved[j/3]))
      row.st=Float64Array.from(row.indices,j=>Math.sin(saved[j/3]))
      row.t47=Math.sin(row.t*47)
      row.c47=Math.cos(row.t*47)
      row.indices=null
   }
   return {sg,el,sh,ep,sp,en,sn,a,b,c,rows,collar,spine,lines:Int32Array.from(ordered),stops:Int32Array.from(offsets),m2:M(),m3:M(),s0:bind[indices[0]],s1:bind[indices[1]],u0,u1,origin:V(),lower:V(),upper:V(),x:V(),y:V(),z:V(),A:V(),B:V(),m0:M(),m1:M()}
 })
 const faces=[],indices=g.index
 for(let i=0;i<indices.count;i+=3){
   const a=indices.getX(i),b=indices.getX(i+1),c=indices.getX(i+2)
   if(ids[a]<0||ids[b]<0||ids[c]<0)continue
   faces.push(3*a,3*b,3*c,ids[a],ids[b],ids[c])
 }
 const tris=Int32Array.from(faces)
 function bend(part){
   const {sg,el,sh,ep,sp,rows,a,b,c,origin,upper,lower,u0,u1,x,y,z,A,B,s0,s1,m0,m1}=part
   const ew=coat.morphTargetInfluences[el],sw=coat.morphTargetInfluences[sh]
   origin.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv)
   upper.setFromMatrixPosition(a.matrixWorld).applyMatrix4(inv).sub(origin).normalize()
   lower.setFromMatrixPosition(c.matrixWorld).applyMatrix4(inv).sub(origin).normalize()
   x.copy(upper).sub(lower).normalize()
   y.copy(upper).add(lower).normalize()
   z.crossVectors(x,y)
   const co=upper.dot(x),sn=upper.dot(y),phi=Math.atan2(sn,co)
   m0.copy(inv).multiply(a.matrixWorld).multiply(s0)
   m1.copy(inv).multiply(b.matrixWorld).multiply(s1)
   A.copy(u0).transformDirection(m0);B.copy(u1).transformDirection(m1)
   const high=Math.atan2(A.dot(z),co*A.dot(y)-sn*A.dot(x))
   const low=Math.atan2(B.dot(z),co*B.dot(y)+sn*B.dot(x))
   const delta=Math.atan2(Math.sin(high-low),Math.cos(high-low))
   const R=Math.min(.108,.122*co/Math.max(.0001,sn))
   const L=Math.max(1.e-6,R*sn/co)
   const center=R/co,bulge=center-R
   const intense=step(phi,.36,.774),weight=step(phi,.15,.64)
   const near=Math.min(.071,Math.max(.039,R-.019))
   const {m2,m3,spine,collar}=part
   const m=m0.elements,n=m1.elements
   const u2=m2.copy(inv).multiply(bones[spine].matrixWorld).multiply(bind[spine]).elements
   const u3=m3.copy(inv).multiply(bones[collar].matrixWorld).multiply(bind[collar]).elements
   for(let row of rows){
     const {t,s,sign,vertices,ct,st,share}=row
     const f=row.forward.elements
     for(let k=0;k<16;k++)f[k]=m[k]*share+n[k]*row.fore+u2[k]*row.torso+u3[k]*row.neck
     const r=row.back.copy(row.forward).invert().elements
     const rot=low+delta*row.twist,C=Math.cos(rot),S=Math.sin(rot)
     const ang=phi*Math.min(1,s/L),sine=sign*Math.sin(ang),cosine=Math.cos(ang)
     const ext=Math.max(0,s-L),di=sign*ext*co,dj=ext*sn
     const radius=.077+.82*bulge*(1-step(s,0,L)),scale=row.mix*weight
     const amount=.0036*(.31+.69*intense)
     const f0=f[0],f1=f[1],f2=f[2],f4=f[4],f5=f[5],f6=f[6],f8=f[8],f9=f[9],f10=f[10],f12=f[12],f13=f[13],f14=f[14]
     const r0=r[0],r1=r[1],r2=r[2],r4=r[4],r5=r[5],r6=r[6],r8=r[8],r9=r[9],r10=r[10]
     for(let h=0;h<vertices.length;h++){
       const j=vertices[h]
       const u=C*ct[h]-S*st[h]
       const p=rest[j]+ew*ep[j]+sw*sp[j],q=rest[j+1]+ew*ep[j+1]+sw*sp[j+1],c=rest[j+2]+ew*ep[j+2]+sw*sp[j+2]
       const ax=f0*p+f4*q+f8*c+f12,ay=f1*p+f5*q+f9*c+f13,az=f2*p+f6*q+f10*c+f14
       if(u<=-.37||scale===0){
          posed[j]=ax;posed[j+1]=ay;posed[j+2]=az
          pos[j]=rest[j];pos[j+1]=rest[j+1];pos[j+2]=rest[j+2]
          continue
       }
       const v=C*st[h]+S*ct[h],v3=v*(3-4*v*v),u3=u*(4*u*u-3)
       const ridge=amount*(.31*(row.t47*u3+row.c47*v3)+.69*Math.sin(127*t-4*v+1.3*v3))*(.88-.24*step(u,-.27,.67))
       const width=row.width+ridge
       const d=R-u*((u<0?radius:near+.004*Math.cos(52*t+4*v))+ridge)
       const I=d*sine+di,J=center-d*cosine+dj,K=width*v
       let X=origin.x+x.x*I+y.x*J+z.x*K
       const Y=origin.y+x.y*I+y.y*J+z.y*K,Z=origin.z+x.z*I+y.z*J+z.z*K
       if(row.recoil&&sg*X<.26&&Y>.793&&Y<1.213&&Math.abs(Z-.034)<.175)X+=sg*row.recoil*(1-step(sg*X,.143,.26))*step(Y,.793,.918)*(1-step(Y,1.107,1.213))*(1-step(Math.abs(Z-.034),.078,.175))
       const fade=scale*step(u,-.37,.4)
       const dx=(X-ax)*fade,dy=(Y-ay)*fade,dz=(Z-az)*fade
       posed[j]=ax+dx;posed[j+1]=ay+dy;posed[j+2]=az+dz
       pos[j]=rest[j]+r0*dx+r4*dy+r8*dz
       pos[j+1]=rest[j+1]+r1*dx+r5*dy+r9*dz
       pos[j+2]=rest[j+2]+r2*dx+r6*dy+r10*dz
     }
   }
 }
 // Apply the short-range pressure at the rear fold, easing toward the
 // elbow and the stitched boundary. Work in pelvic coordinates so a
 // seated pose has the same drape when the actor turns.
 function drape(part){
   const {lines,stops,rows,sg}=part
   for(let row of rows){
     if(!row.high)continue
     const t=sg*row.ridge
     const band=row.vertices
     for(let h=0;h<band.length;h++){
       const j=band[h],x=posed[j],z=posed[j+2]
       smooth[j]=x;smooth[j+1]=posed[j+1];smooth[j+2]=z
       posed[j]=x+t*(1-step(sg*x,.186,.251))*(1-step(z,-.049,.013))
     }
   }
   for(let h=1;h<stops.length;h++){
     const start=stops[h-1],end=stops[h]-1,idx=lines[start]
     for(let k=0;k<4;k++){
       let ax=posed[idx],ay=posed[idx+1],az=posed[idx+2]
       for(let n=start+1;n<end;n++){
         const j=lines[n],s=lines[n+1],x=posed[j],y=posed[j+1],z=posed[j+2]
         posed[j]=.3*x+.35*(ax+posed[s])
         posed[j+1]=.3*y+.35*(ay+posed[s+1])
         posed[j+2]=.3*z+.35*(az+posed[s+2])
         ax=x;ay=y;az=z
       }
     }
   }
   for(let row of rows){
     if(!row.high)continue
     const r=row.back.elements,band=row.vertices
     for(let h=0;h<band.length;h++){
       const j=band[h],x=posed[j]-smooth[j],y=posed[j+1]-smooth[j+1],z=posed[j+2]-smooth[j+2]
       pos[j]+=r[0]*x+r[4]*y+r[8]*z
       pos[j+1]+=r[1]*x+r[5]*y+r[9]*z
       pos[j+2]+=r[2]*x+r[6]*y+r[10]*z
     }
   }
 }
 // Area-weight the actual posed faces, welding the duplicated UV seam for
 // lighting, then undo the two-bone blend and remove the two active morphs.
 function frame(){
   smooth.fill(0,lo,lo+span)
   for(let i=0;i<tris.length;i+=6){
      const a=tris[i],b=tris[i+1],c=tris[i+2]
      const x=posed[b]-posed[a],y=posed[b+1]-posed[a+1],z=posed[b+2]-posed[a+2]
      const p=posed[c]-posed[a],q=posed[c+1]-posed[a+1],r=posed[c+2]-posed[a+2]
      const nx=y*r-z*q,ny=z*p-x*r,nz=x*q-y*p
      const d=tris[i+3],e=tris[i+4],f=tris[i+5]
      smooth[d]+=nx;smooth[d+1]+=ny;smooth[d+2]+=nz
      smooth[e]+=nx;smooth[e+1]+=ny;smooth[e+2]+=nz
      smooth[f]+=nx;smooth[f+1]+=ny;smooth[f+2]+=nz
   }
   for(let side of sides){
     const {en,sn}=side,ew=coat.morphTargetInfluences[side.el],sw=coat.morphTargetInfluences[side.sh]
     for(let row of side.rows){
       const r=row.back.elements,a=row.gate
       const vertices=row.vertices
       for(let m=0;m<vertices.length;m++){
          const i=vertices[m]
          const j=ids[i/3]
          const x=smooth[j],y=smooth[j+1],z=smooth[j+2]
          const p=r[0]*x+r[4]*y+r[8]*z,q=r[1]*x+r[5]*y+r[9]*z,w=r[2]*x+r[6]*y+r[10]*z
          const n=1/Math.max(eps,Math.sqrt(p*p+q*q+w*w))
          normals[i]=normal[i]*(1-a)+a*(n*p-ew*en[i]-sw*sn[i])
          normals[i+1]=normal[i+1]*(1-a)+a*(n*q-ew*en[i+1]-sw*sn[i+1])
          normals[i+2]=normal[i+2]*(1-a)+a*(n*w-ew*en[i+2]-sw*sn[i+2])

       }
     }
   }
 }
 // Express the live sleeve points in the same local frame as the
 // skinning bounds. The palette union alone encloses only morphs and
 // ordinary skin weights. Include the elbow displacement for both the
 // draw and each small triangle range used by the walk camera.
 const patchAll=Int32Array.from(sides.flatMap(side=>side.rows.flatMap(row=>Array.from(row.vertices))))
 const lo=patchAll.reduce((n,v)=>Math.min(n,v),Infinity)
 const span=patchAll.reduce((n,v)=>Math.max(n,v),-Infinity)+3-lo
 const writeRange=attr=>{
   // The solver always covers the full active sleeve range, even if a
   // shot did not draw it. Never grow the pending-update list on a seek.
   attr.clearUpdateRanges()
   attr.addUpdateRange(lo,span)
   attr.needsUpdate=true
 }
 const bounds=new T.Box3(),backToSkin=M()
 let posedOnce=false
 function track(geometry,vertices){
   if(geometry!==g)return
   const part=vertices?Int32Array.from(vertices.filter(i=>ids[i]>=0),i=>3*i):patchAll
   if(!part.length)return
   return box=>{
      if(!posedOnce)return
      let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity
      for(let i=0;i<part.length;i++){
         const j=part[i],u=posed[j],v=posed[j+1],w=posed[j+2]
         lx=Math.min(lx,u);ly=Math.min(ly,v);lz=Math.min(lz,w)
         hx=Math.max(hx,u);hy=Math.max(hy,v);hz=Math.max(hz,w)
      }
      backToSkin.copy(coat.bindMatrixInverse).multiply(bones[pelvis].matrixWorld).multiply(bind[pelvis])
      bounds.min.set(lx,ly,lz);bounds.max.set(hx,hy,hz)
      box.union(bounds.applyMatrix4(backToSkin))
   }
 }
 let previous=-1
 return {rest,track,apply(t){
    if(t===previous)return
    previous=t
    inv.copy(bones[pelvis].matrixWorld).multiply(bind[pelvis]).invert()
    for(let part of sides){bend(part);drape(part)}
    posedOnce=true
    frame()
    writeRange(position);writeRange(norm)
 }}
}
