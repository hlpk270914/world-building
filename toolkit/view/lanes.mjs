// Static visibility is identical at each time. A single copy serves
// all hours. Split RGB and visibility into IEEE-754 byte planes so
// the exponents can share DEFLATE history, without quantizing values.
export function lightingLanes(data,hours,readBack=false){
  if(!Number.isInteger(hours)||hours<1||hours>256)throw Error('invalid light frame count')
  const slice=data.length/(readBack?4*(3*hours+1):16*hours)
  if(!Number.isSafeInteger(slice)||slice<=0)throw Error('invalid light grid')
  const n=hours*slice,pitch=3*n+slice
  const out=new Uint8Array(readBack?16*n:4*pitch)
  for(let pixel=0;pixel<n;pixel++){
    for(let c=0;c<4;c++){
       const packed=c*n+(c===3?pixel%slice:pixel),full=16*pixel+4*c
       for(let byte=0;byte<4;byte++){
          const index=packed+byte*pitch
          if(readBack)out[full+byte]=data[index]
          else if(c===3&&pixel>=slice){
             if(out[index]!==data[full+byte])throw Error('sky visibility changed between time slices')
          }else out[index]=data[full+byte]
       }
    }
  }
  return out
}

// Groups with the same interleave can share DEFLATE history. Locations come
// from the untouched JSON header. Neither glTF images nor padding change.
export function lanes(bytes,inverse=false){
 const h=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 if(h.getUint32(0,true)!==0x46546c67||h.getUint32(4,true)!==2||h.getUint32(8,true)!==bytes.byteLength)throw Error('expected GLB v2')
 const size=h.getUint32(12,true)
 const gltf=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+size)))
 if(!gltf.bufferViews?.length)return bytes
 const offset=28+size
 if(h.getUint32(offset-4,true)!==0x004e4942)throw Error('expected binary chunk')
 const groups=new Map()
 let after=offset
 for(const v of [...gltf.bufferViews].sort((a,b)=>(a.byteOffset||0)-(b.byteOffset||0))){
   if(v.buffer||v.extensions||![34962,34963].includes(v.target))continue
   const width=v.byteStride||(v.target===34963?2:4),start=offset+(v.byteOffset||0),length=v.byteLength
   if(length%width||width>252||width<2)continue
   if(start<after||start+length>bytes.length)throw Error('invalid or overlapping GLB views')
   after=start+length
   const key=v.target===34963?-width:width
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push([start,length])
 }
 let input=new Uint8Array(0),output=new Uint8Array(0)
 for(const [key,items] of groups){
   // Index deltas and interleaved vertices profit from prediction. The
   // tightly packed skin and morph streams use a plain four-byte transpose.
   const width=Math.abs(key),delta=key<0||width>=8
   for(let next=0;next<items.length;){
     let length=0,from=next
     while(next<items.length&&(next===from||length+items[next][1]<=4194304))length+=items[next++][1]
     if(input.length<length){input=new Uint8Array(length);output=new Uint8Array(length)}
     let n=0
     for(let i=from;i<next;i++){
       const [start,len]=items[i]
       input.set(bytes.subarray(start,start+len),n)
       n+=len
     }
     let k=0
     for(let i=0;i<width;i++){
       let prev=0
       if(!inverse){
         for(let j=i;j<length;j+=width){
           const t=input[j]
           output[k++]=delta?t-prev:t
           prev=t
         }
       }else{
         for(let j=i;j<length;j+=width){
           const t=input[k++]
           output[j]=delta?prev+t:t
           prev=output[j]
         }
       }
     }
     n=0
     for(let i=from;i<next;i++){
       const [start,len]=items[i]
       bytes.set(output.subarray(n,n+len),start)
       n+=len
     }
   }
 }
 return bytes
}

// Binary in a double-quoted JSON string inside <script type="application/json">.
// 91 printable characters remain after removing the double quote, backslash,
// and '<'. A pair carries exactly 13 bits. This is a fixed-width format,
// not the variable-rate basE91 codec. Header !A..M counts zero padding bits.
const digits=Uint8Array.from(Array.from({length:94},(_,i)=>i+33)
 .filter(c=>c!==34&&c!==60&&c!==92))
export function text13(bytes){
 const groups=Math.ceil(bytes.length*8/13)
 const text=new Uint8Array(groups*2+2)
 text[0]=33;text[1]=65+groups*13-bytes.length*8
 let bits=0,acc=0,k=0
 for(let i=2;i<text.length;i+=2){
   while(bits<13){
     acc|=(bytes[k++]||0)<<bits
     bits+=8
   }
   const pair=acc&8191
   text[i]=digits[pair%91]
   text[i+1]=digits[Math.floor(pair/91)]
   bits-=13;acc>>>=13
 }
 return new TextDecoder().decode(text)
}
export function bytes13(text){
 const pad=text.charCodeAt(1)-65,n=text.length-2
 const size=(n/2*13-pad)/8
 if(text[0]!=='!'||n<0||n%2||pad<0||pad>12||!Number.isSafeInteger(size)||size<0)throw Error('invalid packed page header')
 const code=new Uint8Array(128);code.fill(255)
 for(let i=0;i<91;i++)code[digits[i]]=i
 const bytes=new Uint8Array(size)
 let bits=0,acc=0,k=0
 for(let i=2;i<text.length;i+=2){
   const a=code[text.charCodeAt(i)],b=code[text.charCodeAt(i+1)],pair=a+91*b
   if(!(a<91&&pair<8192))throw Error('invalid packed page digits')
   acc|=pair<<bits;bits+=13
   while(bits>=8&&k<size){bytes[k++]=acc&255;bits-=8;acc>>>=8}
 }
 if(acc||bits!==pad)throw Error('non-canonical page padding')
 return bytes
}
