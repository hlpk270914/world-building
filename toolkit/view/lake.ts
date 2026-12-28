import * as T from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'
import {sky,noise} from './core'
import type {Context} from './core'

export function morning({scene,config,random,textures,gray}:Context){
 const c=config.light
 const skyMat=sky(scene,`
 varying vec3 ray;
 uniform vec3 skyColor,lightDir,warm,mist;
 uniform float clock;
 ${noise}
 uniform sampler2D clouds;
 uniform float daylight;
 void main(){
   vec3 d=normalize(ray);
   vec2 uv=vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
   vec3 dome=texture2D(clouds,uv+vec2(.132+.000379*clock,0.)).rgb;
   float sun=max(0.,dot(lightDir,d));
   vec3 v=mix(vec3(.027,.059,.123),skyColor,daylight);
   v+=min(vec3(2.6),dome)*.618*daylight;
   v+=warm*(.3*pow(sun,18.)+.66*pow(sun,78.)+9.*smoothstep(.99968,.99993,sun))*daylight;
   gl_FragColor=vec4(v,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,{clouds:{value:textures.hdr??null},daylight:{value:1},clock:{value:0},skyColor:{value:new T.Color(c.sky)},warm:{value:new T.Color(c.sun)},mist:{value:new T.Color(c.fog)},lightDir:{value:new T.Vector3().fromArray(c.position).normalize()}})
 skyMat.visible=!gray
 const lake=new T.Mesh(new T.PlaneGeometry(290,135),new T.ShaderMaterial({
   uniforms:{clock:{value:0},mist:{value:new T.Color(c.fog)},lightDir:{value:new T.Vector3().fromArray(c.position).normalize()}},
   vertexShader:`varying vec3 wp;
    void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
   fragmentShader:`varying vec3 wp;
     uniform vec3 mist,lightDir; uniform float clock;
     ${noise}
     void main(){
      vec3 d=normalize(wp-cameraPosition);float t=clock;
      float n=fb(wp.xz*vec2(.87,6.)+vec2(0.,t*.46));
      float glow=pow(max(0.,dot(normalize(lightDir.xz),normalize(d.xz))),23.);
      float w=smoothstep(.4,.68,n);
      vec3 water=mix(vec3(.064,.156,.171),mist,.23+.32*w+.23*smoothstep(0.,60.,length(wp)));
      gl_FragColor=vec4(${gray?'vec3(.236)':'water+vec3(.84,.75,.63)*glow*(.34+.61*w)'},1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`}))
 lake.rotation.x=-Math.PI/2;lake.position.set(0,-1.12,-71.92);scene.add(lake)
 const road=new Reflector(new T.PlaneGeometry(125,22),{textureWidth:960,textureHeight:540,multisample:0,clipBias:.0003,
  shader:{name:'Standing water',uniforms:{tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null},clock:{value:0},wet:{value:0},fine:{value:1},rain:{value:0}},
  vertexShader:`uniform mat4 textureMatrix;varying vec4 refl;varying vec3 wp;
   void main(){wp=(modelMatrix*vec4(position,1.)).xyz;refl=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
  fragmentShader:`uniform sampler2D tDiffuse;uniform float clock,wet,fine,rain;varying vec4 refl;varying vec3 wp;
  ${noise}
  void main(){
    vec2 p=wp.xz;
    if(abs(p.y-1.774)<.098 && abs(p.x-.8)<14.132 && abs(mod(p.x-.8+1.72,3.44)-1.72)<.36)discard;
    float grain=mix(vn(p*160.)*.45+vn(p*49.)*.55,.5,smoothstep(.002,.085,length(fwidth(p)))*.76);
    float surface=fb(p*vec2(1.4,3.2));
    float seams=fb(p*vec2(.65,1.5)+vec2(surface*.48));
    float tire=1.-smoothstep(.08,.38,abs(abs(p.y-3.71)-.81));
    float curb=1.-smoothstep(1.6,1.89,p.y);
    float pool=smoothstep(.505,.566,seams+.087*(surface-.45)+.105*curb+.18*(wet-.76)-.035*tire);
    float rough=(1.-pool)*.7+.15;
    vec2 rg=fract(p*1.56)-.5;float id=hash12(floor(p*1.56));
    float age=fract(clock*.81+id*100.);
    float r=length(rg);
    float ripple=cos((r-age*.38)*123.)*(1.-smoothstep(0.,.05,abs(r-age*.38)))*(1.-age)*step(id,rain*1.65)*pool;
    vec2 uv=refl.xy/refl.w;
    vec2 off=vec2(surface-.5,grain-.5)*rough*vec2(.011,.099)+rg*ripple*.048;
    off+=vec2(.0018,.0035)*(vn(p*vec2(11.,39.))-.5);
    float blur=rough*.0062;
    vec3 reflected=texture2D(tDiffuse,uv+off).rgb*.42;
    reflected+=texture2D(tDiffuse,uv+off+vec2(blur*.86,blur)).rgb*.29;
    reflected+=texture2D(tDiffuse,uv+off-vec2(blur*.86,blur)).rgb*.29;
    float facing=abs(normalize(cameraPosition-wp).y);
    float fr=.049+.64*pow(1.-facing,3.);
    vec3 base=vec3(.036,.043,.049)*(.43+grain*.94+surface*.14)*(1.-tire*.15)*(1.-curb*.47);
    base+=vec3(.017)*smoothstep(.65,.91,grain);
    float mask=wet*(.21+surface*.17+pool*.68)*fr;
    vec3 result=mix(base,reflected,mask)+.026*abs(ripple);
    float roadCover=smoothstep(48.4,53.7,abs(wp.x));
    float haze=smoothstep(20.,82.,distance(wp,cameraPosition));
    result=mix(result,vec3(.125,.173,.193),haze*.758);
    result*=1.-.877*roadCover;
    gl_FragColor=vec4(${gray?'vec3(.237)':'result'},1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`}})
 road.rotation.x=-Math.PI/2;road.position.z=11.77;scene.add(road)
 const mat=road.material as T.ShaderMaterial
 let last=''
 return {
   update(time:number,wet:number,wind:number,rain:number,q:string,day:number,dir:T.Vector3){
    skyMat.uniforms.daylight.value=day;skyMat.uniforms.lightDir.value.copy(dir).normalize()
    lake.material.uniforms.lightDir.value.copy(dir).normalize()
    skyMat.uniforms.clock.value=time*wind;lake.material.uniforms.clock.value=time*wind
    mat.uniforms.clock.value=time;mat.uniforms.wet.value=wet;mat.uniforms.rain.value=rain
    if(q!==last){last=q;const size=q==='high'?960:448;road.getRenderTarget().setSize(size,size*9/16)}
   },dispose(){road.dispose()}
 }
}
