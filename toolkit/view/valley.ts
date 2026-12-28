import * as T from 'three'
import {seed,noise} from './core'
import type {Context} from './core'
import {Stream} from './garden'
const V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z),tau=Math.PI*2

// Analytic height at any polar position. Sample distant octaves only while
// the local spacing can resolve them. No imaged mountains or tree cards.
export function valley(ctx:Context){
 const {scene}=ctx
 const s=seed(ctx.config.seed+2026),grid=Array.from({length:16384},s)
 const at=(a:number,b:number)=>grid[(a&127)+((b&127)<<7)]
 const slope=T.MathUtils.smoothstep
 function f(x:number,y:number){
   const i=Math.floor(x),j=Math.floor(y),l=x-i,k=y-j,u=l*l*(3-2*l),v=k*k*(3-2*k)
   return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v
 }
 function height(theta:number,d:number){
   const x=Math.sin(theta)*d,z=-Math.cos(theta)*d
   const front=slope(-z/d,.03,.49)
   const a=x*.027,b=z*.028
   let y=0
   for(let k=0;k<7;k++){
      const attenuate=1-slope((d*.00486+.24)*.026*2**k,.221,.751)
      y+=attenuate*.491**k*(f(a*2**k+13.461,b*2**k+62.129)-.5)
   }
   const flank=(1-slope(Math.abs(z),6.5,27))*(1-slope(d,51,114))
   const phase=d*(.121+.012*Math.sin(theta*3))+f(a*.73,b*.58)*3.51
   const cut=(.61+.39*Math.sin(phase))*(1-flank*.86)
   const foothill=slope(d,14,29),distance=slope(d,39,190)
   const relief=(.109+distance*.178)*(.565+.676*cut+.843*y)
   const h=-2.35+foothill*d*(.024+relief*.768*cut)*slope(d,14+19*front,37+32*front)
   const basin=h+.684*(f(a*6.85,b*7.68)-.5)*foothill+.42*(f(a*13.3,b*11.1)-.5)
   const u=Math.abs(x),v=Math.abs(z-4.455)
   const bed=1-slope(v,9.62,16.9)
   const shoulder=1.-slope(u,50.83,52.792)
   const headland=slope(u,50.83,53.518)*(1.-slope(u,59.7,98.3))*(1.-slope(v,7.12,25.64))
   const reach=Math.max(basin,(10.48+3.27*f(a*1.71,b*1.83)-.061*v*v)*headland-1.412)
   return reach*(1.-bed*shoulder)+Math.min(-.782,basin)*bed*shoulder
 }
 const night=new T.Color('#33413a'),field=new T.Color('#465544')
 const spruce=new T.Color('#132e29'),jade=new T.Color('#355244'),moss=new T.Color('#576448')
 const treeColor=new T.Color()
 // Root each silhouette in a sampled terrain point. A trunk supports irregular
 // tiers of needles or two interlocking lobes of broad leaves.
 function crown(g:Stream,x:number,z:number,y:number,h:number,r:number,c:T.Color,pine:boolean,near:boolean){
   const segments=near?8:5,firstAngle=s()*tau
   const rows=pine?near?6:4:3,off=g.p.length/3
   const tangent=(s()-.5)*.33*r
   const bank=(s()-.5)*.271*r
   for(let j=0;j<rows;j++){
     const v=j/(rows-.27)
     const w=pine?(1.27-.57*v)*(j%2?.527:1):[.57,1,.83][j]
     for(let i=0;i<segments;i++){
       const a=firstAngle+tau*(i+(j%2)*.385)/segments
       const radius=(.647+.569*s())*r*w
       const dy=(s()-.5)*(pine?.193:.292)
       const u=(v+dy)*.96
       g.add(V(x+u*tangent+Math.cos(a)*radius,y+h*(u-(pine?.06:.131)),z+bank*u+Math.sin(a)*radius),c,.33+.196*s()+v*.563,.14+v*.63,1)
       if(j){
         const a=off+(j-1)*segments+i,b=off+(j-1)*segments+(i+1)%segments
         g.quad(a,a+segments,b+segments,b)
       }
     }
   }
   const tip=g.p.length/3
   g.add(V(x+tangent,y+h*(pine?1:.814),z+bank),c,1.16,.992,1)
   for(let i=0;i<segments;i++)g.f.push(tip-segments+i,tip,tip-segments+(i+1)%segments)
 }
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.969,side:T.DoubleSide})
 const n=48,m=152,wedges=36
 for(let k=0;k<wedges;k++){
    const patch=new Stream()
    for(let j=0;j<=m;j++){
       const d=13+205*(j/m)**1.397
       for(let i=0;i<=n;i++){
          const a=(k+i/n)*tau/wedges
          const x=Math.sin(a)*d,z=-Math.cos(a)*d,y=height(a,d)
          const shade=.512+.476*f(x*.271,z*.248)+.273*f(x*.713,z*.641)
          const tone=night.clone().lerp(field,f(x*.083,z*.117))
          patch.add(V(x,y,z),tone,shade,.732,0)
          if(i&&j){
             const top=j*(n+1)+i
             patch.quad(top-n-2,top-n-1,top,top-1)
          }
       }
    }
    const origins=438
    for(let q=0;q<origins;q++){
       const d=22+195*s(),theta=(k+s())*tau/wedges
       const x=Math.sin(theta)*d,z=-Math.cos(theta)*d,y=height(theta,d)
       if(y<-.955||(Math.abs(x)<54.2&&Math.abs(z-4.455)<10.6)||(Math.abs(x)<49&&Math.abs(z)<20&&z>0))continue
       const bed=f(x*.078,z*.086),near=d<87
       if(bed<.247&&!near)continue
       const pine=f(x*.113,z*.129)*.576+.424*s()>.579
       const h=(.476+.751*s()**1.67)*(.796+bed)*(pine?1.89:1.67)*(near?.991:1.)
       const r=h*(pine?.348:.642)
       treeColor.copy(spruce).lerp(pine?jade:moss,s()).multiplyScalar(.797+.398*s())
       const root=y-Math.min(h*.37,.356)
       crown(patch,x,z,root,h,r,treeColor,pine,near)
       if(near&&r>.421){
         const side=theta*3+bed*8.4
         const count=2
         for(let i=0;i<count;i++){
            const a=side+i*tau/count
            const split=1.-i*.186
            const px=x+Math.cos(a)*r*.673,pz=z+Math.sin(a)*r*.673
            crown(patch,px,pz,root+h*.219*split,h*split*.616,r*(.476+s()*.247),treeColor,pine,false)
         }
       }
    }
    const model=patch.finish('Lake ridge '+k)
    model.receiveShadow=false;model.castShadow=false;model.material.dispose()
    model.material=material;scene.add(model)
 }
 const strength={value:1}
 material.onBeforeCompile=s=>{
   s.uniforms.reliefLight=strength
   s.vertexShader='varying vec3 part;\nvarying vec2 heightUV;\n'+s.vertexShader.replace('#include <project_vertex>',`part=position; heightUV=uv;
   #include <project_vertex>`)
   s.fragmentShader='uniform float reliefLight; varying vec3 part; varying vec2 heightUV;\n'+noise+s.fragmentShader
    .replace('#include <opaque_fragment>',`
       // Through cut at each mouth, matching the vault in the source mesh.
       if(abs(part.x)>49.&&abs(part.x)<61.74&&length(vec2(part.z-4.455,max(0.,part.y-2.671)))<4.592)discard;
       ${ctx.gray?'':`
       vec2 leaf=vec2(part.x*.756+part.z*.584,part.y+.213*part.z-.33*part.x);
       vec2 grain=vec2(part.z*.816-part.x*.241,part.y-.196*part.z);
       float distant=smoothstep(.18,.613,length(fwidth(leaf)));
       float d=length(part.xz);
       float tuft=fb(leaf*4.462+fb(grain*1.792));
       float branch=fb(grain*2.199+tuft*.419);
       float local=vn(leaf*14.17+branch*.96);
       float shadow=1.-smoothstep(.08,.643,abs(dot(normal,normalize(vViewPosition))));
       float edge=heightUV.x*.118+.262*shadow;
       float needles=vn(grain*vec2(13.164,26.11)+local+.786*tuft);
       if(heightUV.y>.97&&(.758*tuft+.263*local+.148*needles)<.183+edge*1.186)discard;
       float pocket=fb(part.xz*.124)+.38*fb(leaf*.341);
       float canopy=vn(leaf*1.978+part.z*.141);
       float shade=.37*tuft+.52*branch+.127*local+.18*canopy+.046;
       float sunspot=mix(.631,1.234,smoothstep(.42,.824,pocket));
       float cover=mix(.632+.462*smoothstep(.322,.619,canopy),.683+.722*smoothstep(.39,.76,branch+.192*local),heightUV.y);
       vec3 scattered=vec3(.046,.054,.021)*(.341+.427*shade)*(.44+.866*heightUV.x*heightUV.y);
       vec3 crown=mix(vec3(.66,.74,.63),vec3(.99,1.126,.801),smoothstep(.417,.71,tuft+.413*local));
       vec3 forest=outgoingLight*(.226+shade*shade*2.716)*cover+scattered*reliefLight;
       forest*=mix(vec3(.93),crown*(.691+.73*needles),heightUV.y);
       forest+=vec3(.008,.015,.009)*reliefLight*vn(vec2(part.y,part.z)*16.1)*shadow;
       forest*=mix(sunspot,1.,distant*.51);
       float low=1.-smoothstep(.0,24.,part.y);
       float vapour=fb(leaf*vec2(.021,.271)+vec2(42.,.1));
       float veil=low*(.578+.726*vapour);
       float scatter=1.-exp(-max(0.,d-18.)*(.0057+.00434*veil));
       vec3 air=mix(vec3(.021,.031,.069),vec3(.532,.689,.745),reliefLight);
       air+=vec3(.147,.094,.047)*reliefLight*smoothstep(.418,.757,vapour)*saturate(veil);
       outgoingLight=mix(forest,air,scatter);
       `}
       #include <opaque_fragment>`)
 }
 return (day:number)=>strength.value=.143+.792*day
}
