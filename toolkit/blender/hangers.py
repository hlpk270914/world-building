"""Check suspended lanterns against the evaluated editable geometry in metres.
Use this in addition to the GLB joint and in-motion checks. The ferry is
evaluated as its own assembly, before it is placed on the canal."""
import bpy, json, sys, pathlib, itertools
from mathutils import Vector
from mathutils.bvhtree import BVHTree

job=json.loads(pathlib.Path(sys.argv[sys.argv.index('--')+1]).read_text(encoding='utf-8-sig'))
bpy.ops.wm.open_mainfile(filepath=job['source'],load_ui=False,use_scripts=False)
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
scene=bpy.context.scene

def base(o):
    return o.name.split('.')[0]

def at_sea(o):
    while o:
        if o.name=='Ferry':return True
        o=o.parent
    return False

def envelope(points):
    return tuple((min(v),max(v)) for v in zip(*points))

def close(a,b):
    return all(ax+.00001>=bi and bx+.00001>=ai for (ai,ax),(bi,bx) in zip(a,b))

mesh_list=[o for o in scene.objects if o.type=='MESH' and not o.hide_render]
bounds={}
sea={}
trees={}
for o in mesh_list:
    v=o.evaluated_get(dg)
    bounds[o]=envelope([v.matrix_world@Vector(p) for p in v.bound_box])
    sea[o]=at_sea(o)

def tree(o):
    if o not in trees:
        v=o.evaluated_get(dg)
        data=v.to_mesh()
        data.calc_loop_triangles()
        trees[o]=BVHTree.FromPolygons([v.matrix_world@p.co for p in data.vertices],
                    [tuple(f.vertices) for f in data.loop_triangles],all_triangles=True)
        v.to_mesh_clear()
    return trees[o]

# Distribution of the lamp cloth is checked on the editable stations.
# Check actual world-space centrelines rather than the recipe alone.
def profile_check(skin):
    n=int(skin['sectors']);rows=int(skin['stations'])
    assert n%12==0 and len(skin.data.vertices)==n*rows
    vv=[skin.matrix_world@p.co for p in skin.data.vertices]
    ribs=[o for o in skin.parent.children if base(o)=='Bamboo rib']
    hoops=sorted([o for o in skin.parent.children if base(o)=='Bound silk'],key=lambda o:o.matrix_world.translation.z)
    assert len(hoops)==4 and len(ribs)==12
    def centres(ob,m):
        width=len(ob.data.vertices)//m
        assert width>=6 and width*m==len(ob.data.vertices)
        coords=[v.co.copy() for v in ob.data.vertices]
        return [ob.matrix_world@(sum(coords[k*width:(k+1)*width],Vector())/width) for k in range(m)]
    bend=[];gap=[];residual=set(range(0,n,n//12))
    for rib in ribs:
        route=centres(rib,rows)
        k=min(residual,key=lambda a:(vv[a]-route[0]).length_squared)
        residual.remove(k)
        bend.extend((route[j]-vv[j*n+k]).length*1000. for j in range(rows))
    for loop,j in zip(hoops,skin['bandRows']):
        route=centres(loop,n)
        gap.extend((route[k]-vv[j*n+k]).length*1000. for k in range(n))
    uv=skin.data.uv_layers.active
    drift=[]
    for p in skin.data.polygons:
        for k in p.loop_indices:
            vi=skin.data.loops[k].vertex_index
            u=(vi%n)/n
            if vi%n==0 and p.index%n==n-1:u=1.
            co=skin.data.vertices[vi].co
            drift.append(max(abs(uv.data[k].uv.x-u),abs(uv.data[k].uv.y-co.z/skin['profileHeight'])))
    gauge=1.73 if skin.parent.name=='TravelLamp' else 2.31
    return dict(name=skin.parent.name,sectors=n,stations=rows,ribChecks=len(bend),ringChecks=len(gap),uvChecks=len(drift),maxWarpUV=max(drift),
                maxRibErrorMM=max(bend),maxBinderErrorMM=max(abs(v-.44*gauge) for v in gap),binderRadiusMM=gauge)

profiles=[profile_check(o) for o in mesh_list if 'silkRadius' in o]
roles={'Pendant':('Lamp bracket','Ceiling tie'),'Far lamp':('Under eave','Lintern beam'),
       'Prow oil lamp':('Lantern bracket',),'Sluice light':('Hanger',)}
rows=[]
for main in sorted((o for o in mesh_list if 'silkRadius' in o and o.parent and base(o.parent) in roles),key=lambda o:o.parent.name):
    g=main.parent
    parts=[o for o in g.children if o.type=='MESH' and o in bounds]
    support=roles[base(g)]
    cord=next(o for o in parts if base(o)=='Lamp tie')
    accepted=[];defects=[];adjacent=[]
    b=tuple((min(bounds[o][i][0] for o in parts),max(bounds[o][i][1] for o in parts)) for i in range(3))
    other=[o for o in mesh_list if o.parent!=g and sea[main]==sea[o] and close(b,bounds[o])]
    for a in parts:
        for o in other:
            if not close(bounds[a],bounds[o]):continue
            hits=tree(a).overlap(tree(o))
            if not hits:continue
            event=[a.name,o.name,len(hits)]
            if a==cord and base(o) in support:accepted.append(event)
            elif a==cord:adjacent.append(event)
            else:defects.append(event)
    centre=g.matrix_world.translation
    rows.append(dict(group=g.name,position=[centre.x,centre.z,-centre.y],shade=main.name,parts=len(parts),
                     neighbours=len(other),support=accepted,otherTieContacts=adjacent,intersections=defects))
result=dict(profiles=profiles,meshes=len(mesh_list),trees=len(trees),units='metre, triangles',rows=rows,
    collided=[r['group'] for r in rows if r['intersections']],
    missing=[r['group'] for r in rows if not r['support']])
pathlib.Path(job['output'],'hangers.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('Hangers',len(rows),'conflicts',len(result['collided']),'missing ties',len(result['missing']))
