import assert from 'node:assert/strict'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {join,sha,hash,safe,rel,read,stat} from './job.mjs'
import {launch} from './browser.mjs'
import {archiveBytes,materialize,publicKit} from './package.mjs'

// Exercise an actual extraction with another path, a cold browser profile,
// offline networking, all the local links and two viewport sizes.
export async function inspectBook(dir,archive=archiveBytes(publicKit()),home='开始阅读.html',extra=[]){
 const base=join(dir,'外部电脑 中文 路径')
 const names=materialize(archive,base),manifest='文件清单.sha256'
 const list=new Set(names)
 assert(list.delete(manifest))
 for(const row of read(join(base,manifest)).trim().split(/\r?\n/)){
   const checksum=row.slice(0,64),name=row.slice(66)
   assert(list.delete(name)&&sha(safe(base,join(base,name)))===checksum,'manifest '+name)
 }
 assert(!list.size)
 const pages=names.filter(x=>x.endsWith('.html')&&x!=='toolkit/view/player.html'&&!x.endsWith('/web/index.html')&&!x.startsWith('web/'))
 assert(pages.includes(home))
 const data=await launch(dir,async b=>{
   const report={engine:b.version(),offline:true,errors:[],checks:[],links:0}
   for(const [width,height]of [[1440,930],[390,844],...extra]){
     const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',offline:true,acceptDownloads:false})
     const p=await cx.newPage()
     p.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))report.errors.push('network dependency')})
     p.on('requestfailed',r=>{if(!r.failure()?.errorText?.includes('ABORTED'))report.errors.push(r.failure()?.errorText)})
     p.on('pageerror',e=>report.errors.push(e.message))
     try{
       for(let i=0;i<pages.length;i++){
         const name=pages[i]
         await p.goto(pathToFileURL(join(base,name)).href,{waitUntil:'load',timeout:45000})
         const test=await p.evaluate(async()=>{
           await document.fonts.ready
           await Promise.all(Array.from(document.images,i=>{i.loading='eager';return i.decode()}))
           const links=[...document.querySelectorAll('a[href],link[href],img[src],video[src],source[src],script[src],audio[src],video[poster]')].flatMap(el=>['href','src','poster'].filter(t=>el.hasAttribute(t)).map(t=>({url:new URL(el.getAttribute(t),location.href).href,tag:el.tagName,text:el.textContent})))
           const current=[...document.querySelectorAll('nav [aria-current=page]')].map(el=>el.href)
           const nav=[...document.querySelectorAll('nav a')].map(el=>el.href)
           const img=Array.from(document.images,t=>[t.naturalWidth,t.naturalHeight])
           const table=[...document.querySelectorAll('.table')].map(t=>t.scrollWidth-t.clientWidth)
           return {links,nav,current,img,table,title:document.title,h1:document.querySelectorAll('h1').length,
             overflow:document.documentElement.scrollWidth-innerWidth,css:[...document.styleSheets].length,ids:[...document.querySelectorAll('[id]')].map(el=>el.id)}
         })
         assert(test.title&&test.css>0&&test.h1===1&&test.overflow<=1,'layout '+name+' '+width+' '+test.overflow)
         assert(test.current.length===1&&test.current[0]===p.url()&&test.nav.length>=2,'navigation '+name)
         assert(new Set(test.ids).size===test.ids.length&&test.img.every(([x,y])=>x>0&&y>0))
         for(const {url,tag,text}of test.links){
           if(url.startsWith('data:'))continue
           const u=new URL(url)
           if(u.protocol==='https:'){assert(tag==='A'&&text.includes('↗'),'unmarked external link');continue}
           assert(u.protocol==='file:')
           const target=safe(base,fileURLToPath(u)),n=rel(base,target)
           assert(names.includes(n)&&stat(target).isFile(),'missing local link '+n)
           if(u.hash)assert(read(target).includes('id="'+decodeURIComponent(u.hash.slice(1))+'"'),'broken anchor '+n)
           report.links++
         }
         await p.screenshot({path:join(dir,'page-'+i+'-'+width+'.png')})
         const next=test.nav[(test.nav.indexOf(p.url())+1)%test.nav.length]
         await p.locator('nav a').nth(test.nav.indexOf(next)).click({timeout:9000})
         await p.waitForURL(next,{timeout:12000})
         report.checks.push({name,width,title:test.title,native:test.img,nav:test.nav.length,overflow:test.overflow})
       }
     }finally{await cx.close()}
   }
   assert.deepEqual(report.errors,[])
   return report
 })
 return {sha256:hash(archive),files:names.length,pages,...data}
}
