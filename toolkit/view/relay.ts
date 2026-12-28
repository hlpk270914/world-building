import * as T from 'three'
import type {Fx,Context} from './core'
import {batch,eachMesh} from './core'
export function decorate(ctx:Context):Fx {
 const {world,scene}=ctx
 const hinge=world.getObjectByName('hinge')!
 if(!hinge||Math.abs(hinge.position.x+.449)>.0001)throw Error('hinge pivot')
 const p=new T.PointLight('#ffb351',1.72,2);p.position.set(.05,.876,.03);scene.add(p)
 const material=new T.MeshStandardMaterial({color:0xbdbbb5,roughness:.87})
 eachMesh(world,o=>{o.castShadow=o.receiveShadow=true;if(ctx.gray)o.material=material})
 if(!ctx.skipBatch)batch(world)
 return {tick(t,open){hinge.rotation.y=open?-1.06-.04*Math.sin(t*1.57):0;p.intensity=open?1.32:0},dispose(){}}
}
