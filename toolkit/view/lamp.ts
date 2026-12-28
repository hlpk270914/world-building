import * as T from 'three'
import {batch,eachMesh,halo,sky,noise} from './core'
import type {Fx,Context} from './core'
// A small periodic density field. Store extinction and shadow transmission
// independently. Only the latter is evaluated along a fixed key direction.
function cloudBank(seed:number){
 const n=112,m=42,size=n*n*m,voxels=new Uint8Array(size*2)
 let state=seed>>>0
 const rng=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
 const smooth=(a:number)=>a*a*(3-2*a)
 function layer(r:number,h:number){
   const a=Float32Array.from({length:r*r*h},rng)
   return (x:number,z:number,y:number)=>{
     x=x*r+r;z=z*r+r;y=y*h+h
     const i=x|0,j=z|0,k=y|0,u=smooth(x-i),v=smooth(z-j),w=smooth(y-k)
     const i0=i%r,i1=(i+1)%r,j0=j%r*r,j1=(j+1)%r*r
     const b0=k%h*r*r,b1=(k+1)%h*r*r
     return (1-w)*((1-v)*((1-u)*a[b0+j0+i0]+u*a[b0+j0+i1])+v*((1-u)*a[b0+j1+i0]+u*a[b0+j1+i1]))
                +w*((1-v)*((1-u)*a[b1+j0+i0]+u*a[b1+j0+i1])+v*((1-u)*a[b1+j1+i0]+u*a[b1+j1+i1]))
   }
 }
 const swell=layer(5,2),curl=layer(12,5),waves=layer(27,8),dust=layer(52,17),salt=layer(96,37)
 let j=0
 for(let y=0;y<m;y++)for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const u=x/n,v=z/n,w=y/(m-1)
    const b=swell(u,v,w),offset=.076*(b-.5),c=curl(u+offset,v-offset,w)*.31
    const fine=.202*waves(u+.21*c,v+offset*.42,w)+.097*dust(u,v,w)+.052*salt(u,v,w)
    const roll=.747*b+c+fine
    const density=roll-.423-.568*Math.max(0.,Math.abs(w-.443)*1.94)**1.69
    voxels[2*j++]=Math.max(0,Math.min(255,density*736))
 }
 j=0
 for(let y=0;y<m;y++)for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    let shade=0
    for(let i=1;i<=15&&i+y<m;i++)shade+=voxels[2*((y+i)*n*n+((z-Math.round(i*1.05)+n)%n)*n+(x-Math.round(i*.61)+n)%n)]
    voxels[2*(j++)+1]=Math.round(255*Math.exp(-shade*.00196))
 }
 const map=new T.Data3DTexture(voxels,n,n,m)
 map.format=T.RGFormat;map.type=T.UnsignedByteType
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearFilter
 map.wrapS=map.wrapT=T.RepeatWrapping;map.wrapR=T.ClampToEdgeWrapping
 map.unpackAlignment=1;map.needsUpdate=true
 return map
}

