import * as T from 'three'
import {canvasMap,seed} from './core'
/** Brush-painted plum, bamboo or water over woven paper. The
 * material has its own cylindrical UVs, so the ink travels with the flame carrier. */
export function silkPrint(travel:boolean,design=0){
  const w=1536,h=768,r=seed(travel?712:119+design*839)
  const t=canvasMap(w,h,ctx=>{
    // glTF's top row has v near zero. The lathe winds from +X toward
    // +Z, so increasing u goes left as seen from outside the lamp.
    ctx.translate(w,0);ctx.scale(-1,1)
    const gradient=ctx.createLinearGradient(0,0,0,h)
    const stops=travel?['#582910','#e49d56','#fff1c3','#fec47a','#893612']:
      design===1?['#582719','#df9152','#fff3cf','#f6c675','#743415']:
      design===2?['#601e09','#ed773c','#ffe6ac','#ffa24f','#692412']:
      ['#5e2713','#ea8b40','#fff3c2','#fbad56','#65250f']
    for(const [i,x] of [0,.201,.491,.837,1].entries())gradient.addColorStop(x,stops[i])
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
    ctx.lineWidth=1
    for(let j=0;j<w;j+=2){
      ctx.strokeStyle=r()<.396?'#7a201424':'#dcbb7b47'
      ctx.beginPath();ctx.moveTo(j,0);ctx.quadraticCurveTo(j+r()*6-3,h/2,j,h);ctx.stroke()
    }
    for(let j=0;j<h;j+=2){ctx.fillStyle=r()<.46?'#57331925':'#fcdfbc37';ctx.fillRect(0,j,w,1)}
    for(let x=0;x<12;x++){
      const mid=x*w/12
      const rib=ctx.createLinearGradient(mid-21,0,mid+21,0)
      rib.addColorStop(0,'#a6611300');rib.addColorStop(.5,'#6f35099b');rib.addColorStop(1,'#a6611300')
      ctx.fillStyle=rib;ctx.fillRect(mid-21,0,42,h)
    }
    function flower(x:number,y:number,radius:number){
      ctx.save();ctx.translate(x,y);ctx.rotate(r()*1.9)
      for(let k=0;k<5;k++){
        ctx.rotate(1.25664)
        ctx.fillStyle=['#ab2113d2','#be371cd7','#bd3013e7','#e04e2dbd'][Math.floor(r()*4)]
        ctx.beginPath();ctx.ellipse(0,.48*radius,.394*radius,radius*(.371+r()*.154),.28,0,Math.PI*2);ctx.fill()
      }
      ctx.fillStyle='#662211'
      for(let j=0;j<9;j++){
        const a=j*.699
        ctx.beginPath();ctx.arc(radius*.276*Math.cos(a),radius*.204*Math.sin(a),1.778,0,Math.PI*2);ctx.fill()
      }
      ctx.restore()
    }
    function stroke(x:number,y:number,a:number,length:number,width:number){
      let q=x,v=y
      for(let j=0;j<9;j++){
       a+=(r()-.5)*.46
       const end=q+length*Math.cos(a)/9,z=v+length*Math.sin(a)/9
       ctx.strokeStyle=r()<.471?'#4e2917d7':'#482817d0'
       ctx.lineCap='round';ctx.lineWidth=Math.max(1,width*(1-j/9))
       ctx.beginPath();ctx.moveTo(q,v);ctx.lineTo(end,z);ctx.stroke()
       if(r()<.338&&width>5)stroke(q,v,a+(r()-.5)*2.3,length*.33,width*.382)
       else if(width<6&&r()<.29)flower(end,z,9+r()*14)
       q=end;v=z
      }
    }
    function washLeaf(x:number,y:number,angle:number,len:number,wide:number,curl:number,shade:string){
      // One loaded stroke and a broken dry edge. Narrow tip, a small
      // inward turn where the fatter part of the brush lifts from the silk.
      ctx.save();ctx.translate(x,y);ctx.rotate(angle)
      ctx.fillStyle=shade
      ctx.beginPath();ctx.moveTo(0,0)
      ctx.bezierCurveTo(.27*len,curl-wide*1.56,.72*len,curl-wide*.57,len,0)
      ctx.bezierCurveTo(.72*len,curl+.14*wide,.31*len,curl+wide,0,0)
      ctx.fill()
      ctx.lineWidth=.79+r();ctx.strokeStyle='#f2c5756f'
      ctx.beginPath();ctx.moveTo(len*.12,.04*wide)
      ctx.quadraticCurveTo(len*.35,curl*.98,len*(.71+r()*.18),.27*curl)
      ctx.stroke();ctx.restore()
    }
    function bamboo(x:number,dark:boolean){
      const a=dark?1:-1
      ctx.save();ctx.translate(x,0);ctx.scale(a,1)
      for(let j=0;j<2;j++){
        let s=j===0?-85:-49,y=624
        const dy=j?105:93,dx=j?-8:28
        for(let b=0;b<(j?3:5);b++){
          const X=s+dx+r()*18-9,Y=y-dy+13*r(),k=j===0?9-b*.62:4-b*.59
          ctx.fillStyle=j===0?'#32422ec6':'#77643283'
          ctx.beginPath();ctx.moveTo(s-k,y);ctx.lineTo(X-k*.71,Y+3)
          ctx.lineTo(X+k*.74,Y+4);ctx.lineTo(s+.94*k,y);ctx.fill()
          ctx.strokeStyle=j===0?'#34432df0':'#605a36aa';ctx.lineWidth=j?2:3
          ctx.beginPath();ctx.moveTo(X-k*1.23,Y+2);ctx.quadraticCurveTo(X,Y-1,X+k*.97,Y+3);ctx.stroke()
          if(!j&&b>0){
            let dir=b%2?1:-1,tx=X+dir*(72+37*r()),ty=Y-(23+43*r())
            ctx.lineWidth=2.7;ctx.strokeStyle='#4e4325d4'
            ctx.beginPath();ctx.moveTo(X,Y);ctx.quadraticCurveTo(tx-31*dir,Y-3,tx,ty);ctx.stroke()
            for(let q=0;q<6;q++){
               let t=1-q*.147,u=(1-t)*X+t*tx,v=(1-t*t)*Y+t*t*ty
               let turn=(dir>0?0:Math.PI)+dir*(-.307+1.71*(r()-.5)+(q%2?.45:-.47))
               washLeaf(u,v,turn,39+57*r(),7.6+r()*9.3,dir*(14*r()-9.1),r()<.51?'#293329e6':'#60552c9e')
            }
          }
          s=X;y=Y
        }
      }
      ctx.restore()
    }
    function sandbar(x:number){
      ctx.save();ctx.translate(x,0)
      // Reed brush, distant hills, evening swallows and a faded sun.
      ctx.beginPath();ctx.arc(78,283,47,0,2*Math.PI)
      ctx.fillStyle='#c23819b1';ctx.fill()
      for(let j=0;j<3;j++){
        ctx.beginPath()
        let base=394+j*49,v=0
        ctx.moveTo(-256,base+24)
        for(let m=-256;m<257;m+=2){
          v=v*.792+(r()-.5)*7.42
          const amplitude=.5+.5*Math.cos(m*Math.PI/256)
          let ridge=v+15*Math.cos(.061*m+j)+28*Math.cos(.021*m+3*j)
          ctx.lineTo(m,base+24-amplitude*(74-14*j+ridge))
        }
        const layer=ctx.createLinearGradient(0,base-98,0,base+37)
        layer.addColorStop(0,j===2?'#43382bd6':'#575142a1');layer.addColorStop(1,'#88714004')
        ctx.fillStyle=layer;ctx.closePath();ctx.fill()
      }
      for(let j=0;j<46;j++){
         ctx.fillStyle=j%2?'#44372664':'#a7633069'
         ctx.fillRect(-196+r()*328,478+97*r(),11+r()*53,1+r()*2.1)
      }
      for(let j=0;j<3;j++){
        ctx.save();ctx.translate(-93+54*j,240+10*j-35*r());ctx.rotate(-.64+.61*r())
        let k=.624+.52*r();ctx.scale(k,k)
        ctx.fillStyle='#39291ce4';ctx.beginPath()
        ctx.moveTo(-24,-11);ctx.quadraticCurveTo(-11,-12,0,0);ctx.quadraticCurveTo(15,-12,29,-4)
        ctx.quadraticCurveTo(10,-5,-2,9);ctx.quadraticCurveTo(-8,-2,-24,-11);ctx.fill()
        ctx.restore()
      }
      for(let k=0;k<12;k++){
        const a=-1.2+.96*(r()-.5)
        washLeaf(-145+36*r(),596-22*r(),a,64+r()*103,5+r()*8,-22+27*r(),'#3c3528bc')
      }
      ctx.restore()
    }
    for(let i=0;i<3;i++){
       const x=i*512+33
       if(design===1)bamboo(x+217,i!==1)
       else if(design===2)sandbar(x+223)
       else{
         stroke(x,160,.648,432,12.36);stroke(x+273,546,3.72,168,5.4)
         if(travel){
           ctx.save()
           ctx.translate(x+276,220);ctx.rotate(.032)
           ctx.strokeStyle='#991f12db';ctx.lineWidth=3.4;ctx.strokeRect(-20,-35,40,70)
           ctx.fillStyle='#8e2814';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 32px WorldText'
           ctx.fillText('雨',0,-15);ctx.fillText('汀',.35,15)
           ctx.restore()
         }
       }
    }
    for(let y of [123,135,616,634]){ctx.fillStyle='#7a391ca4';ctx.fillRect(0,y,w,3)}
    for(let i=0;i<86000;i++){
      ctx.fillStyle=r()<.65?'#931d1612':'#fff9e223';ctx.fillRect(w*r(),h*r(),1+r()*1.71,1+r()*1.64)
    }
  })
  t.flipY=false;t.wrapS=T.RepeatWrapping
  return t
}
/** Split bamboo: alternating over/under crossings in the canopy's own unwrap.
 * Fine fibres are filtered by the native mip chain rather than screen-space noise. */
