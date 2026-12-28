import {mockRemote,session,makeBranch,publicRefs,pullProject,checkRefs,attributes,references} from './git.mjs'
import {allowance,scan,verifyFiles,sourceRule} from './guard.mjs'
import {kit,command,immutable,inventory,reconcile,toolEnvironment,safe,exists,now,rel,stat,read,hash,write,copy,json,join,obj,sha,mkdir,runTask,stepDir,workspace} from './job.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {build,blender} from './build.mjs'
import {selectShot,examine,schedule,atmosphere} from '../view/program.mjs'
import {impacts,recentHits,blade} from '../view/stroke.mjs'
import {distanceMix} from '../view/foley.mjs'
import {screen,productionAudit,verifyRuntime} from './audit.mjs'
import {getProject} from './project.mjs'
import {makeIO,alternative,validate,same,signature} from './gltf.mjs'
import {checkTicket,protectResults,checkFreeze} from './clean.mjs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer'
import {randomBytes} from 'node:crypto'
import {bytes13,text13,lanes,lightingLanes} from '../view/lanes.mjs'
import path from 'node:path'

function safeguards(j,dir){
 const passed=[]
 const expect=(name,fn,matcher)=>{assert.throws(fn,matcher);passed.push(name)}
 const entry={name:'deliberately invalid test item',source:'original',terms:'fixture',digest:hash('fixture'),license:'MIT'}
 assert.equal(screen(entry),'pass')
 assert.equal(screen({...entry,license:null}),'unverified');passed.push('unknown licence')
 assert.equal(screen({...entry,license:'Freeware',fee:0}),'rejected');passed.push('free but proprietary')
 assert.equal(screen({...entry,license:'CC0-1.0',source:null},true),'unverified');passed.push('source missing')
 assert.equal(screen({...entry,fee:1}),'rejected');passed.push('metered tool')
 const testPlugin=write(join(dir,'unknown-plugin.py'),'# Unknown plugin fixture. Do not load.\n')
 expect('unlisted plugin',()=>verifyRuntime({target:process.platform+'-'+process.arch,format:2,binaries:[]},false,{'unlisted.py':testPlugin}),/unreviewed dependency/)
 const b={repository:'fixture/project',repositoryId:1}
 const budget={owner:'fixture',repositoryId:1,asOf:now(),expires:new Date(Date.now()+900000).toISOString(),storageGB:1,bandwidthGB:1,storageUsedGB:0,bandwidthUsedGB:0,sampleLimitBytes:500000,usageBlocked:true,hardLimitUSD:0}
 const items=[{sha256:hash('x'),bytes:120}]
 assert.equal(allowance(b,budget,[...items,...items]).bytes,120)
 expect('unknown budget',()=>allowance(b,null,items),/unverified/)
 expect('notification only',()=>allowance(b,{...budget,usageBlocked:false},items),/hard stop/)
 expect('over quota',()=>allowance(b,{...budget,bandwidthUsedGB:.99999999},items),/quota/)
 expect('expired check',()=>allowance(b,{...budget,expires:'2021-01-01'},items),/verified within/)
 expect('no public recovery',()=>checkTicket(j.data.recovered?{}:j.data),/no complete/)
 const cred=mkdir(join(dir,'redaction'))
 // Generated locally and never sent, even to the fixture's Git history.
 const token=String.fromCharCode(103,104,112,95)+randomBytes(27).toString('base64url').replaceAll('-','z').replaceAll('_','a')
 const name=write(join(cred,'fixture.txt'),'github_token = "'+token+'"\n')
 const hit=scan(dir,cred,{expect:true})
 assert(hit.length>0);passed.push('gitleaks candidate credentials')
 write(name,'[removed synthetic marker]\n')
 const localOriginal=write(join(dir,'original','source.txt'),'untouched original')
 const localFinal=write(join(dir,'result','cover.txt'),'untouched final')
 const pair=[sha(localOriginal),sha(localFinal)]
 // Inject the same race as an edit made after a preview has started.
 // Keep the old identity of the edited file. Retain only allocated outputs.
 const arena=mkdir(join(dir,'in-flight'))
 const view={dir:arena,allocations:new Set(['exports']),data:{files:{}}}
 const actor=write(join(arena,'scene.json'),'{"rev":1}')
 view.startFiles=view.data.files=inventory(view)
 const prev=view.startFiles['scene.json']
 write(join(arena,'exports','report.json'),'{"count":2}')
 write(join(arena,'unknown.txt'),'unrelated')
 write(actor,'{"rev":2}')
 const planned=reconcile(view)
 assert.deepEqual(planned.conflicts.sort(),['concurrent edit scene.json','unregistered output unknown.txt'])
 assert.deepEqual(planned.files['scene.json'],prev)
 assert(planned.files['exports/report.json']&&!planned.files['unknown.txt'])
 assert.equal(obj(actor).rev,2)
 passed.push('concurrent edit isolated')
 const at=inventory(j)
 const fake={...j,data:{...j.data,files:at}}
 const surprise=write(join(dir,'unexpected.txt'),'unregistered challenge')
 expect('unregistered output',()=>immutable(fake),/unknown file/)
 const step={...fake,data:{...fake.data,files:inventory(j)}}
 write(surprise,'later change')
 expect('changed after freeze',()=>checkFreeze(step,step.data.files),/changed after freeze/)
 const target=mkdir(join(dir,'boundary','kept'))
 const link=join(dir,'boundary','junction')
 fs.symlinkSync(target,link,'junction')
 try{
   expect('directory junction',()=>inventory(j),/reparse|link/)
   expect('aliased destination',()=>safe(j.dir,join(link,'out.txt')),/link/)
 }finally{
   assert(stat(link).isSymbolicLink()&&fs.realpathSync.native(link)===target)
   // Unlink only the known test junction, never the target.
   fs.unlinkSync(link)
 }
 const h1=write(join(dir,'boundary','inode-1'),'private test bytes')
 const h2=join(dir,'boundary','inode-2')
 fs.linkSync(h1,h2)
 try{expect('unexpected hard link',()=>inventory(j),/hard link/)}
 finally{
   assert(stat(h1).nlink===2n&&stat(h2).ino===stat(h1).ino)
   write(h2,fs.readFileSync(h1))
 }
 expect('parent traversal',()=>safe(j.dir,path.dirname(j.dir)),/outside/)
 expect('run root',()=>safe(j.dir,j.dir),/outside/)
 assert.deepEqual([sha(localOriginal),sha(localFinal)],pair)
 protectResults(j)
 return passed
}
function separateFixtureCopies(rootDir,oid,roles){
 // Git LFS standalone-file can use hard links when both endpoints share NTFS.
 // Permit no other participants, then copy on write inside the isolated fixture.
 const files=roles.map(x=>join(rootDir,x,'lfs/objects',oid.slice(0,2),oid.slice(2,4),oid))
 const nodes=files.filter(p=>fs.existsSync(p)).map(p=>[p,stat(p)])
 assert(roles.length===nodes.length)
 for(const [p,s]of nodes){
    assert(s.isFile()&&!s.isSymbolicLink()&&fs.realpathSync.native(p).toLowerCase()===p.toLowerCase())
    assert(s.nlink===BigInt(nodes.filter(([,x])=>x.dev===s.dev&&x.ino===s.ino).length)&&sha(p)===oid,'unexpected LFS fixture link')
 }
 for(const [p,s]of nodes)if(stat(p).nlink>1n){
    assert(s.ino===stat(p).ino&&sha(p)===oid)
    write(p,fs.readFileSync(p))
 }
 assert(files.every(p=>stat(p).nlink===1n&&sha(p)===oid))
}
export async function mockArchive(j,rootDir,config){
 const v='v0.0.1',slug=j.slug,remote=mockRemote(rootDir)
 const source=session(join(rootDir,'write'),remote,'mock')
 const repo=source.initialize('public')
 const before=source.heads(slug,v)
 const a=mkdir(join(rootDir,'candidate-assets')),m=mkdir(join(rootDir,'candidate-main'))
 const project=join(m,'worlds',slug)
 const f=join(stepDir(j,'scene'),'scene.blend')
 const item={path:'generated/scene.blend',sha256:sha(f),bytes:Number(stat(f).size),license:'original',source:'original',public:true,author:'Local calibration',purpose:'editable',terms:'Original source'}
 const assets=[item]
 const bin=copy(f,join(a,'worlds',slug,item.path))
 write(join(a,'.gitattributes'),attributes)
 const ar=makeBranch(source,repo,'assets',null,a,slug,v,assets)
 json(join(project,'assets.lock.json'),{commit:ar.commit,items:assets})
 copy(join(j.project,'world.json'),join(project,'world.json'))
 const mr=makeBranch(source,repo,'main',null,m,slug,v)
 const commits={assets:ar.commit,main:mr.commit}
 const plan={slug,v,before,commits,assets,objectIds:ar.objects}
 const after=publicRefs(source,repo,plan)
 separateFixtureCopies(rootDir,item.sha256,['mock.git','write/public/.git'])
 assert.deepEqual(publicRefs(source,repo,plan),after)
 const readOnly=session(join(rootDir,'read'),remote,'mock'),keys=references(slug,v)
 const app=readOnly.initialize('main'),data=readOnly.initialize('assets')
 readOnly.fetch(app,keys.worldTag,commits.main)
 const lock=obj(join(app,'worlds',slug,'assets.lock.json'))
 assert.deepEqual(lock.items,assets);assert.equal(lock.commit,commits.assets)
 readOnly.fetch(data,keys.assetTag,commits.assets)
 const folder=pullProject(readOnly,data,slug,assets)
 separateFixtureCopies(rootDir,item.sha256,['mock.git','read/assets/.git'])
 const negative=[]
 const deny=(name,fn,matcher)=>{assert.throws(fn,matcher);negative.push(name)}
 deny('missing asset',()=>verifyFiles(folder,[...assets,{...item,path:'absent.blend'}],true),/file count|missing/)
 deny('mismatched digest',()=>verifyFiles(folder,[{...item,sha256:'1'.repeat(64)}],true),/SHA-256/)
 deny('existing version tag',()=>checkRefs(after,after),/immutable tag/)
 // Simulate simultaneous legitimate work with an independent writer to the local fixture.
 const race=session(join(rootDir,'second'),remote,'mock'),other=race.initialize('second'),src=mkdir(join(rootDir,'next'))
 const v2='v0.0.2',prior=race.heads(slug,v2)
 write(join(src,'worlds','another-place','intent.md'),'A second, independent project.\n')
 const commit=makeBranch(race,other,'main',mr.commit,src,'another-place',v2)
 race.git(other,['push','--no-verify','origin','refs/heads/main:refs/heads/main'])
 deny('remote conflict',()=>checkRefs(prior,source.heads(slug,v2),{main:mr.commit,assets:ar.commit}),/remote conflict/)
 assert.equal(readOnly.heads(slug,v).main,commit.commit)
 assert.equal(readOnly.heads(slug,v).worldTag,commits.main)
 assert(sha(f)===sha(bin)&&sha(f)===sha(join(folder,item.path)))
 return {kind:'isolated local Git + LFS',verifiedBytes:item.bytes,commits,negative,secondWriter:true,idempotent:true}
}
async function faultyExport(j,dir,config){
 const failures=[],io=makeIO()
 const original=join(stepDir(j,'geometry'),'world.glb'),fallback=sha(original)
 const actor=config.cast&&join(stepDir(j,'skin'),'world.glb')
 await MeshoptDecoder.ready
 async function fault(op,category,mutate,src=original){
   const data=fs.readFileSync(src),file=join(dir,op+'.glb')
   const control=await io.readBinary(data),baseline=signature(await io.readBinary(await io.writeBinary(control)))
   const doc=await io.readBinary(data)
   const specimen=mutate(doc.getRoot())
   write(file,await io.writeBinary(doc))
   const challenge=fs.readFileSync(file)
   let khronos
   try{khronos=await validate(challenge,dir,op)}catch(e){khronos={blocked:e.message}}
   const after=signature(await io.readBinary(challenge))
   assert.throws(()=>same(baseline,after),new RegExp('semantic regression in '+category),'undetected faulty export: '+op)
   assert(sha(src)===hash(data),'baseline damaged')
   failures.push({op,category,specimen,baseline:hash(data),challenge:sha(file),khronos,blocked:true,fallback:sha(src)})
 }
 const select=r=>r.listMeshes().flatMap(x=>x.listPrimitives()).filter(x=>x.getIndices()).sort((a,b)=>b.getIndices().getCount()-a.getIndices().getCount())[0]
 await fault('inverted-normal','nodes',r=>{
   const g=select(r),a=g.getAttribute('NORMAL'),data=a.getArray()
   for(let i=0;i<data.length;i++)data[i]=-data[i]
   return [g.getMaterial()?.getName(),a.getCount()]
 })
 await fault('over-decimated','nodes',r=>{
   const g=select(r),a=g.getIndices(),data=a.getArray()
   const shortened=data.slice(0,Math.floor(data.length/30)*3)
   assert(shortened.length>0&&shortened.length<=data.length*.1)
   a.setArray(shortened)
   return [g.getMaterial()?.getName(),data.length/3,shortened.length/3]
 })
 if(config.cast){
   await fault('roughness-removed','materials',r=>{
     const m=r.listMaterials().find(x=>x.getName()==='Copper relief'&&x.getMetallicRoughnessTexture())||r.listMaterials().find(x=>x.getMetallicRoughnessTexture())
     assert(m);m.setMetallicRoughnessTexture(null);return m.getName()
   })
   await fault('hand-track-removed','animations',r=>{
     const a=r.listAnimations().flatMap(x=>x.listChannels()).find(x=>x.getTargetNode().getName()==='hand_r'&&x.getTargetPath()==='rotation')
     assert(a);a.dispose();return 'hand_r/rotation'
   },actor)
 }
 if(config.style==='relay'){
    const dest=join(dir,'compressed.glb')
    const candidate=await alternative(original,dest,'meshopt')
    const bytes=fs.readFileSync(dest)
    const parse=loader=>loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
    await assert.rejects(()=>parse(new GLTFLoader()),/setMeshoptDecoder/i)
    const ok=await parse(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder))
    assert(ok.scene.getObjectByName('hinge'))
    failures.push({op:'decoder-missing',category:'actual Three.js loader',candidate,blocked:true,decoderRestored:true,fallback})
 }
 assert.equal(sha(original),fallback)
 const handoff=signature(await io.readBinary(fs.readFileSync(original)))
 same(signature(await io.readBinary(fs.readFileSync(join(stepDir(j,'scene'),'raw.glb')))),handoff)
 return failures
}
function checkCreases(actor,clip){
 const counts={}
 for(const channel of actor.listAnimations().flatMap(x=>x.listChannels())){
   const node=channel.getTargetNode()
   if(channel.getTargetPath()!=='weights'||!['legl','legr','Tailored jacket','Raised collar','Collar braid'].includes(node.getName()))continue
   const tracks=node.getMesh().getExtras().targetNames
   const s=channel.getSampler(),times=s.getInput().getArray(),data=s.getOutput().getArray()
   assert.equal(s.getInterpolation(),'LINEAR')
   assert.equal(data.length,times.length*tracks.length)
   for(const [k,track] of tracks.entries()){
     const pose=clip.cloth[track]
     assert(pose&&!counts[track]&&pose.vertices>=250&&pose.liftMM>1&&pose.liftMM<20)
     assert.equal(pose.values.length,times.length)
     let error=0,peakVelocity=0
     for(let f=0;f<times.length;f++){
        const i=f*tracks.length+k
        assert(Math.abs(times[f]-f/clip.fps)<.00001)
        error=Math.max(error,Math.abs(pose.values[f]-data[i]))
        if(f)peakVelocity=Math.max(peakVelocity,Math.abs(data[i]-data[i-tracks.length]))
     }
     assert(error<.000025&&peakVelocity<.5&&Math.abs(data[k]-data[data.length-tracks.length+k])<.00001,track+' envelope '+error+' '+peakVelocity)
     counts[track]={vertices:pose.vertices,shiftMM:pose.liftMM,samples:times.length,min:pose.min,max:pose.max,maxWeightError:error,peakPerFrame:peakVelocity}
   }
 }
 assert.deepEqual(Object.keys(counts).sort(),['Collar indigo','Collar linen','Elbow l','Elbow r','Knee l','Knee r'])
 return counts
}
async function checkSchedule(j,d,c){
 const story=obj(join(kit,'templates/sequence.json'))
 const program={...c,output:{...c.output,seconds:story.photographySeconds}}
 const timeline=examine(program,story)
 assert.equal(timeline.length,10)
 assert.equal(timeline.at(-1).to,96)
 const section=timeline.find(p=>p.id==='crossing')
 assert(section.continuous&&section.to-section.from===18)
 assert.throws(()=>examine(program,{...story,photographySeconds:undefined}),/positive/)
 assert.throws(()=>examine(program,{...story,photographySeconds:95}),/lengths differ/)
 for(let f=0;f<18*program.output.fps;f++)assert.equal(selectShot(timeline,section.from+f/program.output.fps).item.id,'crossing')
 assert.equal(selectShot(timeline,section.to).item.id,'embers')
 const route=[0,30,100,145,720].map(t=>(c.clock.startHour+t*c.clock.multiplier*24/c.clock.secondsPerDay)%24)
 for(const [i,want]of [19+1/6,20+1/6,22.5,0,19+1/6].entries())assert(Math.abs(route[i]-want)<1e-7)
 assert.equal(schedule(program,story,20.5).guests,2)
 assert.equal(schedule(program,story,2).open,false)
 // Sharp occupancy boundaries and a smooth independent energy envelope.
 const wrap={openHours:[[17,1]],events:[{id:'after',hours:[0,3],light:.4,wet:.3}]}
 const short={...c,business:{...c.business,fadeHours:.1}}
 const at=h=>atmosphere(short,wrap,(h+24)%24)
 assert(at(0).open&&!at(1).open)
 assert.equal(at(.899).warm,1);assert.equal(at(1.101).warm,0)
 assert(Math.abs(at(1).warm-.5)<1e-8&&Math.abs(at(0).light-.7)<1e-8)
 assert(Math.abs(at(-.0001).wet-at(.0001).wet)<.002)
 const boat=c.geometry.boat,points=impacts(boat)
 assert(points.every(p=>Math.abs(p.point[1])<1e-6))
 for(const e of points){
    assert(Math.abs(recentHits(e.at+.011,boat,1)[0].age-.011)<1e-7)
    assert.equal(e.what==='oar',blade(e.at+.01,boat).y<0)
    assert.equal(e.what==='lift',blade(e.at-.01,boat).y<0)
 }
 const door=c.sounds.walls
 const heard=[[-3,2,-2.6],[.32,2,-2.72],[.32,1.3,-2.72],[.32,1.3,1.9]].map((cam,i)=>distanceMix(cam,[0,1.7,4],i?[.3,1.41,2.63]:[-3,1.39,2.64],door))
 assert(heard[0].occlusion===1&&heard[2].occlusion<1&&heard[3].volume>heard[2].volume)
 const clip=obj(join(stepDir(j,'performer'),'motion.json'))
 const {tea,sit,rise}=obj(join(j.project,'choreography.json')),f=clip.fps
 const cloth=checkCreases((await makeIO().read(join(stepDir(j,'skin'),'world.glb'))).getRoot(),clip)
 await blender(d,'fitting',{lap:{sit,rise,cup:[tea.reach[0],tea.release[1]]},performer:stepDir(j,'performer'),interval:[Math.floor(tea.reach[0]*f),Math.ceil(tea.release[1]*f)+1],held:[Math.ceil(tea.raise[0]*f),Math.floor(tea.land[1]*f)+1]})
 return {clock:route,shots:timeline.map(x=>[x.id,x.to-x.from]),hits:points.length,sound:heard,cloth,fitting:obj(join(d,'fitting.json'))}
}
function checkIrradiance(j,c){
 const d=stepDir(j,'indirect'),m=obj(join(d,'transfer.json'))
 const field=fs.readFileSync(join(d,'field.bin'))
 const a=new Float32Array(field.buffer,field.byteOffset,field.length/4)
 const [w,h,z]=m.shape,t=m.states.length,plane=w*h*4
 assert.deepEqual(m.coefficients,['mean','2x','2y','2z'])
 assert.deepEqual(m.shape,c.bounce.shape);assert.deepEqual(m.states,c.bounce.states)
 assert.equal(a.length,plane*4*z*t)
 const b=lightingLanes(field,t)
 assert(field.equals(lightingLanes(b,t,true)))
 // For nonnegative radiance, the first moment cannot be larger than
 // twice its mean. The same bound holds for visible solid angle.
 let high=0,upper=0,empty=0,maximumRatio=0
 for(let slab=0;slab<z*t;slab++){
    const base=slab*4*plane
    for(let i=base;i<base+plane;i++){
       const mean=a[i],size=Math.hypot(a[i+plane],a[i+plane*2],a[i+plane*3])
       assert(mean>=0&&Number.isFinite(mean)&&size<=2*mean+1e-5,'inconsistent directional transfer')
       if(i%4===3){assert(mean<=.5+.5/m.rays);upper=Math.max(upper,mean)}
       else high=Math.max(high,mean)
       if(mean===0)empty++
       else maximumRatio=Math.max(maximumRatio,size/mean)
    }
 }
 assert(high>0&&upper>0)
 return {shape:m.shape,rays:m.rays,times:m.states.map(s=>s[0]),calibration:m.calibration,probes:w*h*z,peakMean:high,upper,empty,maximumRatio,components:a.length/4,bytes:field.length,shuffled:b.length,sha256:sha(join(d,'field.bin'))}
}
function payloadTests(){
  for(let n=0;n<=1025;n++){const v=randomBytes(n);const s=text13(v);assert.equal(JSON.stringify(s),'"'+s+'"');assert(!/[<"\\]/.test(s));assert.equal(s.length,Math.ceil(n*8/13)*2+2);assert(v.equals(bytes13(s)))}
  const malformed=['~~~','!B','!A!','!N!!','!F!<','!F\\!','!F"!','!F年!','!F!年','!F~~','!F!~','!F#!!!','!F!%']
  for(const v of malformed)assert.throws(()=>bytes13(v))
  // Synthetic transport fixture only. Include interleaved vertices, a
  // straddling 4 MiB boundary, padding, two index runs and an opaque payload.
  const views=[],spans=[]
  let length=0
  for(const [n,stride,target] of [[99,48,34962],[112,2,34963],[23,16,34962],[4096,4,34962],[2,48,34962],[216,0,0],[102400,48,34962],[230,2,34963],[3,48,34962]]){
    const byteLength=n*(stride||1)
    views.push({buffer:0,byteOffset:length,byteLength,...target?{target}:{},...stride>4?{byteStride:stride}:{}})
    if(!target)spans.push([length,byteLength])
    length+=byteLength+8
  }
  function payload(table){
    const spec=JSON.stringify({asset:{version:'2.0'},bufferViews:table,buffers:[{byteLength:length}]})
    const head=Buffer.from(spec.padEnd(Math.ceil(spec.length/4)*4))
    const bin=28+head.length
    const b=Buffer.alloc(bin+length)
    for(const [i,t] of [[0,0x46546c67],[4,2],[8,b.length],[12,head.length],[16,0x4e4f534a],[bin-8,length],[bin-4,0x004e4942]])b.writeUInt32LE(t,i)
    head.copy(b,20)
    randomBytes(length).copy(b,bin)
    return {b,bin}
  }
  const {b,bin}=payload(views),mixed=lanes(Buffer.from(b))
  assert(!b.equals(mixed))
  for(const [i,m] of spans)assert(b.subarray(bin+i,bin+i+m).equals(mixed.subarray(bin+i,bin+i+m)))
  assert(b.equals(lanes(mixed,true)))
  assert.throws(()=>lanes(payload([...views,views[0]]).b),/overlapping/)
  assert.throws(()=>lanes(payload([...views,{...views[0],byteOffset:length}]).b),/invalid/)
  const volume=randomBytes(16*71*5)
  for(let i=71;i<71*5;i++)volume.copy(volume,i*16+12,(i%71)*16+12,(i%71)*16+16)
  const tiled=lightingLanes(volume,5)
  assert(volume.equals(lightingLanes(tiled,5,true)))
  assert.throws(()=>lightingLanes(tiled.subarray(1),5,true),/invalid light grid/)
  assert.throws(()=>lightingLanes(volume,0),/invalid light frame count/)
  volume[16*72+13]^=1
  assert.throws(()=>lightingLanes(volume,5),/sky visibility/)
  return {binaryLengths:1026,rejected:malformed.length,interleavedViews:views.length,layoutErrorsBlocked:2,bytes:b.length,illuminationFaults:3}
}
export async function check(j,opts={}){
 const c=getProject(j),index=await build(j)
 const d=workspace(j,'assertions'),report={at:now(),web:sha(index),style:c.style}
 if(c.style==='quay'&&opts.faults&&j.data.createdWith?.style==='quay'){
   const {contactCheck}=await import('./connections.mjs')
   report.joints={
     raw:await contactCheck(join(stepDir(j,'scene'),'raw.glb')),
     runtime:await contactCheck(join(stepDir(j,'geometry'),'world.glb'))
   }
   assert.deepEqual(report.joints.raw.contacts,report.joints.runtime.contacts)
   assert.deepEqual(report.joints.raw.patterns,report.joints.runtime.patterns)
   await blender(d,'hangers',{source:join(stepDir(j,'scene'),'scene.blend')})
   report.hangers=obj(join(d,'hangers.json'))
   assert.equal(report.hangers.profiles.length,20,'including travel lantern')
   for(const lamp of report.hangers.profiles){
     assert(lamp.maxWarpUV<.00002&&lamp.maxRibErrorMM<.03&&lamp.maxBinderErrorMM<.03,'disconnected wire or ink '+lamp.name)
   }
   assert.equal(report.hangers.rows.length,19,'suspended lanterns')
   assert.deepEqual(report.hangers.missing,[],'unsecured suspension')
   assert.deepEqual(report.hangers.collided,[],'lantern intersects surrounding geometry')
   assert.equal(report.hangers.rows.filter(r=>r.group.startsWith('Pendant')).length,c.geometry.pendants.length)
   assert.deepEqual(report.hangers.rows.filter(r=>r.group.startsWith('Pendant')).map(r=>r.position.map(x=>+x.toFixed(4))),c.geometry.pendants,'model light centres')
   report.transfer=checkIrradiance(j,c)
   report.stage=await checkSchedule(j,d,c)
 }
 if(['lamp','rain'].includes(c.style)&&opts.faults&&j.data.createdWith?.style===c.style){
    const {fixtureCheck}=await import('./connections.mjs')
    report.joints={
      raw:await fixtureCheck(join(stepDir(j,'scene'),'raw.glb'),c.style),
      runtime:await fixtureCheck(join(stepDir(j,'geometry'),'world.glb'),c.style)
    }
    assert.deepEqual(report.joints.raw,report.joints.runtime)
 }
 if(opts.manual)report.manual=await (await import('./book.mjs')).inspectBook(mkdir(join(d,'book')))
 if(opts.sequence)report.rehearsal=await (await import('./sequence.mjs')).rehearsal(j,c)
 if(opts.faults){
   report.transport=payloadTests()
   if(c.style==='relay'){
     report.deny=safeguards(j,d)
     report.archive=await mockArchive(j,mkdir(join(d,'local-remote')),c)
   }
   report.export=await faultyExport(j,d,c)
 }
 assert.equal(sha(index),report.web)
 report.audit=productionAudit(c,{deep:true})
 const file=json(join(d,'results.json'),report)
 j.data.assertions={dir:rel(j.dir,d),faults:!!opts.faults,sha256:sha(file),web:sha(index)}
 console.log(JSON.stringify({dir:j.data.assertions.dir,style:c.style,manual:report.manual&&{checks:report.manual.checks.length,links:report.manual.links,files:report.manual.files},refusals:report.deny,localGit:report.archive,export:report.export?.map(x=>[x.op,x.blocked])}))
 return report
}
