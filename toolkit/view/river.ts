import * as T from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {noise} from './core'
import type {Context,Weather} from './core'
import {ferryPosition,recentHits,mod} from './stroke.mjs'
export {animateBoat} from './stroke.mjs'
// Analytic, finite histories. Evaluating all previous events in a bounded time
// window gives the same surface on seek, at 30 Hz playback, and after a pause.
const water=Lshader()
function Lshader(){return `
uniform sampler2D tDiffuse;
uniform float uTime,uDay,uRain,uWind,uShine,uWet,uSequence;
uniform vec3 uBoat,uSky,uSolar,uSun,uLamp,uBank;
uniform vec4 sources[15];
varying vec3 wp;
varying vec4 ref;
${noise}
vec2 rings(vec2 p,vec4 src) {
  vec2 q=p-src.xy;
  float r=length(q)+.0001;
  float age=src.z;
  float delta=r-.885*age;
  float envelope=exp(-14.*abs(delta)/(1.+age*.7)-.85*age)*smoothstep(0.,.071,age);
  return src.w*envelope*cos(39.*delta)*q/r;
}
vec2 fan(vec2 d,float spread,float decay) {
 float trail=max(0.,d.x);
 float dist=abs(d.y)-trail*spread;
 float k=cos(18.*dist+.72*trail)+.63*cos(25.7*dist+trail*2.21);
 float crest=exp(-abs(dist)*2.35-trail*decay)*smoothstep(-.1,.36,d.x);
 return vec2(-spread,sign(d.y))*crest*k;
}
void main(){
 vec2 p=wp.xz;
 vec3 view=normalize(cameraPosition-wp);
 float t=uTime;
 vec2 d=p-uBoat.xz;
 float sideDist=min(p.y-3.621,10.419-p.y);
 float bank=smoothstep(-.046,.438,sideDist);
 float dist=distance(cameraPosition,wp);
 float atten=1.-smoothstep(9.,41.,dist);
 vec2 flow=vec2(.158*t,.078*t)+vec2(.316,.157)*uSequence;
 vec2 st=p+flow;
 float crossWave=vn(st*vec2(1.25,5.37)+vec2(-.192*t,.027*t));
 float small=vn(vec2(p.x*9.73,p.y*41.7)+vec2(t*.688,-t*.97));
 vec2 a=vec2(cos(3.81*st.x+2.7*st.y+3.9*crossWave),sin(st.y*18.22+sin(4.27*p.x+t)+.7*t));
 vec2 b=vec2(vn(st*vec2(3.,9.8)),vn(st.yx*vec2(14.,.68)+t*.66))-.5;
 vec2 slope=(.018*a+.107*b+.019*(small-.5)*atten+vec2(.009,.058)*sin(st.y*5.93-.54*t+crossWave*4.))*(.84+.41*uWind);
 vec2 drift=p+vec2(.092*t,-.029*t);
 vec2 sweep=vec2(.872*drift.x-.488*drift.y,.488*drift.x+.872*drift.y);
 vec2 longWind=vec2(vn(sweep*vec2(1.64,5.29)+t*.072),vn(sweep.yx*vec2(7.22,4.78)-t*.179))-.5;
 vec2 fineWind=vec2(vn(drift*vec2(34.,18.71)-t*.439),vn(drift.yx*vec2(23.,49.)+t*.47))-.5;
 float spatial=1.-smoothstep(.006,.047,length(fwidth(wp)));
 slope=.832*slope+(.72+.38*uWind)*(.069*longWind+.021*fineWind*spatial);
 vec2 wake=fan(d+vec2(2.49,0.),.284,.36)+.78*fan(d-vec2(1.73,0.),.45,.47);
 float chop=exp(-abs(abs(d.y)-.622)*9.)*(1.-smoothstep(.8,2.84,abs(d.x)));
 slope+=bank*(.129*wake+.069*chop*vec2(sin(d.x*14.),cos(d.y*28.7+t*5.)));
 if(atten>.08){
   vec2 impacts=vec2(0.);
   for(int i=0;i<15;i++)impacts+=rings(p,sources[i]);
   slope+=impacts*bank*atten;
   vec2 tile=floor(p*1.11);
   float id=hash12(tile+vec2(uSequence,1.71*uSequence));
   float age=fract(.8*t+id*41.)*1.25;
   vec2 dropCenter=(tile+.28+.44*vec2(hash12(tile-7.3),hash12(tile.yx+3.)))/1.11;
   slope+=rings(p,vec4(dropCenter,age*.37,step(id,uRain)*.055))*atten*bank;
 }
 // Flow is parallel to the wall at the waterline. A reflected component
 // of the bow wave dissipates as it travels back across the canal.
 float edge=1.-smoothstep(.0,.74,sideDist);
 slope+=vec2(.047,-.067)*fan(vec2(d.x,abs(d.y)+max(.0,2.*sideDist)),.393,.244)*edge;
 slope*=vec2(.565+.435*bank,.18+.82*bank);
 vec3 N=normalize(vec3(slope.x,1.,slope.y));
 float nv=clamp(dot(view,N),0.,1.);
 vec3 mirror=reflect(-view,N);
 float fresnel=.042+.908*pow(1.-nv,4.36);
 vec2 surf=ref.xy/ref.w;
 vec2 delta=vec2(dot(slope,vec2(view.z,-view.x)),dot(slope,view.xz));
 vec2 uv=clamp(surf+delta*vec2(.093,.261)*(.41+atten*.59),.001,.999);
 vec3 reflection=texture2D(tDiffuse,uv).rgb;
 float soft=.00057+.0011*(1.-atten);
 reflection=reflection*.71+.145*(texture2D(tDiffuse,uv+vec2(soft,-soft)).rgb+texture2D(tDiffuse,uv+vec2(-soft,soft)).rgb);
 float occlusion=.29+.71*smoothstep(.25,.98,abs(d.y)+max(0.,abs(d.x)-1.87)*.91);
 occlusion*=.55+.45*bank;
 // Project the crown, deck depth and abutments down the sun direction.
 // A ray below the arch may see the sun even between the two piers.
 vec2 tilt=uSun.xz/max(.136,uSun.y);
 float penumbra=0.;
 for(int k=0;k<7;k++){
   float y=.139+float(k)*.556;
   vec2 q=p+tilt*y;
   float wall=1.-smoothstep(.99,1.416,abs(q.x-uBank.x));
   float a=clamp(abs(q.y-6.54)/3.25,0.,1.);
   float vault=.108+2.684*sqrt(max(0.,1.-a*a));
   float beam=smoothstep(vault-.24,vault+.136,y)*(1.-smoothstep(3.36,3.83,y));
   penumbra=max(penumbra,beam*wall);
 }
 float arch=1.-.67*penumbra;
 float fine=.816+.242*crossWave+.128*small;
 float suspended=vn(.44*p+vec2(t*.012,-t*.008));
 float shoal=fb(p*vec2(.91,2.14)+.146*slope);
 float bottom=smoothstep(-.091,1.62,sideDist+.66*(shoal-.372));
 float scum=fb((p+vec2(.066*t,-.078*t)+slope*.086)*8.67);
 float patina=edge*smoothstep(.529,.836,.66*scum+.34*shoal);
 vec3 mud=mix(vec3(.056,.058,.021),vec3(.025,.051,.041),clamp(.219+.72*bottom-.32*suspended+.124*shoal,.0,1.));
 vec3 depth=mud*(.083+uDay*1.36)*occlusion*arch*fine;
 depth*=.465+.535*smoothstep(-.037,.726,sideDist+.271*shoal);
 depth+=vec3(.016,.017,.008)*(.21+.79*uDay)*exp(-abs(p.y-3.84)*1.19);
 depth+=.014*uSky*(1.-nv)*(.514+.486*bank);
 vec3 c=mix(depth,reflection,clamp(fresnel+.352-.19*nv,.045,.987));
 c*=1.-.31*edge*(.663+.337*shoal);
 c+=vec3(.039,.046,.021)*patina*(.183+.817*uDay);
 float fray=length(wake)+chop;
 float bead=smoothstep(.678,.938,.46*small+.54*vn((st+.39*fineWind)*146.))*spatial;
 c+=vec3(.256,.257,.216)*bead*min(1.,.907*fray+patina*.466)*(.06+.94*uDay);
 float spec=clamp(dot(mirror,normalize(uSun)),0.,1.);
 c+=uSolar*(pow(spec,473.)*2.1+pow(spec,66.)*.072)*arch*occlusion;
 vec3 L=uLamp-wp;
 c+=vec3(1.,.346,.077)*uShine*pow(max(0.,dot(mirror,normalize(L))),84.)/(1.+.28*dot(L,L));
 c+=(.103*chop+.034*length(wake))*max(0.,small-.32)*(.19+uDay);
 gl_FragColor=vec4(max(vec3(0.),c),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`}
