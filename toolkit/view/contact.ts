import * as T from 'three'
import {eachMesh} from './core'
import type {Context} from './core'
// A near-field horizon estimator at hand/foot scale for diffuse fill
// and skylight. Quantise to texel centres before reconstructing view-space rays.
// Resolve visibility against the full resolution surface, never blur colour.
export function contact(ctx:Context){
 const {scene,cam,renderer}=ctx
 const material=new T.MeshDepthMaterial({colorWrite:false,depthTest:true,depthWrite:true,side:T.DoubleSide})
 const layer=20
 const depth=new T.DepthTexture(1,1,T.UnsignedIntType)
 depth.minFilter=depth.magFilter=T.NearestFilter
 const prepass=new T.WebGLRenderTarget(1,1,{depthTexture:depth,magFilter:T.NearestFilter,minFilter:T.NearestFilter})
 const term=new T.WebGLRenderTarget(1,1,{depthBuffer:false,format:T.RGFormat,type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter})
 const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const plane=new T.PlaneGeometry(2,2)
 const sh=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{uDepth:{value:depth},uLayers:{value:5},uClip:{value:new T.Vector2(cam.near,cam.far)},uF:{value:new T.Vector2()},uTexel:{value:new T.Vector2()}},
  vertexShader:`varying vec2 uvp;void main(){uvp=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
    varying vec2 uvp;uniform highp sampler2D uDepth;uniform int uLayers;uniform vec2 uClip,uF,uTexel;
    vec3 positionAt(vec2 uv){
     float z=textureLod(uDepth,uv,0.).x;
     float d=uClip.x*uClip.y/(uClip.y*(1.-z)+z*uClip.x);
     return vec3((uv*2.-1.)*uF,-1.)*d;
    }
    vec3 partial(vec2 uv,vec3 p,vec2 offset){
       vec3 a=p-positionAt(uv-offset),b=positionAt(uv+offset)-p;
       return abs(a.z)<abs(b.z)?a:b;
    }
    void main(){
      vec2 uv=uvp;
      vec3 pos=positionAt(uv);float z=-pos.z;
      if(z>27.){gl_FragColor=vec4(1.,z,0.,1.);return;}
      vec3 dx=partial(uv,pos,vec2(uTexel.x,0.)),dy=partial(uv,pos,vec2(0.,uTexel.y));
      vec3 g=cross(dx,dy);
      vec3 n=g*inversesqrt(max(dot(g,g),1.e-20));
      vec2 stride=2.*z*uF*uTexel;
      float pix=stride.x;
      // A different angular offset at adjacent pixels, no feedback or temporal bias.
      float j=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float k=fract(j*8.1786);
      float phase=j*.78539816;
      vec2 axis=vec2(cos(phase),sin(phase));
      float sum=0.;
      float bias=.00047+.000102*z+.049*pix;
      for(int slice=0;slice<8;slice++){
         float horizon=0.;
         float nearTerm=0.;
         float spacing=max(pix*1.08,.0028);
         float r=mix(1.,1.87,k)*spacing;
         for(int pass=0;pass<5;pass++){
            if(pass>=uLayers)break;
            vec2 off=round(axis*max(vec2(1.16),vec2(r)/stride));
            vec2 at=uv+off*uTexel;
            if(all(lessThan(abs(at-.5),vec2(.5)))){
              vec3 ray=positionAt(at)-pos;
              float len=length(ray);
              float hemi=clamp((dot(n,ray)-bias)/max(.0003,len)-.052,0.,1.);
              float hard=hemi*(1.-smoothstep(.014,.157,len));
              nearTerm=max(nearTerm,hard);
              horizon=max(horizon,hemi*(1.-smoothstep(.072,.682,len)));
            }
            r=r*(uLayers==5?2.927:4.71)+.0007;
         }
         sum+=.38*nearTerm+.62*horizon;
         k=fract(k+.61803399);
         axis=mat2(.70710678,.70710678,-.70710678,.70710678)*axis;
      }
      float ao=clamp(1.-sum*.209,.086,1.);
      gl_FragColor=vec4(ao,z,0.,1.);
    }`})
 const quad=new T.Mesh(plane,sh);quad.frustumCulled=false
 const canvasSize=new T.Vector2()
 const uniforms={wbOcclusion:{value:term.texture},wbSize:{value:canvasSize},wbTexel:{value:new T.Vector2()}}
 function include(o:T.Object3D){
   if(o instanceof T.Mesh&&o.material?.isMeshStandardMaterial&&!o.material.transparent&&o.material.name!=='Hair'&&!o.material.name?.startsWith('Eye'))o.layers.enable(layer)
 }
 scene.traverse(include)
 function render(high:boolean){
   renderer.getDrawingBufferSize(canvasSize)
   sh.uniforms.uLayers.value=high?5:4
   const resolution=high?.75:.5
   const w=Math.ceil(canvasSize.x*resolution),h=Math.ceil(canvasSize.y*resolution)
   if(prepass.width!==w||prepass.height!==h){prepass.setSize(w,h);term.setSize(w,h)}
   uniforms.wbTexel.value.set(1/w,1/h);sh.uniforms.uTexel.value.copy(uniforms.wbTexel.value)
   sh.uniforms.uF.value.set(1/cam.projectionMatrix.elements[0],1/cam.projectionMatrix.elements[5])
   const mask=cam.layers.mask,auto=renderer.shadowMap.autoUpdate,needs=renderer.shadowMap.needsUpdate
   const bg=scene.background,over=scene.overrideMaterial,rt=renderer.getRenderTarget()
   try{
    cam.layers.set(layer);renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false
    scene.background=null;scene.overrideMaterial=material
    renderer.setRenderTarget(prepass);renderer.render(scene,cam)
    renderer.setRenderTarget(term);renderer.render(quad,ortho)
   }finally{
    renderer.setRenderTarget(rt);scene.overrideMaterial=over;scene.background=bg
    renderer.shadowMap.autoUpdate=auto;renderer.shadowMap.needsUpdate=needs;cam.layers.mask=mask
   }
 }
 return {render,include,uniforms,bytes:()=>12*prepass.width*prepass.height,dispose(){material.dispose();sh.dispose();term.dispose();prepass.dispose();depth.dispose();plane.dispose()}}
}
export const ambientCode=`
 uniform sampler2D wbFootings;
 float bearing(vec3 p,vec3 N){
    if(N.y<.057||p.y<.927||p.y>3.006||abs(p.x)>7.41||p.z>1.839)return 1.;
    vec2 at=vec2(0.);
    float dy=10.;
    bool raised=false;
    if(p.y<1.009){
       at=(p.xz+vec2(7.5,5.14))*132.;
       dy=abs(p.y-.96);
    }else if(p.z< -4.298&&p.z> -4.772){
       float row=clamp(floor((p.y-1.2555)/.569+.5),0.,3.);
       dy=abs(p.y-1.2555-row*.569);
       at=(p.xz+vec2(7.5,4.79))*132.+vec2(0.,928.+68.*row);
    }else if(p.z< -2.7&&p.z> -3.584){
       vec2 base=vec2(p.x>0.?2.257:-5.98,-3.594);
       if(p.x<base.x||p.x>base.x+1.781)return 1.;
       at=(p.xz-base)*421.+vec2(1050.,1536.);
       raised=p.y>1.712;dy=abs(p.y-(raised?1.7285:1.686));
    }else if(p.z< -.93&&p.z> -1.536&&abs(p.x)<1.99){
       at=(p.xz+vec2(2.,1.544))*512.+vec2(0.,1200.);
       dy=abs(p.y-1.815);
    }else if(p.z>.042&&p.z<.814&&p.x>.0&&p.x<1.59){
       at=(p.xz-vec2(-.011,.037))*633.+vec2(0.,1536.);
       raised=p.y>1.723;dy=abs(p.y-(raised?1.7425:1.7));
    }
    if(dy>.029)return 1.;
    vec2 a=textureLod(wbFootings,at/2048.,0.).rg;
    return mix(1.,raised?a.g:a.r,(1.-smoothstep(.0026,.0157,dy))*smoothstep(.07,.56,N.y));
 }
 uniform sampler2D wbOcclusion;
 uniform vec2 wbSize,wbTexel;
 float localVisibility(float z){
    if(cameraPosition.y<0.||z>26.)return 1.;
    vec2 uv=gl_FragCoord.xy/wbSize;
    float weight=.081,ao=.081;
    for(int xi=-1;xi<=1;xi++){
     for(int yi=-1;yi<=1;yi++){
       vec2 tap=textureLod(wbOcclusion,uv+vec2(float(xi),float(yi))*wbTexel*1.147,0.).rg;
       float w=(1.-.157*float(xi*xi+yi*yi))/(1.+pow(abs(tap.y-z)/(.0056+.0054*z),2.));
       weight+=w;ao+=w*tap.x;
     }
    }
    return ao/weight;
 }
`

