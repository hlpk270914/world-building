import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'
import path from 'node:path'
import {join,read,obj,sha,hash,sig,rel,exists,json,write,copy,workspace,claim,checkpoint,stepDir,executable,command,toolEnvironment,logged,stage,kit,now} from './job.mjs'
import {events,soundtrack,rate} from '../view/foley.mjs'
import {launch,driver,snap,pixels} from './browser.mjs'
import {getProject} from './project.mjs'
import {build} from './build.mjs'
const frame=(d,i)=>join(d,'f'+String(i).padStart(6,'0')+'.png')
const code=()=>[sha(join(kit,'lib/movie.mjs')),sha(join(kit,'view/foley.mjs')),sha(join(kit,'tools.lock.json'))]
export function projectPose(c,t){
 const hour=c.clock.startHour+(c.clock.lock?0:t*c.clock.multiplier*24/c.clock.secondsPerDay)
 return {width:c.output.width,height:c.output.height,quality:'high',hour,locked:true,time:t,tour:t,active:true}
}
// Chromium emits lossless canvas PNGs. Repack RGB only when the
// alpha plane is redundant. Never substitute a larger or different image.
// Locate isolated colour excursions on the original frame before any
// chroma subsampling. Never replace a pixel or infer quality from a count.
// Four direct neighbours, three channel pairs. Ignore the one-pixel border.
export function isolatedChroma(raw,width,height,prev=null,next=null){
 assert(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0,'image extent')
 const channels=raw.length/(width*height)
 assert((channels===3||channels===4)&&raw instanceof Uint8Array,'expected packed RGB or RGBA')
 if(prev!==null||next!==null)assert(prev instanceof Uint8Array&&next instanceof Uint8Array&&prev.length===raw.length&&next.length===raw.length,'invalid temporal neighbours')
 let brisk=0,reversed=0,triplet=0,disjoint=0,peak=0,sample=null
 let count=0,strongest=0,sites=[],reversals=0,example=null
 const stride=width*channels
 for(let y=1;y<height-1;y++){
  let j=y*stride+channels
  for(let x=1;x<width-1;x++,j+=channels){
   const r=raw[j],g=raw[j+1],b=raw[j+2]
   if(Math.max(r,g,b)-Math.min(r,g,b)<88)continue
   let gap=0,pair=0,reverseGap=0,reversePair=0
   for(let k=0;k<3;k++){
    const u=j+k,v=j+(k+1)%3
    const center=raw[u]-raw[v]
    if(Math.abs(center)<88)continue
    const l=raw[u-channels]-raw[v-channels],a=raw[u+channels]-raw[v+channels]
    const t=raw[u-stride]-raw[v-stride],d=raw[u+stride]-raw[v+stride]
    const diff=Math.max(center-Math.max(l,a,t,d),Math.min(l,a,t,d)-center)
    if(diff>gap){gap=diff;pair=k}
    if(diff>=128&&diff>reverseGap&&((center<0&&Math.min(l,a,t,d)>0)||(center>0&&Math.max(l,a,t,d)<0))){
     reverseGap=diff;reversePair=k
    }
   }
   if(gap<128)continue
   count++
   if(prev&&next){
      const p=j+pair,t=j+(pair+1)%3
      const side=raw[p]-raw[t],a=prev[p]-prev[t],b=next[p]-next[t]
      const dist=Math.max(Math.min(a,b)-side,side-Math.max(a,b))
      if(dist>=128){
         brisk++
         if((side<0&&Math.min(a,b)>0)||(side>0&&Math.max(a,b)<0))reversed++
         if(Math.abs(a-b)<=36)triplet++
         let value=dist
         for(let buf of [prev,next])for(let dx of [-channels,0,channels])for(let dy of [-stride,0,stride]){
           const k=dx+dy
           value=Math.min(value,Math.abs(side-(buf[p+k]-buf[t+k])))
         }
         if(value>=88)disjoint++
         if(value>peak){
           peak=value
           sample={x,y,pair:['R-G','G-B','B-R'][pair],before:a,centre:side,after:b,minNeighbourGap:value}
         }
      }
   }
   if(reverseGap){
     reversals++
     if(!example||reverseGap>example.gap)example={x,y,rgb:[r,g,b],pair:['R-G','G-B','B-R'][reversePair],gap:reverseGap}
   }
   strongest=Math.max(strongest,gap)
   if(sites.length<6||gap>sites[sites.length-1].gap){
     sites.push({x,y,rgb:[r,g,b],pair:['R-G','G-B','B-R'][pair],gap})
     sites.sort((a,b)=>b.gap-a.gap)
     if(sites.length>6)sites.pop()
   }
  }
 }
 const spatial={count,strongest,sites,reversals,example}
 if(prev!==null)spatial.temporal={brisk,reversed,triplet,disjoint,peak,sample}
 return spatial
}


