// Assemble small, repeatable camera checks from verified route receipts.
// The route runner still owns every draw. A report never upgrades a
// diagnostic run, a default-device measurement or a stale build.
import assert from 'node:assert/strict'
import {join,kit,read,obj,sha,write,json,sig,valid,stage} from './job.mjs'
import {getProject} from './project.mjs'
import {build} from './build.mjs'
import {benchmark,cadence,stableLite} from './benchmark.mjs'

const stageNames={colour:'主画面',shadow:'阴影',reflection:'倒影',prepass:'预绘制'}
const levelName={lite:'低档',performance:'中档',high:'最高档'}
const pct=(a,p)=>a[Math.ceil(p*a.length)-1]
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<.0001
const fmt=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—'
function timing(csv){
 const [heading,...lines]=csv.trim().split(/\r?\n/)
 assert(heading.startsWith('s,frame_ms,route_u,draws,triangles,')&&heading.split(',').length===22,'route columns')
 const rows=lines.map(line=>line.split(',').map(s=>s===''?null:Number(s)))
 let total=0
 for(const r of rows){
   assert(r.length===22&&r.every((v,i)=>Number.isFinite(v)||v===null&&(i===7||i===8)),'incomplete callback')
   assert(r[2]>=0&&r[2]<=1&&r[9]>=0&&r.slice(14).every(x=>Number.isSafeInteger(x)&&x>=0),'invalid route values')
   assert(r[3]===r[14]+r[16]+r[18]+r[20]&&r[4]===r[15]+r[17]+r[19]+r[21],'pass sum failed')
   total+=r[1]
   assert(Math.abs(total-r[0]*1000)<.02,'intervals and elapsed time disagree')
 }
 const dt=rows.map(r=>r[1]).sort((a,b)=>a-b)
 return {frames:dt.length,elapsedMs:total,fps:1000*dt.length/total,median:pct(dt,.5),p95:pct(dt,.95),p99:pct(dt,.99),
     maxMs:dt.at(-1),over50ms:dt.filter(v=>v>50).length,over100ms:dt.filter(v=>v>100).length,cadence:cadence(rows)}
}

function verifyRoute(j,receipt,expected,quick){
 const inputs=receipt.inputs
 const files=new Map(receipt.outputs.map(f=>[f.path,f]))
 const registered=n=>{
   const f=receipt.dir+'/'+n
   assert(files.has(f),'missing route evidence '+n)
   return j.at(f)
 }
 assert.equal(sig(inputs),receipt.key,'receipt input mismatch')
 const report=obj(registered('benchmark.json')),driver=report.driver
 assert(report.uncapped===expected.uncapped&&driver.offline&&!driver.net.length&&!driver.errors.length,'invalid route session')
 assert.deepEqual(driver.initial.canvas,[1920,1080])
 assert.equal(driver.initial.pixelRatio,1)
 assert.equal(!!driver.initial.eco,expected.lite)
 const target=/NVIDIA GeForce RTX 4060 Laptop GPU/i.test(driver.initial.gpu)
 assert.equal(report.targetRenderer,target)
 const results=[],ids=new Set(expected.levels.flatMap(level=>[level+'-12',level+'-20h5']))
 for(const row of report.runs){
   const {name,quality,hour,uncapped}=row
   assert(ids.delete(name)&&name===quality+'-'+String(hour).replace('.','h'),'missing or duplicate route')
   assert(uncapped===expected.uncapped&&!row.compatibilityOnly&&row.real===target)
   const raw=name+'.csv'
   const data=obj(registered(name+'.json'))
   assert(data.hour===hour&&data.level===quality&&data.final.quality===quality&&data.final.pixelRatio===1&&
      data.seconds===inputs.duration&&data.warmup===inputs.warm&&data.routeEpochMs===row.routeEpochMs,'unexpected session')
   assert.deepEqual(data.final.canvas,[1920,1080])
   const measured=timing(read(registered(raw)))
   for(const [k,n] of Object.entries(measured)){
      if(k==='cadence')assert.deepEqual(row[k],n,'rolling counts changed')
      else assert(near(row[k],n),'route statistic changed '+k)
   }
   for(const k of ['hidden','unfocused','missed'])assert.equal(row[k],data[k])
   assert.equal(row.windowFrame,name+'-window.png')
   assert.equal(row.slowFrame,name+'-slow.png')
   for(const img of [name+'.png',row.windowFrame,row.slowFrame])registered(img)
   const eligible=!quick&&target&&data.hidden===0&&data.unfocused===0&&data.missed===0&&
          data.seconds>=60&&data.warmup>=12&&measured.elapsedMs>=60000&&row.scanSpeed===1
   assert.equal(row.eligible,eligible)
   const threshold30=eligible&&measured.fps>=29.95&&measured.p95<=33.4
   const meets=quality==='lite'?eligible&&uncapped&&stableLite(measured):threshold30
   assert.equal(meets,!!(row.meetsLite||row.meetsMedium||row.meetsHigh))
   const reference=quality==='lite'&&!uncapped
   const result=quick?'短测':!eligible?'测量无效':reference?'日常观察':meets?'达标':'待修'
   const issues=[]
   if(!target)issues.push('显卡不符')
   if(data.missed||data.hidden||data.unfocused)issues.push('有重复、后台或失焦采样')
   if(!quick&&!reference){
     if(quality==='lite'){
       if(measured.fps<60)issues.push('低档平均不足 60')
       if(measured.cadence.minimum<60)issues.push('低档有整秒不足 60 帧')
       if(measured.p95>16.7)issues.push('低档 P95 超出目标')
       if(measured.over50ms>0)issues.push('出现超过 50 毫秒的间隔')
     }else{
       if(measured.fps<29.95)issues.push('平均不足 30 帧')
       if(measured.p95>33.4)issues.push('P95 超出目标')
     }
   }
   const win=measured.cadence,sorted=win.stages.filter(v=>v.draws!==null)
   sorted.sort((a,b)=>(b.draws-b.routeDraws)-(a.draws-a.routeDraws))
   const spike=sorted.find(s=>s.draws>s.routeDraws+1.)
   results.push({name,quality,hour,uncapped,eligible,reference,result,issues,meets:reference?null:meets,
      note:spike?stageNames[spike.name]+'每帧多 '+fmt(spike.draws-spike.routeDraws)+' 次':'检查最长间隔与电源记录',
      ...measured,source:receipt.dir,csv:raw,windowFrame:row.windowFrame,slowFrame:row.slowFrame,
      power:row.power,hidden:data.hidden,unfocused:data.unfocused,missed:data.missed,
      speed:row.scanSpeed,memoryMiB:row.memoryMiB,peakCalls:row.peakCalls,peakTriangles:row.peakTriangles})
 }
 assert.equal(ids.size,0,'incomplete route pair')
 return {dir:receipt.dir,source:receipt.key,started:report.at,finished:report.finished,renderer:driver.initial.gpu,
   target,version:driver.version,coldMs:driver.coldMs,uncapped:report.uncapped,results}
}

