// A single metre-valued motion function for the skiff, sound mixer and wave field.
// All rotations have an integer number of periods per transit. The return is
// behind two lock gates whose doors close only when the bow and oar are clear.
import {Vector3,Euler} from 'three'
const tau=2*Math.PI
export const mod=(a,b)=>((a%b)+b)%b
function clock(t,boat){
 return mod(t,boat.period)*tau/boat.period
}
export function ferryPosition(t,boat){
 const phase=clock(t,boat),elapsed=mod(t+(boat.offset||0),boat.period)
 return new Vector3(boat.from+(boat.to-boat.from)*elapsed/boat.period,
  .011*Math.sin(phase*18)+.005*Math.sin(phase*32),boat.z+.101*Math.sin(phase*3))
}
export function stroke(t,boat){
 const phase=mod(t-boat.oarPhase,boat.oarCycle)/boat.oarCycle,w=phase*tau
 return {phase,yaw:.063+.222*Math.cos(w),angle:-.45-.216*Math.sin(w-.076),roll:.48*Math.cos(w+.12)}
}
export function boatPose(t,boat){
 const s=stroke(t,boat),p=clock(t,boat)
 return {position:ferryPosition(t,boat),s,tilt:new Euler(.024*Math.sin(27*p)+.017*Math.sin(s.phase*tau),.029*Math.sin(3*p),.008*Math.cos(p*15)),
  rotation:new Euler(s.roll,s.yaw,s.angle,'YZX')}
}
export function animateBoat(hull,oar,boat,t){
 const {position,s,tilt,rotation}=boatPose(t,boat)
 hull.position.copy(position);hull.rotation.copy(tilt)
 oar.rotation.copy(rotation);hull.updateMatrixWorld()
 return s
}
export function blade(t,boat){
 const {position,tilt,rotation}=boatPose(t,boat)
 const pin=new Vector3().fromArray(boat.pin)
 let low
 const [end,width,thickness,bevel]=boat.blade
 // The outer cap is rounded. Test the supporting corners of the bevel's
 // inset core and offset down along the support normal by the bevel radius.
 for(const j of [-1,1])for(const k of [-1,1]){
  const p=new Vector3(end-bevel,j*(.5*width-bevel),k*(.5*thickness-bevel)).applyEuler(rotation).add(pin).applyEuler(tilt).add(position)
  p.y-=bevel
  if(!low||p.y<low.y)low=p
 }
 return low
}
const saved=new WeakMap()
export function impacts(boat){
 if(!boat||!boat.pin)return []
 if(saved.has(boat))return saved.get(boat)
 const n=Math.round(boat.period/boat.oarCycle)
 if(!Number.isInteger(n)||n<1||Math.abs(n*boat.oarCycle-boat.period)>1e-6)throw Error('Choose whole strokes per transit.')
 const out=[]
 for(let i=0;i<n*32;i++){
  let a=i*boat.period/(n*32),b=(i+1)*boat.period/(n*32)
  const was=blade(a,boat).y<0
  if(was===(blade(b,boat).y<0))continue
  for(let j=0;j<21;j++){
    const mid=(a+b)*.5
    if((blade(mid,boat).y<0)===was)a=mid
    else b=mid
  }
  const at=(a+b)*.5,point=blade(at,boat)
  if(Math.abs(point.y)>.00001)throw Error('blade contact')
  out.push({what:was?'lift':'oar',at,point:point.toArray(),cycle:boat.period})
 }
 if(out.length!==2*n)throw Error('missed stroke')
 saved.set(boat,out)
 return out
}
export function recentHits(t,boat,count=9){
 const hits=impacts(boat)
 const k=hits.findLastIndex(e=>e.at<=mod(t,boat.period))
 return Array.from({length:count},(_,i)=>{
  const e=hits[mod(k-i,hits.length)]
  return {...e,age:mod(t-e.at,boat.period)+Math.floor(i/hits.length)*boat.period}
 })
}
