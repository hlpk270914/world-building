// Recheck a previously recorded offline input experiment, with no rendering.
// A new draw and its sampled camera are not a compositor presentation event.
import assert from 'node:assert/strict'
import {kit,join,sha,read,hash,sig,valid,open} from './job.mjs'

export const analyseMotion=(t,rows)=>{
 const aim=r=>{
   const x=r[7]-r[4],y=r[8]-r[5],z=r[9]-r[6]
   return [Math.atan2(-x,-z),Math.atan2(y,Math.hypot(x,z))]
 }
 const drags=new Map()
 let prev=null,zero=0
 for(const p of t.marks){
   const [ms,kind,code,x,y,delta,k]=p
   if(kind==='pointerdown')prev=[x,y]
   if(kind==='pointerup')prev=null
   if(kind!=='pointermove')continue
   if(!prev||k===0||k>=rows.length)throw Error('incomplete samples')
   const dx=x-prev[0],dy=y-prev[1]
   if(!dx&&!dy)zero++
   if(!drags.has(k))drags.set(k,[])
   drags.get(k).push([ms,dx,dy])
   prev=[x,y]
 }
 const records=[]
 assert(drags.size>0,'missing held drag events')
 const wrap=n=>Math.atan2(Math.sin(n),Math.cos(n))
 for(const [k,events]of drags){
   const r=rows[k],b=rows[k-1]
   assert.equal(r[13],'free','missing free camera')
   let [yaw,pitch]=aim(b)
   for(const [ms,dx,dy] of events){
      if(ms<b[0]-.001||ms>r[0]+.001||r[2]!==b[2]+1)throw Error("bad event or frame clock")
      yaw-=.0038*dx
      pitch=Math.max(-1.54,Math.min(1.54,pitch-.0038*dy))
   }
   const [next,tilt]=aim(r)
   const error=Math.max(Math.abs(wrap(next-yaw)),Math.abs(tilt-pitch))
   // When several events share a sample only their combined motion is observable.
   records.push({k,index:r[2],count:events.length,
     lag:events.map(([ms])=>+(r[0]-ms).toFixed(5)),error,mode:r[13]})
 }
 const raw=records.flatMap(t=>t.lag).sort((a,b)=>a-b),n=raw.length
 const q=a=>raw[Math.ceil(a*n)-1]
 const worst=Math.max(...records.map(x=>x.error))
 return {groups:records.length,zero,events:n,peakRad:worst,errDeg:worst*180/Math.PI,off:records.filter(x=>x.error>.00001||x.mode!=='free').length,p50:q(.5),p95:q(.95),max:q(1),records}
}

export function readInput(tag,folder='latest'){
 assert(/^(?:latest|pace-input-[0-9a-f]{12})$/.test(folder),'expected latest or pace-input-<12 hex digits>')
 const j=open(tag)
 const current=j.data.steps['pace-input'],web=j.data.steps['web-world']
 const stage=folder==='latest'?current:[...j.data.history,current].find(s=>s?.name==='pace-input'&&s.dir==='work/'+folder)
 assert(stage&&stage.name==='pace-input'&&/^work\/pace-input-[a-f0-9]{12}$/.test(stage.dir)&&
   stage.key===sig(stage.inputs)&&valid(j,stage,stage.key),'missing or changed input record')
 const cached=stage.dir+'/'
 const verified=file=>{
    const key=cached+file
    const registered=stage.outputs.find(o=>o.path===key)
    assert(registered,'missing evidence')
    const body=read(j.at(key))
    assert.equal(hash(body),registered.sha256,'changed evidence')
    return body
 }
 assert(web&&web.key===sig(web.inputs)&&web.outputs.some(z=>z.path===web.dir+'/web/index.html'&&z.sha256===stage.inputs.web),
   'different current web build')
 assert.equal(sha(j.at(web.dir+'/web/index.html')),stage.inputs.web)
 const controller=join(kit,'view/play.ts')
 assert.equal(web.inputs.scripts['play.ts'],sha(controller),'player changed, build a new input experiment')
 const text=read(controller)
 assert(text.includes('turn((e.clientX-px)*.0038,(e.clientY-py)*.0038)')&&
   text.includes('e.y-=x;e.x=T.MathUtils.clamp(e.x-y,-1.54,1.54)')&&
   text.includes('cam.getWorldDirection(new T.Vector3()).add(cam.position)'),
   'review camera model before using these units')
 const raw=verified('input.json'),info=JSON.parse(raw)
 assert.equal(info.web,stage.inputs.web)
 assert.equal(!!info.fixedDrag,!!stage.inputs.fixedDrag)
 assert.equal(!!info.headed,!!stage.inputs.headed)
 assert.deepEqual(info.runs.map(t=>t.id),['normal','uncapped'])
 const runs=info.runs.map(t=>{
   assert.equal(t.csv.name,t.id+'.csv')
   assert(t.offline&&!t.hidden&&!t.gaps&&t.quality==='lite')
   const body=verified(t.csv.name)
   assert.equal(hash(body),t.csv.sha256)
   const [header,...lines]=body.trim().split(/\r?\n/)
   assert.equal(header,'elapsed_ms,dt_ms,frame,sim_s,x,y,z,look_x,look_y,look_z,fov_deg,draws,triangles,mode,tests')
   const rows=lines.map(s=>s.split(',').map((n,i)=>i===13?n:n===''?null:Number(n)))
   assert.equal(rows.length,t.summary.n)
   let wall=0
   for(const [i,r] of rows.entries()){
      assert(r.length===15&&r.slice(0,13).every(Number.isFinite)&&r[1]>0&&Number.isInteger(r[2]))
      wall+=r[1]
      assert(Math.abs(wall-r[0])<.02&&(!i||r[2]===rows[i-1][2]+1),'invalid sample gap')
   }
   const p=analyseMotion(t,rows)
   const {records,...summary}=p
   assert([summary.p50,summary.p95,summary.max,summary.peakRad].every(Number.isFinite))
   if(info.fixedDrag)assert.equal(summary.events,60)
   return {id:t.id,focus:!!t.focus,valid:!!t.focus&&summary.off===0,csv:t.csv.sha256,...summary}
 })
 return {web:info.web,record:hash(raw),controller:web.inputs.scripts['play.ts'],folder:stage.dir.slice(5),
   headed:!!info.headed,fixedDrag:!!info.fixedDrag,runs,
   units:'按下拖动期间，每个 pointermove 到下一个有新绘制的观察回调，时间单位为毫秒。p50 和 p95 用升序最近秩。只核对相机方向，不测屏幕呈现。zero 为坐标未变的事件数。groups 为独立观察段数。off 为朝向误差超过 0.00001 弧度的段数。'}
}
