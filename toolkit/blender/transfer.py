"""CPU single diffuse bounce cache on an irregularly occluded Cartesian grid.
Store first-order RGB radiance and sky visibility. No direct sun, mobile lights, water,
doors, cloth, boat or actors are baked. Coordinates are Y-up. Data order x,y,z,t.
"""
import math,json,bpy,sys,struct
from mathutils import Vector as Vec
from mathutils.bvhtree import BVHTree
from pathlib import Path
from math import pi,sin,cos,sqrt
job=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
out=Path(job['output']);cfg=job['config']
def xyz(v):return Vec((v[0],-v[2],v[1]))
bpy.ops.wm.open_mainfile(filepath=job['source'],use_scripts=False,load_ui=False)
ctx=bpy.context;dg=ctx.evaluated_depsgraph_get()
P=[];F=[];C=[]
def mobile(o):
    while o:
        if o.get('dynamic'):return True
        o=o.parent
    return False
count=0
for obj in ctx.scene.objects:
    if obj.type!='MESH' or mobile(obj) or max(obj.dimensions)<.184:continue
    mat=obj.data.materials[0]
    if mat.name in ['glass','bar','glow','lampshade','wick','silk','ember','fern','linen','copper','gold']:continue
    o=obj.evaluated_get(dg);mesh=o.data
    start=len(P);count+=1
    M=o.matrix_world
    P.extend(M@p.co for p in mesh.vertices)
    F.extend(tuple(start+i for i in t.vertices) for t in mesh.loop_triangles)
    # Proxy reflectances are linear and conservative, independent of surface light.
    rgb=Vec(mat.diffuse_color[:3])
    if mat.name in ['beam','blackwood','lattice','deck','lightwood']:rgb*=.29
    elif mat.name in ['plaster','slate','roof','cobbles']:rgb*=.52
    C.extend([rgb]*len(mesh.loop_triangles))
bvh=BVHTree.FromPolygons(P,F,all_triangles=True,epsilon=.00001)
N=cfg['rays']
directions=[]
for i in range(N):
    z=1-2*(i+.5)/N;r=sqrt(1-z*z)
    phi=pi*(sqrt(5)-1)*i
    directions.append(Vec((r*sin(phi),r*cos(phi),z)))
def clear(p,d,r):return bvh.ray_cast(p,d,r)[0] is None
def lights(h,tint,color,lamps):
    phase=pi*(h-6)/12.
    sun=xyz([-cos(phase),max(.001,sin(phase)),.68]).normalized()
    return (sun,max(0,sin(phase))**.57*job['power'],Vec(color),tint,lamps)
day=[lights(*item) for item in cfg['states']]
fixed=[(xyz(p),p[3]) for p in cfg['lamps']]
size=cfg['shape'];mn=Vec(cfg['min']);mx=Vec(cfg['max'])
# Cosine-convolved first-order spherical projection. The constant term
# gives the spherical mean. The factor two on the directional term is
# 3 (the basis normalization) times 2/3 (the Lambertian convolution).
# Keep X, Y and Z in browser axes, including the handedness conversion.
fields=[bytearray() for state in day]
assert len(directions)==N and N>3
dirs=[(1.,2.*d.x,2.*d.z,-2.*d.y) for d in directions]
def probe(v):
    return [sum(w[j]*v(d) for d,w in zip(directions,dirs))/N for j in range(4)]
flat=probe(lambda d:1.)
vertical=probe(lambda d:1. if d.z>0 else 0.)
assert abs(flat[0]-1.)<1e-6 and max(abs(s) for s in flat[1:])<.036
assert abs(vertical[0]+vertical[2]-1.)<.04 and abs(vertical[0]-vertical[2])<.04
plane=[bytearray() for _ in range(4*len(day))]
for z in range(size[2]):
  for y in range(size[1]):
    for x in range(size[0]):
        coord=xyz([mn[j]+(mx[j]-mn[j])*k/(size[j]-1) for j,k in enumerate([x,y,z])])
        skyView=[0.]*4
        indirect=[[Vec((0.,0.,0.)) for _ in day] for _ in range(4)]
        for d,w in zip(directions,dirs):
            hit,n,idx,dist=bvh.ray_cast(coord,d,27.)
            if hit is None:
                if d.z>0:
                    for axis in range(4):skyView[axis]+=w[axis]
                continue
            if d.dot(n)>0:n=-n
            if dist<.005:continue
            start=hit+n*.012
            rgb=C[idx];lamp=0
            for p,intensity in fixed:
                offset=p-start
                r=offset.length
                if r>3.36 or r<.01:continue
                direction=offset/r;cosine=max(0,n.dot(direction))
                if cosine>0 and clear(start,direction,max(.01,r-.16)):lamp+=intensity*cosine/(r*r+.314)
            lampColor=Vec((1,.477,.196))*lamp
            for k,(sun,power,color,sky,warm) in enumerate(day):
                cosine=max(0,n.dot(sun))
                beam=power*cosine if power and cosine>0 and clear(start,sun,38.) else 0.
                env=sky*(.07+.37*max(0,n.z+.24))
                E=color*(beam+env)+lampColor*warm
                incoming=Vec((E.x*rgb.x,E.y*rgb.y,E.z*rgb.z))*(1/pi)
                for axis in range(4):indirect[axis][k]+=incoming*w[axis]
        for axis,states in enumerate(indirect):
            for i,irr in enumerate(states):
                plane[4*i+axis].extend(struct.pack('<4f',*(irr/N),skyView[axis]/N))
  for i,row in enumerate(fields):
      for axis in range(4):
          tile=plane[4*i+axis]
          assert len(tile)==16*size[0]*size[1]
          row.extend(tile)
          tile.clear()
assert all(len(row)==64*math.prod(size) for row in fields)
(out/'field.bin').write_bytes(b''.join(fields))
(out/'transfer.json').write_text(json.dumps({**cfg,'surfaces':count,'triangles':len(F),'layout':'t,z,coefficient,y,x,rgba float32 LE','kind':'first directional diffuse bounce + sky cone','coefficients':['mean','2x','2y','2z'],'calibration':{'white':flat,'upper':vertical},'unit':'incident radiance and fraction of upper hemisphere after normalized Lambertian convolution','excluded':['emitting geometry','mobile subtrees','direct light','water','actors']},indent=2),encoding='utf8')
print('FIELD',len(F),'faces',cfg['shape'],N,'rays per sample')
