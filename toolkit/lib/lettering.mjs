// A fixed-layout adapter for the exact OFL-licensed CJK font in the
// locked Blender build. Do not apply these offsets to other WOFF2 files.
// Keep glyph IDs, retained charstrings, hints, metrics and shaping tables.
// Rebuild the character maps and replace unused outlines with endchar.
// See manual/references.json for the WOFF2, CFF, cmap and GSUB sources.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {brotliCompressSync,brotliDecompressSync,constants} from 'node:zlib'

const sourceID='264ed9286faf7d057e44574c98bb7ea566d337095474fadb1e6fe3bcad2d982b'
const digest=b=>createHash('sha256').update(b).digest('hex')
export const displayFamily='Quay Sans CJK SC'
const text=s=>Buffer.from(s,'utf16le').swap16()

// CFF INDEX offsets are one-based.
function index(b,at){
 const n=b.readUInt16BE(at),width=b[at+2],base=at+3+(n+1)*width-1
 const position=i=>base+b.readUIntBE(at+3+i*width,width)
 return {n,width,base,end:position(n),item:i=>b.subarray(position(i),position(i+1)),
    address:(i,j)=>b.writeUIntBE(j-base,at+3+i*width,width)}
}
function tables(bytes){
 assert.equal(bytes.subarray(0,8).toString(),'wOF2OTTO')
 assert.equal(bytes.readUInt16BE(12),16)
 assert.equal(bytes.readUInt32BE(8),bytes.length)
 let at=48,size=0
 const map=new Map()
 // Exact indices and implicit lengths for this untransformed OTTO file.
 for(const flag of [25,13,26,27,28,6,14,0,1,2,3,4,5,7,23,24]){
   assert.equal(bytes[at++],flag,'font table layout changed')
   let n=0,b
   do{b=bytes[at++];n=n*128+(b&127)}while(b&128)
   map.set(flag,[size,size+n])
   size+=n
 }
 const data=brotliDecompressSync(bytes.subarray(at,at+bytes.readUInt32BE(20)))
 assert.equal(data.length,size)
 const get=flag=>data.subarray(...map.get(flag))
 return {header:Buffer.from(bytes.subarray(0,at)),data,cff:get(13),name:get(5),cmap:get(0),gsub:get(28),head:get(1)}
}
function rename(cff,name){
 const names=index(cff,4),dict=index(cff,names.end),strings=index(cff,dict.end)
 assert.equal(names.item(0).toString(),'NotoSansCJKsc-Regular')
 assert.equal(dict.item(0).readUInt16BE(55),0x3795)
 function change(b){
   assert.equal(b.subarray(0,4).toString(),'Noto')
   b.write('Quay',0)
 }
 change(names.item(0))
 for(let i=3;i<strings.n;i++)change(strings.item(i))
 // Retain the original licence, copyright and trademark notices.
 for(let i=0;i<name.readUInt16BE(2);i++){
    const k=6+i*12,id=name.readUInt16BE(k+6)
    const start=name.readUInt16BE(4)+name.readUInt16BE(k+10)
    const bytes=name.subarray(start,start+name.readUInt16BE(k+8))
    if([1,3,4,6].includes(id)){
       for(const [from,to] of [['Noto','Quay'],['GOOG','WBLD'],['ADOBE','BUILD']]){
          const off=bytes.indexOf(text(from))
          if(off!==-1)text(to).copy(bytes,off)
       }
       assert(bytes.includes(text('Quay')))
    }
 }
}

function chars(cmap){
 const off=cmap.readUInt32BE(16)
 assert.equal(cmap.readUInt16BE(off),12)
 const out=new Map()
 for(let i=0;i<cmap.readUInt32BE(off+12);i++){
    const p=off+16+i*12,a=cmap.readUInt32BE(p),end=cmap.readUInt32BE(p+4),glyph=cmap.readUInt32BE(p+8)
    for(let code=a;code<=end;code++)out.set(code,glyph+code-a)
 }
 return out
}
function narrow(cmap,wanted,keep){
 const map=chars(cmap),varStart=cmap.readUInt32BE(24)
 assert.equal(cmap.readUInt16BE(varStart),14)
 for(let i=0;i<cmap.readUInt32BE(varStart+6);i++){
    const p=varStart+10+i*11,a=cmap.readUInt32BE(p+3),b=cmap.readUInt32BE(p+7)
    if(a)for(let j=0;j<cmap.readUInt32BE(varStart+a);j++){
       const k=varStart+a+4+j*4
       for(let v=0;v<=cmap[k+3];v++)wanted.add(cmap.readUIntBE(k,3)+v)
    }
    if(b)for(let j=0;j<cmap.readUInt32BE(varStart+b);j++){
       const k=varStart+b+4+j*5
       wanted.add(cmap.readUIntBE(k,3))
       keep.add(cmap.readUInt16BE(k+3))
    }
 }
 const groups=[],selected=[]
 for(const [u,id] of map)if(wanted.has(u)){
   keep.add(id)
   selected.push([u,id])
   const g=groups.at(-1)
   if(g&&g[1]+1===u&&id-u===g[2]-g[0]&&u!==65536)g[1]=u
   else groups.push([u,u,id])
 }
 // Both platform records share the same format 4 and 12 subtables.
 // Retain subtable positions so all table directory lengths stay exact.
 const a=cmap.readUInt32BE(8),b=cmap.readUInt32BE(16)
 assert.equal(a,211)
 assert.equal(b,46749)
 assert.equal(cmap.readUInt32BE(40),a)
 assert.equal(cmap.readUInt32BE(48),b)
 const bmp=groups.filter(g=>g[0]<65535).concat([[65535,65535,0]])
 const n=bmp.length,q=Math.floor(Math.log2(n)),power=2**q
 if(16+8*n>b-a||16+12*groups.length>cmap.length-b)return null
 cmap.fill(0,a)
 const put=(i,v)=>cmap.writeUInt16BE(v,a+2*i)
 ;[4,16+8*n,0,2*n,2*power,q,2*(n-power)].forEach((v,i)=>put(i,v))
 for(const [k,[start,end,id]] of bmp.entries()){
    put(7+k,end);put(8+n+k,start);put(8+2*n+k,(id-start)&65535)
 }
 cmap.writeUInt16BE(12,b)
 cmap.writeUInt32BE(16+groups.length*12,b+4)
 cmap.writeUInt32BE(groups.length,b+12)
 groups.forEach((g,i)=>g.forEach((v,j)=>cmap.writeUInt32BE(v,b+16+i*12+4*j)))
 assert.deepEqual([...chars(cmap)],selected,'font map mismatch')
 return selected.length
}

