"""Repair only zero/undefined Mikk tangents on ultra-thin bevel triangles.
A valid direction and handedness must be supported by the actual UV derivative.
Keep the original exporter stream. No unindexed, compressed or sparse accessors.
"""
import struct,json,math
from mathutils import Vector
def recover(source,dest):
    data=bytearray(source.read_bytes())
    n=struct.unpack_from('<I',data,12)[0]
    meta=json.loads(data[20:20+n])
    base=n+28
    def access(i,fmt):
        a=meta['accessors'][i]
        assert 'sparse' not in a
        view=meta['bufferViews'][a['bufferView']]
        start=base+view.get('byteOffset',0)+a.get('byteOffset',0)
        st=struct.Struct('<'+fmt);stride=view.get('byteStride',st.size)
        return lambda k:st.unpack_from(data,start+k*stride),lambda k,v:st.pack_into(data,start+k*stride,*v),a['count']
    repaired={}
    for mesh in meta['meshes']:
        for p in mesh['primitives']:
            a=p['attributes']
            if 'TANGENT' not in a:continue
            tang,put,count=access(a['TANGENT'],'4f')
            missing={i for i in range(count) if sum(x*x for x in tang(i)[:3])<.000001}
            if not missing:continue
            repaired[mesh.get('name',str(a['POSITION']))]=len(missing)
            pos=access(a['POSITION'],'3f')[0];uv=access(a['TEXCOORD_0'],'2f')[0];norm=access(a['NORMAL'],'3f')[0]
            index=p['indices'];get,_,total=access(index,{5121:'B',5123:'H',5125:'I'}[meta['accessors'][index]['componentType']])
            best={}
            for i in range(0,total,3):
                ids=[get(i+k)[0] for k in range(3)];keys=missing.intersection(ids)
                if not keys:continue
                a0,b,c=[Vector(pos(k)) for k in ids]
                f,g,h=[Vector(uv(k)) for k in ids]
                u=g-f;v=h-f;div=u.x*v.y-u.y*v.x
                if abs(div)<1e-16:continue
                ds=((b-a0)*v.y-(c-a0)*u.y)/div
                dt=((c-a0)*u.x-(b-a0)*v.x)/div
                for k in keys:
                    normal=Vector(norm(k))
                    tt=ds-normal*ds.dot(normal)
                    if tt.length<1e-10 or k in best and best[k]>=abs(div):continue
                    tt.normalize();hand=1 if normal.cross(tt).dot(dt)>0 else -1
                    put(k,(*tt,hand));best[k]=abs(div)
            if len(best)!=len(missing):raise RuntimeError('Degenerate UV in '+mesh['name']+' has no tangent basis')
    dest.write_bytes(data)
    return repaired
