import {lanes,pageBytes,lightingLanes} from './lanes.mjs'
import {connect} from './nav'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js'
import {HDRLoader} from 'three/examples/jsm/loaders/HDRLoader.js'
import {MeshoptDecoder} from 'meshoptimizer/decoder'
import {decorate} from '@style'
import {synchronize,sight} from './ref'
import {examine,selectShot,schedule} from './program.mjs'
import {Foley} from './audio'
import {release,seed} from './core'
import type {Context,Shot,Config} from './core'
const by=(id:string)=>document.getElementById(id)!
const label=(id:string,v:string)=>{if(by(id).textContent!==v)by(id).textContent=v}
const press=(id:string,v:boolean)=>{const s=String(v);if(by(id).getAttribute('aria-pressed')!==s)by(id).setAttribute('aria-pressed',s)}
const button=(id:string,f:()=>void)=>{by(id).onclick=()=>{f();by(id).blur()}}
const mod=(v:number,m:number)=>((v%m)+m)%m
const binary=(v:string)=>pageBytes(v).buffer as ArrayBuffer
// Only buffers created by this loader are handed here. Detach them
// when their last consumer has finished. Older engines can reclaim
// them normally. No request to the browser to run a garbage collection.
function releaseScratch(data:ArrayBuffer){
 const b=data as ArrayBuffer & {transfer?:(length?:number)=>ArrayBuffer}
 if(typeof b.transfer==='function'&&b.byteLength)b.transfer(0)
}
async function expand(encoded:string){
 const packed=binary(encoded),source=new Blob([packed])
 releaseScratch(packed)
 const d=source.stream().pipeThrough(new DecompressionStream('gzip'))
 return new Response(d).arrayBuffer()
}
async function modelData(encoded:string){
 const data=await expand(encoded)
 lanes(new Uint8Array(data),true)
 return data
}
async function parseLocal(loader:GLTFLoader,encoded:string){
 const binary=await modelData(encoded)
 try{
    const parsed=await loader.parseAsync(binary,'')
    // Three r188 reads standard, non-compressed GLB bufferViews via
    // ArrayBuffer.slice. Drop its private second copy of the BIN chunk
    // after all scenes and clips have been resolved. Keep every view.
    if(T.REVISION==='188'&&__CANDIDATE__==='world'){
       const parser=parsed.parser as any
       const body=parser.extensions?.KHR_binary_glTF?.body
       const simple=parser.json.buffers?.length===1&&!parser.json.buffers[0].uri&&
         !parser.json.extensionsUsed?.some((k:string)=>/buffer|meshopt|draco/i.test(k))
       if(simple&&body instanceof ArrayBuffer&&body!==binary)releaseScratch(body)
    }
    // Retain the scene and clips only. Holding onto the parser also
    // retains upload tables, sparse source streams and image buffers.
    return {scene:parsed.scene,animations:parsed.animations}
 }finally{releaseScratch(binary)}
}
async function unpackMotion(encoded:string){
 const data=await expand(encoded)
 try{return JSON.parse(new TextDecoder().decode(data))}
 finally{releaseScratch(data)}
}
async function unpackField(encoded:string,states:number){
 const data=await expand(encoded)
 try{return new Float32Array(lightingLanes(new Uint8Array(data),states,true).buffer)}
 finally{releaseScratch(data)}
}
const q=new URLSearchParams(location.hash.slice(1))
const test=q.has('review'),gray=q.has('gray')
const fatal=(e:any)=>{stopClock();window.__failure=e?.message||String(e);by('loading').hidden=false;by('steps').hidden=true;by('reading').hidden=true;label('status','无法打开场景 · '+window.__failure);console.error(e)}
window.addEventListener('unhandledrejection',e=>fatal(e.reason))
window.addEventListener('error',e=>fatal(e.error||e.message))
let elapsed:(()=>void)|undefined,clockId:number|undefined
function stopClock(){
 if(clockId!==undefined)window.clearInterval(clockId)
 clockId=undefined;elapsed=undefined
}
async function boot(){
 const timing:Record<string,number>={}
 const milestones:Record<string,[number,string]>={
    document:[1,'读取离线资源'],parsed:[2,'解码模型和贴图'],gltf:[3,'布置环境光'],environment:[4,'绑定材质和动作'],
    art:[5,'编译光照与材质'],precompiled:[6,'绘制第一帧'],draw:[6,'检查画面'],compiled:[6,'同步视角与时间']
 }
 const mark=(stage:string)=>{
   timing[stage]=Math.round(performance.now()*100)/100
   if(!(stage in milestones)||window.__failure)return
   const [index,description]=milestones[stage]
   label('status',index+' / 6　'+description)
   if(elapsed)elapsed()
   else label('reading',index===5?'首次编译较慢 · 请保持窗口打开':'在本机加载 · 初次打开请稍候')
   for(const [n,item] of Array.from(by('steps').children).entries())item.className=n<index-1?'met':n===index-1?'now':''
 }
 mark('document')
 let dirty=true,disposed=false,wasHidden=false
 const tag=by('input'),pkg=JSON.parse(tag.textContent!);tag.remove()
 const config=pkg.config as Config,story=pkg.story,home=config.cameras.hero,clock=config.clock
 const textFace=new FontFace('WorldText',binary(pkg.font))
 delete pkg.font
 const typeReady=textFace.load().then(face=>{document.fonts.add(face);return face})
 const worldSeed=config.seed
 mark('parsed')
 label('opening',config.title);label('title',config.title);label('subtitle',config.subtitle);label('tag',config.tag);label('credits',pkg.credits)
 if(!config.diurnal)by('dial').hidden=true
 if(test)document.body.classList.add('clear')
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(home[2],16/9,.035,config.far||270)
 const quay=config.style==='quay'
 function preferCompact(){
   if(!quay||gray)return false
   if(q.has('lite'))return true
   if(test||q.has('standard')||q.has('high'))return false
   // Determine MSAA before constructing the only presentation context.
   // Ignore production renderer labels if the browser withholds them.
   const probe=document.createElement('canvas')
   probe.width=probe.height=1
   const check=probe.getContext('webgl2',{powerPreference:'high-performance'})
   if(!check)return false
   try{
     const ext=check.getExtension('WEBGL_debug_renderer_info')
     const device=ext?String(check.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''
     return /Intel.*(?:UHD|Iris|HD Graphics)|Adreno|Mali|PowerVR|SwiftShader|llvmpipe|WARP|Microsoft Basic Render|Radeon\s*\(?TM\)?\s*(?:Graphics|Vega)/i.test(device)
   }finally{check.getExtension('WEBGL_lose_context')?.loseContext()}
 }
 const eco=preferCompact()
 config.eco=eco
 if(eco)config.quality='lite'
 else if(quay&&!test&&!gray)config.quality=q.has('high')?'high':'performance'
 const renderer=new T.WebGLRenderer({antialias:!eco,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:false})
 const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info'),gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
 if(!(gl instanceof WebGL2RenderingContext))throw Error('需要 WebGL 2')
 const device=String(gpu)
 const hardware=device.match(/(?:GeForce )?RTX [0-9]+(?: Ti)?|GTX [0-9]+|Radeon [^,(]+|Intel(?:\(R\))? (?:UHD|Iris)[^,(]*/i)?.[0]??device.slice(0,56)
 const slow=/SwiftShader|llvmpipe|WARP|Microsoft Basic Render/i.test(device)
 const integrated=/Intel.*(?:UHD|Iris)/i.test(device)
 if(quay){
    // Elapsed from navigation, including file parsing. The compiler
    // does not report a reliable linear percentage. Query no GPU state
    // while the programs are pending, and retire the timer on failure.
    const tier=eco?'低档':config.quality==='high'?'最高':'中档'
    const adapter=slow?'软件渲染':integrated?'核显':hardware.replace(/^GeForce /,'').slice(0,19)
    elapsed=()=>{
       if(!window.__failure)label('reading',adapter+' · '+tier+' · 已用 '+Math.floor(performance.now()/1000)+' 秒')
    }
    elapsed()
    clockId=window.setInterval(elapsed,1000)
 }
 const canvas=renderer.domElement
 canvas.setAttribute('aria-label',config.title+' · 可漫游三维场景')
 by('stage').append(canvas)
 canvas.addEventListener('webglcontextlost',()=>fatal(Error('图形上下文中断，请重新打开页面')))
 renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;renderer.info.autoReset=false
 renderer.toneMapping=gray?T.NeutralToneMapping:T.ACESFilmicToneMapping
 renderer.toneMappingExposure=gray?1:config.light.exposure
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 function size(w=innerWidth,h=innerHeight){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>7680||h>7680)throw Error('invalid viewport')
  dirty=true;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()
 }
 if(test)size(config.output.width,config.output.height);else size()
 const loader=new GLTFLoader()
 const decoding={variant:__CANDIDATE__,fallback:false,reason:'',maps:0,formats:[] as number[]}
 async function loadMesh(){
   let worker:KTX2Loader|undefined
   try{
     // Skip registration in this reader only. A required extension
     // must now fail in the real GLTFLoader, not in the harness.
     const missing=test&&q.has('nodecoder')
     if(__USE_MESHOPT__&&!missing){
        if(!MeshoptDecoder.supported)throw Error('meshopt unavailable')
        await MeshoptDecoder.ready;loader.setMeshoptDecoder(MeshoptDecoder)
     }
     if(__USE_KTX__&&!missing){
        worker=new KTX2Loader()
        worker.setWorkerLimit(3)
        worker.detectSupport(renderer)
        loader.setKTX2Loader(worker)
     }
     const model=await parseLocal(loader,pkg.world)
     if(__USE_KTX__){
       const maps=new Set<T.CompressedTexture>()
       model.scene.traverse(o=>{
         if(!(o instanceof T.Mesh))return
         for(const t of Object.values(o.material))if(t instanceof T.CompressedTexture)maps.add(t)
       })
       decoding.maps=maps.size;decoding.formats=[...new Set(Array.from(maps,t=>t.format))]
       if(maps.size<pkg.expectMaps)throw Error('incomplete compressed texture set')
     }
     return model
   }catch(e){
      if(!pkg.fallback)throw e
      decoding.fallback=true;decoding.reason=String(e).slice(0,240)
      return parseLocal(new GLTFLoader(),pkg.fallback)
   }finally{worker?.dispose()}
 }
 const c=config.light
 const hemi=new T.HemisphereLight(c.sky,c.fill,c.ambient)
 const sun=new T.DirectionalLight(c.sun,c.power)
 sun.position.fromArray(c.position);sun.castShadow=true
 const extent=config.shadowExtent||8
 sun.shadow.mapSize.set(2048,2048)
 Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.1,far:58})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.bias=-.00017;sun.shadow.normalBias=.012;sun.shadow.radius=2.1
 if(c.density&&!gray&&!test)scene.fog=new T.FogExp2(c.fog,c.density)
 scene.background=new T.Color(gray?'#adadad':c.sky)
 const textures:Record<string,T.Texture>={}
 async function illuminate(){
  if(pkg.sky&&!gray){
   const data=await expand(pkg.sky)
   const hd=new HDRLoader().parse(data)
   if(!hd.data)throw Error('HDR image did not decode')
   if(hd.data.buffer!==data)releaseScratch(data)
   const hdr=new T.DataTexture(hd.data,hd.width,hd.height,T.RGBAFormat,hd.type)
   hdr.flipY=true;hdr.minFilter=hdr.magFilter=T.LinearFilter;hdr.colorSpace=T.LinearSRGBColorSpace
   hdr.mapping=T.EquirectangularReflectionMapping;hdr.needsUpdate=true;textures.hdr=hdr
   const env=new T.PMREMGenerator(renderer)
   const rt=env.fromEquirectangular(hdr);env.dispose()
   scene.environment=rt.texture;scene.environmentIntensity=c.environment??.42
   textures.environment=rt.texture
   delete pkg.sky
  }else if(!gray){
   const envScene=new T.Scene()
   envScene.background=new T.Color(c.sky)
   for(const [x,y,z,col] of [[-2,4,-3,0xffedda],[3,3,1,0xeefaff],[-1,-3,0,0x444343]]){
     const b=new T.Mesh(new T.BoxGeometry(2,2,2),new T.MeshBasicMaterial({color:new T.Color(col).multiplyScalar(y>0?3:1)}))
     b.position.set(x,y,z);envScene.add(b)
   }
   const env=new T.PMREMGenerator(renderer)
   scene.environment=env.fromScene(envScene,.04,.1,30).texture;env.dispose()
   scene.environmentIntensity=c.environment??.28;textures.environment=scene.environment
  }
 }
 const queue=(decorate as typeof decorate & {queuePortrait?:(config:Config,renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,scene:T.Scene,actor:T.Group,display:(m:T.Material)=>void)=>void|(()=>void)}).queuePortrait
 const early=!!(queue&&quay&&!gray&&!eco&&pkg.sky&&pkg.actor&&config.sharedDisplay!==false&&
    __CANDIDATE__!=='uncascaded'&&T.REVISION==='188'&&gl.getExtension('KHR_parallel_shader_compile'))
 const actorReady=pkg.actor?parseLocal(new GLTFLoader(),pkg.actor):Promise.resolve(undefined)
 async function loadStage(){
   let closePrime:(()=>void)|void=undefined
   const [person]=await Promise.all([actorReady,early?illuminate():null])
   if(early&&person&&queue){
      const before=gl.drawingBufferColorSpace,old=renderer.outputColorSpace,mapping=renderer.toneMapping
      try{
         renderer.outputColorSpace=T.LinearSRGBColorSpace;renderer.toneMapping=T.NoToneMapping
         if(gl.drawingBufferColorSpace===before){
            closePrime=queue(config,renderer,cam,scene,person.scene,prepareOutput)
            timing.portrait=Math.round(performance.now()*10)/10
         }
      }finally{renderer.outputColorSpace=old;renderer.toneMapping=mapping}
   }
   return {person,closePrime}
 }
 const stage=loadStage()
 const [model,{person:actor,closePrime},font]=await Promise.all([early?stage.then(loadMesh):loadMesh(),stage,typeReady])
 delete pkg.world;delete pkg.actor;delete pkg.fallback
 mark('gltf')
 const world=model.scene
 scene.add(world,cam,hemi,sun,sun.target)
 if(!early)await illuminate()
 mark('environment')
 const ctx:Context={liveSeed:worldSeed,scene,cam,renderer,world,config,actor,motion:pkg.motion?await unpackMotion(pkg.motion):undefined,story,hemi,sun,textures,random:seed(worldSeed),gray,showcase:test,
  hours:clock.startHour,lod:__CANDIDATE__==='lod',skipBatch:__CANDIDATE__==='unbatched',skipCascades:eco||__CANDIDATE__==='uncascaded',
  gradient:pkg.field?{field:await unpackField(pkg.field,pkg.transfer.states.length),metadata:pkg.transfer}:undefined}
 delete pkg.field;delete pkg.motion
 const foley=new Foley(pkg),fx=decorate(ctx)
 const pipeline=config.style==='quay'&&!gray&&config.sharedDisplay!==false&&T.REVISION==='188'
 if(fx.prepare&&!pipeline)await fx.prepare()
 // Keep skinning, morphs, alpha cutouts, depth order and cascades on the
 // real model. Reset the surface after texturing and before physical light.
 if(gray){
    const seen=new Set<T.Material>()
    scene.traverse(o=>{
       if(!(o instanceof T.Mesh))return
       for(const m of (Array.isArray(o.material)?o.material:[o.material])){
         if(seen.has(m))continue
         seen.add(m)
         if(m instanceof T.MeshStandardMaterial){
            m.emissive.set(0);m.emissiveMap=null;m.normalMap=null;m.bumpMap=null
            m.aoMap=null;m.lightMap=null;m.roughnessMap=null;m.metalnessMap=null
            m.metalness=0;m.roughness=.76;m.color.setScalar(.395)
            const before=m.onBeforeCompile,key=m.customProgramCacheKey()
            m.onBeforeCompile=(s,r)=>{
               before.call(m,s,r)
               s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>',`
                 diffuseColor.rgb=vec3(.395);
                 roughnessFactor=.76;
                 metalnessFactor=0.;
                 totalEmissiveRadiance=vec3(0.);
                 #include <lights_physical_fragment>`)
               // Grazing inspection card in camera space. The original sun
               // still casts real shadows and the card respects cavity depth.
               const visibility=s.fragmentShader.includes('float localVisibility(')?'localVisibility(-geometryPosition.z)':'1.'
               s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`
                 float studioKey=max(0.,dot(normal,normalize(vec3(-.789,.513,.614))));
                 float studioEdge=max(0.,dot(normal,normalize(vec3(.92,.34,-.27))));
                 irradiance+=vec3(2.41*studioKey+.97*studioEdge+.169)*${visibility};
                 #include <lights_fragment_end>`)
            }
            m.customProgramCacheKey=()=>key+'/neutral'
         }else if(m instanceof T.MeshBasicMaterial){
            m.color.setScalar(.395);m.map=null
         }
       }
    })
 }

 // The balanced mode shades one original sample per presentation pixel.
 // The main target remains exactly the canvas size, never upscaled.
 const balanced=quay&&!eco&&!gray?new T.WebGLRenderTarget(1,1,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,stencilBuffer:false,samples:0}):null
 const present=balanced?new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{viewTexture:{value:balanced.texture}},
    vertexShader:`void main(){gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D viewTexture;
    float value(vec3 s){return dot(s,vec3(.241,.684,.075));}
    float luma(vec2 p){return value(textureLod(viewTexture,p,0.).rgb);}
    // Estimate subpixel coverage on continuous, high-contrast stair steps.
    // Keep the original texel on flat regions, thin lines and crossings.
    // Distances are measured in real drawing-buffer pixels.
    vec3 coverage(vec2 p,vec2 px,vec3 rgb){
       vec2 x=vec2(px.x,0.),y=vec2(0.,px.y);
       float c=value(rgb);
       float l=luma(p-x),r=luma(p+x),u=luma(p+y),d=luma(p-y);
       float high=max(c,max(max(l,r),max(u,d)));
       float low=min(c,min(min(l,r),min(u,d)));
       float contrast=high-low;
       if(contrast<max(.048,.141*high))return rgb;
       float a=luma(p-x+y),b=luma(p+x+y),e=luma(p-x-y),f=luma(p+x-y);
       // Compare the second differences across three neighbouring rows
       // or columns to choose the normal of this step.
       float vertical=abs(a+b-2.*u)+2.*abs(l+r-2.*c)+abs(e+f-2.*d);
       float horizontal=abs(a+e-2.*l)+2.*abs(u+d-2.*c)+abs(b+f-2.*r);
       bool v=vertical>horizontal;
       vec2 across=v?x:y,along=v?y:x;
       float first=v?l:d,second=v?r:u;
       float d0=abs(first-c),d1=abs(second-c);
       if(min(d0,d1)>.512*contrast||max(d0,d1)<.48*contrast)return rgb;
       bool neg=d0>d1;
       if(neg)across=-across;
       float limit=max(d0,d1)*.226;
       float target=.5*(c+(neg?first:second));
       vec2 border=p+.5*across;
       float dl=luma(border-along)-target,dr=luma(border+along)-target;
       float left=1.,right=1.;
       for(int i=0;i<4;i++){
          if(abs(dl)<limit){
             left+=1.+float(i)*.5;
             dl=luma(border-left*along)-target;
          }
          if(abs(dr)<limit){
             right+=1.+float(i)*.5;
             dr=luma(border+right*along)-target;
          }
       }
       if(abs(dl)<limit)left+=4.;
       if(abs(dr)<limit)right+=4.;
       float hit=left<right?dl:dr;
       if(abs(hit)<limit||hit*(c-target)>=0.)return rgb;
       float distanceToStep=min(left,right);
       float area=.5-distanceToStep/(left+right);
       float confident=smoothstep(.02,.24,contrast)*smoothstep(.91,1.72,max(horizontal,vertical)/max(.001,min(horizontal,vertical)));
       return textureLod(viewTexture,p+area*across*confident,0.).rgb;
    }
    void main(){
       vec2 px=1./vec2(textureSize(viewTexture,0));
       vec3 rgb=texelFetch(viewTexture,ivec2(gl_FragCoord.xy),0).rgb;
       gl_FragColor=vec4(coverage(gl_FragCoord.xy*px,px,rgb),1.);
    }`
 })):null
 const ortho=new T.OrthographicCamera(-1,1,1,-1,.01,1)
 if(present)present.frustumCulled=false
 // For this single WebGL2 canvas Three r188 targets an sRGB drawing buffer
 // in both LinearSRGB and SRGB modes. Move the terminal transfer into the
 // material. A mirror receives linear light, while screen fragments retain
 // the original ACES stage before sRGB and before MSAA resolves or blends.
 function prepareOutput(m:T.Material){
   const tone=T.ShaderChunk.tonemapping_pars_fragment
   const prepare=m.onBeforeCompile,key=m.customProgramCacheKey(),filmic=m.toneMapped
   m.customProgramCacheKey=()=>key+'|shared188|'+Number(filmic)
   m.onBeforeCompile=function(code,r){
     prepare.call(this,code,r)
     const t='#include <tonemapping_fragment>',c='#include <colorspace_fragment>'
     const f=code.fragmentShader
     if(!f.includes(c)&&!f.includes(t))return
     const map=filmic?'if( toneMappingExposure >= 0.0 ) gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );':''
     const encode='if( toneMappingExposure >= 0.0 ) gl_FragColor = sRGBTransferOETF( gl_FragColor );'
     code.fragmentShader=tone+'\n'+f.replaceAll(t,map).replaceAll(c,encode)
   }
 }
 function shareDisplay(){
   if(gray||config.style!=='quay'||config.sharedDisplay===false)return false
   const tone=T.ShaderChunk.tonemapping_pars_fragment
   if(T.REVISION!=='188'||!tone.includes('ACESFilmicToneMapping')||!T.ShaderChunk.colorspace_pars_fragment.includes('sRGBTransferOETF'))return false
   const seen=new Set<T.Material>()
   scene.traverse(obj=>{
      const materials=(obj as T.Mesh).material
      if(materials)for(const m of Array.isArray(materials)?materials:[materials])seen.add(m)
   })
   // Transmission creates its own intermediate targets inside a draw.
   // Leave those materials and other viewer pipelines on the stock path.
   if(Array.from(seen).some(m=>m instanceof T.MeshPhysicalMaterial&&m.transmission>0||m instanceof T.RawShaderMaterial))return false
   const before=gl.drawingBufferColorSpace
   renderer.outputColorSpace=T.LinearSRGBColorSpace
   if(gl.drawingBufferColorSpace!==before){renderer.outputColorSpace=T.SRGBColorSpace;return false}
   renderer.toneMapping=T.NoToneMapping
   for(const m of seen)prepareOutput(m)
   // Exposure is a built-in scalar restored on every target change. Keep
   // the signed sentinel within the nested render, even on an exception.
   const paint=renderer.render.bind(renderer)
   renderer.render=(root,camera)=>{
     const exposure=renderer.toneMappingExposure
     if(renderer.getRenderTarget()!==null&&renderer.getRenderTarget()!==balanced)renderer.toneMappingExposure=-1
     try{paint(root,camera)}finally{renderer.toneMappingExposure=exposure}
   }
   return true
 }
 const combined=shareDisplay()

 mark('art')
 const V=(p:number[])=>new T.Vector3().fromArray(p)
 const cameraKey=(name:string|Shot):Shot=>typeof name==='string'?config.cameras[name]:name
 const pose=(spec:Shot)=>{
  if(!spec)throw Error('unknown camera')
  const [p,g,f]=spec;cam.position.fromArray(p);cam.lookAt(V(g))
  if(cam.fov!==f){cam.fov=f;cam.updateProjectionMatrix()}
 }
 const sequence=examine(config,story).map((s:any)=>({...s,
   eye:new T.CatmullRomCurve3(s.views.map((k:Shot)=>V(k[0]))),look:new T.CatmullRomCurve3(s.views.map((k:Shot)=>V(k[1])))}))
 function tour(u:number):Shot{
   const {item,i,k,progress}=selectShot(sequence,u*config.output.seconds)
   const points=item.views
   return [item.eye.getPoint(progress).toArray(),item.look.getPoint(progress).toArray(),T.MathUtils.lerp(points[i][2],points[i+1][2],k*k*(3-2*k))]
 }
 function current():Shot{return [cam.position.toArray(),cam.getWorldDirection(new T.Vector3()).add(cam.position).toArray(),cam.fov]}
 let sim=0,played=0,photo=0,rate=clock.multiplier,timeHours=clock.startHour,locked=clock.lock
 let weather={...config.weather},quality=config.quality,active=true,paused=false,mode='view',manual=test,previous=performance.now(),notice=0,lastDraw=0
 let join:undefined|{at:number,start:Shot,turn:T.Quaternion,path:T.CurvePath<T.Vector3>,seconds:number,hold:boolean}
 const keys=new Set<string>(),stick=new T.Vector2();let eyeDrift=0,freeTime=0,simTicks=0
 pose(home)
 const reseed=(n:number)=>{
   if(!Number.isInteger(n)||n<0||n>0xffffffff)throw Error('uint32 simulation seed')
   if(n===ctx.liveSeed)return
   ctx.liveSeed=n;ctx.random=seed(n);foley.reseed(n,sim)
   fx.jump?.(sim,mod(timeHours,24))
 }
 const reset=()=>{
   reseed(worldSeed);dirty=true
   sim=photo=played=simTicks=eyeDrift=freeTime=0;timeHours=clock.startHour;locked=clock.lock;rate=clock.multiplier;weather={...config.weather}
   paused=false;active=true;mode='view';join=undefined;if(test||!quay)quality=config.quality;keys.clear();stick.set(0,0)
   pose(home);foley.halt(false);foley.seek(0);fx.jump?.(0,timeHours);clearPanel();previous=performance.now()
 }
 const hour=()=>mod(timeHours,24)
 const tip=(s:string)=>{notice=performance.now()+4000;by('tip').style.opacity='1';label('tip',s)}
 function free(){
   dirty=true
   if(mode!=='free'){fx.onFree?.();mode='free';join=undefined;tip('拖动环顾 · W A S D 移动 · Q E 升降')}
 }
 function follow(restart=false){
  if(restart||photo>=config.output.seconds)photo=0
  const start=current(),a=cam.position.clone(),b=V(tour(photo/config.output.seconds)[0])
  const via=fx.corridor?.(a,b)||[a,b],path=connect(via)
  const hold=via.length>2
  const seconds=Math.min(5.2,.842+.214*path.getLength())
  join={at:played,start,turn:cam.quaternion.clone(),path,seconds,hold}
  mode='tour'
  tip('导览中 · 拖动画面可随时离开')
 }
 function jump(h:number){
   dirty=true;timeHours=h;fx.jump?.(sim,hour());foley.seek(sim)
 }
 function freeze(v=!paused){
   dirty=true;paused=v;foley.halt(v);clearPanel();previous=performance.now()
 }
 function advance(dt:number,strict=false){
   if(paused)return
   played+=dt
   const before=simTicks;simTicks=Math.floor(played*clock.hz+1e-6);sim=simTicks/clock.hz
   if(!locked)timeHours+=dt*rate*24/clock.secondsPerDay
   if(mode==='tour'){
     if(!join?.hold)photo=Math.min(config.output.seconds,photo+dt)
     const spec=tour(photo/config.output.seconds)
     if(join){
       const k=T.MathUtils.smoothstep(played-join.at,0,join.seconds)
       if(k===1)join=undefined
       else{
         const eye=join.hold?join.path.getPoint(k):V(join.start[0]).lerp(V(spec[0]),k)
         const look=new T.Matrix4().lookAt(V(spec[0]),V(spec[1]),cam.up)
         const orientation=join.turn.clone().slerp(new T.Quaternion().setFromRotationMatrix(look),k)
         spec[0]=eye.toArray()
         spec[1]=new T.Vector3(0,0,-1).applyQuaternion(orientation).add(eye).toArray()
         spec[2]=T.MathUtils.lerp(join.start[2],spec[2],k)
       }
     }
     pose(spec)
     if(!join&&photo>=config.output.seconds)mode='view'
   }else if(mode==='free'){
     const k=(...names:string[])=>names.some(x=>keys.has(x))?1:0
     const a=k('KeyD','ArrowRight')-k('KeyA','ArrowLeft')+stick.x,b=k('KeyW','ArrowUp')-k('KeyS','ArrowDown')-stick.y,up=k('KeyE')-k('KeyQ')
     const fwd=cam.getWorldDirection(new T.Vector3());fwd.y=0;fwd.normalize()
     const d=new T.Vector3(-fwd.z,0,fwd.x).multiplyScalar(a).addScaledVector(fwd,b)
     d.y=up;if(d.lengthSq()>1)d.normalize()
     const [x0,x1,z0,z1]=config.movement.bounds
     if(d.lengthSq())for(let i=before;i<simTicks&&i<before+clock.hz*2;i++){
       freeTime+=1/clock.hz
       const next=cam.position.clone().addScaledVector(d,config.movement.speed*(k('ShiftLeft')?1.7:1)/clock.hz)
       // A photographic viewpoint may start outside the walking rectangle.
       // Allow movement back in, never teleport onto its boundary on keydown.
       next.x=T.MathUtils.clamp(next.x,Math.min(x0,cam.position.x),Math.max(x1,cam.position.x))
       next.z=T.MathUtils.clamp(next.z,Math.min(z0,cam.position.z),Math.max(z1,cam.position.z))
       next.y=T.MathUtils.clamp(next.y,Math.min(.16,cam.position.y),Math.max(config.movement.maximumY||7.5,cam.position.y))
       fx.move?.(cam.position,next);cam.position.copy(next)
     }
   }
 }
 function show(){
   if(quay&&!test&&document.getElementById('profiles')){
      for(const id of ['lite','performance','high'])press('profile-'+id,id===quality)
   }
   label('time',String(Math.floor(hour())).padStart(2,'0')+':'+String(Math.floor((hour()*60+.00001)%60)).padStart(2,'0'))
   label('quality',quay?(eco?'低档':quality==='high'?'最高':'中档'):quality==='high'?'高质':'流畅');label('lock',locked?'已锁时':'流动中');label('flow',locked?'时间流动':'锁定天色')
   label('pause',paused?'继续':'暂停');label('action',config.interaction[(mode==='tour'?selectShot(sequence,photo).item.active??active:active)?0:1]);label('sound',foley.muted?'听声音':'静音')
   press('tour',mode==='tour');press('roam',mode==='free');press('pause',paused);press('sound',!foley.muted)
   document.body.classList.toggle('roam',mode==='free')
   by('line').style.transform='scaleX('+(photo/config.output.seconds)+')'
   if(performance.now()>notice)by('tip').style.opacity='0'
 }
 let lastQuality='',count=0
 // Three r188 renders the shadow maps before the main colour pass.
 // Only instrument the developer build. Keep combined counts independently.
 let mainCalls=0,mainTriangles=0,shadowCalls=0,shadowTriangles=0
 const info=renderer.info.render
 let reflectedCalls=0,reflectedTriangles=0
 if(test){
   const drawShadows=renderer.shadowMap.render.bind(renderer.shadowMap)
   renderer.shadowMap.render=(lights,root,camera)=>{
     const n=info.calls,m=info.triangles
     drawShadows(lights,root,camera)
     shadowCalls+=info.calls-n;shadowTriangles+=info.triangles-m
   }
   // A Reflector invokes renderer.render inside the colour pass. Count each
   // depth-one subview once. The depth and horizon prepasses are separate.
   const display=renderer.render.bind(renderer)
   let depth=0
   renderer.render=(object,camera)=>{
     const n=info.calls,m=info.triangles,a=shadowCalls,b=shadowTriangles
     depth++
     try{display(object,camera)}finally{
       depth--
       if(depth===1){
         reflectedCalls+=info.calls-n-(shadowCalls-a)
         reflectedTriangles+=info.triangles-m-(shadowTriangles-b)
       }
     }
   }
 }
 function draw(hud=true){
   try{paintFrame(hud)}finally{fx.afterFrame?.()}
 }
 function paintFrame(hud:boolean){
   ctx.freeLook=mode==='free'
   ctx.hours=hour()
   if(quality!==lastQuality){
     lastQuality=quality;const w=eco?1536:quality==='high'?2048:1536
     sun.shadow.mapSize.set(w,w);sun.shadow.map?.dispose();sun.shadow.map=null
     sun.shadow.needsUpdate=true
   }
   cam.updateMatrixWorld()
   renderer.info.reset();shadowCalls=shadowTriangles=reflectedCalls=reflectedTriangles=0
   const cue=mode==='tour'?selectShot(sequence,photo).item.active:undefined
   fx.tick(sim,cue??active,weather,quality,ctx.hours,Math.max(0,sim-lastDraw));lastDraw=sim
   if(gray){
      // A fixed uncoloured key and fill for the geometry check.
      hemi.color.set(0xffffff);hemi.groundColor.setScalar(.49);hemi.intensity=1.147
      sun.color.set(0xffffff);sun.intensity=2.47
      renderer.toneMappingExposure=1
   }
   foley.update(sim,ctx.hours,weather,current())
   const useSingle=combined&&balanced&&present&&quality==='performance'
   if(useSingle){
     balanced.setSize(canvas.width,canvas.height)
     renderer.setRenderTarget(balanced)
   }
   const filled=fx.primeDepth?.(useSingle?balanced:null)
   const mainStart=info.calls,triStart=info.triangles,s0=shadowCalls,t0=shadowTriangles,r0=reflectedCalls,p0=reflectedTriangles
   if(filled){
     // Preserve MSAA depth on the default framebuffer. Reflector clears its
     // own render target explicitly when autoClear is off.
     const auto=renderer.autoClear,depth=renderer.autoClearDepth
     renderer.autoClear=false;renderer.autoClearDepth=false
     try{renderer.render(scene,cam)}finally{renderer.autoClear=auto;renderer.autoClearDepth=depth}
   }else renderer.render(scene,cam)
   if(useSingle){
     renderer.setRenderTarget(null)
     renderer.render(present,ortho)
   }
   count++
   mainCalls=info.calls-mainStart-(shadowCalls-s0)-(reflectedCalls-r0)
   mainTriangles=info.triangles-triStart-(shadowTriangles-t0)-(reflectedTriangles-p0)
   if(hud&&(count%4===0||dirty))show()
   dirty=false
 }
 function stats(){
   return {gpu,eco,combined,font:[font.family,font.status],decoding,version:T.REVISION,canvas:[canvas.width,canvas.height],pixelRatio:renderer.getPixelRatio(),deviceRatio:devicePixelRatio,
    passes:{mainCalls,mainTriangles,shadowCalls,shadowTriangles,reflectedCalls,reflectedTriangles,preCalls:info.calls-mainCalls-shadowCalls-reflectedCalls,preTriangles:info.triangles-mainTriangles-shadowTriangles-reflectedTriangles},calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,programs:renderer.info.programs?.length,...renderer.info.memory,
    sim,hour:hour(),day:Math.floor(timeHours/24),elapsed:played,photo,seed:ctx.liveSeed,modelSeed:worldSeed,timing,sequence:selectShot(sequence,photo).item.id,activity:schedule(config,story,hour()),mode,active:mode==='tour'?selectShot(sequence,photo).item.active??active:active,quality,weather,paused,locked,manual,
    cam:current(),audio:foley.info(),style:fx.describe?.(),ticks:simTicks,freeTime,frame:count}
 }
 function memory(){
   const textures=new Set<T.Texture>(),geos=new Set<T.BufferGeometry>(),buffers=new Set<ArrayBufferLike>()
   scene.traverse(o=>{
     if(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points||o instanceof T.InstancedMesh){
       geos.add(o.geometry)
       for(const m of Array.isArray(o.material)?o.material:[o.material]){
         for(const v of Object.values(m))if(v instanceof T.Texture)textures.add(v)
         if(m instanceof T.ShaderMaterial)for(const v of Object.values(m.uniforms) as T.IUniform[])if(v.value instanceof T.Texture)textures.add(v.value)
       }
     }
     if(o instanceof T.BatchedMesh){
       // Three r188 allocates these lookup tables outside the material.
       const tables=o as unknown as {_matricesTexture:T.Texture,_colorsTexture:T.Texture|null,_indirectTexture:T.Texture,_previousMatricesTexture:T.Texture|null,_indirectTextures:T.Texture[]}
       for(const t of [tables._matricesTexture,tables._indirectTexture,tables._colorsTexture,tables._previousMatricesTexture,...(tables._indirectTextures||[])])if(t)textures.add(t)
     }
     if(o instanceof T.SkinnedMesh&&o.skeleton.boneTexture)textures.add(o.skeleton.boneTexture)
   })
   for(const tex of Object.values(ctx.textures))textures.add(tex)
   for(const g of geos)for(const b of [...Object.values(g.attributes),g.index,...Object.values(g.morphAttributes).flat()])if(b?.array)buffers.add(b.array.buffer)
   const maps=Array.from(textures).map(t=>{
     const image=t.image as any,w=image?.width||0,h=image?.height||0,l=image?.depth||1
     const size=t.type===T.FloatType||t.type===T.UnsignedIntType||t.type===T.IntType?4:t.type===T.HalfFloatType||t.type===T.ShortType||t.type===T.UnsignedShortType?2:1
     const channels=t.format===T.RedFormat||t.format===T.RedIntegerFormat?1:t.format===T.RGFormat||t.format===T.RGIntegerFormat?2:4
     const encoded=t instanceof T.CompressedTexture
       let bytes=0,levels=0
       if(encoded&&t.mipmaps){
          levels=t.mipmaps.length
          bytes=t.mipmaps.reduce((s:number,m:any)=>s+(m.data?.byteLength||0),0)
       }else if(w&&h){
          let x=w,y=h,z=l
          while(true){
             levels++;bytes+=x*y*z*channels*size
             if(!t.generateMipmaps||x===1&&y===1&&z===1)break
             x=Math.max(1,x>>1);y=Math.max(1,y>>1)
             if(t instanceof T.Data3DTexture)z=Math.max(1,z>>1)
             else if(x===1&&y===1){levels++;bytes+=z*channels*size;break}
          }
       }
       return {w,h,l,size,channels,mips:levels,encoded,format:t.format,bytes}
   })
   const geoBytes=Array.from(buffers).reduce((a,b)=>a+b.byteLength,0),textureBytes=maps.reduce((a,b)=>a+b.bytes,0)
   const samples=Math.max(1,gl.getParameter(gl.SAMPLES)),surfaceBytes=canvas.width*canvas.height*(8*samples+4)
   let shadowBytes=0;scene.traverse(o=>{if((o instanceof T.DirectionalLight||o instanceof T.PointLight||o instanceof T.SpotLight)&&o.castShadow)shadowBytes+=o.shadow.mapSize.width*o.shadow.mapSize.height*(o instanceof T.PointLight?6:1)*8})
   const extraBytes=(fx.extraBytes?.()||0)+(balanced?balanced.width*balanced.height*8:0)
   return {maps,samples,geoBytes,textureBytes,surfaceBytes,shadowBytes,extraBytes,estimatedMiB:(geoBytes+textureBytes+surfaceBytes+shadowBytes+extraBytes)/1048576}
 }
 function set(o:any={}){
   if(o.seed!=null)reseed(o.seed)
   if(o.width)size(o.width,o.height)
   if(o.quality){
     if((o.quality==='lite')!==eco)throw Error('Switch compact rendering at page startup')
     if(!['high','performance','lite'].includes(o.quality))throw Error('unknown quality')
     quality=o.quality
   }
   if(o.rate!=null)rate=o.rate
   if(o.locked!=null)locked=o.locked
   if(o.active!=null)active=o.active
   if(o.pause!=null)freeze(!!o.pause)
   if(o.weather)weather={...weather,...o.weather}
   if(o.time!=null){
     played=o.time;simTicks=Math.round(played*clock.hz);sim=simTicks/clock.hz
     if(!locked&&o.hour==null)timeHours=clock.startHour+played*rate*24/clock.secondsPerDay
     if(Math.abs(lastDraw-sim)>.2||lastDraw>sim)fx.jump?.(sim,hour())
     if(Math.abs(lastDraw-sim)>.2||lastDraw>sim)foley.seek(sim)
   }
   if(o.hour!=null&&o.hour!==timeHours)jump(o.hour)
   if(o.shot||o.camera){pose(cameraKey(o.shot||o.camera));mode='view';join=undefined}
   if(o.tour!=null){photo=o.tour;mode='tour';join=undefined;pose(tour(T.MathUtils.clamp(photo/config.output.seconds,0,1)))}
   if(o.manual!=null)manual=!!o.manual
   draw(false);show();return stats()
 }
 // The overlay measures intervals between actual interactive draws.
 // Only collect when requested. Never mix a pause, a hidden tab or an
 // inspection capture into the frame sample.

 const panel=document.createElement('output')
 panel.id='speed';panel.hidden=true
 panel.setAttribute('aria-live','off')
 panel.style.cssText='position:absolute;left:clamp(16px,3.2vw,64px);top:clamp(74px,11vh,118px);padding:9px 13px;color:var(--cream);font:12px/1.65 WorldText,system-ui;font-variant-numeric:tabular-nums;max-width:min(90vw,340px);background:var(--panel);white-space:pre-line;border-left:2px solid var(--gold);border-radius:2px 8px 8px 2px;pointer-events:none'
 by('tip').before(panel)
 const toggle=document.createElement('button')
 toggle.id='speedButton';toggle.textContent='帧率';toggle.title='显示当前设备和帧率 (P)'
 by('photo').after(toggle)
 const advice=document.createElement('p')
 advice.id='adapter'
 const suffix=slow?'当前为软件渲染。请使用支持硬件加速的独立显卡。':integrated?'当前为核显。若有独显，建议用本机工具包的独显入口打开。':''
 const how=quay?(eco?'低档优先保持流畅。按 G 查看画质选项。':'按 G 切换中档与最高档。最高档适合参赛取景。'):'按 G 切换高质和流畅。'
 advice.textContent='渲染设备　'+hardware+'。'+suffix+' 按 P 看帧率。'+how+'暂停时停止重复绘制，仍可环顾和拍照。'
 by('flow').before(advice)
 if(quay&&!test){
   const tray=document.createElement('div')
   tray.id='profiles'
   tray.setAttribute('role','group')
   tray.setAttribute('aria-label','画质')
   const hint=document.createElement('p')
   hint.style.cssText='font-size:13px;margin:6px 0 12px'
   hint.textContent='进出低档会重新加载并回到起点。'
   for(const [id,title] of [['lite','低档'],['performance','中档'],['high','最高']]){
     const item=document.createElement('button')
     item.id='profile-'+id
     item.textContent=title
     item.onclick=()=>{
       if((id==='lite')!==eco){
         const next=new URL(location.href)
         next.hash=id==='performance'?'standard':id
         by('loading').hidden=false
         label('status','切换至'+title+' · 正在重新加载')
         ;(by('guide') as HTMLDialogElement).close()
         // A fragment change alone does not restart file: pages.
         location.replace(next.href)
         location.reload()
       }else{
         selectProfile(id)
         ;(by('guide') as HTMLDialogElement).close()
       }
     }
     tray.append(item)
   }
   by('flow').before(tray,hint)
   by('quality').title=eco?'画质选项 (G)':'切换中档与最高档 (G) · 低档见说明'
 }
 const times:number[]=[]
 let lastPaint=0,deadline=0
 function clearPanel(){
   times.length=0;lastPaint=deadline=0
   if(panel.hidden)return
   const detail=paused?'已暂停':manual?'单帧检查':'正在测量'
   panel.textContent=hardware+'　'+canvas.width+' × '+canvas.height+'\n'+detail+'　·　P 收起'
 }
 function pulse(){
   const time=performance.now()
   if(lastPaint>0&&time>lastPaint)times.push(time-lastPaint)
   lastPaint=time
   if(time<deadline)return
   deadline=time+750
   let span=0,used=0
   for(let i=times.length-1;i>=0&&span<3000;i--){span+=times[i];used++}
   if(used<3||span<650)return
   if(used<times.length)times.splice(0,times.length-used)
   const p95=times.slice().sort((a,b)=>a-b)[Math.ceil(used*.95)-1]
   panel.textContent=hardware+'　'+canvas.width+' × '+canvas.height+'\n'+(used*1000/span).toFixed(1)+' fps　P95 '+p95.toFixed(1)+' ms　·　P 收起'
 }
 button('speedButton',()=>{
   panel.hidden=!panel.hidden;press('speedButton',!panel.hidden)
   clearPanel();(by('guide') as HTMLDialogElement).close()
 })
 document.addEventListener('visibilitychange',()=>{
   if(test||disposed||manual)return
   if(document.hidden){
     if(!paused){wasHidden=true;freeze(true)}
     keys.clear()
   }else if(wasHidden){wasHidden=false;freeze(false)}
   clearPanel()
 })
 function selectProfile(id:string){
   if(!test&&quay&&!eco&&(q.has('standard')||q.has('high'))){
     const anchor=id==='high'?'high':'standard'
     try{history.replaceState(history.state,'','#'+anchor)}catch{/* file: fragment updates may be restricted */}
   }
   quality=id;dirty=true;clearPanel();show()
 }
 // Offline review can scan an entire action together with the camera.
 // Playback, normal input and all timed acceptance runs use real time.
 let scanSpeed=1
 function render(now:number){
   const dt=Math.max(0,(now-previous)/1000)
   // A frame queued before compilation, reset or unpause can carry a
   // timestamp older than the freshly established clock epoch. It must
   // never move that epoch back into the loading screen or the pause.
   previous=Math.max(previous,now)
   if(disposed)return
   if(!manual){
     if(!paused||dirty){
       advance(dt*scanSpeed);draw()
       if(!panel.hidden&&!paused)pulse()
     }else if(performance.now()>notice&&notice){by('tip').style.opacity='0';notice=0}
   }
   requestAnimationFrame(render)
 }
 const api={
  sight:(items:Parameters<typeof sight>[1])=>{
    if(!test)throw Error('review only')
    const a=cam.position,[x0,x1,z0,z1]=config.movement.bounds
    const inBounds=a.x>=x0&&a.x<=x1&&a.z>=z0&&a.z<=z1&&a.y>=.16&&a.y<=(config.movement.maximumY||7.5)
    return {...sight(ctx,items),inBounds,clear:fx.clear?.(a)??null,sample:simTicks}
 },
  omitWave:(kind:string)=>{
    if(!test||!manual||gray||config.style!=='quay')throw Error('requires a frozen canal review')
    const plane=scene.getObjectByName('Canal') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>
    const u=plane.material.uniforms,events=u.sources.value as T.Vector4[],cut=u.uBlade.value as T.Vector4[]
    const quiet=new T.Vector4(0,0,100,0)
    const wake=u.uWake.value,rain=u.uRain.value
    if(!['oar','drip','cut','local','rain','wake'].includes(kind))throw Error('wave group')
    // Control exposure only. Keep the lamp, blade, aerial droplets, hull
    // and camera fixed. Restore the exact live references even on failure.
    try{
      u.sources.value=events.map((e,i)=>(kind==='oar'&&i<9||kind==='drip'&&i>=9&&i<15||kind==='local'&&i>=15)?quiet:e)
      if(kind==='cut')u.uBlade.value=cut.map(()=>quiet)
      if(kind==='rain')u.uRain.value=-1
      if(kind==='wake')u.uWake.value=0
      renderer.render(scene,cam)
      return canvas.toDataURL('image/png').split(',')[1]
    }finally{
      u.sources.value=events;u.uBlade.value=cut;u.uWake.value=wake;u.uRain.value=rain
      renderer.render(scene,cam)
    }
  },
 programKeys:()=>{if(!test)throw Error('review only');return renderer.info.programs?.map((r:any)=>r.cacheKey)||[]},
 set,stats,memory,contacts:(t?:number[])=>{if(!test||!fx.contacts)throw Error('quay review only');return fx.contacts(t)},reference:(shoots=false)=>{if(!test)throw Error('review only');return synchronize(ctx,shoots)},render:()=>draw(false),ready:false,
  capture:(o:any)=>{if(o)set(o);else if(o!==false)draw(false);return canvas.toDataURL('image/png').split(',')[1]},
  step:(n=1,hz=clock.hz)=>{advance(n/hz,true);draw(false);return stats()},
  reset:()=>{reset();draw();show();return stats()},
  controls:(codes:string[],seconds:number)=>{free();keys.clear();codes.forEach(k=>keys.add(k));advance(seconds,true);keys.clear();draw(false);return stats()},
  replay:(frames:any[])=>{reset();return frames.map(e=>{if(e.set)set(e.set);if(e.keys)api.controls(e.keys,e.duration);else advance(e.duration||0,true);draw(false);return stats()})},
  play:(speed=1)=>{
    if(!Number.isFinite(speed)||speed<=0||speed>8||(!test&&speed!==1))throw Error('invalid review speed')
    scanSpeed=speed;manual=false;clearPanel();previous=performance.now();return previous
  },stop:()=>{scanSpeed=1;manual=true;clearPanel();return stats()},
  setPrompt:(show:boolean)=>document.body.classList.toggle('clear',!show),commitFrame:()=>gl.finish(),
  glide:(u:number)=>pose(tour(u)),turn:(x:number,y:number)=>turn(x,y),resumeTour:()=>follow(),freeze,
  dispose:()=>{if(disposed)return;disposed=true;manual=true;balanced?.dispose();present?.material.dispose();present?.geometry.dispose();foley.dispose();fx.dispose();Object.values(textures).forEach(t=>t.dispose());release(scene,renderer)}
 }
 window.__world=api
 function turn(x:number,y:number){
   free()
   const e=new T.Euler().setFromQuaternion(cam.quaternion,'YXZ')
   e.y-=x;e.x=T.MathUtils.clamp(e.x-y,-1.54,1.54);cam.quaternion.setFromEuler(e)
 }
 let drag=false,px=0,py=0
 canvas.onpointerdown=e=>{drag=true;px=e.clientX;py=e.clientY;canvas.setPointerCapture(e.pointerId)}
 canvas.onlostpointercapture=()=>drag=false
 canvas.onpointermove=e=>{if(drag){turn((e.clientX-px)*.0038,(e.clientY-py)*.0038);px=e.clientX;py=e.clientY}}
 canvas.onwheel=e=>{e.preventDefault();free();cam.fov=T.MathUtils.clamp(cam.fov+e.deltaY*.027,24,84);cam.updateProjectionMatrix()}
 const pad=by('pad')
 pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);move(e)}
 function move(e:PointerEvent){if(!pad.hasPointerCapture(e.pointerId))return
  const r=pad.getBoundingClientRect();stick.set((e.clientX-r.x-r.width/2)/44,(e.clientY-r.y-r.height/2)/44).clampLength(0,1)
  by('stick').style.transform='translate('+stick.x*35+'px,'+stick.y*35+'px)'
 }
 pad.onpointermove=move;pad.onlostpointercapture=()=>{stick.set(0,0);by('stick').style.transform='none'}
 button('tour',()=>{if(paused)freeze(false);follow(mode==='tour')});button('roam',free)
 button('action',()=>{const value=stats().active;if(mode==='tour'&&selectShot(sequence,photo).item.active!=null)free();active=!value;dirty=true;show()});button('pause',()=>{freeze();show()})
 button('reset',()=>{reset();show();tip('已回到初始视点')});button('quality',()=>{
   if(eco){(by('guide') as HTMLDialogElement).showModal();return}
   selectProfile(quality==='high'?'performance':'high')
 })
 button('sound',async()=>{await foley.unlock();show()});button('lock',()=>{locked=!locked;show()})
 button('flow',()=>{by('lock').click();(by('guide') as HTMLDialogElement).close()})
 button('day',()=>{const h=hour();jump([2,6.5,12,16.75,18.5,20.5,23.5].find(x=>x>h+.03)??2);show()})
 button('hide',()=>document.body.classList.toggle('clear'));canvas.ondblclick=()=>document.body.classList.toggle('clear')
 button('fullscreen',()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>tip('当前窗口不支持全屏'))})
 button('help',()=>{(by('guide') as HTMLDialogElement).showModal()});button('back',()=>{(by('guide') as HTMLDialogElement).close()})
 button('photo',()=>{const anchor=document.createElement('a');draw(false);anchor.href=canvas.toDataURL('image/png');anchor.download=config.slug+'.png';anchor.click()})
 window.onkeydown=e=>{
  if((by('guide') as HTMLDialogElement).open||e.ctrlKey||e.metaKey||e.altKey)return
  const actions:Record<string,string>={KeyT:'day',KeyL:'lock',KeyR:'reset',KeyF:'action',KeyH:'hide',KeyP:'speedButton',KeyG:'quality',Space:'pause'}
  if(actions[e.code]){e.preventDefault();if(!e.repeat)by(actions[e.code]).click();return}
  if(/^(Key[WASDQE]|Arrow|Shift)/.test(e.code)){e.preventDefault();free();keys.add(e.code)}
 }
 window.onkeyup=e=>keys.delete(e.code);window.onblur=()=>keys.clear()
 if(!test)window.onresize=()=>size()
 window.addEventListener('pagehide',e=>{if(!e.persisted)api.dispose()},{once:true})
 if(config.style==='quay'){
    // Queue screen and reflection programs before drawing a single visible
    // pixel. ANGLE can then compile several shader variants concurrently.
    const pre=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType})
    const main=renderer.compileAsync(scene,cam)
    renderer.setRenderTarget(pre)
    const reflected=combined?main:renderer.compileAsync(scene,cam)
    renderer.setRenderTarget(null)
    // The depth batches are only used by secondary passes. Build
    // the index ranges and shadow cells while ANGLE compiles the visible
    // surfaces. Defer the first pose and visible frame until both finish.
    try{
       if(fx.prepare&&pipeline)await fx.prepare()
       if(early&&combined&&closePrime&&fx.primeLighting){
           // Fill the shadow maps and depth views in the overlap before
           // the first colour program is ready. Keep all clocks at zero.
           ctx.freeLook=false;ctx.hours=hour()
           cam.updateMatrixWorld()
           try{
              fx.tick(sim,active,weather,quality,ctx.hours,0)
              fx.primeDepth?.(null)
              fx.primeLighting()
           }finally{fx.afterFrame?.()}
           gl.flush()
       }
       await Promise.all([main,reflected])
    }finally{pre.dispose()}
    closePrime?.()
    mark('precompiled')
    // Let the cover paint before the first expensive driver sync.
    if(!document.hidden)await new Promise<void>(resolve=>setTimeout(resolve,20))
 }
 draw(false)
 if(!gray&&config.preloadViews?.length){
   // Exercise the secondary passes as well as the main camera while
   // the loading cover is still up. No advance of real-time clocks.
   for(const s of config.preloadViews){
      set({time:s.time,hour:s.hour,active:s.active,camera:s.camera})
      fx.clear?.(cam.position)
   }
   reset();draw(false)
 }
 if(!gray&&sequence.length>1&&config.preloadCuts!==false){
   // A reverse angle can expose new geometry in the reflection and
   // exercise programs that never draw in the establishing view.
   // Use the existing timeline without advancing the presentation clock.
   for(const shot of sequence){
      const t=shot.from+Math.min(.0001,.25*(shot.to-shot.from))
      set({tour:t,time:t,locked:false})
   }
   reset()
   draw(false)
 }
 mark('draw')
 await renderer.compileAsync(scene,cam)
 mark('compiled')
 draw(false);gl.finish()
 mark('ready')
 show();tip(slow||integrated?(slow?'正在使用软件渲染':'正在使用核显')+' · 按 P 看帧率 · 说明中查看设备':'拖动环顾 · 点导览启程 · 按 H 净屏')
 api.ready=true;by('loading').hidden=true;previous=performance.now();requestAnimationFrame(render)
}
boot().catch(fatal).finally(stopClock)