export function splitBamboo(n=768){
 const bytes=new Uint8Array(n*n*4),normal=new Uint8Array(n*n*4)
 const elevation=new Float32Array(n*n),rnd=seed(27956)
 const shade=Array.from({length:128},()=>.75+.464*rnd())
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const index=i+j*n
    const a=i/n,b=j/n
    const x=(a+b+1)*26,y=(b-a+2)*26
    const s=Math.floor(x),t=Math.floor(y)
    const over=((s+t)&3)<2,z=over?x-s:y-t
    const along=over?y:x
    const fibre=Math.sin(6.283185*z*5+Math.sin(a*12.56637)*Math.sin(b*6.283185))*.026
    const curvature=Math.max(0,Math.sin(Math.PI*z))**.32
    const bend=.689+.311*Math.sin(Math.PI*.5*(x+y))
    const height=(curvature+.389*bend)*.7+fibre
    elevation[index]=height
    const dark=shade[(over?s:((t+64)))%26+(over?0:26)]
    const intensity=(.22+height*.87+fibre+.139*(rnd()-.5))*(over?.864:1.02)*dark
    bytes.set([75*intensity,64*intensity,49*intensity,255],index*4)
 }
 const at=(i:number,j:number)=>elevation[(i+n)%n+((j+n)%n)*n]
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const x=at(i-1,j)-at(i+1,j),y=at(i,j+1)-at(i,j-1),l=127/Math.hypot(x,y,.87)
   normal.set([128+x*l,128+y*l,128+.87*l,255],4*(j*n+i))
 }
 function data(p:Uint8Array,srgb:boolean){
   const map=new T.DataTexture(p,n,n,T.RGBAFormat,T.UnsignedByteType)
   map.wrapS=map.wrapT=T.RepeatWrapping;map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter
   map.anisotropy=8;map.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;map.generateMipmaps=true;map.needsUpdate=true
   return map
 }
 return {map:data(bytes,true),normal:data(normal,false)}
}
export function teaLabel(index:number){
 const brand=['春芽','溪茗','山雨','桂心','雪松','晚焙'][index%6]
 const texture=canvasMap(148,256,c=>{
   const rand=seed(611+index)
   const paper=c.createLinearGradient(0,0,140,55)
   paper.addColorStop(0,'#bc9562')
   paper.addColorStop(.25,index%2?'#edd5a3':'#efdcaf')
   paper.addColorStop(.87,index%2?'#ddc897':'#e4c795')
   paper.addColorStop(1,'#c6a977')
   c.fillStyle=paper
   c.fillRect(0,0,148,256)
   c.lineWidth=2.8;c.strokeStyle=index%3===0?'#893321':'#65351d';c.strokeRect(8,8,132,240)
   c.lineWidth=1.2;c.strokeRect(13,13,122,230)
   for(let n=0;n<2840;n++){
     c.fillStyle=rand()>.51?'rgba(255,236,191,.3)':'rgba(95,65,37,.15)'
     c.fillRect(rand()*148,rand()*256,1+rand(),.73+rand()*2.78)
   }
   c.fillStyle='#38241a';c.textAlign='center';c.textBaseline='middle';c.font='bold 74px WorldText'
   c.save()
   c.translate(67,68);c.rotate(.043*rand()-.022)
   c.fillText(brand[0],0,0);c.fillText(brand[1],1,91)
   c.restore()
   c.save()
   c.translate(109,209);c.rotate(.123*rand()-.09)
   c.fillStyle='#a1331e';c.fillRect(-14,-16,28,32)
   c.fillStyle='#efc494';c.font='bold 23px WorldText';c.fillText('汀',0,-.5)
   c.restore()
   c.fillStyle='rgba(242,218,143,.39)'
   for(let n=0;n<650;n++)c.fillRect(rand()*148,rand()*256,1.08,1.37)
 })
 texture.flipY=false;texture.anisotropy=8;return texture
}