// Revisit every flagged interior frame, even on resume. Check the
// strongest spatial channel pair per pixel in a rolling RGB triplet.
// A 3x3 comparison can explain movement by one pixel, not object motion.
// Never filter a frame and never treat zero alarms as visual approval.
async function checkTriplets(d,candidates,width,height,total){
 const loaded=new Map()
 let decoded=0
 async function get(i){
   if(loaded.has(i))return loaded.get(i)
   const {data,info}=await sharp(frame(d,i),{ignoreIcc:true}).removeAlpha().raw().toBuffer({resolveWithObject:true})
   assert(info.width===width&&info.height===height&&info.channels===3,'unexpected frame size')
   loaded.set(i,data);decoded++
   return data
 }
 const result={rule:'For each spatial candidate use its strongest signed channel pair. Brisk = >=128 beyond the same-pixel range of both adjacent frames. Reversed = both adjacent signs opposite. Triplet = adjacent values within 36. Disjoint = gap >=88 to every pixel in both adjacent 3x3 patches. All subsets require brisk. Diagnostic only.',
   interiorFrames:Math.max(0,total-2),checkedFrames:0,checkedSites:0,edgeFrameSites:0,
   brisk:0,reversed:0,triplet:0,disjoint:0,examples:[],affected:[]}
 for(const i of [...candidates.keys()].sort((a,b)=>a-b)){
   if(i===0||i===total-1){result.edgeFrameSites+=candidates.get(i);continue}
   for(const k of loaded.keys())if(k<i-1)loaded.delete(k)
   const before=await get(i-1),centre=await get(i),after=await get(i+1)
   const {count,temporal:v}=isolatedChroma(centre,width,height,before,after)
   assert.equal(count,candidates.get(i),'different spatial mask after PNG readback')
   result.checkedFrames++
   result.checkedSites+=count
   for(const k of ['brisk','reversed','triplet','disjoint'])result[k]+=v[k]
   if(v.brisk){
     result.affected.push({frame:i,brisk:v.brisk,reversed:v.reversed,triplet:v.triplet,disjoint:v.disjoint})
     if(v.sample){
        result.examples.push({frame:i,...v.sample})
        result.examples.sort((a,b)=>b.minNeighbourGap-a.minNeighbourGap)
        if(result.examples.length>24)result.examples.pop()
     }
   }
 }
 result.decodedFrames=decoded
 return result
}

async function inspectFrame(png){
 const {data,info}=await sharp(png,{ignoreIcc:true}).ensureAlpha().raw().toBuffer({resolveWithObject:true})
 return isolatedChroma(data,info.width,info.height)
}