export function decorate(ctx:Context):Fx{
 const {world,scene,gray,config,random}=ctx
 const n=config.geometry.petals
 const node=(name:string)=>{
    const x=world.getObjectByName(name)
    if(!x)throw Error('missing joint '+name)
    return x as T.Group
 }
 const axis=[0,1,2].map(i=>node('axis'+i)),orbit=[0,1,2].map(i=>node('orbit'+i)),pendants=Array.from({length:n},(_,i)=>node('chime'+i))
 const core=node('sunstone'),rotor=node('keel')
 const grayM=new T.MeshStandardMaterial({color:0xbdbbb7,roughness:.73})
 const bright=new Map<T.MeshStandardMaterial,number>()
 eachMesh(world,o=>{
    const m=o.material,k=m.name
    if(gray)o.material=grayM
    else if(m.emissiveIntensity>0&&m.emissive.getHex()!==0)bright.set(m,m.emissiveIntensity)
    o.castShadow=!['heart','spark','aqua'].includes(k);o.receiveShadow=true
    if(!gray&&k==='sunstone glass'){
       m.flatShading=true;m.roughness=.179
       m.emissive.set('#ff7427')
       m.onBeforeCompile=s=>{
          s.vertexShader='varying vec3 stone;\n'+s.vertexShader.replace('#include <project_vertex>',`stone=position;
          #include <project_vertex>`)
          s.fragmentShader='varying vec3 stone;\n'+noise+s.fragmentShader.replace('#include <opaque_fragment>',`
            vec2 face=vec2(dot(stone.xz,vec2(.679,.734)),stone.y);
            float cutting=atan(stone.z,stone.x);
            float faceIndex=floor(cutting*1.27324);
            float seam=abs(fract(cutting*1.27324)-.5);
            float band=.5+.5*cos(faceIndex*2.4+1.781);
            float strata=fb(face*vec2(6.84,7.1)+fb(face*8.31));
            float inclusion=abs(sin(28.*face.y+7.4*strata+3.*face.x));
            float thickness=clamp(1.-.81*abs(stone.y),.31,1.);
            float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
            vec3 ray=mix(vec3(.25,.069,.048),vec3(.91,.71,.419),smoothstep(.183,.787,strata*.77+band*.262));
            float bright=(.41+thickness*.584+.382*edge+.097*smoothstep(.884,.97,inclusion));
            float spark=smoothstep(.432,.5,seam);
            vec3 lamp=totalEmissiveRadiance*vec3(.94,2.176,2.913)*ray*bright;
            outgoingLight=.352*totalDiffuse+totalSpecular+lamp+.169*totalEmissiveRadiance*spark;
            #include <opaque_fragment>
          `)
       }
       m.customProgramCacheKey=()=>'faceted sunstone'
    }
    if(!gray&&['brass','gold','enamel','chalice','cloth'].includes(k)){
       m.onBeforeCompile=s=>{
         s.vertexShader='varying vec3 surface;\n'+s.vertexShader.replace('#include <project_vertex>',`surface=(modelMatrix*vec4(transformed,1.)).xyz;
         #include <project_vertex>`)
         s.fragmentShader='varying vec3 surface;\n'+noise+s.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec2 q=vec2(length(surface.xz),surface.y-.32*surface.z);
            float texturegrain=vn(q*vec2(43.,131.));
            float line=sin(q.x*79.+5.*vn(surface.xz*4.9));
            diffuseColor.rgb*=.828+.126*line+.288*texturegrain;
         `)
       }
       m.customProgramCacheKey=()=>'hammered gilding'
    }
 })
 if(!ctx.skipBatch){batch(world);[...axis,...orbit,...pendants,core,rotor].forEach(g=>batch(g))}
 const bulb=new T.PointLight('#ff782e',4.54,4.97,1.84),radiance=halo('#ff9523',.65)
 const lanterns=pendants.map((p,i)=>{
   const s=halo('#ff9c3b',.46);s.scale.setScalar(1.16)
   s.position.set(0,-.39-(i%2?.233:.045),0);p.add(s);return s
 })
 radiance.scale.setScalar(2.48);core.add(radiance);scene.add(bulb)
 const base=new T.PointLight('#4fd5f5',2.7,5.85,1.33);base.position.set(0,-1.84,0);scene.add(base)
 const dome=sky(scene,`varying vec3 ray;
 uniform float day,t,evening;
 uniform vec3 sun;
 ${noise}
 uniform highp sampler3D bank;
 uniform float count;
 vec3 clouds(vec3 color,vec3 d){
   float rayDepth=-d.y;
   if(rayDepth<=.011)return color;
   float fades=smoothstep(.011,.202,rayDepth);
   vec3 low=mix(vec3(.019,.033,.112),vec3(.133,.193,.452),day);
   vec3 rim=mix(vec3(.139,.316,.611),vec3(1.126,1.21,1.47),day);
   float lobe=pow(max(0.,dot(d,normalize(vec3(-.499,.04,-.862)))),11.);
   rim+=vec3(.746,.327,.152)*(evening*.753+lobe*.373);
   low+=vec3(.212,.056,.131)*evening;
   float trans=1.;
   vec3 sum=vec3(0.);
   float rise,factor;
   float nadir=1.-smoothstep(.062,.87,rayDepth);
   // Resolve the near-horizontal rays with a finer vertical step. Offset
   // fixed quadrature points to avoid long aligned strata during a pan.
   float horizon=1.-smoothstep(.088,.392,rayDepth);
   float n=count+floor(.5+count*horizon);
   rise=1./n;factor=6.15*rise/max(.172,rayDepth);
   float offset=.714*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5);
   for(int k=0;k<66;k++){
      if(float(k)>=n||trans<.014)break;
      float y=1.-(float(k)+.5+offset*horizon)*rise;
      float path=(cameraPosition.y+11.8+23.71*(1.-y))/rayDepth;
      vec2 xz=(cameraPosition.xz+d.xz*path)* .01223+vec2(-.0015,.000971)*t;
      vec2 base=texture(bank,vec3(xz,y)).rg;
      float lint=mix(texture(bank,vec3(3.41*xz+vec2(.09,.21),y*.91+.07)).r,base.x,horizon*.794);
      float den=max(.0,base.x+.34*lint-.146);
      float scatter=1.-exp(-factor*den);
      float light=clamp(1.038*base.y+.437*(y-.462)-.328*lint,.0,1.);
      vec3 cloud=mix(low,rim,smoothstep(.037,.986,light));
      cloud+=vec3(.116,.132,.273)*nadir*.391;
      cloud+=vec3(.596,.233,.133)*pow(light,4.)*(.37+.613*evening)*(.12+.842*lobe);
      sum+=trans*scatter*cloud;
      trans*=1.-scatter;
   }
   vec2 p=(d.xz/max(.071,rayDepth)+cameraPosition.xz*.027)*.714+vec2(-t*.006,.02);
   float soft=fb(p+.375*fb(p*1.24));
   vec3 mist=mix(low,rim,.137+.629*soft);
   sum+=mist*trans;
   sum+=.147*(soft-.493);
   return mix(color,max(vec3(.001),sum),fades);
 }
 void main(){
    vec3 d=normalize(ray);
    float y=max(0.,d.y);
    vec3 horizon=mix(vec3(.09,.057,.212),vec3(.68,.748,1.29),day);
    horizon+=evening*vec3(1.02,.326,.113);
    vec3 zenith=mix(vec3(.006,.009,.044),vec3(.068,.246,.735),day);
    zenith+=evening*vec3(.032,.012,.074);
    vec3 color=mix(horizon,zenith,pow(smoothstep(-.02,.58,y),.59));
    vec2 p=vec2(atan(d.x,-d.z),asin(clamp(d.y,-1.,1.)));
    vec2 cell=fract(p*56.)-.5;
    float value=hash12(floor(p*56.)+vec2(.71,.19));
    float pin=1.-smoothstep(.016,.072,length(cell));
    float lane=fb(p*vec2(3.,6.)+fb(p*3.3));
    float aurora=d.y-.31-.177*sin(d.x*5.68+d.z*2.12+.048*t)-.042*lane;
    float flow=fb(d.xz*12.52+vec2(.007*t,aurora*.716));
    float veil=exp(-max(0.,aurora)*12.)*smoothstep(-.047,.0,aurora);
    float starLane=1.-smoothstep(.09,.311,abs(d.y+.672*d.x-.415));
    vec3 light=mix(vec3(.041,.187,.276),vec3(.226,.034,.173),smoothstep(.054,.169,aurora));
    color+=(1.-day)*(light*flow*veil+.274*starLane*vec3(.19,.106,.253)*lane*lane+vec3(.103,.038,.189)*lane*lane);
    color+=(1.-day)*step(.916,value)*pin*(.82+1.16*value);
    vec3 moon=normalize(vec3(-.497,.074,-.862));
    float r=length(d-moon);
    color+=vec3(1.54,.894,.47)*exp(-r*10.25);
    float coin=1.-smoothstep(.053,.054,r);
    if(coin>0.){
      vec2 disc=vec2(dot(d,normalize(vec3(.862,0.,-.497))),d.y-moon.y)*18.73;
      float dust=fb(disc*3.636+.51*fb(disc*6.12));
      float sea=smoothstep(.258,.614,dust)*(.79+.37*fb(disc*22.17));
      float rim=1.-smoothstep(.086,.419,abs(disc.x+.411));
      float edge=smoothstep(.849,1.,length(disc));
      vec3 jade=vec3(1.173,.772,.373)*(.51+.17*(1.-rim)+.88*sea+.71*edge);
      color=mix(color,jade,coin);
    }
    vec3 green=mix(vec3(.22,.41,.616),vec3(.361,.621,.649),day);
    float angle=atan(d.x+.497,d.y-.074);
    float mark=smoothstep(.943,.997,cos(36.*angle))*(1.-smoothstep(.0013,.0043,abs(r-.063)));
    color+=mark*green*(.44+.626*pow(abs(sin(angle*4.)),24.));
    color+=vec3(.75,.42,.266)*(1.-smoothstep(.0001,.00066,abs(r-.066)));
    color+=vec3(.98,.67,.324)*pow(max(dot(sun,d),0.),71.)*day;
    color=clouds(color,d);
    color+=vec3(.054,.098,.329)*(1.-day)*(.49+max(d.y,0.));
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
 }`,{bank:{value:cloudBank(config.seed)},count:{value:28},day:{value:0},evening:{value:0},t:{value:0},sun:{value:ctx.sun.position.clone().normalize()}})
 dome.visible=!gray
 const sparks=new T.BufferGeometry(),dots=[]
 for(let j=0;j<758;j++){
   const a=random()*2*Math.PI,r=2.3+random()**1.41*20
   dots.push(Math.cos(a)*r,random()*10.2-3.6,Math.sin(a)*r)
 }
 sparks.setAttribute('position',new T.Float32BufferAttribute(dots,3))
 const motes=new T.Points(sparks,new T.PointsMaterial({size:.027,color:'#ffcf82',map:radiance.material.map,opacity:.816,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 if(!gray)scene.add(motes)
 // Small, independently moving lantern craft provide scale in the cloud layer.
 const flotilla=[new T.Group(),new T.Group(),new T.Group()]
 const wood=new T.MeshStandardMaterial({name:'lacquer skiff',color:'#422039',metalness:.31,roughness:.426})
 const sails=['#d94523','#24737b','#db7e40'].map((color,i)=>{
   const silk=new T.MeshStandardMaterial({name:'silk cells '+i,color,roughness:.61,emissive:['#ff762d','#89f7d7','#ffc66e'][i]})
   silk.onBeforeCompile=s=>{
     s.vertexShader='varying vec2 gore;\n'+s.vertexShader.replace('#include <project_vertex>',`
        gore=uv;
        #include <project_vertex>`)
     s.fragmentShader='varying vec2 gore;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        float col=gore.x*10.;
        float hem=abs(fract(col)-.5);
        float v=abs(gore.y-.502);
        float panel=smoothstep(.329,.487,hem);
        float side=.5+.5*cos(3.14159*floor(col));
        float strips=1.-smoothstep(.026,.048,abs(.222-v-.052*hem));
        float filigree=smoothstep(.319,.474,v);
        vec3 paper=mix(vec3(1.,1.677,1.672),vec3(.686,.509,.359),side);
        float through=1.-smoothstep(.13,.377,v);
        outgoingLight=(totalDiffuse+totalEmissiveRadiance*(.171+.783*through))*paper*(1.-.807*panel);
        outgoingLight+=vec3(.97,.67,.25)*(.28*strips+.496*filigree)+totalSpecular;
        #include <opaque_fragment>`)
   }
   silk.customProgramCacheKey=()=> 'tethered paper lantern'
   return silk
 })
 const silvers=new T.MeshStandardMaterial({color:'#813e37',emissive:'#ba401d',emissiveIntensity:.54,metalness:.292,roughness:.483})
 const gold=new T.MeshBasicMaterial({name:'skiff gilt',color:'#ffd78a'})
 const profile=[[.308,-1.424],[.435,-1.271],[.659,-.948],[.83,-.654],[.92,-.197],[.944,.188],[.874,.581],[.723,.886],[.487,1.132],[.223,1.262],[0,1.312]]
 const bladder=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),30)
 const small=new T.SphereGeometry(1,10,6),cable=new T.CylinderGeometry(.017,.017,1,5)
 const ring=new T.TorusGeometry(.92,.027,5,30)
 const cap=new T.CylinderGeometry(.349,.286,.164,20)
 const deck=new T.LatheGeometry([new T.Vector2(.011,-.481),new T.Vector2(.36,-.328),new T.Vector2(.539,-.118),new T.Vector2(.463,.064),new T.Vector2(.598,.167),new T.Vector2(.082,0)],12)
 const tassel=new T.CylinderGeometry(.038,.177,.562,9)
 function piece(hull:T.Group,g:T.BufferGeometry,m:T.Material,y=0){
   const part=new T.Mesh(g,gray?grayM:m)
   part.position.y=y;hull.add(part)
   return part
 }
 for(let j=0;j<19;j++){
    const a=j*2.399+1.1,r=28+random()*47
    const hull=new T.Group(),k=(j%3===0?.94:.409)*(.756+random()*.541)
    hull.position.set(Math.cos(a)*r,(random()-.722)*11.66,Math.sin(a)*r)
    piece(hull,bladder,sails[(j*7+Math.floor(j/4))%3])
    piece(hull,deck,wood,-2.23)
    piece(hull,cap,wood,-1.431)
    piece(hull,tassel,silvers,-2.935)
    for(const [y,rr] of [[.188,1.023],[-.653,.905],[1.129,.538],[-1.366,.393],[-2.091,.64],[-2.381,.558]]){
       const line=piece(hull,ring,gold,y)
       line.scale.set(rr,rr,1);line.rotation.x=Math.PI*.5
    }
    for(let i=0;i<5;i++){
       const ang=i*.4*Math.PI
       const rope=piece(hull,cable,wood)
       const lo=new T.Vector3(.516*Math.cos(ang),-2.14,.516*Math.sin(ang))
       const hi=new T.Vector3(.435*Math.cos(ang),-1.263,.435*Math.sin(ang))
       rope.position.lerpVectors(lo,hi,.5);rope.scale.y=lo.distanceTo(hi)
       rope.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),hi.sub(lo).normalize())
    }
    for(const [y,w,h] of [[-1.738,.171,.312],[-2.691,.108,.122],[1.302,.141,.19]]){
       piece(hull,small,gold,y).scale.set(w,h,w)
    }
    hull.scale.setScalar(k)
    flotilla[j%3].add(hull)
 }
 for(const group of flotilla){
    if(!ctx.skipBatch)batch(group)
    scene.add(group)
 }
 const rings=axis.map(r=>Number(r.userData.orbitRadius??0))
 if(rings.some(r=>!Number.isFinite(r)||r<.5))throw Error('Missing gimbal envelope')
 const planeNormal=new T.Vector3(),satellite=.049,highPoint=.576
 if(Math.min(rings[0]-rings[1],rings[1]-rings[2])<=2*satellite)throw Error('Gimbal overlap')
 const clearance={plinthM:0,heartM:0,gimbalsM:Math.min(rings[0]-rings[1],rings[1]-rings[2])-2*satellite}
 let level=1
 return {
   tick(t,on,w,quality,h,dt){
     for(const [i,g] of flotilla.entries()){
        g.position.y=Math.sin(t*(.224+i*.061)+i*2.117)*(.548+i*.114)
        g.rotation.y=t*.0096+.037*Math.sin(.26*t+i*2.186)
     }
     const sun=Math.sin((h-6)*Math.PI/12)
     const day=T.MathUtils.smoothstep(sun,-.276,.484),evening=1-T.MathUtils.smoothstep(Math.abs(sun),.018,.429)
     for(const m of sails)m.emissiveIntensity=.31+.46*(1.-day)
     const g=on?1:0
     level=dt>0?g+(level-g)*Math.exp(-dt*4.35):g
     dome.uniforms.count.value=quality==='high'?32:20
     dome.uniforms.t.value=t;dome.uniforms.day.value=day;dome.uniforms.evening.value=evening
     ctx.sun.intensity=ctx.config.light.power*(.096+.908*day+.32*evening)
     ctx.hemi.intensity=ctx.config.light.ambient*(.648+.572*day)
     scene.environmentIntensity=.29+.212*day
     ctx.sun.position.set(-8,2.4+day*8,-6.17)
     dome.uniforms.sun.value.copy(ctx.sun.position).normalize()
     const excursion=1.304+level*(.286+.052*Math.sin(t*1.914))
     core.rotation.y=t*.751;core.scale.setScalar(.42+level*.576)
     bulb.intensity=gray?0:.218+level*5.44
     base.intensity=gray?0:.335+2.69*level
     radiance.visible=!gray;radiance.material.opacity=.381*level
     motes.position.y=Math.sin(t*.57)*.188;motes.rotation.y=t*.016
     motes.material.opacity=.311+.581*level
     bright.forEach((value,mat)=>mat.emissiveIntensity=value*(.159+.841*level)*(.9+.12*Math.sin(t*2.29)))
     lanterns.forEach(x=>x.visible=!gray)
     rotor.rotation.y=t*.169
     let drop=0
     for(let i=0;i<3;i++){
       const dir=i===1?-1:1
       const a=axis[i]
       a.rotation.set((1-level)*1.571+level*Math.sin(t*.38+i)*.511,level*dir*(t*.37+i*1.253),.191*level*Math.sin(t*.485+i*2.01))
       const ny=planeNormal.set(0,0,1).applyQuaternion(a.quaternion).y
       drop=Math.max(drop,rings[i]*Math.sqrt(Math.max(0,1-ny*ny))+satellite)
       const o=orbit[i];o.position.y=(-.768-i*.18)+level*(.157*Math.sin(t*.617+i))
       o.rotation.set(.114*level*Math.sin(i*2.26+t*.429),dir*t*(.181+i*.047),.174*level*Math.cos(i*2.08-t*.348))
     }
     // Bound the swept disc in world Y. Lift before a tilted satellite
     // reaches the enamel cup, even during a rapid change of state.
     const y=Math.max(excursion,drop+highPoint+.023)
     clearance.plinthM=y-drop-highPoint
     clearance.heartM=rings[2]-satellite-.516*core.scale.x
     core.position.y=y;bulb.position.set(0,y,0)
     for(const a of axis)a.position.y=y
     pendants.forEach((p,i)=>p.rotation.set(.126*Math.sin(3.13*t+i)*w.wind,0,.226*Math.sin(2.92*t+i*.51)*w.wind))
   },describe:()=>({level,clearance:{...clearance},coreHeight:core.position.y,orbit:orbit[1].rotation.y,hinge:pendants[0].rotation.z}),dispose(){dome.uniforms.bank.value.dispose()}
 }
}
