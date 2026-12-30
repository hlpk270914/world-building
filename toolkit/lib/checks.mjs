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
import {makeIO,alternative,validate,same,signature,checkActorFrame,checkActorSurface,checkSleeves} from './gltf.mjs'
import {checkTicket,protectResults,checkFreeze} from './clean.mjs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer'
import {randomBytes} from 'node:crypto'
import {pageBytes,pageText,lanes,lightingLanes} from '../view/lanes.mjs'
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
async function surfaceFaults(j){
 const src=join(stepDir(j,'skin'),'world.glb'),digest=sha(src)
 const root=(await makeIO().read(src)).getRoot(),reference=checkActorSurface(root)
 const target=root.listNodes().find(n=>n.getSkin()&&n.getName()==='Shoes')||
   root.listNodes().find(n=>n.getSkin()&&n.getMesh()?.listPrimitives().some(p=>p.getAttribute('TANGENT')))
 const p=target.getMesh().listPrimitives().find(p=>p.getAttribute('TANGENT'))
 const uv=p.getAttribute('TEXCOORD_0'),norm=p.getAttribute('NORMAL'),t=p.getAttribute('TANGENT')
 const [a,b]=p.getIndices().getArray(),blocked=[]
 function probe(label,key,change,expect){
   const accessor=p.getAttribute(key)
   const array=accessor.getArray(),snapshot=array.slice()
   try{
     change()
     assert.throws(()=>checkActorSurface(root),expect)
     blocked.push(label)
   }finally{
     array.set(snapshot)
     p.setAttribute(key,accessor)
   }
 }
 probe('collapsed UV edge','TEXCOORD_0',()=>uv.setElement(b,uv.getElement(a,[])),/collapsed actor UV/)
 probe('missing tangent','TANGENT',()=>p.setAttribute('TANGENT',null),/missing actor tangent frame/)
 probe('parallel tangent','TANGENT',()=>t.setElement(a,[...norm.getElement(a,[]),1]),/invalid actor tangent frame/)
 probe('zero handedness','TANGENT',()=>t.setElement(b,[...t.getElement(b,[]).slice(0,3),0]),/invalid actor tangent frame/)
 if(reference.sleeves){
    const shell=root.listNodes().find(n=>n.getName()==='Tailored jacket').getMesh()
    const extra=shell.getExtras(),chart=shell.listPrimitives()[0].getAttribute('TEXCOORD_0')
    const data=chart.getArray(),saved=data.slice()
    try{
       const names=extra.targetNames.slice()
       ;[names[4],names[5]]=[names[5],names[4]]
       shell.setExtras({...extra,targetNames:names})
       assert.throws(()=>checkSleeves(root),/wrong sleeve controls/)
       blocked.push('swapped shoulder controls')
    }finally{shell.setExtras(extra)}
    try{
       for(let i=0;i<data.length;i+=2)if(data[i]>=1.4&&data[i]<2.08)data[i]+=.81
       assert.throws(()=>checkSleeves(root),/missing sleeve panel|mirrored sleeve chart/)
       blocked.push('displaced sleeve island')
    }finally{data.set(saved)}
 }
 const face=root.listNodes().find(n=>n.getName()==='Face and hands')
 if(face?.getExtras().refineProfile){
    const teeth=root.listNodes().find(n=>n.getName()==='Dental arches')
    const skin=teeth.getSkin(),p=teeth.getMesh().listPrimitives()[0]
    try{
      teeth.setSkin(null)
      assert.throws(()=>checkActorSurface(root),/missing skinned dental arch/)
      blocked.push('detached dental arch')
    }finally{teeth.setSkin(skin)}
    for(const key of ['COLOR_0','WEIGHTS_0']){
       const saved=p.getAttribute(key)
       try{
         p.setAttribute(key,null)
         assert.throws(()=>checkActorSurface(root),/incomplete dental arch attribute/)
         blocked.push('missing dental '+key)
       }finally{p.setAttribute(key,saved)}
    }
 }
 assert.deepEqual(checkActorSurface(root),reference)
 assert.equal(digest,sha(src),'actor source changed')
 return {reference,blocked,digest}
}
async function frameFaults(j){
 const src=join(stepDir(j,'skin'),'world.glb'),digest=sha(src)
 const doc=await makeIO().read(src),root=doc.getRoot(),reference=checkActorFrame(root)
 const skins=root.listNodes().filter(n=>n.getSkin()&&n.getMesh())
 const sk=skins.find(n=>n.getParentNode())??skins[0],frame=sk.getParentNode()??sk
 const ch=root.listAnimations().flatMap(a=>a.listChannels()).find(c=>c.getTargetPath()==='translation')
 assert(ch,'actor has no translation')
 const bone=ch.getTargetNode()
 const expect=/actor mesh frame must be static identity/
 const blocked=[]
 for(const n of new Set([frame,sk])){
   const t=[...n.getTranslation()]
   try{
     n.setTranslation([.01,0,0])
     assert.throws(()=>checkActorFrame(root),expect)
     blocked.push([n.getName(),'offset 0.01 m'])
   }finally{n.setTranslation(t)}
   try{
     ch.setTargetNode(n)
     assert.throws(()=>checkActorFrame(root),expect)
     blocked.push([n.getName(),'animated translation'])
   }finally{ch.setTargetNode(bone)}
 }
 assert.deepEqual(checkActorFrame(root),reference)
 assert.equal(digest,sha(src),'actor source changed')
 return {reference,blocked,digest}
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
 const counts={},seams={}
 const trims={'Folded placket':['Hip l'],'Rolled piping':['Hip l'],'Placket stitches':['Hip l'],
   'Interlocked cord':['Hip l','Hip r'],'Silk wrapped toggles':['Hip l','Hip r']}
 for(const channel of actor.listAnimations().flatMap(x=>x.listChannels())){
   const node=channel.getTargetNode()
   const name=node.getName(),trim=Object.hasOwn(trims,name)
   if(channel.getTargetPath()!=='weights'||(!trim&&!['legl','legr','Tailored jacket','Raised collar','Collar braid'].includes(name)))continue
   const tracks=node.getMesh().getExtras().targetNames
   if(trim){
     assert.deepEqual(tracks,trims[name])
     assert(!seams[name])
     seams[name]={}
   }
   const s=channel.getSampler(),times=s.getInput().getArray(),data=s.getOutput().getArray()
   assert.equal(s.getInterpolation(),'LINEAR')
   assert.equal(data.length,times.length*tracks.length)
   for(const [k,track] of tracks.entries()){
     const pose=clip.cloth[track]
     const lap=track==='Hip l'||track==='Hip r'
     assert(pose&&(trim||!counts[track])&&pose.vertices>=250)
     if(lap)assert((trim||name==='Tailored jacket')&&pose.liftMM>100&&pose.liftMM<220)
     else if(track.startsWith('Seat '))assert(name==='leg'+track.at(-1)&&pose.liftMM>15&&pose.liftMM<60)
     else assert(pose.liftMM>1&&pose.liftMM<20)
     assert.equal(pose.values.length,times.length)
     let error=0,peakVelocity=0
     for(let f=0;f<times.length;f++){
        const i=f*tracks.length+k
        assert(Math.abs(times[f]-f/clip.fps)<.00001)
        error=Math.max(error,Math.abs(pose.values[f]-data[i]))
        if(f)peakVelocity=Math.max(peakVelocity,Math.abs(data[i]-data[i-tracks.length]))
     }
     assert(error<.000025&&peakVelocity<.5&&Math.abs(data[k]-data[data.length-tracks.length+k])<.00001,track+' envelope '+error+' '+peakVelocity)
     if(trim){seams[name][track]={samples:times.length,maxWeightError:error};continue}
     counts[track]={vertices:pose.vertices,shiftMM:pose.liftMM,samples:times.length,min:pose.min,max:pose.max,maxWeightError:error,peakPerFrame:peakVelocity}
   }
 }
 assert.deepEqual(Object.keys(counts).sort(),['Collar indigo','Collar linen','Elbow l','Elbow r','Hip l','Hip r','Knee l','Knee r','Seat l','Seat r','Shoulder l','Shoulder r'])
 assert.deepEqual(Object.keys(seams).sort(),Object.keys(trims).sort())
 return {shapes:counts,attached:seams}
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
 const asset=join(stepDir(j,'skin'),'world.glb')
 const cloth=checkCreases((await makeIO().read(asset)).getRoot(),clip)
 const {measureGarment,requireGarment}=await import('./garment.mjs')
 const garment=await measureGarment(asset,clip,clip.fps*2,{file:join(stepDir(j,'geometry'),'world.glb'),floor:c.geometry.floor,sit,rise})
 json(join(d,'garment.json'),garment)
 requireGarment(garment)
 await blender(d,'fitting',{lap:{sit,rise,cup:[tea.reach[0],tea.release[1]]},performer:stepDir(j,'performer'),interval:[Math.floor(tea.reach[0]*f),Math.ceil(tea.release[1]*f)+1],held:[Math.ceil(tea.raise[0]*f),Math.floor(tea.land[1]*f)+1]})
 return {clock:route,shots:timeline.map(x=>[x.id,x.to-x.from]),hits:points.length,sound:heard,cloth,garment,fitting:obj(join(d,'fitting.json'))}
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
  for(let n=0;n<=1025;n++){
    const v=randomBytes(n),s=pageText(v)
    assert.equal(JSON.stringify(s),'"'+s+'"')
    assert(!/[<"\\\u0000-\u001f\u061c]/.test(s))
    assert.equal(Buffer.byteLength(s),Math.ceil(n/5)*6+6)
    assert(v.equals(pageBytes(JSON.parse(Buffer.from(JSON.stringify(s)).toString()))))
  }
  const empty=pageText(Buffer.alloc(0)),one=pageText(Buffer.alloc(1)),word=pageText(Buffer.alloc(5))
  const malformed=['~~~','%','!!!!!!','!F年!',empty+' ',word.slice(0,-1),word+'!',
     ...['<','\\','"','年','\u061c','\u00ad','\u07ff','\n'].flatMap(x=>[word.slice(0,6)+x+word.slice(7),word.slice(0,-1)+x]),
     word.slice(0,6)+'\u07f2'.repeat(3),one.slice(0,-1)+'!']
  for(const v of malformed)assert.throws(()=>pageBytes(v))
  const limit=Buffer.alloc(5,255)
  assert(limit.equals(pageBytes(pageText(limit))))
  // Exhaust all codes at both an even and an odd string offset.
  const table=Buffer.alloc(10322*5)
  for(let n=0;n<10322;n++)table.writeUIntLE(n*(1+10322)+10321,5*n,5)
  assert(table.equals(pageBytes(pageText(table))))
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
  function payload(table,layout={}){
    const spec=JSON.stringify({asset:{version:'2.0'},bufferViews:table,buffers:[{byteLength:length}],...layout})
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
  // A mock stream with an image, sparse index and value blocks and an
  // animation accessor. The two inactive views must remain untouched.
  const dataViews=views.map((v,i)=>[0,1,2,3,4].includes(i)?{buffer:0,byteOffset:v.byteOffset,byteLength:v.byteLength}:v)
  const info={accessors:[{bufferView:0,componentType:5126,sparse:{indices:{bufferView:1,componentType:5123},values:{bufferView:2}}},
    {bufferView:3,componentType:5126},{bufferView:4,componentType:5126},{bufferView:4,componentType:5123}],images:[{bufferView:3}]}
  const item=payload(dataViews,info),laned=lanes(Buffer.from(item.b))
  for(const i of [0,1,2,3,4]){
    const v=dataViews[i],a=item.bin+v.byteOffset,b=a+v.byteLength
    assert(item.b.subarray(a,b).equals(laned.subarray(a,b))===(i>=3))
  }
  assert(item.b.equals(lanes(laned,true)))
  const volume=randomBytes(16*71*5)
  for(let i=71;i<71*5;i++)volume.copy(volume,i*16+12,(i%71)*16+12,(i%71)*16+16)
  const tiled=lightingLanes(volume,5)
  assert(volume.equals(lightingLanes(tiled,5,true)))
  assert.throws(()=>lightingLanes(tiled.subarray(1),5,true),/invalid light grid/)
  assert.throws(()=>lightingLanes(volume,0),/invalid light frame count/)
  volume[16*72+13]^=1
  assert.throws(()=>lightingLanes(volume,5),/sky visibility/)
  return {binaryLengths:1026,rejected:malformed.length,interleavedViews:views.length,layoutErrorsBlocked:2,sparseSpans:5,bytes:b.length,illuminationFaults:3}
}
// Compare the committed page payload with the locked source, in the same
// browser process. Read back only integer pixel differences and ink counts.
async function fontRegression(j,d,index,c){
 const {runtime}=await import('./job.mjs')
 const {launch}=await import('./browser.mjs')
 const {typeface}=await import('./audit.mjs')
 const {lettering}=await import('./lettering.mjs')
 const bytes=fs.readFileSync(join(runtime,typeface().file))
 const installed=j.data.steps['web-world'].report.font
 const html=read(index),mark='"font":"%',start=html.indexOf(mark)+mark.length-1
 assert(start>=mark.length-1&&start<html.indexOf('</script>',start),'missing in-page font')
 const embedded=Buffer.from(pageBytes(html.slice(start,html.indexOf('"',start))))
 assert.equal(hash(embedded),installed.sha256||installed.sourceID)
 assert.equal(embedded.length,installed.bytes)
 const damaged=Buffer.from(bytes);damaged[192]^=1
 assert.throws(()=>lettering(damaged,'x'),/pinned/)
 assert(lettering(bytes,'test',{full:true}).bytes.equals(bytes))
 const story=read(join(j.project,'story.json'))
 const selectors=[c.style+'.ts','play.ts','player.html']
 const corpus=selectors.map(f=>read(join(kit,'view',f))).join('\n')+JSON.stringify(c)+story
 const chars=[...new Set(corpus)].filter(s=>s.codePointAt(0)>31&&!/\s/.test(s)).slice(0,4096).join('')
 const sample=[...new Set([c.title,c.subtitle,...(c.interaction||[])].join(''))].slice(0,32).join('')
 return launch(mkdir(join(d,'lettering')),async browser=>{
   const page=await browser.newPage({serviceWorkers:'block',offline:true})
   const failures=[]
   page.on('console',e=>{if(['warning','error'].includes(e.type()))failures.push(e.text().slice(0,149))})
   page.on('pageerror',e=>failures.push(String(e).slice(0,149)))
   const samples=await page.evaluate(async({a,b,chars,headline})=>{
     const load=async(name,bin)=>{
       const font=new FontFace(name,Uint8Array.from(atob(bin),c=>c.charCodeAt(0)).buffer)
       document.fonts.add(await font.load())
     }
     await load('SourceTest',a)
     await load('MappedTest',b)
     await document.fonts.ready
     const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true})
     document.documentElement.lang='zh-CN'
     let sample=[]
     for(const [s,sz,style] of [[chars,18,'normal'],[chars,43,'bold'],[chars,101,'normal'],[headline,218,'bold']]){
       const glyphs=[...s],n=12,p=Math.round(sz*1.47),w=n*p,h=p*5
       canvas.width=w;canvas.height=h
       const draw=(key,cp)=>{
          c.clearRect(0,0,w,h)
          c.fillStyle='#453024';c.textAlign='center';c.textBaseline='middle'
          c.font=style+' '+sz+'px '+key
          cp.forEach((u,i)=>c.fillText(u,(i%n+.5)*p,(Math.floor(i/n)+.5)*p))
          return c.getImageData(0,0,w,h).data
       }
       let mismatched=0,diff=0,ink=0,which=new Set()
       for(let i=0;i<glyphs.length;i+=n*5){
         const part=glyphs.slice(i,i+n*5),a=draw('SourceTest',part),b=draw('MappedTest',part)
         for(let v=3;v<a.length;v+=4){
            if(a[v])ink++
            if(a[v]!==b[v]){
               mismatched++;diff=Math.max(diff,Math.abs(a[v]-b[v]))
               which.add(part[Math.floor(v/4%w/p)+Math.floor(v/4/w/p)*n])
            }
         }
       }
       sample.push({glyphs:glyphs.length,sz,style,mismatched,diff,ink,which:[...which].join('')})
     }
     return sample
   },{a:bytes.toString('base64'),b:embedded.toString('base64'),chars,headline:sample})
   assert.deepEqual(failures,[],'font load diagnostics')
   assert(samples.every((v,i)=>!v.mismatched&&(!v.glyphs||v.ink>0||i===3)),'changed typography '+JSON.stringify(samples))
   return {embedded:installed,samples,alteredSourceRefused:true,fullFontIdentity:true}
 })
}
async function imageRegressions(c){
 const {wallSpec,wallDelta}=await import('./review.mjs')
 // Synthetic unit cases. An uninterrupted edge is not a single-pixel flash.
 const {isolatedChroma}=await import('./movie.mjs')
 for(const stride of [3,4]){
   const make=(spots,base=[164,120,61],pixel=[0,177,125])=>Buffer.from(Array.from({length:25},(_,i)=>
       [...(spots.includes(i)?pixel:base),i*10].slice(0,stride)).flat())
   const observed=isolatedChroma(make([12]),5,5)
   const neutral=make([]),centre=make([12])
   const transient=isolatedChroma(centre,5,5,neutral,neutral).temporal
   assert.equal(transient.brisk,1)
   assert.equal(transient.disjoint,1)
   assert.equal(transient.reversed,1)
   assert.equal(transient.triplet,1)
   assert.equal(transient.peak,228)
   const passing=isolatedChroma(centre,5,5,make([11]),make([13])).temporal
   assert.equal(passing.brisk,1)
   assert.equal(passing.disjoint,0)
   assert.equal(isolatedChroma(centre,5,5,centre,neutral).temporal.brisk,0)
   assert.throws(()=>isolatedChroma(centre,5,5,neutral,neutral.subarray(1)))
   assert.throws(()=>isolatedChroma(centre,5,5,null,neutral))
   assert.equal(observed.count,1)
   assert.equal(observed.strongest,228)
   assert.equal(observed.reversals,1)
   assert.deepEqual(observed.sites,[{x:2,y:2,rgb:[0,177,125],pair:'B-R',gap:228}])
   for(const spots of [[],[0,4,20,24],[11,12],[7,12]])assert.equal(isolatedChroma(make(spots),5,5).count,0)
   const warm=isolatedChroma(make([12],[23,12,7],[231,111,27]),5,5)
   assert.equal(warm.count,1);assert.equal(warm.reversals,0)
   const mixed=isolatedChroma(make([12],[30,80,5],[250,100,0]),5,5)
   assert.equal(mixed.sites[0].pair,'B-R');assert.equal(mixed.strongest,225)
   assert.deepEqual(mixed.example,{x:2,y:2,rgb:[250,100,0],pair:'R-G',gap:200})
 }
 assert.throws(()=>isolatedChroma(Buffer.alloc(12),2,3))
 assert.throws(()=>isolatedChroma(Buffer.alloc(12),0,3))
 const {verifyConfig}=await import('./project.mjs')
 const bad=['','1,2,3','1,2,3,1,1','1,2,3,1,2,3,4','2.1,-.1,0,.46','a,0,0,1','1,2,3,','0,1,2,35.1','3,2,1,Infinity']
 for(const v of bad)assert.throws(()=>wallSpec(v))
 assert.deepEqual(wallSpec('1,2,-3,.47,35'),{centre:[1,2,-3],ranges:[.47,35]})
 assert.equal(wallSpec(undefined),undefined)
 const a=Buffer.from([9,9,9,255,0,0,0,255,3,9,12,255,200,25,31,255])
 const b=Buffer.from([9,10,9,0,2,5,2,255,9,9,12,255,184,25,31,255])
 const peak=Buffer.alloc(12);peak[1]=4
 const summary=wallDelta(a,b,peak)
 assert.deepEqual(summary,{sum:32,sq:326,max:16,ge2:3,gt5:2,gt15:1})
 assert.deepEqual([...peak],[0,4,0,2,5,2,6,0,0,16,0,0])
 assert.throws(()=>wallDelta(a,b.slice(0,8),peak))
 assert.throws(()=>wallDelta(a,b,Buffer.alloc(8)))
 const probe={id:'post',camera:c.cameras.hero,time:1,hour:16,roi:[0,0,1920,1080],min:0,max:1}
 const copy=windPairs=>verifyConfig({...c,reviewDefaults:{windPairs}})
 copy([probe])
 const invalid=[[probe,probe],...[{id:'../bad'},{max:-1},{min:.2,max:.1},{roi:[-1,1,3,2]},{roi:[1,0,1920,20]},{hour:24},{time:-1},{camera:null}].map(delta=>[{...probe,...delta}])]
 for(const f of invalid)assert.throws(()=>copy(f))
 return {valid:2,chromaFixtures:{channels:[3,4],isolated:true,ordinaryEdge:true,border:true,shapeRefusals:2,temporal:{single:true,stationary:true,translated:true,invalidNeighbours:2}},wallRefusals:bad.length,bufferRefusals:2,windRefusals:invalid.length,summary}
}
// Synthetic callback schedules exercise timing arithmetic only. The
// machine, canvas, focus, route length and actual workload are checked
// separately by benchmark(). Never mix these cases with measured rows.
export async function checkCadence(){
 const {cadence,stableLite}=await import('./benchmark.mjs')
 const make=times=>times.map((t,i)=>{
   const row=Array(22).fill(0)
   row[0]=t/1e6;row[1]=(t-(times[i-1]??0))/1e3;row[2]=i/times.length
   row[9]=row[0];row[14]=1;row[16]=2;row[18]=4;row[20]=8
   return row
 })
 const onTime=Array.from({length:180},(_,i)=>Math.round((i+1)*1e6/60))
 const sixty=cadence(make(onTime))
 assert.equal(sixty.minimum,60,'both ends of an exact second')
 assert.deepEqual(sixty.stages.map(s=>s.draws),[1,2,4,8])
 const good={fps:60,p95:16.7,cadence:sixty,over50ms:0}
 assert(stableLite(good))
 for(const gap of [{fps:59.99},{p95:16.8},{over50ms:1},{cadence:{minimum:59}}]){
   assert(!stableLite({...good,...gap}),'every limit must hold independently')
 }
 // A gap spanning a whole-second bucket boundary can evade fixed bins.
 const dropped=Array.from({length:270},(_,i)=>(i+1)*1e4)
   .filter(t=>t<=780000||t>1220000)
 const burst=cadence(make(dropped))
 assert.equal(burst.minimum,56)
 assert.equal(burst.maxInsideMs,10)
 assert.equal(burst.replayIntervalMs,450)
 assert.equal(burst.overlapMs,440)
 assert(burst.spansEnd)
 assert.equal(burst.over20,1)
 assert.equal(burst.consecutiveOver20,1)
 assert.equal(burst.burstMs,450)
 assert.equal(cadence(make([20000,2000000])).minimum,0)
 assert.throws(()=>cadence(make([210000,210000,1200000])),/nonmonotone/)
 assert.throws(()=>cadence(make([12000,999999])),/full second/)
 // Cross-check a second implementation with one-microsecond boundaries.
 const mixed=onTime.filter((_,i)=>i%13!==7&&i!==114&&i!==129).map((t,i)=>t+i%3-1)
 const candidates=[0,...mixed].filter(t=>t+1e6<=mixed.at(-1))
 const exhaustive=Math.min(...candidates.map(t=>mixed.filter(v=>t<v&&v<=t+1e6).length))
 assert.equal(cadence(make(mixed)).minimum,exhaustive)
 // A traced callback can overlap more than one event, including a
 // background sweep nested under a main-thread collection. Do not add them.
 const {describeFrames}=await import('./profiling.mjs')
 const intervals=[[.010,10,.01],[.080,70,.02],[.096,16,.03]]
 const event=(name,at,ms=0,tid=1,pid=2)=>({name,ts:(at+1000)*1000,dur:ms*1000,tid,pid})
 const clock={before:0,after:100,zero:0}
 const trace=[event('world-scan-begin',0),event('MajorGC',4,53),
    event('MinorGC',23,4),event('MajorGC',10,69,2),event('MajorGC',10,68,1,3),
    event('V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP',11,62,2),event('world-scan-end',100)]
 const sample=describeFrames(intervals,trace,clock)
 assert(sample.aligned&&sample.timeline.length===4)
 assert.deepEqual(sample.detail.map(r=>r.longestGCOverlapMs),[47,0,6])
 assert.equal(sample.detail[0].collection,'MajorGC')
 const drift=describeFrames(intervals,trace,{...clock,after:97})
 assert(!drift.aligned&&drift.detail.every(v=>v.longestGCOverlapMs===null))
 assert(!describeFrames(intervals,[],clock).aligned)
 return {fixture:true,traceOverlap:sample.detail[0].longestGCOverlapMs,uniform:sixty.minimum,variable:exhaustive,acrossBoundary:burst.minimum}
}
// Installed in a separate offline test page only. Hash the supplied byte
// range passed to WebGL (before the caller can reuse its staging area).
// Does not include image/canvas objects, GPU-only attachments or uniforms.
function observeUploads(legacy){
 const transfer=ArrayBuffer.prototype.transfer
 let calls=0,bytes=0
 if(legacy)Object.defineProperty(ArrayBuffer.prototype,'transfer',{value:undefined,configurable:true})
 else if(transfer)ArrayBuffer.prototype.transfer=function(...args){
    const size=this.byteLength,result=Reflect.apply(transfer,this,args)
    if(args[0]===0){calls++;bytes+=size}
    return result
 }
 const pending=[]
 async function mark(header,data){
   const digest=await crypto.subtle.digest('SHA-256',data)
   return header+':'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
 }
 const gl=WebGL2RenderingContext.prototype
 for(const [name,k] of [['bufferData',1],['bufferSubData',2],['texImage2D',8],['texSubImage2D',8],['texImage3D',9],['texSubImage3D',10]]){
    const send=gl[name]
    gl[name]=function(...args){
       const src=args[k]
       if(src instanceof ArrayBuffer||ArrayBuffer.isView(src)){
          const view=src instanceof ArrayBuffer?new Uint8Array(src):src
          const scale=view.BYTES_PER_ELEMENT||1,at=name==='bufferData'?3:k+1
          const offset=scale*(args[at]||0)
          const count=name.startsWith('buffer')?args[at+1]:0
          const length=count?scale*count:view.byteLength-offset
          const data=new Uint8Array(view.buffer,view.byteOffset+offset,length)
          const key=[name,...args.slice(0,k),src.constructor.name,data.length].join('/')
          pending.push(mark(key,data))
       }
       return Reflect.apply(send,this,args)
    }
 }
 window.__uploads=async()=>({calls,bytes,records:await Promise.all(pending.splice(0))})
}
// Initial asynchronous decodes may finish in a different order. The
// multiplicity and content of every upload must still be identical.
// Keep the original order digest as well and enforce it for each shot.
function uploadStamp({calls,bytes,records}){
 const ordered=hash(JSON.stringify(records))
 const content=hash(JSON.stringify(records.slice().sort()))
 return {calls,bytes,count:records.length,ordered,content}
}
function checkStamp(a,b,initial){
 assert.equal(a.count,b.count,'different upload count')
 assert.equal(a.content,b.content,'different GPU input')
 if(!initial)assert.equal(a.ordered,b.ordered,'different animation submission order')
}
function checkReadback(change){
 assert.equal(change.pixels,1920*1080,'canvas dimensions')
 assert(change.max<=2&&change.mae<=.0001&&change.channelShareOver2===0,'RGB delta above the regression limits')
}
export async function checkBufferLifetime(index,workspace){
 const {driver,snap,launch,pixels}=await import('./browser.mjs')
 const subject=sha(index),started=now(),runs=[],shots=[]
 const testCases=[[1.72,12],[6.3,20.5],[10.4,16.75],[13.4,12],[16.47,20.5]]
 const labels=['detached','automatic','ordinary-repeat','release-repeat']
 for(const [idx,legacy] of [false,true,true,false].entries()){
   const d=mkdir(join(workspace,labels[idx]))
   const result=await launch(d,browser=>{
     const proxy={
       version:()=>browser.version(),
       async newContext(options){
         const context=await browser.newContext(options)
         await context.addInitScript(observeUploads,legacy)
         return context
       }
     }
     return driver(proxy,index,async(p,m)=>{
        const hasTransfer=await p.evaluate(()=>typeof ArrayBuffer.prototype.transfer==='function')
        assert.equal(hasTransfer,!legacy)
        const stamp=async()=>uploadStamp(await p.evaluate(()=>window.__uploads()))
        const initial=await stamp(),frames=[]
        assert(initial.count>0)
        assert(legacy?initial.calls===0&&initial.bytes===0:initial.calls>0&&initial.bytes>0)
        for(const [i,[time,hour]] of testCases.entries()){
           const file=join(d,i+'.png')
           const v=await snap(p,file,{time,tour:time,hour,quality:'high',locked:true,manual:true,active:true,width:1920,height:1080})
           assert.equal(v.quality,'high');assert.deepEqual(v.canvas,[1920,1080])
           frames.push({uploads:await stamp(),sim:v.sim,cam:v.cam,hour:v.hour,calls:v.calls,triangles:v.triangles,sha256:sha(file)})
        }
        return {started:m.at,offline:m.offline,browser:m.version,gpu:m.initial.gpu,hasTransfer,initial,frames}
     })
   })
   assert(result.offline)
   runs.push(result)
   assert.equal(sha(index),subject)
 }

 const reference=runs[0],negative={}
 const sample={calls:0,bytes:0,records:['a','b']},good=uploadStamp(sample)
 for(const [k,fn] of Object.entries({
   changedPayload:()=>checkStamp(good,uploadStamp({...sample,records:['a','c']}),true),
   reversedFrame:()=>checkStamp(good,uploadStamp({...sample,records:['b','a']}),false),
   singleChannel:()=>checkReadback({pixels:2073600,mae:3/6220800,max:3,channelShareOver2:1/6220800}),
   broadDrift:()=>checkReadback({pixels:2073600,mae:1/1000,max:1,channelShareOver2:0})
 })){assert.throws(fn,assert.AssertionError);negative[k]=true}
 for(const other of runs.slice(1)){
    assert.equal(reference.gpu,other.gpu);assert.equal(reference.browser,other.browser)
    checkStamp(reference.initial,other.initial,true)
 }
 for(const [i,[time,hour]] of testCases.entries()){
    const {uploads,sha256,...state}=reference.frames[i]
    assert(uploads.count>0,'empty upload record')
    for(const run of runs.slice(1)){
       const {uploads:next,sha256:pic,...other}=run.frames[i]
       assert.deepEqual(state,other)
       checkStamp(uploads,next,false)
    }
    const pair=(a,b)=>pixels(join(workspace,labels[a],i+'.png'),join(workspace,labels[b],i+'.png'))
    const change=pair(0,1),within=[pair(0,3),pair(1,2)],cross=[pair(0,2),pair(3,1),pair(3,2)]
    shots.push({time,hour,change,within,cross})
    for(const diff of [change,...within,...cross])checkReadback(diff)
 }
 return {web:subject,started,ended:now(),runs:runs.slice(0,2),repeat:runs.slice(2),shots,negative,method:'Four fresh offline launches in ABBA order, B without ArrayBuffer.transfer. Same high quality 1920 x 1080 views. Exact SHA-256 of selected WebGL array uploads including multiplicities, also submission order after initialization. Excludes image sources and uniforms. Six RGB comparisons per shot, including two same-mode controls. Retain observed differences. Max 2 levels, mean <= 0.0001 levels across RGB channels.'}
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
   assert.deepEqual(report.joints.raw.brackets,report.joints.runtime.brackets)
   assert.deepEqual(report.joints.raw.drainage,report.joints.runtime.drainage)
   assert.deepEqual(report.joints.raw.litter,report.joints.runtime.litter)
   assert.deepEqual(report.joints.raw.columns,report.joints.runtime.columns)
   assert.deepEqual(report.joints.raw.books,report.joints.runtime.books)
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
   report.cadence=await checkCadence()
   report.transport=payloadTests()
   if(c.style==='quay'&&j.data.createdWith?.style==='quay'){
     report.bufferLifetime=await checkBufferLifetime(index,mkdir(join(d,'lifetime')))
   }
   report.imaging=await imageRegressions(c)
   report.typography=await fontRegression(j,d,index,c)
   if(c.style==='relay'){
     report.deny=safeguards(j,d)
     report.archive=await mockArchive(j,mkdir(join(d,'local-remote')),c)
   }
   if(c.cast){
      report.actorFrame=await frameFaults(j)
      report.actorSurface=await surfaceFaults(j)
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
