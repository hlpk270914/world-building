import * as T from 'three'
import {atmosphere} from './program.mjs'
import {ambientCode} from './contact'
import {CSM} from 'three/examples/jsm/csm/CSM.js'
import {noise,sky,eachMesh} from './core'
import type {Context,Weather} from './core'
const sat=(t:number)=>Math.max(0,Math.min(1,t))
function makeCascades(cam:T.PerspectiveCamera,scene:T.Scene){
 const csm=new CSM({camera:cam,parent:scene,cascades:2,mode:'practical',maxFar:25,
   shadowMapSize:2048,shadowBias:-.000118,lightDirection:new T.Vector3(-1,-2,1).normalize(),lightIntensity:2.1,lightNear:.36,lightFar:77,lightMargin:19})
   csm.fade=true
   csm.lights.forEach((l,i)=>{l.shadow.normalBias=i?.013:.0033;l.shadow.bias=i?-.000069:-.000036})
 return csm
}
// Queue the real skin program while the static GLB is still decoding.
// The temporary light rig contributes type/count information only. It
// never draws, shares no mutable skins with the cast and does not upload
// placeholder textures. Any different material key compiles normally.
export function queuePortrait(config:Context['config'],renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,scene:T.Scene,actor:T.Group,
                              display:(m:T.Material)=>void){
 const source=actor.getObjectByName('Face_and_hands')
 if(!(source instanceof T.SkinnedMesh)||!(source.material instanceof T.MeshStandardMaterial)||
      !source.material.name.startsWith('Skin')||!scene.environment)return
 const rig=new T.Scene()
 rig.environment=scene.environment;rig.fog=scene.fog
 rig.add(new T.HemisphereLight())
 // One moving light, seven pendants, bow and optional stern.
 const count=9+Number(!!config.stern)
 for(let j=0;j<count;j++){const lamp=new T.PointLight();lamp.castShadow=j===0;rig.add(lamp)}
 const cascades=makeCascades(cam.clone(),rig)
 const skin=source.material.clone()
 skin.userData.portrait=[.172,.129]
 const subject=new T.SkinnedMesh(source.geometry,skin)
 rig.add(subject)
 const dispose=()=>{
   skin.dispose();cascades.remove();cascades.dispose()
   rig.clear()
 }
 try{
    configureSurfaces({config,textures:{},gray:false},cascades,{},{})(rig)
    display(skin)
    renderer.compile(subject,cam,rig)
    renderer.getContext().flush()
    return dispose
 }catch(error){dispose();throw error}
}
export function lighting(ctx:Context,occlusion:any){
 const {scene,cam,hemi,sun,config,gradient,gray}=ctx
 const times=config.bounce.states as [number,number,number[],number][]
 const daySky=new T.Color(config.light.sky),floor=new T.Color(config.light.fill),nightSky=new T.Color('#6686af')
 const direct=new T.Color(),upper=new T.Color(),toward=new T.Vector3()
 const sunPath=new T.Vector3(),moonPath=new T.Vector3()
 const coordX=new T.Vector3(),coordY=new T.Vector3(),skyAxis=new T.Vector3(0,1,0)
 const flight={day:1,electric:0,open:true,warm:1,guests:0,cloud:.2,sun:toward,light:direct,sky:upper}
 const csm=ctx.skipCascades?null:makeCascades(cam,scene)
 if(csm)scene.remove(sun,sun.target)
 const meta=gradient!.metadata
 const [nx,ny,nz]=meta.shape
 const bits=new Uint16Array(gradient!.field.length)
 for(let i=0;i<bits.length;i++)bits[i]=T.DataUtils.toHalfFloat(gradient!.field[i])
 if(meta.coefficients?.join('/')!=='mean/2x/2y/2z'||bits.length!==16*nx*ny*nz*times.length)throw Error('invalid directional light atlas')
 const gl=ctx.renderer.getContext() as WebGL2RenderingContext
 if(Math.max(nx,ny*4,nz*times.length)>gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))throw Error('3D texture size limit')
 const field=new T.Data3DTexture(bits,nx,ny*4,nz*times.length)
 field.type=T.HalfFloatType;field.format=T.RGBAFormat;field.unpackAlignment=1
 field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true
 ctx.textures.field=field
 if(config.eco){
   // A single mip chain of band-limited values for stone, wear and fibres.
   const bits=new Uint8Array(512*512)
   let r=(config.seed||37011)>>>0
   for(let i=0;i<bits.length;i++){
     r=(Math.imul(r,1664525)+1013904223)>>>0
     bits[i]=r>>>24
   }
   const speck=new T.DataTexture(bits,512,512,T.RedFormat)
   speck.name='Fine material grain'
   speck.generateMipmaps=true;speck.minFilter=T.LinearMipmapLinearFilter;speck.magFilter=T.LinearFilter
   speck.wrapS=speck.wrapT=T.RepeatWrapping;speck.needsUpdate=true
   ctx.textures.speck=speck
 }
 const pupil=ctx.motion?.attention?.pupilUV||{l:[.292061,.290020],r:[.707834,.70206]}
 const uniforms={
   wbFootings:{value:ctx.textures.occlusion},wbField:{value:field},wbCell:{value:new T.Vector3(nx,ny,nz)},wbLo:{value:new T.Vector3().fromArray(meta.min)},wbHi:{value:new T.Vector3().fromArray(meta.max)},
   wbSlice:{value:new T.Vector4(0,1,0,times.length)},wbTime:{value:0},wbWet:{value:1},wbWear:{value:.83},wbDay:{value:1},wbWind:{value:1},wbWarm:{value:0},
   wbApron:{value:null as T.Texture|null},wbApronMatrix:{value:new T.Matrix4()},wbApronLevel:{value:0},wbApronLive:{value:0},wbApronPass:{value:0},
   wbPupils:{value:new T.Vector4(pupil.l[0],1-pupil.l[1],pupil.r[0],1-pupil.r[1])},
   wbLeft:{value:new Float32Array(80)},
   wbCup:{value:new T.Vector3()},wbHead:{value:new T.Vector3()},wbPend:{value:new Float32Array(21)},
   wbKey:{value:toward},wbLap:{value:new Float32Array(40)},wbPads:{value:new Float32Array(36)},wbLamp:{value:new T.Vector3()},wbHull:{value:new T.Matrix4()},wbToes:{value:new Float32Array(6)},wbFootL:{value:new T.Vector3()},wbFootR:{value:new T.Vector3()}
 }
 const matSky=sky(scene,`varying vec3 ray;uniform sampler2D hd;
   uniform vec3 toward,skyTint,sunTint,sunPath,moonPath;
   uniform float day,clock,gray,moisture;
   ${noise}
   void main(){
     vec3 d=normalize(ray);
     vec2 uv=vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
     vec3 atmosphere=texture2D(hd,uv+vec2(.21+clock*.00018,0.)).rgb;
     float cosA=max(0.,dot(toward,d));
     float rim=pow(1.-max(0.,d.y),3.);
     vec3 evening=mix(vec3(.0017,.0047,.0138),vec3(.024,.042,.074),rim);
     vec3 light=min(atmosphere,vec3(3.4))*(.282+.287*skyTint);
     light*=mix(vec3(.896,.959,1.034),vec3(.473,.737,.946),smoothstep(.09,.91,d.y));
     float daylight=smoothstep(.012,.428,day)*mix(.72,1.,day);
     vec3 v=mix(evening,light,daylight);
     v+=sunTint*(.26*pow(cosA,11.)+.21*pow(cosA,76.));
     // Two layers of broken cloud. The low deck drifts faster, with
     // darker self-shadow on the side facing away from the moving sun.
     // Radiance only: never a wash over meshes, including distant buildings.
     float hEdge=smoothstep(.058,.441,d.y);
     vec2 ground=d.xz/sqrt(.013+max(0.,d.y)*max(0.,d.y));
     vec2 drift=ground*vec2(1.03,1.72)+vec2(clock*.00317,.00183*clock);
     mat2 curve=mat2(.882,.471,-.471,.882);
     vec2 band=curve*drift;
     float cirrus=fb(ground*vec2(.857,3.14)+vec2(clock*.0014,-.471));
     float mass=fb(band+vec2(5.313,3.165));
     vec2 curl=band*1.607+vec2(4.74,.148)+.821*mass+.263*cirrus;
     float lobes=fb(curl);
     float wisps=fb(curl*3.973+.787*lobes);
     float content=.49*mass+.37*lobes+.14*wisps;
     float level=.489-.064*moisture;
     float wrap=smoothstep(level-.084,level+.104,content+.137*rim);
     float thick=smoothstep(level+.008,level+.204,content);
     float hood=fb(curl+.169*toward.xz);
     float edge=clamp(.42+2.31*(lobes-hood)-1.03*(content-.57),.0,1.);
     float dusk=smoothstep(.041,.236,day)*(1.-smoothstep(.229,.687,day));
     float altitude=clamp(d.y,0.,1.);
     float until=1.-smoothstep(.23,.82,altitude);
     vec3 air=mix(vec3(.386,.591,.841),vec3(.056,.223,.529),altitude);
     air*=mix(vec3(.676,.775,.994),vec3(1.),day);
     air+=vec3(.251,.267,.283)*smoothstep(.482,.746,cirrus);
     air+=vec3(.361,.133,.027)*dusk*until;
     vec3 billow=mix(vec3(.853,.887,.938),vec3(.174,.234,.327),thick);
     billow*=mix(vec3(.372,.484,.736),vec3(1.),day);
     billow+=edge*(.713+.642*cosA)*(1.-.37*thick)*mix(vec3(.646,.742,.896),vec3(.947,.547,.28),dusk);
     vec3 skylight=mix(air,billow,wrap);
     float haze=1.-smoothstep(.03,.451,altitude);
     vec3 envelope=skylight*(.764+.212*min(atmosphere,vec3(2.8)))*(.914+.31*day);
     envelope+=skyTint*(.131+.42*haze);
     vec3 deck=mix(evening*(.774+.481*wrap),envelope,daylight);
     deck+=sunTint*(.17*pow(cosA,12.)+.27*pow(cosA,137.))*(1.-.651*wrap*thick);
     v=mix(v+skyTint*(.168+.291*rim)*daylight,deck,.42+.58*hEdge);
     // Keep the two apparent discs tied to independent orbits rather than
     // tracing the blending direction used to stabilise the shadow cascade.
     float solarRadius=length(d-sunPath),lunarRadius=length(d-moonPath);
     float sigma=clamp(.55*length(fwidth(d)),.00012,.0035);
     float sunDisc=1.-smoothstep(.0045-sigma,.0045+sigma,solarRadius);
     float moonDisc=1.-smoothstep(.0044-sigma,.0044+sigma,lunarRadius);
     float hazeMoon=exp(-lunarRadius*12.);
     float eclipse=mix(1.,.042,wrap*thick);
     float sunset=exp(-abs(sunPath.y)*6.21);
     float solarAngle=max(.0,dot(sunPath,d));
     vec3 peach=vec3(.433,.124,.039)*sunset*(.231+.769*solarAngle);
     v+=peach*(.56+.44*wrap)*(.82*rim+.21*hEdge);
     v+=vec3(1.,.844,.693)*smoothstep(-.006,.104,sunPath.y)*(.214*pow(solarAngle,125.)+1.94*pow(solarAngle,1284.)+19.*sunDisc)*eclipse;
     float geocentric=smoothstep(.017,.32,moonPath.y)*(1.-smoothstep(.052,.41,day));
     vec3 moonLight=mix(vec3(1.,.681,.497),vec3(.728,.817,.996),smoothstep(.102,.443,moonPath.y));
     float penumbra=smoothstep(-.00461,.00344,d.x-moonPath.x);
     float maria=.746+.237*vn((d.xy-moonPath.xy)*771.);
     v+=moonLight*geocentric*(moonDisc*(.797+.31*penumbra)*maria*eclipse+.049*hazeMoon*(1.-.71*thick));
     vec2 dust=uv*vec2(1137.,576.);
     float star=hash12(floor(dust));
     float spot=length(fract(dust)-.5);
     float peak=smoothstep(.9957,.9998,star);
     v+=vec3(.146,.151,.183)*peak*(1.-smoothstep(.01,.223,spot))*(1.-wrap*.86)*(1.-smoothstep(.06,.29,day))*smoothstep(.11,.66,d.y);
     gl_FragColor=vec4(mix(v,vec3(.61),gray),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,{hd:{value:ctx.textures.hdr||new T.DataTexture(new Uint8Array([127,127,127,255]),1,1)},toward:{value:toward},sunPath:{value:sunPath},moonPath:{value:moonPath},skyTint:{value:upper},sunTint:{value:direct},day:{value:1},clock:{value:0},moisture:{value:.13},gray:{value:gray?1:0}},true)
 let old=''
 function update(t:number,h:number,w:Weather,quality:string){
   const next=times.findIndex(x=>x[0]>h),i=next<0?0:next,j=(i-1+times.length)%times.length
   const a=times[j],b=times[i],u=T.MathUtils.smoothstep(h+(h<a[0]?24:0),a[0],b[0]+(i===0?24:0))
   const phase=Math.PI*(h-6)/12,d=Math.sin(phase),noon=Math.max(0,d)
   const day=gray?1:a[1]+(b[1]-a[1])*u
   flight.day=day;flight.electric=gray?0:a[3]+(b[3]-a[3])*u
   const state=atmosphere(config,ctx.story,h)
   flight.open=state.open;flight.warm=state.warm;flight.guests=state.guests
   flight.electric*=state.light
   flight.cloud=w.drizzle
   // The night source does not flip from west to east at sunset.
   const noonTint=new T.Color().fromArray(a[2]).lerp(new T.Color().fromArray(b[2]),u)
   // Artistic 24-hour trajectories in local coordinates, not an ephemeris.
   // Blend only the single key used by CSM while its intensity is low.
   const offset=phase-(config.light.lunarDelayHours??1.46)*Math.PI/12
   sunPath.set(-Math.cos(phase),d,.68).normalize()
   moonPath.set(Math.cos(offset),-.846*Math.sin(offset),.619).normalize()
   const above=T.MathUtils.smoothstep(d,-.259,.0)
   toward.copy(moonPath).lerp(sunPath,above)
   toward.y=Math.max(.02,toward.y);toward.normalize()
   upper.copy(nightSky).lerp(daySky,day).multiply(noonTint)
   direct.copy(new T.Color('#b8d5ff')).lerp(noonTint,above)
   const strength=gray?2.6:(config.light.power*Math.pow(noon,.57)*(1-w.drizzle*.48)+.237*(1-above)*T.MathUtils.smoothstep(-.051,.164,moonPath.y))
   if(gray){direct.set('#ffffff');toward.set(.78,1,.39).normalize()}
   hemi.color.copy(gray?new T.Color(0xffffff):upper);hemi.groundColor.copy(floor).multiplyScalar(.34+.57*day)
   hemi.intensity=gray?1.52:config.light.ambient*(day+.246+.344*(1-day)**1.6)
   scene.environmentIntensity=gray?0:(config.light.environment??.45)*(.192+day*.808)
   scene.environmentRotation.y=.21*Math.PI*2
   if(csm){
    csm.lightDirection.copy(toward).negate()
    const dims=quality==='high'?[2048,1536]:[1536,1024]
    for(const [k,l] of csm.lights.entries()){
      l.color.copy(direct);l.intensity=strength
      if(l.shadow.mapSize.x!==dims[k]){
        l.shadow.map?.dispose();l.shadow.map=null
        l.shadow.mapSize.setScalar(dims[k]);l.shadow.needsUpdate=true
      }
    }
    const key=cam.aspect+' '+cam.fov+' '+quality
    if(key!==old){csm.updateFrustums();old=key}
    csm.update()
    // The r188 add-on first snaps every cascade using a single control
    // size. Our per-cascade depth buffers use different sizes. Align both
    // light and target with the actual grid in the light's own basis.
    coordX.crossVectors(csm.lightDirection,skyAxis).normalize()
    coordY.crossVectors(coordX,csm.lightDirection).normalize()
    for(const l of csm.lights){
      const s=l.shadow
      const dx=(s.camera.right-s.camera.left)/s.mapSize.x
      const dy=(s.camera.top-s.camera.bottom)/s.mapSize.y
      const u=l.position.dot(coordX),v=l.position.dot(coordY)
      l.position.addScaledVector(coordX,Math.round(u/dx)*dx-u)
       .addScaledVector(coordY,Math.round(v/dy)*dy-v)
      l.target.position.copy(l.position).add(csm.lightDirection)
    }
   }else{sun.position.copy(toward).multiplyScalar(19.3);sun.intensity=strength;sun.color.copy(direct)}
   direct.multiplyScalar(strength)
   matSky.uniforms.moisture.value=w.drizzle;matSky.uniforms.day.value=day;matSky.uniforms.clock.value=t*w.wind
   uniforms.wbSlice.value.set(j,i,u,times.length)
   uniforms.wbTime.value=t;uniforms.wbWind.value=w.wind
   uniforms.wbWear.value=gray?0:sat(w.wear??.83)
   uniforms.wbWet.value=gray?0:Math.min(1,w.wet*state.wet)*(.81+.19*(1-day))
   uniforms.wbDay.value=day;uniforms.wbWarm.value=flight.electric
   // A bounded aperture correction inside the shop. The camera moves
   // continuously through the entrances and can turn towards the channel.
   // Use spatial weights so two visits to a pose have the same exposure.
   const glass=cam.matrixWorld.elements
   const depth=1-T.MathUtils.smoothstep(cam.position.z,-2.482,-.943)
   const room=depth*(1-T.MathUtils.smoothstep(Math.abs(cam.position.x),6.351,7.561))
   const atWindow=1-T.MathUtils.smoothstep(glass[10],-.931,.583)
   const eyeGain=1+room*(.954-.69*atWindow)*day
   ctx.renderer.toneMappingExposure=gray?1:config.light.exposure*(1+1.37*(1-day)**2)*eyeGain
 }
 const install=configureSurfaces(ctx,csm,uniforms,occlusion.uniforms)
 return {install,uniforms,update,flight,dispose(){csm?.remove();csm?.dispose();field.dispose()}}
}
function configureSurfaces(ctx:Pick<Context,'config'|'textures'|'motion'|'gray'>,csm:CSM|null,uniforms:Record<string,T.IUniform>,local:Record<string,T.IUniform>){
 const {config,gray}=ctx
 // The bias strip folds back over the wrist. Linear UV interpolation by
 // row index stretches a 1.35 mm stripe as far as a 14 mm return. Approximate
 // arc length on the seam line of the sewn piece. Retain the author's UV.
 function welt(p:T.BufferGeometry){
  if(p.hasAttribute('_welt'))return
  const pts=p.getAttribute('position'),uv=p.getAttribute('uv')
  const attr=new T.BufferAttribute(new Float32Array(pts.count*3),3)
  p.setAttribute('_welt',attr)
  if(!uv)return
  let low=Infinity,high=-Infinity,outboard=true,braid=true
  for(let i=0;i<pts.count;i++){
    const y=pts.getY(i),row=7*(1-uv.getY(i))
    low=Math.min(low,y);high=Math.max(high,y)
    if(Math.abs(pts.getX(i))<.28)outboard=false
    if(Math.abs(row-Math.round(row))>.001)braid=false
  }
  const isBelt=!outboard&&low>.961&&high<1.015
  if(!outboard&&!isBelt)return
  if(isBelt&&pts.count>1500){
    for(let i=0;i<pts.count;i++)attr.setXYZ(i,945*uv.getX(i),39*(1-uv.getY(i)),3)
    return
  }
  const rows=isBelt?[0,6,25,33,39]:braid?[0,10.35,16.45,22.78,28.91,42.02,44.4,47.1]:
    [0,7.11,12.24,25.31,30.32,31.68,33.43,36.43,37.79,40.55,45.64,48.4,54.6,59.2,66.8,76.9,91.4,115.5]
  const width=isBelt?1028:braid?374:338
  for(let i=0;i<pts.count;i++){
    const row=(1-uv.getY(i))*(rows.length-1)
    if(Math.abs(row-Math.round(row))>.001||!(Math.round(row) in rows)){attr.array.fill(0);return}
    attr.setXYZ(i,width*uv.getX(i),rows[Math.round(row)],isBelt?3:braid?2:1)
  }
 }
 function install(root:T.Object3D){
  // This scene has a fixed set of light objects. Their position,
  // brightness and colour are animated independently.
  let pointCount=0
  // The folded piping shares a material with the jacket. Inspect the
  // actual skinned jacket before visiting shared materials in draw order.
  const cut=new T.Vector4()
  let measured=false
  root.traverse(o=>{
    if(o instanceof T.PointLight)pointCount++
    if(!(o instanceof T.SkinnedMesh)||!o.morphTargetDictionary)return
    const names=o.morphTargetDictionary
    if(names['Shoulder l']===undefined)return
    for(const [name,index] of [['Elbow l',0],['Elbow r',1],['Shoulder l',4],['Shoulder r',5]] as const){
      if(names[name]!==index)throw Error('Check sleeve control '+name)
    }
    if(measured)return
    const uv=o.geometry.getAttribute('uv')
    const start=[Infinity,Infinity],end=[-Infinity,-Infinity]
    for(let i=0;i<uv.count;i++){
       const u=uv.getX(i)
       if(u<1.4||u>=3)continue
       const side=u<2.08?0:1
       start[side]=Math.min(start[side],u)
       end[side]=Math.max(end[side],u)
    }
    for(const k of [0,1])if(!(end[k]-start[k]>.18&&end[k]-start[k]<.74))throw Error('Missing sleeve panel '+k)
    cut.set(start[0],end[0]-start[0],start[1],end[1]-start[1])
    measured=true
  })
  if(!measured&&ctx.motion?.cloth?.['Shoulder l'])throw Error('Missing skinned sleeve charts')
  const lamps={value:pointCount}
  const seen=new Set<T.Material>()
  eachMesh(root,o=>{
   const m=o.material
   if(m.name==='Indigo binding'||m.name==='Oat linen')welt(o.geometry)
   if(seen.has(m)||!m.isMeshStandardMaterial)return
   seen.add(m)
   const name=m.name
   // Give each sub-pixel strand its actual transverse width. In the
   // shader only the integration support grows, not the nominal width.
   let fine=false
   const hairViewport=new T.Vector4()
   const lock=name==='Soft black'||name==='Warm black'||name==='Dormant silver'
   if((lock||name==='Guard hairs'||name==='Eyelashes')&&o instanceof T.SkinnedMesh){
     const g=o.geometry,idx=g.index,uv=g.getAttribute('uv'),p=g.getAttribute('position')
     if(!idx||!p||(!lock&&!uv))throw Error('missing fibre cross-sections')
     const other=new Int32Array(p.count).fill(-1)
     let regular=true
     // Groomed hair is built as strips. Validate the two-vertex anatomical
     // sections before relying on the artist's order. A reordered optional
     // mesh still draws its unexpanded ribbons.
     if(lock){
       for(let i=0;i<idx.count;i+=3){
         const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
         const lo=Math.min(a,b,c),hi=Math.max(a,b,c)
         if((hi>>>1)-(lo>>>1)!==1){regular=false;break}
         if((a^1)===b)other[a]=b,other[b]=a
         else if((b^1)===c)other[b]=c,other[c]=b
         else if((c^1)===a)other[c]=a,other[a]=c
         else{regular=false;break}
       }
     }else{
       for(let i=0;i<idx.count;i+=3)for(let j=0;j<3;j++){
         const a=idx.getX(i+j),b=idx.getX(i+(j+1)%3)
         if(uv.getY(a)===uv.getY(b)&&uv.getX(a)!==uv.getX(b)){
           other[a]=b;other[b]=a
         }
       }
     }
     if(regular&&!other.includes(-1)){
       const edge=new T.BufferAttribute(new Float32Array(p.count*4),4)
       for(let i=0;i<p.count;i++){
         const j=other[i]
         edge.setXYZW(i,(p.getX(i)-p.getX(j))*.5,(p.getY(i)-p.getY(j))*.5,(p.getZ(i)-p.getZ(j))*.5,lock?(i%2?1:-1):2*uv.getX(i)-1)
       }
       // Track the centre of each two-edge strip. The tip can be thinner
       // than a pixel, so differentiating its projected width would give
       // an unreliable specular direction. Use the rest tangent instead.
       if(lock&&!config.eco&&!gray){
         const track=new T.BufferAttribute(new Int16Array(p.count*4),4,true)
         const linked=new Uint8Array(p.count>>1)
         for(let i=0;i<idx.count;i+=3){
            const hi=Math.max(idx.getX(i),idx.getX(i+1),idx.getX(i+2))
            linked[hi>>1]=1
         }
         const centre=(j:number,v:T.Vector3)=>v.set(
           .5*(p.getX(j)+p.getX(j+1)),.5*(p.getY(j)+p.getY(j+1)),.5*(p.getZ(j)+p.getZ(j+1)))
         const start=new T.Vector3(),along=new T.Vector3()
         let salt=0
         for(let j=0;j<p.count;j+=2){
           const row=j>>1
           if(!linked[row]){
             // The same value on both edges, stable as the head turns.
             const h=Math.imul(j+437749,19349663)>>>0
             salt=((h^(h>>>16))>>>0)/4294967296
           }
           centre(linked[row]?j-2:j,start)
           centre(linked[row+1]?j+2:j,along).sub(start)
           if(along.lengthSq()<1.e-13)along.set(0,1,0)
           else along.normalize()
           track.setXYZW(j,along.x,along.y,along.z,salt)
           track.setXYZW(j+1,along.x,along.y,along.z,salt)
         }
         g.setAttribute('_wisp',track)
       }
       g.setAttribute('_wbHalf',edge)
       fine=true
       m.alphaTest=0
       o.onBeforeRender=renderer=>{renderer.getCurrentViewport(hairViewport)}
     }
   }
   const stone=/^(slate|waterside slate|cobbles|moss|pottery|mortar)$/i.test(name)
   const wood=/^(lattice|beam|blackwood|deck|lightwood|lacquer|pitch)$/i.test(name)
   const clothBolt=m.userData.wbCloth==='rack'
   const curtain=m.userData.wbCloth==='curtain'
   const arch=m.userData.turned==='arch'
   const post=wood&&!!m.userData.turned,endGrain=name==='Heartwood'
   const peened=name==='peened',hemp=name==='hawser'
   const bronze=peened||/^(copper|gold|darkBronze)$/i.test(name)
   const bail=name==='copper'&&config.style==='quay'
   const silk=/^(silk|selvedge|sienna|ruby|damask|glow|linen|lampshade|canopy|Storm blue ramie|Charcoal twill|Oat linen|Indigo binding|reed|rope|Boat jacket)/i.test(name)
   const braid=name==='Knot buttons'
   const shoe=['Worked sole','Shoe binding','Shoes','Dark socks'].includes(name)
   const skin=name.startsWith('Skin'),fiber=shoe||name.includes('ramie')||name.includes('twill')||name==='canopy'||name==='Boat jacket'||braid||name==='Indigo binding'||name==='Oat linen'
   const band=name==='Oat linen'||name==='Indigo binding'
   const flax=name==='flax'
   const twill=name==='Charcoal twill'
   const jacket=name==='Storm blue ramie'||name==='Boat jacket',iris=name==='Eyes',tea=name==='tea'
   const portrait=skin&&!!m.userData.portrait
   const micro=skin&&!!o.geometry.getAttribute('_micro_ao')
   const ceramic=name==='china'||name==='celadon'||name==='earthenware'
   const clay=name==='earthenware'
   const porcelain=ceramic&&!clay&&config.style==='quay'
   const enamel=name==='Enamel and gums'
   const undercoat=name==='Sable undercoat'
   const vessel=!!m.userData.vessel
   const fallen=name.startsWith('Fallen ')
   const rush=name==='Stone fern',blade=name==='fern',tuft=undercoat||['Hair','Warm black','Soft black','Dormant silver','Guard hairs'].includes(name)
   const leaf=/fern|leav|willow|foliage/i.test(name)
   const clayTile=/^(roof|tileEnd|shingle)$/.test(name),bark=name==='Bark',wall=name==='plaster'
   const g=name==='glass',earth=/^(soil|twigs|mineral|tealichen)$/.test(name)
   // The stem and every blade sharing its node receive the same
   // displacement field. Extra flutter vanishes at the petiole.
   const twig=!!o.geometry.getAttribute('_twig')
   const sprig=name==='Willow foliage'
   const stemWind=twig?'attribute float _twig;\n':''
   const shift=(twig?`
      transformed.x+=.014*wbWind*_twig*sin(.956*wbTime+position.x*1.35+position.z*.876-.416*position.y);
   `:'')+(sprig?`
      transformed.x+=${twig?'.010':'.024'}*wbWind*sin(1.374*wbTime+position.z*3.173+position.x*3.814-.631*position.y)*smoothstep(.018,.926,uv.y);
   `:'')
   if(shift){
      const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
      const distance=new T.MeshDistanceMaterial()
      for(const mat of [depth,distance]){
         mat.customProgramCacheKey=()=>['breeze',twig,sprig].join('/')
         mat.onBeforeCompile=shader=>{
            shader.uniforms.wbTime=uniforms.wbTime
            shader.uniforms.wbWind=uniforms.wbWind
            shader.vertexShader=stemWind+'uniform float wbTime,wbWind;\n'+shader.vertexShader.replace('#include <project_vertex>',shift+'\n#include <project_vertex>')
         }
      }
      o.customDepthMaterial=depth
      o.customDistanceMaterial=distance
   }
   const prep=m.onBeforeCompile
   if(csm)csm.setupMaterial(m)
   const csmPrepare=csm?m.onBeforeCompile:null
   const groomed=lock&&fine&&!config.eco&&!gray
   const key=['field',groomed,twig,sprig,vessel,fallen,post,arch,endGrain,fine,curtain,clothBolt?name:'',band,shoe?name:'',enamel,undercoat,tuft,name==='Hair',hemp,peened,braid,stone,wood,bronze,bail,silk,g,earth,leaf,blade,rush,skin,fiber,jacket,twill,iris,tea,micro,portrait,flax,ceramic,porcelain,clay,clayTile,bark,wall,gray,name==='selvedge',name==='silk',name==='lattice',name==='canopy',name==='reed',!!csm].join('/')
   m.customProgramCacheKey=()=>key
   m.onBeforeCompile=(code,rend)=>{
    if(csmPrepare)csmPrepare.call(m,code,rend)
    prep.call(m,code,rend)
    Object.assign(code.uniforms,uniforms,local)
    const physical=code.fragmentShader
    code.uniforms.wbPointCount=lamps
    if(skin){
       code.uniforms.wbCreaseCount={value:14}
       code.uniforms.wbSpots={value:6}
       code.uniforms.wbSingles={value:14}
    }
    if(config.eco)code.uniforms.wbSpeck={value:ctx.textures.speck}
    if(jacket)code.uniforms.wbSleeves={value:cut}
    if(skin&&!gray){
      // Estimate the penumbra of the lantern on the face and hands.
      // A comparison cube cannot return raw depths. Probe concentric
      // distances along neighbouring directions to locate blockers.
      const chunk=T.ShaderChunk.shadowmap_pars_fragment
      const begin=chunk.indexOf('float getPointShadow(')
      const anchor=chunk.indexOf('shadow = 0.0;',begin)
      const finish=chunk.indexOf('shadow *= 0.2;',anchor)
      if(begin<0||anchor<0||finish<0)throw Error('Review point shadow patch for this Three.js version')
      const silkShadow=chunk.slice(0,anchor)+`
        float dLamp=max(.11,lightDistance);
        float scan=min(.065,.034/dLamp),band=.0;
        for(int u=0;u<7;u++){
          vec2 disk=vogelDiskSample(u,7,1.943);
          vec3 beam=normalize(bd3D+(tangent*disk.x+bitangent*disk.y)*scan);
          vec3 ray=abs(beam);
          float vDepth=depthB/max(max(ray.x,ray.y),ray.z);
          // A folded cuff can be only 10-40 mm in front of the wrist.
          // Keep the close blocker independent of the lamp cap and handle.
          float hem=1.-texture(shadowMap,vec4(beam,depthA+vDepth/.965));
          float nearFold=1.-texture(shadowMap,vec4(beam,depthA+vDepth/.926));
          float raised=1.-texture(shadowMap,vec4(beam,depthA+vDepth/.87));
          float floated=1.-texture(shadowMap,vec4(beam,depthA+vDepth/.737));
          float remote=1.-texture(shadowMap,vec4(beam,depthA+vDepth/.557));
          band+=.0058*hem+.0082*nearFold+.013*raised+.024*floated+.038*remote;
        }
        // Radius in radians. Cap the search at the opening of the lamp.
        float spread=min(.073,band*(.124/dLamp));
        // The paper shell diffuses the light over a small finite angle,
        // including for very close blockers which fall between probes.
        float wrap=1.-smoothstep(.31,.74,dLamp);
        float width=texelSize+.0017+spread+wrap*.0097;
        shadow=0.;
        for(int u=0;u<32;u++){
          vec2 disk=vogelDiskSample(u,32,phi*.117+.064);
          vec3 beam=normalize(bd3D+(tangent*disk.x+bitangent*disk.y)*width);
          vec3 ray=abs(beam);
          float vDepth=depthB/max(max(ray.x,ray.y),ray.z);
          float receiver=1.-.397*length(disk)*(spread+.0063*wrap);
          shadow+=texture(shadowMap,vec4(beam,depthA+vDepth/receiver));
        }
        shadow*=.03125;
      `+chunk.slice(finish+'shadow *= 0.2;'.length)
      code.fragmentShader=code.fragmentShader.replace('#include <shadowmap_pars_fragment>',silkShadow)
    }
    if(csm){
       // Rotate neither the pattern nor the footprint with the screen.
       // Combine a separable 1,3,4,3,1 kernel and its fractional shift in
       // three pairs per axis. Each hardware comparison filters four
       // neighbours. The centre moves continuously between depth texels.
       const source=T.ShaderChunk.shadowmap_pars_fragment
       const start=source.indexOf('float getShadow( sampler2DShadow')
       const pcf=source.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;',start)
       const tail=source.indexOf(') * 0.2;',pcf)
       if(start<0||pcf<0||tail<0||tail>source.indexOf('return mix(',pcf))throw Error('Recheck cascade filter')
       const intact=source.slice(pcf,tail+8)
       const sample=`
          vec2 c=shadowCoord.xy*shadowMapSize-.5;
          vec2 f=fract(c);
          vec2 w0=4.-3.*f,w2=1.+3.*f;
          vec2 startAt=floor(c)+.5;
          vec2 a=(startAt-2.+(3.-2.*f)/w0)/shadowMapSize;
          vec2 b=(startAt+(3.+f)/7.)/shadowMapSize;
          vec2 d=(startAt+2.+f/w2)/shadowMapSize;
          // Project the receiver's local tangent plane into the depth map.
          // Compare each bilinear sample at its own point on that plane.
          // One texel of uncertainty covers the hardware's four comparisons;
          // no multi-centimetre light gap around legs or thresholds.
          vec3 dx=dFdx(shadowCoord.xyz),dy=dFdy(shadowCoord.xyz);
          float det=dx.x*dy.y-dy.x*dx.y;
          vec2 slope=vec2(dx.z*dy.y-dx.y*dy.z,dx.x*dy.z-dx.z*dy.x);
          slope*=sign(det)/max(abs(det),1.e-13);
          slope=clamp(slope,vec2(-4.),vec2(4.));
          vec2 biasA=(a-shadowCoord.xy)*slope,biasB=(b-shadowCoord.xy)*slope,biasD=(d-shadowCoord.xy)*slope;
          vec2 gradient=abs(slope)/shadowMapSize;
          float k=shadowCoord.z-.902*(gradient.x+gradient.y);
          shadow=(
            w0.y*(w0.x*texture(shadowMap,vec3(a.x,a.y,k+biasA.x+biasA.y))+7.*texture(shadowMap,vec3(b.x,a.y,k+biasB.x+biasA.y))+w2.x*texture(shadowMap,vec3(d.x,a.y,k+biasD.x+biasA.y)))+
            7.*(w0.x*texture(shadowMap,vec3(a.x,b.y,k+biasA.x+biasB.y))+7.*texture(shadowMap,vec3(b.x,b.y,k+biasB.x+biasB.y))+w2.x*texture(shadowMap,vec3(d.x,b.y,k+biasD.x+biasB.y)))+
            w2.y*(w0.x*texture(shadowMap,vec3(a.x,d.y,k+biasA.x+biasD.y))+7.*texture(shadowMap,vec3(b.x,d.y,k+biasB.x+biasD.y))+w2.x*texture(shadowMap,vec3(d.x,d.y,k+biasD.x+biasD.y)))
          )/144.;
       `
       const body=code.fragmentShader.replace('#include <shadowmap_pars_fragment>',source)
       if(!body.includes(intact))throw Error('cascade filter unavailable')
       code.fragmentShader=body.replace(intact,sample)
    }
    if(iris){
      code.uniforms.wbSocket={value:m.userData.socket.inverse}
      code.uniforms.wbBlink={value:m.userData.socket.lids}
      code.uniforms.wbBrim={value:m.userData.socket.brim?1:0}
    }
    if(band)code.uniforms.wbBraid={value:name==='Indigo binding'?1:0}
    if(portrait)code.uniforms.wbCharacter={value:new T.Vector2(...m.userData.portrait)}
    code.vertexShader=(groomed?'attribute vec4 _wisp; varying vec4 wbFibre;\n':'')+stemWind+(porcelain?'attribute vec4 _wbPorcelain; varying vec4 wbPorcelain;\n':'')+(vessel?'attribute vec4 _wbWheel; varying vec4 wbWheel;\n':'')+(bail?'attribute vec4 _wbTool; varying vec4 wbTool;\n':'')+(clothBolt?'attribute float _wbHang;\n':'')+(name==='Hair'?'attribute float _nape;\n':'')+(jacket?'varying vec2 wbFlex;\n':'')+(band?'attribute vec3 _welt;\nvarying vec3 wbWelt;\n':'')+(undercoat?'attribute float _bud;\n':'')+(portrait?'attribute vec3 _rest;\n':'')+(micro?'attribute float _micro_ao;\nvarying float wbMicro;\n':'')+'varying vec2 wbTea;varying vec3 wbP;varying vec3 wbLocal;uniform float wbTime,wbWind;\n'+code.vertexShader.replace('#include <project_vertex>',`
      ${vessel?'wbWheel=_wbWheel;':''}
      ${porcelain?'wbPorcelain=_wbPorcelain;':''}
      ${bail?'wbTool=_wbTool;':''}
      wbLocal=${portrait?'_rest':'position'};
      ${jacket?`
        wbFlex=vec2(-1.,0.);
        #if defined( USE_MORPHTARGETS ) && MORPHTARGETS_COUNT >= 6
         wbFlex=position.x>.0?vec2(morphTargetInfluences[0],morphTargetInfluences[4])
                             :vec2(morphTargetInfluences[1],morphTargetInfluences[5]);
        #endif
      `:''}
      ${micro?'wbMicro=_micro_ao;':''}
      ${band?'wbWelt=_welt;':''}
      ${undercoat?'wbTea=vec2(_bud,1.);':''}
      ${name==='Hair'||hemp||tea||iris||flax||fallen||leaf||bark||twill||jacket||shoe||band||clothBolt||post||name==='silk'?'wbTea=uv;':''}
      ${shift}
      ${blade?'transformed.x+=.018*wbWind*sin(1.116*wbTime+transformed.z*3.1+transformed.x*2.3)*smoothstep(.1,1.,1.-uv.y);':rush?'transformed.x+=.0039*wbWind*sin(2.413*wbTime+transformed.z*4.1+transformed.x*11.3)*smoothstep(.15,1.,uv.y);':leaf&&!sprig?'transformed.x+=.024*wbWind*sin(.922*wbTime+transformed.z*1.3+transformed.x*2.3)*smoothstep(.84,3.1,transformed.y);':''}
      ${clothBolt?`
        float flutter=_wbHang;
        transformed.z+=flutter*wbWind*(.021*sin(wbTime*1.47+wbLocal.x*2.61)+.017*cos(wbTime*.91+wbLocal.y*6.317));
      `:''}
      ${curtain?`
        float tied=1.-smoothstep(.023,.278,abs(transformed.y-2.374));
        float fall=1.-smoothstep(1.868,3.13,transformed.y);
        float gust=wbWind*sin(wbTime*1.16+transformed.x*3.26);
        transformed.z+=(.009*gust+.0054*wbWind*sin(7.*transformed.y+wbTime*2.71))*(1.-tied)*fall;
        transformed.x+=.0046*gust*fall*fall*(1.-tied);
      `:''}
      ${name==='Hair'?'wbTea.x=_nape;':''}
      vec4 wbModel=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       wbModel=instanceMatrix*wbModel;
      #endif
      wbP=(modelMatrix*wbModel).xyz;
      ${fine?`
       // A tapered strip is often narrower than one sample. Expand
       // about its centre line by one screen pixel on either side.
       // Position and offset are expressed in the same skinned frame.
       vec3 fibreOffset=(bindMatrixInverse*boneMatX*bindMatrix*vec4(_wbHalf.xyz,0.)).xyz;
       vec3 delta=(modelViewMatrix*vec4(fibreOffset,0.)).xyz;
       vec3 centre=(modelViewMatrix*vec4(transformed-fibreOffset,1.)).xyz;
       float distanceZ=max(.017,-centre.z);
       vec2 projected=delta.xy+centre.xy*delta.z/distanceZ;
       float pixelHalf=length(projected)*projectionMatrix[1][1]*max(1.,wbExtent.w)*.5/distanceZ;
       float pad=min(64.,.97/max(.00001,pixelHalf));
       transformed+=fibreOffset*pad;
       wbTea=vec2(_wbHalf.w*(1.+pad),0.);
       ${groomed?`
         vec4 F=bindMatrixInverse*boneMatX*bindMatrix*vec4(_wisp.xyz,0.);
         wbFibre=vec4(normalize((modelMatrix*F).xyz),_wisp.w);
       `:''}
      `:''}
      #include <project_vertex>
     `)
    const common=`
     ${micro?'varying float wbMicro;':''}
     ${groomed?'varying vec4 wbFibre;':''}
      ${vessel?'varying vec4 wbWheel;':''}
     ${bail?'varying vec4 wbTool;':''}
     ${porcelain?'varying vec4 wbPorcelain;':''}
      varying vec2 wbTea;varying vec3 wbP;varying vec3 wbLocal;
     ${jacket?'varying vec2 wbFlex;uniform vec4 wbSleeves;':''}
     uniform highp sampler3D wbField;
     uniform int wbPointCount;
     uniform int wbCreaseCount,wbSpots,wbSingles;
     uniform float wbApronPass;
     ${stone&&!gray?'uniform sampler2D wbApron;uniform mat4 wbApronMatrix;uniform float wbApronLive,wbApronLevel;':''}
     uniform vec3 wbCup,wbHead,wbPend[7];
     uniform vec3 wbPads[12],wbToes[2];
     uniform vec4 wbLap[10];
     uniform vec3 wbKey,wbCell,wbLo,wbHi,wbLamp,wbFootL,wbFootR;
     uniform mat4 wbHull;
     // Finite paper body of the forward lantern. Its caps roll with
     // the hull. The frosted panels still scatter toward the deck.
     float prowTransmission(vec3 ray) {
       float rr=dot(ray,ray);
       vec3 toEye=-(mat3(wbHull)*ray);
       float axis=abs(toEye.y)*inversesqrt(max(.00001,rr));
       float shade=1.-.862*smoothstep(.643,.98,axis);
       // Project against the curved upper rail. The side of the boat
       // below the rail receives scattered light but is out of the
       // direct beam. Dimensions come from the six strakes in quay.py.
       float fall=-toEye.y;
       if(fall>.317){
         float h=min(1.,abs((toEye.x-2.535)/2.652));
         float t=(.642-.246*pow(h,2.88))/fall;
         float q=abs((min(t,1.)*toEye.x-2.535)/2.652);
         float side=.7082*(1.-.94*pow(q,2.41));
         float radius=.019+.12*clamp(1.-t,0.,1.);
         float crosses=smoothstep(-radius,radius,min(t,1.)*abs(toEye.z)-side+.04);
         float below=1.-smoothstep(.943,1.036,t);
         shade*=1.-.871*below*crosses;
       }
       return shade*rr/(rr+.0185);
     }
     uniform vec4 wbSlice,wbPupils;
     ${iris?'uniform mat4 wbSocket;uniform vec2 wbBlink;uniform float wbBrim;':''}
     uniform float wbTime,wbWet,wbWear,wbDay,wbWind,wbWarm;
     ${band?'uniform float wbBraid;varying vec3 wbWelt;':''}
     ${portrait?'uniform vec2 wbCharacter;':''}
     ${noise}
     ${ambientCode}
     ${post&&!gray?`
       // Wrap the noise lattice itself. A repeating image and a repeating
       // unfiltered hash do not have the same boundary derivatives.
       float postNoise(vec2 uv,float count,float lengthwise){
          vec2 p=uv*vec2(count,lengthwise);
          vec2 i=floor(p),f=fract(p);
          f=f*f*(3.-2.*f);
          float lo=mod(i.x,count),hi=mod(i.x+1.,count);
          vec2 a=vec2(lo,i.y),b=vec2(hi,i.y),v=vec2(0.,1.);
          return mix(mix(hash12(a),hash12(b),f.x),mix(hash12(a+v),hash12(b+v),f.x),f.y);
       }
     `:''}
      ${bronze&&!gray?`
       // Smooth trilinear noise with different slice offsets. All coordinates
       // are in metres before the material-specific frequency multipliers.
       float castNoise(vec3 p,out vec3 slope){
         vec3 k=floor(p),f=fract(p),rate=6.*f*(1.-f);
         f=f*f*(3.-2.*f);
         vec2 g0=k.xy+vec2(37.,109.)*mod(k.z,1021.);
         vec2 g1=k.xy+vec2(37.,109.)*mod(k.z+1.,1021.);
         vec2 s=vec2(1.,0.);
         vec4 a=vec4(hash12(g0),hash12(g0+s),hash12(g0+s.yx),hash12(g0+1.));
         vec4 b=vec4(hash12(g1),hash12(g1+s),hash12(g1+s.yx),hash12(g1+1.));
         vec4 v=mix(a,b,f.z);
         vec2 row=mix(v.xz,v.yw,f.x);
         vec4 delta=b-a;
         slope=rate*vec3(mix(v.y-v.x,v.w-v.z,f.y),row.y-row.x,
           mix(mix(delta.x,delta.y,f.x),mix(delta.z,delta.w,f.x),f.y));
         return mix(row.x,row.y,f.y);
       }
       float castNoise(vec3 p){vec3 unused;return castNoise(p,unused);}
      `:''}
      ${(twill||jacket)&&!gray?`
       // Needle-shaped hollow and an asymmetric soft roll. x and w
       // are distances along the cloth in metres, held in the rest pose.
       float pinch(float x,float w){
         vec3 t=vec3(x/w)*vec3(1.,.79,.65)+vec3(0.,1.121,-1.176);
         vec3 r=exp(-t*t);
         return dot(r,vec3(-1.,.732,.283));
       }
      `:''}
     ${skin&&!gray?`
      // The nail beds, joint axes and patch extents below were measured on
      // the MPFB bind mesh in millimetres. Mirroring happens before posing.
      void plateAt(inout vec4 bed,vec3 p,vec3 tip,vec3 axis,vec3 back,vec2 radii){
        vec3 d=p-tip;
        vec2 q=vec2(dot(d,cross(axis,back)),dot(d,axis))/radii;
        float thick=dot(d,back);
        float edge=smoothstep(-2.84,-.8,thick)*(1.-smoothstep(1.56,3.37,thick));
        float s=dot(q,q)+.39*thick*thick;
        if(s<bed.w)bed=vec4(q,edge,s);
      }
      // Return a broad perfusion map and two sets of crease depths.
      vec3 jointAt(inout vec3 slope,vec3 dx,vec3 dy,vec3 p,vec3 j,vec3 dir,vec3 back,float size,float tissue){
        vec3 d=(p-j)/size;
        if(dot(d,d)>225.)return vec3(0.);
        float z=dot(d,back);
        float x=dot(d,cross(dir,back));
        float y=dot(d,dir);
        float dome=(1.-smoothstep(5.4,12.,length(d)));
        float knuckle=smoothstep(-1.84,1.35,z);
        float skew=.47*sin(j.x*.748+j.z*.663);
        float furrow=y+(.029+.04*skew)*x*x+(.09+.287*skew)*x-.966*tissue+.227+1.32*skew;
        float transverse=furrow+.791*cos(x*.32);
        float thin=furrow-1.814+(.183+.48*skew)*x;
        float thin2=furrow+2.234-(.059-.334*skew)*x;
        // Integrate the furrow over the projected width of this digit.
        // A one-pixel box contributes width squared / 12 to the variance.
        vec2 footprint=vec2(dot(dir,dx),dot(dir,dy))/size;
        float blur2=dot(footprint,footprint)/6.;
        float m=inversesqrt(1.+2.14*blur2);
        float f=inversesqrt(1.+3.252*blur2);
        float trough=m*exp(-2.14*m*m*transverse*transverse);
        float crease1=(.263+.431*tissue)*f*exp(-3.252*f*f*thin*thin);
        float crease2=(.181+.426*tissue)*f*exp(-3.252*f*f*thin2*thin2);
        float wrinkles=crease1+crease2;
        float ridge=1.-smoothstep(.43,2.1,abs(transverse));
        float region=dome*knuckle*(1.-smoothstep(4.1,9.,abs(x)));
        float palm=(1.-smoothstep(-6.,-3.,z))*(1.-smoothstep(8.,15.,length(d)));
        float fold=y+.026*x*x+.73*tissue-1.82;
        float inner=m*exp(-1.98*m*m*fold*fold);
        // Differentiate the crease cross-sections analytically in bind space.
        // The shallow surrounding relief can still use screen derivatives.
        vec3 span=cross(dir,back);
        vec3 dd=dir+span*(2.*(.029+.04*skew)*x+.09+.287*skew);
        vec3 rise=(-4.28*m*m*transverse*trough)*(dd-.25312*sin(x*.32)*span);
        rise-=6.504*f*f*(thin*crease1*(dd+(.183+.48*skew)*span)
                     +thin2*crease2*(dd-(.059-.334*skew)*span));
        slope+=(region*rise-3.96*m*m*palm*inner*fold*(dir+.052*x*span))/size;
        return vec3(dome*(knuckle+.142),region*(trough+wrinkles)+palm*inner,region*ridge);
      }
     `:''}
     vec4 harmonic(vec3 c,float layer){
      vec2 pos=vec2(c.x,(c.y+layer)*.25);
      vec4 a=texture(wbField,vec3(pos,(c.z+wbSlice.x)/wbSlice.w));
      // A blend endpoint only depends on the first probe state.
      if(wbSlice.z==0.)return a;
      vec4 b=texture(wbField,vec3(pos,(c.z+wbSlice.y)/wbSlice.w));
      return mix(a,b,wbSlice.z);
     }
     vec4 bounce(vec3 p,vec3 n){
      // Reconstruct an irradiance lobe at the fragment, after blending
      // between two times and eight adjacent probes per coefficient.
      // Step away from the wall towards the visible side of the surface.
      vec3 c=clamp((p+.112*n-wbLo)/(wbHi-wbLo),0.,1.);
      c=(c*(wbCell-1.)+.5)/wbCell;
      vec4 avg=harmonic(c,0.);
      vec4 lobe=harmonic(c,1.)*n.x+harmonic(c,2.)*n.y+harmonic(c,3.)*n.z;
      vec4 incoming=max(avg*.087,avg+lobe);
      return vec4(3.14159265359*incoming.rgb,min(1.,incoming.a));
     }
    `
    if(config.style==='quay'&&!gray){
       const codeBlock=T.ShaderChunk.lights_fragment_begin
       const light='getPointLightInfo( pointLight, geometryPosition, directLight );'
       if(!codeBlock.includes(light))throw Error('Recheck point light integration for this Three.js revision')
       // Preserve the r188 light loop (including CSM and shadow lookups).
       // A finite point source contributes zero beyond its smooth cutoff.
       // Keep that case out of RE_Direct for this set of opaque standard
       // materials. Leave the infinite-range convention (distance = 0) alone.
       const first=codeBlock.indexOf(light)
       const tail=codeBlock.indexOf('RE_Direct( directLight,',first)
       const end=codeBlock.indexOf(';',tail)+1
       if(tail<0||end<=tail||end>codeBlock.indexOf('#pragma unroll_loop_end',first))throw Error('unknown point light shader')
       const body=`
           if(pointLight.distance==0. || distance(pointLight.position,geometryPosition)<pointLight.distance){
             ${light}
             if(directLight.visible)directLight.color*=aperture(wbP,(pointLight.position-geometryPosition)*mat3(viewMatrix));`
       // Only shadow samplers need statically unrolled indices. Share one
       // dynamic BRDF loop for the remaining lights in their original order.
       // No culling and no reduction of the configured source count.
       const opening=codeBlock.slice(0,first)
       const hook='#pragma unroll_loop_end',post=codeBlock.indexOf(hook,end)+hook.length
       if(!opening.includes('i < NUM_POINT_LIGHTS;')||post<=end)throw Error('unknown light loop')
       const shadowed=opening.replace('i < NUM_POINT_LIGHTS;', 'i < NUM_POINT_LIGHT_SHADOWS;')+
         `
         {
           vec3 wbTestRay=pointLight.position-geometryPosition;
           if(dot(geometryNormal,wbTestRay)>=-.00002
           #ifdef USE_CLEARCOAT
               ||dot(geometryClearcoatNormal,wbTestRay)>=-.00002
           #endif
           ){
             ${body}
             if(directLight.visible&&pointLight.distance==2.36){
               // The opaque 78 mm radius caps are centred about 16 cm
               // above and below the bulb. Use the width of the paper body
               // for a penumbra. The vent has an inner baffle. Keep some
               // scattered flux even on the axis of the wooden handle.
               vec3 bulb=wbP-wbLamp;
               float height=abs(bulb.y);
               float axial=height*inversesqrt(max(.00001,dot(bulb,bulb)));
               float penumbra=smoothstep(.756,.979,axial)*smoothstep(.158,.201,height);
               float bounce=bulb.y>0.?.224:.29;
               float shield=mix(1.,bounce,penumbra);
               float nearPaper=dot(bulb,bulb);
               shield*=nearPaper/max(.0001,nearPaper+.013);
               directLight.color*=shield;
             }
             if(directLight.visible && any(notEqual(directLight.color,vec3(0.)))){
               ${codeBlock.slice(first+light.length,end)}
             }
           }
         }
         }
         `+codeBlock.slice(end,post)
       const pass=shadowed+`
         #if NUM_POINT_LIGHTS > NUM_POINT_LIGHT_SHADOWS
           for(int i=NUM_POINT_LIGHT_SHADOWS;i<min(wbPointCount,NUM_POINT_LIGHTS);i++){
             pointLight = pointLights[ i ];
              // Reject only luminaires facing away from every active BRDF normal.
               // The standard and sheen branches use geometryNormal. A clear
               // coat has an independent normal that can still catch light.
               vec3 wbRay = pointLight.position - geometryPosition;
               if (pointLight.distance>0. && dot(wbRay,wbRay)>pointLight.distance*pointLight.distance+.0002)continue;
               if (dot(geometryNormal,wbRay) < -0.00002
               #ifdef USE_CLEARCOAT
                    && dot(geometryClearcoatNormal,wbRay) < -0.00002
               #endif
               ) continue;
               ${body}
               if(!directLight.visible || all(equal(directLight.color,vec3(0.)))) continue;
               if(pointLight.distance==2.81)directLight.color*=prowTransmission(wbRay*mat3(viewMatrix));
               if(pointLight.distance==1.61){
                 // Guarded oil lamp. Integrate the frosted face over a
                 // finite width and allow for the cup and vented hood.
                 vec3 face=wbRay*mat3(viewMatrix);
                 float m2=dot(face,face);
                 float axis=abs(face.y)*inversesqrt(max(m2,.0001));
                 float tr=1.-.76*smoothstep(.435,.91,axis);
                 directLight.color*=tr*m2/(m2+.0061);
               }
               // The fixed lights are appended after the ferry lights.
               // Verify position so an additional emitter cannot silently
               // inherit a different lantern's visibility.
               if(pointLight.distance==4.38&&directLight.visible){
                 vec3 lampRay=(geometryPosition-pointLight.position)*mat3(viewMatrix);
                 vec3 source=wbP-lampRay;
                 int row=clamp(i-(wbPointCount-7),0,6);
                 vec3 offset=source-wbPend[row];
                 if(dot(offset,offset)>.0001){
                   for(int id=0;id<7;id++){
                     if(distance(wbPend[id],source)<.008){row=id;break;}
                   }
                 }
                 float v=silkVisibility(lampRay,dot(normal,directLight.direction),row);
                 // The emitter is silk stretched over a finite frame.
                 // The wood caps shield the vertical cone and the
                 // near field does not have a point singularity.
                 float r2=dot(lampRay,lampRay);
                 float vertical=abs(lampRay.y)*inversesqrt(max(.0001,r2));
                 float rim=1.-.606*smoothstep(.514,.943,vertical);
                 directLight.color*=v*rim*r2/(r2+.068);
               }
               ${codeBlock.slice(tail,end)}
             }
           }
         #endif
       `+codeBlock.slice(post)
       code.fragmentShader=code.fragmentShader.replace('#include <lights_fragment_begin>',pass)
       code.fragmentShader=`
         uniform highp sampler2D wbFixed;
         // Soft blocker visibility in six overlapping views per light.
         // Squared exponential moments support distance dependent filtering
         // without a random or time-varying sample pattern.
         float upperBound(vec2 moments,float query){
            float v=max(moments.y-moments.x*moments.x,.00042*query*query);
            float d=max(0.,query-moments.x);
            return v/(v+d*d);
         }
         float silkVisibility(vec3 r,float cosL,int row){
           vec3 a=abs(r);
           float z;
           vec2 uv;
           int face;
           if(a.x>=max(a.y,a.z)){
              face=r.x>=0.?0:1;z=a.x;uv=vec2(sign(r.x)*r.z,r.y);
           }else if(a.y>=a.z){
              face=r.y>=0.?2:3;z=a.y;uv=vec2(-r.x,-sign(r.y)*r.z);
           }else{
              face=r.z>=0.?4:5;z=a.z;uv=vec2(-sign(r.z)*r.x,r.y);
           }
           uv=(vec2(float(face),float(row))+.5+uv*(.5/1.164)/max(z,.001))/vec2(6.,7.);
           float d=length(r);
           vec4 wide=textureLod(wbFixed,uv,3.1);
           float stddev=sqrt(max(0.,wide.w-wide.z*wide.z));
           float tap=2.23-log(max(.00865,-wide.z+.62*stddev))/2.13;
           float width=clamp(110.*.164*2.*max(0.,d-tap)/max(.062,d*tap),1.,12.);
           vec4 fine=textureLod(wbFixed,uv,log2(width));
           // Slope-scale radial bias in metres, bounded for grazing light.
           float q=exp(2.13*(d-2.23-.0016-d*.0053*(1.-clamp(cosL,0.,1.))));
           float ok=min(upperBound(fine.xy,q),upperBound(fine.zw,-1./q));
           return mix(.116,1.,mix(ok,smoothstep(.162,.985,ok),.24));
         }
         float aperture(vec3 receiver,vec3 ray){
           float dz=-1.24-receiver.z;
           if(dz*(dz-ray.z)>=0.)return 1.;
           vec2 p=receiver.xy+ray.xy*(dz/ray.z);
           float service=(1.-smoothstep(1.63,1.74,abs(p.x)))*smoothstep(1.773,1.836,p.y)*(1.-smoothstep(3.261,3.32,p.y));
           float door=max(1.-smoothstep(.629,.739,abs(p.x+3.043)),1.-smoothstep(.633,.768,abs(p.x-3.227)));
           return max(service,door*(1.-smoothstep(3.26,3.367,p.y))*smoothstep(.91,1.03,p.y));
         }
       `+code.fragmentShader
    }
    const change=gray?'float waterFilm=0.;float polish=0.;diffuseColor.rgb=vec3(.395);':`
      vec2 xs=${sprig||twig?'wbLocal.xz+vec2(.132,1.038)*wbLocal.y':'wbP.xz+vec2(.132,1.038)*wbP.y'};
      float waterFilm=0.;float polish=0.;
      ${stone||wood||bronze||g?`
       float high=vn(xs*7.6);
       float contact=mix(vn(xs*312.),.5,smoothstep(.00081,.006, length(fwidth(xs))));
       float cracks=fb(xs*vec2(3.73,1.78)+high*.313);
       float shelter=smoothstep(.72,1.727,wbP.z);
       float line=1.-smoothstep(.04,.31,wbP.y+.076*cracks);
       float flow=smoothstep(1.17,1.735,wbP.z)*.63+(1.-smoothstep(.096,.231,abs(wbP.z-1.517)))*.23;
       float trough=abs(fract((wbP.x+5.50)/2.183+.5)-.5)*2.183;
       float runoff=(1.-smoothstep(.016,.077+.064*high,trough))*smoothstep(1.27,1.59,wbP.z)*(1.-smoothstep(3.74,3.89,wbP.z));
       float basin=smoothstep(.443,.667,cracks+.122*(contact-.5)+.16*flow+.348*runoff);
       float outcrop=smoothstep(.41,.66,contact*.3+.7*high);
      `:''}
      ${stone?`
       vec3 faceNormal=normalize(cross(dFdx(wbP),dFdy(wbP)));
       float ledge=smoothstep(.33,.96,abs(faceNormal.y));
       float trickle=vn(vec2(67.*(wbP.x+.91*wbP.z),1.69*wbP.y));
       float wallWet=.063+.227*smoothstep(.57,.86,trickle);
       waterFilm=clamp((.207+.591*basin+.193*flow+.41*runoff-.103*outcrop)*shelter*wbWet*mix(wallWet,1.,ledge)+.61*line,0.,1.);
       float treadHeight=wbP.y;
       float rangeX=1.-smoothstep(6.93,7.85,abs(wbP.x));
       float apronMask=smoothstep(.694,1.351,wbP.z)*(1.-smoothstep(3.596,3.746,wbP.z))*rangeX;
       apronMask*=1.-smoothstep(.976,1.004,treadHeight);
       float slope=fract((wbP.z-1.75)/.34);
       float toe=smoothstep(.493,.846,slope)*(1.-smoothstep(.921,.998,slope));
       float runoffStep=smoothstep(1.68,1.755,wbP.z);
       float troughFall=smoothstep(.052,.51,slope)*(1.-smoothstep(.559,.973,slope));
       float rill=vn(vec2(wbP.x*231.,wbP.y*14.5+wbP.z*6.53));
       float grit=vn(xs*83.4);
       float fine=vn(xs*185.);
       float pitMap=fb(xs*33.1+.49*cracks);
       float granule=smoothstep(.36,.81,.38*high+.204*fine+.416*grit);
       float passWet=wbWet*apronMask;
       float capillaryWall=passWet*(.141+.632*runoff+.54*smoothstep(.48,.79,.64*trickle+.36*rill));
       float capillaryEdge=runoffStep*(.14*troughFall+.071*toe);
       float lowFill=cracks+.116*(1.-granule)+.192*runoff+.13*(pitMap-.42)+capillaryEdge-.062*fine;
       float runoffPool=smoothstep(.486,.682,lowFill);
       float poreRain=passWet*(.196+.84*runoffPool+.27*runoff-.108*granule);
       float puddle=clamp(ledge*max(0.,poreRain-.061*toe),0.,1.);
       waterFilm=clamp(max(waterFilm,mix(capillaryWall,puddle,ledge)),.0,1.);
       float meniscus=smoothstep(.206,.544,puddle)*(.523+.477*runoffPool);
       float wetMask=meniscus*apronMask;
       float deposit=smoothstep(.17,.871,trickle)*smoothstep(.38,.871,pitMap);
       float runoffTone=1.-.291*(1.-ledge)*capillaryWall*(1.+deposit);
        // The lower steps darken with algal spotting, capillary stains
        // and flecks of quartz. One chart wraps around each chipped nose.
        float tideGrade=(1.-smoothstep(.077,.694,treadHeight))*apronMask;
        float patina=fb(xs*vec2(18.14,38.58)+vec2(.48,.82)*cracks);
        float capillaryBand=smoothstep(.492,.825,patina+.127*(grit-.5))*tideGrade;
        float seamGrowth=(1.-smoothstep(.028,.14,slope))*smoothstep(1.718,1.845,wbP.z)*apronMask;
        vec2 veinUV=mat2(.628,.781,-.781,.628)*xs;
        float gritAA=1.-smoothstep(.00121,.00619,length(fwidth(veinUV)));
        float saltPepper=vn(veinUV*633.3+vec2(pitMap,high)*2.15);
        float chisel=vn(veinUV*vec2(88.,222.)+1.71*fine);
        float fleckStone=smoothstep(.774,.917,saltPepper)*gritAA;
        float dustStone=(1.-smoothstep(.121,.283,saltPepper))*gritAA;
        float worn=seamGrowth*(.47+.32*grit+.22*pitMap);
        float scum=clamp(.729*capillaryBand+.327*worn+.43*line+.136*trickle*capillaryWall,0.,1.);
        float wash=apronMask*(.222*(chisel-.5)+.867*fleckStone-.27*dustStone+.173*(patina-.5));
        // Retained moisture follows the stone joints after the open top
        // dries. Break up the tide marks at the foot of each vertical face.
        float landing=apronMask*runoffStep*(1.-smoothstep(5.94,6.41,abs(wbP.x)));
        float aboveJoint=mod(wbP.y+.004,.16);
        float spreadDepth=.008+.018*pitMap+.018*high+.016*trickle;
        float bedDamp=(1.-smoothstep(.0,spreadDepth,aboveJoint))*landing*(1.-ledge);
        float darkBand=landing*(1.-smoothstep(.016,.058+.031*trickle+.048*patina,trough));
        float centreLine=landing*(1.-smoothstep(.002,.026,trough));
        float stained=clamp(.673*darkBand+.613*bedDamp+.462*worn,.0,1.);
        float greenMottle=smoothstep(.293,.764,.411*patina+.289*trickle+.19*grit+.174*pitMap);
        float slime=stained*(.147+greenMottle*.954)*(.617+.292*tideGrade+.112*wbWet);
        vec3 mossTinge=mix(vec3(.247,.312,.168),vec3(.748,.818,.338),smoothstep(.2,.789,.52*chisel+.48*contact));
        diffuseColor.rgb*=mix(vec3(1.),mossTinge,slime);
        diffuseColor.rgb*=1.-.24*stained-.19*centreLine;
        float crystals=stained*smoothstep(.559,.824,.461*grit+.364*chisel+.18*fine)*(1.-centreLine);
        diffuseColor.rgb+=vec3(.053,.042,.029)*crystals;
        waterFilm=clamp(waterFilm+(.11+.3*wbWet)*slime+(.19+.273*wbWet)*centreLine,.0,1.);
        waterFilm*=1.-.416*centreLine*(.754+.246*ledge);
        diffuseColor.rgb*=1.+wash;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.438,.61,.356),scum);
       // Capillary pooling breaks up at dry aggregate, with a narrow,
       // irregular highlight along its perimeter.
       float shore=1.-smoothstep(.013,.157,abs(puddle-.417+.082*grit));
       diffuseColor.rgb*=1.+.171*shore*passWet;
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.154,1.142,1.086),apronMask)*runoffTone;
       diffuseColor.rgb*=1.+.186*(grit-.5)*apronMask+.117*(fine-.5)*apronMask;
       diffuseColor.rgb*=1.-.062*(1.-ledge)*trickle;
       diffuseColor.rgb*=mix(vec3(.864,.931,.977),vec3(.519,.61,.657),waterFilm)*(.78+.28*contact+.19*high);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.041,.061,.026),line*.43*(.7+.34*high));
      `:''}
      ${wood?`
       // The eave boards weather from exposure and condensation. Their
       // undersides meet lantern light but are out of reach of hands and
       // sheltered from splash. Leave the polished rail below intact.
       float soffit=smoothstep(3.29,3.51,wbP.y)*(1.-smoothstep(1.65,2.16,wbP.z))*(1.-smoothstep(7.14,8.06,abs(wbP.x)));
       float exposed=shelter*(1.-smoothstep(1.28,2.84,wbP.y));
       waterFilm=wbWet*exposed*basin*.62;
       float rim=abs(wbLocal.x)+.136*abs(wbLocal.z);
       float varnish=vn(vec2(rim*253.,wbLocal.y*37.+wbLocal.z*25.));
       float worn=wbWear*smoothstep(.536,.785,.619*varnish+.381*high)*(.417+.583*smoothstep(.31,.681,contact))*(1.-.87*soffit);
       polish=(.237+.29*cracks+.39*exp(-abs(wbP.y-1.771)*21.)-.42*worn)*(1.-.873*soffit);
       diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.673,1.461,1.24),worn);
       diffuseColor.rgb*=vec3(1.27,1.09,.94)*(.84+.27*high+.04*contact-waterFilm*.23);
       ${name==='lattice'?'diffuseColor.rgb*=vec3(1.91,1.18,1.04);':''}
      `:''}
       ${endGrain?`
        // Quartered checks absorb a darker wash at the exposed end.
        // Vary the amount per timber and soften fine saw fibres below
        // one pixel, keeping the original cut and tangent normal.
        {
          vec2 face=wbP.xy;
          float dark=vn(face*vec2(2.353,.437)+8.7);
          float weather=vn(face*vec2(77.,23.)+dark);
          float scratch=vn(face*vec2(361.,83.)+weather*.717)-.5;
          float poreMarks=(1.-smoothstep(.00053,.0021,length(fwidth(face))))*scratch;
          float thick=.62+.27*dark+.138*weather+.147*poreMarks;
          diffuseColor.rgb*=mix(vec3(.694,.856,.979),vec3(.418,.489,.581),.171+.728*wbWear)*thick;
        }
       `:''}
       ${post?`
        // Work around a turned column. The first coordinate is one turn,
        // the second a height in metres. Bias long fibres and split ends
        // along the same grain, and taper below one pixel.
        float turnRelief,seasoning;
        {
        float h=wbP.y;
        vec2 at=${arch?`vec2(wbTea.x*${name==='beam'?'2.25':'2.645'},wbTea.y*${name==='beam'?'1.48':'1.74'})`:'vec2(wbTea.x,h)'};
        float gap=length(vec2(dFdx(at.x),dFdy(at.x)))*.658;
        float viewSize=length(fwidth(wbP));
        float vWide=postNoise(at,12.,1.21);
        float waver=postNoise(at,71.,5.13);
        float quarter=postNoise(at,169.,18.1);
        float bow=.017*(vWide-.5)+.0027*(waver-.5)+.00095*(quarter-.5);
        vec2 fibre=at+vec2(bow,0.);
        float slow=postNoise(fibre,45.,3.16);
        float grain0=1.-smoothstep(.0015,.0056,gap);
        float grain1=1.-smoothstep(.00053,.0019,gap);
        float grain2=1.-smoothstep(.00019,.00071,gap);
        float grain3=1.-smoothstep(.000082,.00036,gap);
        float stripe=grain0*(postNoise(fibre,193.,4.79)-.5);
        fibre.x+=stripe*.000221;
        float thread=grain1*(postNoise(fibre,579.,10.2)-.5);
        float strand=grain2*(postNoise(fibre,1373.,60.6)-.5);
        float hairline=grain3*(postNoise(fibre,2661.,148.)-.5);
        float dust=(postNoise(at,571.,552.)-.5)*(1.-smoothstep(.00046,.0021,viewSize));
        float fleck=(postNoise(at,1918.,2103.)-.5)*(1.-smoothstep(.00013,.00056,viewSize));
        float deep=smoothstep(.697,.951,.5+thread+.18*strand+.11*dust);
        deep*=smoothstep(.38,.761,waver+.15*stripe);
        float pit=smoothstep(.224,.416,fleck+.27*thread+.16*strand);
        float scuff=wbWear*smoothstep(.43,.76,slow*.64+high*.36+.19*dust+.34*hairline+.18*thread);
        float handin=exp(-pow(abs(h-2.095)*3.02,2.));
        float contactLine=max(exp(-abs(h-1.342)*46.),exp(-abs(h-3.18)*76.));
        float bare=scuff*(.631+.241*handin)*(.317+.683*quarter);
        float lifter=.76*stripe+.67*thread+.53*strand+.411*hairline+.284*dust+.276*fleck;
        float woodMark=.921+.331*(vWide-.48)+.287*(slow-.41)+.43*lifter;
        vec3 honey=vec3(.111,.043,.0165)*(1.24+.593*lifter);
        // Deep checks in the base material receive little surface sheen.
        seasoning=1.-smoothstep(.011,.069,dot(diffuseColor.rgb,vec3(.431,.483,.086)));
        diffuseColor.rgb=mix(diffuseColor.rgb,honey,bare*${arch?'.247':'.611'});
        ${arch?'diffuseColor.rgb*=vec3(.653,.768,.853);':''}
        diffuseColor.rgb*=clamp(woodMark-.501*deep-.306*pit-.159*contactLine,.234,1.683);
        polish=clamp(.281+.241*handin-.271*scuff-.066*lifter-.36*deep,.0,.645);
        turnRelief=.000091*stripe+.000046*thread+.000017*strand+.000007*hairline
                        +.000017*dust+.000006*fleck-.000065*deep-.000011*pit+.000034*bare;
        }
       `:''}
      ${bronze?`
       // Cast metal wraps the downspout, panel fittings and pivot pins.
       // Sample in volume so vertical or curled faces have no "edge on"
       // projection. Keep these marks in the unposed object's own frame.
       vec3 alloyP=wbLocal+vec3(1.813,2.974,1.219);
       float mfSize=length(fwidth(alloyP));
       float noiseEdge=1.-smoothstep(.00054,.00382,mfSize);
       float pitWeight=1.-smoothstep(.00024,.00184,mfSize);
       vec3 gradB,gradP,gradG,gradF;
       float grainFade=1.-smoothstep(.0012,.00691,mfSize);
       float broadCast=castNoise(alloyP*15.1,gradB);
       float patchCast=castNoise(alloyP*61.23,gradP);
       float grainCast=mix(.5,castNoise(alloyP*191.3,gradG),grainFade);
       float pp=.286*broadCast+.441*patchCast+.273*grainCast;
       float fleck=mix(.5,castNoise(alloyP*646.1,gradF),noiseEdge);
       float handling=smoothstep(.012,.068,abs(wbLocal.z));
       float rub=smoothstep(.302,.68,.53*pp+.283*patchCast+.187*fleck);
       vec3 veeA=alloyP+alloyP.yzx*vec3(.27,.63,-.413);
       vec3 veeB=alloyP.zxy+alloyP*vec3(.819,-.466,.74);
       float lineA=castNoise(veeA*vec3(662.,53.,479.));
       float lineB=castNoise(veeB*vec3(61.,731.,281.));
       float scratch=(smoothstep(.684,.88,lineA)+.77*smoothstep(.73,.912,lineB))*pitWeight*(.34+.88*grainCast);
       float pit=(1.-smoothstep(.129,.291,fleck))*noiseEdge;
       float oxide=wbWear*smoothstep(.476,.721,.72*pp+.146*fleck+.134*grainCast)*(.83-.334*handling);
       polish=.178+.426*handling+.294*rub-.182*pit-.316*oxide;
       // Use the exact spatial derivative of the alloy field. Neighbour
       // differences of sub-millimetre pits form blocks under a moving light.
       float slopePit=smoothstep(.124,.216,fleck)*(1.-smoothstep(.216,.339,fleck));
       vec3 metalSlope=wbWear*(.00173*gradB+.00813*gradP+.01368*grainFade*gradG+
         (.0148+.0219*slopePit*noiseEdge)*pitWeight*gradF);
       diffuseColor.rgb*=.674+.161*rub+.213*fleck+.173*grainCast-.269*wbWear*pit;
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.051,.122,.093)*(.819+.388*grainCast),oxide);
       diffuseColor.rgb+=wbWear*scratch*vec3(.073,.057,.036);
       ${bail?`
          // Rub marks follow the circumference. Work on both copies
          // of the seam in a continuous chart fixed to the casting.
          float gripP=1.-step(.3,abs(wbTool.w-1.));
          float plateP=step(1.5,wbTool.w);
          vec3 axisP=wbTool.xyz;
          float neckP=abs(axisP.y);
          float loopP=abs(abs(neckP-.0355)-.0030);
          float touchP=gripP*(1.-smoothstep(.036,.087,neckP));
          float edgeP=min(.044-abs(axisP.x),.106-abs(axisP.y));
          float plateEdge=plateP*(1.-smoothstep(.002,.009,edgeP));
          float alongP=castNoise(113.*axisP.yzx+.71);
          float markP=castNoise(axisP.zxy*vec3(63.,89.,1742.)+.87);
          float markQ=castNoise(axisP.xzy*vec3(934.,701.,53.)+.416);
          float wireP=(markP-.5)*pitWeight+.39*(markQ-.5)*noiseEdge;
          float bandP=gripP*(1.-smoothstep(.0007,.0028,loopP));
          float polishedP=clamp(touchP*(.947+.25*(alongP-.5))+.717*plateEdge,.0,1.);
          float oilP=polishedP*(1.-.936*bandP);
          float stressP=gripP*smoothstep(.067,.088,neckP);
          vec3 stainP=vec3(.184,.112,.039)*(.47+.33*patchCast);
          diffuseColor.rgb=mix(diffuseColor.rgb,stainP,wbWear*(.29*stressP+.347*bandP));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.489,.243,.089)*(.819+.21*alongP+.116*wireP),.512*oilP);
          diffuseColor.rgb*=1.+(.14*wireP+.156*(alongP-.5))*gripP;
          polish=clamp(polish+.24*oilP+.185*plateEdge,.0,1.);
          oxide*=1.-.91*oilP;
          metalSlope*=1.-.816*oilP;
          float hairlineP=wbWear*(gripP+plateEdge)*.00000377*wireP;
       `:''}

      `:''}
      ${g?`
       // Condensation on the sheltered panes. Lenses follow the glass
       // instead of crawling across it as the sash is turned.
       vec2 uvG=wbLocal.xy;
       float streak=vn(vec2(uvG.x+.006*vn(uvG*12.8),uvG.y*.063)*217.);
       vec2 cell=uvG*vec2(56.,37.);
       vec2 key=floor(cell);
       float variant=hash12(key);
       vec2 local=fract(cell)-.5+.314*(vec2(hash12(key+.161),hash12(key+11.13))-.5);
       local.y+=.0072*sin(wbTime*.37+variant*16.)*wbWet;
       float radius=length(local*vec2(1.,.85));
       float nearPane=1.-smoothstep(.061,.26,length(fwidth(cell)));
       float drops=(1.-smoothstep(.013,.042+.093*variant,radius))*smoothstep(.341,.86,variant)*nearPane*wbWet;
       float trails=wbWet*smoothstep(.57,.857,streak)*(.132+.551*fb(uvG*19.));
       float dust=wbWear*(.332*fb(uvG*11.81)+.089*vn(uvG*391.));
       float lens=.00037*drops+.000047*trails;
       diffuseColor.a*=.539+dust+.651*trails+1.431*drops;
       diffuseColor.rgb*=vec3(.887,.961,1.)*(1.-.18*dust+.134*trails);
      `:''}
      ${fiber?`
       // Ramie and cotton, roughly 0.6–0.9 mm thread spacing. Project
       // in bind coordinates, filter both the yarn and the larger slubs.
       vec2 loom=${jacket?'vec2(wbTea.x,1.-wbTea.y)':'wbLocal.xy+wbLocal.z*vec2(.638,.329)'};
       loom=mat2(.991,-.134,.134,.991)*loom;
       float size=${name==='canopy'?'2.84':'1.'};
       float nearCloth=1.-smoothstep(.00051,.0028,length(fwidth(loom))/size);
       vec2 roughDye=vec2(vn(loom*vec2(176.,49.)),vn(loom.yx*vec2(303.,40.)));
       vec2 cord=loom*vec2(10011.,7637.)/size+.687*roughDye;
       vec2 thread=sin(cord)*(1.-smoothstep(vec2(.476),vec2(2.536),fwidth(cord)));
       vec2 coarse=vec2(vn(loom*vec2(733.,83.)/size),vn(loom.yx*vec2(856.,67.)/size));
       float fleck=nearCloth*(dot(coarse-.5,vec2(.84,.64)));
       float threadHeight=.000018*(thread.x+.77*thread.y)+.000081*fleck+.000052*dot(roughDye,vec2(.65,.82));
       diffuseColor.rgb*=(.954+.046*roughDye.x+.042*roughDye.y+.182*fleck+.052*(thread.x+thread.y));
      `:silk?`
       vec2 st=wbLocal.xy+wbLocal.z*vec2(.851,.214);
       float weave=${name==='canopy'?'2.7':'1.'};
       vec2 str=mat2(.74,.669,-.669,.74)*st*2857./weave;
       vec2 v=sin(str)*(1.-smoothstep(vec2(.57),vec2(2.77),fwidth(str)));
       diffuseColor.rgb*=.953+.068*(v.x+v.y)+.069*vn(st*45.);
      `:''}
      ${clothBolt?`
        // Tie-dye resist. The reserve runs along the woven selvage and
        // returns on the inside face. Bleed softens only the dyed edge.
        float rush=vn(wbTea*245.);
        float tieAge=vn(wbTea*15.63);
        vec2 yard=wbTea*vec2(4.31,6.22)+.047*(rush-.5);
        yard.x+=mod(floor(yard.y+.11),2.)*.5;
        float distanceEdge=min(wbTea.x,1.-wbTea.x);
        float hemLine=min(abs(distanceEdge-.053),abs(wbTea.y-.907));
        float amount=.92*(1.-smoothstep(.005,.011+.5*fwidth(hemLine),hemLine));
        vec2 rep=fract(yard+.11)-.5;
        float a=atan(rep.y,rep.x);
        float wax=min(abs(length(rep)*1.407-.246-.086*cos(a*5.)),length(rep)*1.01+.011);
        float stencil=1.-smoothstep(.016,.047+length(fwidth(yard))*.785,wax);
        stencil*=1.-smoothstep(.138,.367,length(fwidth(yard)));
        amount+=stencil*(.649+.151*rush)*smoothstep(.067,.096,distanceEdge)*(1.-smoothstep(.873,.894,wbTea.y));
        diffuseColor.rgb*=.71+.412*tieAge+.152*rush;
        diffuseColor.rgb=mix(diffuseColor.rgb,${name==='linenIndigo'?'vec3(.591,.527,.454)':'vec3(.062,.102,.121)'},min(1.,amount)*(.62+.38*tieAge));
      `:''}
      ${name==='silk'?`
       // Weave in pattern coordinates. Keep one coloured selvedge at
       // each outer edge, with broken, double rows on the cross-grain.
       float hem=min(wbTea.y,1.-wbTea.y);
       float outer=min(wbTea.x,1.-wbTea.x);
       float edge=min(hem*1.406,outer*.681);
       float aa=max(.00026,length(fwidth(wbTea)));
       float ring=1.-smoothstep(.0014,.00145+aa,abs(edge-.0172));
       float ring2=1.-smoothstep(.00071,.00092+aa,abs(edge-.0227));
       float dash=1.-smoothstep(.00071,.00113+aa,abs(edge-.0114));
       float dotter=.36+.64*smoothstep(.12,.5,sin(446.*wbTea.x)*cos(421.*wbTea.y));
       float inlay=ring+.87*ring2+dash*dotter;
       vec2 xy=wbTea*vec2(12.,9.);
       xy.x+=.5*mod(floor(xy.y),2.);
       vec2 sh=fract(xy)-.5;
       float petals=length(sh)*1.24-.182-.0391*cos(atan(sh.y,sh.x)*6.);
       float flower=1.-smoothstep(.013,.022+aa*8.,abs(petals));
       float dim=1.-smoothstep(.004,.011,aa);
       float brocade=dim*(flower*.104+.094*(1.-smoothstep(.034,.055,length(sh))));
       float slub=vn(wbTea*vec2(340.,31.));
       diffuseColor.rgb*=mix(vec3(1.033,1.024,.985),vec3(.457,.259,.091),clamp(.87*inlay*dim+brocade,.0,1.));
       diffuseColor.rgb*=.907+.139*slub+.08*vn(wbTea*19.);
       float teaDust=(1.-smoothstep(.015,.206,hem))*smoothstep(.18,.799,fb(wbTea*vec2(34.,24.)));
       float pullMark=(1.-smoothstep(.027,.143,abs(wbP.y-2.374)))*slub;
       diffuseColor.rgb*=1.-vec3(.109,.207,.296)*wbWear*(teaDust+.546*pullMark);
       diffuseColor.rgb*=1.-.107*wbWet*teaDust;
      `:''}
      ${tuft?`
       vec2 comb=wbLocal.xy+vec2(.45,.52)*wbLocal.z;
       float fleecy=vn(vec2(comb.x*336.,comb.y*51.));
       // Integrate the inverse of a parted fan. The cross-strand derivative
       // stays positive, even on the crest where the two flows diverge.
       float segment=wbLocal.y-1.565;
       // Arc length along the brow and over the crown in undeformed metres.
       float rail=.1*atan(max(.007,wbLocal.y-1.538),wbLocal.z-.041)-.011;
       float joinLine=smoothstep(1.51,1.571,wbLocal.y)*smoothstep(.046,.115,wbLocal.z);
       float crest=clamp(segment,-.018,.073);
       float lift=.31*crest+3.32*crest*crest;
       float part=wbLocal.x+.024+.00163*sin(17.*wbLocal.y+wbLocal.z*46.);
       float bend=.041+.623*part/length(vec2(part,.0032+.978*abs(lift)));
       float roll=wbLocal.x-bend*lift-.128*(wbLocal.z-.14)+.0015*sin(62.*segment+.7);
       float backScalp=1.-smoothstep(.023,.101,wbLocal.z);
       float rearFlow=wbLocal.x+.41*wbLocal.z+.246*segment;
       roll=mix(roll,rearFlow,backScalp);
       float sweepArc=min(.128,rail);
       float current=.00082*sin(63.*rail+.377)+.0026*sin(31.*rail-.217);
       float axis=wbLocal.x+.02532+.062*sweepArc-current;
       float arcFan=(.229+1.34*sweepArc)*sweepArc;
       // A second family of locks crosses the low-density parting.
       float lineAxis=axis-arcFan*axis/length(vec2(axis,.0368+1.246*arcFan));
       lineAxis+=.00119*sin(117.*axis+rail*41.)+.00032*sin(269.*axis-rail*72.6);
       roll=mix(roll,lineAxis,joinLine);
       roll+=.00184*vn(vec2(roll*58.3,crest*27.13)-.381);
       float swath=vn(vec2(roll*378.,wbLocal.y*41.));
       float stroke=vn(vec2(roll*1532.+swath*.73,wbLocal.y*104.));
       float ribbonFade=1.-smoothstep(.00052,.00197,length(fwidth(wbLocal)));
       float combed=.689+.569*swath+1.174*ribbonFade*(stroke-.5);
       float pearlHair=smoothstep(.81,.949,stroke)*ribbonFade;
       float whorl=vn(vec2(roll*789.+swath*.53,wbLocal.y*53.));
       float strandLift=.000203*(swath-.5)+.000139*(whorl-.5)+.000083*ribbonFade*(stroke-.5);
              // Crossing fibres fill the parting without changing the silhouette.
       // Filter the narrow flyaways earlier than the common lock behind them.
       float division=exp(-pow(abs(part)*69.,2.))*(1.-backScalp);
       float rise=wbLocal.y+.73*wbLocal.z;
       float comb2=roll+.37*part+.00217*sin(57.*segment+13.74*wbLocal.x-.719)+.00146*cos(47.13*rise);
       float silkiness=vn(vec2(comb2*1061.,rise*29.7));
       float track2=vn(vec2(comb2*579.+.27*silkiness,rise*19.35+.72));
       float ray2=vn(vec2(comb2*2261.+.437*track2,rise*72.43));
       float width2=length(fwidth(wbLocal));
       float broad=1.-smoothstep(.00051,.00173,width2);
       float narrow=1.-smoothstep(.00019,.000795,width2);
       float wisp=broad*(.71*(track2-.5)+.643*(silkiness-.5))+.81*narrow*(ray2-.5);
       float sheen=smoothstep(.61,.91,.761*silkiness+.239*track2)*broad;
       float rollFront=smoothstep(1.515,1.565,wbLocal.y)*(1.-backScalp);
       combed=clamp(combed+(.617+.558*division)*wisp,.263,1.797);
       pearlHair+=.511*sheen;
       strandLift+=.000137*wisp+.000076*sheen;
       // The rear and sides fall around the skull. Blend two measured
       // frequencies, not the coordinates. A coordinate blend stretches
       // the fibres at the temple and flips at the top of a rotating head.
       vec2 hairR=wbLocal.xz-vec2(.004,.041);
       float fall=(1.-smoothstep(.034,.121,wbLocal.z))*(.28+.72*smoothstep(.021,.065,length(hairR)));
       float swivel=atan(hairR.x,-hairR.y+.00001);
       float twist=segment+.25*hairR.y+.211*hairR.x;
       float knot=sin(26.*twist+1.12*swivel+.74)+.37*sin(61.*twist+1.73*swivel);
       float meridian=.076*swivel-.0041*knot+.082*twist+.00196*sin(3.13*swivel+49.*twist-.21);
       float g0=vn(vec2(meridian*247.+.33,twist*24.81));
       float g1=vn(vec2(meridian*775.+g0*1.319,twist*45.3));
       float g2=vn(vec2(meridian*1657.+g1*.592+g0,twist*73.));
       float g3=vn(vec2(meridian*1086.+g0*1.478+.712*sin(91.*twist+8.82*swivel),twist*55.));
       float g4=vn(vec2(meridian*2241.+g1*.944+g0,twist*100.73));
       float af=1.-smoothstep(.00039,.00191,fwidth(meridian));
       float undercoat=mix(.86+.28*g0,.817+.102*g0+.296*g1,af);
       float streak=af*((g1-.5)*.48+(g3-.5)*.952)+broad*(.951*(g2-.5)+.18*(g1-.5))+.72*narrow*(g4-.5);
       combed=mix(combed,clamp(undercoat+.715*streak,.194,1.834),fall);
       pearlHair=mix(pearlHair,broad*smoothstep(.716,.972,.712*g2+.288*g3)+.144*af*g1,fall);
       whorl=mix(whorl,g1,fall);
       fleecy=mix(fleecy,.224+.31*g0+.242*g2,fall);
       wisp=mix(wisp,streak,fall);
       strandLift=mix(strandLift,.000106*(g0-.5)+.000079*af*(g1-.5)+.000141*streak,fall);
       float bind=joinLine*(1.-fall);
       float warpLane=lineAxis-.0042*sin(31.*rail+38.*axis+.46)+.173*axis;
       float sep=length(vec2(dFdx(warpLane),dFdy(warpLane)));
       float coursing=vn(vec2(warpLane*213.,rail*18.3));
       float shock=vn(vec2(warpLane*657.+coursing*.916,rail*29.3-.319));
       float twillWave=warpLane+.000837*(shock-.5)+.000932*sin(19.*rail+59.4*axis);
       float shortF=vn(vec2(twillWave*1451.+.193,rail*47.612));
       float shot=vn(vec2(twillWave*2452.+1.2*(coursing-.5),rail*67.91+.121));
       float trim=1.-smoothstep(.00019,.000852,sep);
       float coat=1.-smoothstep(.00054,.00156,sep);
       float accent=axis-.131*rail+.0024*sin(31.6*rail+47.4*axis-.7)+.00167*sin(33.17*axis-23.4*rail);
       float down=vn(vec2(1127.*accent-.54*coursing,rail*39.2));
       float drift=vn(vec2(1786.*accent+.53*down-.39,rail*58.9));
       // A directionally filtered strip follows the large lock. The
       // slender ridges run on independent tracks and have finite width.
       float bodyTrack=warpLane+.000682*(coursing-.5)+.000591*sin(129.*axis-42.02*rail);
       float setA=bodyTrack*1134.;
       float setB=(bodyTrack+.00094*cos(28.5*rail+1.16)+.000588*sin(57.*axis+14.31*rail))*779.32;
       float edgeA=abs(fract(setA)-.5);
       float edgeB=abs(fract(setB)-.5);
       float footA=clamp(.45*fwidth(setA),.033,.48);
       float footB=clamp(.45*fwidth(setB),.033,.48);
       float bladeA=(1.-smoothstep(.14-footA,.14+footA,edgeA))*(1.-smoothstep(.205,.47,footA));
       float bladeB=(1.-smoothstep(.099-footB,.099+footB,edgeB))*(1.-smoothstep(.19,.46,footB));
       float reed=bladeA*(.069+.931*hash12(vec2(floor(setA),81.3)))+bladeB*(.37+.63*hash12(vec2(floor(setB),29.63)));
       float trace=coat*.303*(shock-.5)+trim*((shortF-.5)*.741+.389*(shot-.5));
       trace+=broad*(.698*(down-.5)+.513*(drift-.5));
       float polished=clamp(.278+.789*trace+.657*reed,0.,1.392);
       combed=mix(combed,clamp(1.+.372*(coursing-.5)+.536*trace,.227,1.834),bind);
       whorl=mix(whorl,shock,bind);
       fleecy=mix(fleecy,.163+.24*coursing+.362*shock,bind);
       wisp=mix(wisp,trace*.542,bind);
       pearlHair=mix(pearlHair,max(.0,polished-.42),bind);
       strandLift=mix(strandLift,.000101*(coursing-.5)+.000105*trace,bind);
       diffuseColor.rgb*=combed*(.924+.173*sheen*rollFront);
       ${undercoat?`
        // Coverage rises from the rooted edge. Warp it across, not along,
        // the brushed locks so the temple has no straight line in profile.
        float nearBud=wbTea.x+.079*(track2-.5)+.069*(g0-.5)+.102*(whorl-.5)+.109*bind*trace;
        float atSkin=smoothstep(-.008,.236+.181*bind,nearBud);
        diffuseColor.a*=.031+.969*atSkin;
       `:''}
       ${name==='Hair'?`
        float fadeNape=wbTea.x+.376*(whorl-.5)+.239*(g3-.5);
        float wisps=smoothstep(-.09,.879,fadeNape);
        {
        diffuseColor.a*=.069+.931*wisps;
        // Follow the actual short edge in side view. Taper the solid
        // foundation into the separate tapered tips, with a stable
        // follicle direction in head space and a footprint at distance.
        float fore=wbLocal.z;
        float lowerTip=1.4958+.0167*(1.-smoothstep(.054,.070,fore))+.007*smoothstep(.075,.098,fore)
                           +.030*smoothstep(.090,.105,fore)+.00174*sin(fore*471.+sign(wbLocal.x))+.0013*sign(wbLocal.x);
        float across=fore+.191*(wbLocal.y-lowerTip)+.00067*sin(227.*fore-139.*wbLocal.y);
        float lineAA=1.-smoothstep(.0003,.00112,fwidth(across));
        float tuftAA=vn(vec2(1124.*across,36.08*wbLocal.y));
        float grains=vn(vec2(463.*across,69.*wbLocal.y));
        float rootDistance=wbLocal.y-lowerTip+lineAA*.0097*(tuftAA-.5)+.0075*(grains-.5);
        float templeLayer=smoothstep(.054,.067,fore)*(1.-smoothstep(.094,.109,fore))*smoothstep(.051,.063,abs(wbLocal.x));
        float coverage=smoothstep(.0008,.0121,rootDistance);
        diffuseColor.a*=mix(1.,.041+.959*coverage,templeLayer);
        }
       `:''}
       float curl=vn(vec2(comb.y*115.,comb.x*57.));
       float tone=1.-smoothstep(.00039,.0018,length(fwidth(wbLocal)));
       float tips=1.-smoothstep(1.545,1.61,wbLocal.y);
       float split=vn(comb*867.);
       diffuseColor.rgb*=mix(vec3(.762,.781,.804),vec3(1.441,1.314,1.213),fleecy*curl+tone*.262*split);
       diffuseColor.rgb+=tone*vec3(.038,.031,.016)*smoothstep(.88,.97,split)*tips;
      `:''}
      ${name==='reed'?`
       // The side moulding is one curved length of cane, below the
       // varnished rail. Recover distance along it and angle about its
       // own centreline in hull coordinates, independent of boat motion.
       vec3 cane=(wbHull*vec4(wbP,1.)).xyz;
       float stepC=clamp(abs(cane.x)/2.652,.0001,1.);
       vec2 sideC=vec2(cane.y-.351-.246*pow(stepC,2.88),
                       abs(cane.z)-.708197*(1.-.94*pow(stepC,2.41)));
       float strakeC=(1.-smoothstep(.026,.044,length(sideC)))*(1.-smoothstep(2.657,2.684,abs(cane.x)));
       vec2 unitC=sideC*inversesqrt(max(.000001,dot(sideC,sideC)));
       float uC=cane.x*(1.+.035*stepC*stepC*stepC);
       vec2 chartC=vec2(uC*8.27,dot(unitC,vec2(5.81,3.088)));
       float rindC=vn(chartC+vec2(.438,7.443));
       float fineC=vn(chartC*vec2(2.18,9.97)+vec2(1.243,5.63));
       float jointC=fract(3.361*uC+.137*unitC.x+.096*vn(vec2(1.73*uC,8.2)));
       float widthC=fwidth(jointC);
       float ridgeC=(1.-smoothstep(.003,.021+widthC,abs(jointC-.51)))*(1.-smoothstep(.024,.21,widthC));
       float scuffC=smoothstep(.37,.77,.8*rindC+.2*fineC);
       float stainC=clamp(.481+wbWet*(.226+.156*unitC.y)+.181*scuffC,0.,1.);
       vec3 amberC=mix(vec3(.829,.684,.56),vec3(.382,.233,.198),stainC);
       diffuseColor.rgb*=mix(vec3(1.),amberC*(.749+.358*rindC+.173*fineC-.413*ridgeC),strakeC);
       float caneHeight=strakeC*(.00007*fineC+.00019*rindC+.00048*ridgeC);
      `:''}
      ${hemp?`
       vec2 twistUV=wbTea;
       float rot=6.2831853*(twistUV.y-twistUV.x);
       float f=.5+.5*cos(3.*rot);
       float edge=1.-smoothstep(1.,4.,3.*fwidth(rot));
       float plait=mix(.766,sqrt(sqrt(f)),edge);
       vec2 split=vec2(rot*.47746,twistUV.x+twistUV.y);
       float strand=sin(22.*rot+2.04*twistUV.x)*(1.-smoothstep(.77,3.7,22.*fwidth(rot)));
       float cotton=vn(split*vec2(39.,5.1));
       float moss=fb(split*vec2(1.87,.41));
       float nip=smoothstep(.51,.88,moss+.147*cotton-.059);
       float damp=wbWet*(1.-smoothstep(.2,.953,wbP.y))*(.418+.71*moss);
       float burl=(.918+.131*strand+.232*(cotton-.5))*(.451+.672*plait);
       diffuseColor.rgb*=burl*(.969+.18*cotton-.41*damp+.236*wbWear*nip)*vec3(1.06,1.055,1.09);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.573,.765,.628),damp*nip);
       float hempHeight=plait*.00308+.000147*cotton+.000061*strand;
      `:''}
      ${peened?`
       vec2 metalUV=wbP.xy+vec2(.357,.064)*wbP.z;
       float stain=fb(metalUV*46.17);
       float rivulet=vn(metalUV*vec2(336.,44.));
       float patina=wbWear*smoothstep(.473,.776,.704*stain+.296*rivulet);
       diffuseColor.rgb*=mix(vec3(.646,.568,.417),vec3(1.361,1.481,1.741),stain);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.024,.101,.077),patina);
       float metalWear=.000346*stain+.000066*rivulet;
      `:''}
      ${flax?`
       float spin=1.-wbTea.y;
       float row=spin-wbTea.x;
       float dist=min(abs(row-21.),abs(row-62.));
       float rub=1.-smoothstep(4.,12.,dist);
       float stepSize=length(fwidth(vec2(wbTea.x*25.,spin)));
       float resolved=1.-smoothstep(.28,1.21,stepSize);
       float lay=spin*3.+wbTea.x*32.;
       float strand=sin(lay*6.28318+.942*sin(17.*spin));
       float twist=sin((spin*12.+wbTea.x*27.)*6.28318+1.73*strand);
       float groove=pow(abs(cos(spin*3.14159)),6.);
       float fuzz=vn(vec2(wbTea.x*136.+spin*16.,spin*28.));
       float straw=fb(vec2(wbTea.x*9.,row*2.51));
       float flaxHeight=resolved*(.291*strand+.142*twist+.43*fuzz);
       diffuseColor.rgb*=mix(vec3(.692,.619,.538),vec3(1.14,1.138,1.076),straw);
       diffuseColor.rgb*=mix(.763,1.,1.-rub)*(.895+resolved*(.097*strand+.102*fuzz+.074*twist-.426*groove));
      `:''}
      ${shoe?`
       // One continuous last, from the laminated bottom edge to the sock.
       // Seams are anchored to the actual ring, not added in screen space.
       vec2 pShoe=vec2(abs(wbLocal.x),wbLocal.z);
       float arcU=wbTea.x*6.283185307;
       float section=(1.-wbTea.y)*40.;
       float gritS=fb((pShoe+wbLocal.y*vec2(.516,-.823))*88.);
       float glintS=vn(loom*407.);
       float dustS=wbWear*smoothstep(.36,.841,.73*gritS+.355*glintS)*(1.-smoothstep(.017,.053,wbLocal.y));
       float spring=1.-smoothstep(.098,.411,fwidth(arcU)*6.);
       float slip=sin(arcU*127.)*(1.-smoothstep(.78,2.88,fwidth(arcU*127.)));
       ${name==='Worked sole'?`
        float lamina=sin(section*4.057+1.221*glintS);
        float faceS=smoothstep(.03,.939,section);
        float dirtS=1.-smoothstep(4.03,6.34,section);
        float pricks=1.-smoothstep(.091,.878+.323*fwidth(section),abs(section-7.5));
        float awl=smoothstep(.274,.736,slip)*pricks;
        float lipS=1.-smoothstep(10.7,12.2,section);
        diffuseColor.rgb*=max(.109,.587+.213*lamina*spring+.494*gritS+.273*glintS-.728*awl-.435*dustS)*(.338+.662*faceS)*(.28+.72*lipS);
        diffuseColor.rgb*=vec3(1.-.64*dirtS)*(1.-.26*wbWet*dirtS);
        threadHeight+=.000198*lamina*spring-.00062*awl+.00021*gritS;
       `:name==='Shoes'?`
        float instepS=pShoe.y-.114-.214*(pShoe.x-.177)+.00141*sin(133.*pShoe.x);
        float kneeS=sin(524.*instepS+gritS*1.08)*exp(-pow(abs(instepS)*40.,2.));
        float toeS=smoothstep(.123,.195,pShoe.y);
        float ringS=1.-smoothstep(.071,.317+fwidth(section)*.546,abs(section-26.58));
        float waxS=.541+.778*gritS+.137*glintS+.091*kneeS;
        float ridgeS=1.-smoothstep(.28,1.247+fwidth(section),abs(section-18.72));
        float seamS=ringS*(.224+.752*smoothstep(-.35,.67,slip))+.531*ridgeS*(.51+.49*slip);
        float edgeS=1.-smoothstep(.0,.008,abs(pShoe.x-.178));
        diffuseColor.rgb*=waxS+.37*toeS+.87*seamS+.16*edgeS;
        diffuseColor.rgb+=vec3(.016,.012,.009)*dustS;
        threadHeight+=.00036*seamS+.00041*kneeS+.00012*gritS;
       `:`
        float rimS=1.-smoothstep(.003,.019,abs(wbLocal.y-.064));
        float bindS=.48+.36*sin(arcU*186.)*(1.-smoothstep(.47,2.41,fwidth(arcU*186.)));
        diffuseColor.rgb*=.537+.676*gritS+.354*glintS+.41*bindS*rimS;
        threadHeight+=.000314*bindS*rimS;
       `}
      `:''}
      ${twill?`
       // Diagonal creases radiate out from each running seam and
       // disappear across the extended front face of the shin.
       float seamSign=sign(wbLocal.x);
       float hT=wbLocal.y;
       vec2 lap=vec2(abs(wbLocal.x)+.466*wbLocal.z,hT);
       float fT=wbLocal.z;
       float sT=abs(wbLocal.x)-(.164-.062*hT);
       float front=smoothstep(-.061,.071,fT);
       float bend=exp(-pow(abs(hT-.45)*8.65,2.));
       float tuck=exp(-pow(abs(hT-.154)*13.7,2.));
       float saltT=vn(lap*27.5+fT*vec2(9.,21.));
       float tH=hT+.0031*(saltT-.5)+.0026*seamSign;
       float dart=pinch(tH-.391+.46*sT+.16*fT-.8*sT*sT,.0096);
       dart+=.757*pinch(tH-.513-.47*sT-.11*fT,.0096);
       dart+=.683*pinch(tH-.447+.394*sT-.23*fT+1.91*sT*sT,.0068);
       dart*=.36+.723*smoothstep(.03,.089,abs(sT))+.37*(1.-front);
       float shin=pinch(sT+.27*fT+.006*seamSign+.007*sin(22.*hT+seamSign),.0113);
       float crossT=pinch(tH-.225-.419*sT+.16*fT,.0106)*smoothstep(-.061,.038,sT);
       float waistT=tH-.064*seamSign*sT+.007*sin(32.*sT+fT*13.);
       float turnT=pinch(waistT-.169+.34*sT-.167*fT,.0083)+.634*pinch(tH-.101-.316*sT+.437*fT,.0069);
       float drain=smoothstep(-.09,-.016,fT);
       float crease=1.176*dart+.719*crossT+.94*turnT+.46*shin*drain;
       crease+=.61*pinch(tH-.626-.331*sT+.18*fT,.0076)*(.46+.611*smoothstep(-.054,.061,sT));
       float seamT=fT+.017*sin(11.*hT)+.0033*(saltT-.5);
       float line=abs(seamT);
       float blur=fwidth(line);
       float piped=1.-smoothstep(.0004,.00171+.714*blur,line);
       float ridge=1.-smoothstep(.00121,.00584+.721*blur,abs(line-.0041));
       float stitch=(1.-smoothstep(.00039,.00083+blur,abs(line-.0057)))*smoothstep(.379,.829,.5+.5*sin(hT*1621.))*(1.-smoothstep(.00086,.00277,fwidth(hT)));
       float nap=vn(lap*vec2(97.,37.))+.36*vn(lap*265.);
       float stretched=fb(lap*vec2(137.,13.6)+fT*vec2(121.,17.));
       float clothHeight=.00213*crease+.00074*ridge-.0007*piped+.00018*nap+.000285*stretched+.00032*stitch;
       float tuckShade=1.-smoothstep(-.82,-.06,crease);
       float thinT=front*(.071*bend+.053*tuck)+.12*ridge+.114*stitch;
       diffuseColor.rgb*=vec3(1.191,1.158,1.227)*(.78+.16*nap+.149*stretched+.054*saltT+.119*crease-.293*piped+thinT-.136*tuckShade);
       float hemT=(1.-wbTea.y)*1.08;
       float tapeT=smoothstep(.986,1.009,hemT);
       float hemWidth=(1.-smoothstep(.00071,.0015+.64*fwidth(hemT),abs(hemT-1.016)));
       float bolt=wbTea.x*489.93;
       float cottonT=.68+.38*cos(bolt)*(1.-smoothstep(.92,2.84,fwidth(bolt)));
       float stitchT=hemWidth*cottonT;
       float lipT=1.-smoothstep(.004,.013,abs(hemT-.996));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.713,.799,.942),tapeT)*(.984-.224*lipT+.938*stitchT);
       clothHeight+=-.00049*lipT+.00063*stitchT;
      `:''}
      ${braid?`
       vec2 pin=wbLocal.xy+vec2(.03,1.44)*wbLocal.z;
       float helix=(pin.x+.277*pin.y)*2918.+vn(pin*86.)*.98;
       float cordage=sin(helix)*(1.-smoothstep(1.3,3.51,fwidth(helix)));
       float worn=fb(pin*vec2(329.,278.));
       diffuseColor.rgb*=.743+.55*worn+.162*cordage+.096*fleck;
       threadHeight+=.000096*cordage+.000137*worn;
      `:''}
      ${jacket?`
       // Folds follow the cut of the cloth in bind space. Add sub-centimetre
       // pucker only where a tie, cuff, shoulder or elbow constrains the weave.
       vec3 clothP=wbLocal;
       float centre=clamp((1.361-clothP.y)*.82,.026,.124);
       float chest=smoothstep(.04,.11,clothP.z)*(1.-smoothstep(.142,.207,abs(clothP.x)));
       float tie=abs(clothP.x-centre);
       float pull=clamp(1.-tie*3.871,.0,1.)*smoothstep(.009,.046,tie);
       float eY=clothP.y+.084*clothP.x+.011*sin(23.*clothP.x-.48)-.071*tie;
       float darts=.0;
       for(int r=0;r<4;r++){
           float y=r==0?1.061:r==1?1.18:r==2?1.26:1.306;
           float dy=clothP.y-y+.132*(clothP.x-centre)-tie*(r==2?.164:-.067);
           float ridge=exp(-pow(abs(dy+.008)*93.,2.));
           float furrow=exp(-pow(abs(dy-.002)*148.,2.));
           darts+=ridge-.74*furrow;
       }
       float sleeve=smoothstep(.168,.268,abs(clothP.x));
       float cuff=smoothstep(.188,.366,abs(clothP.x));
       float xJ=clothP.x,yJ=clothP.y;
       float dye=fb(loom*22.);
       float warp=vn(loom*169.);
       float kJ=eY+.005*(dye-.5)+.0037*sin(34.*xJ);
       float softChest=pinch(kJ-1.115-.188*xJ,.0118)*smoothstep(-.151,-.021,xJ);
       softChest+=.66*pinch(kJ-1.168-.291*xJ-.69*xJ*xJ,.0076)*(1.-smoothstep(-.037,.138,xJ));
       softChest+=.724*pinch(kJ-1.215+.294*xJ-.362*xJ*xJ,.0069)*(1.-smoothstep(-.094,.111,xJ));
       float frontBelt=(1.-smoothstep(1.09,1.18,yJ))*smoothstep(.978,1.017,yJ);
       float ruche=pinch(yJ-1.027+.096*xJ+.016*sin(24.*xJ)+.0042*dye,.0079);
       ruche+=.733*pinch(yJ-1.084+.229*xJ+.0063*sin(38.*xJ+.6)+.003*dye,.0097);
       float shoulderJ=abs(xJ)+.137*clothP.z+.0053*(dye-.457);
       float elbowJ=1.156-.708*(abs(xJ)-.297);
       float biasJ=shoulderJ-.291+.299*(clothP.z-.062)+.413*(yJ-elbowJ);
       float pleat=pinch(biasJ,.0121)+.812*pinch(biasJ-.047-.769*clothP.z-.127*(yJ-elbowJ),.0084);
       pleat+=.691*pinch(shoulderJ-.407+.282*(yJ-1.106)+.067*clothP.z,.0078);
       pleat+=.667*pinch(shoulderJ-.217+.541*(yJ-1.287)-.287*clothP.z,.0117);
       float draw=pinch(yJ-1.196+.241*xJ+.147*clothP.z+.0073*dye,.0073);
       float backJ=(1.-smoothstep(-.079,.051,clothP.z))*(1.-smoothstep(.108,.189,abs(xJ)));
       float fold=chest*(.838*pull*darts+.684*softChest)+sleeve*pleat*(.541+.333*cuff);
       fold+=frontBelt*.812*ruche+.427*draw*(backJ+.44*chest);
       // The unrolled sleeve chart runs from the armpit over the
       // shoulder and back. Its U coordinates wind in opposite directions.
       // Read the same elbow compression as the editable sleeve shapes.
       // Keep the rotated yarn coordinate out of the pattern. Translating
       // a panel in the atlas must never move a crease down the sleeve.
       vec2 cutJ=vec2(wbTea.x,1.-wbTea.y);
       float enabledJ=step(-.5,wbFlex.x);
       float coatL=step(1.4,cutJ.x)*(1.-step(2.08,cutJ.x))*enabledJ;
       float coatR=step(2.08,cutJ.x)*(1.-step(3.0,cutJ.x))*enabledJ;
       float tube=coatL+coatR;
       float handSide=coatL-coatR;
       vec2 loopJ=mix(wbSleeves.zw,wbSleeves.xy,coatL);
       float around=6.2831853*(cutJ.x-loopJ.x)/max(loopJ.y,.001);
       float ridgeSide=cos(around);
       float bendSide=-handSide*sin(around);
       float axil=smoothstep(.4,.94,ridgeSide);
       float ease=clamp(wbFlex.x,.0,1.);
       float shoulder=smoothstep(.146,.216,abs(clothP.x))*(1.-smoothstep(.281,.34,abs(clothP.x)));
       float armHead=cutJ.y+.0071*(dye-.5)+.0031*sin(57.*cutJ.y+handSide);
       float trunk=armHead+.042*bendSide-.012*ridgeSide-.013*sin(2.*around+.31);
       float gather=pinch(trunk-.124+.062*ridgeSide,.0103)*.71+pinch(trunk-.061-.051*bendSide,.0069)*.95;
       float notch=armHead-.029*sin(around+handSide)-.28*(clothP.z-.01);
       float crease1=pinch(notch-.196+.032*bendSide,.0112);
       float crease2=pinch(notch-.277-.051*ridgeSide-.018*handSide,.0089);
       float crease3=pinch(trunk-.362-.054*ridgeSide+.017*handSide,.0066);
       float sleeveFall=.63*pinch(armHead-.397-.047*ridgeSide,.0099);
       float loaded=(.513+.787*ease)*(.63+.48*smoothstep(-.28,.38,bendSide));
       float gatherTop=gather*shoulder*(.573+.516*axil);
       float sleeveSpread=armHead+.0032*sin(17.*around+.41)+.047*ridgeSide+.031*bendSide;
       float press=pinch(sleeveSpread-.171,.0096)+.81*pinch(sleeveSpread-.281-.097*bendSide,.0061);
       float sharpPleat=gatherTop+loaded*(.939*crease1+.894*crease2+.869*crease3+.591*press)+sleeveFall;
       float cuffTight=1.-smoothstep(.393,.445,cutJ.y);
       float sleeveRoll=tube*cuffTight*sharpPleat*smoothstep(.003,.061,cutJ.y);
       float shoulderPull=yJ-.369*abs(xJ)+.037*sin(xJ*16.4-.249)+.0038*(dye-.43);
       float shoulderFront=smoothstep(.033,.121,abs(xJ))*(1.-smoothstep(.167,.223,abs(xJ)));
       float rippleJ=shoulderFront*chest*(pinch(shoulderPull-1.184,.0086)+.81*pinch(shoulderPull-1.247+.361*xJ,.0103));
       float closeBelt=exp(-pow(abs(yJ-1.023)*67.,2.))*(1.-tube);
       // The underarm opens as the elbow travels away from the body.
       // Let the diagonal pulled from the armhole tighten while the two
       // transverse folds spread out; retain the original draped mesh.
       float extensionJ=1.-clamp(wbFlex.y,0.,1.);
       float shoulderBend=clamp(.57*ease+.63*extensionJ,0.,1.);
       float frontJ=smoothstep(-.32,.762,bendSide);
       float backFoldJ=smoothstep(-.02,.841,-bendSide);
       float atCap=1.-smoothstep(.126,.226,cutJ.y);
       float wrapJ=smoothstep(.002,.039,cutJ.y)*tube*atCap;
       float fanJ=armHead-.081+.049*bendSide-.078*ridgeSide+.013*sin(2.*around+handSide*.27);
       float highJ=armHead-.058-.055*bendSide+.019*ridgeSide-.019*cos(2.*around-.18);
       float pullJ=pinch(fanJ+.021*shoulderBend,.0124-.004*shoulderBend)*(.378+.641*shoulderBend);
       pullJ+=.513*pinch(fanJ-.045+.055*ridgeSide,.0071)*(1.-.74*extensionJ)*frontJ;
       pullJ+=.694*pinch(highJ-.013*extensionJ,.0098)*(.719+.281*ease)*backFoldJ;
       float pouchJ=pinch(armHead-.027-.008*ridgeSide+.009*sin(3.*around),.006);
       float cradleJ=wrapJ*(pullJ*(.912-.452*axil)+.371*pouchJ*(.76+.24*ease));
       // The visible bound edge is the shaped yoke at the front.
       // The UV island edge can be well inside it near the collar.
       float biasFall=frontJ*(.721+.279*ease)+.472*backFoldJ;
       float corrugated=sin(13.*around+31.*cutJ.y+.57*sin(7.*around+51.*cutJ.y));
       float tuckJ=(.069+.12*biasFall)*corrugated*tube*smoothstep(.023,.056,cutJ.y)*(1.-smoothstep(.063,.141,cutJ.y));
       float driftJ=sin(2.*around+.374*handSide);
       float tubeJ=cutJ.y+.024*ridgeSide+.007*driftJ+.002*dye;
       float hugJ=smoothstep(.139,.26,cutJ.y)*(1.-smoothstep(.424,.48,cutJ.y));
       float catchJ=pinch(tubeJ-.288+.053*bendSide-.061*ease,.0093);
       catchJ+=.726*pinch(tubeJ-.335-.086*bendSide-.043*driftJ,.0082);
       catchJ+=.631*pinch(tubeJ-.372+.036*ridgeSide+.062*bendSide,.0111);
       float releaseJ=.781*pinch(tubeJ-.211+.053*bendSide+.013*driftJ,.0147);
       float upperJ=.713*pinch(tubeJ-.135+.061*bendSide+.027*driftJ,.0121);
       float travelJ=tube*(.691+.343*biasFall)*(.511+.571*ease);
       travelJ*=hugJ*catchJ+(1.-smoothstep(.215,.299,cutJ.y))*(releaseJ+upperJ)*smoothstep(.043,.096,cutJ.y);
       float patternJ=clamp(sleeveRoll*.753+.83*rippleJ+1.04*cradleJ+tuckJ+travelJ,-1.813,1.83);
       fold=fold*.881+patternJ*1.106;
       float underSleeve=tube*axil*(1.-smoothstep(.017,.103,cutJ.y));
       float linenHollow=smoothstep(.197,1.479,-patternJ);
       diffuseColor.rgb*=1.-.382*linenHollow-.226*underSleeve-.134*closeBelt;
       float yoke=abs(shoulderJ-.206-.52*(yJ-1.347)+.0017*sin(67.*yJ));
       float capStitch=(1.-smoothstep(.00053,.00122+fwidth(yoke),abs(yoke-.0041)))*smoothstep(1.221,1.31,yJ);
       float selvedge=(1.-smoothstep(.0011,.004+fwidth(yoke),yoke))*smoothstep(1.221,1.288,yJ);
       float plaitWear=capStitch*(.192+.157*cos(1651.*clothP.z)*(1.-smoothstep(.0005,.0029,fwidth(clothP.z))));
       float dimple=smoothstep(.263,.981,-fold);
       // Undyed warp slubs and a staggered twill repeat disappear at
       // separate pixel footprints. Preserve the larger creases after that.
       vec2 weaveP=loom*1000.;
       vec2 footprint=fwidth(weaveP);
       float fibresFade=1.-smoothstep(.79,3.28,length(footprint));
       float pickFade=1.-smoothstep(.34,1.37,length(footprint));
       float warpStripe=vn(weaveP*vec2(.463,.040));
       float fillStripe=vn(weaveP*vec2(.031,.617)+vec2(.332,.893));
       float column=weaveP.x*.0772+.037*roughDye.x+.047*warpStripe;
       float heddle=sin(6.283185*(weaveP.y*.527+.53*abs(fract(column)-.5)*8.21));
       float lightYarn=smoothstep(.79,.935,warpStripe);
       float blot=vn(weaveP*vec2(.085,.0121));
       float strandTone=.709*(warpStripe-.5)+.535*(fillStripe-.5)+.139*lightYarn;
       float yarnShade=fibresFade*strandTone+.167*heddle*pickFade;
        // Uneven dye take-up along individual warp and weft yarns. Filter
        // in each axis so a foreshortened pick can fade before the warp.
        vec2 nap=vec2(vn(weaveP*vec2(.907,.321)),vn(weaveP.yx*vec2(1.212,.258)));
        vec2 resolvable=1.-smoothstep(vec2(.521),vec2(1.726),footprint);
        float lineDye=dot(resolvable*(nap-.5),vec2(.376,.239));
       float slubs=smoothstep(.53,.839,roughDye.x)*smoothstep(.53,.916,fillStripe);
       float bleach=clamp(.218*(blot-.41)+.263*yarnShade+.352*slubs*fibresFade+.457*lineDye,.0,1.);
       diffuseColor.rgb*=mix(vec3(.959,.967,.982),vec3(1.296,1.229,1.167),bleach);
       diffuseColor.rgb*=1.+.245*yarnShade+.177*fleck+.037*(blot-.5)+.823*lineDye;
       threadHeight+=.000076*yarnShade+.000031*fleck+.000071*lightYarn*fibresFade+.000116*lineDye;
       float tailoring=clamp(.867+.172*dye+.143*warp+.243*fold-.219*dimple+plaitWear-.311*selvedge,.485,1.361);
       // A stretched placket and bound armhole cast narrow, graded shadows.
       float edgeRoll=1.-smoothstep(.014,.044,tie);
       float stitchT=1.-smoothstep(.003,.014,abs(tie-.015));
       float placketAO=chest*edgeRoll*(.196+.361*stitchT);
       float torso=(1.-smoothstep(.137,.218,abs(clothP.x)));
       float collarAO=smoothstep(1.278,1.371,clothP.y)*torso;
       diffuseColor.rgb*=tailoring*(1.-.417*placketAO-.257*collarAO);
       diffuseColor.rgb*=mix(vec3(.871,.894,.917),vec3(1.045,1.032,1.016),smoothstep(.22,.829,dye));
      `:''}
      ${band&&!gray?`
       // The two bound edges are not the same width. The underside of the
       // collar is folded back into the garment. Its transverse UV follows
       // that return. Work in length along the band and along its crossing.
       float onBand=smoothstep(1.319,1.348,wbLocal.y)*(1.-smoothstep(.108,.122,length(wbLocal.xz)));
       vec2 run=wbTea*vec2(mix(492.,576.,wbBraid),mix(53.,42.,wbBraid));
       float wobble=vn(run*vec2(.082,.056))-.5;
       float threadMiss=vn(vec2(5.11,run.x*.032))-.5;
       float loc=run.y+.155*wobble+.091*threadMiss;
       float frontJoin=abs(wbLocal.x-.0195-.153*(wbLocal.y-1.375)-.00082*wobble)*1000.;
       float cutFront=(1.-smoothstep(.022,.077,abs(wbLocal.x)))*smoothstep(.047,.074,wbLocal.z);
       float splice=(1.-smoothstep(.057,1.477+fwidth(frontJoin)*.52,frontJoin))*cutFront;
       float lineA=abs(loc-mix(26.3,15.62,wbBraid));
       float lineB=abs(loc-5.93);
       float bandLine=min(lineA,mix(100.,lineB,wbBraid));
       float foldLine=abs(loc-mix(30.4,18.37,wbBraid));
       float fineEdge=1.-smoothstep(.13,1.71+.36*fwidth(loc),foldLine);
       float tiny=1.-smoothstep(.46,2.27,length(fwidth(run)));
       float row1=abs(fract(.272*run.x+.176*wobble)-.5);
       float stitch=1.-smoothstep(.12,.417+.38*fwidth(loc),bandLine);
       float raised=stitch*(1.-smoothstep(.183,.438,row1));
       float hole=stitch*smoothstep(.32,.494,row1);
       float furrow=1.-smoothstep(.13,1.63+fwidth(loc)*.52,bandLine);
       float nearEdge=1.-smoothstep(1.3,4.3,length(fwidth(run)));
       vec2 bandTex=vec2(vn(run*vec2(.133,.86)),vn(run*vec2(.619,.082)))-.5;
       float fibreLayer=.623*bandTex.x+.433*bandTex.y;
       float underBand=1.-smoothstep(10.,20.,loc);
       float bleed=smoothstep(.14,.341,wobble)*(.47+.53*wbBraid);
       vec3 bandTint=mix(vec3(.985,.976,.938),vec3(.841,.917,1.),wbBraid);
       float bindingShade=1.+nearEdge*(.149*fibreLayer+.201*fleck-.164*furrow+.293*fineEdge-.373*splice)+.116*wobble+.092*threadMiss-.097*bleed;
       bindingShade*=1.-.29*underBand*(1.-.61*wbBraid);
       bindingShade+=tiny*(raised*(.55+.47*wbBraid)-.57*hole);
       diffuseColor.rgb*=mix(vec3(1.),bandTint*bindingShade,onBand);
       // Warps curve around the actual fold. The needle enters and exits
       // a short distance apart. Fade individual passes at grazing angles.
       vec2 rollP=wbWelt.xy;
       float sash=step(2.5,wbWelt.z);
       float binding=step(1.5,wbWelt.z);
       float hem=step(.5,wbWelt.z);
       float yarnAA=length(fwidth(rollP));
       float grainAA=1.-smoothstep(.36,1.02,yarnAA);
       float edgeAA=1.-smoothstep(.65,2.73,yarnAA);
       float rollX=rollP.x;
       float rollY=rollP.y;
       float weftTint=vn(rollP*vec2(.133,.261))-.5;
       float slubT=vn(rollP*vec2(.032,.583))-.5;
       float rubT=vn(rollP*vec2(.013,.087));
       float dyeT=vn(vec2(rollX*.28+weftTint*.21,rollY*.021))-.5;
       float needle=rollY+.36*weftTint+.17*dyeT+.28*slubT;
       float seam=abs(needle-42.24);
       seam=mix(seam,min(abs(needle-15.36),abs(needle-38.47)),binding);
       seam=mix(seam,min(abs(needle-3.16),abs(needle-35.59)),sash);
       float bite=.5-abs(fract(.257*rollX+.139*weftTint+.108*rubT)-.5);
       float needleRow=1.-smoothstep(.138,.472+.25*yarnAA,seam);
       float knotT=needleRow*smoothstep(.042,.194,bite);
       float pinHole=needleRow*(1.-smoothstep(.041,.153,bite));
       float shadowT=1.-smoothstep(.142,1.58+.34*yarnAA,seam);
       float folded=mix(abs(needle-48.62),abs(needle-42.37),binding);
       folded=mix(folded,min(rollY,39.-rollY),sash);
       float rollover=1.-smoothstep(.04,2.67+.31*yarnAA,folded);
       float insideR=mix(smoothstep(51.,72.,rollY),smoothstep(43.1,49.6,rollY),binding);
       float rimT=smoothstep(24.,28.,rollY)*(1.-smoothstep(28.,33.,rollY))*(1.-binding);
       float overlaps=1.-smoothstep(.226,2.5,abs(rollX-.268*rollY-109.1));
       float twistT=.071*sin(rollY*8.1+weftTint+.041*rollX)+.065*sin(rollX*9.13+.77*slubT);
       float twillShade=.243*slubT+.211*weftTint+.173*dyeT;
       float fullT=1.+.18*(rubT-.413)+edgeAA*twillShade+grainAA*twistT;
       fullT*=1.+.134*rollover-.39*insideR-.248*rimT-.433*overlaps;
       fullT*=1.+edgeAA*(knotT*(.659+.875*wbBraid)-.762*pinHole-.251*shadowT);
       vec3 linenTint=mix(vec3(.977,.965,.957),vec3(1.047,1.154,1.281),wbBraid);
       diffuseColor.rgb*=mix(vec3(1.),fullT*linenTint,hem);
       threadHeight+=hem*(.000222*rollover-.000263*overlaps+grainAA*.000076*twistT+edgeAA*(.000189*twillShade+.000161*knotT-.000126*shadowT));
       threadHeight+=onBand*(.000096*fibreLayer*tiny+.00036*raised*tiny+.000287*fineEdge*nearEdge-.000173*furrow*nearEdge-.00046*splice*nearEdge);
      `:''}
      ${iris?`
       // Centre each iris on its own unflipped material tile. UVs follow the
       // actual cornea as the gaze shifts, including the micro-saccades.
       vec2 globe=(wbTea-(wbLocal.x>0.?wbPupils.xy:wbPupils.zw))*vec2(10.49,10.371);
       float rho=length(globe);
       float irisMask=1.-smoothstep(.933,1.122,rho);
       float eyeTone=dot(diffuseColor.rgb,vec3(.299,.587,.114));
       // Millimetres in head space, after skinning. The upper margin
       // follows the same left/right shape weights as the lash geometry.
       vec3 socket=(wbSocket*vec4(wbP,1.)).xyz;
       float blink=socket.x>0.?wbBlink.x:wbBlink.y;
       float cx=1000.*abs(socket.x)-30.3;
       float cy=1000.*(socket.y-1.5);
       float inner=max(.0,-cx);
       float outer=max(.0,cx);
       float topY=24.61+.059*cx-.0213*cx*cx-.0038*inner*inner;
       float lowerY=17.75+.00645*inner*inner+.02515*outer*outer+.29*blink;
       float outerSac=1.-smoothstep(.0,1.2,length((vec2(cx,cy)-vec2(11.37,21.23))*vec2(.295,.526)));
       float innerSac=1.-smoothstep(.08,1.4,length((vec2(cx,cy)-vec2(-10.95,19.51))*vec2(.283,.512)));
       float travel=max(.0,9.47-.0565*cx*cx+.073*cx);
       float shadeMargin=topY-blink*travel-cy+.387*sign(socket.x)-.139*sin(cx*.438+1.2);
       float upperShadow=smoothstep(-.71,4.17,shadeMargin+.151*sin(.29*cx));
       float lidSpace=1.-smoothstep(8.54,13.3,abs(cx));
       float socketShade=(.423+.577*upperShadow)*(.715+.285*lidSpace);
       float corner=clamp(1.81*innerSac+.415*outerSac,.0,1.);
       float duct=1.-smoothstep(.37,1.,abs(cx+9.96+.361*sin(cy*1.94)));
       float tearDelta=cy-lowerY-.385;
       float tearWidth=.247+.161*innerSac+min(.544,fwidth(cy)*.417);
       float moisture=(1.-smoothstep(.041,tearWidth+.202,abs(tearDelta)))*(.39+.61*lidSpace);
       float lashCover=1.-smoothstep(-.324,1.959,shadeMargin);
       float tearLip=(1.-smoothstep(.02,.977,abs(tearDelta-.23)))*(.641+.359*lidSpace);
       float pupil=1.-smoothstep(.307,.451,rho*(.736+.321*wbDay));
       float corona=smoothstep(.332,.39,rho)*(1.-smoothstep(.77,.987,rho));
       float fibre=fb(globe/max(.016,rho)*17.03);
       float anterior=1.-smoothstep(.141,.591,globe.y);
       float amber=min(.138,.637*eyeTone)+.051*(.371+.991*fibre)*(.632+.711*anterior);
       float streak=vn(vec2(44.61,3.76)*vec2(atan(globe.y,globe.x),rho));
       amber*=.739+.421*streak;
       float collarette=smoothstep(.374,.447,rho)*(1.-smoothstep(.491,.633,rho+.072*fibre));
       amber+=.012*collarette*(.34+fibre);
       amber*=.57+.48*(1.-smoothstep(.74,.927,rho));
       amber*=.826+.21*smoothstep(-.29,.16,globe.y);
       vec3 irisBase=mix(vec3(.0097,.0061,.0034),vec3(1.,.493,.273)*amber,corona);
       irisBase=mix(irisBase,vec3(.00168,.00141,.00136),pupil);
       vec3 sclera=mix(vec3(eyeTone),diffuseColor.rgb,.792);
       float canthus=smoothstep(.84,1.59,abs(globe.x));
       float vessels=vn(globe*vec2(2.93,36.14)+.48*fb(globe*3.12));
       sclera*=mix(vec3(.974,.967,.924),vec3(.864,.573,.509)*(.81+.175*vessels),canthus);
       sclera*=1.-.193*smoothstep(.68,1.35,abs(globe.y));
       float blood=vn(globe*vec2(7.2,62.3)+vec2(.517,3.02)*vn(globe*5.68));
       sclera*=mix(vec3(.985,.951,.923),vec3(.864,.517,.451),canthus*smoothstep(.784,.968,blood));
       float translucentWhite=smoothstep(1.,1.117,rho)*(1.-.54*canthus);
       sclera+=vec3(.063,.057,.053)*(.51+.49*wbDay)*translucentWhite;
       sclera*=mix(vec3(.988,.988,.977),vec3(.847,.369,.297),corner);
       vec3 lacrimal=vec3(.461,.153,.114)*(.867+.231*vessels)*(.92+.182*duct);
       sclera=mix(sclera,lacrimal,corner*(.531+.312*duct));
       sclera+=vec3(.049,.058,.061)*(.135+.865*wbDay)*translucentWhite*(1.-corner);
       sclera*=mix(vec3(.934,.867,.826),vec3(.823,.604,.567),moisture*.63);
       float orbitVisibility=(.693+.307*smoothstep(-1.,3.827,shadeMargin))*(.901+.099*smoothstep(-1.063,1.497,cy-lowerY));
       float limbus=1.-smoothstep(.007,.146,abs(rho-.938));
       diffuseColor.rgb=mix(sclera,irisBase,irisMask)*socketShade*(1.-.171*limbus);
       // Corneal dome in metres. Its gradient redirects reflected light.
       // An aspheric cap meets the sclera tangentially. A smooth
       // derivative through the visual axis prevents a square highlight
       // from following the UV grid when the eye turns.
       float lensHeight=.000526*pow(max(0.,1.-rho*rho*.634),2.17);
      `:''}
      ${earth?`
       vec2 loam=wbP.xz+vec2(.72,.26)*wbP.y;
       float grain=vn(loam*371.);
       float layer=fb(loam*65.);
       float barkHeight=.00091*layer+.00037*grain;
       diffuseColor.rgb*=.44+.753*layer+.528*grain-.23*wbWet;
      `:''}
      ${fallen?`
       // The chart belongs to a single leaf. Retain fine pores and the
       // raised midrib while allowing the small veins to disappear in mip.
       float bladeID=floor((wbTea.x+.117)*.5);
       float fAge=hash12(vec2(bladeID+.167,6.782));
       float uF=(wbTea.x-2.*bladeID)*2.-1.;
       float vF=clamp(1.-wbTea.y,0.,1.);
       float edgeF=abs(uF);
       vec2 chartF=vec2(uF,vF);
       vec2 coordF=vec2(.0058*uF,.059*vF)+vec2(.269,.451)*bladeID;
       float pigmentF=fb(vec2(76.,39.)*coordF);
       float airF=vn(vec2(347.,157.)*coordF);
       float grainF=vn(1281.*coordF);
       float veinF=vn(vec2(uF*17.4,vF*7.18)+.73*bladeID);
       float mottleF=smoothstep(.458,.829,pigmentF+.171*(airF-.5)+.091*(veinF-.5));
       float fadeF=1.-smoothstep(.064,.334,fwidth(uF));
       float stemF=1.-smoothstep(.115,.164,vF);
       float boneF=1.-smoothstep(.017,.071+fwidth(uF)*.611,edgeF);
       float sideF=(vF-.052*edgeF-.084*edgeF*edgeF+.022*uF)*(7.3+5.6*fAge)+.047*veinF;
       float ribF=(1.-smoothstep(.018,.094+fwidth(sideF)*.441,abs(fract(sideF)-.5)))*(1.-smoothstep(.587,.981,edgeF));
       float cellsF=(.657*boneF+.217*ribF+.079*grainF)*fadeF*(.627+.539*airF);
       float marginF=smoothstep(.729,1.,edgeF)*(.58+.419*airF);
       float blotF=clamp(smoothstep(.628,.878,.417*airF+.344*veinF+.275*grainF+.123*edgeF)+.21*marginF,.0,1.);
       vec3 deadF=vec3(.121,.056,.011)*(.657+1.253*airF);
       diffuseColor.rgb*=.419+.421*pigmentF+.37*airF+.323*(grainF-.5);
       diffuseColor.rgb*=mix(vec3(.837,.702,.726),vec3(1.328,1.207,.869),fAge);
       diffuseColor.rgb=mix(diffuseColor.rgb,deadF,clamp(mottleF*.537+.786*blotF+stemF,.0,1.));
       diffuseColor.rgb+=vec3(.145,.072,.017)*cellsF*(1.-.74*blotF)+marginF*vec3(.031,.012,.003);
       float curlF=(.000118*cellsF+.000025*veinF+.000034*airF-.000061*blotF)*fadeF;
       float rainF=clamp(.5*wbWet+.461*wbWet*pigmentF+.264*wbWet*airF,.0,.966);
       diffuseColor.rgb*=1.-.379*rainF;
      `:''}
      ${blade?`
       // u advances by two on each blade. Blender exports the root at
       // v=1. Reconstruct lamina coordinates in bind space before shading.
       float indexLeaf=floor((wbTea.x+.164)*.5);
       float selector=hash12(vec2(indexLeaf+.348,3.823));
       vec2 chart=vec2(wbTea.x-2.*indexLeaf,1.-wbTea.y);
       float axis=2.*abs(chart.x-.5);
       float stem=1.-smoothstep(.012,.067+fwidth(axis),axis);
       float s=chart.y;
       float veinScale=mix(.729,1.197,selector);
       float resolveVein=1.-smoothstep(.008,.084,fwidth(axis));
       float rib=69.*axis*veinScale-5.1*s+1.69*vn(wbTea*vec2(8.,2.));
       float fine=sin(rib)*(1.-smoothstep(.47,2.74,fwidth(rib)));
       float ripe=smoothstep(.743,.963,selector);
       float glint=.32+vn(wbTea*vec2(47.,4.))*.783;
       float bladeMargin=smoothstep(.857,1.,axis);
       float herb=smoothstep(.172,.324,s);
       float basin=sin(clamp(s-.185,.0,.82)*3.82);
       float curved=axis*(.924+.541*basin)+.073*sin(s*11.6+.64*selector);
       float stria=vn(vec2(curved*(9.73+floor(6.31*selector)),s*3.71+selector));
       float veinFade=1.-smoothstep(.011,.162,fwidth(axis));
       float barb=abs(fract((s-.17*axis-.112*axis*axis)*(19.+7.*selector)+.331*stria)-.5);
       float fork=(1.-smoothstep(.018,.108+fwidth(s)*6.,barb))*(1.-smoothstep(.34,.889,axis))*veinFade;
       vec2 local=wbLocal.xy+vec2(.361,.744)*wbLocal.z;
       float leafMark=fb(local*31.1);
       float wrinkle=vn(wbTea*vec2(27.,129.));
       float speck=vn(local*596.)*(1.-smoothstep(.00082,.00414,length(fwidth(local))));
       float edge=smoothstep(.929,1.,axis);
       float spots=smoothstep(.722,.911,leafMark+.103*wrinkle)*(.126+.874*ripe);
       float tip=smoothstep(.935-.082*ripe,.994,s+.04*(wrinkle-.5));
       vec3 green=mix(vec3(.619,.996,.649),vec3(.94,1.341,.739),selector);
       green*=mix(vec3(.839,1.,1.16),vec3(1.274,1.17,.872),ripe);
       float mottling=.611+.31*s+.495*leafMark+.11*fine+.197*bladeMargin+veinFade*(.321*(stria-.5)+.305*fork);
       diffuseColor.rgb*=mix(vec3(1.862,1.376,1.034),green,herb)*mottling;
       diffuseColor.rgb+=vec3(.102,.143,.037)*(.38+glint)*stem*veinFade;
       diffuseColor.rgb+=vec3(.021,.024,.007)*edge*(.472+.7*ripe);
       diffuseColor.rgb+=vec3(.038,.043,.018)*speck*(.131+.96*spots);
       float dryTip=clamp(tip*(.186+.832*ripe)+spots*.746+.32*ripe*edge*(.47+wrinkle),0.,1.);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.319,.151,.034)*(.269+.946*leafMark),dryTip);
       // Droplet lenses in lamina coordinates. An open blade catches rain
       // well before one below the cornice or inside by the door.
       float lamshelter=.127+.419*smoothstep(-1.49,-.41,wbP.z)+.454*smoothstep(-.03,1.94,wbP.z);
       vec2 lamlensP=wbTea*vec2(9.177,66.361)+vec2(1.173,9.817);
       vec2 lamcell=floor(lamlensP);
       vec2 lamoffset=fract(lamlensP)-.5-.4*(vec2(hash12(lamcell+.038),hash12(lamcell+13.1))-.5);
       float lamradius=.051+.192*pow(hash12(lamcell+2.117),2.);
       float lamaperture=length(fwidth(lamlensP));
       float lamoval=length(lamoffset*vec2(1.,.912))/lamradius;
       float lamsoft=min(1.,.057+.352*lamaperture/lamradius);
       float lamlens=(1.-smoothstep(1.-lamsoft,1.+lamsoft,lamoval))*(1.-smoothstep(.33,1.72,lamaperture/lamradius));
       float lamfresh=clamp(wbWet*(.794*lamshelter+.206),0.,1.);
       float lamsparkle=smoothstep(1.-.467*lamfresh,1.,hash12(lamcell+.739));
       float drop=herb*resolveVein*lamsparkle*lamlens*(1.-edge);
       float lampinLight=exp(-dot(lamoffset-.313*lamradius,lamoffset-.313*lamradius)*18./(lamradius*lamradius));
       float veinHeight=(.000457*stem+.000142*stria+.000096*fine+.000099*glint+.00008*fork+.000489*drop*(1.-.716*clamp(lamoval,.0,1.)))*herb;
      `:leaf?`
       vec2 veins=(wbTea-.5)*vec2(2.,1.);
       float stem=(1.-smoothstep(.013,.056+fwidth(veins.x),abs(veins.x)));
       float herring=sin(76.*veins.y-7.*abs(veins.x))*(1.-smoothstep(.8,3.,76.*fwidth(veins.y)));
       // Slow colour variation across crowns, veins and senescing tips.
       float aging=clamp(.93*vn(wbP.xz*.41+wbP.y*.216)+.234*vn(xs*5.6)-.154,0.,1.);
       float distanceToEdge=smoothstep(.537,1.,abs(veins.x))*smoothstep(.117,.439,veins.y+.5);
       vec3 leafTone=mix(vec3(.658,.903,1.155),vec3(1.225,1.057,.758),aging);
       diffuseColor.rgb*=leafTone*(.842+.236*vn(xs*14.3)+.042*herring);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.253,.134,.027),smoothstep(.712,.954,aging)*distanceToEdge*.72);
       diffuseColor.rgb+=vec3(.048,.062,.014)*stem*(1.-smoothstep(.058,.206,fwidth(veins.x)));
       ${sprig?`
         vec2 sheet=vec2(veins.x,wbTea.y);
         float line=wbTea.y*84.+1.32*sin(13.4*wbTea.y+3.132*wbLocal.z)
             -abs(veins.x)*(6.46+1.124*wbTea.y+sin(21.1*wbTea.y+1.34*wbLocal.x))+veins.x*1.89+.725*pow(abs(veins.x),3.);
         float stable=1.-smoothstep(.893,2.981,fwidth(line));
         float veinsF=smoothstep(.369,.942,sin(line))*stable;
         float cell=vn(vec2(sheet.x*4.318+wbLocal.x*4.3,sheet.y*25.5+wbLocal.z*4.9));
         float freckles=vn(vec2(18.*sheet.x+wbLocal.z*6.34,89.*sheet.y+wbLocal.x*9.17));
         float rim=smoothstep(.843,.993,abs(veins.x))*(1.-smoothstep(.031,.516,fwidth(veins.x)));
         float patchF=vn(vec2(7.36*sheet.x+wbLocal.x*21.67,34.17*sheet.y+wbLocal.z*3.94));
         float lateral=1.-smoothstep(.518,.993,abs(veins.x));
         veinsF*=lateral*(.423+.45*patchF);
         float bladeBump=(.000134*stem+.000027*veinsF+.000035*cell+.000018*freckles)*stable;
         diffuseColor.rgb*=.867+.149*cell+.072*veinsF+.093*freckles;
         diffuseColor.rgb+=vec3(.038,.031,.005)*rim+vec3(.031,.034,.011)*veinsF;
         float brittle=smoothstep(.831,1.093,.531*wbTea.y+.311*aging+.197*cell+.229*freckles);
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.242,.127,.033),brittle*.712);
       `:''}
       ${rush?`
         float lengthwise=54.3*veins.x+2.1*veins.y;
         float parallelRib=sin(lengthwise)*(1.-smoothstep(.98,3.,fwidth(lengthwise)));
         float blotch=vn(vec2(veins.x*2.74,veins.y*4.07)+wbP.x*8.19);
          float swathF=vn(vec2(3.3*veins.x+wbLocal.x,7.4*veins.y+wbLocal.z));
          float tornF=smoothstep(.62,.954,.425*swathF+.359*blotch+.331*vn(xs*221.7));
          float strandF=vn(vec2(12.81*veins.x+1.4*veins.y+wbLocal.y*11.,7.38*veins.y));
          float grainF=vn(vec2(66.2*veins.x+wbLocal.x,115.*veins.y+wbLocal.z));
          float silicaF=(1.-smoothstep(.05,.201,fwidth(veins.x)))*smoothstep(.824,1.18,.496*grainF+.264*strandF+.516*swathF);
          float bladeBump=(.000036*parallelRib+.000089*stem+.000056*strandF+.000039*silicaF)*(1.-smoothstep(.04,.264,fwidth(veins.x)));
          diffuseColor.rgb*=vec3(1.,1.,1.)+vec3(.217,.376,.253)*(swathF-.5)+.24*(strandF-.5);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.109,.047,.012),tornF*(.291+.485*aging));
          diffuseColor.rgb+=vec3(.043,.059,.014)*silicaF;
          float withered=smoothstep(.792,1.127,wbTea.y+blotch*.281+aging*.321-.271);
         diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.854,.924,1.163),vec3(.354,.212,.043),withered);
         diffuseColor.rgb*=(.81+.293*blotch+.112*parallelRib+.152*distanceToEdge)*(.234+.766*smoothstep(.024,.324,wbTea.y));
       `:''}
      `:''}
      ${clayTile?`
       vec2 faceUV=wbP.xy+wbP.z*vec2(.39,.927);
       float nodule=fb(faceUV*23.19);
       float smallGrain=vn(faceUV*499.);
       float dither=mix(.5,smallGrain,1.-smoothstep(.001,.006,length(fwidth(faceUV))));
       float mottled=fb(faceUV*6.047);
       float tileWear=smoothstep(.654,.849,.832*nodule+.168*dither);
       float kiln=vn(vec2(floor((wbP.x+7.43)/.190513+.5),floor(wbP.z*2.716)));
       float salt=smoothstep(.627,.859,.67*mottled+.22*nodule+.11*smallGrain);
       float grit=dither*.582+nodule*.96+tileWear;
       diffuseColor.rgb*=vec3(.94,.989,1.04)*(.37+.446*mottled+.54*nodule+.31*dither+.23*(kiln-.5));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.112,.127,.092),.613*tileWear);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.112,.139,.054),.75*salt);
       diffuseColor.rgb*=1.-.29*wbWet*(.54+.46*mottled);
      `:''}
      ${bark?`
       // Non-repeating bark layers keyed to the stem direction.
       vec2 fissure=vec2(wbLocal.x+wbLocal.z*.819,wbLocal.y+.076*wbLocal.x);
       float curr=fb(wbLocal.xz*5.1+wbLocal.y*vec2(.11,.32));
       vec2 grooved=vec2(fissure.x*73.+curr*2.35+sin(6.12*wbLocal.y),fissure.y*3.8);
       float narrow=vn(grooved);
       float cut=(1.-smoothstep(.159,.466,narrow));
       float scale=fb(fissure*vec2(183.,39.)+.562*curr);
       float crinkle=fb(fissure*316.);
       float trail=vn(fissure*vec2(18.2,2.1)+curr);
       float wetBase=1.-smoothstep(1.,1.491+.431*trail,wbLocal.y);
       float moss=smoothstep(.587,.842,.278*curr+.172*crinkle+.26*fb(fissure*5.8)+.247*trail+.197*wetBase);
       float relief=.37*scale+.515*crinkle-.712*cut+.31*curr;
       diffuseColor.rgb*=vec3(1.,1.071,1.152)*(.85+.84*relief);
       float mineral=smoothstep(.691,.869,fb(fissure*13.49)+.182*(scale-.5));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.159,.176,.113)*(.51+.91*crinkle),mineral*.646);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.086,.112,.049)*(.437+.635*trail+.471*crinkle),moss*.883);
       // Counter-rotating charts follow the continuous bent trunk.
       // One chart is always away from its tangent pinch. Blend before
       // differentiating to avoid a hard seam or rotating bark on a bend.
       if(wbTea.x>2.5){
         vec2 polar=normalize(wbTea-4.);
         vec2 pair=mat2(.891,-.454,.454,.891)*polar;
         float windup=sin(2.49*wbP.y+.314*polar.x)+.713*vn(pair*3.3+wbP.y*1.761);
         vec2 warp=pair*(18.8+1.22*windup)+.72*windup*vec2(1.01,-.889);
         vec2 uvA=vec2(warp.x,wbP.y*4.77),uvBark=vec2(warp.y+18.61,wbP.y*3.86);
         float weight=smoothstep(.154,.848,pair.x*pair.x);
         float veilB=mix(vn(uvA),vn(uvBark),weight);
         float cutB=mix(vn(uvA*vec2(1.819,1.314)+.783*veilB),vn(uvBark*vec2(1.762,1.471)+.883*veilB),weight);
         float spotB=mix(fb(uvA*vec2(3.11,6.52)),fb(uvBark*vec2(3.49,6.41)),weight);
         float trough=1.-smoothstep(.196,.451,.617*cutB+.383*veilB);
         float resolution=1.-smoothstep(.028,.186,length(fwidth(pair)));
         float detailB=mix(.53,spotB,resolution);
         float wetRoot=clamp(wetBase+.234*wbWet,0.,1.);
         float curlB=smoothstep(.362,.719,.768*veilB+.232*curr);
         float flecks=smoothstep(.581,.857,mix(.25*curr+.253*trail+.24*crinkle+.297*detailB,.379*detailB+.267*trail+.35*curr,wetRoot));
         vec3 baseB=vec3(.111,.079,.058)*(.573+.39*curr+.187*crinkle);
         baseB*=.341+.552*detailB+.281*veilB+.309*curlB;
         baseB*=1.-.737*trough;
         baseB=mix(baseB,vec3(.154,.165,.128)*(.634+.384*detailB),.809*flecks);
         baseB=mix(baseB,vec3(.055,.089,.031)*(.4+.36*curr+.714*detailB),clamp(moss*(1.+1.2*wetRoot),0.,1.));
         diffuseColor.rgb=mix(diffuseColor.rgb,baseB*(1.-.286*wetRoot),.611);
         relief=mix(relief,.221*curr+.53*detailB+.281*curlB+.162*crinkle-.626*trough,.724);
       }
       diffuseColor.rgb*=.45+.55*smoothstep(.929,1.22+.34*curr,wbP.y);
      `:''}
      ${wall?`
       vec2 limeUV=wbP.xy+wbP.z*vec2(.836,.378);
       float dampRise=fb(limeUV*3.93);
       float trickles=vn(limeUV*vec2(25.,1.64));
       float wash=fb(limeUV*1.475);
       float baseLuma=dot(diffuseColor.rgb,vec3(.26,.62,.12));
       float limeMargin=1.-smoothstep(.06,.67,abs(wbP.y-1.752));
       float tide=(1.-smoothstep(.999,1.17+.47*dampRise+.073*trickles,wbP.y));
       float salts=smoothstep(.728,.86,.619*trickles+.381*dampRise);
       float spall=fb(limeUV*15.93);
       diffuseColor.rgb*=mix(vec3(1.059,1.077,1.121),vec3(.48,.531,.384),tide*(.63+.365*spall));
       diffuseColor.rgb*=1.-.24*salts*smoothstep(2.248,3.905,wbP.y);
       float limewash=smoothstep(.246,.867,.542*wash+.458*spall);
       float aging=smoothstep(.58,.8,.682*wash+.223*spall+.189*trickles);
       diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.27,1.224,1.067),limewash*.77);
       diffuseColor.rgb*=1.-.338*wbWear*aging;
       // The sheltered fields retain a colder, less stained top coat.
       float limeVeil=(1.-.68*tide)*(.325+.496*wash+.279*limewash);
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.111,1.274,1.413),limeVeil);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.879,.822,.764)*min(.504,baseLuma+.062),.126*limeMargin);
      `:''}
      ${ceramic?`
       vec2 clayPoint=wbLocal.xy+wbLocal.z*vec2(.823,-.646);
       float granule=mix(.5,vn(clayPoint*1538.),1.-smoothstep(.00055,.0016,length(fwidth(clayPoint))));
       float inclusion=vn(clayPoint*465.);
       float strata=clamp(.46+.489*sin(wbLocal.y*1191.+.51*sin(123.*clayPoint.x))*(1.-smoothstep(.333,2.45,fwidth(wbLocal.y)*1191.)),0.,1.);
       float grain=(inclusion-.5)*.129+(granule-.5)*.21+(strata-.5)*.034;
       float pigment=fb(clayPoint*84.);
       diffuseColor.rgb*=vec3(.963,.979,1.018)*(.92+.178*pigment+grain*${clay?'1.4':'.49'});
       diffuseColor.rgb*=1.-smoothstep(.838,.997,inclusion)*${clay?'.296':'.086'};
       diffuseColor.rgb+=vec3(.107,.096,.057)*smoothstep(.88,.989,granule)*${clay?'1.':'.16'};
      `:''}
      ${porcelain?`
       // Pigment collects near the foot, where the glaze is thicker,
       // and draws away from the convex edge of the fired body.
       vec3 wheelP=wbPorcelain.xyz;
       float footR=max(.001,wbPorcelain.w);
       float fired=step(.01,footR);
       float throwY=wheelP.y/footR;
       float bottom=fired*(1.-smoothstep(.137,.318,throwY));
       float glazeLip=fired*smoothstep(.759,.907,throwY);
       vec2 scroll=wheelP.xy+vec2(.357,.781)*wheelP.z;
       float stainA=vn(87.1*scroll+vec2(.714,.496));
       float poolGlaze=fired*(1.-smoothstep(.026,.176,abs(throwY-.224-.023*(stainA-.5))));
       float turnP=3358.*wheelP.y+.793*sin(238.*wheelP.y)+.478*stainA;
       float wheelRib=(1.-smoothstep(.483,3.119,fwidth(turnP)))*sin(turnP);
       vec2 sporeK=scroll*534.;
       float grainK=vn(sporeK+.226*stainA);
       float hairK=vn(scroll*1285.+.39*stainA);
       float feldspar=smoothstep(.781,.954,.813*grainK+.187*hairK)*(1.-smoothstep(.41,1.36,length(fwidth(sporeK))));
       float kilnTone=clamp(.457+.427*(stainA-.5)+.291*poolGlaze-.284*glazeLip+.096*wheelRib,.0,1.);
       vec3 spinP=mix(vec3(1.112,1.098,1.06),vec3(.782,.954,.895),kilnTone);
       diffuseColor.rgb*=mix(vec3(1.),spinP*(1.-.297*feldspar),fired);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.783,.654,.477),bottom*(1.-smoothstep(.043,.055,throwY)));
       diffuseColor.rgb*=1.-.16*poolGlaze;
       float enamelP=fired*(.0000022*wheelRib+.000009*stainA+.0000037*grainK-.000004*feldspar);
      `:''}
      ${vessel?`
       // Measured on the body before static batching. Preserve the grain
       // across the longitudinal join and a faint wheel mark under the rim.
       vec2 wheelDir=wbWheel.xy;
       float lengthJ=wbWheel.z,bodyJ=wbWheel.w;
       vec2 rollJ=wbP.xz+vec2(.468,.863)*wbP.y;
       float dustJ=vn(rollJ*148.);
       float ageJ=fb(rollJ*24.);
       float spotJ=vn(wheelDir*417.+wbP.y*184.4);
       float fibreJ=vn(vec2(rollJ.x*41.+wheelDir.y*157.,wbP.y*569.));
       float traceJ=vn(vec2(wbP.x*.628+wbP.z,wbP.y)*vec2(27.,472.43));
       float spinJ=wbP.y*2951.+2.217*dustJ+.867*ageJ;
       float groovesJ=cos(spinJ)*(1.-smoothstep(.4,3.32,fwidth(spinJ)));
       float glazingJ=${clay?'.102':stone?'.493':'1.'};
       float lusterJ=.728+.262*ageJ-.134*dustJ+.146*traceJ;
       float wornJ=smoothstep(.391,.738,.388*dustJ+.318*spotJ+.301*traceJ+.069*ageJ);
       float speckJ=smoothstep(.766,.892,spotJ*.682+traceJ*.135+ageJ*.261);
       float lipJ=(1.-smoothstep(.0,.054,min(lengthJ,1.-lengthJ)))*bodyJ;
       float metalJ=smoothstep(.779,.957,.723*spotJ+.181*ageJ+.093*traceJ)*lipJ;
       float edgeJ=smoothstep(.91,.986,dustJ*.529+fibreJ*.553+.088*ageJ);
       float orbitJ=sin(dot(wheelDir,vec2(37.,-8.8))+.263);
       float layJ=lengthJ+.0016*orbitJ+.0011*(dustJ-.5);
       float rimJ=abs(layJ-.109);
       float widthJ=.00094+.0011*traceJ;
       float boundJ=fwidth(layJ);
       float strokeJ=(1.-smoothstep(widthJ,widthJ+.0023+.314*boundJ,rimJ))+.52*(1.-smoothstep(.0,.0024+.391*boundJ,abs(rimJ-.0131)));
       strokeJ*=bodyJ*(1.-smoothstep(.0032,.024,boundJ))*(1.-.8*edgeJ);
       float brassJ=clamp(strokeJ*(.57+.374*ageJ)*(.81-.72*speckJ)+metalJ*.527,.0,.884);
       diffuseColor.rgb*=.879+.176*ageJ+.083*(traceJ-.5)+.18*(fibreJ-.5)+.026*groovesJ;
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.207,.059,.008)*(.649+.433*ageJ),.11*speckJ+.173*lipJ*wornJ);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.488,.218,.052)*(.677+.339*dustJ),brassJ);
       diffuseColor.rgb+=vec3(.193,.102,.032)*(edgeJ*.19+.017*spotJ);
       float napJ=(.000013*groovesJ+.000013*traceJ+.000096*ageJ+.000014*wornJ-.000019*speckJ+.000023*brassJ)*(.884+.421*(1.-glazingJ));
      `:''}
      ${tea?`
       vec2 teaUV=(wbTea-.5)*2.068;
       float edgeLength=length(teaUV);
       float film=vn(teaUV*8.);
       // Refract the sightline onto the actual inner profile. Approximate
       // the return path along the vertical. The absorption coefficients
       // below are artist-set, not measurements of a particular infusion.
       vec3 localTea=(wbP-wbCup)/.062;
       bool pouring=length(localTea)<1.42;
       vec3 startTea=pouring?localTea:vec3(teaUV.x*.895,.696,teaUV.y*.895);
       vec3 teaView=normalize(cameraPosition-wbP);
       #ifdef FLAT_SHADED
         vec3 teaNormal=normalize(cross(dFdx(wbP),dFdy(wbP)));
       #else
         vec3 teaNormal=inverseTransformDirection(normalize(vNormal),viewMatrix);
       #endif
       if(dot(teaNormal,teaView)<0.)teaNormal=-teaNormal;
       vec3 pathTea=refract(-teaView,teaNormal,.751);
       float nearTea=.0,farTea=1.63;
       for(int k=0;k<10;k++){
          float d=(nearTea+farTea)*.5;
          vec3 q=startTea+d*pathTea;
          float extent=q.y<.271?.1+.493*(q.y-.153)/.118:
              q.y<.47?.593+.227*(q.y-.271)/.199:
              q.y<.79?.82+.102*(q.y-.47)/.32:.922+.012*(q.y-.79)/.129;
          if(q.y>=.153&&length(q.xz)<extent)nearTea=d;
          else farTea=d;
       }
       float inFluid=farTea*(1.+clamp(-pathTea.y,.0,1.));
       vec3 pathTint=exp(-inFluid*vec3(2.006,3.18,6.37));
       float steep=1.-smoothstep(.879,1.,edgeLength);
       vec3 liquor=mix(vec3(.354,.419,.173),vec3(.413,.475,.228),steep);
       float dust=1.-smoothstep(.003,.019,length(fwidth(teaUV)));
       float flecks=vn(teaUV*102.7);
       float husk=.34*smoothstep(.817,.958,flecks)*dust*(.241+.759*edgeLength);
       diffuseColor.rgb*=liquor+pathTint*vec3(3.16,6.764,8.017);
       diffuseColor.rgb*=(.927+.131*film-.294*husk)*(1.-.381*smoothstep(.947,1.,edgeLength));
      `:''}
      ${skin?`
       vec3 sideP=vec3(abs(wbLocal.x),wbLocal.yz);
       float mask=smoothstep(1.397,1.424,wbLocal.y)*smoothstep(.046,.122,wbLocal.z);
       float upperLid=1.-smoothstep(.09,1.,length((sideP.xy-vec2(.031,1.526))*vec2(36.,66.)));
       float socket=1.-smoothstep(.18,1.,length((sideP.xy-vec2(.031,1.519))*vec2(34.,49.)));
       float flush=1.-smoothstep(.08,1.,length((sideP.xy-vec2(.043,1.49))*vec2(32.,39.)));
       // Neutral-mesh vermilion border and aperture, in metres, sampled
        // across the centre, at x=9 mm and at x=18 mm. Keep the cleft with
        // the mouth as the corners rise. Dye falls off before the philtrum.
        float mouthSpan=clamp(sideP.x/.0222,0.,1.);
        float padY=.00062*exp(-pow(abs(sideP.x-.00647)*241.3,2.))-.000632*exp(-pow(sideP.x*283.1,2.));
        float seamY=1.44909+.00212*mouthSpan*mouthSpan+padY+.00034*sin(wbLocal.x*201.);
        float archY=.0011*exp(-pow(abs(sideP.x-.006)*219.,2.));
        float edgeY=mix(.00924,.0111+archY,smoothstep(-.001,.001,wbLocal.y-seamY));
        float lips=(1.-smoothstep(.65,1.147,length(vec2(mouthSpan,(wbLocal.y-seamY)/edgeY))))
                    *smoothstep(1.434,1.441,wbLocal.y);
       float nose=1.-smoothstep(.17,1.,length((sideP.xy-vec2(.003,1.481))*vec2(61.,83.)));
       // Parameterise around the head, including the jaw. The former
        // planar projection stretched on the cheek receding from camera.
        vec2 planeSkin=wbLocal.xy+wbLocal.z*vec2(.651,.152);
        vec2 relative=wbLocal.xz-vec2(0.,.056);
        float depthP=length(relative);
        vec2 headSheet=vec2(.083*atan(relative.x,relative.y+.000001),wbLocal.y+.222*(depthP-.084));
        // Continue around the sides of the neck, where a planar projection
        // collapses nearly to a line. Use a local chart for the pinna.
        vec2 neckRadial=wbLocal.xz-vec2(0.,.036);
        vec2 neckSheet=vec2(.054*atan(neckRadial.x,neckRadial.y+.000001),
                            wbLocal.y+.181*(length(neckRadial)-.064));
        vec2 earSheet=wbLocal.zy+abs(wbLocal.x)*vec2(.292,.31);
        bool onEar=sideP.x>.0615&&sideP.y>1.466&&sideP.y<1.536&&sideP.z<.063;
        vec2 poreUV=onEar?earSheet:mask>.01?headSheet:wbLocal.y>1.321?neckSheet:planeSkin;
       float resolved=1.-smoothstep(.00042,.0021,length(fwidth(poreUV)));
       vec2 spore=mat2(.912,.409,-.409,.912)*poreUV;
        // Keep these one-band fields separate from dependent and hand
        // marks. Each location is in the undeformed mesh chart.
        float browX=wbLocal.x+.0042;
        // Work along the arc of the cheek. Planar fields collapse
        // into long parallel streaks where the cheek turns to the ear.
        // No extra octaves, and the marks still deform with the face.
        bool roundFace=wbLocal.y>1.412&&wbLocal.z>.012;
        vec2 saltUV=roundFace?mat2(.91,-.414,.414,.91)*poreUV+vec2(.671,.128):
                           wbLocal.xy+wbLocal.z*vec2(.461,.274);
        vec2 skinPlane=roundFace?mat2(.824,.566,-.566,.824)*poreUV+vec2(.549,.192):
                           wbLocal.xy+wbLocal.z*vec2(.369,.197);
        vec2 plumes[14];
        plumes[0]=spore*1644.;
        plumes[1]=poreUV*352.+.17;
        plumes[2]=poreUV*714.;
        plumes[3]=poreUV*544.;
        plumes[4]=vec2(browX*73.+.16,wbLocal.y*203.);
        plumes[5]=saltUV*461.;
        plumes[6]=vec2(834.*wbLocal.x+141.*wbLocal.z,44.*wbLocal.y);
        plumes[7]=vec2((wbLocal.z+.207*wbLocal.y)*987.,wbLocal.y*55.);
        plumes[8]=headSheet*245.;
        plumes[9]=headSheet*387.;
        plumes[10]=headSheet*vec2(205.,145.)+vec2(1.8,.0);
        plumes[11]=(skinPlane+vec2(.477,.159))*1176.;
        plumes[12]=skinPlane*vec2(89.,59.)+vec2(2.674,19.321);
        plumes[13]=neckSheet*vec2(108.,273.);
        float samplesV[14];
        for(int n=0;n<wbSingles;n++) samplesV[n]=vn(plumes[n]);
        float dot1=samplesV[0];
        float dot2=vn(poreUV*2017.3+.137*dot1);
        float detail=mix(.5,.607*dot1+.393*dot2,resolved);
       float freckle=samplesV[1];
       float rail=smoothstep(.106,.14,wbLocal.z)*mask;
       float lower=(1.-smoothstep(1.443,1.477,wbLocal.y-.034*sideP.x))*(1.-lips)*mask;
       float stubble=lower*mix(.65,.86,smoothstep(.21,.72,detail));
       float damp=(nose+.57*flush+.45*upperLid+lips)*mask;
       float temple=smoothstep(.023,.065,sideP.x)*mask;
       float jaw=(1.-smoothstep(1.46,1.485,wbLocal.y))*smoothstep(1.401,1.438,wbLocal.y)*(1.-lips);
       float neck=1.-smoothstep(1.373,1.439,wbLocal.y);
       // Shadow the lower alar crease, the fold from the nose to the
       // mouth corner, and the edge of the lower eyelid over the cheek.
       float score=sideP.x-.0164-(1.477-sideP.y)*.446;
       float cr=1.-smoothstep(.00042,.00268,abs(score-.0012*freckle));
       float smile=cr*smoothstep(1.444,1.468,sideP.y)*(1.-smoothstep(1.475,1.487,sideP.y));
       float alar=1.-smoothstep(.018,1.,length((sideP.xy-vec2(.0094,1.4782))*vec2(137.,228.)));
       float slit=1.-smoothstep(.0,.91,length((sideP.xy-vec2(.0112,1.4779))*vec2(186.,496.)));
       float cheekLine=sideP.y-1.5112-9.*(sideP.x-.029)*(sideP.x-.029)+.00071*sin(183.*sideP.x);
       float edgeMask=smoothstep(.013,.023,sideP.x)*(1.-smoothstep(.036,.052,sideP.x));
       float trough=1.-smoothstep(.00016,.00145,abs(cheekLine));
       float under=(1.-smoothstep(.001,.0081,abs(cheekLine-.002)))*edgeMask;
       float lipGap=abs(sideP.y-seamY);
       float lineLip=(1.-smoothstep(.00013,.00101,lipGap))*(1.-smoothstep(.012,.024,sideP.x));
       float pores=1.-smoothstep(.141,.421,detail);
        // Isotropic, submillimetre pores at macro distances. Jitter the
        // sites in a locally warped chart, fade before they become points.
        vec2 cellP=spore*2013.21+vec2(.377*samplesV[2],.39*samplesV[3]);
        float aaP=max(length(dFdx(cellP)),length(dFdy(cellP)));
        vec2 tileP=floor(cellP);
        vec2 randP=vec2(hash12(tileP+12.719),hash12(tileP+5.317));
        vec2 centreP=fract(cellP)-.5-.556*(randP-.5);
        float widthP=hash12(tileP+31.459);
        float rp=length(centreP*vec2(1.12,.884));
        float nearPit=mask*(1.-lips)*(1.-smoothstep(.212,.785,aaP));
        float poreDisk=(1.-smoothstep(.017,.11+.061*widthP+.137*aaP,rp))*widthP;
        float oilRim=exp(-pow(18.*abs(rp-.129-.028*widthP),2.))*widthP;
        pores=mix(pores,.164*pores+1.16*poreDisk,nearPit);
        diffuseColor.rgb*=1.+nearPit*(.071*oilRim-.263*poreDisk);
       // Small interrupted folds over the frontalis. Work in the neutral
       // head mesh so the line is carried by the expression blend shapes.
       float browBreak=samplesV[4];
       float browSlant=.00179*sin(84.*browX-.46)+.12*browX*browX+.001061*(freckle-.5)+.00182*(browBreak-.5);
       float browFold=abs(wbLocal.y-1.5447-browSlant-.00069*cos(49.6*sideP.x));
       float browMask=(.18+.824*smoothstep(.247,.861,browBreak))*(1.-smoothstep(.011,.042,abs(browX)));
       float browWrinkle=(1.-smoothstep(.00008,.00078,browFold))*browMask;
       float foldMap=rail*(.737*smile+.9*alar+.241*edgeMask*trough+.332*lineLip+.193*browWrinkle);
       float browArc=wbLocal.y+.00097*(freckle-.5)-1.5528-.00177*sin(47.*wbLocal.x+.491)-.00063*freckle+.00079*browSlant*330.-.00212*(browBreak-.391);
       float forehead=(1.-smoothstep(.00018,.00097,abs(browArc)))*(1.-smoothstep(.019,.045,sideP.x));
       float fan=(sideP.y-1.5189-.000754*sin(213.*sideP.x));
       float tail=smoothstep(.041,.048,sideP.x)*(1.-smoothstep(.05,.061,sideP.x));
       float creaseA=1.-smoothstep(.00012,.00096,abs(fan+.216*(sideP.x-.047)));
       float creaseB=1.-smoothstep(.00012,.00092,abs(fan+.00331+.48*(sideP.x-.046)));
       float furrow=rail*(.19*forehead*browMask+.53*(creaseA+.7*creaseB)*tail);
       float upperLip=rail*smoothstep(1.46,1.465,sideP.y)*(1.-smoothstep(1.469,1.478,sideP.y))*(1.-smoothstep(.013,.021,sideP.x));
       float softBeard=pores*resolved*upperLip;
       float roughSkin=.557*detail+.523*freckle+foldMap*4.14+furrow*1.82+nearPit*(.276*poreDisk-.098*oilRim);
       // Local creases respect the sculpted socket and the underside
       // of the nose. A damp lower rim catches skylight in profile.
       // The back of the opening is wider. Roll towards the septum
       // near the tip, keeping the reflected light on the underside of
       // the alar cartilage. Positions refer to the neutral mesh.
       float underZ=(sideP.z-.14522)*218.;
       float underX=(sideP.x-.00896)*271.+.246*underZ-.084*sign(wbLocal.x);
       float dome=length(vec2(underX*(1.+.294*clamp(underZ,-1.,1.))+.104*underZ*underZ,
                   underZ+.127*underX+.043*sign(wbLocal.x)));
       float capRoof=smoothstep(1.4744,1.4784,sideP.y)*(1.-smoothstep(1.4842,1.4881,sideP.y));
       float hollow=(1.-smoothstep(.509,1.142,dome))*capRoof;
       float rolledWing=(1.-smoothstep(.081,.452,abs(dome-1.184)))*capRoof;
       float rimWet=(1.-smoothstep(.00015,.00074,abs(sideP.y-1.51636+.0003*(freckle-.5)-13.82*(sideP.x-.029)*(sideP.x-.029))))*rail*edgeMask;
       float lowerFold=(1.-smoothstep(.0001,.0012,abs(cheekLine+.00184+.23*max(.0,sideP.x-.032))))*rail*edgeMask;
       // The upper fold is broken near the medial canthus. Keep the
       // expression in the geometry: this is only submillimetre relief.
       float lidU=sideP.x-.03019;
       float lidD=sideP.y-1.52712+23.57*lidU*lidU-.093*lidU
               +.00064*sign(wbLocal.x)+.00013*sin(wbLocal.x*412.)-.000301*(freckle-.5);
       float padEye=clamp(.48*fwidth(lidD),.00007,.00076);
       float arcBand=rail*smoothstep(.0147,.026,sideP.x)*(1.-smoothstep(.0391,.0465,sideP.x));
       float foldLid=(1.-smoothstep(.00013-padEye,.00073+padEye,abs(lidD)))*arcBand;
       float lipLight=(1.-smoothstep(.00025,.00139+padEye,abs(lidD+.00094)))*arcBand;
       float socketArc=exp(-pow(abs(lidD+.00014)*336.0,2.))*arcBand;
       diffuseColor.rgb*=1.-.187*foldLid-.091*socketArc+.063*lipLight;
       float philtrum=(1.-smoothstep(.0001,.0041,sideP.x))*rail*smoothstep(1.461,1.465,sideP.y)*(1.-smoothstep(1.471,1.476,sideP.y));
       float redLine=1.-smoothstep(.00036,.0034,abs(sideP.y-seamY));
       float dry=pow(abs(sin(1742.*sideP.x+4.02*freckle+.64*detail)),3.)*redLine*lips;
       float crease=foldLid*.554-lipLight*.196+lowerFold*.136+philtrum*.224+dry*.153;
       damp+=.94*rimWet+.44*redLine*lips;
       roughSkin+=crease*5.51;
       diffuseColor.rgb*=1.-.219*crease;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.224,.136,.118),hollow);
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.056,.953,.927),rolledWing);
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.007,.949,.935),rail*edgeMask*(under*.5+rimWet+foldLid*.51));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.956,.755,.739),rail*redLine*(1.-smoothstep(.017,.023,sideP.x)));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.924,.922,.935),rail*edgeMask*under);
       float bridge=(1.-smoothstep(.0032,.0083,sideP.x))*(1.-smoothstep(.019,.029,abs(1.501-sideP.y)))*rail;
       damp+=.422*bridge;
       diffuseColor.rgb*=1.-.116*furrow-.132*softBeard;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.838,.862,.887),upperLip);
       float speck=samplesV[5];
       // Follow the smaller skin cells rather than joining distant
       // freckles when adjacent corners of the noise grid are all dark.
       float stipple=smoothstep(.784,.923,.544*speck+.239*freckle+.217*samplesV[3]);
       diffuseColor.rgb*=1.-.157*stipple*mask*resolved;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.94,.944,.952),under*rail);
       diffuseColor.rgb*=1.-min(.57,rail*(.178*smile+.293*alar+.394*slit+.055*edgeMask*trough+.143*lineLip+.041*browWrinkle));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.71,.792,.854),.51*jaw*mask);
       float beard=jaw*mask*smoothstep(.003,.019,abs(sideP.y-1.456)+sideP.x*.41);
       diffuseColor.rgb*=1.-(.132*pores*beard+.027*pores*rail)*resolved;
       // These six four-band fields depend on neutral coordinates only.
       // Evaluate a single field kernel, retaining every frequency and seed.
       vec2 fields[6];
       fields[0]=roundFace?(mat2(.622,-.783,.783,.622)*poreUV+vec2(.024,.061))*167.:
                             (sideP.xy+wbLocal.z*vec2(.703,.259))*142.;
       fields[1]=skinPlane*179.;
       fields[2]=roundFace?(headSheet+vec2(.263,.814))*116.:
                             (wbLocal.xy+wbLocal.z*vec2(.106,.473))*132.;
       fields[3]=sideP.xy*481.;
       fields[4]=wbLocal.xy*132.;
       fields[5]=roundFace?(mat2(.961,.278,-.278,.961)*poreUV+vec2(.547,.824))*vec2(72.,67.):
                           wbLocal.xy*vec2(44.,62.)+vec2(.351,.622)*wbLocal.z*65.;
       float tones[6];
       for(int q=0;q<wbSpots;q++)tones[q]=fb(fields[q]);
       float age=tones[0];
       // Separate broad pigmentation from isolated, rounded freckles.
       // Jitter the coordinates in mm instead of thresholding an entire
       // noise octave, which can form dark ridges across the zygoma.
       vec2 melUV=mat2(.948,-.318,.318,.948)*poreUV*216.37;
       melUV+=.18*vec2(samplesV[8],samplesV[9]);
       float melScale=max(length(dFdx(melUV)),length(dFdy(melUV)));
       vec2 melCell=floor(melUV);
       float melA=hash12(melCell+16.12);
       float melB=hash12(melCell+7.15);
       vec2 melShift=fract(melUV)-.5-.536*(vec2(melA,melB)-.5);
       float melDark=hash12(melCell+34.61);
       float melRadius=length(melShift*vec2(1.073,.932));
       float melSpot=(1.-smoothstep(.013,.073+.145*melA+melScale*.52,melRadius))
          *smoothstep(.658,.945,melDark)*(1.-smoothstep(.114,.36,melScale));
       float melanin=temple*(.044*smoothstep(.554,.901,age)+melSpot*(.076+.224*age));
       diffuseColor.rgb*=1.-vec3(.799,1.,1.18)*melanin;
       diffuseColor.rgb*=1.-.231*neck*smoothstep(1.352,1.401,wbLocal.y);
       float hairline=smoothstep(1.54,1.594,wbLocal.y+.022*smoothstep(.033,.078,sideP.x));
       diffuseColor.rgb*=vec3(.681,.677,.656)*(.922+.092*freckle+.056*detail);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.883,.868,.916),clamp((socket+upperLid*.54)*rail,0.,1.));
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.016,.883,.831),min(1.,flush*.721+nose+lips)*mask);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.718,.744,.807),stubble);
       // Register the short undergrowth on the same hairline as the
       // sculpted locks. Avoid spreading the first dark row onto bare skin.
       float curlX=wbLocal.x;
       float roots=1.5677+.0033*pow(abs(sin(41.*curlX+.391)),2.)+.00117*sin(149.*curlX-.468)
          -.016*smoothstep(.044,.061,sideP.x)+.00074*sin(221.*curlX)+.0017*sin(78.*curlX-.51);
       float scalp=smoothstep(.074,.108,wbLocal.z)*(1.-smoothstep(.055,.066,sideP.x));
       float partBend=mix(-.25,.264+.211*sin(79.*curlX),smoothstep(-.037,-.024,curlX));
       float tuftX=wbLocal.x-partBend*(wbLocal.y-1.563)+.000366*(age-.5);
       float stem=vn(vec2(tuftX*2131.,wbLocal.y*343.1));
       float birthY=wbLocal.y-roots+.00151*(detail-.5)+.00336*(stem-.5)+.00373*(age-.5);
       float shortHair=smoothstep(-.0016,.0062,birthY);
       float buds=smoothstep(-.0054,.004,birthY)*(1.-shortHair);
       float fadeRoot=.634*(1.-smoothstep(.00018,.00076,fwidth(tuftX)));
       float rootsTone=(.281+fadeRoot*smoothstep(.482,.89,stem))*buds*scalp;
       diffuseColor.rgb*=mix(1.-.37*hairline-.682*rootsTone,.019+.035*detail,shortHair*scalp);
       float grainBack=samplesV[6];
       float neckHair=1.456-.0042*sin(wbLocal.x*99.+.2)+.0047*smoothstep(.014,.041,sideP.x)+.0033*(grainBack-.5);
       float napeCut=smoothstep(neckHair-.0111,neckHair+.0074,wbLocal.y);
       napeCut*=1.-smoothstep(.006,.038,wbLocal.z);
       napeCut*=1.-smoothstep(.046,.057,sideP.x);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.063,.072,.078)*(.687+.721*grainBack),napeCut);
       float sideLine=1.496+.045*smoothstep(.077,.099,wbLocal.z)+.026*smoothstep(.08,.116,wbLocal.z);
       float temples=smoothstep(.055,.069,wbLocal.z)*(1.-smoothstep(.088,.112,wbLocal.z))*smoothstep(.052,.067,sideP.x);
       float faded=smoothstep(sideLine-.005,sideLine+.021,wbLocal.y+.0093*(detail-.5));
       float stalk=samplesV[7];
       diffuseColor.rgb*=mix(1.,.22+.376*stalk,temples*faded*(.53+.47*detail));
       diffuseColor.rgb*=1.-.11*mask*smoothstep(.76,.98,freckle);
       // Rest-frame follicle directions, shorter around the upper lip.
       float nearFace=1.-smoothstep(.00077,.00224,length(fwidth(wbLocal)));
       float jowl=sideP.y-(1.434+.398*sideP.x+.0031*sin(71.*sideP.x+.11));
       float sideburnLine=smoothstep(.049,.062,sideP.x)*(1.-smoothstep(1.489,1.517,sideP.y));
       float jawShade=max(sideburnLine,1.-smoothstep(-.004,.014,jowl));
       float bowCurve=1.465+.0021*cos(138.*sideP.x)-.135*sideP.x;
       float moustache=(1.-smoothstep(.002,.0067,abs(sideP.y-bowCurve)))*
          smoothstep(.0004,.0049,sideP.x)*(1.-smoothstep(.014,.023,sideP.x));
       float chinPatch=(1.-smoothstep(.003,.009,abs(sideP.y-1.442)))*(1.-smoothstep(.009,.016,sideP.x));
       float hairZone=clamp(jawShade+.726*chinPatch+1.203*moustache,0.,1.)*(1.-.96*lips)*smoothstep(1.39,1.438,sideP.y)*mask;
       float toneNoise=tones[1];
       vec2 growth=vec2(sideP.x-.337*sideP.y+wbLocal.z*.16,sideP.y+.211*wbLocal.z);
       float strands=vn(growth*vec2(1542.,642.)+.61*toneNoise);
       // Short tapered stubble rooted in the neutral pose. Work on the
        // two sides of the jaw in different charts, with irregular growth,
        // then transition to unresolved pigment within a single pixel.
        vec2 follicle=headSheet*vec2(893.,812.);
        follicle.x+=.137*follicle.y+.439*samplesV[8];
        follicle.y+=.404*samplesV[9];
        vec2 rootCell=floor(follicle);
        float seedA=hash12(rootCell+13.319);
        float seedB=hash12(rootCell+29.37);
        float seedC=hash12(rootCell+75.21);
        float seedD=hash12(rootCell+191.63);
        vec2 root=fract(follicle)-.5-vec2(.63,.431)*(vec2(seedA,seedB)-.5);
        vec2 lean=vec2((.19-.31*moustache)*sign(wbLocal.x)+.93*(seedC-.5),-1.);
        float whiskerHalf=.041+.192*seedD;
        float localHairT=dot(lean,root)/dot(lean,lean);
        float tAlong=clamp(localHairT,-whiskerHalf,whiskerHalf);
        float taper=1.-smoothstep(-whiskerHalf,whiskerHalf,tAlong);
        float shaft=length(root-lean*tAlong);
        float wHair=.022+.023*taper;
        float hairFoot=max(length(dFdx(follicle)),length(dFdy(follicle)));
        float widthHair=max(.018,.407*hairFoot);
        float single=(1.-smoothstep(wHair-widthHair,wHair+widthHair,shaft))*min(1.,wHair/widthHair);
        float resolvedHair=(1.-smoothstep(.23,.929,hairFoot))*smoothstep(.012,.093,sideP.z);
        // Density changes gradually between hair groups. Keep the scattered
        // microfibres from lining up as dots at oblique angles.
        float islands=samplesV[10];
        float hairMix=resolvedHair*hairZone*(.19+.67*seedC)*smoothstep(.09,.72,islands+.253*seedD);
        float rootShade=1.-smoothstep(.012,.153,length(root+lean*whiskerHalf));
        roughSkin+=hairMix*(.482*rootShade-.457*single);
        diffuseColor.rgb*=1.-hairMix*(.762*single+.201*rootShade);
        float depthOfHair=hairZone*(.103+.139*toneNoise+.066*(islands-.5)+(.127-.096*resolvedHair)*smoothstep(.54,.839,strands)*nearFace);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.066,.12,.169),depthOfHair);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.414,.396,.365),.112*nearFace*hairZone*smoothstep(.908,.998,strands));
       float ledgeLip=1.-smoothstep(.001,.0066,abs(sideP.y-seamY));
       float lipBow=smoothstep(.007,.013,sideP.x)*(1.-smoothstep(.019,.028,sideP.x));
       vec2 foldUV=vec2(1000.*(wbLocal.x-.098*(sideP.y-1.451)),(sideP.y-seamY)*1000.);
        float ridges=fb(foldUV*vec2(1.52,.253)+.372*vn(foldUV*.51));
        float corneum=vn(foldUV*vec2(3.475,.739)+.756*ridges);
        float lipClose=1.-smoothstep(.103,.611,length(fwidth(foldUV)));
        float peakLip=smoothstep(.573,.792,ridges);
        float sipCrack=1.-smoothstep(.219,.362,ridges);
        // Short discontinuous lip furrows. The first row follows the
        // changing contour, with smaller channels merging at the peaks.
        float pucker=vn(foldUV*vec2(.239,.176)+vec2(18.4,31.6));
        vec2 lipGrain=foldUV*vec2(.791,.137)+vec2(.48*pucker+.149*ridges,.367*pucker);
        float broke=1.-smoothstep(.138,.411,vn(lipGrain));
        float confluence=.83-1.18*smoothstep(.174,.691,vn(1.746*lipGrain+vec2(4.31,.614)));
        float fissures=(.25+.67*corneum-1.37*broke-.696*confluence)*lipClose;
        float scaleLip=lips*rail*lipClose;
        roughSkin+=scaleLip*(.697*sipCrack-.394*peakLip-.725*(corneum-.5));
        diffuseColor.rgb*=1.+scaleLip*(.137*peakLip-.193*sipCrack+.114*(corneum-.5));
        damp+=scaleLip*(.094+.241*peakLip-.289*sipCrack);
       float lipHue=rail*max(lips,.569*ledgeLip*lipBow);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.882,1.066,1.116)*(.991+.063*nearFace*fissures),lipHue);
       float canal=1.-smoothstep(.0001,.00118,abs(sideP.y-seamY));
       diffuseColor.rgb*=1.-.166*canal*lips*nearFace;
       float cornerSpot=1.-smoothstep(.11,1.,length((sideP.xy-vec2(.0217,1.4508))*vec2(267.,401.)));
       diffuseColor.rgb*=1.-.238*cornerSpot*rail;
       float underNose=1.-smoothstep(.05,1.,length((sideP.xy-vec2(.0102,1.4772))*vec2(101.,158.)));
       diffuseColor.rgb*=1.-.211*underNose*rail;
       float cheekMap=rail*(1.-smoothstep(.06,1.,length((sideP.xy-vec2(.0364,1.496))*vec2(33.4,37.3))));
       float cheekPores=samplesV[11];
       float pitting=1.-smoothstep(.113,.336,cheekPores);
       float redness=tones[2];
       float rose=cheekMap*redness+nose*mask*.52;
       float warmth=clamp(rose*.526+flush*freckle*.371*mask,.0,1.);
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.062,.752,.706),warmth);
       diffuseColor.rgb*=1.-(.089*cheekMap+.122*mask*nose)*pitting*nearFace;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.807,.528,.374),.825*smoothstep(.831,.943,toneNoise)*rail);
       float alarEdge=smoothstep(.004,.016,sideP.x)*(1.-smoothstep(.018,.034,sideP.x));
       float mouthLine=abs(score+.0026-.00127*toneNoise);
       float cheekCrease=rail*(1.-smoothstep(.00032,.00287,mouthLine))*alarEdge*smoothstep(1.446,1.452,sideP.y)*(1.-smoothstep(1.475,1.48,sideP.y));
       float upper=rail*edgeMask*smoothstep(1.522,1.524,sideP.y)*(1.-smoothstep(1.5275,1.53,sideP.y));
       float fold1=1.-smoothstep(.00012,.0013,abs(cheekLine-.00362+.126*(sideP.x-.031)-.0007*toneNoise));
       float ageMark=(.42*cheekCrease+.48*smile)*smoothstep(1.452,1.471,sideP.y)*(1.-smoothstep(1.475,1.48,sideP.y));
       float canthus=1.-smoothstep(.18,1.,length((sideP.xy-vec2(.0435,1.5213))*vec2(117.,278.)));
       float earBand=smoothstep(.066,.079,sideP.x)*(1.-smoothstep(.08,.116,sideP.z))*smoothstep(1.45,1.489,sideP.y)*(1.-smoothstep(1.534,1.564,sideP.y));
       float cartilage=earBand*(1.-smoothstep(.029,.068,abs(sideP.z-.049)));
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.051,.821,.749),cartilage*.68);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.926,.743,.698),.372*upper+.428*canthus*mask);
       float eyeBag=fold1*rail*edgeMask*(.418+.669*toneNoise);
       // Two tarsal zones at the measured lash curves. Work in mm in
       // the rest pose so folds and blotches travel with the skin.
       float arcX=1000.*sideP.x-30.3;
       float arcY=(sideP.y-1.5)*1000.;
       float wing=max(arcX,0.),tearX=max(-arcX,0.);
       float lidCurve=24.757+.057*arcX-.01849*arcX*arcX-.009*tearX*tearX;
       float arcLow=17.245+.00301*tearX*tearX+.0231*wing*wing;
       float activeRim=rail*(1.-smoothstep(9.37,14.69,abs(arcX)));
       float upperArc=arcY-lidCurve;
       float lowerArcY=arcY-arcLow;
       float epicanthic=upperArc-2.31-.059*arcX+.451*tones[3];
       float breakFold=(1.-smoothstep(.214,1.,abs(epicanthic)))*activeRim*(.31+.493*smoothstep(-9.,5.,arcX));
       float redRim=(1.-smoothstep(.24,1.512,abs(lowerArcY-.13)))*activeRim;
       // The lower tear strip is broken by the lid texture. Keep
       // that variation attached to the rest mesh as the eye turns.
       float rimGaps=smoothstep(.28,.74,.41*freckle+.39*cheekPores+.2*detail);
       float wetMargin=(1.-smoothstep(.093,.532,abs(lowerArcY-.243+.296*(freckle-.5))))*activeRim*nearFace*(.117+.773*rimGaps);
       float rootLash=(1.-smoothstep(.164,.991,abs(upperArc-.252)))*activeRim;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.918,.617,.539),.289*redRim);
       diffuseColor.rgb*=1.-.381*rootLash-.239*breakFold;
       roughSkin+=nearFace*(2.387*breakFold+1.974*rootLash);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.831,.813,.833),min(1.,eyeBag*.316+under*.271*rail+ageMark));
       float crow=furrow*(.511+.867*freckle)+eyeBag*.567;
       float creases=rail*(1.-smoothstep(.000081,.00069,abs(browFold-.00463-.0011*toneNoise)))*browMask;
       diffuseColor.rgb*=1.-nearFace*(.057*creases+.084*crow);
       roughSkin+=nearFace*(.511*cheekPores+.324*pitting*cheekMap+2.934*crow+.613*creases-.714*ageMark+.546*strands*hairZone+.173*lipHue*fissures);
       // Sebum follows the narrow nose ridge and lower rim. Keep
       // the cheek and the broad vermilion out of the same specular band.
       float cheekOil=cheekMap*(.213+.318*freckle+.16*redness);
       damp=clamp(.476*damp+.198*cheekOil+.117*cheekPores*mask+.112*bridge+.21*rimWet,.0,1.);
       float malar=length((sideP.xy-vec2(.0384,1.503))*vec2(35.,87.));
       float planeBreak=length((sideP.xy-vec2(.047,1.474))*vec2(49.,41.));
       float lowerTear=abs(cheekLine+.002-.23*max(0.,.022-sideP.x));
       float lowerArc=(1.-smoothstep(.00047,.0042,lowerTear))*rail*edgeMask;
       float rollMalar=rail*(1.-smoothstep(.17,1.38,malar));
       float shadowMalar=mask*(1.-smoothstep(.19,1.54,planeBreak));
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.091,.946,.911),rollMalar*(.6+.38*toneNoise));
       diffuseColor.rgb*=1.-.153*shadowMalar-.041*lowerArc-.021*eyeBag;
       diffuseColor.rgb*=mix(vec3(1.),vec3( .896,.884,.877),rail*socket*(.86+.14*age));
       // Separate the short medial crease from the malar volume. Both
       // remain registered to the rest surface, including during head turns.
       float rSun=sideP.x-.0291;
       float orbLine=sideP.y-1.5129-(11.83*rSun+.039)*rSun-.00083*toneNoise;
       float orbitTone=rail*(1.-smoothstep(.012,.0187,abs(rSun)))*exp(-pow(abs(orbLine-.0023)*96.,2.));
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.176,1.118,1.092),orbitTone*(.53+.302*age));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.897,.975,1.013),.38*rail+.124*lipHue);
       ${portrait?`
       // Creases become shorter towards the ear and taper near the eyes.
       // Age and beard density belong to this individual in the project.
       float yrs=wbCharacter.x,beardDepth=wbCharacter.y;
       float laugh=abs(cheekLine+.00256-.0008*tones[4]);
       float weathered=rail*yrs;
       float crows=(1.-smoothstep(.00019,.00135,laugh))*edgeMask;
       float furrows=furrow+1.04*foldMap+.646*crows;
       float sideburn=smoothstep(.038,.056,sideP.x)*smoothstep(1.438,1.473,sideP.y)*(1.-smoothstep(1.479,1.502,sideP.y+.0017*freckle));
       float line=sideP.y-1.4436-.616*max(.0,sideP.x-.013)-.0041*(freckle-.5);
       float whorl=smoothstep(.002,.009,abs(sideP.y-1.4541)+.35*max(.0,sideP.x-.013));
       float chinHair=whorl*(1.-smoothstep(-.002,.012,line))*(1.-lips);
       float muzzle=smoothstep(1.458,1.464,sideP.y)*(1.-smoothstep(1.466,1.474,sideP.y+.32*sideP.x))*(1.-smoothstep(.014,.027,sideP.x));
       float chin=clamp(max(chinHair,sideburn)+muzzle,0.,1.)*mask*beardDepth;
       // Resolve separate silver whiskers only inside their projected footprint.
       // The filtered component estimates the silver-weighted mean after
       // shaving, varying over clumps and along the sides of the jaw.
       vec2 fibreUV=vec2(poreUV.x-.21*sideP.y,poreUV.y)*vec2(1764.,607.);
       float footprint=max(length(dFdx(fibreUV)),length(dFdy(fibreUV)));
       float sharpFibre=1.-smoothstep(.42,1.42,footprint);
       float rawFibre=vn(fibreUV);
       float bristle=mix(.5,rawFibre,sharpFibre);
       float fringe=samplesV[12];
       // Cross the glabella with two short irregular furrows, then break
       // the bridge into small sun-exposed areas under the hat brim.
       float lived=smoothstep(.32,.87,yrs)*mask;
       float wind=sideP.x+(.31*freckle+.71*toneNoise-.49)*.00183;
       float archDist=(wind-.00513-.251*(sideP.y-1.536)+.000612*sign(wbLocal.x)+.00136*(browBreak-.5));
       float etch=1.-smoothstep(.00014,.00143,abs(archDist));
       float pleat=smoothstep(1.526,1.537,sideP.y)*(1.-smoothstep(1.538,1.549,sideP.y));
       float tracks=lived*pleat*etch*(.37+.68*browBreak)*smoothstep(.083,.126,wbLocal.z);
       float baked=smoothstep(.031,.046,sideP.x)*(1.-smoothstep(.055,.071,sideP.x))
            *smoothstep(1.472,1.499,sideP.y)*(1.-smoothstep(1.51,1.529,sideP.y));
       float dots=smoothstep(.687,.813,.69*fringe+.31*freckle);
       float tanPatch=lived*baked*(.079+.734*dots+.328*smoothstep(.649,.838,toneNoise));
       diffuseColor.rgb*=1.-tracks*vec3(.264,.331,.371)-tanPatch*vec3(.305,.448,.479);
       diffuseColor.rgb*=1.-lived*min(1.,.36*furrow+.103*edgeMask*trough+.124*browWrinkle+.147*forehead*(.126+.883*smoothstep(.131,.714,browBreak)));
       roughSkin+=1.66*tracks+.44*tanPatch;
       float saltBed=.145+.143*(fringe-.5);
       float fleckMask=smoothstep(.697,.796,rawFibre)*(.71+.29*freckle);
       float salt=mix(saltBed,fleckMask,sharpFibre);
       float shave=.586+.234*(freckle-.5)*nearFace+.352*(bristle-.5)+.221*(fringe-.5);
       diffuseColor.rgb*=1.-.412*weathered*min(1.,furrows);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.849,.781,.766),weathered*(flush+.55*socket));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.015,.014)+salt*vec3(.173,.157,.132),chin*shave);
       roughSkin+=.844*yrs*furrows+.88*chin*bristle;
       `:''}
       // A soft return from the doorway lies under the brow. Let the
       // transition vary near each inner canthus, away from the tear line.
       float eyeInner=smoothstep(1.499,1.518,sideP.y)*(1.-smoothstep(1.518,1.531,sideP.y))*rail*edgeMask;
       float waterRim=rimWet*(.29+.73*toneNoise)*(.334+.639*rimGaps);
       float lowerLid=exp(-pow(167.*abs(cheekLine-.00314),2.))*edgeMask*rail;
       // Eyebrow colour lives on the skin. The projecting
       // guard hairs retain their own thickness and resting curves.
       float sx=sign(wbLocal.x),bx=sideP.x;
       float bt=clamp((bx-.0108-.00043*sx)/.0383,.0,1.);
       float seat=1.5307+.00326*sin(bt*3.28)-.00029*sx-.00145*bt+.00044*sin(213.*bx+.86*sx);
       float yb=(sideP.y-seat+.00024-.00148*(1.-bt)+.000213*sx)*1000.;
       float browZone=rail*smoothstep(.0058,.0191,bx)*(1.-smoothstep(.039,.054,bx));
       float strokeY=yb+1.296*(freckle-.45)+.85*(detail-.5);
       float shadeB=exp(-pow(abs(strokeY)/max(1.,2.947-1.35*bt),2.));
       float hairsB=vn(vec2(664.*bx+.276*yb*(2.*bt-.94),158.*sideP.y));
       float fleeceB=shadeB*browZone*clamp(.459+.18*hairsB+.171*(toneNoise-.53),0.,1.);
       float socketB=browZone*exp(-pow(abs(yb+1.6)*.149,2.));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.356,.332,.301),fleeceB);
       diffuseColor.rgb*=1.-.109*socketB;
       damp*=1.-.7*socketB;
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.026,1.131,1.164),socket*rail);
       diffuseColor.rgb*=1.+.178*eyeInner;
       float medialArc=orbLine-.00041*freckle+.00022*sx-.000497*sin(263.*bx+sx);
       float underMedial=(1.-smoothstep(.00003,.00092,abs(medialArc+.00041)))*(1.-smoothstep(.027,.039,bx));
       float tailMedial=(1.-smoothstep(.00012,.00078,abs(orbLine+.00306+.184*rSun-.00064*toneNoise)))*smoothstep(.023,.035,bx);
       float outerBend=abs(fan+.0042+.301*(sideP.x-.05));
       float outerFine=(1.-smoothstep(.00008,.00078,outerBend))*(.36+.68*age)*tail;
       float infra=rail*(.396*outerFine+.76*underMedial*edgeMask+.61*tailMedial*edgeMask);
       diffuseColor.rgb*=1.-.27*infra*nearFace;
       roughSkin+=2.5*infra*nearFace;
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.358,.192,.131),.052*lowerLid);
       float hueIsland=tones[5];
       float nearPore=1.-smoothstep(.00041,.00126,length(fwidth(sideP)));
       float templeSpot=smoothstep(.68,.91,hueIsland)*rail;
       float grains=smoothstep(.69,.967,detail)*smoothstep(.497,.796,freckle)*rail;
       diffuseColor.rgb*=mix(vec3(1.),vec3(.794,.523,.332),templeSpot*.287+grains*.586*nearPore);
       // The ear helix and the softer lobe scatter more than the cheek.
       float rimLobe=cartilage*(1.-smoothstep(1.469,1.488,sideP.y));
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.149,1.031,1.014),rimLobe);
       roughSkin+=.274*nearPore*(detail+freckle)*rail;
       // The skin changes thickness behind the ear and around the
       // sternomastoid. Tangent micro-folds disappear at normal distances.
       float nearNeck=smoothstep(1.365,1.39,wbLocal.y)*(1.-smoothstep(1.415,1.454,wbLocal.y));
       nearNeck*=smoothstep(.009,.05,wbLocal.z)*(1.-smoothstep(.077,.11,wbLocal.z));
       float flexNeck=wbLocal.y-1.773*wbLocal.x*wbLocal.x+.024*wbLocal.x
              +.00135*sin(100.*wbLocal.x+36.*wbLocal.z+.28)+.001664*sin(94.*wbLocal.z+.47);
       float nerve=samplesV[13];
       float dermNeck=flexNeck+.00061*(hueIsland-.5)+.00056*age+.00112*(nerve-.5);
       float tendon=wbLocal.z-.0647+.437*(wbLocal.y-1.393);
       float scm=exp(-pow(abs(tendon)*106.,2.))*smoothstep(.017,.045,sideP.x);
       float ringNeck=(1.-smoothstep(.00019,.00113,abs(dermNeck-1.4071)))*(.724+.264*toneNoise);
       ringNeck+=.61*(1.-smoothstep(.00014,.00122,abs(dermNeck-1.3933)));
       ringNeck*=nearNeck*(1.-.872*scm)*(.218+.56*smoothstep(.278,.792,nerve));
       float posterior=cartilage*(1.-smoothstep(.031,.038,wbLocal.z));
       // Thin areas of the pinna transmit more light than the concha.
       // Follow the rolled rim and the Y of the antihelix on the rest mesh.
       vec2 pinnaUV=1000.*(sideP.zy-vec2(.042,1.50));
       float earDetail=smoothstep(.062,.073,sideP.x)*smoothstep(1.466,1.479,sideP.y)
                      *(1.-smoothstep(1.526,1.534,sideP.y))*(1.-smoothstep(12.,23.,abs(pinnaUV.x)));
       vec2 polarEar=(pinnaUV+vec2(.637,.343)*(sideP.x-.073)*1000.)*4.38;
       float detailEar=1.-smoothstep(.31,.954,length(fwidth(polarEar)));
       float earPore=mix(.48,vn(polarEar),detailEar);
       float relief=earDetail*smoothstep(.071,.078,sideP.x);
       float rimVein=smoothstep(.074,.081,sideP.x)*(1.-smoothstep(1.506,1.522,sideP.y))*earDetail;
       float valley=earDetail*(1.-smoothstep(.066,.075,sideP.x));
       float railEar=earDetail*(1.-smoothstep(.049,.36,abs(length((pinnaUV-vec2(1.335,8.04))*vec2(.091,.062))-1.227)));
       float cartilageShade=.847*valley+.384*railEar;
       float earBlood=clamp(.416*rimVein+.56*railEar+.48*rimLobe,.0,1.);
       diffuseColor.rgb*=mix(vec3(1.),vec3(1.113,.841,.76),earBlood);
       diffuseColor.rgb*=1.-.253*cartilageShade+(.134*(earPore-.509)+.112*(toneNoise-.47))*earDetail*nearFace;
       roughSkin+=earDetail*(.144*detail+.067*earPore);
       diffuseColor.rgb*=mix(vec3(1.),vec3(.918,.892,.903),posterior);
       diffuseColor.rgb*=1.+nearNeck*(.092*scm-.087+.111*hueIsland)-.098*ringNeck*nearFace;
       roughSkin+=1.413*ringNeck*nearFace;
       float nail=0.,capillary=0.,plateRadius=0.,plateSlope=0.;
       vec3 jointSlope=vec3(0.);
       float handRegion=smoothstep(.388,.426,sideP.x)*(1.-smoothstep(1.,1.052,sideP.y));
       vec3 palmX=dFdx(sideP)*1000.,palmY=dFdy(sideP)*1000.;
       float palmAA=length(abs(palmX)+abs(palmY));
       if(handRegion>.0){
          vec3 digit=sideP*1000.;
          float tissue=fb(vec2(digit.y-.461*digit.x,digit.z+.214*digit.x)*.391);
          float textureFade=1.-smoothstep(.98,3.54,palmAA);
          float softFade=1.-smoothstep(1.03,4.81,palmAA);
          vec4 bed=vec4(9.,9.,.0,95.);
          plateAt(bed,digit,vec3(415.01,958.93,300.32),vec3(-0.43,-0.63,0.64),vec3(-0.47,0.77,0.44),vec2(6.10,6.38));
          plateAt(bed,digit,vec3(484.89,916.84,333.19),vec3(-0.02,-0.77,0.64),vec3(0.72,0.43,0.54),vec2(5.01,6.41));
          plateAt(bed,digit,vec3(511.00,888.89,314.58),vec3(0.06,-0.70,0.72),vec3(0.85,0.42,0.33),vec2(5.21,6.35));
          plateAt(bed,digit,vec3(524.97,879.09,283.88),vec3(0.20,-0.79,0.59),vec3(0.87,0.41,0.26),vec2(4.92,5.93));
          plateAt(bed,digit,vec3(518.76,884.61,246.96),vec3(0.02,-0.68,0.73),vec3(0.94,0.26,0.22),vec2(4.22,5.14));
          vec3 creaseField=vec3(.0);
          // Each row is a measured crease centre, direction, normal and radius
          // in the neutral hand. Use one evaluator for all fourteen joints.
          const vec4 pivots[14]=vec4[14](
            vec4(433.81,983.31,248.94,1.466),
            vec4(421.34,970.21,280.95,1.304),
            vec4(481.90,959.56,279.76,1.365),
            vec4(485.33,945.15,301.33,1.150),
            vec4(484.77,929.30,318.47,1.023),
            vec4(498.32,947.80,262.21,1.372),
            vec4(505.91,922.51,283.82,1.156),
            vec4(508.67,901.37,301.97,1.028),
            vec4(506.03,939.49,245.10,1.270),
            vec4(515.88,915.44,260.30,1.070),
            vec4(520.15,894.67,273.85,0.952),
            vec4(507.72,930.06,225.73,1.058),
            vec4(513.79,911.03,234.11,0.891),
            vec4(515.23,896.55,240.20,0.793));
          const vec3 forward[14]=vec3[14](
            vec3(-0.50,-0.31,0.81),
            vec3(-0.31,-0.41,0.86),
            vec3(0.13,-0.55,0.82),
            vec3(0.06,-0.61,0.79),
            vec3(-0.01,-0.66,0.75),
            vec3(0.22,-0.74,0.63),
            vec3(0.17,-0.75,0.64),
            vec3(0.11,-0.73,0.67),
            vec3(0.33,-0.80,0.50),
            vec3(0.26,-0.81,0.52),
            vec3(0.21,-0.82,0.53),
            vec3(0.28,-0.88,0.39),
            vec3(0.20,-0.90,0.39),
            vec3(0.17,-0.89,0.43));
          const vec3 dorsalAxes[14]=vec3[14](
            vec3(-0.47,0.77,0.44),
            vec3(-0.47,0.77,0.44),
            vec3(0.72,0.43,0.54),
            vec3(0.72,0.43,0.54),
            vec3(0.72,0.43,0.54),
            vec3(0.85,0.42,0.33),
            vec3(0.85,0.42,0.33),
            vec3(0.85,0.42,0.33),
            vec3(0.87,0.41,0.26),
            vec3(0.87,0.41,0.26),
            vec3(0.87,0.41,0.26),
            vec3(0.94,0.26,0.22),
            vec3(0.94,0.26,0.22),
            vec3(0.94,0.26,0.22));
          for(int j=0;j<wbCreaseCount;j++){
             vec4 joint=pivots[j];
             creaseField+=jointAt(jointSlope,palmX,palmY,digit,joint.xyz,forward[j],dorsalAxes[j],joint.w,tissue);
          }
          // The long extensor tendons fan apart from the wrist to each
          // knuckle. Keep the veins shallow and on the back of the hand.
          vec3 wrist=digit-vec3(454.,997.,182.);
          float across=dot(wrist,vec3(-.511,.5785,.6355));
          float along=dot(wrist,vec3(.4246,-.4729,.7721));
          float zD=dot(wrist,vec3(.745,.667,-.008));
          float dorsal=smoothstep(.8,6.2,zD)*(1.-smoothstep(76.,103.,along))*smoothstep(11.,44.,along);
          float fan=(across+.66+.414*tissue)*101./(57.+.445*max(.0,along));
          float extensor=min(min(abs(fan+40.),abs(fan+20.)),min(abs(fan-2.),abs(fan-26.)));
          float tendon=dorsal*exp(-.043*extensor*extensor);
          float sideSin=sign(wbLocal.x);
          float trunk=-12.+sideSin*3.7+.257*along+3.69*sin(.085*along+.96)+.63*sin(.39*along);
          float branch=trunk-max(0.,along-46.)*.754;
          float offshoot=trunk+max(0.,along-65.)*.483;
          float pathD=min(abs(across-trunk),min(abs(across-branch),abs(across-offshoot)));
          float network=dorsal*exp(-.119*pathD*pathD)*(.52+.38*tissue);
          diffuseColor.rgb*=1.+.092*tendon;
          diffuseColor.rgb*=mix(vec3(1.),vec3(.726,.923,.894),.691*network);
          roughSkin-=9.85*tendon+3.26*network;
          // Each nail has its own long axis in the neutral mesh. Tilt the
          // lunula and vary the flat end on the thumb and fourth digit.
          float nailGroup=step(442.,digit.x);
          float nailRing=1.-smoothstep(7.,13.,abs(digit.z-283.9));
          float nailSmall=1.-step(263.,digit.z);
          float nailFirst=step(326.,digit.z);
          float mirrorSign=sign(wbLocal.x);
          vec2 bedUV=bed.xy;
          float yawNail=.051*nailFirst-.059*nailRing+.118*nailSmall-.034*mirrorSign;
          bedUV.x+=bedUV.y*yawNail+.071*(tissue-.5);
          bedUV.y-=.061*nailFirst-.028*nailSmall+.041*bedUV.x*mirrorSign;
          bedUV.x*=1.051-.076*bedUV.y+.028*tissue+.074*nailRing;
          bedUV.y*=.988+.059*nailFirst+.016*nailGroup;
          vec2 tangentCap=vec2(.191+.081*(1.-nailGroup),.292+.052*nailSmall);
          float closedNail=length(max(abs(bedUV)-tangentCap,.0)/(vec2(1.)-tangentCap));
          float rounded=mix(closedNail,length(bedUV*vec2(1.033,.997)),.39*(1.-smoothstep(-.93,.371,bedUV.y)));
          float edgeWidth=.048+.119*min(2.65,palmAA);
          float bedFace=bed.z*softFade;
          nail=(1.-smoothstep(1.-edgeWidth,1.+edgeWidth,rounded))*bedFace;
          float seam=(rounded-1.058)/(.181+edgeWidth);
          float cuticle=exp(-1.965*seam*seam)*bedFace;
          float smileEdge=bedUV.y+.186*bedUV.x*bedUV.x+.052*tissue+.031*sin(7.14*bedUV.x-1.83*digit.z);
          float ivory=smoothstep(.826-.041*nailSmall,.944,smileEdge);
          float crescent=1.-smoothstep(.228,.368,length((bedUV-vec2(.031,-1.05))*vec2(.574,1.488)));
          float fineRidge=1.-smoothstep(.103,.361,palmAA);
          float nailLines=sin(52.*bedUV.x+.636*tissue+.696*bedUV.y)*fineRidge;
          float embedded=bedFace*exp(-2.7*pow(abs(rounded-1.186)/(.193+edgeWidth),2.));
          float ridges=clamp(creaseField.y,.0,1.)*textureFade*(.54+.83*tissue);
          float joint=clamp(creaseField.x,0.,1.);
          float flex=clamp(creaseField.z,0.,1.);
          capillary=handRegion*clamp(.6*joint+.91*cuticle+.18*softFade,.0,1.);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.038,.741,.685),capillary);
          diffuseColor.rgb*=1.-ridges*.381-.108*flex-.216*cuticle;
          diffuseColor.rgb*=1.+handRegion*(.176*(tissue-.5)+.082*(freckle-.5)*textureFade);
          vec3 keratin=mix(diffuseColor.rgb,vec3(.492,.251,.206),.431);
          keratin=mix(keratin,vec3(.821,.653,.493),ivory*.482+crescent*.198);
          keratin*=mix(vec3(1.),vec3(.939,.807,.793),.735*smoothstep(.29,1.,rounded));
          diffuseColor.rgb*=mix(vec3(1.),vec3(.925,.739,.687),.37*embedded);
          diffuseColor.rgb=mix(diffuseColor.rgb,keratin*(1.+.032*nailLines),nail);
          jointSlope*=(2.38+1.73*fineRidge)*textureFade*(.54+.83*tissue);
          float edgeMix=clamp(.5+.5*(rounded-1.)/edgeWidth,0.,1.);
          plateRadius=rounded;
          plateSlope=(-3.64*cuticle*seam/(.181+edgeWidth)
                +4.29*bedFace*edgeMix*(1.-edgeMix)/edgeWidth);
          roughSkin+=.983*joint-.811*flex-.532*nail+.079*nailLines*nail;
          roughSkin-=nail*(1.88*bedUV.x*bedUV.x+.63*bedUV.y*bedUV.y);
          roughSkin+=1.12*embedded;
          diffuseColor.rgb*=1.+.161*joint*textureFade*(tissue-.47);
          damp+=.303*handRegion+.284*joint;
       }
       diffuseColor.rgb*=1.-.06*mask*(1.-smoothstep(.0001,.0014,abs(wbLocal.y-1.504+.0015*sin(172.*sideP.x))))*smoothstep(.018,.03,sideP.x)*(1.-smoothstep(.036,.052,sideP.x));
      `:''}
    `
    code.fragmentShader=common+code.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+change)
    .replace('#include <roughnessmap_fragment>',`
       #include <roughnessmap_fragment>
        ${name==='reed'&&!gray?'roughnessFactor=mix(roughnessFactor,.45+.097*scuffC+.169*ridgeC-.093*wbWet,strakeC);':''}
        ${tea&&!gray?'roughnessFactor=.093;':''}
       ${porcelain&&!gray?'roughnessFactor=clamp(roughnessFactor+.128*bottom+.118*feldspar+.036*(stainA-.5)-.034*glazeLip,.145,.493);':''}
       ${vessel&&!gray?'roughnessFactor=clamp(mix(roughnessFactor,.249+.153*wornJ+.017*groovesJ+.053*speckJ-.063*lipJ,glazingJ)-.117*brassJ,.217,.763);':''}
       ${fallen&&!gray?'roughnessFactor=clamp(.491+.123*airF+.119*blotF-.326*rainF,.177,.794);':''}
       ${rush&&!gray?'roughnessFactor=clamp(.571+.116*withered-.221*wbWet+.049*parallelRib,.227,.756);':''}
       ${blade&&!gray?'roughnessFactor=clamp(.488+.19*dryTip-.162*glint+.06*stria-.247*drop,.125,.776);':''}
       ${twill&&!gray?'roughnessFactor=clamp(.913-.116*stretched-.54*thinT+.068*tuckShade,.62,.923);':''}
       ${jacket&&!gray?'roughnessFactor=clamp(.901-.097*dye+.052*dimple+.047*selvedge,.747,.947);':''}
       ${tuft&&!gray?'roughnessFactor=clamp(.804-.144*(swath-.5)-.127*(whorl-.5)-.228*pearlHair,.39,.917);':''}
       ${clayTile&&!gray?'roughnessFactor=clamp(.74+.088*dither-.39*wbWet*(.42+.64*nodule)+.17*salt,.27,.918);':''}
       ${skin&&!gray?'roughnessFactor=clamp(.564+.139*smoothstep(.271,.371,abs(wbLocal.x))-.213*damp+.069*activeRim+.037*mask*nose+.051*stubble+.134*(detail-.5)+.083*(freckle-.5)+.114*hairZone-.204*nail,.297,.776);':''}
       ${gray?'':stone?'roughnessFactor=mix(max(roughnessFactor,.56),.09+.15*outcrop,waterFilm);':post?'roughnessFactor=clamp(.561*roughnessFactor+.232-.177*polish+.189*seasoning-.227*waterFilm,.341,.864);':wood?'roughnessFactor=clamp(.79*roughnessFactor+.05-.26*polish-.53*waterFilm,.19,.87);roughnessFactor=mix(roughnessFactor,clamp(.507+.148*roughnessFactor+.137*(varnish-.5)+.11*(high-.5),.436,.791),soffit);':bronze?'roughnessFactor=clamp(.408+.408*oxide-.197*polish+.154*fleck+.078*grainCast+.166*wbWear*scratch,.203,.851);':g?'roughnessFactor=clamp(.081+.244*dust+.143*trails-.131*drops,.04,.36);':''}
       ${bail&&!gray?'roughnessFactor=mix(roughnessFactor,.246+.074*(alongP-.5)+.063*wireP+.122*bandP,.697*oilP);':''}
    `).replace('#include <lights_fragment_end>',`
       ${gray?'':`
       vec3 Nbank=inverseTransformDirection(geometryNormal,viewMatrix);
       vec4 indirect=bounce(wbP,Nbank);
       // A shaded opening has much less incident energy than the full dome.
       // The second factor damps only the interior behind the window plane.
       float inside=${config.style==='quay'?'1.-smoothstep(-2.68,-1.14,wbP.z)':'0.'};
       float vis=mix(.167,.991,indirect.a)*(1.-inside*.424);
       float cavity=wbApronPass>.5?1.:localVisibility(-geometryPosition.z);
       // Direct sky is masked by the eave. The open river and the pale walls
       // opposite remain a large, low-angle area source beneath that eave.
       float nearEnd=1.-smoothstep(6.18,7.85,abs(wbP.x));
       float openBay=nearEnd*(1.-smoothstep(3.43,4.42,wbP.y))*(1.-smoothstep(1.36,2.848,wbP.z));
       float cutout=smoothstep(-1.36,-1.08,wbP.z);
       float doorPath=1.-smoothstep(.86,1.838,abs(abs(wbP.x)-3.151));
       float alcove=(1.-smoothstep(1.03,2.8,abs(wbP.x)))*smoothstep(1.23,2.16,wbP.y);
       float entrance=mix(max(doorPath,alcove)*.296+.037,1.,cutout);
       // Projected solid angle of the opening above the opposite bank.
       // The sky is largest at the steps. Move under the overhang and the
       // upper hemisphere progressively vanishes, including on the rafters.
       float overhang=nearEnd*(1.-smoothstep(3.74,4.307,wbP.y))*(1.-smoothstep(1.092,2.06,wbP.z));
       float headroom=clamp((3.51-wbP.y)/max(.23,1.304-wbP.z),0.,3.);
       float portal=atan(headroom)*.635;
       float shadeCone=overhang*mix(.263,.91,wbDay);
       float ambientFall=1.-shadeCone*(.948-.73*portal);
       vis*=ambientFall;
       float river=entrance*openBay*(1.-shadeCone*(.823-.517*portal));
       float moon=.083+.917*wbDay;
       vec3 slot=normalize(vec3(-.442,mix(-.231,.58,portal),.886));
       float lobe=clamp((dot(Nbank,slot)+.27)/1.27,0.,1.);
       vec3 fill=vec3(.707,.891,1.197)*(.592*river*lobe*moon);
       ${wood?`
          // A paper lantern has a finite area at this distance, and the
          // vertical flux is occluded by its top and suspension plate.
          reflectedLight.directSpecular*=1.-.294*soffit;
          reflectedLight.directDiffuse*=1.-.08*soffit;
        `:''}
        float seating=${stone||wood?'bearing(wbP,Nbank)':'1.'};
       // Variable downward weighting for sky shadow. These two approximations
       // overlap at the foot of a solid, so combine by visibility, not addition.
       cavity=min(cavity,mix(1.,seating,.877));
       reflectedLight.directDiffuse*=min(mix(.67,1.,cavity),mix(.199,1.,seating));
       reflectedLight.directSpecular*=min(mix(.74,1.,cavity),mix(.347,1.,seating));
       ${micro?'cavity*=.096+.904*wbMicro;':''}
       // There are two 1.49 m entrances and a service window. Use
       // their projected area for bounced light from the pale far bank,
       // attenuating each contribution as it turns away from the surface.
       // The baked interior term already contains the fixed structure's
       // sky visibility. Do not apply the eave mask to it a second time.
       float recess=inside*nearEnd*(1.-smoothstep(3.6,4.23,wbP.y))*
                    smoothstep(-4.941,-4.717,wbP.z);
       if(recess>.0001&&wbDay>.0001){
         vec3 toWest=vec3(-3.066,2.146,-1.24)-wbP;
         vec3 toEast=vec3(3.23,2.146,-1.24)-wbP;
         vec3 toBar=vec3(.0,2.463,-1.24)-wbP;
         vec3 span=vec3(dot(toWest,toWest),dot(toEast,toEast),dot(toBar,toBar));
         vec3 inv=inversesqrt(span+vec3(1.093,1.093,1.661));
         vec3 viewCosine=max(vec3(.0),vec3(dot(toWest,Nbank),dot(toEast,Nbank),dot(toBar,Nbank))*inv);
         vec3 solid=vec3(3.058,3.058,3.646)*toWest.z*inv*inv*inv;
         float portalFill=dot(viewCosine,solid);
         float wallFill=dot(solid,vec3(.193,.193,.167));
         fill+=recess*wbDay*(vec3(.779,.862,1.016)*portalFill+vec3(.613,.539,.417)*wallFill);
       }
       irradiance=(irradiance*vis+indirect.rgb*mix(.725,1.,wbDay)*sqrt(mix(ambientFall,1.,recess*wbDay))+fill)*cavity;
       // The narrow strip of unoccluded sky at the canal is visible as
       // a moving glint even on a polished surface deep under the roof.
       vec3 bankRay=reflect(normalize(wbP-cameraPosition),Nbank);
       float spread=material.roughness*material.roughness;
       float band=smoothstep(.02,.42,bankRay.z);
       float skyFrame=1.-smoothstep(.13+.119*spread,.197+.926*spread,abs(bankRay.y-mix(.056,.341,portal)));
       float summer=skyFrame*river*moon*band*max(.024,1.-1.634*spread);
       radiance+=vec3(1.26,1.478,1.711)*summer;
       radiance*=(.108+.892*max(vis,.729*river))*mix(.142,1.,cavity);
       ${stone?`
        // Sky return on the stone landing. Preserve the dry diffuse base
        // on grains which protrude through the water, and let the risers
        // darken in thin vertical runoff. The reflected camera is above
        // the canal and matches the dominant elevation in view. Weight falls with
        // increasing height error on the adjacent treads.
        float skyCone=clamp(.48+.459*Nbank.y+.23*Nbank.z,.0,1.);
        irradiance+=vec3(.437,.578,.727)*moon*apronMask*skyCone*cavity;
        vec3 toEye=cameraPosition-wbP;
        vec3 nd=normalize(toEye);
        float grazingAngle=1.-abs(nd.y);
        float fresnel=.031+.772*pow(grazingAngle,3.95);
        float bead=.35*trickle+.29*pitMap+.36*grit;
        float brokenLight=mix(.641,1.093,bead);
        float reflectance=clamp(wetMask*brokenLight*fresnel,0.,.62);
        float opening=smoothstep(.026,.453,-nd.z);
        float skyStrip=mix(.28,.95,opening)*(.451+.549*smoothstep(.01,.341,nd.y));
        vec3 wetRadiance=vec3(.421,.539,.603)*moon*skyStrip;
        if(wbApronLive>0.&&reflectance>.001){
           vec3 trace=reflect(-nd,normalize(vec3(Nbank.x*.042,1.,Nbank.z*.042)));
           vec3 hit=wbP+trace*clamp((wbP.z+1.143)/max(.211,-trace.z),.82,7.);
           vec4 proj=wbApronMatrix*vec4(hit,1.);
           vec2 uv=proj.xy/max(proj.w,.001);
           float clear=smoothstep(.005,.095,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
           vec2 k=vec2(.00171,.00291)*(1.+2.1*(1.-runoffPool)+.86*pitMap);
           uv=clamp(uv+vec2(grit-.49,fine-.51)*k,.0,1.);
           vec3 light=textureLod(wbApron,uv,0.).rgb*.38;
           light+=.155*(textureLod(wbApron,uv+k,0.).rgb+textureLod(wbApron,uv-k,0.).rgb+
                        textureLod(wbApron,uv+vec2(k.x,-k.y),0.).rgb+textureLod(wbApron,uv+vec2(-k.x,k.y),0.).rgb);
           float aligned=.911*wbApronLive*clear*(1.-smoothstep(.024,.457,abs(treadHeight-wbApronLevel)))*smoothstep(.001,.03,reflectance);
           wetRadiance=mix(wetRadiance,min(vec3(2.83),light)*1.047,aligned);
        }
        radiance*=1.-.426*wetMask;
       `:''}
       #ifdef USE_CLEARCOAT
         clearcoatRadiance*=(.117+.883*vis)*mix(.16,1.,cavity);
       #endif

       ${stone||wood?`
         float contactShade=1.;
         for(int m=0;m<2;m++){
            vec3 P=m==0?wbFootL:wbFootR;
            vec3 B=wbToes[m]-P;
            float s=clamp(dot(wbP-P,B)/max(.0001,dot(B,B)),0.,1.);
            vec3 off=wbP-P-s*B;
            float falloff=length(off.xz),height=abs(off.y);
            float rim=.041+.008*s+.005*cos(6.283*s);
            float tight=(1.-smoothstep(rim-.006,rim+.023+height*1.1,falloff))*(1.-smoothstep(.002,.039,height));
            float penumbra=(1.-smoothstep(.042,.157,falloff))*(1.-smoothstep(.005,.126,height));
            contactShade*=1.-.58*tight-.296*penumbra;
         }
         reflectedLight.directDiffuse*=.278+.722*contactShade;
         reflectedLight.directSpecular*=.24+.76*contactShade;
         radiance*=contactShade;
         vec3 cap=wbP-wbLamp+vec3(0.,.186,0.);
         float baseR=length(cap.xz),gap=abs(cap.y);
         float seal=(1.-smoothstep(.078,.092,baseR))*(1.-smoothstep(.00082,.022,gap));
         float nearFoot=(1.-smoothstep(.077,.149,baseR))*(1.-smoothstep(.0015,.071,gap));
         float coverage=max(seal*.954,nearFoot*.718);
         reflectedLight.directDiffuse*=1.-coverage;
         reflectedLight.directSpecular*=1.-coverage;
         contactShade*=1.-coverage;
         radiance*=1.-coverage;
         irradiance*=contactShade;
       `:''}
       ${twill?`
         float proximity=1.;
         for(int k=0;k<12;k++){
            bool palm=(k==0||k==6);
            float r=length(wbP-wbPads[k]);
            float shade=palm?(.38+.62*smoothstep(.016,.09,r)):(.19+.81*smoothstep(.008,.041,r));
            proximity=min(proximity,shade);
         }
         irradiance=(irradiance+vec3(.134,.161,.191)*(.31+.69*wbDay)*cavity)*proximity;
         radiance*=proximity;
         reflectedLight.directDiffuse*=mix(.36,1.,proximity);
         reflectedLight.directSpecular*=mix(.28,1.,proximity);
       `:''}
       ${name==='canopy'?`
         // Light returned by the open sky over the water and the
         // opposite embankment falls mostly on the exterior of the hood.
         vec3 capLocal=(wbHull*vec4(wbP,1.)).xyz;
         vec3 capOuter=normalize(vec3(.0001,(capLocal.y-.615)*1.239,capLocal.z*2.076));
         vec3 capN=mat3(wbHull)*Nbank;
         float openCap=smoothstep(-.078,.644,dot(capOuter,capN));
         float lowCap=smoothstep(.61,.94,capLocal.y);
         float dayCap=.632+.81*wbDay;
         float sideCap=clamp(.46+.526*capN.y-.153*capN.z,.06,1.);
         float clearCap=(.064+.936*openCap)*(.472+.528*lowCap);
         vec3 coolCap=vec3(.253,.334,.447)*(.514+.824*sideCap);
         vec3 bankCap=vec3(.243,.161,.091)*max(0.,-capN.z)*wbWarm;
         irradiance+=(coolCap*dayCap+bankCap)*clearCap*cavity;
         radiance+=vec3(.013,.017,.023)*dayCap*clearCap*cavity;
       `:''}
       ${name==='silk'?'irradiance+=vec3(.22,.277,.323)*(.35+wbDay)*cavity*ambientFall;':''}
       ${earth?'irradiance+=vec3(.186,.162,.134)*(.247+.77*wbDay)*cavity;':''}
       ${blade?`
        // Broad sky from the open side of the arcade and a muted warm
        // transmission lobe across the tips. Midribs stay more opaque.
        float forwardLeaf=smoothstep(-.171,.914,dot(normalize(cameraPosition-wbP),vec3(-.33,-.537,-.762)));
        float thinLeaf=(1.-.47*stem)*herb;
        float skyLeaf=smoothstep(-.69,.79,dot(Nbank,vec3(-.28,.824,.491)));
        irradiance+=vec3(.667,.738,.452)*(.176+.824*wbDay)*(.34+.592*skyLeaf+.141*selector+.563*thinLeaf*forwardLeaf)*cavity*(.379+.621*lamshelter);
        radiance+=vec3(.176,.238,.286)*(.187+.813*wbDay)*(.094+.813*skyLeaf)*cavity*(.282+.718*lamshelter);
       `:leaf?`
        float through=pow(max(0.,dot(normalize(wbP-cameraPosition),wbKey)),3.2);
        ${rush?`
          float pulp=1.-.631*stem-.157*distanceToEdge;
          irradiance+=vec3(.435,.519,.231)*wbDay*(.156+.813*through)*pulp*smoothstep(.035,.411,wbTea.y);
        `:''}
        float crown=smoothstep(.988,3.835,wbP.y);
        float skylobe=.38+.62*smoothstep(-.589,.673,Nbank.y);
        float edgeLight=(1.-.71*stem)*(.64+.36*distanceToEdge)*through;
        irradiance+=wbDay*vec3(.878,.937,.492)*(.073+.27*skylobe+.885*edgeLight)*(.33+.67*crown)*cavity;
        radiance+=vec3(.092,.137,.176)*(.12+.88*wbDay)*skylobe*crown*cavity;
       `:''}
       `}
       ${vessel?`
        // Project the opening and suspended lamps onto the polished wall
        // of a canister. The lobe follows the view, with shelf occlusion.
        float glossJ=clamp((1.-1.263*material.roughness)*(.246+.754*glazingJ),.0,1.);
        float escapeJ=smoothstep(.047,.735,bankRay.z);
        vec3 faceJ=wbP+bankRay*clamp((-1.24-wbP.z)/max(.012,bankRay.z),.01,8.);
        float diffJ=.083+1.03*spread;
        float doorJ=1.-smoothstep(.376,.797+diffJ,abs(abs(faceJ.x)-3.127));
        float barJ=(1.-smoothstep(1.213,1.688+diffJ,abs(faceJ.x)))*
                   smoothstep(1.626-diffJ,2.024+diffJ,faceJ.y);
        float frameJ=smoothstep(.871,1.306,faceJ.y)*(1.-smoothstep(2.891-diffJ,3.337+diffJ,faceJ.y));
        float stripJ=escapeJ*frameJ*max(doorJ,barJ);
        float viewJ=1.-abs(dot(Nbank,normalize(cameraPosition-wbP)));
        float lightJ=0.;
        for(int j=0;j<7;j++){
           vec3 originJ=wbPend[j]-wbP;
           float reachJ=dot(originJ,bankRay);
           vec3 sideJ=originJ-bankRay*max(0.,reachJ);
           sideJ.y*=.614;
           float wJ=.107+diffJ*max(0.,reachJ)*.589;
           float dJ=dot(sideJ,sideJ)/(wJ*wJ);
           float spillJ=exp(-dJ)*(1.-smoothstep(2.973,5.361,reachJ));
           lightJ+=spillJ*smoothstep(.067,.495,reachJ);
        }
        float blockJ=mix(.366,1.,cavity);
        float sideGlowJ=smoothstep(-.571,.986,Nbank.z);
        // A grazing ray into the plank above the lid sees dark wood.
        // A ray out through the shelf catches the room and lamp line.
        float shelfBandJ=mod(wbP.y-1.2555,.569);
        float verticalJ=bankRay.y*max(.0,-4.361-wbP.z)/max(.04,bankRay.z);
        float overTopJ=smoothstep(2.96,3.04,wbP.y);
        float gapJ=mix(1.-smoothstep(.418,.553,verticalJ+shelfBandJ),1.,overTopJ);
        gapJ*=smoothstep(-.041,.054,verticalJ+shelfBandJ)*smoothstep(-.383,.769,bankRay.z);
        float skimJ=(.176+.824*glossJ)*lusterJ*blockJ*(.441+.426*viewJ)*(.28+.72*gapJ);
        vec3 baseJ=mix(vec3(.44,.166,.042),vec3(.261,.311,.407),wbDay);
        irradiance+=baseJ*(.267+.372*sideGlowJ)*blockJ*(.229+.771*max(wbWarm,wbDay));
        radiance+=skimJ*(baseJ*(.304+.522*sideGlowJ)+vec3(1.,.463,.177)*wbWarm*(.68+3.127*glossJ)*lightJ+
                        vec3(.743,.884,1.)*stripJ*(.126+.843*wbDay)*(.247+.87*glossJ));
       `:''}
       ${porcelain?`
        // Finite sources clipped to the actual arcade. A shallow ray
        // inside the bowl meets the opposite lip before it can see the sky.
        vec2 radialP=wheelP.xz/footR;
        vec2 atEdge=radialP+bankRay.xz*max(.0,.925-throwY)/max(.001,bankRay.y);
        float outsideP=smoothstep(-.12,.083,dot(Nbank.xz,radialP));
        float exitP=(1.-smoothstep(.88,.972,length(atEdge)))*smoothstep(.0,.086,bankRay.y);
        float escapeP=mix(1.,mix(exitP,1.,outsideP),fired);
        float glossP=clamp(1.-2.6*spread,.0,1.);
        float accessP=escapeP*(.27+.73*cavity)*glossP;
        float runP=max(.0,1.36-wbP.z)/max(.012,bankRay.z);
        vec2 sillP=wbP.xy+bankRay.xy*runP;
        float shellP=.043+1.117*runP*spread;
        float viewP=smoothstep(.043,.137,bankRay.z)*(1.-smoothstep(3.425-shellP,3.49+shellP,sillP.y));
        viewP*=smoothstep(.896-shellP,.995+shellP,sillP.y)*aperture(wbP,bankRay*7.);
        vec3 pierW=abs(sillP.x-vec3(-6.4,-5.266,-2.29));
        vec3 pierE=abs(sillP.x-vec3(2.054,4.72,6.44));
        vec3 clearP=min(pierW,pierE);
        viewP*=smoothstep(.097-shellP,.132+shellP,min(clearP.x,min(clearP.y,clearP.z)));
        float reflectionP=.0;
        for(int panelP=0;panelP<8;panelP++){
           vec3 sourceP=(panelP==7?wbLamp:wbPend[panelP])-wbP;
           float travelP=dot(sourceP,bankRay);
           vec3 missP=sourceP-max(.0,travelP)*bankRay;
           missP.y*=panelP==7?.705:.642;
           float rr=panelP==7?.111:.159;
           float widthP=max(.006,1.45*spread*max(.1,travelP));
           float insideP=1.-smoothstep(rr-widthP,rr+widthP,length(missP));
           float powerP=insideP*rr*rr/(rr*rr+widthP*widthP);
           reflectionP+=powerP*smoothstep(.036,.097,travelP)*aperture(wbP,sourceP);
        }
        float apronP=smoothstep(.123,.364,bankRay.y);
        vec3 skyP=mix(vec3(.516,.648,.714),vec3(1.34,1.73,2.113),apronP)*wbDay;
        float fallP=1.-smoothstep(-.548,-.219,bankRay.y);
        vec3 woodP=vec3(.231,.084,.026)*fallP*(.367+.633*wbDay);
        radiance+=accessP*(skyP*viewP+woodP+vec3(1.,.433,.104)*reflectionP*(.592+2.379*wbWarm));
        irradiance+=vec3(.192,.219,.221)*glazeLip*(.122+.764*wbDay+.296*wbWarm)*(.364+.636*cavity);
       `:''}
       ${bail?`
         // The curved grip sees the luminous arcade as a broken ribbon,
         // with dark piers in front of the opposite bank. Test reflections
         // after rotating the window, so the ribbon stays in world space.
         float rTool=max(.0,1.34-wbP.z)/max(.001,bankRay.z);
         vec2 wallTool=wbP.xy+bankRay.xy*rTool;
         vec3 leftTool=abs(wallTool.x-vec3(-6.4,-5.266,-2.29));
         vec3 rightTool=abs(wallTool.x-vec3(2.054,4.72,6.44));
         vec3 piers=min(leftTool,rightTool);
         float limb=spread*rTool+.029;
         float stageT=smoothstep(.936-limb,1.04+limb,wallTool.y)*(1.-smoothstep(3.317-limb,3.63+limb,wallTool.y));
         float termT=smoothstep(.089-limb,.19+limb,min(piers.x,min(piers.y,piers.z)));
         float skyline=smoothstep(.13,.43,bankRay.y+spread)*max(.0,bankRay.z);
         float street=smoothstep(.02,.16,bankRay.z)*stageT*termT;
         float redT=1.-smoothstep(-.251,.126,bankRay.z);
         vec3 porchT=mix(vec3(.137,.107,.083),vec3(.752,.822,.967),skyline)*street;
         vec3 roomT=redT*vec3(.053,.019,.011);
         vec3 bulbT=wbLamp-wbP;
         float lT=dot(bulbT,bankRay);
         vec3 missT=bulbT-max(.0,lT)*bankRay;
         float sizeT=.12+1.35*spread*max(.0,lT);
         float flareT=exp(-dot(missT,missT*vec3(1.,.535,1.))/(sizeT*sizeT));
         float candleT=flareT*step(.03,lT)*.0144/(sizeT*sizeT);
         vec3 addT=(porchT+roomT)*(.12+.88*wbDay)+candleT*vec3(.97,.51,.14)*(.418+1.191*wbWarm);
         radiance+=addT*(gripP+.517*plateP)*(.412+.588*cavity);
       `:''}
       ${iris&&!gray?`irradiance+=vec3(.481,.539,.573)*(.53+.47*wbDay)*orbitVisibility;`:''}
       ${skin&&!gray?`irradiance+=vec3(.107,.091,.087)*(.51+wbDay)*cavity;`:''}
       #include <lights_fragment_end>
    `).replace('#include <normal_fragment_maps>',`
     #include <normal_fragment_maps>
     ${post&&!gray?`
       vec3 vx=dFdx(-vViewPosition),vy=dFdy(-vViewPosition);
       vec3 dx=cross(vy,normal),dy=cross(normal,vx);
       float a=dot(vx,dx);
       vec3 grainSlope=(dx*dFdx(turnRelief)+dy*dFdy(turnRelief))*sign(a)/max(abs(a),1.e-10);
       normal=normalize(mix(normal,nonPerturbedNormal,.36*seasoning)-.73*grainSlope/max(1.,length(grainSlope)*7.93));
     `:''}
     ${(bronze||g)&&!gray?`
       vec3 mx=dFdx(-vViewPosition),my=dFdy(-vViewPosition);
       vec3 ma=cross(my,normal),mb=cross(normal,mx);
       float invM=sign(dot(mx,ma))/max(.00000001,abs(dot(mx,ma)));
       vec2 bumpDelta=${bronze?'vec2(dot(dFdx(wbLocal),metalSlope),dot(dFdy(wbLocal),metalSlope))':'vec2(dFdx(lens),dFdy(lens))'};
       ${peened?'bumpDelta+=vec2(dFdx(metalWear),dFdy(metalWear));':''}
       ${bail?'bumpDelta+=vec2(dFdx(hairlineP),dFdy(hairlineP));':''}
       normal=normalize(normal-invM*(ma*bumpDelta.x+mb*bumpDelta.y));
     `:''}
     ${iris&&!gray?`
       vec3 eyeX=dFdx(-vViewPosition),eyeY=dFdy(-vViewPosition);
       vec3 lensA=cross(eyeY,normal),lensB=cross(normal,eyeX);
       float lensMetric=sign(dot(eyeX,lensA))/max(.00000001,abs(dot(eyeX,lensA)));
       float nearLens=1.-smoothstep(.331,.787,length(fwidth(globe)));
       normal=normalize(normal-lensMetric*(lensA*dFdx(lensHeight)+lensB*dFdy(lensHeight))*nearLens);
     `:''}
     ${skin&&!gray?`
       vec3 tsx=dFdx(-vViewPosition),tsy=dFdy(-vViewPosition);
       vec3 na=cross(tsy,normal),nb=cross(normal,tsx);
       float metric=max(.00000000063,abs(dot(tsx,na)));
       float hx=dFdx(roughSkin)+dot(jointSlope,1000.*dFdx(sideP))+plateSlope*dFdx(plateRadius);
       float hy=dFdy(roughSkin)+dot(jointSlope,1000.*dFdy(sideP))+plateSlope*dFdy(plateRadius);
       vec3 pGrad=.000052*(na*hx+nb*hy)/metric;
       normal=normalize(normal+pGrad);
     `:''}
     ${!gray&&(bark||clayTile)?`
       vec3 artX=dFdx(-vViewPosition),artY=dFdy(-vViewPosition);
       vec3 gradA=cross(artY,normal),gradB=cross(normal,artX);
       float sc=sign(dot(artX,gradA))/max(.00000001,abs(dot(artX,gradA)));
       float h=${bark?'.00378*relief':'.000754*grit'};
       normal=normalize(normal-sc*(gradA*dFdx(h)+gradB*dFdy(h)));
     `:''}
     ${ceramic&&!gray?`
       vec3 dxp=dFdx(-vViewPosition),dyp=dFdy(-vViewPosition);
       vec3 ca=cross(dyp,normal),cb=cross(normal,dxp);
       float amp=${clay?'.000132':'.000051'}*sign(dot(dxp,ca))/max(.00000001,abs(dot(dxp,ca)));
       float throwing=grain+.126*pigment${porcelain?'+enamelP/.000051':''};
       normal=normalize(normal-amp*(ca*dFdx(throwing)+cb*dFdy(throwing)));
     `:''}
     ${tea&&!gray?`
       float vibration=wbWind*.000061;
       vec2 tiny=vec2(cos(teaUV.x*27.7+wbTime*2.),sin(teaUV.y*21.6-wbTime*1.4));
       normal=normalize(normal+mat3(viewMatrix)*vec3(tiny.x,.0,tiny.y)*vibration);
     `:''}
     ${flax&&!gray?`
       vec3 ax=dFdx(-vViewPosition),ay=dFdy(-vViewPosition);
       vec3 a=cross(ay,normal),b=cross(normal,ax);
       float k=.000114*sign(dot(ax,a))/max(.00000001,abs(dot(ax,a)));
       normal=normalize(normal-k*(a*dFdx(flaxHeight)+b*dFdy(flaxHeight)));
     `:''}
     ${jacket&&!gray?`
       vec3 ddx=dFdx(-vViewPosition),ddy=dFdy(-vViewPosition);
       // A shaded vertex normal can end up almost parallel to the
       // triangle under a bent shoulder. Measure the surface metric
       // on the deformed triangle, then transfer the slope to the yarn.
       vec3 areaVec=cross(ddx,ddy);
       float areaSize=max(1.e-11,length(areaVec));
       vec3 triAxis=areaVec/areaSize;
       vec3 pa=cross(ddy,triAxis),pb=cross(triAxis,ddx);
       float facingPanel=dot(triAxis,normal);
       normal=normalize(mix(normal,triAxis,.67*(1.-smoothstep(-.22,.32,facingPanel))));
       float fibreHeight=fold*.00371+.000238*(dye+.47*warp)-.00092*selvedge+.00027*capStitch;
       vec3 gainJ=(pa*dFdx(fibreHeight)+pb*dFdy(fibreHeight))/areaSize;
       gainJ-=normal*dot(normal,gainJ);
       normal=normalize(normal-gainJ*inversesqrt(1.+2.06*dot(gainJ,gainJ)));
     `:''}
     ${(vessel||fallen||blade||rush||sprig||earth)&&!gray?`
       float tissue=${vessel?'napJ':fallen?'curlF':blade?'veinHeight':rush||sprig?'bladeBump':'barkHeight'};
       vec3 lx=dFdx(-vViewPosition),ly=dFdy(-vViewPosition);
       vec3 l1=cross(ly,normal),l2=cross(normal,lx);
       float factor=sign(dot(lx,l1))/max(.00000001,abs(dot(lx,l1)));
       normal=normalize(normal-factor*(l1*dFdx(tissue)+l2*dFdy(tissue)));
     `:''}
     ${twill&&!gray?`
       vec3 tx=dFdx(-vViewPosition),ty=dFdy(-vViewPosition);
       vec3 t1=cross(ty,normal),t2=cross(normal,tx);
       float invT=sign(dot(tx,t1))/max(.00000001,abs(dot(tx,t1)));
       normal=normalize(normal-invT*(t1*dFdx(clothHeight)+t2*dFdy(clothHeight)));
     `:''}
     ${tuft&&!gray?`
       vec3 tb=dFdx(-vViewPosition),tc=dFdy(-vViewPosition);
       vec3 ta=cross(tc,normal),td=cross(normal,tb);
       float pitchHair=sign(dot(ta,tb))/max(.00000001,abs(dot(ta,tb)));
       normal=normalize(normal-pitchHair*(ta*dFdx(strandLift)+td*dFdy(strandLift)));
     `:''}
     ${(name==='reed'||hemp)&&!gray?`
       float wick=${hemp?'hempHeight':'caneHeight'};
       vec3 dxF=dFdx(-vViewPosition),dyF=dFdy(-vViewPosition);
       vec3 axeF=cross(dyF,normal),axisF=cross(normal,dxF);
       float jacF=dot(dxF,axeF);
       vec3 curlF=(axeF*dFdx(wick)+axisF*dFdy(wick))*(sign(jacF)/max(.000000009,abs(jacF)));
       normal=normalize(normal-curlF*inversesqrt(1.+4.61*dot(curlF,curlF)));
     `:''}
     ${fiber&&!gray?`
       vec3 du=dFdx(-vViewPosition),dv=dFdy(-vViewPosition);
       vec3 areaWeave=cross(du,dv);
       float sizeWeave=max(.00000000001,length(areaWeave));
       vec3 axisWeave=areaWeave/sizeWeave;
       vec3 cu=cross(dv,axisWeave),cv=cross(axisWeave,du);
       vec3 dyer=(cu*dFdx(threadHeight)+cv*dFdy(threadHeight))/sizeWeave;
       dyer-=normal*dot(normal,dyer);
       normal=normalize(normal-dyer*inversesqrt(1.+9.13*dot(dyer,dyer)));
     `:''}
    `).replace('#include <opaque_fragment>',`
     ${stone&&!gray?'outgoingLight=mix(outgoingLight,wetRadiance*(.37+.63*cavity),reflectance);':''}
     ${tea&&!gray&&config.style==='quay'?`
        // Approximate the small reflected image with the real lamp centres,
        // sight lines under the eave, moving head and hand in world space.
        // A ray must clear the porcelain lip first.
        vec3 sight=normalize(cameraPosition-wbP);
        vec3 rayTea=reflect(-sight,Nbank);
        vec3 originTea=(wbP-wbCup)/.062;
        bool inHand=length(originTea)<1.42;
        vec2 atTea=inHand?originTea.xz:teaUV*.897;
        float levelTea=inHand?.919-originTea.y:.223;
        vec2 rimHit=atTea+rayTea.xz*levelTea/max(rayTea.y,.001);
        float lipRange=length(rimHit);
        float aboveRim=smoothstep(-.03,.031,rayTea.y)*(1.-smoothstep(.911,.956,lipRange));
        float goldLine=smoothstep(.868,.921,lipRange)*(1.-smoothstep(.946,1.026,lipRange));
        float viewTea=saturate(dot(Nbank,sight));
        float fresnelTea=.022+.978*pow(1.-viewTea,5.);
        float sunward=smoothstep(.019,.139,rayTea.z);
        vec2 roof=wbP.xy+rayTea.xy*max(.0,1.36-wbP.z)/max(rayTea.z,.012);
        float openSky=sunward*(1.-smoothstep(3.291,3.643,roof.y))*aperture(wbP,rayTea*6.);
        vec3 west=abs(roof.x-vec3(-6.4,-5.266,-2.29));
        vec3 east=abs(roof.x-vec3(2.054,4.72,6.44));
        vec3 gapP=min(west,east);
        openSky*=smoothstep(.118,.181,min(min(gapP.x,gapP.y),gapP.z));
        float blue=smoothstep(.031,.268,rayTea.y);
        vec3 roofGlow=mix(vec3(.151,.173,.188),vec3(.107,.069,.046),blue);
        vec3 bankTea=mix(vec3(.311,.322,.301),vec3(1.18,1.54,2.14),blue);
        vec3 reflected=mix(roofGlow,bankTea,openSky)*(.061+.939*wbDay);
        float wax=0.;
        for(int l=0;l<8;l++){
           vec3 paper=(l==7?wbLamp:wbPend[l])-wbP;
           float along=dot(paper,rayTea);
           float r=l==7?.116:.168;
           vec3 closest=(paper-along*rayTea)/vec3(r,r*1.38,r);
           float rad=length(closest);
           float haze=.053+.014*max(.0,along)/r;
           float seen=step(.0,along)*(1.-smoothstep(1.-haze,1.+haze,rad))*aperture(wbP,paper);
           wax=max(wax,seen*(.641+.359*(1.-smoothstep(.23,1.09,rad))));
        }
        reflected+=vec3(1.,.521,.166)*wax*(.639+2.91*wbWarm);
        if(inHand){
          vec3 skull=wbHead+vec3(.0,.042,.042)-wbP;
          float ahead=dot(skull,rayTea);
          float scalp=step(.0,ahead)*(1.-smoothstep(.854,1.28,length((skull-ahead*rayTea)/vec3(.081,.122,.091))));
          reflected=mix(reflected,vec3(.199,.099,.076)*(.391+.351*wbDay),scalp);
          float nearFinger=.0;
          for(int k=0;k<12;k++){
             vec3 pad=wbPads[k]-wbP;
             float lens=dot(pad,rayTea);
             float thickness=(k==0||k==6)?.025:.009;
             nearFinger=max(nearFinger,smoothstep(.001,.006,lens)*(1.-smoothstep(.826,1.25,length(pad-lens*rayTea)/thickness)));
          }
          reflected=mix(reflected,vec3(.22,.119,.071)*(.751+.471*wbDay),nearFinger);
        }
        vec3 ochre=mix(vec3(.073,.097,.081),vec3(.631,.344,.106),goldLine);
        reflected=mix(ochre*(.177+.682*wbDay+.388*wbWarm),reflected,aboveRim);
        vec3 bodyTea=max(vec3(.00012),outgoingLight-totalSpecular);
        vec3 surfaceTea=totalSpecular*mix(.116,.673,aboveRim)+reflected*fresnelTea;
        float turnLight=pow(rayTea.x*rayTea.x/max(.001,dot(rayTea.xz,rayTea.xz)),4.);
        float meniscus=smoothstep(.91,.969,edgeLength)*(1.-smoothstep(.969,.994,edgeLength));
        surfaceTea+=vec3(.046,.055,.066)*meniscus*(.227+.773*wbDay)*(.214+.786*turnLight);
        outgoingLight=bodyTea*(1.-fresnelTea)+surfaceTea*(.424+.576*cavity);
      `:''}
      ${skin&&!gray?`
        float grazing=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.);
        outgoingLight+=vec3(.035,.012,.006)*grazing*(.22+wbDay)*cavity;
        vec3 toLamp=normalize(wbLamp-wbP);
        vec3 wNormal=inverseTransformDirection(normal,viewMatrix);
        float lampPower=clamp(1.-length(wbLamp-wbP)*.721,.0,1.);
        float rim=smoothstep(-.94,.23,dot(wNormal,toLamp))*(1.-smoothstep(-.21,.52,dot(wNormal,toLamp)));
        float softEdge=.093+.183*smoothstep(.049,.071,abs(wbLocal.x))*mask;
        outgoingLight+=diffuseColor.rgb*vec3(1.,.468,.359)*rim*softEdge*lampPower*grazing;
        // Occlude the nasal vestibules beyond the philtrum.
        outgoingLight*=1.-.587*hollow;
        outgoingLight+=vec3(.013,.007,.004)*rolledWing*(.26+.74*wbDay)*cavity;
        float slitSky=smoothstep(.0,.44,dot(wNormal,vec3(-.284,.792,.532)));
        float highlight=pow(max(0.,dot(normal,normalize(vViewPosition))),6.);
        float spillAngle=clamp(.5+.5*dot(wNormal,vec3(-.459,.367,.806)),0.,1.);
        float flushScatter=clamp(cartilage*.874+rose*.211+.19*mask,0.,1.);
        outgoingLight+=diffuseColor.rgb*vec3(.093,.021,.013)*flushScatter*spillAngle*cavity*wbDay;
        outgoingLight+=vec3(.095,.026,.011)*cartilage*grazing*(.13+wbDay*.651);
        outgoingLight+=vec3(.117,.039,.018)*grazing*capillary*(.534+wbDay);
        // The undyed facing returns a little warm light to the wrist.
        // Measure along the forearm in the neutral rig, so the edge
        // follows both wrists when the lamp passes from hand to table.
        vec3 fromCarpus=sideP-vec3(.454,.997,.182);
        float proximal=-dot(fromCarpus,vec3(.4246,-.4729,.7721));
        float wristGate=1.-smoothstep(.034,.098,length(fromCarpus));
        float bandFill=wristGate*smoothstep(-.052,.009,proximal);
        float paperDistance=length(wbLamp-wbP);
        float closePaper=1.-smoothstep(.236,.534,paperDistance);
        float turned=clamp(.45+.55*dot(wNormal,toLamp),0.,1.);
        outgoingLight+=diffuseColor.rgb*vec3(1.,.5,.272)*(.046+.087*turned)*bandFill*closePaper*(.52+.48*cavity);
        outgoingLight+=vec3(.978,.916,.792)*nail*(.004+.028*wbDay)*slitSky*(.189+.811*highlight);
        outgoingLight+=diffuseColor.rgb*(.03+.057*wbDay)*vec3(.968,.743,.659)*lowerLid*spillAngle;
        outgoingLight+=.011*vec3(1.,.514,.414)*rimLobe*(.71+.29*wbDay);
        vec3 pinnaView=normalize(cameraPosition-wbP);
        vec3 halfEar=normalize(pinnaView+normalize(vec3(-.498,.53,.662)));
        float earLustre=pow(clamp(dot(wNormal,halfEar),.0,1.),27.);
        float warmEdge=(.43+.57*spillAngle)*(.18+.82*wbDay);
        outgoingLight+=vec3(.033,.012,.006)*relief*warmEdge*(.903+.178*earPore);
        outgoingLight+=vec3(.018,.014,.013)*earLustre*earDetail*(.261+.739*wbDay);
        outgoingLight+=vec3(.022,.011,.009)*earDetail*warmEdge*(.25+.75*smoothstep(.065,.075,sideP.x));
        outgoingLight*=1.-.17*cartilageShade;
        // Diffuse transmission at the bowl of the ear. Keep the
        // deeper canal and the folded edge distinct from the cheek.
        float concha=smoothstep(.062,.071,sideP.x)*earDetail;
        outgoingLight+=vec3(.0163,.0051,.0029)*concha*(.21+.79*wbDay)*(.61+.39*earPore);
        float silhouette=.115*mask*pow(grazing,.66)*nearFace;
        outgoingLight+=diffuseColor.rgb*vec3(1.,.451,.221)*silhouette*(.054+wbDay);
        outgoingLight*=1.-.097*clamp(cheekCrease+ageMark,0.,1.)*nearFace;
        // Warm cloth fill below the face, with a cooler bank-side bounce
        // on the outer eyelids. Blocked by each brow and by the jaw.
        float riverView=smoothstep(-.4,.7,dot(wNormal,vec3(-.457,.322,.817)));
        float warmBank=smoothstep(-.31,1.,dot(wNormal,vec3(.898,-.151,.407)));
        float skylight=wbDay*clamp(cavity+.19,.0,1.);
        float flood=rail*(1.-socketB*.795-.29*lips);
        outgoingLight+=skylight*diffuseColor.rgb*flood*(riverView*vec3(.093,.143,.182)+warmBank*vec3(.131,.089,.051));
        // A little light returns from the linen facing. Keep the far
        // side of the neck in shadow and avoid a black rim under the chin.
        float oat=(.57+.28*riverView+.15*warmBank)*nearNeck;
        outgoingLight+=vec3(.872,.737,.562)*diffuseColor.rgb*oat*(.024+.078*wbDay)*(.54+.46*cavity);
        outgoingLight*=1.-.175*fleeceB;
        outgoingLight-=min(max(outgoingLight,vec3(.0)),totalSpecular*(fleeceB*.51+.27*socketB));
        outgoingLight+=vec3(.764,.853,.931)*wetMargin*(.014+.039*wbDay)*(.415+.708*riverView)*(.251+.749*toneNoise);
        outgoingLight+=vec3(.887,.933,1.)*(.17+.83*wbDay)*slitSky*(.12+.88*highlight)*(.072*waterRim+.009*bridge+.013*redLine*lips)*cavity;
        // Water and the opposite bank fill the open side of the jaw.
        // Specular follows the broad opening and falls off at the brow.
        float skyFacing=clamp(dot(wNormal,normalize(vec3(-.493,.311,.84))),0.,1.);
        float facePlane=rail*(1.-.36*socket-.46*lips);
        outgoingLight+=diffuseColor.rgb*vec3(.27,.341,.409)*facePlane*cavity*pow(skyFacing,2.1)*river*wbDay;
        outgoingLight*=1.-.087*facePlane*(1.-skyFacing);
        float babyAx=tuftX+.00062*cos(149.*wbLocal.y+.711);
        float babyThread=vn(vec2(babyAx*1187.,wbLocal.y*163.));
        float babyCrown=clamp(.376+.69*stem+.827*fadeRoot*(babyThread-.5),.041,1.184);
        outgoingLight+=vec3(.0146,.0137,.0129)*shortHair*scalp*(.25+.75*wbDay)*(.51+.49*cavity)*babyCrown;
        // Broad skylight on the bony planes under the eave. Vary the
        // response over the ridge, wings of the nose and upper cheeks.
        vec3 sheetView=normalize(cameraPosition-wbP);
        vec3 slotAxis=normalize(vec3(-.601,.242,.842));
        vec3 sheetHalf=normalize(slotAxis+sheetView);
        float warmFilm=pow(clamp(dot(wNormal,sheetHalf),.0,1.),18.);
        float sheenRidge=pow(clamp(dot(wNormal,sheetHalf),.0,1.),85.);
        float archFilm=smoothstep(1.528,1.556,sideP.y)*(1.-smoothstep(1.569,1.604,sideP.y));
        float planar=rail*(1.-.627*socketB-.168*lips)*(1.-.87*fleeceB);
        float perspire=clamp(.142+.23*archFilm+.58*bridge+.592*rollMalar+.49*damp+.234*lips,.0,1.);
        // Lamp returns on curved skin span more than the point source.
        // Reduce the sharp component only, retaining blue water fill,
        // lip sheen, brow occlusion and the separate wet eye response.
        float oilBand=clamp(.24+.53*nose+.438*rollMalar+.194*bridge,.0,1.);
        float lampCut=planar*(1.-lips)*oilBand*(.026+.489*clamp(wbWarm,.0,1.)*(1.-wbDay))*(.736+.461*cheekPores);
        outgoingLight-=min(max(outgoingLight,vec3(.0)),totalSpecular)*lampCut;
        float grease=planar*perspire*(.4+.6*cavity)*(.532+.783*toneNoise);
        vec3 mantle=mix(vec3(.934,.636,.471),vec3(.801,.887,1.),wbDay);
        float apertureGleam=(.026+.074*wbDay)*warmFilm+(.087+.122*wbDay)*sheenRidge;
        outgoingLight+=mantle*apertureGleam*grease*.378*wbDay*(.401+1.014*detail);
        // The face and the underside of the chin see different portions
        // of the opening. Keep local blood colour under the cool skylight.
        float lowJaw=(1.-smoothstep(1.414,1.459,sideP.y-.35*sideP.x))*rail;
        float lowExposure=lowJaw*smoothstep(-.31,.75,-wNormal.y);
        outgoingLight*=mix(vec3(1.),vec3(.661,.612,.604),lowExposure);
        outgoingLight*=mix(vec3(1.),vec3(1.022,.987,.959),planar*.816*wbDay);
        float cheekAxis=.19+.81*max(.0,dot(wNormal,slotAxis));
        float sideKick=clamp(.5+.5*dot(wNormal,vec3(.723,.436,-.479)),0.,1.);
        float vascular=clamp(.445*rollMalar+.469*flush+.162*nose,.0,1.);
        float tone=planar*mix(.831,1.,cheekAxis);
        outgoingLight*=1.+tone*wbDay*(.362*cheekAxis-.299*sideKick-.136);
        outgoingLight*=mix(vec3(1.),vec3(1.097,.935,.932),vascular*planar*(.486+.591*toneNoise));
        // On the skiff, the shaded side of the face sees the low open
        // hemisphere of the moving river. Jaw, neck and fingers see
        // progressively less of it. Keep the directional modelling of light
        // on the other cheek instead of raising the whole exposure.
        float reflectedBank=smoothstep(3.94,5.28,wbP.z);
        float lowerSky=clamp(dot(wNormal,normalize(vec3(.274,-.371,-.827)))*.39+.61,.14,1.);
        vec3 coolReflection=mix(vec3(.116,.142,.173),vec3(.272,.427,.529),wbDay);
        float shadowRatio=1./(1.+dot(outgoingLight,vec3(.73,5.57,1.83)));
        float shadedReturn=reflectedBank*lowerSky*shadowRatio*(.38+.62*cavity);
        outgoingLight+=coolReflection*diffuseColor.rgb*shadedReturn*(.207+.541*rail+.169*nearNeck)*(1.-.66*socket-.34*fleeceB-.46*lineLip);
        outgoingLight*=mix(vec3(1.),vec3(.928,1.043,1.164),reflectedBank*mask*(1.-.556*wbDay));
        float collar=smoothstep(1.34,1.384,wbLocal.y)*(1.-smoothstep(1.387,1.422,wbLocal.y));
        outgoingLight*=1.-.583*collar*(1.-smoothstep(.066,.104,abs(wbLocal.x)));
        // The narrow slit admits very little sky. A point on the back of
        // the mouth cannot see the same opening as the outside of the lip.
        // Positions are neutral skin coordinates, before all expressions.
        float mouthX=wbLocal.x;
        float lipFront=.14539-21.3*mouthX*mouthX;
        float shadowDrop=lipFront-wbLocal.z;
        float rima=smoothstep(.0022,.00562,shadowDrop)*(1.-smoothstep(.021,.026,abs(mouthX)));
        float pocket=rima*(1.-smoothstep(.0019,.0066,abs(wbLocal.y-seamY)))*smoothstep(.103,.12,wbLocal.z);
        float throat=smoothstep(.0056,.0182,shadowDrop)*smoothstep(.012,.032,wbLocal.z);
        throat*=1.-smoothstep(.014,.033,abs(wbLocal.y-1.449));
        throat*=1.-smoothstep(.028,.042,abs(mouthX));
        outgoingLight*=1.-max(.939*throat,.556*pocket);
        outgoingLight+=vec3(.0094,.00293,.00164)*pocket*(.86+.14*wbDay);
        // Both lips receive the bounce off the river but the upper roll
        // sees less sky. Vary the film along the actual flexing lower lip.
        float rimY=1000.*(wbLocal.y-seamY);
        float wetRoll=exp(-pow(abs(.342*(rimY+3.87-.46*sin(492.*mouthX))),2.));
        float labialDepth=smoothstep(-1.41,2.37,rimY)*lipHue;
        float sealed=1.-max(lineLip,.976*throat);
        float fleck=clamp(.36+.46*corneum+.33*ridges-.66*broke,.04,1.);
        float lowerRoll=lips*rail*wetRoll*sealed*(1.-.76*mouthSpan*mouthSpan);
        float sheenLips=lowerRoll*(.105+.303*nearFace*fleck+.23*nearFace*peakLip);
        outgoingLight*=mix(vec3(1.),vec3(.874,.898,.882),labialDepth);
        outgoingLight*=mix(vec3(1.),vec3(1.026,1.04,1.037),lowerRoll);
        outgoingLight*=1.+lipHue*nearFace*(.086*(fleck-.6)-.047*confluence);
        float lineGlint=pow(clamp(dot(wNormal,normalize(sheetView+vec3(-.446,.241,.807))),0.,1.),13.);
        outgoingLight+=mix(vec3(.011,.005,.004),vec3(.044,.043,.056),wbDay)*sheenLips*(.22+1.26*lineGlint)*(.46+.54*cavity);
        // A cool low bounce extends under a woven brim. Let the shape of
        // the moving cheek and the brim's real shadow determine its extent.
        float openSide=clamp(dot(wNormal,normalize(vec3(-.574,-.18,-.713))),0.,1.);
        float headFill=mask*reflectedBank*wbDay*(.37+.63*openSide)*(.47+.53*cavity);
        float nearBrow=1.-smoothstep(.002,.022,abs(wbLocal.y-1.521));
        float lowerEye=nearBrow*mask*smoothstep(1.485,1.509,wbLocal.y)*(1.-smoothstep(1.514,1.529,wbLocal.y));
        outgoingLight+=vec3(.031,.0231,.0214)*headFill*clamp(.94-.37*nearBrow-.61*fleeceB-.32*lineLip,.11,.94);
        outgoingLight*=mix(vec3(1.),vec3(.937,.853,.866),lowerEye*rail*(.57+.43*redness));
        float bridgeShade=exp(-pow(abs(84.*(sideP.x-.0087)),2.)-pow(abs(81.*(sideP.y-1.477)),2.))*rail;
        outgoingLight*=1.-.159*bridgeShade*(.65+.35*nearFace);
        float shadeEdge=clamp((.68+.28*rollMalar+.26*socketB)*mask*(.39+.61*cavity),0.,1.);
        outgoingLight*=mix(vec3(1.),vec3(.987,.955,.942),shadeEdge*(.79+.21*redness));
        outgoingLight*=1.-.126*nearFace*rail*poreDisk*(.7+.45*pitting);

      `:''}
      ${enamel&&!gray?`
        // Limit the light admitted through the lip gap using the distance
        // to the inner lip and angle of the visible slit. The red fill is
        // light returned from nearby tissue. Keep the ivory vertex pigment.
        float dz=max(.002,.1417-.0212*pow(abs(wbLocal.x)*1000.,2.)*.001-wbLocal.z);
        float reach=1.-smoothstep(.019,.025,abs(wbLocal.x));
        float edgeAt=1.4488+.00068*sin(wbLocal.x*162.)+.53*wbLocal.x*wbLocal.x;
        float dy=wbLocal.y-edgeAt;
        float port=reach*clamp(.000754*dz/(dz*dz+dy*dy),.0,.178);
        vec3 lining=vec3(.0198,.0069,.0041)*(.811+.189*wbDay)*(.6+.4*reach);
        outgoingLight=.00322*outgoingLight+diffuseColor.rgb*lining+
          (diffuseColor.rgb*.134+min(vec3(.089),outgoingLight)*.41)*port*(.51+.49*wbDay);
      `:''}
      ${blade&&!gray?`
        float rake=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight+=diffuseColor.rgb*vec3(.436,.662,.204)*rake*(.262+.738*wbDay)*thinLeaf*cavity*(.439+.561*lamshelter);
        outgoingLight+=vec3(.296,.302,.253)*drop*(.231+.769*skyLeaf)*(.184+.816*wbDay)*(.076+.846*lampinLight+.143*lamoval);
     `:''}
     ${jacket&&!gray?`
       // Limit hard point reflections from ramie between the raised yarns.
       // The grazing fibres still take the incident light. In the
       // compressed folds fewer fibre tips are exposed to that light.
       float grazeJ=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
       float rimJ=grazeJ*grazeJ;
       float weaveJ=clamp(.49+.074*(dye-.5)+.135*yarnShade+.286*rimJ-.136*dimple,.29,.861);
       vec3 specJ=min(totalSpecular,max(outgoingLight,vec3(0.)));
       outgoingLight-=specJ*(1.-weaveJ);
       vec3 bounceJ=min(vec3(.14),max(vec3(.0),outgoingLight))*(.082+.037*(warp-.5));
       outgoingLight+=bounceJ+diffuseColor.rgb*(.099+.213*wbDay)*rimJ*(1.-.517*linenHollow);
      `:fiber&&!gray?'outgoingLight+=diffuseColor.rgb*(.108+.224*wbDay)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);':''}
      ${tuft&&!gray?`
        float rollShine=.126+.187*whorl+.427*pearlHair+.117*wisp;
        rollShine=mix(rollShine,.079+.17*polished,bind);
        outgoingLight=max(vec3(.00031),outgoingLight-(1.-rollShine)*totalSpecular);
        vec3 napDir=normalize(vec3(.386*bend,.69,-.478)+.184*vec3(curl,fleecy,-curl));
        vec3 fibreWorld=inverseTransformDirection(normal,viewMatrix);
        vec3 facing=normalize(cameraPosition-wbP);
        vec3 skyHalf=normalize(facing+vec3(.034,.787,.616));
        float tangentLobe=exp(-16.*pow(abs(dot(napDir,skyHalf)),2.));
        float specLobe=pow(max(0.,dot(fibreWorld,skyHalf)),7.);
        float edgeLight=smoothstep(.02,.84,dot(fibreWorld,vec3(.034,.787,.616)));
        // Follow the actual deformation, including the nod over the cup.
        // The cross-product of the surface normal and the scalar gradient
        // runs down each lock. Limit grazing responses on thin cards.
        vec2 den=vec2(dFdy(roll),-dFdx(roll));
        vec2 gden=vec2(dFdy(meridian),-dFdx(meridian));
        vec3 aHair=dFdx(wbP),bHair=dFdy(wbP);
        vec3 groomA=normalize(aHair*den.x+bHair*den.y+napDir*1.e-10);
        vec3 groomB=normalize(aHair*gden.x+bHair*gden.y+napDir*1.e-10);
        vec3 sideHalf=normalize(facing+normalize(vec3(-.667,.63,-.23)));
        float anis=mix(abs(dot(groomA,sideHalf)),abs(dot(groomB,sideHalf)),fall);
        float spark=exp(-16.*pow(abs(anis-.144),2.));
        float twine=mix(abs(dot(groomA,skyHalf)),abs(dot(groomB,skyHalf)),fall);
        float secondary=exp(-19.*pow(abs(twine-.075),2.));
        float combSun=clamp(.104+.873*dot(fibreWorld,vec3(-.667,.63,-.23)),.0,1.);
        float combView=pow(1.-clamp(abs(dot(fibreWorld,facing)),.0,1.),2.);
        float coreFibre=(.557*combed+.18*whorl+.249*fleecy);
        float scatter=clamp(.41+.72*coreFibre+.38*wisp+.68*pearlHair,.28,1.991);
        scatter=mix(scatter,.348+.297*coursing+.786*polished,bind);
        vec3 glint=.0071*vec3(.971,.959,.944)*combSun*(.302+.231*combView+.639*spark);
        glint+=vec3(.0172,.0166,.0157)*(.366+.743*fleecy)*edgeLight*(.192+.39*tangentLobe+.521*specLobe+.487*secondary);
        float crownLight=smoothstep(1.424,1.539,wbLocal.y);
        float wrap=(.51+.296*fall)*(.142+.858*wbDay)*cavity*crownLight;
        glint+=vec3(.00503,.00476,.00468)*(.314+.685*fall+.81*combView)*(.746+.476*coreFibre);
        float daylightHair=(.263+.737*wbDay);
        vec3 stripHalf=normalize(facing+normalize(vec3(-.119,.263,1.)));
        float combRoot=mix(dot(groomA,stripHalf),dot(groomB,stripHalf),fall);
        float warmLong=exp(-22.*pow(abs(abs(combRoot)-.147),2.));
        float wetSheen=.653+.347*smoothstep(.21,.884,pearlHair);
        vec3 lampHalf=normalize(facing+normalize(wbLamp-wbP));
        float localRoot=mix(dot(groomA,lampHalf),dot(groomB,lampHalf),fall);
        float horizontal=exp(-13.*pow(abs(abs(localRoot)-.081),2.));
        float faceLamp=smoothstep(.0,.9,dot(fibreWorld,normalize(wbLamp-wbP)));
        float fallLamp=.264/(.25+dot(wbP-wbLamp,wbP-wbLamp));
        float heightTerm=crownLight*cavity*(.523+.477*fall);
        float hearLight=max(.0,dot(fibreWorld,normalize(vec3(-.119,.263,1.))));
        outgoingLight+=vec3(.0168,.0151,.0138)*heightTerm*hearLight*daylightHair*warmLong*wetSheen*scatter;
        outgoingLight+=vec3(.0431,.0217,.0114)*heightTerm*faceLamp*horizontal*wetSheen*fallLamp*(.54+.46*wbWarm)*scatter;
        outgoingLight+=glint*wrap*scatter*1.247;
        // Long outdoor glints track the parted locks and die off
        // across the differently combed near and far slopes.
        float undulate=.61*whorl+.47*pearlHair+.412*wisp;
        float breakUp=clamp(.836+.482*undulate+.58*(fleecy-.5),.31,1.922);
        float strandsSpec=(.16+.84*spark)*(.29+.71*combSun);
        float fibreLight=(.127+.873*wbDay)*crownLight*cavity*(.346+.654*edgeLight);
        outgoingLight+=vec3(.0076,.0079,.0084)*breakUp*fibreLight*strandsSpec;
        outgoingLight+=vec3(.0043,.0042,.0041)*breakUp*fibreLight*pow(secondary,2.)*(.26+.74*edgeLight);
        outgoingLight+=vec3(.0015,.00166,.00178)*fibreLight*combView*(.46+.47*undulate);
        vec3 hairSoft=vec3(.00314,.00304,.00311)*(.23+.77*wbDay)*(.186+.814*edgeLight)*cavity;
        outgoingLight+=hairSoft*bind*(.139+.765*polished+.621*pow(polished,2.));
        // Break a single broad highlight into smaller curved groups. The
        // routes follow the head, not an axis in screen coordinates.
        // The two charts meet on the crown. Never interpolate their
        // coordinates. Evaluate the two lobe weights separately, then
        // cross-fade them. Filter each projected strand independently.
        float chartA=roll+.00116*sin(82.*rise+13.4*roll)+.00068*sin(72.4*roll+26.81*rise);
        float chartB=meridian+.00126*sin(48.*twist+26.4*meridian)+.00106*sin(52.4*meridian+31.81*twist);
        float fA=1.-smoothstep(.00061,.00214,fwidth(chartA));
        float fB=1.-smoothstep(.00061,.00214,fwidth(chartB));
        float lineA=vn(vec2(353.*chartA+.427*whorl,51.32*rise+.618*fleecy));
        float lineB=vn(vec2(337.*chartB+.423*g1,41.73*twist+.554*g0));
        float fibersA=vn(vec2(1142.*chartA+.482*lineA,67.*rise+1.479*fleecy));
        float fibersB=vn(vec2(1037.*chartB+.861*lineB,87.*twist+.317*g2));
        float highStrand=mix(.532+fA*(fibersA-.532),.494+fB*(fibersB-.494),fall);
        float rootTone=mix(lineA,lineB,fall);
        float scatterEdge=.875+.452*(rootTone-.51)+.521*(highStrand-.487);
        float cutShift=pow(max(.0,highStrand-.29),2.)*(.04+.98*secondary+.454*spark);
        outgoingLight*=clamp(scatterEdge,.493,1.49);
        outgoingLight+=vec3(.023,.0211,.0192)*fibreLight*cutShift;
        ${groomed?`
        // Two offset lobes along the *actual* lock, split by its cuticle
        // tilt. They turn with the real fibre in both the main image and
        // the wet reflection. One warm glint follows the moving lantern.
        vec3 Tlock=normalize(wbFibre.xyz+vec3(.0,1.e-7,.0));
        float grain=wbFibre.w;
        float tilt=.053+.112*grain;
        float boundLight=(.104+.896*wbDay)*cavity*crownLight;
        float TS=dot(Tlock,skyHalf),TG=dot(Tlock,sideHalf);
        float TK=dot(Tlock,stripHalf),TL=dot(Tlock,lampHalf);
        float lobe1=TS+tilt,lobe2=TG-tilt,lobe3=TK-.073,lobe4=TL+tilt;
        float reflected=exp(-74.*lobe1*lobe1)*edgeLight
           +.646*exp(-41.*lobe2*lobe2)*combSun+.518*exp(-55.*lobe3*lobe3)*hearLight;
        float flake=.053+.473*grain+1.613*grain*grain;
        outgoingLight*=.466+.993*grain;
        outgoingLight+=vec3(.071,.056,.046)*boundLight*flake*(.128+.872*reflected);
        outgoingLight+=vec3(.105,.058,.031)*flake*heightTerm*faceLamp*exp(-47.*lobe4*lobe4)*fallLamp*(.43+.57*wbWarm);
        `:''}
      `:''}
      ${iris&&!gray?`
        // A cornea only a few pixels wide can still resolve the shape
        // of the strip of sky between the gallery and the far bank.
        // Evaluate beams and paper lights at their apparent solid angles.
        vec3 N=normalize(normal);
        vec3 skyRay=inverseTransformDirection(reflect(-normalize(vViewPosition),N),viewMatrix);
        float dx=clamp(length(fwidth(skyRay))*.431,.009,.647);
        vec3 softbox=inverseTransformDirection(normal,viewMatrix);
        float rimEye=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        float frame=.046+.954*wbDay;
        float lip=smoothstep(.044,.461,skyRay.z);
        float depthRoof=max(.0,1.418-wbP.z);
        float postDistance=max(.0,.948-wbP.z);
        float postX=wbP.x+skyRay.x*postDistance/max(.021,skyRay.z);
        float railBand=.073+dx*postDistance/max(.12,skyRay.z);
        vec3 westGap=abs(postX-vec3(-6.4,-5.266,-2.29));
        vec3 eastGap=abs(postX-vec3(2.054,4.72,6.44));
        vec3 gap=min(westGap,eastGap);
        float gapWidth=min(min(gap.x,gap.y),gap.z);
        float columns=mix(1.,smoothstep(.018,.121+railBand,gapWidth),smoothstep(0.,.175,postDistance));
        float rim=(3.61-wbP.y)*skyRay.z-depthRoof*skyRay.y;
        float aaRoof=dx*(depthRoof+1.26)+.066;
        float roofSlot=mix(smoothstep(-aaRoof,aaRoof,rim),1.,1.-smoothstep(-.13,.16,1.448-wbP.z));
        float vista=lip*roofSlot*columns*aperture(wbP,skyRay*14.);
        float bankY=skyRay.y-.287*skyRay.z+.041*sin(15.*skyRay.x);
        float sky=smoothstep(-.034-dx,.081+dx,bankY);
        float water=1.-smoothstep(-.261-dx,-.109+dx,skyRay.y);
        float glint=pow(clamp(dot(skyRay,wbKey),0.,1.),118.);
        float sheen=1.-smoothstep(.07,.351+dx,abs(skyRay.y+.396));
        float fresnel=.0168+.193*rimEye;
        vec3 daylight=mix(vec3(.162,.147,.134),vec3(.517,.741,.849)*(.23+.571*sheen),water);
        daylight=mix(daylight,vec3(1.918,2.061,2.291)*(.46+.54*skyRay.z),sky);
        daylight+=vec3(6.91,5.724,3.78)*glint*sky;
        vec3 catchLight=fresnel*frame*mix(vec3(.114,.071,.041),daylight,vista);
        // A single narrow bright opening in the skyline, reflected only
        // where the sight line clears the gallery. Integrate it over a
        // pixel footprint to avoid a spray of white points when moving.
        vec2 opening=skyRay.xy-vec2(-.288,.193);
        float rise=opening.y-.301*opening.x;
        float cc=abs(rise+.0051*sin(39.4*opening.x));
        float g1=1.-smoothstep(.014,.067+.964*dx,cc);
        float g2=1.-smoothstep(.056,.136+.81*dx,abs(opening.x));
        float saw=smoothstep(-.023,.006+dx,opening.x-.23*rise)+.53*(1.-smoothstep(-.053,-.019+dx,opening.x-.23*rise));
        float integrated=.052/max(.052,dx);
        catchLight+=vec3(.923,1.041,1.158)*g1*g2*saw*integrated*sqrt(vista)*frame;
        // The keeper often looks down. In that pose the upper portion
        // of the cornea sees water, not the open sky. Reflect the far
        // cut in the roof line in the water with a broader, weaker lobe.
        // Bound the ray by the canal and the gallery opening in metres.
        vec3 waterHit=wbP+skyRay*(wbP.y/max(.021,-skyRay.y));
        float dz=dx*wbP.y/max(.078,skyRay.y*skyRay.y);
        float inCanal=smoothstep(3.197-dz,3.626+dz,waterHit.z)*(1.-smoothstep(11.963-dz,12.437+dz,waterHit.z));
        float bridgeFace=1.-smoothstep(.6,4.86,abs(waterHit.x+2.34));
        float hit=inCanal*vista*water*frame;
        float glimmer=.296+.011*sin(wbTime*1.43+.26*waterHit.x)+.007*sin(1.26*waterHit.z-.676*wbTime);
        vec2 streakLoc=skyRay.xy-vec2(-.416,-glimmer);
        float streakArea=abs(streakLoc.y+.247*streakLoc.x);
        float strip=(1.-smoothstep(.013,.056+dx,streakArea))*(1.-smoothstep(.031,.095+dx,abs(streakLoc.x)));
        float damper=min(1.,.062/max(.021,dx));
        catchLight+=hit*vec3(.576,.697,.746)*(.017+.323*strip*damper*damper*(.207+.793*bridgeFace));
        float bankRim=1.-smoothstep(.0,.044+dx,abs(bankY+.013));
        catchLight+=vec3(.019,.022,.028)*integrated*vista*bankRim*frame;
        float gallery=(1.-smoothstep(.016,.094+.88*dx,abs(skyRay.y-.108-.031*skyRay.x)));
        float pane=smoothstep(.022,.122+dx,abs(skyRay.x-.266));
        float slit=1.-smoothstep(.156,.716+dx,abs(skyRay.x+.087));
        catchLight+=vec3(.058,.072,.093)*gallery*pane*slit*(.35+.65*integrated)*vista*frame;
        // The handheld light and all seven pendant centres are taken
        // from the live stage. Fade at the wall and below pixel scale.
        for(int l=0;l<8;l++){
           vec3 paper=(l==7?wbLamp:wbPend[l])-wbP;
           float along=dot(skyRay,paper);
           if(along<=.0)continue;
           float radius=l==7?.114:.164;
           float ring=length((paper-skyRay*along)*vec3(1.,.754,1.));
           float aa=dx*along;
           float reach=radius/(radius+max(.0,aa-.47*radius));
           float seen=1.-smoothstep(max(.0,.833*radius-aa),radius+aa,ring);
           float spread=seen*reach*aperture(wbP,paper)*(.776+.224*(1.-smoothstep(.0,radius,ring)));
           // Paper and wick contribute to the same glint. Allow a hot
           // centre, but keep the dimmer shell in the lamp's silhouette.
           float core=1.-smoothstep(.02*radius,.666*radius+aa,ring);
           float innerFalloff=core*radius/(radius+1.3*aa);
           float glow=(l==7?.054+.245*wbWarm:.036+.229*wbWarm)*
                      (.368+.623*innerFalloff);
           catchLight+=vec3(1.,.463,.173)*spread*glow;
        }
        outgoingLight+=diffuseColor.rgb*vec3(.064,.061,.057)*(.447+.553*wbDay);
        // Narrow highlights through the lid opening. Attenuate broad
        // rectangular returns on the sclera and the sides of the cornea.
        float visibleDome=1.-smoothstep(.49,1.38,rho);
        float arcLight=(.228+.772*lidSpace)*(.337+.663*upperShadow);
        float glisten=(.047+.953*visibleDome)*(.157+.843*sqrt(arcLight));
        float smear=.437+.563*smoothstep(-1.4,2.46,shadeMargin);
        float tear=(.28+.72*wbDay)*moisture*(.17+.83*glint)*smear;
        outgoingLight*=mix(vec3(.686,.503,.428),vec3(1.),arcLight);
        // Retain a small wet response. A point-source delta under an
        // eyelid should not light half of the sclera at two pixels per iris.
        vec3 glitter=totalSpecular*mix(vec3(.391,.326,.271),vec3(.712),irisMask);
        float peakGlitter=max(max(glitter.r,glitter.g),glitter.b);
        outgoingLight=max(vec3(.00061),outgoingLight-totalSpecular*.912)*orbitVisibility;
        outgoingLight+=vec3(.014,.015,.017)*(1.-irisMask)*(.68+.32*wbDay)*orbitVisibility*lidSpace;
        outgoingLight+=glitter*(.33+.67*arcLight)/(1.+14.18*peakGlitter);
        vec3 glade=mix(vec3(.69,.326,.124),vec3(.82,.931,1.),wbDay);
        float twinkle=vn(vec2(.513*cx+.3*softbox.x,.76*softbox.y));
        outgoingLight*=1.-.087*tearLip-.229*lashCover;
        outgoingLight+=glade*(.084*tear+.004*tearLip+.035*moisture*pow(twinkle,3.))*(.331+.669*frame);
        outgoingLight+=corner*vec3(.019,.008,.005)*smear;
        outgoingLight+=vec3(.041,.033,.029)*duct*corner*moisture*orbitVisibility*(.16+.84*wbDay);
        float deepIris=irisMask*corona*(.159+.841*wbDay)*(1.-pupil)*orbitVisibility;
        float lowerIrisArc=(1.-smoothstep(-.272,.433,globe.y))*(.63+.831*streak);
        float pool=1.-smoothstep(.04,.857,length((globe-vec2(-.18,-.46))*vec2(.91,1.31)));
        float irisEdge=1.-smoothstep(.051,.209,abs(rho-.884-.031*(streak-.5)));
        outgoingLight*=1.-(.117+.058*upperShadow)*irisEdge-.083*corner;
        // Fibres deep to the tear film lose contrast as the lid closes.
        outgoingLight+=vec3(.0097,.0051,.0026)*deepIris*streak*lowerIrisArc*orbitVisibility;
        outgoingLight+=vec3(.047,.019,.0048)*pool*deepIris*(.388+.611*fibre);
        float meniscusLight=smear*moisture*lidSpace*(.41+.59*abs(sin(.214*cx+.69)));
        outgoingLight+=vec3(.019,.022,.026)*meniscusLight*(.224+.776*wbDay);
        outgoingLight+=deepIris*(.073+.212*lowerIrisArc)*irisBase;
        // Sky visible to the cornea is limited by the woven brim and the
        // upper lid. Suppress the broad white surround, retain a restrained
        // catch from below the brim and the faint lower iris return.
        float orbitShade=clamp(.29+.71*arcLight,.0,1.);
        float scleraShade=mix(.613+.342*orbitShade,.232+.164*orbitShade,wbBrim);
        float irisShade=mix(.926+.14*orbitShade,.741+.21*orbitShade,wbBrim);
        outgoingLight*=mix(scleraShade,irisShade,irisMask);
        float gapHorizon=1.-smoothstep(-.263,.13,skyRay.y);
        // Keep the pinpoint return, with a weaker diffuse wash on the
        // limbus. Use lid separation in millimetres, so thin closing
        // slivers are not overlit by the reflected opening.
        float stopLight=smoothstep(-.21,1.73,shadeMargin)*smoothstep(-.56,.89,tearDelta);
        float lobeEnergy=dot(catchLight,vec3(.26,.67,.07));
        float fineCatch=smoothstep(.029,.156,lobeEnergy);
        float orbitDepth=mix(.381,1.,stopLight);
        // Outdoor luminance seen through the open gallery is reflected by
        // the upper cornea. Broaden only the sky lobe. The lamp, the
        // finite patch of moving water and the small lid returns stay live.
        float skyLevel=smoothstep(-.128,.428,skyRay.y);
        float openArc=(.066+.934*skyLevel)*(.614+.386*smoothstep(.12,.92,skyRay.z));
        float lightThrough=visibleDome*orbitVisibility*smear*(.17+.83*stopLight);
        float onUpper=1.-smoothstep(.51,.98,abs(globe.x));
        float openEye=lightThrough*onUpper*wbDay*(.019+.687*vista*frame)*openArc;
        float underRim=mix(1.,.334,wbBrim);
        outgoingLight+=vec3(.038,.054,.068)*openEye*underRim;
        outgoingLight+=irisMask*orbitVisibility*orbitDepth*vec3(.023,.019,.015)*(.33+.67*wbDay)*(.67+.33*lowerIrisArc)*(1.-.762*pupil);

        vec3 gleam=catchLight*glisten*mix(1.38,.237+.287*gapHorizon,wbBrim);
        gleam*=mix(.581,1.183,fineCatch)*(.248+.752*orbitDepth);
        outgoingLight*=mix(vec3(1.),vec3(.906,.744,.658),irisMask*(.438+.562*wbDay));
        outgoingLight*=.838+.162*orbitDepth;
        outgoingLight+=irisMask*deepIris*vec3(.0172,.0059,.0022)*(.274+.68*fibre)*(.125+.819*lowerIrisArc);
        outgoingLight+=vec3(.0114,.0089,.0068)*smear*moisture*(.219+.781*orbitVisibility);
        
        // Keep the sclera subdued in the canopy shadow while returning
        // some of the lateral skylight visible beneath the woven brim.
        float clearWhite=(1.-irisMask)*(1.-.76*corner)*orbitVisibility*smear;
        outgoingLight+=vec3(.078,.078,.093)*wbDay*clearWhite*(.31+.69*stopLight)*(.516-.071*wbBrim);
        float corneaShade=1.-smoothstep(.213,2.35,shadeMargin);
        outgoingLight*=1.-.132*corneaShade;
        vec3 crescent=vec3(.012,.009,.0057)*(.33+.67*wbDay)*irisMask*orbitVisibility*lowerIrisArc*(1.-pupil);
        float tint=smoothstep(.29,.84,irisMask);
        outgoingLight+=crescent*(.47+.53*streak);
        gleam*=mix(vec3(.656,.612,.539),vec3(.988,.914,.862),fineCatch);
        outgoingLight*=mix(vec3(1.),vec3(1.024,1.,.917),tint);
        // Pigment is under the front surface. Let the upper eyelid
        // shadow the iris fibres, not the reflection on the tear film.
        float pall=1.-smoothstep(1.07,1.47,rho);
        float umbrella=smoothstep(-.36,5.2,shadeMargin);
        float tract=smoothstep(.284,.651,rho)*(1.-smoothstep(.79,1.05,rho));
        float pigment=clamp(.406+.279*umbrella+.162*tract+.071*streak,.0,1.);
        float innerLid=.712+.288*smoothstep(.06,3.97,shadeMargin);
        vec3 irisTint=vec3(pigment,pigment*.949,pigment*.905);
        outgoingLight*=mix(vec3(innerLid*(.873+.046*wbBrim)),irisTint,pall);
        // A thin pool at the lower lid picks up the two banks of light.
        // Integrate the arc over the current pixel and follow lid travel.
        float footprint=clamp(.58*fwidth(tearDelta),.099,2.34);
        float brimWindow=mix(1.,.493,wbBrim);
        float edgeWidth=min(.443,.187+.114*innerSac);
        float lowerFilm=(1.-smoothstep(.0,edgeWidth+footprint,abs(tearDelta-.019)))*edgeWidth/(edgeWidth+footprint);
        vec3 tearTint=mix(vec3(.098,.051,.026),vec3(.151,.173,.187),wbDay);
        outgoingLight+=tearTint*lowerFilm*stopLight*brimWindow*(.38+.62*smoothstep(-.21,.41,softbox.z))*(.131+.724*twinkle*twinkle);
        // A broad, cool outdoor return on the upper cornea. Keep the
        // warm pinpoint from paper lamps separate from iris pigment.
        float wash=lightThrough*onUpper*skyLevel*wbDay*brimWindow;
        float apertureLight=(.153+.847*sqrt(vista))*(.231+.769*openArc);
        vec3 blueReturn=vec3(.043,.057,.071)*wash*apertureLight;
        outgoingLight+=blueReturn+vec3(.0038,.0045,.0053)*visibleDome*frame*lidSpace*orbitVisibility;
        gleam*=mix(.964,.759,wbBrim)*(.736+.264*stopLight);
        // The side opening of the covered walk is bright below the brim.
        // Resolve the thin reflection against the projected pixel width.
        vec2 quayRay=skyRay.xy-vec2(-.371,.138);
        float footprintQ=clamp(.713*length(fwidth(skyRay.xy)),.009,.42);
        float doorWidth=.107+footprintQ;
        float limb=1.-smoothstep(.025,doorWidth,length(quayRay*vec2(.618,1.21)));
        float canopy=wbBrim*smoothstep(.34,.72,-skyRay.z)*limb*(.107/doorWidth);
        gleam+=vec3(.334,.423,.491)*canopy*lightThrough*wbDay*stopLight;
        outgoingLight=min(vec3(1.04),outgoingLight+gleam+rimEye*.0025*frame);
      `:''}
      ${!gray&&(skin||twill)?`
        // The lower rim sees the dark seat fabric instead of the sky.
        // Use the same narrow penumbra on both contacting surfaces.
        if(abs(wbP.y-wbLap[0].y)<.09){
          float occ=0.;
          for(int i=0;i<10;i++){
            vec4 site=wbLap[i];
            vec3 d=wbP-site.xyz;
            float extent=length(d*vec3(1.,1.32,1.));
            occ=max(occ,site.w*(1.-smoothstep(.0013,.0161,extent)));
          }
          outgoingLight*=1.-${skin?'.83':'.57'}*occ;
        }
      `:''}
      ${gray?'outgoingLight-=totalEmissiveRadiance;':''}
      #include <opaque_fragment>
    `)
    if(config.eco&&!gray){
       // Keep the original BSDF on cloth, clear coats, skin, eyes and any
       // material with an additional lobe. For ordinary surfaces use a
       // rational Smith visibility term. The Fresnel and energy split are
       // shared by diffuse and specular lighting.
       const face=T.ShaderChunk.lights_physical_pars_fragment
       const head=face.indexOf('void RE_Direct_Physical(')
       const start=face.indexOf('{',head)+1
       const end=face.indexOf('void RE_IndirectDiffuse_Physical',start)
       const tail=face.lastIndexOf('}',end)
       if(head<0||start<=head||tail<=start)throw Error('Review direct lighting for this Three release')
       if(!skin&&!iris&&!silk&&!jacket&&!twill){
         const reduced=face.slice(0,start)+`
          #if defined(USE_SHEEN) || defined(USE_CLEARCOAT) || defined(USE_DIFFUSE_ROUGHNESS) || defined(USE_RETROREFLECTION) || defined(USE_IRIDESCENCE) || defined(USE_ANISOTROPY)
            ${face.slice(start,tail)}
          #else
            float nl=clamp(dot(geometryNormal,directLight.direction),0.,1.);
            float nv=clamp(dot(geometryNormal,geometryViewDir),0.,1.);
            vec3 halfway=normalize(directLight.direction+geometryViewDir);
            float nh=clamp(dot(geometryNormal,halfway),0.,1.);
            float vh=clamp(dot(geometryViewDir,halfway),0.,1.);
            float r=material.roughness*material.roughness;
            float denom=nh*nh*(r*r-1.)+1.;
            float smith=.5/max(.001,mix(2.*nl*nv,nl+nv,r));
            float spec=smith*(r*r)/max(1.e-10,denom*denom);
            vec3 f=F_Schlick(material.specularColor,material.specularF90,vh);
            vec3 energy=directLight.color*(nl*RECIPROCAL_PI);
            reflectedLight.directDiffuse+=energy*material.diffuseContribution*(1.-f);
            reflectedLight.directSpecular+=energy*spec*f*material.multiScatteringCompensation;
          #endif
         `+face.slice(tail)
         code.fragmentShader=code.fragmentShader.replace('#include <lights_physical_pars_fragment>',reduced)
       }
       const ao=code.fragmentShader.indexOf('float localVisibility(float z)')
       const exit=code.fragmentShader.indexOf('return ao/weight;',ao)
       if(ao>=0&&exit>ao){
          code.fragmentShader=code.fragmentShader.slice(0,ao)+`
            float localVisibility(float z){
               if(cameraPosition.y<0.||z>26.)return 1.;
               vec2 uv=gl_FragCoord.xy/wbSize;
               float weight=.044,ao=.044;
               for(int k=0;k<4;k++){
                 vec2 off=vec2(float(k%2),float(k/2))-.5;
                 vec2 tap=textureLod(wbOcclusion,uv+off*wbTexel*1.31,0.).rg;
                 float depth=(tap.y-z)/(.0056+.0054*z);
                 float w=1./(1.+depth*depth);
                 weight+=w;ao+=w*tap.x;
               }
          `+code.fragmentShader.slice(exit)
       }
    }
    if(config.eco&&!gray&&config.style==='quay'&&!iris&&!tea&&!enamel){
       // Full-size forward path for integrated GPUs. Use the model's maps,
       // colour, tangent frame, joints, morphs, true silhouettes, daylight,
       // window occlusion, local lights and moving reflection cameras.
       const begin=physical.indexOf('#include <lights_physical_fragment>')
       const suffix=physical.indexOf('#include <opaque_fragment>',begin)
       if(begin<0||suffix<=begin)throw Error('Check compact shader binding')
       const figure=skin?`
        // Rest-space landmarks shared by the two animated heads and hands.
        // Thin pore and whisker bands are mip filtered in the low-power path.
       vec3 sideP=vec3(abs(wbLocal.x),wbLocal.yz);
       float mask=smoothstep(1.397,1.424,wbLocal.y)*smoothstep(.046,.122,wbLocal.z);
       float upperLid=1.-smoothstep(.09,1.,length((sideP.xy-vec2(.031,1.526))*vec2(36.,66.)));
       float socket=1.-smoothstep(.18,1.,length((sideP.xy-vec2(.031,1.519))*vec2(34.,49.)));
       float flush=1.-smoothstep(.08,1.,length((sideP.xy-vec2(.043,1.49))*vec2(32.,39.)));
       // Neutral-mesh vermilion border and aperture, in metres, sampled
        // across the centre, at x=9 mm and at x=18 mm. Keep the cleft with
        // the mouth as the corners rise. Dye falls off before the philtrum.
        float mouthSpan=clamp(sideP.x/.0222,0.,1.);
        float padY=.00062*exp(-pow(abs(sideP.x-.00647)*241.3,2.))-.000632*exp(-pow(sideP.x*283.1,2.));
        float seamY=1.44909+.00212*mouthSpan*mouthSpan+padY+.00034*sin(wbLocal.x*201.);
        float archY=.0011*exp(-pow(abs(sideP.x-.006)*219.,2.));
        float edgeY=mix(.00924,.0111+archY,smoothstep(-.001,.001,wbLocal.y-seamY));
        float lips=(1.-smoothstep(.65,1.147,length(vec2(mouthSpan,(wbLocal.y-seamY)/edgeY))))
                    *smoothstep(1.434,1.441,wbLocal.y);
       float nose=1.-smoothstep(.17,1.,length((sideP.xy-vec2(.003,1.481))*vec2(61.,83.)));
        vec2 tissueUV=wbLocal.xy+vec2(.61,.166)*wbLocal.z;
        float freckle=coatNoise(tissueUV*288.);
        float detail=coatNoise(tissueUV*1827.);
        float toneNoise=coatNoise(tissueUV*41.9);
        float rail=smoothstep(.106,.14,wbLocal.z)*mask;
        float jaw=(1.-smoothstep(1.46,1.485,wbLocal.y))*smoothstep(1.401,1.438,wbLocal.y)*(1.-lips);
        float stubble=(1.-smoothstep(1.443,1.477,wbLocal.y-.034*sideP.x))*(1.-lips)*mask*.739;
       vec2 inlet=vec2(sideP.x-.00884-.192*(.14518-sideP.z),sideP.z-.14518);
       float hollow=(1.-smoothstep(.59,1.13,length(inlet*vec2(247.,229.))))*(1.-smoothstep(1.4834,1.4871,sideP.y))*smoothstep(1.474,1.4773,sideP.y);
        diffuseColor.rgb*=vec3(.733,.704,.691)*(.827+.086*freckle+.081*detail+.118*toneNoise);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.208,.105,.087),hollow);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.94,.83,.81),rail*socket);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.044,.94,.911),mask*min(1.,flush+nose));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.837,.829,.863),rail*jaw);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.757,.753,.811),rail*lips);
        diffuseColor.rgb*=1.-.52*rail*lips*(1.-smoothstep(.00012,.00113,abs(sideP.y-seamY)));
        float age=toneNoise;
       float curlX=wbLocal.x;
       float roots=1.5677+.0033*pow(abs(sin(41.*curlX+.391)),2.)+.00117*sin(149.*curlX-.468)
          -.016*smoothstep(.044,.061,sideP.x)+.00074*sin(221.*curlX)+.0017*sin(78.*curlX-.51);
       float scalp=smoothstep(.074,.108,wbLocal.z)*(1.-smoothstep(.055,.066,sideP.x));
        float stem=coatNoise(wbLocal.xy*vec2(1358.,313.));
        diffuseColor.rgb*=1.-.89*scalp*smoothstep(roots-.0028,roots+.0051,wbLocal.y+.005*(stem-.5));
        float damp=(nose+.57*flush+.45*upperLid+lips)*mask;
       float sx=sign(wbLocal.x),bx=sideP.x;
       float bt=clamp((bx-.0108-.00043*sx)/.0383,.0,1.);
       float seat=1.5307+.00326*sin(bt*3.28)-.00029*sx-.00145*bt+.00044*sin(213.*bx+.86*sx);
       float yb=(sideP.y-seat+.00024-.00148*(1.-bt)+.000213*sx)*1000.;
       float browZone=rail*smoothstep(.0058,.0191,bx)*(1.-smoothstep(.039,.054,bx));
       float strokeY=yb+1.296*(freckle-.45)+.85*(detail-.5);
       float shadeB=exp(-pow(abs(strokeY)/max(1.,2.947-1.35*bt),2.));
       float hairsB=coatNoise(vec2(664.*bx+.276*yb*(2.*bt-.94),158.*sideP.y));
       float fleeceB=shadeB*browZone*clamp(.459+.18*hairsB+.171*(toneNoise-.53),0.,1.);
       float socketB=browZone*exp(-pow(abs(yb+1.6)*.149,2.));
       diffuseColor.rgb*=mix(vec3(1.),vec3(.356,.332,.301),fleeceB);
       diffuseColor.rgb*=1.-.109*socketB;
       damp*=1.-.7*socketB;
        float beard=${portrait?'wbCharacter.y':'.36'};
        float weathered=${portrait?'wbCharacter.x':'.465'}*mask;
        diffuseColor.rgb*=1.-.36*stubble*beard*(.6+detail)-.082*weathered*toneNoise;
        diffuseColor.rgb*=1.-.17*(1.-smoothstep(.001,.004,abs(sideP.y-1.507)))*socket*rail;
       float nail=0.,capillary=0.,plateRadius=0.,plateSlope=0.;
       vec3 jointSlope=vec3(0.);
       float handRegion=smoothstep(.388,.426,sideP.x)*(1.-smoothstep(1.,1.052,sideP.y));
       float palmAA=length(fwidth(sideP))*1000.;
       if(handRegion>.0){
          vec3 digit=sideP*1000.;
          float tissue=coatNoise(vec2(digit.y-.461*digit.x,digit.z+.214*digit.x)*.391);
          float textureFade=1.-smoothstep(.36,1.71,palmAA);
          float softFade=1.-smoothstep(1.03,4.81,palmAA);
          vec4 bed=vec4(9.,9.,.0,95.);
          plateAt(bed,digit,vec3(415.01,958.93,300.32),vec3(-0.43,-0.63,0.64),vec3(-0.47,0.77,0.44),vec2(6.10,6.38));
          plateAt(bed,digit,vec3(484.89,916.84,333.19),vec3(-0.02,-0.77,0.64),vec3(0.72,0.43,0.54),vec2(5.01,6.41));
          plateAt(bed,digit,vec3(511.00,888.89,314.58),vec3(0.06,-0.70,0.72),vec3(0.85,0.42,0.33),vec2(5.21,6.35));
          plateAt(bed,digit,vec3(524.97,879.09,283.88),vec3(0.20,-0.79,0.59),vec3(0.87,0.41,0.26),vec2(4.92,5.93));
          plateAt(bed,digit,vec3(518.76,884.61,246.96),vec3(0.02,-0.68,0.73),vec3(0.94,0.26,0.22),vec2(4.22,5.14));
          // Each nail has its own long axis in the neutral mesh. Tilt the
          // lunula and vary the flat end on the thumb and fourth digit.
          float nailGroup=step(442.,digit.x);
          float nailRing=1.-smoothstep(7.,13.,abs(digit.z-283.9));
          float nailSmall=1.-step(263.,digit.z);
          float nailFirst=step(326.,digit.z);
          float mirrorSign=sign(wbLocal.x);
          vec2 bedUV=bed.xy;
          float yawNail=.051*nailFirst-.059*nailRing+.118*nailSmall-.034*mirrorSign;
          bedUV.x+=bedUV.y*yawNail+.071*(tissue-.5);
          bedUV.y-=.061*nailFirst-.028*nailSmall+.041*bedUV.x*mirrorSign;
          bedUV.x*=1.051-.076*bedUV.y+.028*tissue+.074*nailRing;
          bedUV.y*=.988+.059*nailFirst+.016*nailGroup;
          vec2 tangentCap=vec2(.191+.081*(1.-nailGroup),.292+.052*nailSmall);
          float closedNail=length(max(abs(bedUV)-tangentCap,.0)/(vec2(1.)-tangentCap));
          float rounded=mix(closedNail,length(bedUV*vec2(1.033,.997)),.39*(1.-smoothstep(-.93,.371,bedUV.y)));
          float edgeWidth=.048+.119*min(2.65,palmAA);
          float bedFace=bed.z*softFade;
          nail=(1.-smoothstep(1.-edgeWidth,1.+edgeWidth,rounded))*bedFace;
          float seam=(rounded-1.058)/(.181+edgeWidth);
          float cuticle=exp(-1.965*seam*seam)*bedFace;
          float smileEdge=bedUV.y+.186*bedUV.x*bedUV.x+.052*tissue+.031*sin(7.14*bedUV.x-1.83*digit.z);
          float ivory=smoothstep(.826-.041*nailSmall,.944,smileEdge);
          float crescent=1.-smoothstep(.228,.368,length((bedUV-vec2(.031,-1.05))*vec2(.574,1.488)));
          float fineRidge=1.-smoothstep(.103,.361,palmAA);
          float nailLines=sin(52.*bedUV.x+.636*tissue+.696*bedUV.y)*fineRidge;
          float embedded=bedFace*exp(-2.7*pow(abs(rounded-1.186)/(.193+edgeWidth),2.));
          diffuseColor.rgb*=1.-.213*cuticle;
          diffuseColor.rgb*=1.+handRegion*(.176*(tissue-.5)+.082*(freckle-.5)*textureFade);
          vec3 keratin=mix(diffuseColor.rgb,vec3(.493,.216,.189),.334);
          keratin=mix(keratin,vec3(.821,.653,.493),ivory*.46+crescent*.163);
          keratin*=mix(vec3(1.),vec3(.939,.807,.793),.735*smoothstep(.29,1.,rounded));
          diffuseColor.rgb*=mix(vec3(1.),vec3(.925,.739,.687),.37*embedded);
          diffuseColor.rgb=mix(diffuseColor.rgb,keratin*(1.+.032*nailLines),nail);
        }
       `:''
       const prefix=(skin||tuft||clothBolt||name==='silk'||name==='Heartwood'||name==='Indigo binding'||name==='Oat linen')?
         physical.slice(0,begin).replace('#include <color_fragment>','#include <color_fragment>\n{\n'+(skin?figure:tuft?`
           float backHead=1.-smoothstep(.028,.086,wbLocal.z);
           float comb=wbLocal.x+mix(-.13,.32,backHead)*wbLocal.z+.066*wbLocal.y+.0022*sin(54.*wbLocal.y-31.*wbLocal.x);
           float wisp=coatNoise(vec2(comb*445.,wbLocal.y*29.));
           float root=coatNoise(vec2(comb*1128.+wisp*.53,wbLocal.y*81.));
           ${undercoat?'diffuseColor.a*=.038+.962*smoothstep(-.018,.275,wbTea.x+.158*(wisp-.5)+.109*(root-.5));':''}
           ${name==='Hair'?`
           diffuseColor.a*=.079+.921*smoothstep(-.079,.894,wbTea.x+.428*(wisp-.5)+.307*(root-.5));
           float fore=wbLocal.z;
           float lowerTip=1.4958+.0167*(1.-smoothstep(.054,.070,fore))+.007*smoothstep(.075,.098,fore)
                      +.030*smoothstep(.090,.105,fore)+.00174*sin(fore*471.+sign(wbLocal.x))+.0013*sign(wbLocal.x);
           float templeLayer=smoothstep(.054,.067,fore)*(1.-smoothstep(.094,.109,fore))*smoothstep(.051,.063,abs(wbLocal.x));
           float coverage=smoothstep(.0008,.0121,wbLocal.y-lowerTip+.008*(wisp-.5)+.007*(root-.5));
           diffuseColor.a*=mix(1.,.041+.959*coverage,templeLayer);
           `:''}
           diffuseColor.rgb*=.426+.712*wisp+.425*root;
       `:change)+'\n}\n'):physical.slice(0,begin)
       const detail=`
         uniform highp sampler2D wbFixed;
         uniform sampler2D wbSpeck,wbWash;
         float coatNoise(vec2 uv){return texture2D(wbSpeck,uv/512.).r;}
         float cutout(vec3 receiver,vec3 ray){
           float dz=-1.24-receiver.z;
           if(dz*(dz-ray.z)>=0.)return 1.;
           vec2 p=receiver.xy+ray.xy*(dz/ray.z);
           float service=(1.-smoothstep(1.63,1.74,abs(p.x)))*smoothstep(1.773,1.836,p.y)*(1.-smoothstep(3.261,3.32,p.y));
           float door=max(1.-smoothstep(.629,.739,abs(p.x+3.043)),1.-smoothstep(.633,.768,abs(p.x-3.227)));
           return max(service,door*(1.-smoothstep(3.26,3.367,p.y))*smoothstep(.91,1.03,p.y));
         }
         float lampGate(vec3 r,float invRadius,int row){
           vec3 a=abs(r);
           float z;
           vec2 uv;
           float face;
           if(a.x>=max(a.y,a.z)){
              face=r.x>=0.?0.:1.;z=a.x;uv=vec2(sign(r.x)*r.z,r.y);
           }else if(a.y>=a.z){
              face=r.y>=0.?2.:3.;z=a.y;uv=vec2(-r.x,-sign(r.y)*r.z);
           }else{
              face=r.z>=0.?4.:5.;z=a.z;uv=vec2(-sign(r.z)*r.x,r.y);
           }
           uv=(vec2(face,float(row))+.5+uv*(.5/1.164)/max(z,.001))/vec2(6.,7.);
           float d=1./invRadius;
           vec2 mean=textureLod(wbFixed,uv,1.48).zw;
           float q=-exp(-2.13*(d-2.23-.007-d*.003));
           float var=max(mean.y-mean.x*mean.x,.0007*q*q);
           float err=max(0.,q-mean.x);
           float lit=var/(var+err*err);
           return mix(.116,1.,lit)*(1.-.606*smoothstep(.514,.943,abs(r.y)*invRadius));
         }
         float glintAt(vec3 n,vec3 v,vec3 l,float cv,float cl,float gloss){
           float h=clamp(dot(n,normalize(v+l)),0.,1.);
           float w=h*h*(gloss*gloss-1.)+1.;
           return min(21.,cl*.5*gloss*gloss/max(.0000001,w*w*mix(2.*cl*cv,cl+cv,gloss)));
         }
       `
       const coat=`
        vec3 P=wbP;
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 V=normalize(vViewPosition);
        vec3 eye=V*mat3(viewMatrix);
        vec2 xz=P.xz+vec2(.132,1.038)*P.y;
        float cv=clamp(dot(normal,V),.0004,1.);
        float moisture=0.;
        float noise=coatNoise(xz*7.6);
        float chip=coatNoise(xz*252.);
        float wetness=wbWet*smoothstep(.71,1.734,P.z);
        float film=0.;
        ${stone?`
          float flatness=smoothstep(.34,.945,abs(N.y));
          float runoff=1.-smoothstep(.014,.147,abs(fract((P.x+5.50)/2.183+.5)-.5)*2.183);
          float line=1.-smoothstep(.016,.32,P.y);
          float pits=coatNoise(xz*vec2(3.73,1.78)+noise*.31);
          float fill=smoothstep(.397,.693,.68*pits+.32*noise+.164*chip-.059+.215*runoff);
          float apron=smoothstep(.694,1.351,P.z)*(1.-smoothstep(3.596,3.746,P.z))*(1.-smoothstep(.976,1.004,P.y))*(1.-smoothstep(6.93,7.85,abs(P.x)));
          moisture=clamp(wetness*(.192+.84*fill+.256*runoff)*mix(.177,1.,flatness)+.61*line,.0,1.);
          film=smoothstep(.183,.521,moisture)*apron*flatness*(.523+.477*fill);
          float algae=smoothstep(.46,.75,noise+.226*runoff)*(.37*line+.25*apron*runoff+.34*apron*(1.-flatness));
          diffuseColor.rgb*=mix(vec3(.864,.931,.977),vec3(.519,.61,.657),moisture)*(.773+.31*chip+.197*noise);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.31,.56,.29),algae);
          diffuseColor.rgb*=1.+.136*apron;
          roughnessFactor=mix(max(.56,roughnessFactor),.09+.146*noise,moisture);
        `:''}
        ${wood?`
          float coat=coatNoise(vec2(254.*wbLocal.x+37.*wbLocal.z,37.*wbLocal.y));
          float soffit=smoothstep(3.29,3.51,P.y)*(1.-smoothstep(1.65,2.16,P.z))*(1.-smoothstep(7.14,8.06,abs(P.x)));
          float age=wbWear*smoothstep(.53,.791,.63*coat+.37*noise);
          float sheenWood=.24+.296*noise+.39*max(0.,1.-abs(P.y-1.771)*12.)-.42*age;
          moisture=wetness*(1.-smoothstep(1.28,2.84,P.y))*noise*.67;
          diffuseColor.rgb*=vec3(1.164,1.121,1.044)*(.84+.27*noise+.04*chip-.23*moisture)*mix(vec3(1.),vec3(1.423,1.319,1.24),age);
          roughnessFactor=mix(clamp(.79*roughnessFactor+.05-.26*sheenWood-.53*moisture,.19,.87),.65+.14*coat,soffit);
          ${name==='lattice'?'diffuseColor.rgb*=vec3(1.91,1.18,1.04);':''}
        `:''}
        ${post?`
          float grain=coatNoise(wbTea*vec2(243.,11.))-.5;
          diffuseColor.rgb*=1.+.46*grain;
        `:''}
        ${bronze?`
          float grain=coatNoise((wbLocal.xy+wbLocal.z*vec2(.677,.369))*756.);
          float oxide=smoothstep(.527,.779,.659*noise+.238*chip+.103*grain)*wbWear;
          diffuseColor.rgb*=mix(vec3(1.286,1.096,.839),vec3(.276,.486,.352),oxide)*(.724+.389*chip+.189*grain);
          roughnessFactor=clamp(.412+.32*oxide+.226*(chip-.5)+.211*(grain-.53),.226,.861);
        `:''}
        ${g?`
          float run=coatNoise(P.xy*vec2(143.,11.));
          diffuseColor.rgb*=.897+.191*run;roughnessFactor=clamp(.08+.296*chip-.176*run*wbWet,.048,.33);
        `:''}
        ${fiber||silk?`
          float yarn=coatNoise(wbLocal.xy*235.+wbLocal.z*173.);
          diffuseColor.rgb*=.827+.336*yarn;
        `:''}
        ${tuft?`
          float fibre=coatNoise(wbLocal.xy*314.+wbLocal.z*129.);
          diffuseColor.rgb*=.819+.745*fibre;
          roughnessFactor=clamp(.576+.31*fibre,.39,.92);
        `:''}
        ${blade?`
          // Coarse veins and a distinct tip pigment survive the
          // compact path. Keep both the hinge and highlight in UV space.
          float idF=floor((wbTea.x+.164)*.5);
          float mixF=fract(97.31*fract(.31357*idF+.573));
          vec2 lamina=vec2(wbTea.x-2.*idF,1.-wbTea.y);
          float spanF=abs(lamina.x*2.-1.);
          float fadeF=1.-smoothstep(.018,.24,fwidth(spanF));
          float veinF=coatNoise(vec2(14.45*spanF,lamina.y*2.13+idF*.781));
          float stemF=1.-smoothstep(.015,.063+fwidth(spanF),spanF);
          float rawF=lamina.y+.089*veinF+.071*mixF;
          float tipF=smoothstep(1.004,1.105,rawF);
          vec3 leafF=mix(vec3(.511,.914,.754),vec3(1.062,1.394,.891),mixF);
          diffuseColor.rgb*=leafF*(.727+.46*lamina.y+.154*noise+.583*fadeF*(veinF-.5));
          diffuseColor.rgb+=vec3(.132,.163,.055)*fadeF*stemF;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.214,.116,.037),tipF);
          roughnessFactor=clamp(.58-.143*wbWet+.137*veinF,.324,.742);
        `:''}
        ${name==='reed'?`
          vec3 cellR=(wbHull*vec4(P,1.)).xyz;
          float qR=clamp(abs(cellR.x)/2.652,.0001,1.);
          vec2 railR=vec2(cellR.y-.351-.246*pow(qR,2.88),abs(cellR.z)-.708197*(1.-.94*pow(qR,2.41)));
          float cane=(1.-smoothstep(.026,.044,length(railR)))*(1.-smoothstep(2.657,2.684,abs(cellR.x)));
          float fibreR=coatNoise(vec2(9.9*cellR.x,248.*railR.x));
          diffuseColor.rgb*=mix(vec3(1.),vec3(.588,.438,.301)*(.792+.396*fibreR),cane);
          roughnessFactor=mix(roughnessFactor,.489+.085*fibreR,cane);
        `:''}
        ${clayTile?'diffuseColor.rgb*=.83+.302*noise;roughnessFactor=clamp(.752-.218*wbWet+.12*chip,.32,.93);':''}
        float gloss=clamp(roughnessFactor*roughnessFactor,.012,1.);
        float fres=1.-cv;fres=fres*fres*fres*fres*fres;
        // Surrounding illumination and display calibration can exceed one.
       // Surface reflectance cannot. Limit the strongest channel in
       // linear space before energy compensation. This retains hue.
       float topChannel=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
       float over=max(0.,topChannel-.83);
       diffuseColor.rgb*=1.-over*over/(max(topChannel,.83)*(.158+over));
        vec3 F0=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
        vec3 diffuseBase=diffuseColor.rgb*(1.-metalnessFactor);
        vec3 skyRef=mix(F0,vec3(1.-.5*roughnessFactor),fres*.64);
        vec3 envSpec=vec3(0.);
        float moon=.083+.917*wbDay;
        float cavity=1.;
        ${micro?'cavity*=.096+.904*wbMicro;':''}
        float vis=.73;
        vec3 ambientLow=vec3(.08,.107,.138)*moon;
        if(wbApronPass<.5&&cameraPosition.y>=0.&&vViewPosition.z<26.){
          vec2 uvMark=gl_FragCoord.xy/wbSize;
          vec2 depthAO=textureLod(wbOcclusion,uvMark,0.).rg;
          vec4 skyBounce=textureLod(wbWash,uvMark,0.);
          float delta=(depthAO.y-vViewPosition.z)/(.012+.022*vViewPosition.z);
          float confidence=1./(1.+delta*delta);
          cavity*=1.-(1.-depthAO.x)*confidence;
          ambientLow=mix(ambientLow,skyBounce.rgb,.72+.28*confidence);
          vis=skyBounce.a;
        }else{
          vec3 coords=clamp((P+.112*N-wbLo)/(wbHi-wbLo),0.,1.);
          vec4 f=harmonic((coords*(wbCell-1.)+.5)/wbCell,0.);
          vis=mix(.167,.991,f.a);
          ambientLow=f.rgb*PI*mix(.725,1.,wbDay);
          #if NUM_HEMI_LIGHTS > 0
            ambientLow+=getHemisphereLightIrradiance(hemisphereLights[0],normal)*vis;
          #endif
          #ifdef USE_ENVMAP
            ambientLow+=getIBLIrradiance(normal)*vis;
          #endif
        }
        #ifdef USE_ENVMAP
          ${bronze||g?"envSpec=getIBLRadiance(V,normal,roughnessFactor)*(.108+.892*vis);":wood||stone?"envSpec=ambientLow*(.132+.14*clamp(reflect(-eye,N).y+.39,.0,1.));":"envSpec=.187*ambientLow;"}
        #endif
        ${stone||wood?`
          cavity=min(cavity,mix(1.,bearing(P,N),.877));
          vec3 base=P-wbLamp+vec3(0.,.186,0.);
          cavity*=1.-.927*(1.-smoothstep(.066,.114,length(base.xz)))*(1.-smoothstep(.003,.039,abs(base.y)));
          for(int foot=0;foot<2;foot++){
            vec3 heel=foot==0?wbFootL:wbFootR;
            vec3 span=wbToes[foot]-heel;
            vec3 off=P-heel-span*clamp(dot(P-heel,span)/max(.0001,dot(span,span)),0.,1.);
            cavity*=1.-.77*(1.-smoothstep(.027,.121,length(off.xz)))*(1.-smoothstep(.001,.072,abs(off.y)));
          }
        `:''}
        ${stone?'ambientLow+=vec3(.437,.578,.727)*moon*apron*clamp(.48+.459*N.y+.23*N.z,.0,1.);':''}
        #ifdef USE_AOMAP
          cavity*=1.+(texture2D(aoMap,vAoMapUv).r-1.)*aoMapIntensity;
        #endif
        vec3 lit=vec3(0.),glossy=vec3(0.);
        #if NUM_DIR_LIGHTS > 0
          vec3 L=directionalLights[0].direction;
          float cl=max(0.,dot(normal,L));
          float shade=1.;
          #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
           if(receiveShadow&&cl>0.){
             vec3 p=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
             p.z+=directionalLightShadows[0].shadowBias;
             if(min(p.x,p.y)>0.&&max(max(p.x,p.y),p.z)<1.)shade=texture(directionalShadowMap[0],p);
           }
          #endif
          vec3 keyLight=directionalLights[0].color*shade;
          lit+=keyLight*cl;
          glossy+=keyLight*glintAt(normal,V,L,cv,cl,gloss);
        #endif
        #if NUM_POINT_LIGHTS > 0
          int activeLights=(wbApronPass<.5&&cameraPosition.y>=0.&&vViewPosition.z<26.)?wbPointCount-7:wbPointCount;
          for(int j=0;j<min(activeLights,NUM_POINT_LIGHTS);j++){
             PointLight lamp=pointLights[j];
             vec3 ray=lamp.position+vViewPosition;
             float nl=dot(ray,normal);
             float r2=dot(ray,ray),cut=lamp.distance*lamp.distance;
             if(nl<=.0||r2>=cut)continue;
             float invR=inversesqrt(max(r2,.0001));
             float att=1.-r2*r2/(cut*cut);
             vec3 toward=ray*mat3(viewMatrix);
             float panel=cutout(P,toward);
             float cover=panel;
             if(j==0&&lamp.distance==2.36){
               // The opaque 78 mm radius caps are centred about 16 cm
               // above and below the bulb. Use the width of the paper body
               // for a penumbra. The vent has an inner baffle. Keep some
               // scattered flux even on the axis of the wooden handle.
               vec3 bulb=wbP-wbLamp;
               float height=abs(bulb.y);
               float axial=height*inversesqrt(max(.00001,dot(bulb,bulb)));
               float penumbra=smoothstep(.756,.979,axial)*smoothstep(.158,.201,height);
               float bounce=bulb.y>0.?.224:.29;
               float shield=mix(1.,bounce,penumbra);
               float nearPaper=dot(bulb,bulb);
               shield*=nearPaper/max(.0001,nearPaper+.013);
               cover*=shield;
             }
             #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
               if(j==0&&receiveShadow){
                 PointLightShadow s=pointLightShadows[0];
                 vec3 beam=vPointShadowCoord[0].xyz;
                 vec3 a=abs(beam);
                 float axis=max(a.x,max(a.y,a.z));
                 if(axis<=s.shadowCameraFar&&axis>=s.shadowCameraNear){
                   float z=s.shadowCameraFar*(axis-s.shadowCameraNear)/(axis*(s.shadowCameraFar-s.shadowCameraNear));
                   cover*=texture(pointShadowMap[0],vec4(beam,z+s.shadowBias));
                 }
               }
             #endif
             float intensity=att*att/max(.01,pow(max(.0001,r2),.5*lamp.decay));
             if(lamp.distance==2.81)cover*=prowTransmission(toward);
             if(lamp.distance==1.61){
               float axis=abs(toward.y)*invR;
               cover*=(1.-.76*smoothstep(.435,.91,axis))*r2/(r2+.0061);
             }
             if(lamp.distance==4.38){
               int row=clamp(j-(wbPointCount-7),0,6);
               cover*=lampGate(-toward,invR,row)*r2/(r2+.068);
             }
             vec3 energy=lamp.color*(intensity*cover);
             lit+=energy*(nl*invR);
             glossy+=energy*glintAt(normal,V,ray*invR,cv,nl*invR,gloss);
          }
        #endif
        // Overcast sky and the open river are partially visible from under
        // the hood. Use the same rib silhouette in the moving mirror.
        float riverOpen=smoothstep(.07,3.742,P.z);
        ambientLow+=vec3(.147,.172,.211)*(.162+.838*wbDay)*(.47+.53*vis);
        ambientLow+=vec3(.109,.147,.194)*riverOpen*(.62+.38*N.y);
        ${fiber?'ambientLow+=vec3(.113,.122,.137)*(.76+1.18*wbDay)*(.51+.61*riverOpen);':''}
        ${name==='canopy'?`
          vec3 outerLow=(wbHull*vec4(P,1.)).xyz;
          vec3 surfaceLow=mat3(wbHull)*N;
          float sideLow=smoothstep(-.08,.442,dot(surfaceLow.yz,(outerLow.yz-vec2(.615,0.))*vec2(1.239,2.076)));
          vec3 bankLow=vec3(.176,.123,.075)*max(0.,-surfaceLow.z)*wbWarm;
          ambientLow+=mix(vec3(.083,.099,.127),vec3(.289,.359,.429)*(.647+.688*wbDay)+bankLow,sideLow);
        `:''}
        ${leaf?`
          float openside=clamp(.489+.42*N.y+.231*N.z,.046,1.);
          float greenLight=.163+.837*wbDay;
          float openLeaf=.287+.713*smoothstep(-1.28,.71,P.z);
          ambientLow+=vec3(.514,.568,.354)*greenLight*(.47+.87*openside)*openLeaf;
          envSpec+=vec3(.123,.201,.227)*greenLight*(.124+openside*.876);
          ${blade?'ambientLow+=vec3(.429,.514,.511)*(.284+.646*wbDay)*(.372+.628*openside);':''}
        `:''}
        ${stone?'ambientLow+=vec3(.249,.309,.364)*(.218+.782*wbDay)*(.58+.42*N.y)*apron;':''}
        ${wood||wall||stone?`
          // Broad indirect light from the open side. Respect the
          // sampled shelter and fall off well inside the building.
          float thresholdL=(.063+.937*smoothstep(-1.87,.62,P.z))*(.175+.825*vis);
          float facingL=clamp(.47+.49*N.z+.52*N.y,.04,1.);
          ambientLow+=vec3(.287,.321,.381)*(.196+.804*wbDay)*thresholdL*facingL;
          ambientLow+=vec3(.131,.064,.026)*wbWarm*(.63+.37*vis)*(.752+.248*facingL);
        `:''}
        ${skin?'ambientLow+=vec3(.188,.157,.149)*(.483+1.374*wbDay);':''}
        // Keep a floor on occlusion for skin under a small local lamp.
        // The lamp's projected shadow still modulates the direct lobe.
        ${skin?'cavity=mix(.183,1.,cavity);lit*=vec3(.824,.896,.936);':''}
        vec3 incoming=ambientLow*cavity+lit*mix(.57,1.,cavity);
        vec3 outgoingLight=(diffuseBase*incoming*(1.-F0)+glossy*F0*mix(.68,1.,cavity))*RECIPROCAL_PI;
        ${fiber?'outgoingLight+=diffuseColor.rgb*(.085+.176*wbDay)*(1.-cv)*(1.-cv);':''}
        outgoingLight+=totalEmissiveRadiance+envSpec*skyRef*cavity;
        ${tuft?`
           // Retain aligned warm highlights in the low-power hair path.
           float flow=.52+.48*coatNoise(wbLocal.xy*vec2(633.,32.)+wbLocal.z*vec2(371.,41.));
           vec3 sheen=mix(vec3(.00048,.00041,.00038),vec3(.013,.011,.0098),clamp((flow-.619)*1.86,0.,1.));
           outgoingLight+=sheen*(.197+.267*wbDay+.79*(1.-cv))*(.33+.67*cavity);
        `:''}
        ${stone?`
         if(wbApronLive>0.&&film>.001){
            vec3 trace=reflect(-eye,normalize(vec3(N.x*.042,1.,N.z*.042)));
            vec3 hit=P+trace*clamp((P.z+1.143)/max(.211,-trace.z),.82,7.);
            vec4 proj=wbApronMatrix*vec4(hit,1.);
            vec2 uv=proj.xy/max(proj.w,.001);
            float area=smoothstep(.005,.095,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
            vec3 mirror=textureLod(wbApron,uv+(chip-.5)*vec2(.004,.006),0.).rgb;
            float r=1.-abs(eye.y);r*=r;
            float fresnel=.031+.772*r*r;
            float align=wbApronLive*area*(1.-smoothstep(.024,.457,abs(P.y-wbApronLevel)));
            outgoingLight=mix(outgoingLight,min(mirror,vec3(2.83))*(.37+.63*cavity),clamp(film*align*fresnel,0.,.62));
         }
        `:''}
       `
       code.fragmentShader=common+detail+prefix+coat+physical.slice(suffix)
    }
    if(!gray&&config.style==='quay'&&(skin||ceramic||bronze||tea)){
      // Porcelain is the receiver when viewed past the hand. Conversely,
      // the pads see only a sliver of sky where they meet the outside wall.
      const settle=skin?`
        vec3 relCup=wbP-wbCup;
        if(dot(relCup,relCup)<.0207){
           vec2 wallCup=vec2(length(relCup.xz),relCup.y)/.062;
           // Closest point on the actual turned profile, in units of radius.
           vec2 cuts[8]=vec2[8](vec2(.51,0.),vec2(.53,.086),vec2(.48,.134),
              vec2(.69,.209),vec2(.874,.45),vec2(.962,.783),vec2(1.,.89),vec2(.989,.931));
           float lowest=22.;
           for(int j=0;j<7;j++){
              vec2 p=wallCup-cuts[j],u=cuts[j+1]-cuts[j];
              vec2 both=p-u*clamp(dot(p,u)/dot(u,u),0.,1.);
              lowest=min(lowest,dot(both,both));
           }
           float gapCup=sqrt(lowest)*.062;
           // The palm faces a larger portion of the cup than the nail.
           vec3 skinUp=inverseTransformDirection(normal,viewMatrix);
           vec3 toCore=vec3(-relCup.x,.033-relCup.y,-relCup.z);
           float away=smoothstep(-.45,.67,dot(skinUp,toCore*inversesqrt(.00001+dot(toCore,toCore))));
           float wrap=1.-smoothstep(.0017,.026,gapCup);
           float flush=1.-smoothstep(.0,.0049,gapCup);
           outgoingLight*=mix(vec3(1.),vec3(.325,.208,.172),wrap*(.32+.68*away));
           outgoingLight*=1.-.314*flush;
        }
        vec3 padZone=wbP-wbLeft[8].xyz;
        float distanceToDigits=dot(padZone,padZone);
        if(distanceToDigits<.0225){
           vec3 skinUp=inverseTransformDirection(normal,viewMatrix);
           // The normal points away from the phalanx behind the pad.
           // Only neighbours in its visible hemisphere can occlude it.
           float creasePalm=0.;
           for(int finger=0;finger<5;finger++){
             for(int seg=0;seg<3;seg++){
               int joint=finger*4+seg;
               vec4 start=wbLeft[joint],end=wbLeft[joint+1];
               vec3 offsetPad=start.xyz-wbP,l=end.xyz-start.xyz;
               float h=clamp(-dot(offsetPad,l)/max(dot(l,l),.000001),.0,1.);
               vec3 center=offsetPad+h*l;
               float r=mix(start.w,end.w,h);
               float d=sqrt(max(.00000025,dot(center,center)));
               float cap=smoothstep(.022,.819,dot(skinUp,center)/d);
               float gap=smoothstep(.0008,.0197,max(.0,d-r));
               creasePalm=max(creasePalm,cap*(1.-gap));
             }
           }
           outgoingLight*=mix(vec3(1.),vec3(.628,.536,.467),creasePalm*(1.-smoothstep(.0121,.0225,distanceToDigits)));
        }
      `:`
        vec3 teaHit=wbP-wbCup;
        if(dot(teaHit,teaHit)<.0086&&teaHit.y>-.005){
           vec3 eyeN=inverseTransformDirection(normal,viewMatrix);
           vec3 waxDir=wbLamp-wbP;
           float fromLamp=length(waxDir);
           waxDir/=max(.001,fromLamp);
           float direct=clamp(1.-fromLamp*.826,.0,1.)*smoothstep(-.36,.52,dot(waxDir,eyeN));
           float castHand=0.,padOcclusion=0.,sealPad=0.;
           // Tapering capsules touch both adjacent joints. Integrate an
           // expanding penumbra toward the centre of the paper lamp.
           for(int digit=0;digit<5;digit++){
             for(int k=0;k<3;k++){
               int start=digit*4+k;
               vec4 a=wbLeft[start],b=wbLeft[start+1];
               vec3 base=a.xyz-wbP,line=b.xyz-a.xyz;
               float u=clamp(-dot(base,line)/max(.000001,dot(line,line)),0.,1.);
               vec3 at=base+line*u;
               float r=mix(a.w,b.w,u);
               float d=length(at);
               float v=max(.0,d-r);
               float facingPad=smoothstep(-.46,.49,dot(eyeN,at)/max(.0003,d));
               sealPad=max(sealPad,facingPad*(1.-smoothstep(.0,.0043,v)));
               padOcclusion=max(padOcclusion,facingPad*(1.-smoothstep(.0,.0147,v)));
               vec3 p=base-dot(base,waxDir)*waxDir;
               vec3 vecL=line-dot(line,waxDir)*waxDir;
               float s=clamp(-dot(p,vecL)/max(.000001,dot(vecL,vecL)),0.,1.);
               float y=dot(base+line*s,waxDir);
               float w=mix(a.w,b.w,s);
               float sigma=.0017+.109*max(.0,y)/max(.137,fromLamp);
               float weight=smoothstep(.0,.007,y)*(1.-smoothstep(.038,.127,y));
               float footprint=1.-smoothstep(w-sigma,w+sigma,length(p+vecL*s));
               castHand=max(castHand,weight*footprint*w/max(w,sigma));
             }
           }
           float receiver=${tea?'.44':'1.'};
           outgoingLight*=1.-receiver*(.489*padOcclusion+.259*sealPad);
           outgoingLight*=mix(vec3(1.),vec3(.164,.221,.354),receiver*direct*castHand);
        }
      `
      code.fragmentShader='uniform vec4 wbLeft[20];\n'+code.fragmentShader.replace('#include <opaque_fragment>',settle+'\n#include <opaque_fragment>')
    }
    if(fine){
      code.uniforms.wbExtent={value:hairViewport}
      code.vertexShader='uniform vec4 wbExtent;\nattribute vec4 _wbHalf;\n'+code.vertexShader
      code.fragmentShader=code.fragmentShader.replace('#include <alphatest_fragment>',`
        // Integrate the nominal strip over the projected pixel footprint.
        float w=max(.0001,length(vec2(dFdx(wbTea.x),dFdy(wbTea.x))));
        float area=min(1.,wbTea.x+.5*w)-max(-1.,wbTea.x-.5*w);
        diffuseColor.a*=clamp(area/w,.0,1.);
        #include <alphatest_fragment>
      `)
    }
    if(!gray&&!config.eco){
        code.fragmentShader=code.fragmentShader.replace('#include <lights_physical_fragment>',`
       // Surrounding illumination and display calibration can exceed one.
       // Surface reflectance cannot. Limit the strongest channel in
       // linear space before energy compensation. This retains hue.
       float topChannel=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
       float over=max(0.,topChannel-.83);
       diffuseColor.rgb*=1.-over*over/(max(topChannel,.83)*(.158+over));
       #include <lights_physical_fragment>`)
    }
    if(wall&&!gray&&!config.eco){
       // A triangular world-space lattice supplies three translated charts.
       // Use the same weights for all channels. Preserve the measured texel
       // scale and tangent orientation. Derivatives come from the unbroken
       // chart, before the discontinuous per-triangle hash is evaluated.
       const routes=['map_fragment','normal_fragment_maps','aomap_fragment','roughnessmap_fragment','metalnessmap_fragment'] as const
       for(const chunk of routes){
         const source=T.ShaderChunk[chunk]
         const patch=source.replace(/texture2D\( (map|normalMap|roughnessMap|metalnessMap|aoMap), (v\w+Uv) \)/g,'limeSample($1,$2,wbP)')
         if(patch===source)throw Error('Review lime mortar binding for '+chunk)
         code.fragmentShader=code.fragmentShader.replace('#include <'+chunk+'>',patch)
       }
       code.fragmentShader=`
         vec2 limeOffset(vec2 cell){
           vec3 a=fract(vec3(cell.x,cell.y,cell.x+cell.y)*vec3(.3711,.2311,.41004)+vec3(.452,.231,.529));
           a+=dot(a,a.yzx+17.629);
           return fract((a.xx+a.yz)*a.zy);
         }
         vec4 limeSample(highp sampler2D tex,vec2 texCoord,vec3 p){
           vec2 src=p.xy+p.z*vec2(.768,.224);
           vec2 uv=vec2(src.x-.556*src.y,1.128*src.y)*.741;
           vec2 node=floor(uv),f=fract(uv);
           float other=step(1.,f.x+f.y);
           vec2 origin=node+other;
           vec2 b=node+vec2(1.,0.),c=node+vec2(0.,1.);
           vec3 w=vec3(abs(1.-f.x-f.y),mix(f,1.-f.yx,other));
           w=w*w*(3.-2.*w);
           w/=dot(w,vec3(1.));
           vec2 gradX=dFdx(texCoord),gradY=dFdy(texCoord);
           vec4 a=textureGrad(tex,texCoord+limeOffset(origin),gradX,gradY);
           vec4 h=textureGrad(tex,texCoord+limeOffset(b),gradX,gradY);
           vec4 j=textureGrad(tex,texCoord+limeOffset(c),gradX,gradY);
           return a*w.x+h*w.y+j*w.z;
         }
       `+code.fragmentShader
    }
   }
  })
 }
 return install
}

