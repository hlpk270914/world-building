import {chromium} from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {PNG} from 'pngjs'
import {runtime,kit,join,obj,now,read,exists,rel,safe,workspace,write,json,sha,mkdir,toolEnvironment,executable} from './job.mjs'
export async function serve(directory,base='/'){
 const internal=safe(directory,join(directory,'index.html'))
 const listener=http.createServer((req,res)=>{
  const done=(code,body)=>{res.writeHead(code,{'Content-Type':code===200?'text/html; charset=utf-8':'text/plain','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(body)}
  if(!['GET','HEAD'].includes(req.method))return done(405,'Method rejected')
  if(req.headers.host!=='127.0.0.1:'+listener.address().port)return done(403,'Local preview')
  if(![base,base+'index.html'].includes(req.url.split('?')[0]))return done(404,'Not found')
  try{done(200,req.method==='GET'?fs.readFileSync(safe(directory,internal)):undefined)}catch{done(404,'Not found')}
 })
 await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve)})
 return {url:'http://127.0.0.1:'+listener.address().port+base,close:()=>{listener.close();listener.closeAllConnections()}}
}
export async function launch(dir,fn,{headed=false,defaultGPU=false,uncapped=false}={}){
 const temp=mkdir(join(dir,'browser'))
 const env=toolEnvironment(temp),keys=['TMP','TEMP','TMPDIR'],old=keys.map(k=>process.env[k])
 for(const k of keys)process.env[k]=temp
 let browser
 try{
  // Opt in only on a standalone timing route. Leave playback and Windows settings alone.
  const args=[...(uncapped?['--disable-frame-rate-limit','--disable-gpu-vsync']:[]),'--enable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check',...(defaultGPU?[]:['--force_high_performance_gpu','--force-high-performance-gpu','--use-angle=d3d11']),'--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling']
  browser=await chromium.launch({env,headless:!headed,args,chromiumSandbox:true,executablePath:executable('chromium'),downloadsPath:temp,artifactsDir:temp,timeout:50000})
  const actual=browser.version(),expected=obj(join(kit,'tools.lock.json')).chromium.version.split('-')[0]
  assert.equal(actual,expected,'unexpected browser version')
  return await fn(browser)
 }finally{
  try{if(browser)await browser.close()}finally{keys.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i])}
 }
}
export async function driver(browser,index,func,opt={}){
 const width=opt.width||1920,height=opt.height||1080
 const local=typeof index==='string'&&index.startsWith('http://127.0.0.1:')
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,acceptDownloads:false,serviceWorkers:'block',offline:!local})
 const errors=[],net=[],messages=[],start=performance.now()
 try{
   const page=await context.newPage()
   page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,2100));if(msg.type()==='warning')messages.push(msg.text().slice(0,300))})
   page.on('pageerror',e=>errors.push(String(e).slice(0,900)))
   page.on('requestfailed',req=>errors.push(req.url().slice(0,128)+' '+req.failure()?.errorText))
   await context.route('**/*',async route=>{
     const url=route.request().url()
     if(url.startsWith('file:')||url.startsWith('blob:')||url.startsWith('data:')||local&&url.startsWith(new URL(index).origin+'/'))return route.continue()
     net.push(new URL(url).origin);return route.abort()
   })
   if(!index)return await func(page,{version:browser.version(),errors,net,messages})
   const uri=local?index:pathToFileURL(index).href
   const mode=opt.manual===false?'':'review'+(opt.gray?'&gray':'')+(opt.noDecoder?'&nodecoder':'')
   if(opt.profile&&(!['lite','performance','high'].includes(opt.profile)||mode))throw Error('unknown interactive profile')
   const requested=opt.profile==='performance'?'standard':opt.profile
   const hash=[mode,opt.lite?'lite':requested].filter(Boolean).join('&')
   await page.goto(uri+(hash?'#'+hash:''),{waitUntil:'load',timeout:120000})
   try{await page.waitForFunction(()=>window.__world?.ready||window.__failure,null,{timeout:opt.startupTimeout??300000})}
   catch(e){
      const stage=await page.locator('#status').textContent({timeout:1600}).catch(()=>null)
      throw Error('Startup failed after '+((performance.now()-start)/1000).toFixed(1)+' s · '+(stage||'no stage')+' · '+errors.slice(0,4).join(' | ')+e.message)
    }
   const error=await page.evaluate(()=>window.__failure)
   if(error)throw Error(error+' '+errors.slice(0,3).join(' | '))
   const coldMs=performance.now()-start
   const info=await page.evaluate(()=>window.__world.stats())
   const meta={at:now(),version:browser.version(),offline:!local,coldMs,errors,net,messages,initial:info}
   if(!local)assert.equal(await page.evaluate(()=>navigator.onLine),false,'offline mode missing')
   if(errors.length||net.length)throw Error('startup diagnostics '+[...errors,...net].slice(0,3).join(' | '))
   const value=await func(page,meta)
   if(errors.length||net.length)throw Error('page diagnostics '+[...errors,...net].slice(0,3).join(' | '))
   return value
 }finally{await context.close()}
}
export async function checkGPU(dir){
 return launch(dir,browser=>driver(browser,null,async(page,meta)=>{
   const info=await page.evaluate(()=>{
    const gl=document.createElement('canvas').getContext('webgl2')
    if(!gl)throw Error('WebGL2 unavailable')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),version:gl.getParameter(gl.VERSION),maxTexture:gl.getParameter(gl.MAX_TEXTURE_SIZE)}
   })
   return {chromium:meta.version,...info}
 }))
}
export async function snap(page,p,opt={},fast=false){
 const result=await page.evaluate(o=>{
    const a=window.__world,info=a.set(o)
    if(window.__failure)throw Error(window.__failure)
    return {image:a.capture(false),info}
 },opt)
 const png=Buffer.from(result.image,'base64')
 if(p)write(p,png)
 assert(png.readUInt32BE(16)===result.info.canvas[0]&&png.readUInt32BE(20)===result.info.canvas[1])
 if(!fast&&p)json(p+'.json',{options:opt,info:result.info,sha256:sha(p)})
 return result.info
}
export function pixels(a,b,region){
 const x=PNG.sync.read(fs.readFileSync(a)),y=PNG.sync.read(fs.readFileSync(b))
 assert(x.width===y.width&&x.height===y.height,'pixel dimensions differ')
 const [left,top,w,h]=region||[0,0,x.width,x.height]
 assert(left>=0&&top>=0&&left+w<=x.width&&top+h<=x.height)
 let err=0,sum=0,max=0,luma=0,changed=0
 for(let j=top;j<top+h;j++)for(let i=left;i<left+w;i++)for(let c=0;c<3;c++){
   const n=(j*x.width+i)*4+c,d=Math.abs(x.data[n]-y.data[n])
   err+=d*d;sum+=d;max=Math.max(max,d);luma+=x.data[n]*[.2126,.7152,.0722][c]
   if(d>2)changed++
 }
 const count=w*h*3
 return {pixels:w*h,mae:sum/count,rms:Math.sqrt(err/count),max,channelShareOver2:changed/count,luma:luma/(w*h)}
}
export async function interactive(page,where,jump=true){
 const status=()=>page.evaluate(()=>window.__world.stats())
 const initial=await status()
 await page.evaluate(()=>{window.__world.reset();window.__world.setPrompt(true);window.__world.play()})
 const click=async id=>{await page.locator('#'+id).click({timeout:12000});await page.waitForTimeout(105)}
 await click('sound')
 const sound=await status();assert(sound.audio.state==='running'&&!sound.audio.muted,'audio unlock')
 await click('action');const changed=await status();assert(changed.active!==initial.active,'no interaction')
 const profiles=!!await page.locator('#profiles').count()
 if(initial.quality==='lite'){
    await click('quality')
    assert(await page.locator('#guide[open]').count()===1)
    await click('back')
 }else{
    await click('quality')
    await page.waitForFunction(last=>{const s=window.__world.stats();return !s.switching&&s.quality!==last},initial.quality,{timeout:180000})
 }
 const quality=await status()
 assert(initial.quality==='lite'?quality.quality==='lite':quality.quality!==initial.quality)
 await click('tour');await page.waitForTimeout(420)
 const guide=await status();assert(guide.mode==='tour'&&guide.photo>0)
 await page.mouse.move(630,440);await page.mouse.down();await page.mouse.move(827,488,{steps:6});await page.mouse.up()
 await page.keyboard.down('w');await page.waitForTimeout(630);await page.keyboard.up('w')
 const free=await status();assert(free.mode==='free'&&free.freeTime>0)
 await click('pause');const paused=await status();await page.waitForTimeout(400)
 const still=await status();assert(still.paused&&still.sim===paused.sim&&still.audio.state==='suspended')
 await click('pause');const resumed=await status();assert(!resumed.paused&&resumed.sim>paused.sim)
 await click('sound');assert((await status()).audio.muted)
 await page.keyboard.press('t');const jumped=await status();assert(Math.abs(jumped.hour-resumed.hour)>.015)
 await click('tour');await page.waitForTimeout(1020);const joined=await status();assert(joined.mode==='tour')
 await click('reset');const reset=await status();assert(reset.mode==='view'&&reset.active)
 // The current three-tier viewer preserves a player's choice on reset.
 // Review and legacy pages return to the recipe's profile.
 assert.equal(reset.quality,profiles?quality.quality:initial.quality,'quality after reset')
 await page.evaluate(()=>window.__world.stop())
 if(where){
   await page.screenshot({path:join(where,'interface.png'),type:'png'})
   json(join(where,'inputs.json'),{initial,sound,changed,quality,guide,free,paused,still,resumed,jumped,joined,reset})
 }
 return {ok:true,unlock:sound.audio,walked:free.freeTime,simPause:still.sim-paused.sim,heard:resumed.audio.heard}
}