function manuscript(summary){
 const {quick,sessions,verdict,web,partial}=summary
 const s=['# '+(quick?'快速定位':'固定路线复核'),'',
   '**'+verdict+'**','',
   (quick?'镜头和动作加速，仅用于找复查位置。':'实际 1920×1080，像素比 1。各时段预热 12 秒，随后原速行进至少 60 秒。')+
   (partial?' 当前预设未实现低档，三档结论待补。':''),
   '这是网页绘制回调的间隔。核对实际设备、供电、操作、慢帧图与连续片段后再判断交付。','',
   '网页 SHA-256 · `'+web+'`','']
 for(const group of sessions){
   const url='../'+group.dir.split('/').at(-1)+'/'
   s.push('## '+(group.uncapped?'低档不限帧':group.results[0].quality==='lite'?'低档日常节奏':'中档与最高档'),'',
    group.started+' · Chromium '+group.version+' · 冷启动 '+fmt(group.coldMs/1000,2)+' 秒',
    '',group.renderer,'',
    '| 档位 | 时段 | 样本帧 | 平均帧率 | 最慢一秒帧数 | 帧间隔中位 / P95 / 最长（毫秒） | 超过 50 毫秒 | 路线 |',
    '|---|---|---:|---:|---:|---:|---:|---|')
   for(const r of group.results){
     const m=r.cadence,level=levelName[r.quality],time=r.hour===12?'12:00':'20:30'
     s.push('| '+level+' | '+time+' | '+r.frames+' | '+fmt(r.fps,2)+' | '+m.minimum+' | '+[r.median,r.p95,r.maxMs].map(n=>fmt(n)).join(' / ')+' | '+r.over50ms+' | '+r.result+' |')
   }
   s.push('')
   for(const r of group.results){
     const m=r.cadence
     s.push('- '+levelName[r.quality]+' '+(r.hour===12?'正午':'夜间')+'。'+fmt(m.fromSec,3)+' 至 '+fmt(m.toSec,3)+' 秒，'+r.note+
       '。镜头进度 '+fmt(m.route*100,2)+'%，动作 '+fmt(m.sim,3)+' 秒。'+
       (m.spansEnd?'对应的回调在窗口结束后到达。':'')+
       (r.issues.length?r.issues.join('，')+'。':'')+
       '[最慢一秒]('+url+r.windowFrame+') · [最长间隔]('+url+r.slowFrame+') · [同机位]('+url+r.name+'.png) · [逐帧表]('+url+r.csv+')')
   }
   s.push('','[设备、供电与原始观测]('+url+'benchmark.json)','')
 }
 if(summary.comparison){
   const b=summary.comparison
   s.push('## 同口径复测','',
      '[前次对照](../'+b.from+'/pace.html) · `'+b.web+'`','',
      '箭头由前次指向本次。括号内为 P95 本次减前次。需核对供电与环境，并另外看原图。','',
      '| 档位与时段 | 平均帧率 | 最慢一秒帧数 | P95 毫秒 | 原生对照 |','|---|---|---|---|---|')
   for(const r of b.rows){
     const {a,b}=r
     s.push('| '+levelName[r.quality]+' '+(r.hour===12?'12:00':'20:30')+(r.uncapped?' 不限帧':'')+
       ' | '+fmt(a.fps,2)+' → '+fmt(b.fps,2)+' | '+a.minimum+' → '+b.minimum+
       ' | '+fmt(a.p95)+' → '+fmt(b.p95)+' ('+fmt(r.p95ChangeMs)+') | [此前](../'+a.still+') · [本次](../'+b.still+') |')
   }
   s.push('')
 }
 s.push('## 判读','',
 '低档在指定独显的独立不限帧浏览器里检查平均和每个完整滑动秒都至少 60 帧，P95 至多 16.7 毫秒，不出现超过 50 毫秒的间隔。普通浏览器另测，屏幕刷新会限制可见帧数。中档和最高档各查 30 帧与 P95 约 33.3 毫秒。判定用原值，中高档计时容差为平均 29.95 帧及 P95 33.4 毫秒。','',
 '帧率按总间隔数除以总秒数。升序第 ⌈0.95 × 帧数⌉ 项为 P95。滑动秒为左开右闭区间。各阶段提交次数与该条路线的平均值对比，仅提供排查线索。另查变焦、转身、反射、水波和交互，核实同一镜头的人物、材质与光影。','','[完整复算结果](pace.json)','')
 return s.join('\n')
}


