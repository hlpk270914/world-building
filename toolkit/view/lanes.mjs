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
 // Animations and sparse morph payloads often have no GL target.
 // Collect their element width from the accessors. Rearrange only the
 // byte stream for transport. Embedded images stay byte aligned.
 const content=new Map()
 function mark(i,kind){
   if(!Number.isInteger(i)||i<0)return
   content.set(i,!content.has(i)||content.get(i)===kind?kind:0)
 }
 for(const v of gltf.accessors||[]){
   mark(v.bufferView,v.componentType===5126?4:0)
   if(v.sparse){
     const k=v.sparse.indices
     mark(k.bufferView,k.componentType===5123?-2:k.componentType===5125?-4:0)
     mark(v.sparse.values.bufferView,v.componentType===5126?4:0)
   }
 }
 for(const m of gltf.images||[])mark(m.bufferView,0)
 const inferred=new Map([...content].map(([i,k])=>[gltf.bufferViews[i],k]))
 const groups=new Map()
 let after=offset
 for(const v of [...gltf.bufferViews].sort((a,b)=>(a.byteOffset||0)-(b.byteOffset||0))){
   const extra=!v.target&&inferred.get(v)
   if(v.buffer||v.extensions||(!extra&&![34962,34963].includes(v.target)))continue
   const width=v.byteStride||Math.abs(extra)||(v.target===34963?2:4),start=offset+(v.byteOffset||0),length=v.byteLength
   if(length%width||width>252||width<2)continue
   if(start<after||start+length>bytes.length)throw Error('invalid or overlapping GLB views')
   after=start+length
   const key=v.target===34963||extra<0?-width:width
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push([start,length])
 }
 // These buffers hold only private scratch between transpose passes.
 // All bytes are copied back into the caller's view before we return.
 let input=new Uint8Array(0),output=new Uint8Array(0)
 const release=()=>{
    if(typeof input.buffer.transfer==='function'&&input.length){
       input.buffer.transfer(0)
       output.buffer.transfer(0)
    }
 }
 for(const [key,items] of groups){
   // Index deltas and interleaved vertices profit from prediction. The
   // tightly packed skin and morph streams use a plain four-byte transpose.
   const width=Math.abs(key),delta=key<0||width>=8
   for(let next=0;next<items.length;){
     let length=0,from=next
     while(next<items.length&&(next===from||length+items[next][1]<=4194304))length+=items[next++][1]
     if(input.length<length){release();input=new Uint8Array(length);output=new Uint8Array(length)}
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
 release()
 return bytes
}

// A JSON string embedded in a UTF-8 HTML script. Five input bytes
// become three two-byte units. Each unit is either two printable
// ASCII digits (excluding quote, backslash, '<') or one two-byte UTF-8
// scalar. The decoder never normalises display text. Header is % and
// five ASCII digits giving byte count in little-endian radix 92.
// 10322³ > 2⁴⁰. The intermediates are all exact integers in JS.
const symbols=Uint8Array.from(Array.from({length:95},(_,k)=>k+32)
 .filter(k=>k!==34&&k!==60&&k!==92))
const unmap=new Int16Array(128).fill(-1)
for(let i=0;i<symbols.length;i++)unmap[symbols[i]]=i
const radix=10322,pairs=92*92,wide=176
function nonAscii(n){
 // Skip the Arabic letter mark. No Unicode directional controls in data.
 const c=n-pairs+wide
 return c<0x61c?c:c+1
}
export function pageText(bytes){
 const size=bytes.length
 if(!(bytes instanceof Uint8Array)||size>0xffffffff)throw Error('invalid page buffer')
 const data=new Uint8Array(6+6*Math.ceil(size/5))
 data[0]=37
 for(let k=1,v=size;k<6;k++,v=Math.floor(v/92))data[k]=symbols[v%92]
 for(let i=0,k=6;i<size;i+=5){
   let v=bytes[i]+256*(bytes[i+1]||0)+65536*(bytes[i+2]||0)+16777216*(bytes[i+3]||0)+4294967296*(bytes[i+4]||0)
   for(let j=0;j<3;j++){
      const n=v%radix
      v=Math.floor(v/radix)
      if(n<pairs){data[k++]=symbols[n%92];data[k++]=symbols[Math.floor(n/92)]}
      else {
       const code=nonAscii(n)
       data[k++]=192|(code>>>6)
       data[k++]=128|(code&63)
      }
   }
 }
 return new TextDecoder('utf-8',{fatal:true}).decode(data)
}
export function pageBytes(text){
 if(typeof text!=='string'||text[0]!=='%'||text.length<6)throw Error('invalid packed page header')
 let size=0
 for(let j=5;j>=1;j--){
   const code=text.charCodeAt(j)
   if(!(code<128&&unmap[code]>=0))throw Error('invalid packed page header')
   size=92*size+unmap[code]
 }
 const groups=Math.ceil(size/5),n=text.length-6
 if(size>0xffffffff||n<3*groups||n>6*groups)throw Error('invalid packed page size')
 const out=new Uint8Array(size)
 let i=6,k=0
 for(let g=0;g<groups;g++){
   let v=0,place=1
   for(let j=0;j<3;j++){
     const a=text.charCodeAt(i++)
     let digit
     if(a<128){
       const b=text.charCodeAt(i++)
       if(!(unmap[a]>=0&&b<128&&unmap[b]>=0))throw Error('invalid packed page digit')
       digit=unmap[a]+92*unmap[b]
     }else{
       digit=pairs+a-wide-(a>0x61c?1:0)
       if(!(a>=wide&&a!==0x61c&&digit<radix))throw Error('invalid packed page digit')
     }
     v+=place*digit;place*=radix
   }
   if(v>=1099511627776)throw Error('non-canonical packed word')
   for(let j=0;j<5&&k<size;j++){out[k++]=v&255;v=Math.floor(v/256)}
   if(v)throw Error('non-canonical page padding')
 }
 if(i!==text.length)throw Error('packed page trailing data')
 return out
}
