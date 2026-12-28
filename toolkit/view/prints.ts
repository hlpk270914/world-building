import * as T from 'three'
import {canvasMap} from './core'
const cream='#fff0ca',green='#133e3c',red='#d45e38',gold='#f7ad36'
const design:Record<string,[number,number]>={'name':[1410,228],'lake print':[640,786],timetable:[640,1232],'stop face':[512,512],directions:[418,720],way:[920,114]}
export function print(o:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>){
 const k=o.userData.worldID as string
 if(!design[k])return null
 const [w,h]=design[k]
 const map=canvasMap(w,h,c=>{
  function rect(x:number,y:number,a:number,b:number,color:string){c.fillStyle=color;c.fillRect(x,y,a,b)}
  function disc(x:number,y:number,r:number,color:string){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
  function label(s:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='center',weight=700){
    c.font=weight+' '+size+'px WorldText';c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(s,x,y)
  }
  function line(points:number[][],color:string,thick:number){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=thick;c.stroke()}
  function bus(x:number,y:number,r:number,fg:string,bg:string){
    c.save();c.translate(x,y);c.scale(r/80,r/80);c.fillStyle=fg;c.beginPath();c.roundRect(-60,-64,120,116,22);c.fill()
    rect(-50,-36,100,49,bg);rect(-27,-53,54,7,bg)
    for(const s of [-1,1]){disc(39*s,32,10,bg);rect(40*s-8,43,16,24,fg)}
    c.restore()
  }
  if(k==='name'){
    rect(0,0,w,h,green);rect(0,0,230,h,gold)
    bus(115,114,89,green,gold)
    label('汀 岸',506,116,151,cream)
    line([[743,35],[743,193]],'#86a89c',4);label('TING  AN',932,93,68,cream)
    label('L A K E S I D E',931,159,31,cream)
    rect(1165,20,223,h-40,cream);label('07',1276,108,138,green)
  }else if(k==='way'){
    rect(0,0,w,h,cream);label('环 湖 线     LAKE LOOP      →',460,52,60,green)
  }else if(k==='stop face'){
    disc(256,256,256,green);disc(256,256,242,cream);disc(256,256,223,red)
    label('07',256,207,238,cream,'center',800);label('环 湖 线',256,382,52,cream)
  }else if(k==='directions'){
    rect(0,0,w,h,cream);rect(0,0,w,195,green)
    label('汀  岸',209,72,90,cream);label('T I N G   A N',209,154,39,cream)
    line([[70,244],[70,561]],green,10)
    ;['西  码  头','汀       岸','青 山 路','松 林 口'].forEach((s,i)=>{
      const y=248+102*i;disc(70,y,i===1?34:18,i===1?red:green);disc(70,y,9,cream);label(s,233,y,49,green)
    });rect(0,608,w,112,gold);label('首班   06 10',207,662,51,green)
  }else if(k==='lake print'){
    rect(0,0,w,h,'#eebd76');disc(405,295,132,'#f8eac7')
    for(let j=0;j<5;j++){
      c.fillStyle=['#cea178','#987f68','#6a7771','#336261',green][j]
      c.beginPath();c.moveTo(0,h)
      for(let x=0;x<=w;x+=4)c.lineTo(x,311+j*69+Math.cos(.011*x+j)*44+Math.sin(.039*x+j)*15+Math.sin(.115*x+1.5*j)*4)
      c.lineTo(w,h);c.fill()
    }
    rect(0,578,w,h,'#316a70');for(let i=0;i<40;i++)rect(342+Math.sin(i*3)*66,584+i*4,113+(i%5)*8,2,'#dcb277')
    label('湖  畔',58,97,94,green,'left');label('A  M O R N I N G   B Y   T H E   L A K E',64,182,23,green,'left')
    label('07    /    SUMMER ROUTE',55,731,30,cream,'left')
  }else{
    rect(0,0,w,h,cream);rect(0,0,w,180,green);rect(0,0,139,180,gold);label('07',69,84,94,green)
    label('汀 岸   /   环湖线',378,65,55,cream);label('TING AN    •    LAKE LOOP',368,130,29,cream)
    rect(22,202,596,354,'#e4dec5')
    line([[22,260],[197,393],[262,365],[401,410],[618,305]],'#7aafae',72)
    for(let i=0;i<9;i++)line([[46+i*60,204],[63+i*60,549]],cream,7)
    line([[54,486],[179,331],[302,277],[482,333],[557,467]],green,12)
    ;[[54,486],[179,331],[302,277],[482,333],[557,467]].forEach(([x,y],i)=>{disc(x,y,18,i===1?red:green);disc(x,y,7,cream)})
    rect(22,592,596,76,green);label('发 车 时 刻     /    DEPARTURES',320,626,33,cream)
    for(let i=0;i<8;i++){
      if(i%2===1)rect(22,675+i*56,596,56,'#ece2cb')
      label(String(6+2*i).padStart(2,'0'),78,702+i*56,34,i===0?red:green)
      label(i%2?'00       20       40       55':'10       25       40       50',373,702+i*56,31,green)
    }
    rect(22,1143,596,6,red);label('沿 湖 公 共 汽 车      /      LOCAL TRANSIT',320,1184,24,green)
  }
 })
 map.flipY=false
 const mat=new T.MeshStandardMaterial({name:'printed '+k,map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.16,roughness:.56,alphaTest:k==='stop face'?.8:0,side:T.DoubleSide})
 o.material=mat;o.castShadow=false
 return mat
}
