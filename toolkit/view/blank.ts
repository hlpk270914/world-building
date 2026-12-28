import type {Fx,Context} from './core'
export function decorate({world}:Context):Fx {
 const p=world.getObjectByName('ruler')
 return {tick(_,on){if(p)p.visible=on},dispose(){}}
}
