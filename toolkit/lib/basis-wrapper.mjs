import assert from 'node:assert/strict'
import {read,sha} from './job.mjs'

// Local adaptation of the loader glue shipped in @three r188. No change to
// the transcoder binary. Use normal closures for the two synchronous Embind
// call conventions used by the pinned WASM, so worker scripts need no eval.
export function staticGlue(file){
 assert.equal(sha(file),'8478b5b6d6b74e7d3082b89f6417321d8d1dc0307f2b30d4484bb11b441696a1','Basis wrapper changed, re-audit the binding conventions')
 let src=read(file)
 function substitute(left,right,text){
   const i=src.indexOf(left),j=src.indexOf(right,i)
   assert(i>=0&&j>i)
   src=src.slice(0,i)+text+src.slice(j)
 }
 substitute('function newFunc(','var __embind_register_class_constructor=',`
 function craftInvokerFunction(name,types,receiver,invoke,target,isAsync){
    if(types.length<2||isAsync)throwBindingError("Unsupported basis binding");
    const method=types[1]!==null&&receiver!==null,stack=usesDestructorStack(types),first=method?1:2;
    function bridge(...args){
       if(args.length!==types.length-2)throwBindingError(name+" argument count mismatch");
       const finalizers=stack?[]:null,wire=[];
       for(let i=first;i<types.length;++i)wire.push(types[i].toWireType(finalizers,i===1?this:args[i-2]));
       const result=invoke(target,...wire);
       if(finalizers)runDestructors(finalizers);
       else for(let i=first;i<types.length;++i){const release=types[i].destructorFunction;if(release!==null)release(wire[i-first]);}
       if(types[0].name!=="void")return types[0].fromWireType(result);
    }
    Object.defineProperty(bridge,'length',{value:types.length-2});
    return createNamedFunction(name,bridge);
 }
 `)
 substitute('var __emval_get_method_caller=','var __emval_get_module_property=',`
 var __emval_get_method_caller=(n,ptr,kind)=>{
    const types=emval_lookupTypes(n,ptr),ret=types.shift();
    return emval_addMethodCaller(function(receiver,func,destructors,location){
       const fields=[];
       for(const t of types){fields.push(t.readValueFromPointer(location));location+=t.argPackAdvance}
       const value=kind===1?Reflect.construct(func,fields):Reflect.apply(func,receiver,fields);
       if(!ret.isVoid)return emval_returnValue(ret,destructors,value);
    });
 };
 `)
 substitute('var emval_get_global=','var __emval_get_global=', 'var emval_get_global=()=>globalThis;')
 assert(!/newFunc\(|\beval\s*\(|\bFunction\s*\(/.test(src))
 return Buffer.from('/* r188 Basis loader · static local Embind adapter */\n'+src).toString('base64')
}
