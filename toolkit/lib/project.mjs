import assert from 'node:assert/strict'
import fs from 'node:fs'
import {kit,join,read,copy,write,exists,json,obj,sha,claim,create,runTask,params,safe,safeName,mkdir,now} from './job.mjs'
import {needed} from './audit.mjs'
export const styles=['rain','quay','lamp','blank','relay']
const presets=join(kit,'presets')
export function verifyConfig(p){
 assert(p.schema===2&&styles.includes(p.style),'invalid project or preset')
 assert(Number.isSafeInteger(p.seed)&&p.seed>=0&&p.seed<=0xffffffff,'uint32 seed')
 assert(p.output.width>=320&&p.output.width<=7680&&p.output.width%2===0&&p.output.height>=180&&p.output.height<=4320&&p.output.height%2===0)
 assert(Number.isInteger(p.output.fps)&&p.output.fps>0&&p.output.fps<=120&&p.output.seconds>0&&Number.isInteger(p.output.seconds*p.output.fps))
 assert(p.output.fullFont===undefined||typeof p.output.fullFont==='boolean','fullFont must be boolean')
 assert(p.clock.multiplier>=0&&p.clock.secondsPerDay>0&&p.clock.hz>=30)
 assert(p.cameras.hero&&p.tour.length>=2&&p.tour[0][1]===0&&p.tour.at(-1)[1]===1)
 const check=c=>assert(c?.length===3&&c[0].length===3&&c[1].length===3&&c.flat().every(Number.isFinite)&&c[2]>5&&c[2]<125,'invalid camera')
 for(const c of Object.values(p.cameras))check(c)
 if(p.reviewDefaults!==undefined){
   const {time=13,phases={},closed=[]}=p.reviewDefaults
   const when=v=>Number.isFinite(v)&&v>=0
   assert(when(time)&&Array.isArray(closed)&&phases&&typeof phases==='object'&&!Array.isArray(phases),'review defaults')
   assert([...closed,...Object.keys(phases)].every(k=>Object.hasOwn(p.cameras,k)),'review refers to missing camera')
   assert(Object.values(phases).every(when),'invalid review time')
   const probes=p.reviewDefaults.windPairs??[]
   assert(Array.isArray(probes)&&probes.length<=32,'review wind pairs')
   const ids=new Set()
   for(const test of probes){
      const {id,camera,time,hour,roi,min,max}=test
      assert(typeof id==='string'&&/^[a-z][a-z0-9-]{0,40}$/.test(id)&&!ids.has(id),'invalid or duplicate wind check')
      ids.add(id);check(camera)
      assert(when(hour)&&hour<24&&when(time),'invalid wind time')
      assert(Array.isArray(roi)&&roi.length===4&&roi.every(Number.isInteger),'wind ROI pixels')
      const [x,y,w,h]=roi
      assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1920&&y+h<=1080,'wind ROI beyond reference canvas')
      assert(when(min)&&when(max)&&max<=1&&max>=min,'invalid wind tolerance interval')
   }
 }
 for(const [i,[shot,t]] of p.tour.entries()){check(typeof shot==='string'?p.cameras[shot]:shot);if(i)assert(t>p.tour[i-1][1])}
 assert(p.quality==='high'||p.quality==='performance')
 return p
}
export function getProject(j){return verifyConfig(params(j))}
export function initialize(j,opt={}){
 const style=opt.style||'blank',seed=Number(opt.seed??1)
 assert(styles.includes(style),'unknown preset')
 const design=obj(join(presets,style+'.json'))
 const c=verifyConfig({schema:2,slug:j.slug,seed,unit:'metre',up:'Y',forward:'+Z',quality:'high',
  clock:{startHour:19+10/60,secondsPerDay:86400,multiplier:120,hz:60,lock:true},
  output:{width:1920,height:1080,fps:30,seconds:style==='quay'?20:8},resourceBudget:{residentMiB:3900,packageMiB:90,drawCalls:450,triangles:1800000},
  movement:{speed:1.9,eye:1.59,bounds:[-9,9,-3,12]},
  ...design})
 claim(j,j.project);mkdir(j.project)
 for(const [src,dst] of [['templates/PROJECT.md','PROJECT.md'],['templates/story.json','story.json'],['presets/'+style+'.py','model.py']])
   copy(join(kit,src),join(j.project,dst))
 if(c.cast)copy(join(presets,'keeper.json'),join(j.project,'choreography.json'))
 json(join(j.project,'world.json'),c)
 json(join(j.project,'sources.json'),needed(c).map(x=>({path:x.name,source:x.source,license:x.license,sha256:x.sha256})))
 json(join(j.project,'assets.json'),[])
 const idea=join(presets,style+'.md')
 write(join(j.project,'intent.md'),exists(idea)?read(idea):'# '+c.title+'\n\n在灰模阶段确定观看位置、尺度、配色、主体、运动和禁忌。独立确认后再做成片。\n')
 write(join(j.project,'process.md'),'# 创作记录\n\n从 '+style+' 预设、固定种子 '+seed+' 开始。公开内容仅保留脱敏后的创作决定与许可资料。\n')
 j.data.createdWith={style,seed,toolVersion:obj(join(kit,'package.json')).version}
}
export async function newProject(slug,opt){
 const tag=create(slug)
 await runTask(tag,'new',opt,j=>initialize(j,opt))
 console.log(tag);return tag
}
export function adjust(j,opt){
 const c=getProject(j),f=j.at('project/world.json')
 if(opt.exposure!==undefined){const v=Number(opt.exposure);assert(v>0&&v<10);c.light.exposure=v}
 if(opt.sun!==undefined){const v=Number(opt.sun);assert(v>=0&&v<25);c.light.power=v}
 if(opt.hour!==undefined){const v=Number(opt.hour);assert(v>=0&&v<=24);c.clock.startHour=v}
 if(opt.wet!==undefined){const v=Number(opt.wet);assert(v>=0&&v<=1);c.weather.wet=v}
 if(opt.shot!==undefined){safeName(opt.shot);c.cameras[opt.shot]=JSON.parse(opt.camera)}
 const log=j.at('project/process.md')
 claim(j,f);claim(j,log);json(f,verifyConfig(c))
 write(log,read(log)+'\n固定几何与种子。曝光 '+c.light.exposure+'，日光 '+c.light.power+'，世界时 '+c.clock.startHour+'，湿度 '+c.weather.wet+'。\n')
}
export function register(j,entry,bytes){
 const f=j.at('project/assets.json')
 const data=obj(f),name=safeName(entry.path)
 assert(['original','CC0-1.0','OFL-1.1'].includes(entry.license)&&entry.purpose&&entry.author&&entry.source&&entry.terms&&entry.public===true)
 assert(!data.some(e=>e.path.toLowerCase()===name.toLowerCase()))
 const to=j.at('project/assets/'+name);assert(!exists(to));claim(j,to);claim(j,f)
 write(to,bytes);data.push({...entry,sha256:sha(to),bytes:bytes.length});json(f,data)
 return to
}