// Planar receivers are part of this model's recipe. Supplement the view-space
// estimate with metre-scale contact lobes measured on the actual static solids.
// A single RG8 atlas shared by main and reflection views costs 8 MiB, generated
// after loading, before batching. No light, shadow image or colour in albedo.
export function footings(ctx:Context){
 const {world}=ctx
 world.updateWorldMatrix(true,true)
 const side=2048,data=new Uint8Array(2*side*side);data.fill(255)
 const ridges=[
   [-7.5,-5.14,132,0,0,2000,926,.96],
   ...Array.from({length:4},(_,i)=>[-7.5,-4.79,132,0,928+i*68,2000,68,1.2555+i*.569]),
   [-2,-1.544,512,0,1200,2048,332,1.815],
   [-.011,.037,633,0,1536,1032,505,1.7],
   [-5.98,-3.594,421,1050,1536,756,385,1.686],
   [2.25,-3.594,421,1050,1536,756,385,1.686]
 ]
 // Store the two identical interior serving arrangements once.
 const box=new T.Box3(),p=new T.Vector3(),r=new T.Vector3()
 let imprints=0
 eachMesh(world,o=>{
   const id=String(o.userData.worldID||o.name)
   if(!/^(Teacup|Teapot|Glazed stoneware|Caddy shoe|Tea boat|Ledger|Table leg|Shelf standard|Column pad|Water table|Rear joinery|Half wall|Door saddle|Parcel)/.test(id))return
   for(let a=o.parent;a&&a!==world;a=a.parent)if(a.userData.dynamic||a.name==='TeaBowl')return
   box.setFromObject(o,/^Caddy shoe/.test(id));box.getCenter(p);box.getSize(r)
   const y=box.min.y
   const cup=/^Teacup/.test(id),pot=/^Teapot/.test(id),vase=/^Glazed stoneware/.test(id)
   const round=cup||pot||vase||/^Caddy shoe/.test(id)
   const factor=cup?.512:pot?.558:vase?.78:1
   const width=r.x*.5*factor,depth=r.z*.5*factor
   for(const [x,z,pixels,lx,ly,w,h,floor] of ridges){
     const layer=Math.round((y-floor)/.0425)
     if(layer!==0&&!(layer===1&&(cup||pot)&&floor<1.75&&floor>1.65))continue
     if(Math.abs(y-floor-layer*.0425)>.0041||p.x<x-.001||p.x>x+w/pixels||p.z<z||p.z>z+h/pixels)continue
     if(floor===1.686&&x>0)continue
     const rx=(p.x-x)*pixels,rz=(p.z-z)*pixels
     const scale=Math.min(.238,.021+Math.min(width,depth)*.705+r.y*.121)
     const feather=Math.min(.036,.0046+Math.min(width,depth)*.121)
     const um=Math.max(0,Math.floor(rx-pixels*(width+2.17*scale)))
     const vm=Math.max(0,Math.floor(rz-pixels*(depth+2.17*scale)))
     const un=Math.min(w,Math.ceil(rx+pixels*(width+2.17*scale)))
     const vn=Math.min(h,Math.ceil(rz+pixels*(depth+2.17*scale)))
     for(let v=vm;v<vn;v++)for(let u=um;u<un;u++){
       const dx=Math.abs(u+.5-rx)/pixels,dz=Math.abs(v+.5-rz)/pixels
       const d=round?Math.max(0,Math.sqrt(dx*dx+dz*dz)-width):
        Math.sqrt(Math.max(0,dx-width)**2+Math.max(0,dz-depth)**2)
       const index=2*(lx+u+side*(v+ly))+layer
       const shade=1.-.571*Math.exp(-d/feather)-.389*Math.exp(-(d*d)/(scale*scale*.394))
       data[index]=Math.min(data[index],Math.round(255*shade))
     }
     imprints++
   }
 })
 const atlas=new T.DataTexture(data,side,side,T.RGFormat)
 atlas.minFilter=atlas.magFilter=T.LinearFilter;atlas.needsUpdate=true
 atlas.name='Static footings';ctx.textures.occlusion=atlas
 return imprints
}