// A shallow puddle on the stone apron has a different plane of reflection
// from the canal. The proxy writes neither colour nor depth. It only runs
// the reflected view ahead of the stone batches, with feedback disabled.
type ApronField={
 wbApron:{value:T.Texture|null},wbApronMatrix:{value:T.Matrix4},
 wbApronLevel:{value:number},wbApronLive:{value:number},wbApronPass:{value:number}
}
function pavement(ctx:Context,canal:Reflector,field:ApronField){
 const {scene,cam}=ctx
 const plane=new Reflector(new T.PlaneGeometry(14.9,3.34),{
   textureWidth:640,textureHeight:360,clipBias:.0001,multisample:0
 })
 const receiver=new T.Group(),material=plane.material as T.ShaderMaterial
 const inverse=new T.Matrix4()
 receiver.renderOrder=-351;receiver.name='Apron reflection'
 plane.rotation.x=-Math.PI/2;plane.position.set(0,ctx.config.geometry.floor-.021,2.18)
 plane.name='Apron mirror'
 material.depthWrite=false;material.colorWrite=false;material.depthTest=false
 receiver.add(plane);scene.add(receiver)
 const capture=plane.onBeforeRender.bind(plane),rt=plane.getRenderTarget()
 plane.onBeforeRender=(renderer,root,camera,geometry,m,group)=>{
   if(camera!==cam||cam.position.y<=plane.position.y+.01)return
   const old=canal.visible
   field.wbApron.value=null;field.wbApronLive.value=0;field.wbApronPass.value=1
   try{
     canal.visible=false
     capture(renderer,root,camera,geometry,m,group)
   }finally{
     field.wbApronPass.value=0;canal.visible=old
   }
   field.wbApronMatrix.value.copy(material.uniforms.textureMatrix.value).multiply(inverse.copy(plane.matrixWorld).invert())
   field.wbApron.value=rt.texture
   field.wbApronLive.value=T.MathUtils.smoothstep(cam.position.y-plane.position.y,.034,.237)
 }
 const limits=new T.Box3(new T.Vector3(-7.39,.081,.73),new T.Vector3(7.39,1.013,3.715))
 const frustum=new T.Frustum(),matrix=new T.Matrix4()
 return {
  update(high:boolean,rain:number){
    const w=high?640:384
    rt.setSize(w,w*9/16)
    field.wbApronLive.value=0;field.wbApron.value=null
    // At a low viewpoint near the canal the top landing is above the
    // eye. Track the closest exposed band, avoiding a discontinuity
    // between adjacent treads. The material downweights off-plane hits.
    const top=ctx.config.geometry.floor-.021,foot=cam.position.y-.239
    const overlap=Math.max(.0,.163-Math.abs(top-foot))
    plane.position.y=Math.max(.011,Math.min(top,foot)-overlap*overlap/.652)
    field.wbApronLevel.value=plane.position.y
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    plane.visible=!ctx.gray&&rain>.001&&cam.position.y>plane.position.y+.01&&frustum.intersectsBox(limits)
    plane.frustumCulled=false
  },
  size:()=>[rt.width,rt.height,field.wbApronLive.value,plane.position.y],
  bytes:()=>rt.width*rt.height*12,
  dispose(){scene.remove(receiver);plane.geometry.dispose();plane.dispose()}
 }
}
export function river(ctx:Context,field:ApronField){
 const {scene,config}=ctx,boat=config.geometry.boat
 const local=ctx.story?.waveSources||[]
 const count=15+local.length
 if(count>64)throw Error('Partition the wave field for more than 64 simultaneous sources')
 const impulses=Array.from({length:count},()=>new T.Vector4(0,0,0,0))
 const plane=new Reflector(new T.PlaneGeometry(156,9.24),{textureWidth:1152,textureHeight:648,clipBias:.00024,multisample:0,
 shader:{name:'Canal · finite wake',uniforms:{
 tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},uSequence:{value:0},uTime:{value:0},uDay:{value:1},uRain:{value:0},uWind:{value:0},uShine:{value:0},uWet:{value:1},
 uSun:{value:new T.Vector3()},uSolar:{value:new T.Color()},uSky:{value:new T.Color()},uBoat:{value:new T.Vector3()},uBank:{value:new T.Vector3(config.geometry.bridge,0,0)},uLamp:{value:new T.Vector3()},sources:{value:impulses}},
 vertexShader:`uniform mat4 textureMatrix;varying vec4 ref;varying vec3 wp;
 void main(){wp=(modelMatrix*vec4(position,1.)).xyz;ref=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
 fragmentShader:(ctx.gray?water.replace('max(vec3(0.),c)','vec3(.223+.087*dot(N,normalize(vec3(.3,1.,.7))))'):water).replace('sources[15]','sources['+count+']').replace('i<15;','i<'+count+';')}})
 plane.name='Canal';plane.rotation.x=-Math.PI/2;plane.position.set(0,0,7.817);scene.add(plane)
 const apron=pavement(ctx,plane,field)
 const m=plane.material as T.ShaderMaterial,u=m.uniforms
 let quality=''
 const drops=(config.sounds?.points||[]).filter((d:any)=>d.what==='drip')
 const glints=new T.BufferGeometry(),pos=new Float32Array(136*3)
 glints.setAttribute('position',new T.BufferAttribute(pos,3))
 // A small, optically curved droplet at a physical diameter. Project
 // the local flow onto the screen, including the reflected camera.
 const spray=new T.ShaderMaterial({transparent:true,depthWrite:false,
   uniforms:{weatherDay:u.uDay,daylight:u.uSolar,skyRadiance:u.uSky,sunDir:u.uSun},
   vertexShader:`
     uniform vec3 sunDir;
     varying vec2 flow;
     varying float weight,slender;
     varying vec3 beam;
     void main(){
       vec4 b=modelViewMatrix*vec4(position,1.);
       gl_Position=projectionMatrix*b;
       float id=float(gl_VertexID);
       float local=mod(id-64.,6.);
       bool spray=id<64.||id>=100.;
       bool spout=!spray&&local>2.5;
       float count=mod(local,3.);
       float fall=sqrt(max(0.,19.62*(.033-position.y)));
       vec3 vel=spout?vec3(0.,-fall,.56):vec3(0.,-3.2,0.);
       vec3 tip=mat3(modelViewMatrix)*normalize(vel);
       vec2 moving=tip.xy-tip.z*b.xy/min(-.01,b.z);
       float scale=length(moving);
       flow=scale<.001?vec2(0.,1.):normalize(moving);
       float lengthening=spout?.39:(spray?.1:.64);
       slender=1.+lengthening*min(1.,scale);
       float diameter=spray?.0018+.0023*fract(sin(id*3.951)*411.44):.0046-.00072*count;
       float pixels=diameter*540.*projectionMatrix[1][1]/max(.06,-b.z);
       gl_PointSize=clamp(1.24*slender*pixels,1.33,57.);
       weight=(spray?.81:1.-.19*count)*clamp(pixels,.48,1.);
       beam=normalize(mat3(viewMatrix)*sunDir);
     }`,
   fragmentShader:`
     uniform vec3 daylight,skyRadiance;
     uniform float weatherDay;
     varying vec2 flow;
     varying float weight,slender;
     varying vec3 beam;
     void main(){
       vec2 q=(gl_PointCoord-.5)*vec2(2.48,-2.48);
       vec2 across=vec2(-flow.y,flow.x);
       vec2 r=vec2(dot(q,across)*slender,dot(q,flow));
       float f=dot(r,r);
       float aa=clamp(.46*fwidth(f),.048,.76);
       if(f>1.+aa)discard;
       vec3 normal=normalize(vec3(across*r.x+flow*r.y,sqrt(max(.001,1.-f))));
       vec3 m=reflect(vec3(0.,0.,-1.),normal);
       float crown=smoothstep(.12,.83,m.y);
       float spark=pow(max(dot(beam,m),0.),14.);
       float transmitted=pow(max(0.,dot(normal,vec3(.188,-.662,.724))),15.);
       vec3 ambient=vec3(.74,.86,.83)*(.021+.586*weatherDay);
       vec3 c=mix(ambient*.116,ambient*1.24+.27*skyRadiance,crown)+daylight*spark;
       c+=vec3(1.,.95,.84)*transmitted*(.14+1.45*weatherDay);
       float alpha=weight*(1.-smoothstep(1.-aa,1.+aa,f))*(.31+.54*max(max(crown,spark),transmitted));
       gl_FragColor=vec4(c,alpha);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
 })
 const flecks=new T.Points(glints,spray)
 flecks.frustumCulled=false;flecks.visible=!ctx.gray;scene.add(flecks)
 return {
  tick(t:number,day:number,weather:Weather,level:string,dir:T.Vector3,solar:T.Color,sky:T.Color,lamp:T.Vector3,lit:number){
    if(quality!==level){
     quality=level;const w=level==='high'?1152:768
     plane.getRenderTarget().setSize(w,Math.round(w*9/16))
    }
    apron.update(level==='high',weather.wet)
    u.uSequence.value=((ctx.liveSeed-config.seed)%65521)/127.
    local.forEach((e:any,i:number)=>impulses[15+i].set(e.point[0],e.point[2],mod(t-e.at,e.cycle),e.strength))
    u.uTime.value=t;u.uDay.value=day;u.uRain.value=weather.drizzle;u.uWind.value=weather.wind;u.uWet.value=weather.wet
    u.uSun.value.copy(dir);u.uSky.value.copy(sky);u.uSolar.value.copy(solar)
    u.uBoat.value.copy(ferryPosition(t,boat));u.uLamp.value.copy(lamp);u.uShine.value=lit
    const hits=recentHits(t,boat)
    for(const [i,e]of hits.entries()){
     const [x,,z]=e.point
     impulses[i].set(x,z,e.age,e.what==='oar'?.187:.074)
    }
    for(let i=0;i<6;i++){
     const e=drops[i]
     if(!e)continue
     const age=mod(t-e.at,e.cycle),start=e.origin,end=e.point,out=e.outlet
     const dt=Math.sqrt(2*(start[1]-end[1])/9.81),flight=age-e.cycle+dt
     const impact=Math.sqrt(2*out[1]/9.81),outAge=mod(age-e.lag,e.cycle)
     const on=weather.wet>.01
     const stream=outAge-e.cycle+impact
     impulses[i+9].set(out[0],out[2]+.56*impact,outAge,.075*weather.wet)
     const fall=i*6
     for(let j=0;j<3;j++){
       const u=flight-.003*j,v=stream-.004*j
       pos.set([start[0],u<0||!on?-1:start[1]-4.905*u*u,start[2]+(end[2]-start[2])*u/dt],(64+fall+j)*3)
       pos.set([out[0],v<0||!on?-1:out[1]-4.905*v*v,out[2]+.56*v],(67+fall+j)*3)
     }
     for(let j=0;j<6;j++){
       const a=age-.0031*j,high=a*((.78+.34*Math.cos(11.43*j))-4.905*a)
       pos.set([end[0]+Math.sin(j*2.4)*.42*a,a>0&&high>0&&on?end[1]+high:-1,end[2]+Math.cos(j*2.4)*.42*a],(100+i*6+j)*3)
     }
    }
    for(let i=0;i<64;i++){
     const h=hits[0],o=impulses[0],age=h.age-.00124*i
     const y=age*((h.what==='oar'?.93:.721)+.61*Math.sin(i*2.4)-age*4.905)
     pos.set([o.x+age*(.52*Math.sin(i*163)-.71),age<0||y<0?-.9:y,o.y+age*(.81*Math.cos(i*3.324)+.27)],3*i)
    }
    glints.attributes.position.needsUpdate=true
  },
  memory(){const rt=plane.getRenderTarget();return rt.width*rt.height*12+apron.bytes()},
  state(){return {apron:apron.size(),impulses:impulses.map(v=>v.toArray()),reflect:[plane.getRenderTarget().width,plane.getRenderTarget().height]}},
  dispose(){apron.dispose();plane.dispose();glints.dispose();flecks.material.dispose()}
 }
}