// Offline review keeps native captures next to each measured interval.
// Only generated names appear in href attributes. Never inject GPU labels
// or third-party strings as markup.
function browse(summary){
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const cards=summary.sessions.flatMap(g=>{
   const folder=g.dir.split('/').at(-1)
   assert(/^[a-z0-9-]+$/.test(folder))
   const link=name=>'../'+folder+'/'+name
   return g.results.map(r=>{
     const w=r.cadence
     const title=levelName[r.quality]+' · '+(r.hour===12?'12:00':'20:30')+' · '+(r.uncapped?'不限帧':'日常节奏')
     const trace=w.stages.map(s=>`<tr><th scope="row">${stageNames[s.name]}</th><td>${fmt(s.routeDraws)}</td><td>${fmt(s.draws)}</td><td>${fmt(s.routeTriangles/1e4)}</td><td>${fmt(s.triangles===null?null:s.triangles/1e4)}</td></tr>`).join('')
     const image=(name,caption)=>`<a class="snap" href="${link(name)}"><img loading="lazy" width="1920" height="1080" src="${link(name)}" alt="${title} ${caption}"><span>${caption}</span></a>`
     return `<article><div class="row"><h2>${title}</h2><strong class="${r.result==='达标'?'pass':r.issues.length?'flag':''}">${r.result}</strong></div>
     <div class="kpis"><div><b>${fmt(r.fps,2)}</b>平均帧率</div><div><b>${w.minimum}</b>最慢一秒帧数</div>
     <div><b>${fmt(r.p95)} ms</b>帧间隔 P95</div><div><b>${fmt(r.maxMs)} ms</b>最长间隔</div></div>
     <p>${r.frames} 个间隔，${fmt(r.elapsedMs/1000,3)} 秒。超过 50 毫秒 ${r.over50ms} 次。${r.issues.length?esc(r.issues.join('，'))+'。':''}</p>
     <div class="images">${image(r.windowFrame,'最慢一秒里的镜头')}${image(r.slowFrame,'最长单帧间隔')}${image(r.name+'.png','固定对照机位')}</div>
     <p>最慢一秒始于 ${fmt(w.fromSec,3)} 秒。复拍镜头在全程 ${fmt(100*w.route,2)}%，动作时间 ${fmt(w.sim,3)} 秒。${w.spansEnd?'回调在窗口结束后到达。':''}${esc(r.note)}。</p>
     <details><summary>检查提交次数与几何量</summary><div class="scroll"><table><thead><tr><th>每帧均值</th><th>全程次数</th><th>窗口次数</th><th>全程万三角形</th><th>窗口万三角形</th></tr></thead>
       <tbody>${trace}</tbody></table></div><p>提交次数或几何量的变化只能提供排查线索。窗口计数以实际回调为准，查看截图需结合相邻帧。</p>
       <p>${esc(g.renderer)} · Chromium ${esc(g.version)} · 冷启动 ${fmt(g.coldMs/1000,2)} 秒 · ${esc(g.started)}</p></details>
     <div class="links"><a href="${link(r.csv)}">逐帧 CSV</a><a href="${link('benchmark.json')}">设备与原始记录</a></div></article>`
   })
 }).join('')
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
 <title>固定路线 · 帧率与画面复查</title><style>
 *{box-sizing:border-box}body{margin:0 auto;background:#f1f5fa;color:#243d55;max-width:1100px;padding:36px 4%;font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif}
 h1,h2{line-height:1.3;color:#122e49}h1{font-size:clamp(26px,4vw,38px);margin:.42em 0}h2{font-size:21px}a{color:#135ba1;text-underline-offset:4px}
 .links,.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 22px}.row{justify-content:space-between}
 article{background:white;border:1px solid #d6e1ec;border-radius:16px;padding:10px 2.6% 24px;margin-top:24px}
 .kpis,.images{display:grid;gap:12px;grid-template-columns:repeat(4,minmax(0,1fr))}.kpis div{font-size:14px;color:#49647e}
 b{display:block;font-size:24px;color:#143d64;line-height:1.45;font-variant-numeric:tabular-nums}
 .images{grid-template-columns:repeat(3,minmax(0,1fr))}.images span{display:block;font-size:14px;padding-top:6px}
 img{display:block;margin:0;width:100%;height:auto;border-radius:6px}p,code{overflow-wrap:anywhere}code{font-size:.84rem}
 .scroll{overflow:auto}table{border-collapse:collapse;white-space:nowrap;text-align:right;width:100%}td,th{padding:7px;border-bottom:1px solid #e0e6ee}th:first-child{text-align:left}
 summary{cursor:pointer;color:#184c7b}details{margin:14px 0}.flag{color:#993c13}.pass{color:#077253}
 @media(max-width:650px){body{padding:21px 4%}.kpis{grid-template-columns:1fr 1fr}.images{grid-template-columns:1fr}article{padding:8px 15px 20px}.row{gap:0}h2{font-size:18px}}
 </style><main>
 <nav class="links"><a href="pace.md">判读与复算口径</a><a href="pace.json">汇总数据</a></nav>
 <h1>${summary.quick?'快速定位':'固定路线'} · 帧率与画面复查</h1><strong>${esc(summary.verdict)}</strong>
 <p>${summary.quick?'这组镜头经过加速，仅用于定位。':'各时段预热 12 秒后原速行进至少 60 秒。'}1920 × 1080，像素比 1。帧间隔来自浏览器回调。点击截图查看原始像素，逐项对照人物接触、材料、阴影、波纹与倒影。</p>
 <code>网页 SHA-256 · ${summary.web}</code>${previousTable(summary)}${cards}</main></html>`
}

// A baseline is the short, local name printed by a previous pace run
// in this job. Never accept a filesystem path or deserialize raw markup.
function buildEvidence(j,web){
 const site=[...j.data.history,j.data.steps['web-world']].findLast(s=>s?.name==='web-world'&&
   s.outputs.some(f=>f.path===s.dir+'/web/index.html'&&f.sha256===web))
 assert(site&&valid(j,site,sig(site.inputs)),'missing or changed web source')
 const q=site.inputs
 return {plan:sig([q.config,q.story]),scene:sig([q.scene,q.actor,q.motion,q.hdr,q.field]),
   timing:sig(['benchmark','browser'].map(n=>sha(join(kit,'lib',n+'.mjs'))))}
}

function earlier(j,folder,quick,partial,profile){
 const name=quick?'pace-quick':'pace'
 assert(new RegExp('^'+name+'-[a-f0-9]{12}$').test(folder),'specify just the matching pace folder name')
 const receipt=[...j.data.history,j.data.steps[name]].findLast(v=>v?.name===name&&v.dir==='work/'+folder)
 assert(receipt&&valid(j,receipt,sig(receipt.inputs)),'missing or changed baseline')
 for(const end of ['pace.json','pace.html'])assert(receipt.outputs.some(f=>f.path===receipt.dir+'/'+end),'missing pace file')
 const prior=obj(j.at(receipt.dir+'/pace.json'))
 assert(prior.quick===quick&&prior.partial===partial&&prior.profile?.timing===profile.timing,'diagnostic or timer mismatch')
 assert.equal(sig(prior.sessions),receipt.inputs.sessions)
 assert.equal(prior.web,receipt.inputs.web)
 assert.deepEqual(prior.profile,buildEvidence(j,prior.web))
 assert.equal(prior.profile.plan,profile.plan,'camera, project or action settings differ')
 const steps=[...j.data.history,...Object.values(j.data.steps)]
 // Recompute every prior row and check all screenshots, even for a cached report.
 for(const group of prior.sessions){
   const r=steps.findLast(s=>s.dir===group.dir&&s.key===group.source)
   assert(r&&r.inputs.index===prior.web&&valid(j,r,sig(r.inputs)),'missing or changed baseline route')
   const expected={uncapped:group.uncapped,lite:group.results[0].quality==='lite',levels:r.inputs.levels}
   assert.deepEqual(verifyRoute(j,r,expected,quick),group)
 }
 return {folder,source:receipt.key,web:prior.web,sameScene:profile.scene===prior.profile.scene,sessions:prior.sessions}
}

function difference(base,sessions){
 const rows=[]
 assert.equal(base.sessions.length,sessions.length)
 const folder=g=>{
   assert(/^work\/(?:bench-routes|quick-benchmark)(?:-lite(?:-uncapped)?)?-[a-f0-9]{12}$/.test(g.dir))
   return g.dir.slice(5)
 }
 for(let i=0;i<sessions.length;i++){
   const before=base.sessions[i],after=sessions[i]
   assert.equal(before.version,after.version,'browser version mismatch')
   assert.equal(before.renderer,after.renderer,'GPU mismatch')
   assert.equal(before.uncapped,after.uncapped)
   assert.notEqual(before.source,after.source,'same route reused. Use --repeat with a new name')
   assert.equal(before.results.length,after.results.length)
   const compact=(x,g)=>({fps:x.fps,p95:x.p95,minimum:x.cadence.minimum,maxMs:x.maxMs,
       over50ms:x.over50ms,still:folder(g)+'/'+x.name+'.png',meets:x.meets,eligible:x.eligible})
   for(const x of after.results){
      const y=before.results.find(r=>r.name===x.name&&r.quality===x.quality&&r.hour===x.hour)
      assert(y&&x.speed===y.speed,'different route or speed')
      rows.push({name:x.name,quality:x.quality,hour:x.hour,uncapped:x.uncapped,
        a:compact(y,before),b:compact(x,after),p95ChangeMs:+(x.p95-y.p95).toFixed(4),
        minFrameChange:x.cadence.minimum-y.cadence.minimum})
   }
 }
 const {folder:from,source,web,sameScene}=base
 return {from,source,web,sameScene,rows}
}

function previousTable(s){
 const d=s.comparison
 if(!d)return ''
 const sign=(v,n=0)=>(v>0?'+':'')+fmt(v,n)
 const pair=(a,b)=>a+' → '+b
 const rows=d.rows.map(({quality,hour,uncapped,a,b,p95ChangeMs,minFrameChange})=>{
   const t=levelName[quality]+' '+(hour===12?'12:00':'20:30')+(uncapped?' 不限帧':'')
   return `<tr><th scope="row">${t}</th>
     <td>${pair(fmt(a.fps,2),fmt(b.fps,2))}</td>
     <td>${pair(a.minimum,b.minimum)} (${sign(minFrameChange)})</td>
     <td>${pair(fmt(a.p95),fmt(b.p95))} (${sign(p95ChangeMs,1)})</td>
     <td>${pair(fmt(a.maxMs),fmt(b.maxMs))}</td>
     <td>${pair(a.over50ms,b.over50ms)}</td>
     <td><a href="../${a.still}">此前</a> · <a href="../${b.still}">本次</a></td></tr>`
 }).join('')
 const status=d.web===s.web?'同一网页重复测量':d.sameScene?'网页版本不同，导入的模型、动作与环境相同':'模型、动作或环境也有改动'
 return `<article><h2>与上次测量对照</h2>
    <p>${status}。<a href="../${d.from}/pace.html">打开对照报告</a>。箭头从对照组指向本次，括号内为本次减此前。帧数越高越好，间隔越短越好。</p>
    <div class="scroll"><table><thead><tr><th>同一机位与时段</th><th>平均帧率</th><th>最慢一秒帧数</th><th>P95 毫秒</th><th>最长毫秒</th><th>超过 50 毫秒次数</th><th>定点原图</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p>已核对设备名称、浏览器版本、项目配置、摄影与测量方法。单次前后变化可能受供电、温度、系统任务影响。请重测并复查图像，不能据这一张表判定优化有效。</p></article>`
}


// Repeat the same trusted input plan on two ordinary, offline pages.
// Browser dispatch can land in different frames. This is a diagnostic,
// not a synchronized route, a display counter or input-to-photon latency.
function inputWindow(rows){
 const time=rows.map(r=>Math.round(r[0]*1000))
 let sum=0
 for(let [i,row] of rows.entries()){
   sum+=row[1]
   assert(row[1]>0&&Math.abs(sum-row[0])<.02&&time[i]>(time[i-1]??0),'invalid input interval')
   assert(!i||rows[i-1][2]+1===row[2],'input draw skipped')
 }
 let right=0,minimum=Infinity,scanned=0,index=0
 for(let left=0;left<rows.length;left++){
   const begin=time[left-1]??0
   if(begin+1e6>time.at(-1))break
   while(right<time.length&&time[right]<=begin+1e6)right++
   scanned++
   if(right-left<minimum){minimum=right-left;index=left}
 }
 assert(scanned&&Number.isFinite(minimum))
 return {minimum,fromSec:(time[index-1]??0)/1e6,scanned}
}

// Compare the real browser events separately from the sender's timetable.
// Identical delivered coordinates do not imply aligned simulation frames.
export function compareInput(runs,fixedDrag){
 assert.equal(runs.length,2)
 assert.deepEqual(runs.map(r=>r.id),['normal','uncapped'])
 const count=r=>{
    const sent=r.plan.filter(t=>t[0]==='pointer')
    const received=r.marks.filter(t=>t[1]==='pointermove')
    const offsets=sent.map(t=>t[2]-t[1])
    assert(sent.length&&offsets.every(Number.isFinite))
    return {sent:sent.length,received:received.length,lateMs:Math.max(...offsets,0)}
 }
 const key=r=>r.marks.map(([,k,code,x,y,w])=>[k,code,k==='pointermove'?x:null,k==='pointermove'?y:null,w])
 const timing=r=>r.plan.map(([k,target])=>[k,target])
 const [a,b]=runs,stats=runs.map(count)
 const match={schedule:sig(timing(a))===sig(timing(b)),events:sig(key(a))===sig(key(b)),stats}
 if(fixedDrag){
    for(const r of runs){
        const held=r.marks.filter(t=>t[1]==='pointermove')
        const points=r.plan.filter(t=>t[0]==='pointer')
        assert(held.every(([,kind,code,x,y])=>Number.isFinite(x)&&Number.isFinite(y)))
        assert.deepEqual(held.map(t=>t.slice(3,5)),points.map(t=>t.slice(3,5)),'held drag coordinates differ from requested input')
        let steps=[]
        for(const [key] of r.plan){
           if(key==='turn')steps.push(0)
           if(key==='pointer')steps[steps.length-1]++
        }
        assert.deepEqual(steps,[12,12,12,12,12])
        assert.equal(r.plan.filter(t=>t[0]==='turn').length,5)
        assert.equal(r.marks.filter(t=>t[1]==='wheel').length,2)
        assert(r.marks.some(t=>t[1]==='keydown'&&t[2]==='KeyW'))
    }
    assert(stats.every(s=>s.sent===60&&s.received===60),'fixed drag points missing, retain the attempt and check event dispatch')
    assert(match.schedule&&match.events,'fixed input targets or trusted browser events differ')
 }
 return match
}

// Negative controls use only a copy of the observed input. Never use
// synthetic rows in the measured sessions or count them as timings.
export function rejectInputFaults(runs){
 const faults={
   dropped:r=>r.marks.splice(r.marks.findIndex(t=>t[1]==='pointermove'),1),
   shifted:r=>r.marks.find(t=>t[1]==='pointermove')[3]++,
   latePlan:r=>r.plan.find(t=>t[0]==='pointer')[1]++,
   otherKey:r=>r.marks.find(t=>t[2]==='KeyW')[2]='KeyA',
   reversedWheel:r=>r.marks.filter(t=>t[1]==='wheel').forEach(t=>t[5]*=-1),
   wrongOrder:r=>r.marks.reverse(),
   wrongTarget:r=>r.plan.find(t=>t[0]==='pointer')[4]++
 }
 compareInput(runs,true)
 for(const mutate of Object.values(faults)){
    const {id,marks,plan}=runs[1],sample=structuredClone({id,marks,plan})
    mutate(sample)
    assert.throws(()=>compareInput([runs[0],sample],true),{code:'ERR_ASSERTION'})
 }
 return Object.keys(faults)
}

function inputPage(report){
 const names={normal:'日常节奏',uncapped:'独立不限帧'}
 const cards=report.runs.map((r,i)=>{
   const a=r.summary,d=report.delivery.stats[i]
   return `<article><h2>${names[r.id]}</h2>
   <div class="values"><p>平均帧率<b>${fmt(a.fps,2)}</b></p><p>最慢一秒<b>${a.cadence.minimum} 帧</b></p>
    <p>帧间隔 P95<b>${fmt(a.p95)} ms</b></p><p>最长间隔<b>${fmt(a.max)} ms</b></p></div>
   <p>${a.n} 个间隔，合计 ${fmt(a.seconds,3)} 秒。最慢一秒从 ${fmt(a.cadence.fromSec,3)} 秒开始。
    超过 50 毫秒 ${a.over50} 次。${r.marks.length} 次实际输入事件。距起点最远 ${fmt(r.reach,2)} 米。</p>
    <p>拖动时发出 ${d.sent} 个坐标，页面接收 ${d.received} 个。最晚开始发送的点比计划晚 ${fmt(d.lateMs)} 毫秒。</p>
    <p>${!r.focus?'失焦，仅作参考。':r.id==='uncapped'?(r.within?'这一轮达到低档诊断阈值。':'这一轮需检查慢帧。'):'日常节奏受刷新限制。'} <a href="${r.id}.csv">逐帧表</a></p></article>`
 }).join('')
 return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
 <title>低档 · 键鼠走动与转身</title><style>
 *{box-sizing:border-box}body{font:16px/1.65 system-ui,sans-serif;max-width:1000px;padding:18px 4%;margin:auto;background:#f1f5fa;color:#243d55}
 h1,h2,b{color:#143d64}h1{font-size:clamp(24px,4vw,38px)}h2{font-size:22px}a{color:#145ea0}
 article{background:white;border:1px solid #d6e1ec;border-radius:16px;padding:6px 3%;margin:24px 0}
 .values{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.values p{font-size:14px;margin:0}b{display:block;font-size:23px}
 @media(max-width:680px){.values{grid-template-columns:1fr 1fr}b{font-size:20px}}
 </style><main><h1>低档 · 键鼠走动与转身</h1><p>RTX 4060 Laptop · 1920 × 1080 · ${report.headed?'独立窗口':'无头实机'} · 同一普通离线网页。两次均预热 3.6 秒，行走、左右转身、变焦、开窗和返回导览。</p>
 <p>${report.fixedDrag?'固定数量 · 每次拖动 12 点，核对计划时刻、拖动坐标、键码、滚轮和事件次序。':'按时长拖动 · 调度较慢时跳过已过时的中间点，实际事件数可能不同。'}</p>
 ${cards}<p>发送晚于计划是测试端的调度读数，不能当作按键到显示的延迟。事件到达、相机和动作位置可能不同。独立不限帧只在测试进程启用。帧间隔记录有新绘制的相邻回调，不能说明显示器实际呈现了多少张画面。</p>
 <p>平均值按间隔数除以总秒数，P95 按升序最近秩，滑动秒为左开右闭。短操作还要结合两时段的固定路线验收。<a href="input.json">设备、时序与动作记录</a></p></main></html>`
}

async function inputTest(j,opt){
 assert(Object.keys(opt).every(k=>['input','repeat','headed','fixed-drag'].includes(k)),'use pace --input [--fixed-drag] [--headed] [--repeat ID]')
 assert(getProject(j).style==='quay','input comparison requires the three-tier waterfront player')
 const {launch,driver}=await import('./browser.mjs')
 const {hands}=await import('./controls.mjs')
 const pageFile=await build(j)
 const key={web:sha(pageFile),headed:!!opt.headed,fixedDrag:!!opt['fixed-drag'],nonce:opt.repeat||null,scripts:[sha(import.meta.filename),...['controls','browser','benchmark'].map(n=>sha(join(kit,'lib',n+'.mjs')))]}
 const result=await stage(j,'pace-input',key,async dir=>{
   const report={web:key.web,headed:key.headed,fixedDrag:key.fixedDrag,reason:'Same gesture targets and time plan. Check dispatch counts, browser events and timing separately. Measured callback intervals in the normal player. No screen presentation claim. Diagnostic only.',runs:[]}
   const outputs=[]
   for(const uncapped of [false,true]){
     const id=uncapped?'uncapped':'normal'
     await launch(join(dir,id),b=>driver(b,pageFile,async(page,meta)=>{
       const {canvas,pixelRatio,gpu,manual,quality}=meta.initial
       assert.deepEqual(canvas,[1920,1080])
       assert(!manual&&pixelRatio===1&&quality==='lite'&&meta.offline&&/NVIDIA GeForce RTX 4060 Laptop GPU/i.test(gpu),'wrong device or player')
       await page.bringToFront()
       await page.evaluate(()=>{
          let focus=document.hasFocus()&&!document.hidden
          const check=()=>{if(!document.hasFocus()||document.hidden)focus=false}
          window.addEventListener('blur',()=>{focus=false})
          document.addEventListener('visibilitychange',check)
          window.__checkInputFocus=()=>{check();return focus}
       })
       const data=await hands(page,'lite',24,{fixedDrag:key.fixedDrag})
       const focus=await page.evaluate(()=>window.__checkInputFocus())
       const {rows,summary,...info}=data
       const cadence=inputWindow(rows)
       assert(!data.hidden&&!data.gaps&&!meta.net.length&&!meta.errors.length)
       assert.equal(data.start.gpu,gpu)
       assert.equal(summary.n,rows.length)
       const within=uncapped?focus&&stableLite({...summary,cadence,over50ms:summary.over50}):null
       const header='elapsed_ms,dt_ms,frame,sim_s,x,y,z,look_x,look_y,look_z,fov_deg,draws,triangles,mode,tests'
       const path=write(join(dir,id+'.csv'),header+'\n'+rows.map(q=>q.join(',')).join('\n')+'\n')
       outputs.push(path)
       report.runs.push({id,uncapped,focus,canvas,pixelRatio,gpu,version:meta.version,coldMs:meta.coldMs,offline:meta.offline,
         summary:{...summary,cadence},within,csv:{name:id+'.csv',sha256:sha(path)},...info})
     },{manual:false,profile:'lite'}),{uncapped,headed:key.headed})
   }
   assert.equal(report.runs[0].version,report.runs[1].version)
   assert.equal(report.runs[0].gpu,report.runs[1].gpu)
   report.delivery=compareInput(report.runs,key.fixedDrag)
   if(key.fixedDrag)report.rejected=rejectInputFaults(report.runs)
   outputs.push(json(join(dir,'input.json'),report),write(join(dir,'input.html'),inputPage(report)))
   return {outputs,report:{web:report.web,headed:key.headed,runs:report.runs.map(v=>({id:v.id,focus:v.focus,within:v.within,...v.summary}))}}
 })
 console.log('键鼠对照 · '+result.dir+'/input.html')
 return result
}

export async function pace(j,opt={}){
 if(opt.input)return inputTest(j,opt)
 assert(Object.keys(opt).every(k=>['quick','repeat','proof-only','against'].includes(k)),'use pace [--quick] [--repeat ID] [--proof-only] [--against FOLDER]')
 const quick=!!opt.quick,nonce=opt.repeat||null
 const c=getProject(j),partial=c.style!=='quay'
 const web=sha(await build(j))
 const profile=buildEvidence(j,web)
 const base=opt.against?earlier(j,opt.against,quick,partial,profile):null
 const list=[
   ...(!partial?[{lite:true,uncapped:true,levels:['lite']}]:[]),
   {lite:false,uncapped:false,levels:['high','performance']},
   ...(!partial&&!quick?[{lite:true,uncapped:false,levels:['lite']}]:[])
 ]
 const sessions=[]
 for(const e of list){
   const name=(quick?'quick-benchmark':'bench-routes')+(e.lite?'-lite':'')+(e.uncapped?'-uncapped':'')
   const args={only:'routes',quick,repeat:nonce,uncapped:e.uncapped,...(e.lite?{level:'lite'}:{})}
   const expected={index:web,script:sha(join(kit,'lib/benchmark.mjs')),driver:sha(join(kit,'lib/browser.mjs')),
     levels:e.levels,sections:[12,20.5],duration:quick?Math.max(9,Math.min(59,Math.ceil(c.output.seconds/8))):60,
     warm:quick?3:12,runClock:false,defaultGPU:false,uncapped:e.uncapped,headed:false,nonce}
   const digest=sig(expected)
   const receipt=opt['proof-only']?[...j.data.history,j.data.steps[name]].findLast(v=>v?.name===name&&v.key===digest):
      await benchmark(j,args)
   assert(receipt&&valid(j,receipt,digest),'missing, changed or stale route '+name+' for this build and repeat ID')
   sessions.push(verifyRoute(j,receipt,e,quick))
 }
 const all=sessions.flatMap(v=>v.results)
 assert.equal(new Set(sessions.map(v=>v.version)).size,1,'browser mismatch')
 assert.equal(new Set(sessions.map(v=>v.renderer)).size,1,'renderer mismatch')
 const passed=!quick&&!partial&&all.length===8&&all.every(r=>r.eligible&&(r.reference||r.meets))
 const verdict=quick?'快速定位完成，待原速复核':partial?'当前预设未覆盖三档':passed?'固定路线速度达标，仍需目视与交互复核':'固定路线有未达项'
 const comparison=base?difference(base,sessions):null
 const summary={quick,partial,web,repeat:nonce,passed,verdict,sessions,profile,comparison}
 const key={web,script:sha(import.meta.filename),sessions:sig(sessions),profile,comparison:sig(comparison)}
 const result=await stage(j,quick?'pace-quick':'pace',key,async dir=>{
   return {outputs:[json(join(dir,'pace.json'),summary),write(join(dir,'pace.md'),manuscript(summary)),write(join(dir,'pace.html'),browse(summary))],
     report:{passed,verdict,web,quick,partial}}
 })
 console.log(verdict+' · '+result.dir+'/pace.html')
 return result
}
