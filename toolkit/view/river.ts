import * as T from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {noise} from './core'
import type {Context,Weather} from './core'
import {blade,boatPose,recentHits,mod} from './stroke.mjs'
export {animateBoat} from './stroke.mjs'
// Analytic, finite histories. Evaluating all previous events in a bounded time
// window gives the same surface on seek, at 30 Hz playback, and after a pause.
const water=Lshader()
function Lshader(){return `
uniform sampler2D tDiffuse;
uniform float uTime,uDay,uRain,uWind,uShine,uWet,uSequence,uWake;
uniform vec3 uBoat,uSky,uSolar,uSun,uLamp,uBank;
uniform mat4 uPaddle;
uniform vec4 uBox;
uniform vec4 uChine;
uniform vec4 uBlade[11];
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
 // Evaluate the passing hull in metres in its own moving frame. The
 // profile and flare agree with the carvel planks, including pitch/heave.
 vec2 body=vec2(dot(d,uChine.xy),dot(d,vec2(-uChine.y,uChine.x)));
 float ax=clamp(abs(body.x)/2.652,0.,1.);
 float q=clamp((.212-.246*pow(ax,2.88)-uBoat.y-uChine.z*body.x+uChine.w*body.y)/.616,0.,1.);
 float beam=.679*(1.-.94*pow(ax,2.41))*(.534+.43*sin(q*1.9478)+.078*q);
 float around=abs(body.y)-beam;
 // Roll is only a valid depth correction along the finite planks.
 // Clamping the profile coordinate alone extrapolated a tilted gunwale
 // indefinitely through the canal. Keep the diverging wake independent.
 float ends=smoothstep(.0,.126,q)*(1.-smoothstep(2.622,2.652,abs(body.x)));
 float signSide=sign(body.y);
 // Oblique bow shoulder, curling away along either side of the boat.
 float bow=body.x+2.424;
 vec2 rolling=vec2(p.x-.093*t,p.y+.03*sin(2.*p.x-.18*t));
 float whorl=vn(rolling*vec2(4.82,9.13)+.34*longWind);
 float bankShift=(whorl-.5)*.052+(small-.5)*.018;
 float crossWater=around+bankShift;
 float skin=exp(-abs(crossWater-.035)*12.)*ends;
 float pressure=smoothstep(-.28,.22,bow)*(1.-smoothstep(.51,2.86,bow));
 float rib=exp(-10.8*abs(crossWater-.104-.079*bow))*pressure;
 float joinWave=exp(-17.*abs(crossWater-.12))*ends;
 float contact=skin*.61+rib*.84+joinWave*.35;
 // Vortices shed from the stern alternate their direction and widen
 // with age. Warp them with the local current to break uniform bands.
 float tail=body.x-1.78;
 float age=max(0.,tail);
 float train=smoothstep(-.89,1.03,tail)*exp(-age*.358);
 float lane=.27+.135*age+.126*sin(age*2.73+2.*whorl+signSide*.819);
 float driftEdge=abs(body.y)-lane+.271*(whorl-.5);
 float eddy=train*exp(-abs(driftEdge)*2.716);
 float stream=train*exp(-abs(body.y)/(.614+.167*age));
 float crest=.142*sin(31.*crossWater-1.7*bow)*contact+.134*sin((crossWater-.12)*23.+bow*.59)*rib;
 vec2 wake=fan(body+vec2(2.44,.0),.32,.344)+.84*fan(body-vec2(1.68,.0),.387,.373);
 float chop=uWake*clamp(contact+.733*eddy,0.,1.);
 float vPhase=12.17*driftEdge+6.*whorl+3.13*body.x-1.94*t;
 vec2 localStress=vec2(-.46*crest+eddy*.099*sin(vPhase),signSide*(crest+.153*eddy*cos(vPhase)));
 vec2 breakage=(.089*skin+.15*eddy+.049*stream+.132*rib)*(.471+whorl)*vec2(fineWind.x+.42*b.y,fineWind.y+.38*b.x);
 vec2 work=.141*wake+localStress+breakage;
 slope+=uWake*bank*vec2(dot(work,vec2(uChine.x,-uChine.y)),dot(work,uChine.xy));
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
 // Follow the blade from its point of entry through the submerged
 // part of the stroke. At lift the last patch expands and fades.
 float turn=0.,lace=0.,splash=0.;
 for(int i=0;i<2;i++){
   vec2 q=p-sources[i].xy;
   float age=sources[i].z;
   float rad=length(q);
   float ring=rad-.772*age-.023;
   float env=smoothstep(0.,.037,age)*exp(-2.706*age);
   splash+=env*(exp(-abs(ring)*42.)+.911*exp(-rad*10.16));
   slope+=bank*env*exp(-25.4*abs(ring))*.093*cos(77.*ring)*q/(rad+.001);
 }
 if(abs(d.x-3.76)<3.06&&abs(d.y+.467)<1.993){
   vec2 across=vec2(0.);
   float strength=0.,wakeAge=0.;
   for(int k=0;k<10;k++){
     vec4 a=uBlade[k],b=uBlade[k+1];
     vec2 ax=b.xy-a.xy;
     float f=clamp(dot(p-a.xy,ax)/max(.000001,dot(ax,ax)),0.,1.);
     vec4 hit=mix(a,b,f);
     vec2 e=p-hit.xy;
     float age=hit.z;
     e+=.023*vec2(fineWind.x,whorl-.5)+.052*longWind;
     float radial=dot(e,e)/(.025+.119*age);
     float influence=hit.w*(1.-smoothstep(.0,1.709,age))*exp(-radial);
     if(influence>strength){
       strength=influence;
       across=e;
       wakeAge=age;
     }
   }
   float r=length(across);
   float dist=r-.056-.232*wakeAge;
   float sweep=cos(68.*dist+4.*whorl)*exp(-abs(dist)*11.);
   slope+=strength*(.104*sweep*across/(r+.001)+.092*fineWind+.077*longWind)*bank;
   turn=strength*(.536+.464*cos(43.*dist+2.*whorl));
   lace=exp(-abs(dist)*23.)*strength;
 }
 // Flow is parallel to the wall at the waterline. A reflected component
 // of the bow wave dissipates as it travels back across the canal.
 float edge=1.-smoothstep(.0,.74,sideDist);
 slope+=uWake*vec2(.047,-.067)*fan(vec2(d.x,abs(d.y)+max(.0,2.*sideDist)),.393,.244)*edge;
 // The 4 cm capillary waves change phase rapidly in grazing views.
 // Integrate the phase over a rectangular camera sample in metres.
 // Include advection and the modulation from both wind fields.
 vec2 phaseFine=vec2(
    169.*drift.y+22.4*drift.x+6.37*t+14.6*fineWind.x+6.8*longWind.y,
    135.4*sweep.x-114.6*sweep.y-8.71*t+9.*fineWind.y+7.41*longWind.x);
 vec2 ex=clamp(.5*abs(dFdx(phaseFine)),.0001,3.141593);
 vec2 ey=clamp(.5*abs(dFdy(phaseFine)),.0001,3.141593);
 vec2 sincFine=(sin(ex)/ex)*(sin(ey)/ey);
 vec2 ripple=vec2(sin(phaseFine.x),cos(phaseFine.y));
 float flake=.0031+.0097*uWind+.0148*chop;
 slope+=flake*spatial*(sincFine*ripple);
 slope*=vec2(.565+.435*bank,.18+.82*bank);
 vec3 N=normalize(vec3(slope.x,1.,slope.y));
 float nv=clamp(dot(view,N),0.,1.);
 vec3 mirror=reflect(-view,N);
 float fresnel=.042+.908*pow(1.-nv,4.36);
 vec2 surf=ref.xy/ref.w;
 vec2 delta=vec2(dot(slope,vec2(view.z,-view.x)),dot(slope,view.xz));
 vec2 uv=clamp(surf+delta*vec2(.153,.369)*(.41+atten*.59),.001,.999);
 // The normal changes inside one output pixel. Integrate its actual
 // reflected area. Keep the long axis anisotropic across the wake.
 vec2 rx=dFdx(uv),ry=dFdy(uv);
 vec3 reflection=textureGrad(tDiffuse,uv,rx,ry).rgb;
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
 // The oar has a finite thickness. Continue its bevel below the
 // waterline through a refracted ray in local blade coordinates. Restrict
 // this to the wet part. A water-plane graphic would detach on parallax.
 float meniscus=0.,woodUnder=0.;
 if(abs(d.x-3.26)<1.528&&abs(d.y+.46)<1.374){
    vec3 cut=(uPaddle*vec4(wp,1.)).xyz;
    vec3 ray=(uPaddle*vec4(refract(-view,N,.75),0.)).xyz;
    vec3 box=uBox.xyz;
    vec3 gap=abs(cut)-box+uBox.w;
    float sd=length(max(gap,vec3(.0)))+min(max(gap.x,max(gap.y,gap.z)),.0)-uBox.w;
    meniscus=exp(-146.*abs(sd));
    // Slab intersection. Evaluate the rounded corners at the ray's
    // entry to keep the effect inside the bevelled silhouette.
    vec3 inv=1./(ray+mix(vec3(-1.),vec3(1.),step(vec3(0.),ray))*.000013);
    vec3 nearBox=-cut*inv-box*abs(inv);
    vec3 farBox=-cut*inv+box*abs(inv);
    float enter=max(.0,max(max(nearBox.x,nearBox.y),nearBox.z));
    float exitBox=min(farBox.x,min(farBox.y,farBox.z));
    if(exitBox>enter){
       vec3 contactPoint=cut+ray*min(enter+.009,.5*(enter+exitBox));
       float edge=length(max(abs(contactPoint)-box+uBox.w,vec3(.0)));
       woodUnder=(1.-smoothstep(.011,.019,edge))*exp(-12.36*enter)*(1.-smoothstep(.007,.304,enter));
       float grain=vn(vec2(contactPoint.x*18.,(contactPoint.y+.6*contactPoint.z)*337.));
       vec3 darkTimber=vec3(.057,.023,.011)*(.36+.64*grain)*(.094+.947*uDay);
       depth=mix(depth,darkTimber,woodUnder);
    }
 }
 vec3 c=mix(depth,reflection,clamp(fresnel+.352-.19*nv,.045,.987)*(1.-.76*woodUnder));
 c*=1.-.31*edge*(.663+.337*shoal);
 c+=vec3(.039,.046,.021)*patina*(.183+.817*uDay);
 // A fine glint is resolved in the near field. The average angular
 // variance of smaller facets widens the reflected source at distance.
 // Both sunlight and mirrored geometry use the very same normal.
 // A slow skiff entrains little air. Most of the trace comes from
 // the reflected shore bending through the shear, not white foam.
 float fray=length(wake)+chop;
 float churn=uWake*clamp(.526*rib+.28*skin+.285*eddy+.134*stream+.078*fray,.0,1.)*bank;
 float mixScale=.64*whorl+.36*small;
 float thread=vn((rolling+.044*slope+.036*longWind)*vec2(15.7,29.13));
 float tiny=vn((rolling+.008*slope+.038*longWind)*vec2(117.,167.));
 float residue=(.84*thread+.16*tiny);
 float weight=smoothstep(.263,.801,.624*mixScale+.376*thread);
 float clots=smoothstep(.429,.714,weight*churn+.39*residue);
 float beads=smoothstep(.695,.916,.84*tiny+.163*thread)*spatial;
 float soda=churn*(.118*weight+.438*clots+.573*beads);
 // Bubbles float with the current as the blade passes. Thresholds are
 // filtered using the surface footprint (including steep grazing views).
 float lift=clamp(1.191*splash+.763*lace+.254*turn+.323*meniscus,.0,1.);
 vec2 spray=p+vec2(.0631*t,-.0191*t)+.049*longWind+.036*slope;
 vec2 cell=mat2(.733,.681,-.681,.733)*spray*81.27;
 vec2 patchID=floor(cell);
 float id=hash12(patchID);
 float radius=.035+.224*pow(hash12(-patchID*1.31),1.6);
 vec2 centre=mix(vec2(radius),vec2(1.-radius),
     vec2(id,hash12(patchID.yx-15.)));
 vec2 airCoord=fract(cell)-centre;
 float distToEdge=length(airCoord)-radius;
 float blur=clamp(40.6*length(fwidth(wp)),.019,.38);
 float pearls=(1.-smoothstep(-blur,blur,distToEdge))*smoothstep(.22,.81,residue);
 float rim=smoothstep(-.481*radius,-.034*radius,distToEdge);
 float topLight=clamp(.446+dot(airCoord,vec2(-.51,.866))/(radius+.031),.0,1.);
 float fizzle=vn(mat2(.887,-.463,.463,.887)*spray*256.62);
 float flecks=smoothstep(.681,.926,tiny*.41+.59*fizzle);
 float patches=smoothstep(.291,.836,.516*thread+.324*whorl+.16*small);
 soda+=lift*(pearls*(.146+.58*rim+.471*topLight)*(.23+.94*patches)
       +(.58*beads+.479*flecks)*(.39+.793*patches)
       +.046*weight+.158*smoothstep(.631,.89,residue));
 vec3 air=mix(vec3(.141,.229,.216),vec3(.646,.694,.603),.427+.573*thread);
 float scatter=arch*(.23+.77*occlusion);
 c=mix(c,(.062+.821*uDay)*air*scatter,clamp(soda+.38*beads*patina,.0,.7));
 // The bright and dark sides of each transient refracting ridge are
 // visible against the dark bottom even when the opposite wall is unlit.
 float peakWave=clamp(lace+.63*splash+.47*turn,0.,1.);
 float rippleLight=clamp(.29-1.94*dot(slope,view.xz),0.,.92);
 float crestLight=(.106+.387*thread+.173*tiny)*(.38+.62*rippleLight);
 c*=1.-.453*meniscus-.336*peakWave*(1.-rippleLight);
 c+=vec3(.267,.411,.388)*(.111+.889*uDay)*arch*(peakWave*crestLight+.359*meniscus)*rippleLight;
 float spec=clamp(dot(mirror,normalize(uSun)),0.,1.);
 float spread=mix(217.,1290.,spatial);
 float peak=pow(spec,spread)*spread*.0047;
 c+=uSolar*(peak+pow(spec,36.)*.047)*arch*occlusion;
 vec3 L=uLamp-wp;
 c+=vec3(1.,.346,.077)*uShine*pow(max(0.,dot(mirror,normalize(L))),84.)/(1.+.28*dot(L,L));
 c+=(.027*chop+.015*uWake*length(wake))*max(0.,small-.32)*(.19+uDay);
 gl_FragColor=vec4(max(vec3(0.),c),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`}

 // A long strip's bounding sphere wraps most of town. Clip the actual
 // receiver in world space; otherwise a second view is shaded when every
 // water pixel lies outside the camera. Work in the local XZ footprint.
 // Conservatively cover all requested elevations before rejecting an edge.
 function surface(fr:T.Frustum,left:number,right:number,near:number,far:number,low:number,high:number){
    let poly=[[left,near],[right,near],[right,far],[left,far]]
    for(const {normal:n,constant:c} of fr.planes){
      const h=c+n.y*(n.y>0?high:low)+.012
      let from=poly[poly.length-1],a=from[0]*n.x+from[1]*n.z+h
      const out:number[][]=[]
      for(const v of poly){
        const b=v[0]*n.x+v[1]*n.z+h
        if((a<0)!==(b<0)){
          const t=a/(a-b)
          out.push([from[0]+t*(v[0]-from[0]),from[1]+t*(v[1]-from[1])])
        }
        if(b>=0)out.push(v)
        from=v;a=b
      }
      if(!out.length)return false
      poly=out
    }
    return true
 }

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
 // Bounds include the shader's apronMask and the neighbouring treads.
 const frustum=new T.Frustum(),matrix=new T.Matrix4()
 return {
  update(high:boolean,rain:number){
    const w=ctx.config.eco?320:high?640:384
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
    plane.visible=!ctx.gray&&rain>.001&&cam.position.y>plane.position.y+.01&&surface(frustum,-7.86,7.86,.68,3.76,plane.position.y-.46,Math.min(1.013,plane.position.y+.46))
    plane.frustumCulled=false
  },
  size:()=>[rt.width,rt.height,field.wbApronLive.value,plane.position.y],
  bytes:()=>rt.width*rt.height*12,
  dispose(){scene.remove(receiver);plane.geometry.dispose();plane.dispose()}
 }
}
// Estimate the waterline on the actual moving blade from its lowest
// support point and long axis. Historical samples are analytic, so they
// have no dependence on render rate and are available immediately on seek.
function immersed(t:number,boat:any,out:T.Vector4){
 const p=blade(t,boat),{tilt,rotation}=boatPose(t,boat)
 if(!p)throw Error('Missing lower support of sculling blade')
 const axis=new T.Vector3(1,0,0).applyEuler(rotation).applyEuler(tilt)
 const depth=-p.y,run=Math.min(.624,Math.max(0,p.y/Math.min(-.04,axis.y)))
 p.addScaledVector(axis,-run)
 return out.set(p.x,p.z,0,T.MathUtils.smoothstep(depth,0,.069))
}
const ages=[0,.068,.136,.214,.311,.443,.603,.811,1.043,1.336,1.708]
export function river(ctx:Context,field:ApronField){
 const scull=ages.map(()=>new T.Vector4())
 const paddle=new T.Matrix4(),support=new T.Matrix4()
 const {scene,config}=ctx,boat=config.geometry.boat
 const local=ctx.story?.waveSources||[]
 const count=15+local.length
 if(count>64)throw Error('Partition the wave field for more than 64 simultaneous sources')
 const impulses=Array.from({length:count},()=>new T.Vector4(0,0,0,0))
 const smallWaves=water.replace(noise,noise.slice(0,noise.indexOf('float vn'))+`
  uniform sampler2D uGrain;
  float vn(vec2 p){return texture2D(uGrain,(p+.5)/512.).r;}
  float fb(vec2 p){
    mat2 r=mat2(1.73,1.15,-1.15,1.73);
    return .54*vn(p)+.263*vn(r*p)+.132*vn(r*r*p)+.065*vn(r*r*r*p);
  }
 `)
 const plane=new Reflector(new T.PlaneGeometry(156,9.24),{textureWidth:1152,textureHeight:648,clipBias:.00024,multisample:0,
 shader:{name:'Canal · finite wake',uniforms:{
 tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},uSequence:{value:0},uTime:{value:0},uDay:{value:1},uRain:{value:0},uWind:{value:0},uShine:{value:0},uWet:{value:1},uWake:{value:1},
 uSun:{value:new T.Vector3()},uSolar:{value:new T.Color()},uSky:{value:new T.Color()},uPaddle:{value:paddle},uBox:{value:new T.Vector4(.312,boat.blade[1]*.5,boat.blade[2]*.5,boat.blade[3])},uBlade:{value:scull},uChine:{value:new T.Vector4()},uBoat:{value:new T.Vector3()},uBank:{value:new T.Vector3(config.geometry.bridge,0,0)},uLamp:{value:new T.Vector3()},sources:{value:impulses}},
 vertexShader:`uniform mat4 textureMatrix;varying vec4 ref;varying vec3 wp;
 void main(){wp=(modelMatrix*vec4(position,1.)).xyz;ref=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
 fragmentShader:(ctx.gray?water.replace('max(vec3(0.),c)','vec3(.223+.087*dot(N,normalize(vec3(.3,1.,.7))))'):config.eco?smallWaves:water).replace('sources[15]','sources['+count+']').replace('i<15;','i<'+count+';')}})
 const mirrored=plane.getRenderTarget().texture
 mirrored.generateMipmaps=true
 mirrored.minFilter=T.LinearMipmapLinearFilter
 mirrored.anisotropy=4
 mirrored.needsUpdate=true
 plane.name='Canal';plane.rotation.x=-Math.PI/2;plane.position.set(0,0,7.817);scene.add(plane)
 // A multi-view frustum is not a six-plane camera. Preserve the
 // reflector if any view might see it.
 plane.intersectsFrustum=f=>!('planes' in f)||surface(f,-78,78,7.817-4.62,7.817+4.62,0,0)
 const apron=pavement(ctx,plane,field)
 const m=plane.material as T.ShaderMaterial,u=m.uniforms
 if(config.eco)u.uGrain={value:ctx.textures.speck}
 // The r188 constructor deep-clones every vector in a uniform array.
 // Share the live storage explicitly, including the paddle transform.
 u.sources.value=impulses;u.uBlade.value=scull;u.uPaddle.value=paddle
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
     quality=level;const w=ctx.config.eco?544:level==='high'?1152:768
     plane.getRenderTarget().setSize(w,Math.round(w*9/16))
    }
    apron.update(level==='high',weather.wet)
    u.uSequence.value=((ctx.liveSeed-config.seed)%65521)/127.
    local.forEach((e:any,i:number)=>impulses[15+i].set(e.point[0],e.point[2],mod(t-e.at,e.cycle),e.strength))
    u.uTime.value=t;u.uDay.value=day;u.uRain.value=weather.drizzle;u.uWind.value=weather.wind;u.uWet.value=weather.wet
    u.uSun.value.copy(dir);u.uSky.value.copy(sky);u.uSolar.value.copy(solar)
    for(let i=0;i<ages.length;i++)immersed(t-ages[i],boat,scull[i]).z=ages[i]
    const {position,tilt,rotation}=boatPose(t,boat)
    paddle.makeRotationFromEuler(tilt).setPosition(position)
      .multiply(support.makeTranslation(boat.pin[0],boat.pin[1],boat.pin[2]))
      .multiply(support.makeRotationFromEuler(rotation))
      .multiply(support.makeTranslation(boat.blade[0]-.312,0,0)).invert()
    u.uChine.value.set(Math.cos(tilt.y),-Math.sin(tilt.y),tilt.z,tilt.x)
    u.uBoat.value.copy(position);u.uLamp.value.copy(lamp);u.uShine.value=lit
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
  memory(){const rt=plane.getRenderTarget();let bytes=rt.width*rt.height*4,w=rt.width,h=rt.height
   for(;;){
      bytes+=8*w*h
      if(w===1&&h===1)break
      w=Math.max(1,w>>1);h=Math.max(1,h>>1)
   }
   return bytes+apron.bytes()},
  state(){return {apron:apron.size(),blade:u.uBlade.value[0].toArray(),impulses:u.sources.value.map((v:T.Vector4)=>v.toArray()),sourceBinding:u.sources.value===impulses&&u.uBlade.value===scull&&u.uPaddle.value===paddle,reflect:[plane.getRenderTarget().width,plane.getRenderTarget().height]}},
  dispose(){apron.dispose();plane.dispose();glints.dispose();flecks.material.dispose()}
 }
}