export async function compactPNG(image,observe){
 if(image[24]!==8||image[25]!==6)return image
 const source=()=>sharp(image,{ignoreIcc:true})
 const packed=await source().removeAlpha().png({adaptiveFiltering:true,compressionLevel:3}).toBuffer()
 if(packed.length>=image.length)return image
 const rgba=p=>p.ensureAlpha().raw().toBuffer()
 const raw=await rgba(source())
 if(observe)observe(isolatedChroma(raw,image.readUInt32BE(16),image.readUInt32BE(20)))
 return raw.equals(await rgba(sharp(packed,{ignoreIcc:true})))?packed:image
}
const chunk=24
const pageFile=(d,start)=>join(d,'poses-'+String(start).padStart(6,'0')+'.json')
const pageStart=i=>i-i%chunk
const available=d=>{
 const x=fs.statfsSync(d,{bigint:true})
 return Number(x.bavail*x.bsize)
}
// A long take can carry hundreds of megabytes of per-frame pose data.
// Only rewrite the active page and a small digest table. The precise
// camera, animation state and hash remain individually recoverable.
export function readFrameIndex(d){
 const meta=obj(join(d,'frames.json'))
 if(meta.schema===1)return meta
 assert.equal(meta.schema,2)
 const frames={}
 for(const [base,digest]of Object.entries(meta.pages)){
   const offset=Number(base)
   assert(Number.isSafeInteger(offset)&&offset>=0&&offset<meta.total&&pageStart(offset)===offset)
   const p=pageFile(d,offset)
   assert.equal(sha(p),digest,'damaged pose page '+base)
   Object.assign(frames,obj(p))
 }
 assert.equal(Object.keys(frames).length,meta.ready)
 return {...meta,frames}
}
async function sequence(j,h,d,{frames,width,height,fps,skip=1,interrupt=0,reserveGiB}){
 const c=getProject(j),poses=[],times=[]
 const part=join(d,'frames.json')
 const recipe={index:sha(h),width,height,fps,skip,total:frames}
 const storage={storedBytes:0,canvasBytes:0,smaller:0}
 const state={schema:2,...recipe,chunk,pages:{},ready:0,storage}
 const reserve=reserveGiB??c.output.reserveGiB??0
 assert(Number.isFinite(reserve*2**30)&&Number.isFinite(reserve)&&reserve>=0,'invalid output.reserveGiB')
 let prior,manifestChanged=false
 if(exists(part)){
   if(j.changes.includes(rel(j.dir,part)))manifestChanged=true
   else{
     prior=obj(part)
     assert(prior.schema===1||prior.schema===2&&prior.chunk===chunk,'unknown frame recipe')
     for(const [k,v] of Object.entries(recipe))assert.equal(prior[k],v,'frame recipe mismatch')
   }
 }
 let reused=0,rendered=0,repair=[],info,warned=false
 const badPages=[],batches=[],candidates=new Map()
 const analysis={rule:'absolute centre difference >=88 in the same channel pair, signed gap >=128 beyond the range of all four orthogonal neighbours, excluding image border. Reversal means all four neighbours have the opposite sign in an affected pair. Diagnostic only.',checked:0,frames:0,count:0,reversals:0,peaks:[],firstReversals:[]}
 function accept(i,key){
   const {hour,cam}=key.pose
   poses[i]={hour,cam}
   const v=key.chroma
   assert(v&&Number.isSafeInteger(v.reversals)&&Number.isSafeInteger(v.count),'missing pre-encode analysis')
   analysis.checked++
   if(v.count){
     candidates.set(i,v.count)
     analysis.frames++
     analysis.count+=v.count
     analysis.reversals+=v.reversals
     if(v.reversals){
       analysis.firstReversals.push({frame:i,...v.example})
       if(analysis.firstReversals.length>24){
         analysis.firstReversals.sort((a,b)=>a.frame-b.frame)
         analysis.firstReversals.pop()
       }
     }
     analysis.peaks.push({frame:i,...v.sites[0]})
     analysis.peaks.sort((a,b)=>b.gap-a.gap||a.frame-b.frame)
     if(analysis.peaks.length>24)analysis.peaks.pop()
   }
   storage.storedBytes+=key.bytes
   storage.canvasBytes+=key.sourceBytes
   if(key.bytes<key.sourceBytes)storage.smaller++
   state.ready++
 }
 for(let start=0;start<frames;start+=chunk){
   const p=pageFile(d,start),digest=prior?.pages?.[start]
   const valid=digest&&exists(p)&&sha(p)===digest
   if(digest&&!valid)badPages.push(start)
   if(valid)state.pages[start]=digest
   const data=valid?obj(p):prior?.schema===1?prior.frames:{}
   const keep={},missing=[]
   for(let i=start;i<Math.min(frames,start+chunk);i++){
     const f=frame(d,i),key=data[i]
     if(key&&exists(f)&&sha(f)===key.hash){
       const bytes=fs.statSync(f).size
       keep[i]={...key,bytes,sourceBytes:key.sourceBytes??bytes,chroma:key.chroma??await inspectFrame(f)}
       accept(i,keep[i]);reused++
     }else{
       missing.push(i)
       if(key||digest&&!valid||manifestChanged&&exists(f))repair.push(i)
     }
   }
   if(missing.length)batches.push({start,keep,missing})
   // The summary can be read after any completed batch, including an
   // interruption midway through repairs of several disjoint pages.
   if(Object.keys(keep).length&&(!valid||Object.keys(data).length!==Object.keys(keep).length)){
     write(p,JSON.stringify(keep));state.pages[start]=sha(p)
   }else if(!Object.keys(keep).length)delete state.pages[start]
 }
 function saveBatch(start,keep){
   const file=pageFile(d,start)
   write(file,JSON.stringify(keep))
   state.pages[start]=sha(file)
   json(part,state)
   const remaining=frames-state.ready,free=available(d)
   const estimate=state.ready?Math.ceil(remaining*storage.storedBytes/state.ready):null
   if(!warned&&estimate!=null&&free<estimate+reserve*2**30){
     warned=true
     console.warn('Current mean PNG size projects '+estimate+' more bytes for frames alone. Free '+free+'.')
   }
   console.log('frames '+state.ready+'/'+frames+' · stored '+storage.storedBytes+' B · free '+free+' B')
 }
 if(batches.length)await launch(d,browser=>driver(browser,h,async (p,meta)=>{
   info=meta
   for(const {start,keep,missing} of batches){
     let pending
     // At most one outstanding repack while the next frame is captured.
     const commit=async()=>{
       const {i,pose,sourceBytes,packed,chroma,error}=await pending
       pending=null
       if(error)throw error
       if(available(d)<packed.length+Math.ceil(reserve*2**30))
         throw Error('Insufficient space for frame '+i+' with frame reserve GiB='+reserve+'. Keep the checkpoint and resume.')
       write(frame(d,i),packed)
       const key={hash:hash(packed),bytes:packed.length,sourceBytes,pose,chroma}
       keep[i]=key;accept(i,key);rendered++
     }
     try{
       for(const i of missing){
         const t=i*skip/fps,begin=performance.now()
         const response=await p.evaluate(o=>{
           const a=window.__world,s=a.set(o)
           if(window.__failure)throw Error(window.__failure)
           return {pose:{hour:s.hour,cam:s.cam,sim:s.sim,photo:s.photo,style:s.style},b64:a.capture(false)}
         },{...projectPose(c,t),width,height})
         const image=Buffer.from(response.b64,'base64')
         assert.equal(image.readUInt32BE(16),width)
         assert.equal(image.readUInt32BE(20),height)
         times.push(performance.now()-begin)
         if(pending)await commit()
         const sourceBytes=image.length,pose=response.pose
         let chroma
         pending=compactPNG(image,v=>{chroma=v})
             .then(async packed=>({i,pose,sourceBytes,packed,chroma:chroma??await inspectFrame(packed)}))
             .catch(error=>({error}))
         if(interrupt&&rendered+1===interrupt){
           await commit()
           throw Error('requested interruption with verified frame ledger')
         }
       }
       if(pending)await commit()
     }finally{
       saveBatch(start,keep)
     }
   }
 }))
 assert.equal(state.ready,frames)
 // Before encoding, reject any stale writes or changes to a resumed frame.
 for(let start=0;start<frames;start+=chunk){
   const p=pageFile(d,start)
   assert.equal(sha(p),state.pages[start])
   const page=obj(p)
   for(let i=start;i<Math.min(frames,start+chunk);i++)assert.equal(sha(frame(d,i)),page[i].hash,'changed frame '+i)
 }
 json(part,state)
 assert.equal(analysis.checked,frames)
 analysis.temporal=await checkTriplets(d,candidates,width,height,frames)
 assert.equal(analysis.temporal.checkedSites+analysis.temporal.edgeFrameSites,analysis.count)
 analysis.firstReversals.sort((a,b)=>a.frame-b.frame)
 return {poses,times,rendered,reused,repair,info,storage,analysis,badPages,manifestChanged,frameHash:sig(state.pages)}
}
export function probe(f,expected={}){
 const info=JSON.parse(command(executable('ffprobe'),['-v','error','-count_frames','-show_streams','-show_format','-of','json',f]))
 const video=info.streams.find(s=>s.codec_type==='video'),audio=info.streams.find(s=>s.codec_type==='audio')
 assert.equal(video.codec_name,'h264')
 assert.equal(video.pix_fmt,'yuv420p')
 assert.equal(video.color_space,'bt709')
 assert.equal(audio.codec_name,'aac')
 assert.equal(+audio.sample_rate,rate)
 assert.equal(audio.channels,2)
 const duration=+video.duration,fps=video.avg_frame_rate.split('/').map(Number).reduce((a,b)=>a/b)
 if(expected.width)assert.equal(video.width,expected.width)
 if(expected.height)assert.equal(video.height,expected.height)
 if(expected.fps)assert.equal(fps,expected.fps)
 if(expected.frames)assert.equal(+video.nb_read_frames,expected.frames)
 assert(Math.abs(duration-audio.duration)<.036&&Math.abs(duration*fps-video.nb_read_frames)<.02,'A/V duration mismatch')
 assert(Math.abs(+video.start_time- +audio.start_time)<.036,'A/V start mismatch')
 return {video:video.codec_name,w:video.width,h:video.height,pixFmt:video.pix_fmt,space:video.color_space,audio:audio.codec_name,rate:+audio.sample_rate,
   channels:+audio.channels,videoStart:+video.start_time,audioStart:+audio.start_time,videoSeconds:duration,audioSeconds:+audio.duration,
   fps,frames:+video.nb_read_frames,bytes:fs.statSync(f).size}
}
export async function decode(f,dir,full=true){
 if(full)await logged(executable('ffmpeg'),['-hide_banner','-xerror','-i',f,'-map','0:v:0','-map','0:a:0','-c:v','rawvideo','-c:a','pcm_s16le','-f','null','-'],join(dir,'decode.log'),toolEnvironment(join(dir,'temp')))
}
export function extract(f,t,file){
 command(executable('ffmpeg'),['-hide_banner','-v','error','-y','-ss',String(t),'-i',f,'-map','0:v:0','-frames:v','1','-vf','scale=in_color_matrix=bt709:out_range=full','-update','1',file])
 assert(exists(file),'video frame unavailable')
 return file
}
export async function movie(j,h,options={}){
 const c=getProject(j),{width,height,fps,seconds}=c.output
 const preview=options.preview===true,skip=preview?3:1
 const length=options.seconds?Math.min(+options.seconds,seconds):seconds
 const count=Math.round(length*fps/skip)
 assert(count>0&&count<=seconds*fps&&Number.isInteger(fps/skip))
 const w=preview?960:width,ht=preview?540:height,fr=fps/skip
 const image=sha(h),name=preview?'animatic':count===seconds*fps?'movie':'sample-movie'
 const inputs={image,count,w,ht,fr,code:code(),packages:sha(join(kit,'package-lock.json')),quality:'high',codec:'libx264 CRF15 medium + native AAC 192k'}
 const digest=sig({image,count,w,ht,fr,frameAPI:projectPose.toString()})
 const result=await stage(j,name,inputs,async run=>{
   const start=performance.now()
   j.data.frameLedgers??={}
   const prev=j.data.frameLedgers[digest]
   const d=prev?j.at(prev):workspace(j,'frames')
   claim(j,d);j.data.frameLedgers[digest]=rel(j.dir,d);j.save()
   const interrupt=Number(options['interrupt-after']||0)
   const seq=await sequence(j,h,d,{frames:count,width:w,height:ht,fps,skip,interrupt,reserveGiB:options['reserve-gib']!=null?Number(options['reserve-gib']):undefined})
   const ch=stepDir(j,'scene')
   const motion=c.cast?obj(join(stepDir(j,'performer'),'motion.json')):null
   const story=obj(join(j.project,'story.json'))
   const audio=soundtrack({...c,output:{...c.output,fps:fr}},motion,story,seq.poses,count/fr)
   assert(audio.peak>0&&audio.peak<1&&Number.isFinite(audio.rms))
   const track=write(join(run,'air.pcm'),Buffer.from(audio.pcm.buffer))
   const f=join(run,'tour.mp4'),args=['-hide_banner','-y','-v','warning','-framerate',String(fr),'-start_number','0','-i',join(d,'f%06d.png'),
    '-f','s16le','-ar',String(rate),'-ac','2','-i',track,'-map','0:v:0','-map','1:a:0','-map_metadata','-1',
    '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-preset','medium','-crf','15','-pix_fmt','yuv420p','-g',String(fr*2),'-threads','8','-c:a','aac','-b:a','192k','-t',String(count/fr),'-movflags','+faststart',f]
   await logged(executable('ffmpeg'),args,join(run,'encode.log'),toolEnvironment(join(run,'temp')))
   const media=probe(f,{width:w,height:ht,fps:fr,frames:count})
   await decode(f,run)
   const checks=[]
   for(const i of new Set([0,Math.floor(count*.18),Math.floor(count*.363),Math.floor(count*.56),Math.floor(count*.8),count-1])){
    const decoded=extract(f,i/fr,join(run,'sample-'+i+'.png'))
    const diff=pixels(frame(d,i),decoded)
    assert(diff.mae<9&&diff.rms<23,'unexpected encoded change '+i)
    checks.push({i,...diff})
   }
   const {poses,times,rendered,reused,repair,info}=seq
   const meta={media,elapsedSeconds:(performance.now()-start)/1000,rendered,reused,repair,renderMs:times.reduce((a,b)=>a+b,0),
    pcmPeak:audio.peak,pcmRMS:audio.rms,cues:audio.events,checks,frameLedger:rel(j.dir,d),driver:info,rawFrameSHA:seq.frameHash,frameStorage:seq.storage,chroma:seq.analysis,badPosePages:seq.badPages,manifestChanged:seq.manifestChanged,
    videoHash:sha(f),fullyDecoded:true,arguments:args.map(x=>path.isAbsolute(x)?path.basename(x):x)}
   const receipt=json(join(run,'movie.json'),meta)
   console.log('encoded '+JSON.stringify(media))
   return {outputs:[f,receipt,...checks.map(a=>join(run,'sample-'+a.i+'.png'))],report:{media,frames:meta.frameLedger,rendered,reused,repair}}
 })
 return {dir:j.at(result.dir),path:join(j.at(result.dir),'tour.mp4'),...result.report}
}
export async function playThrough(f,dir){
 // Decode at presentation speed. Inspect full stream through progress counters and
 // compare captured frame positions independently from this wall-clock pass.
 const start=now(),log=join(dir,'realtime.log')
 await logged(executable('ffmpeg'),['-hide_banner','-xerror','-stats_period','1','-re','-i',f,'-map','0:v:0','-map','0:a:0','-c:v','rawvideo','-c:a','pcm_s16le','-f','null','-'],log,toolEnvironment(join(dir,'temp')))
 const lines=read(log).split(/[\r\n]+/).filter(v=>/frame=\s*\d+/.test(v))
 const end=lines.at(-1),frames=Number(end?.match(/frame=\s*(\d+)/)?.[1])
 const expected=probe(f)
 assert.equal(frames,expected.frames)
 return {start,finish:now(),frames,videoSeconds:expected.videoSeconds,method:'ffmpeg -re full video and stereo decode, no external audio device'}
}
