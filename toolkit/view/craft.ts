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
// Six workshop marks in four formats. The margin around each paper
// belongs to the same colour so neighbouring marks don't bleed on mips.
export function teaLabel(){
 const brands=['春芽','溪茗','山雨','桂心','雪松','晚焙']
 const sheets=[
    ['#e7c995','#402d1c','#924524'],['#b99053','#34281c','#5c3524'],
    ['#763322','#efce87','#f4da9f'],['#c7bf9c','#243725','#59705b'],
    ['#254345','#dec793','#bba468'],['#d2b583','#3f291a','#844124']
 ]
 const texture=canvasMap(1536,1536,c=>{
  for(let row=0;row<4;row++)for(let col=0;col<6;col++){
    const rand=seed(71437+row*7+col)
    const mark=brands[col],w=[188,224,224,159][row],h=[324,202,169,324][row]
    const [ground,ink,rule]=sheets[row===0?(col%2?5:0):[4,1,5,2,3,0][(col+row*2)%6]]
    c.save();c.translate(col*256+128,row*384+192)
    c.beginPath();c.rect(-128,-192,256,384);c.clip()
    c.fillStyle=ground;c.fillRect(-128,-192,256,384)
    const paper=c.createLinearGradient(-w/2,23,w/2,-17)
    paper.addColorStop(0,'rgba(64,31,3,.169)')
    paper.addColorStop(.38,'rgba(255,224,165,.087)')
    paper.addColorStop(.91,'rgba(52,37,4,.024)')
    paper.addColorStop(1,'rgba(54,38,7,.11)')
    c.fillStyle=paper;c.fillRect(-128,-192,256,384)
    function stroke(x:number,y:number,w:number,h:number,tilt:number){
      c.save();c.translate(x,y);c.rotate(tilt)
      c.beginPath();c.moveTo(0,0);c.bezierCurveTo(.22*w,-.52*h,.83*w,-.271*h,w,0)
      c.bezierCurveTo(.67*w,.29*h,.23*w,.48*h,0,0);c.fill()
      c.restore()
    }
    for(let i=0;i<2710;i++){
      c.fillStyle=rand()>.54?'rgba(255,228,168,.18)':'rgba(56,37,24,.13)'
      const x=rand()*w-w/2,y=rand()*h-h/2
      if(i<125)stroke(x,y,2.11+rand()*9,1.71,.221+rand()*2.62)
      else c.fillRect(x,y,1+rand(),.78+rand()*2.75)
    }
    function type(label:string,x:number,y:number,size:number,black:string=ink){
      c.save();c.translate(x,y);c.rotate(.049*rand()-.026)
      c.fillStyle=black;c.textAlign='center';c.textBaseline='middle'
      c.font='bold '+size+'px WorldText';c.fillText(label,0,0)
      c.restore()
    }
    c.strokeStyle=rule;c.fillStyle=rule;c.globalAlpha=.863
    c.lineWidth=row===3?3.4:2.68
    if(row===1){
      c.beginPath();c.arc(.5,-1.5,87,0,Math.PI*2);c.stroke()
      c.lineWidth=1.15;c.beginPath();c.arc(1,-2,82,.053,6.35);c.stroke()
      c.beginPath();c.arc(-94,-81,4.3,0,Math.PI*2);c.fill()
      c.beginPath();c.arc(94,81,4.3,0,Math.PI*2);c.fill()
    }else{
      c.strokeRect(8.5-w/2,8-h/2,w-17,h-16)
      c.lineWidth=1.12;c.strokeRect(14-w/2,13.1-h/2,w-28,h-26)
      if(row===3)for(const side of [-1,1])for(const sign of [-1,1]){
         c.beginPath();c.arc(side*(w*.5-14),sign*(h*.5-13),16,(side===-1?sign===-1?0:1.5:sign===-1?.5:1)*Math.PI,(side===-1?sign===-1?.5:2:sign===-1?1:1.5)*Math.PI);c.stroke()
      }
    }
    c.globalAlpha=1
    if(row===1||row===2){
      const size=row===1?63:77
      type(mark[0],-size*.533,-3,size)
      type(mark[1],size*.518,-4,size)
      c.fillStyle=rule
      const y=(row===1?46:56)
      stroke(0,y,37,4,-.103);stroke(3,y-1,29,13,-.321)
      stroke(-1,y,36,4,Math.PI+.037);stroke(-3,y,24,11,Math.PI+.377)
    }else{
      const size=row===0?95:86
      type(mark[0],-5+rand()*6,-72,size)
      type(mark[1],-6+rand()*6,32,size)
      c.save();c.translate(row===0?42:12,111);c.rotate(rand()*.26-.091)
      const stamp=ground==='#763322'||ground==='#254345'?ink:'#9b3623'
      c.fillStyle=stamp;c.fillRect(-17,-18,34,36)
      type('汀',.2,-.7,28,stamp===ink?ground:'#ead098');c.restore()
      if(!row){c.fillStyle=rule;stroke(-53,113,62,3,-.084);stroke(-48,113,31,12,-.39);stroke(-36,111,38,17,.203)}
    }
    c.fillStyle=ground;c.globalAlpha=.47
    for(let k=0;k<1058;k++)c.fillRect(w*(rand()-.5),h*(rand()-.5),.83+rand(),.92+rand()*1.3)
    c.restore()
  }
 })
 texture.flipY=false;texture.anisotropy=8;return texture
}
export function paperCoordinates(o:T.Mesh,serial:number){
 if(!Number.isInteger(serial)||serial<0||serial>=24)throw Error('unknown caddy label')
 const row=Math.floor(serial/6),col=serial%6
 const width=[188,224,224,159][row],height=[324,202,169,324][row]
 const source=o.geometry.getAttribute('uv')
 const target=new T.BufferAttribute(new Float32Array(2*source.count),2)
 for(let i=0;i<source.count;i++){
    target.setXY(i,(col*256+128+width*(source.getX(i)-.5))/1536,(row*384+192+height*(source.getY(i)-.5))/1536)
 }
 const g=o.geometry.clone()
 g.setAttribute('uv',target);o.geometry=g
}
