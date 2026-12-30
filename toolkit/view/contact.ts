import * as T from 'three'
import {eachMesh} from './core'
import type {Context} from './core'
// A near-field horizon estimator at hand/foot scale for diffuse fill
// and skylight. Quantise to texel centres before reconstructing view-space rays.
// Resolve visibility against the full resolution surface, never blur colour.
export function contact(ctx:Context){
 const {scene,cam,renderer}=ctx
 const material=new T.MeshDepthMaterial({colorWrite:false,depthTest:true,depthWrite:true,side:T.DoubleSide})
 // Keep depth-only draws in their own Three.js render state. Reusing
 // the main scene as a depth target toggles the number of lights twice
 // per frame and invalidates every visible material's light bindings.
 // This scene only borrows children during projection, never reparents.
 const depthView=new T.Scene()
 depthView.matrixWorldAutoUpdate=false
 depthView.overrideMaterial=material
 const layer=20
 const depth=new T.DepthTexture(1,1,T.UnsignedIntType)
 depth.minFilter=depth.magFilter=T.NearestFilter
 const prepass=new T.WebGLRenderTarget(1,1,{depthTexture:depth,magFilter:T.NearestFilter,minFilter:T.NearestFilter})
 const eco=!!ctx.config.eco
 const term=new T.WebGLRenderTarget(1,1,{depthBuffer:false,count:eco?2:1,format:eco?T.RGBAFormat:T.RGFormat,type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter})
 const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const plane=new T.PlaneGeometry(2,2)
 const sh=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{uDepth:{value:depth},uLayers:{value:5},uClip:{value:new T.Vector2(cam.near,cam.far)},uF:{value:new T.Vector2()},uTexel:{value:new T.Vector2()}},
  vertexShader:`varying vec2 uvp;void main(){uvp=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`
    varying vec2 uvp;uniform highp sampler2D uDepth;uniform int uLayers;uniform vec2 uClip,uF,uTexel;
    ${eco?`
   layout(location=1) out highp vec4 lowFrequency;
   uniform mat4 fromEye;
   uniform sampler2D wbFixed;
   uniform highp sampler3D wbField;
   uniform vec3 wbPend[7],groundLight,skyLight,wbCell,wbLo,wbHi;
   uniform vec4 wbSlice;
   uniform float wbDay,watts[7],skyPower;
   vec4 harmonic(vec3 c,float layer){
     vec2 pos=vec2(c.x,(c.y+layer)*.25);
     vec4 a=textureLod(wbField,vec3(pos,(c.z+wbSlice.x)/wbSlice.w),0.);
     if(wbSlice.z==0.)return a;
     vec4 b=textureLod(wbField,vec3(pos,(c.z+wbSlice.y)/wbSlice.w),0.);
     return mix(a,b,wbSlice.z);
   }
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

   vec4 fillLight(vec3 P,vec3 N){
        float eave=(1.-smoothstep(6.18,7.85,abs(P.x)))*(1.-smoothstep(3.74,4.307,P.y))*(1.-smoothstep(1.092,2.06,P.z));
        float reach=smoothstep(-1.38,-.984,P.z);
        float portal=clamp((3.51-P.y)/max(.23,1.304-P.z),0.,1.45)*.482;
        float canopy=1.-eave*mix(.263,.91,wbDay)*(.948-.73*portal);
        vec3 coords=clamp((P+.112*N-wbLo)/(wbHi-wbLo),0.,1.);
        vec4 bounceLow=harmonic((coords*(wbCell-1.)+.5)/wbCell,0.);
        float vis=mix(.202,.992,bounceLow.a)*canopy*mix(.69,1.,smoothstep(-2.68,-1.14,P.z));
        float moon=.083+.917*wbDay;
        vec3 ambientLow=3.14159265*bounceLow.rgb*mix(.725,1.,wbDay)*sqrt(canopy);
        float riverLow=reach*eave*moon;
        // Account for a side opening and a high window without assuming
        // a constant blue skylight several metres inside the tea house.
        float interior=(1.-smoothstep(-2.68,-1.14,P.z))*(1.-smoothstep(6.18,7.85,abs(P.x)))*
                   (1.-smoothstep(3.6,4.23,P.y))*smoothstep(-4.941,-4.717,P.z);
        if(interior>.0001&&wbDay>.0001){
          vec3 west=vec3(-3.066,2.146,-1.24)-P,east=vec3(3.23,2.146,-1.24)-P,bar=vec3(.0,2.463,-1.24)-P;
          vec3 inv=inversesqrt(vec3(dot(west,west),dot(east,east),dot(bar,bar))+vec3(1.093,1.093,1.661));
          vec3 normalLight=max(vec3(.0),vec3(dot(west,N),dot(east,N),dot(bar,N))*inv);
          vec3 solid=vec3(3.058,3.058,3.646)*west.z*inv*inv*inv;
          ambientLow+=interior*wbDay*(vec3(.779,.862,1.016)*dot(normalLight,solid)+vec3(.613,.539,.417)*dot(solid,vec3(.193,.193,.167)));
        }
        ambientLow+=vec3(.311,.409,.529)*riverLow*max(0.,dot(N,vec3(-.44,.017,.882))+.22);

      float fixedPower=0.;
      for(int j=0;j<7;j++){
         vec3 v=wbPend[j]-P;
         float nl=dot(N,v);
         float r2=dot(v,v);
         if(nl<=0.||r2>=4.38*4.38)continue;
         float u=r2/(4.38*4.38);
         float ir=inversesqrt(max(.0001,r2));
         float mask=cutout(P,v)*lampGate(-v,ir,j);
         float f=1.-u*u;
         fixedPower+=watts[j]*nl*ir*mask*f*f*r2/((r2+.068)*max(.01,pow(r2,.89)));
      }
      vec3 hemi=mix(groundLight,skyLight,clamp(.5+.5*N.y,0.,1.));
      // Diffuse sky contains low frequencies only. Keep high-frequency
      // normal-map and environment reflections per visible fragment.
      ambientLow+=(hemi+skyPower*vec3(.647,.752,.876)*(.73+.24*N.y))*vis;
      ambientLow+=vec3(1.,.463,.145)*fixedPower;
      return vec4(ambientLow,vis);
   }
`:''}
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
      ${eco?'lowFrequency=vec4(0.);':''}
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
      for(int slice=0;slice<${ctx.config.eco?4:8};slice++){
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
         axis=${ctx.config.eco?'vec2(-axis.y,axis.x)':'mat2(.70710678,.70710678,-.70710678,.70710678)*axis'};
      }
      float ao=clamp(1.-sum*${ctx.config.eco?'.418':'.209'},.086,1.);
      ${eco?'lowFrequency=fillLight((fromEye*vec4(pos,1.)).xyz,mat3(fromEye)*n);':''}
      gl_FragColor=vec4(ao,z,0.,1.);
    }`})
 const quad=new T.Mesh(plane,sh);quad.frustumCulled=false
 const canvasSize=new T.Vector2()
 const watts=new Float32Array(7)
 const extra={fromEye:{value:cam.matrixWorld},skyLight:{value:new T.Color()},groundLight:{value:new T.Color()},skyPower:{value:0},watts:{value:watts}}
 let powered:T.PointLight[]=[]
 function connect(u:Record<string,T.IUniform>,fixed:T.Texture|null,lamps:T.PointLight[]){
    if(!eco)return
    powered=lamps
    Object.assign(sh.uniforms,extra,{wbFixed:{value:fixed}})
    for(const k of ['wbField','wbLo','wbHi','wbCell','wbSlice','wbPend','wbDay'])sh.uniforms[k]=u[k]
 }
 const uniforms={wbOcclusion:{value:term.texture},wbWash:{value:term.textures[1]??null},wbSize:{value:canvasSize},wbTexel:{value:new T.Vector2()}}
 function include(o:T.Object3D){
   if(o instanceof T.Mesh&&o.material?.isMeshStandardMaterial&&!o.material.transparent&&o.material.name!=='Hair'&&!o.material.name?.startsWith('Eye'))o.layers.enable(layer)
 }
 scene.traverse(include)
 function render(high:boolean){
   if(eco){
     for(let i=0;i<powered.length;i++)watts[i]=powered[i].intensity
     extra.skyLight.value.copy(ctx.hemi.color).multiplyScalar(ctx.hemi.intensity)
     extra.groundLight.value.copy(ctx.hemi.groundColor).multiplyScalar(ctx.hemi.intensity)
     extra.skyPower.value=scene.environmentIntensity
   }
   renderer.getDrawingBufferSize(canvasSize)
   sh.uniforms.uLayers.value=ctx.config.eco?3:high?5:4
   const resolution=ctx.config.eco?.3125:high?.75:.5
   const w=Math.ceil(canvasSize.x*resolution),h=Math.ceil(canvasSize.y*resolution)
   if(prepass.width!==w||prepass.height!==h){prepass.setSize(w,h);term.setSize(w,h)}
   uniforms.wbTexel.value.set(1/w,1/h);sh.uniforms.uTexel.value.copy(uniforms.wbTexel.value)
   sh.uniforms.uF.value.set(1/cam.projectionMatrix.elements[0],1/cam.projectionMatrix.elements[5])
   const mask=cam.layers.mask,auto=renderer.shadowMap.autoUpdate,needs=renderer.shadowMap.needsUpdate
   const rt=renderer.getRenderTarget()
   try{
    cam.layers.set(layer);renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false
    if(scene.matrixWorldAutoUpdate)scene.updateMatrixWorld()
    depthView.children=scene.children
    renderer.setRenderTarget(prepass);renderer.render(depthView,cam)
    renderer.setRenderTarget(term);renderer.render(quad,ortho)
   }finally{
    depthView.children=[]
    renderer.setRenderTarget(rt)
    renderer.shadowMap.autoUpdate=auto;renderer.shadowMap.needsUpdate=needs;cam.layers.mask=mask
   }
 }
 return {connect,render,include,uniforms,material,bytes:()=>(eco?24:12)*prepass.width*prepass.height,dispose(){material.dispose();sh.dispose();term.dispose();prepass.dispose();depth.dispose();plane.dispose()}}
}
export const ambientCode=`
 uniform sampler2D wbFootings;
 float innerBearing(vec3 p,vec3 N){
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
 float bearing(vec3 p,vec3 N){
    float value=1.;
    // Leaf contact lives in the spare green channel. The table encodes
    // only occupied 160 mm cells. One texel around each tile is a gutter.
    if(p.y<.858&&p.y>.135&&p.z>1.75&&p.z<3.292&&N.y>.28&&abs(p.x)<7.03){
       float row=floor((.8-p.y)/.16+.5);
       float face=p.y-(.8-.16*row);
       vec2 cell=vec2(p.x+7.04,p.z-1.75-.34*row)/.16;
       if(abs(face)<.004&&cell.y>=.0&&cell.y<1.&&row>=.0&&row<5.){
          int spot=int(floor(texelFetch(wbFootings,ivec2(int(cell.x),1430+int(row)),0).g*255.+.5));
          if(spot<176){
             vec2 at=vec2(float(spot%16),float(spot/16))*128.+vec2(1.)+fract(cell)*126.;
             float oc=textureLod(wbFootings,at/2048.,0.).g;
             value=mix(1.,oc,(1.-smoothstep(.0005,.004,abs(face)))*smoothstep(.28,.81,N.y));
          }
       }
    }else if(p.y>=.927){
       value=innerBearing(p,N);
    }
    return value;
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
// Integrate the solid angle of the underside over a horizontal receiver.
// Work in grid units. The projected area of one sample is one texel.
// Nearest height wins within an outline, so a thin solid is counted once.
function leafShadows(world:T.Object3D,data:Uint8Array){
 const tables=new Map<number,Float32Array>(),scale=126/.16
 let specimens=0,covered=0
 eachMesh(world,o=>{
   if(!/^Drift(?:\.\d+)?$/.test(o.userData.worldID||o.name))return
   const g=o.geometry,pos=g.getAttribute('position')
   if(!pos)return
   const points=Array.from({length:pos.count},(_,i)=>new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld))
   const bounds=new T.Box3().setFromPoints(points)
   const row=Math.round((.8-bounds.min.y)/.16),h=.8-.16*row
   if(row<0||row>4||Math.abs(bounds.min.y-h)>.0012)return
   const z=1.75+.34*row
   for(const p of points){
      p.x=(p.x+7.04)*scale
      p.y=(p.y-h)*scale
      p.z=(p.z-z)*scale
   }
   const x0=Math.floor((bounds.min.x+7.04)*scale)
   const w=Math.ceil((bounds.max.x+7.04)*scale)-x0+1
   if(w<2||w>128)return
   const bottom=new Float32Array(126*w);bottom.fill(1e4)
   const pick=(i:number)=>points[g.index?g.index.getX(i):i]
   for(let k=0;k<(g.index?.count??pos.count);k+=3){
      const a=pick(k),b=pick(k+1),c=pick(k+2)
      const x1=b.x-a.x,x2=c.x-a.x,y1=b.z-a.z,y2=c.z-a.z
      const det=x1*y2-x2*y1
      if(Math.abs(det)<1e-8)continue
      const left=Math.floor(Math.min(a.x,b.x,c.x)),right=Math.ceil(Math.max(a.x,b.x,c.x))
      const top=Math.max(0,Math.floor(Math.min(a.z,b.z,c.z))),end=Math.min(126,Math.ceil(Math.max(a.z,b.z,c.z)))
      for(let y=top;y<end;y++)for(let x=left;x<right;x++){
        const dx=x+.5-a.x,dy=y+.5-a.z
        const u=(y2*dx-x2*dy)/det,v=(-y1*dx+x1*dy)/det
        if(u<0||v<0||u+v>1)continue
        const i=x-x0+w*y
        bottom[i]=Math.min(bottom[i],a.y+(b.y-a.y)*u+(c.y-a.y)*v)
      }
   }
   specimens++
   for(let i=0;i<bottom.length;i++){
     if(bottom[i]>15)continue
     covered++
     const altitude=Math.max(1.47,bottom[i]+.773),q=altitude*altitude
     const x=i%w+x0,y=Math.floor(i/w)
     const r=Math.ceil(Math.min(19,5.*altitude))
     const base=row*88
     for(let col=Math.max(0,Math.floor((x-r-1)/126));col<=Math.min(87,Math.floor((x+r+1)/126));col++){
       const key=base+col
       let field=tables.get(key)
       if(!field){field=new Float32Array(128*128);tables.set(key,field)}
       const cx=x-126*col+1,cy=y+1
       const start=Math.max(0,cx-r),stop=Math.min(127,cx+r)
       for(let v=Math.max(0,cy-r);v<=Math.min(127,cy+r);v++){
          const d2=(v-cy)**2+q
          for(let u=start;u<=stop;u++){
             const range=d2+(u-cx)**2
             field[v*128+u]+=q/(Math.PI*range*range)
          }
       }
     }
   }
 })
 if(tables.size>176)throw Error('Leaf coverage exceeds the landing atlas')
 let spot=0,active=0
 for(const [key,tile] of tables){
    const x=128*(spot%16),y=128*Math.floor(spot/16)
    data[2*(key%88+2048*(1430+Math.floor(key/88)))+1]=spot
    for(let i=0;i<tile.length;i++){
       const amount=Math.min(1.,tile[i])
       if(amount>.1)active++
       data[2*(x+i%128+2048*(y+Math.floor(i/128)))+1]=Math.round(255*(1.-.856*amount))
    }
    spot++
 }
 return {specimens,tiles:spot,covered,active,pixelsPerMetre:scale}
}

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
 const litter=leafShadows(world,data)
 const atlas=new T.DataTexture(data,side,side,T.RGFormat)
 atlas.userData.litter=litter
 atlas.minFilter=atlas.magFilter=T.LinearFilter;atlas.needsUpdate=true
 atlas.name='Static footings';ctx.textures.occlusion=atlas
 return imprints
}
