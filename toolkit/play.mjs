// Optional player for a configured Windows workstation. The original
// single-file HTML continues to work independently of this launcher.
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {root,kit,finished,runs,runtime,executable,join,sha,obj,exists,stat,identity,safe,mkdir,rel,id,version} from './lib/job.mjs'
import {launch}from'./lib/browser.mjs'

const [slug,v,...options]=process.argv.slice(2)
const highRate=options.includes('--lite-fast')
const checks=options.filter(k=>k!=='--lite-fast'),check=checks[0]
assert(/^[a-z][a-z0-9-]{1,40}$/.test(slug)&&version(v)&&checks.length<=1&&new Set(options).size===options.length&&[undefined,'--verify','--verify-window'].includes(check),'Usage: node toolkit/play.mjs <slug> vX.Y.Z [--lite-fast] [--verify | --verify-window]')
const target=safe(root,join(finished,slug,v,'web','index.html'))
assert(stat(target).isFile(),'Offline edition missing')
const href=pathToFileURL(target).href
// Low latency option for worlds exposing a lite preset. The hash never
// reaches the filesystem. Keep the regular path unchanged.
const locationURL=href+(highRate?'#lite':'')
const source=identity(target),hash=sha(target)
const chrom=obj(join(kit,'tools.lock.json')).chromium
const audited=obj(join(kit,'build/runtime.lock.json'))
assert(audited.format===2&&audited.target===process.platform+'-'+process.arch&&runtime===join(kit,'.runtime'),'Use the verified workstation installation.')
const accepted=new Map(audited.binaries.filter(x=>x.path.startsWith('chromium/')).map(x=>[x.path,x.sha256]))
assert(accepted.get(rel(runtime,executable('chromium')))===chrom.executable,'Browser lock differs')
const home=safe(kit,join(runtime,'chromium'))
for(const e of fs.readdirSync(home,{recursive:true,withFileTypes:true})){
 const file=safe(kit,join(e.parentPath,e.name))
 if(e.isDirectory())continue
 const k=rel(runtime,file)
 if(k==='chromium/origin.json')continue
 assert(e.isFile()&&accepted.get(k)===sha(file),'Check the browser installation')
 accepted.delete(k)
}
assert(accepted.size===0,'Incomplete browser installation')
const dir=safe(root,join(runs,'player-'+id()))
mkdir(safe(root,runs));fs.mkdirSync(dir)
const marker=stat(dir).ino
const scratch=join(dir,'browser')
let ready=false,closed=false
process.stdout.write('正在打开本机离线版。首次启动需准备场景，请稍候。\n')
if(highRate)console.log('低档不限帧仅对这个窗口生效。耗电和发热可能增加，显示器刷新率不变。')
try{
 await launch(dir,async browser=>{
  const cx=await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:true,viewport:check==='--verify'?{width:1920,height:1080}:null})
  const p=await cx.newPage(),pending=new Set(),errors=[],requests=[]
  p.once('close',()=>{closed=true})
  p.on('pageerror',e=>errors.push(e.message.slice(0,250)))
  p.on('requestfailed',e=>errors.push('无法加载本地内容'))
  await cx.route('**/*',route=>{
    const u=route.request().url()
    if(u===href||/^(?:blob|data):/.test(u))return route.continue()
    requests.push(new URL(u).protocol);return route.abort()
  })
  cx.on('page',tab=>{if(tab!==p)void tab.close().catch(()=>{})})
  p.on('download',file=>{
    const save=async()=>{
      assert(!check&&file.suggestedFilename()===slug+'.png')
      const source=await file.path()
      assert(source&&fs.statSync(source).size<180000000)
      const path=join(root,'captures')
      const data=fs.readFileSync(source)
      assert(data.length>33&&data.readUInt32BE(0)===0x89504e47&&data.readUInt32BE(4)===0x0d0a1a0a)
      mkdir(safe(root,path))
      const to=safe(root,join(path,slug+'-'+Date.now()+'-'+id()+'.png'))
      fs.writeFileSync(to,data,{flag:'wx'})
      console.log('已保存你拍摄的画面　'+rel(root,to))
    }
    const work=save().catch(()=>console.error('保存画面失败')).finally(()=>pending.delete(work))
    pending.add(work)
  })
  try{
   const begin=performance.now()
   await p.goto(locationURL,{waitUntil:'load',timeout:120000})
   await p.waitForFunction(()=>window.__world?.ready||window.__failure,null,{timeout:360000})
   const a=await p.evaluate(()=>{
     if(window.__failure)throw Error(window.__failure)
     const t=window.__world.stats()
     return {gpu:t.gpu,manual:t.manual,canvas:t.canvas,quality:t.quality,programs:t.programs,offline:!navigator.onLine,first:t.frame}
   })
   const coldMs=performance.now()-begin
   assert(!a.manual&&a.offline&&p.url()===locationURL&&identity(target)===source)
   if(highRate&&a.quality!=='lite'){
      throw Error('当前作品没有低档，请使用默认启动方式。')
   }
   const fast=/RTX 4060 Laptop/i.test(a.gpu)
   console.log('渲染设备　'+a.gpu)
   console.log('双击画面净屏，按 H 恢复。拖动环顾，W A S D 行走，按空格暂停。关掉场景窗口即可退出。')
   ready=true
   if(!check){
      await p.evaluate(([fast,highRate])=>{
       const label=document.createElement('div')
       label.textContent=(fast?'已使用 RTX 4060 独显':'请在启动窗口查看实际显卡')+(highRate?' · 低档不限帧':'')
       label.role='status'
       label.style.cssText='position:fixed;z-index:5;pointer-events:none;top:14%;left:50%;transform:translateX(-50%);white-space:nowrap;background:#0e1a20df;color:#ffedc5;font:14px system-ui;padding:9px 16px;border-radius:8px'
       document.body.append(label);setTimeout(()=>label.remove(),4400)
      },[fast,highRate])
      await p.waitForEvent('close',{timeout:0})
   }else{
     const before=await p.evaluate(()=>window.__world.stats().cam[0])
     await p.keyboard.down('w');await p.waitForTimeout(740);await p.keyboard.up('w')
     const x=await p.evaluate(()=>window.__world.stats().cam[0])
     await p.keyboard.press('r')
     await p.locator('#tour').click()
     await p.waitForTimeout(1400)
     const state=await p.evaluate(()=>{
       const s=window.__world.stats()
       return {frame:s.frame,mode:s.mode,photo:s.photo}
     })
     assert(x.some((q,i)=>Math.abs(q-before[i])>.04)&&state.mode==='tour'&&state.frame>a.first&&state.photo>0)
     assert.equal(errors.length+requests.length,0)
     console.log(JSON.stringify({html:hash,...a,fast,uncapped:highRate,mode:check,version:browser.version(),coldMs,errors,requests,state}))
   }
  }catch(e){if(check||(!closed&&browser.isConnected()))throw e}
  finally{await Promise.allSettled([...pending]);await cx.close().catch(()=>{})}
 },{headed:check!=='--verify',uncapped:highRate})
}finally{
 // Chromium owns and removes its isolated profile. Only remove these two
 // empty directories and never descend into unexpected files.
 for(const folder of [scratch,dir]){
   if(!exists(folder))continue
   assert(safe(root,folder)===folder&&stat(dir).ino===marker)
   if(!fs.readdirSync(folder).length)fs.rmdirSync(folder)
 }
 if(exists(dir))console.warn('有未识别的文件，保留本次临时目录　'+rel(root,dir))
 if(!closed&&!ready)console.warn('制作环境未就绪。可以直接使用独立网页。')
}
