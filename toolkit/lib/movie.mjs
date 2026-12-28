import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {join,read,obj,sha,sig,rel,exists,json,write,copy,workspace,claim,checkpoint,stepDir,executable,command,toolEnvironment,logged,stage,kit,now} from './job.mjs'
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
async function sequence(j,h,d,{frames,width,height,fps,skip=1,interrupt=0}){
 const c=getProject(j),poses=[],times=[]
 const part=join(d,'frames.json')
 let state={schema:1,frames:{},index:sha(h),width,height,fps,skip,total:frames}
 if(exists(part)){
  const prior=obj(part)
  for(const k of ['index','width','height','fps','skip','total'])assert.equal(prior[k],state[k],'frame recipe mismatch')
  state=prior
 }
 let reused=0,rendered=0,repair=[],info
 const missing=[]
 for(let i=0;i<frames;i++){
   const f=frame(d,i),ok=state.frames[i]
   if(ok&&exists(f)&&sha(f)===ok.hash){poses[i]=ok.pose;reused++}
   else{missing.push(i);if(ok)repair.push(i)}
 }
 if(missing.length)await launch(d,browser=>driver(browser,h,async (p,meta)=>{
   info=meta
   // Seek to each requested output timestamp. No skipped frame advances a hidden timer.
   for(const i of missing){
     const file=frame(d,i),t=i*skip/fps
     const start=performance.now()
     const payload={...projectPose(c,t),width,height}
     const response=await p.evaluate(o=>{
       const a=window.__world,s=a.set(o)
       if(window.__failure)throw Error(window.__failure)
       return {pose:{hour:s.hour,cam:s.cam,sim:s.sim,photo:s.photo,style:s.style},b64:a.capture(false)}
     },payload)
     const image=Buffer.from(response.b64,'base64')
     assert.equal(image.readUInt32BE(16),width)
     assert.equal(image.readUInt32BE(20),height)
     write(file,image)
     poses[i]=response.pose;state.frames[i]={hash:sha(file),pose:response.pose}
     times.push(performance.now()-start);rendered++
     if(rendered%24===0||i===frames-1||rendered===interrupt){
       json(part,state);console.log('frames '+(rendered+reused)+'/'+frames)
       // The browser holds exclusive cache handles. The independent frame ledger is atomic.
     }
     if(interrupt&&rendered===interrupt)throw Error('requested interruption with verified frame ledger')
   }
 }))
 json(part,state)
 return {poses,times,rendered,reused,repair,info}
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
 const inputs={image,count,w,ht,fr,code:code(),quality:'high',codec:'libx264 CRF15 medium + native AAC 192k'}
 const digest=sig({image,count,w,ht,fr,frameAPI:projectPose.toString()})
 const result=await stage(j,name,inputs,async run=>{
   const start=performance.now()
   j.data.frameLedgers??={}
   const prev=j.data.frameLedgers[digest]
   const d=prev?j.at(prev):workspace(j,'frames')
   claim(j,d);j.data.frameLedgers[digest]=rel(j.dir,d);j.save()
   const interrupt=Number(options['interrupt-after']||0)
   const seq=await sequence(j,h,d,{frames:count,width:w,height:ht,fps,skip,interrupt})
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
    pcmPeak:audio.peak,pcmRMS:audio.rms,cues:audio.events,checks,frameLedger:rel(j.dir,d),driver:info,rawFrameSHA:sig(obj(join(d,'frames.json')).frames),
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