// Include every possible locale form, alternate and ligature reached by
// an included base glyph, even for rules disabled in the current locale.
// Context rules only dispatch to lookups already traversed here.
function substitutions(b,keep){
 const u=i=>b.readUInt16BE(i)
 function coverage(p){
   const n=u(p+2),ids=[]
   if(u(p)===1)return Array.from({length:n},(_,j)=>u(p+4+2*j))
   assert.equal(u(p),2)
   for(let i=0;i<n;i++){
      const a=p+4+6*i
      assert.equal(u(a+4),ids.length)
      for(let id=u(a);id<=u(a+2);id++)ids.push(id)
   }
   return ids
 }
 const lookups=u(8)
 let old
 do{
   old=keep.size
   for(let i=0;i<u(lookups);i++){
      const lookup=lookups+u(lookups+2+2*i)
      for(let j=0;j<u(lookup+4);j++){
         let type=u(lookup),at=lookup+u(lookup+6+2*j)
         if(type===7){type=u(at+2);at+=b.readUInt32BE(at+4)}
         const format=u(at)
         if(type===6&&format===3)continue
         assert(type===1&&[1,2].includes(format)||[3,4].includes(type)&&format===1,'font lookup changed')
         const ids=coverage(at+u(at+2))
         for(const [k,id] of ids.entries())if(keep.has(id)){
            const arg=at+6+2*k
            if(type===1)keep.add(format===1?(id+u(at+4))&65535:u(arg))
            else{
               const set=at+u(arg)
               for(let h=0;h<u(set);h++){
                  const value=u(set+2+h*2)
                  keep.add(type===3?value:u(set+value))
               }
            }
         }
      }
   }
 }while(keep.size!==old)
}

export function lettering(file,source,{full=false}={}){
 assert.equal(digest(file),sourceID,'font not pinned')
 const original=()=>({bytes:file,report:{family:'Noto Sans CJK SC',modified:false,sourceID,bytes:file.length}})
 if(full)return original()
 const {header,data,cff,cmap,name,gsub,head}=tables(file)
 // Literal source, escaped Unicode literals and their normalised forms.
 const wanted=new Set()
 for(const [lo,hi] of [[32,255],[0x2000,0x206f],[0x3000,0x303f],[0xff01,0xffef]])for(let c=lo;c<=hi;c++)wanted.add(c)
 const s=source.replace(/\\u(?:\{([a-fA-F\d]{1,6})\}|([a-fA-F\d]{4}))/g,(match,a,b)=>{
    const n=Number.parseInt(a||b,16)
    return n<=0x10ffff?String.fromCodePoint(n):match
 })
 for(const str of [source,s,s.normalize(),s.normalize('NFD')])for(const char of str)wanted.add(char.codePointAt(0))
 const keep=new Set([0]),characters=narrow(cmap,wanted,keep)
 if(!characters)return original()
 substitutions(gsub,keep)
 rename(cff,name)
 const old=index(Buffer.from(cff),0x3795),dest=index(cff,0x3795)
 assert(old.n===65535&&old.width===3&&old.end===14191576)
 for(const id of keep)assert(Number.isInteger(id)&&id>=0&&id<old.n)
 let pos=dest.base+1
 for(let i=0;i<old.n;i++){
    dest.address(i,pos)
    if(keep.has(i)){
       const code=old.item(i)
       pos+=code.copy(cff,pos)
    }else cff[pos++]=14
 }
 dest.address(old.n,pos)
 // No other references use relative positions inside this INDEX. Preserve
 // FDArray, Private DICTs and subroutines at their original absolute offsets.
 assert(pos<=old.end)
 cff.fill(0,pos,old.end)
 for(const id of keep)assert(old.item(id).equals(dest.item(id)),'glyph changed')
 head.writeUInt32BE(0,8) // recomputed by the WOFF2 decoder
 const body=brotliCompressSync(data,{params:{[constants.BROTLI_PARAM_QUALITY]:6}})
 header.writeUInt32BE(body.length,20)
 const bytes=Buffer.concat([header,body,Buffer.alloc((4-((header.length+body.length)%4))%4)])
 bytes.writeUInt32BE(bytes.length,8)
 assert(tables(bytes).data.equals(data),'font stream round trip')
 if(bytes.length>=file.length)return original()
 const report={family:displayFamily,modified:true,sourceID,characters,glyphs:keep.size,originalBytes:file.length,bytes:bytes.length,sha256:digest(bytes)}
 return {bytes,report}
}
