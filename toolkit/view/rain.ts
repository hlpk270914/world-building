import {garden} from './garden'
import {valley} from './valley'
import {contact,ambientCode} from './contact'
import * as T from 'three'
import {batch,eachMesh,halo,noise} from './core'
import type {Fx,Context} from './core'
import {morning} from './lake'
import {print} from './prints'
export function decorate(ctx:Context):Fx{
 const {scene,world,gray}=ctx
 const grayM=new T.MeshStandardMaterial({color:0xb6b4ac})
 const lamps:T.MeshStandardMaterial[]=[]
 const posters:T.MeshStandardMaterial[]=[]
 const water={value:1}
 const modified=new Set<T.Material>()
 eachMesh(world,o=>{
    const mat=o.material,k=mat.name
    o.castShadow=k!=='glass'&&k!=='light';o.receiveShadow=k!=='light'
    if(gray){
      if(k!=='glass')o.material=grayM
      else{mat.transparent=true;mat.opacity=.186;mat.depthWrite=false;mat.side=T.DoubleSide}
      return
    }
    const printed=print(o)
    if(printed){posters.push(printed);return}
    if(modified.has(mat))return
    modified.add(mat)
    if(k==='light'){lamps.push(mat);return}
    const wood=k.startsWith('wood')
    if(mat.map){
      if(k==='wood'||k==='woodDark')mat.color.set(k==='wood'?'#f5bd96':'#d8af88').multiplyScalar(3.1)
      else if(k==='paving')mat.color.set('#ddddcf').multiplyScalar(1.94)
      else mat.color.set('#c6c8c6')
      mat.map.anisotropy=8
      if(mat.normalMap)mat.normalMap.anisotropy=8
      mat.aoMapIntensity=.75
    }
    if(k==='glass'){
      mat.transparent=true;mat.opacity=.169;mat.depthWrite=false
      mat.color.set('#7aa2a8');mat.roughness=.077;mat.envMapIntensity=1.26;mat.side=T.DoubleSide
    }
    // Weathering is in world space, independent of the GLB's batch partition.
    mat.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 worldPos;\n'+s.vertexShader.replace('#include <project_vertex>',`worldPos=(modelMatrix*vec4(transformed,1.)).xyz;
      #include <project_vertex>`)
      s.uniforms.wetPane=water
      s.fragmentShader='varying vec3 worldPos;\nuniform float wetPane;\n'+noise+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=worldPos.xz+worldPos.y*vec2(.171,.975);
      vec2 glassUV=vec2(worldPos.x+worldPos.z,worldPos.y);

      float grain=mix(vn(st*155.),.5,smoothstep(.002,.021,length(fwidth(st))));
      float patina=fb(st*vec2(3.6,4.1)+.7*grain);
      float portal=smoothstep(51.23,54.1,abs(worldPos.x))*(1.-smoothstep(3.3,4.54,abs(worldPos.z-4.455)));
      diffuseColor.rgb*=(.59+.53*patina+.31*grain)*(1.-.962*portal);
      ${wood?'diffuseColor.rgb*=.69+.55*vn(st*vec2(4.,96.)+patina);':''}
      ${k==='glass'?`
      float trails=smoothstep(.68,.94,vn(glassUV*vec2(117.,3.6)+vn(glassUV*11.)*.21));
      vec3 bead=vec3(0.);
      for(int size=0;size<2;size++){
         vec2 q=glassUV*(size==0?vec2(42.,36.):vec2(141.,137.));
         vec2 id=floor(q);
         float seed=hash12(id+75.83);
         vec2 dif=fract(q)-.5-vec2(hash12(id+.413),hash12(id-12.77))*.648+.324;
         dif.x*=1.-dif.y*.61;
         float radius=(size==0?.067:.081)+hash12(id+.45)*.073;
         vec2 local=dif/radius;
         float lod=1.-smoothstep(.6,2.7,length(fwidth(glassUV))*float(size==0?42:141)/radius);
         float r=length(local);
         float m=lod*(1.-smoothstep(.704,1.,r))*step(seed,wetPane*(size==0?.219:.396));
         bead+=vec3(local,mix(.43,1.,r))*m;
      }
      float dew=bead.z*wetPane;
      diffuseColor.a*=.42+.21*patina+wetPane*(.12+smoothstep(.68,.9,grain)*.39+trails*.62);
      diffuseColor.a=min(1.,diffuseColor.a+dew*.731);
      diffuseColor.rgb+=vec3(.27,.39,.43)*max(0.,bead.y*.63-bead.x*.28)*wetPane;
      `:''}
      `)
      if(k==='glass')s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 hAxis=vec3(viewMatrix*vec4(1.,0.,1.,0.));
        hAxis=normalize(hAxis-normal*dot(hAxis,normal));
        normal=normalize(normal+wetPane*.904*(bead.x*hAxis+bead.y*viewMatrix[1].xyz));
        roughnessFactor=mix(roughnessFactor,.041,dew);
      `)
    }
    mat.customProgramCacheKey=()=>wood?'grain':k==='glass'?'rainGlass':'patina'
 })
 if(!ctx.skipBatch)batch(world)
 const grove=garden(ctx,[[-9.6,.194,-1.962,6.21,0,0],[-5.3,.194,-1.962,5.24,0,1],[5.9,.194,-1.962,5.77,0,1],[9.74,.194,-1.962,6.02,0,0],[-6.2,.04,8.2,5.82,0,0],[8.79,.04,8.137,6.173,0,0],[-10.68,0,15.14,7.36,0,0],[-4.39,0,15.6,6.38,0,0],[9.08,0,15.13,7.185,0,1],[2.32,0,14.88,6.313,0,1]])
 const ridge=valley(ctx)
 const lake=morning(ctx)
 const lights:T.PointLight[]=[],glints:T.Sprite[]=[]
 for(const x of [-1.59,1.36]){
   const pt=new T.PointLight('#ffba60',3.5,3.45,1.84);pt.position.set(x,2.47,.29);scene.add(pt);lights.push(pt)
   const h=halo('#ffc26d',.3);h.scale.set(2.6,.47,1);h.position.set(x,2.624,.35);scene.add(h);glints.push(h)
 }
 // Each event's timestamp is the impact. Reconstruct earlier positions
 // analytically after a seek, without a frame-rate dependent accumulator.
 const drips=(ctx.config.sounds?.points??[]).filter((e:any)=>e.what==='drip'&&e.origin)
 const dropMetal=new T.MeshStandardMaterial({color:'#bcdae9',roughness:.049,metalness:.23,transparent:true,opacity:.68,depthWrite:false})
 const drop=new T.InstancedMesh(new T.SphereGeometry(1,9,6),dropMetal,Math.max(1,6*drips.length)),carrier=new T.Object3D()
 drop.frustumCulled=false;drop.count=0
 scene.add(drop)
 let falling=0
 function drizzle(t:number,wet:number){
    drop.count=0;falling=0
    if(gray||wet<.028)return
    const hold=(x:number,y:number,z:number,r:number,d:number)=>{
       carrier.position.set(x,y,z);carrier.scale.set(r,d,r);carrier.updateMatrix()
       drop.setMatrixAt(drop.count++,carrier.matrix)
    }
    for(const [i,e]of drips.entries()){
       const [x,h,z]=e.origin,floor=e.point[1],duration=Math.sqrt(2*(h-floor)/9.80665)
       const u=(t-e.at+e.cycle)%e.cycle
       const start=t<e.at?t-e.at+duration:u-e.cycle+duration
       if(start>=-.31){
          const r=wet*(.0018+.0037*T.MathUtils.smoothstep(start,-.31,0))
          hold(x,h-4.903325*Math.max(start,0)**2,z,r,r*1.12+.019*Math.max(start,0))
          if(start>=0)falling++
       }
       if(t>=e.at&&u<.203){
          for(let j=0;j<5;j++){
             const angle=j*2.39996+i*1.536
             const speed=.14+.246*Math.sin(1.8*j+2.32*i)**2
             const y=(.53+.43*Math.cos(2.66*j+.42*i)**2)*u-4.903325*u*u
             if(y>.0004)hold(x+u*speed*Math.cos(angle),floor+y,z+u*speed*Math.sin(angle),.00271*wet,.00316*wet)
          }
       }
    }
    drop.instanceMatrix.needsUpdate=true
 }
 const occlusion=contact(ctx)
 const seen=new Set<T.Material>()
 eachMesh(world,o=>{
   const m=o.material
   if(seen.has(m))return
   seen.add(m)
   const fn=m.onBeforeCompile,id=m.customProgramCacheKey()
   m.onBeforeCompile=(s,r)=>{
     fn.call(m,s,r);Object.assign(s.uniforms,occlusion.uniforms)
     s.fragmentShader=ambientCode+s.fragmentShader.replace('#include <lights_fragment_end>',`
       irradiance*=localVisibility(-geometryPosition.z);
       #include <lights_fragment_end>
     `)
   }
   m.customProgramCacheKey=()=>id+' / contact'
 })
 const origin=new T.Vector3().fromArray(ctx.config.light.position)
 return {describe:()=>({zones:grove.info(),falling,drops:drop.count}),tick(t,on,w,q,h){
  grove.update();water.value=w.wet;drizzle(t,w.wet)
  const phase=(h-6)*Math.PI/12,s=Math.sin(phase),day=T.MathUtils.smoothstep(s,-.188,.66)
  const change=T.MathUtils.smoothstep(h,6.5,11.995)
  ctx.sun.position.copy(origin).lerp(new T.Vector3(8,10,5),change)
  ctx.sun.color.set(ctx.config.light.sun).lerp(new T.Color('#fff7ee'),day)
  ctx.sun.intensity=.116+(ctx.config.light.power+change*1.046)*(.532+.468*day)*T.MathUtils.smoothstep(s,-.24,.12)
  ctx.hemi.intensity=ctx.config.light.ambient*(.17+day*.811)
  scene.environmentIntensity=.07+day*.43
  if(gray)ctx.sun.position.set(6,7,4)
  occlusion.render(q==='high')
  ridge(day);lake.update(t,w.wet,w.wind,w.drizzle,q,day,ctx.sun.position)
  lights.forEach(p=>p.intensity=on&&!gray?3.5:0);glints.forEach(p=>p.visible=on&&!gray)
  lamps.forEach(m=>m.emissiveIntensity=on?3.7:0)
  posters.forEach(m=>m.emissiveIntensity=on?(m.name.includes('timetable')?.72:.38):.058)
 },extraBytes(){return occlusion.bytes()+960*540*12},dispose(){occlusion.dispose();lake.dispose()}}
}
