"""Blender background model adapter. Recipes use glTF-space metres (x, y up, z toward viewer)."""
import bpy, sys, json, math, random, pathlib, bmesh, runpy, os
from mathutils import Vector
from math import pi, sin, cos, radians, sqrt
sys.dont_write_bytecode=True
argv=sys.argv[sys.argv.index('--')+1:]
job=json.loads(pathlib.Path(argv[0]).read_text(encoding='utf-8-sig'))
out=pathlib.Path(job["output"])
out.mkdir(parents=True,exist_ok=True)
cfg=job['model']
rng=random.Random(cfg['seed'])
rng_uv=random.Random(cfg['seed']+31337)
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.use_relative_paths=True
bpy.context.preferences.filepaths.use_auto_save_temporary_files=False
bpy.context.preferences.edit.use_global_undo=False
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.use_auto_save_temporary_files=False
bpy.context.preferences.edit.use_global_undo=False
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.0
def lin(v):
    v/=255
    return v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4
def color(h):
    return tuple(lin(int(h[i:i+2],16)) for i in [1,3,5])
mats={}
def material(name,h,rough=.56,metal=0,alpha=1,emission=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    base=(*color(h),1.0)
    m.diffuse_color=(*base[:3],alpha)
    m.roughness=rough
    m.metallic=metal
    bs=m.node_tree.nodes.get("Principled BSDF")
    for field,val in [('Base Color',base),('Metallic',metal),('Roughness',rough),('Alpha',alpha),('Emission Color',base),('Emission Strength',emission)]:bs.inputs[field].default_value=val
    if alpha<1:m.surface_render_method='BLENDED'
    mats[name]=m
    return m
def xyz(p):return Vector((p[0],-p[2],p[1]))
def rot(o,r):o.rotation_euler=(r[0],-r[2],r[1])
def mesh(name,v,f,mat,p=(0,0,0),r=(0,0,0),bev=0,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata([xyz(a) for a in v],[],f)
    data.update()
    # Stable face winding on closed procedural primitives, followed by local, metric box UVs.
    if len(f)>1:
        bm=bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
    tex=data.uv_layers.new(name='UVMap')
    longest=max(range(3),key=lambda j:max(q.co[j] for q in data.vertices)-min(q.co[j] for q in data.vertices))
    mapping=cfg.get('surfaces',{}).get(mat)
    wood=mapping and 'wood' in mapping[0]
    scale=mapping[1] if mapping else 1.
    shift=rng_uv.random()*2 if mapping else 0.
    for poly in data.polygons:
        ax=max(range(3),key=lambda j:abs(poly.normal[j]))
        for i in poly.loop_indices:
            point=data.vertices[data.loops[i].vertex_index].co
            dim=[j for j in range(3) if j!=ax]
            if wood and longest in dim:dim.sort(key=lambda j:j!=longest)
            u,v=point[dim[0]],point[dim[1]]
            # Grain follows the long axis. Separate end faces sample the cross section.
            if wood and longest==ax:u,v=(u+v)*.67,(v-u)*.67
            if (dim in [[0,2],[2,1],[1,0]])==(poly.normal[ax]>0):v=-v
            if wood:u,v=-v,u
            tex.data[i].uv=(u/scale+shift,v/scale+shift*.31)
        poly.use_smooth=smooth
    data.materials.append(mats[mat])
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.location=xyz(p)
    rot(o,r)
    o['uvOffset']=shift
    o['grainAxis']=longest
    if bev>0:
        b=o.modifiers.new('Rounded edges','BEVEL')
        b.width=bev;b.segments=5 if bev>=.008 else 3;b.harden_normals=True
        w=o.modifiers.new('Face normals','WEIGHTED_NORMAL')
        w.keep_sharp=True
    return o
def box(name,p,size,mat,bev=0,r=(0,0,0)):
    assert min(size)>0,(name,size)
    bev=min(bev,min(size)*.38)
    x,y,z=(s*.5 for s in size)
    vs=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    return mesh(name,vs,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(0,4,7,3),(1,2,6,5)],mat,p,r,bev)
def rod(name,a,b,rad,mat,n=10,r2=None):
    u,v=Vector(a),Vector(b)
    length=(v-u).length
    if length<.00001:raise ValueError('zero-length '+name)
    ring=[(cos(2*pi*i/n),sin(2*pi*i/n)) for i in range(n)]
    vs=[(x*rr,y,z*rr) for y,rr in [(-length/2,rad),(length/2,rad if r2==None else r2)] for x,z in ring]
    fs=[tuple(range(n)),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    o=mesh(name,vs,fs,mat,(u+v)/2)
    o.rotation_euler=xyz(v-u).to_track_quat('Z','Y').to_euler()
    return o
def path(name,pts,rad,mat,closed=False,n=7):
    # Parallel transported rings, stable in steep bends.
    points=list(map(Vector,pts))
    vs=[];fs=[];prev=None
    length=len(points)
    for i,p in enumerate(points):
        d=(points[(i+1)%length if closed else min(i+1,length-1)]-points[i-1 if closed else max(i-1,0)]).normalized()
        up=prev if prev is not None else (Vector((0,1,0)) if abs(d.y)<.95 else Vector((1,0,0)))
        a=d.cross(up).normalized();b=a.cross(d).normalized();prev=b
        for j in range(n):vs.append(p+(a*cos(j*2*pi/n)+b*sin(j*2*pi/n))*rad)
        if i>0 or closed:
            k=(i-1)%length*n
            for j in range(n):fs.append((k+j,k+(j+1)%n,i*n+(j+1)%n,i*n+j))
    return mesh(name,vs,fs,mat,smooth=True)
def loop(name,p,radius,tube,mat,plane='xy',n=48):
    if plane not in {'xy','xz','yz'}:raise ValueError('loop plane '+plane)
    def point(t):
        a=radius*cos(t);b=radius*sin(t)
        x,y,z=p
        if plane=='yz':return (x,y+a,z+b)
        return (x+a,y+(b if plane=='xy' else 0),z+(b if plane=='xz' else 0))
    return path(name,[point(i*2*pi/n) for i in range(n)],tube,mat,True)
def pane(name,p,w,h,mat,r=(0,0,0)):
    o=mesh(name,[(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],mat,p,r)
    for i,uv in enumerate([(0,0),(1,0),(1,1),(0,1)]):o.data.uv_layers.active.data[i].uv=uv
    return o
def group(name,p=(0,0,0),dynamic=True):
    g=bpy.data.objects.new(name,None)
    scene.collection.objects.link(g);g.location=xyz(p);g['dynamic']=dynamic
    return g
def parent(o,g):
    # All recipe coordinates are world coordinates. Group pivots have no rest rotation.
    o.parent=g;o.location-=g.location
    return o
def ball(name,p,size,mat,n=20,m=10):
    vs=[(0,-size[1],0)];fs=[]
    for j in range(1,m):
        angle=pi*j/m
        for i in range(n):
            t=2*pi*i/n
            vs.append((size[0]*cos(t)*sin(angle),-size[1]*cos(angle),size[2]*sin(t)*sin(angle)))
            a=1+(j-1)*n+i;b=1+(j-1)*n+(i+1)%n
            if j==1:fs.append((0,a,b))
            else:fs.append((a-n,b-n,b,a))
    top=len(vs);vs.append((0,size[1],0))
    for i in range(n):fs.append((top,top-n+i,top-n+(i+1)%n))
    return mesh(name,vs,fs,mat,p,smooth=True)
def lathe(name,p,profile,mat,n=32,ellipse=1):
    vs=[];fs=[]
    for k,(radius,height) in enumerate(profile):
        for i in range(n):
            t=2*pi*i/n
            vs.append((radius*cos(t),height,radius*sin(t)*ellipse))
            if k:
                a=(k-1)*n+i;b=(k-1)*n+(i+1)%n
                fs.append((a,b,b+n,a+n))
    return mesh(name,vs,fs,mat,p,smooth=True)
def export(dest,animations=False):
    status=bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_apply=True,export_yup=True,export_normals=True,export_texcoords=True,export_tangents=True,export_extras=True,export_animations=animations,export_cameras=False,export_lights=False,export_materials='EXPORT',export_image_format='AUTO')
    if 'FINISHED' not in status:raise RuntimeError('export failed')
def inspect():
    if len(bpy.data.texts) or any(i.source=='FILE' and not i.packed_file for i in bpy.data.images if i.name not in {'Render Result','Viewer Node'}) or bpy.data.libraries:raise RuntimeError(str(([i.name for i in bpy.data.images if not i.packed_file],list(bpy.data.libraries.keys()),list(bpy.data.texts.keys()))))
    if any(x.animation_data and len(x.animation_data.drivers) for x in list(bpy.data.objects)+list(bpy.data.materials)):raise RuntimeError('driver not allowed')
    return {'objectCount':len(scene.objects),'materials':[m.name for m in bpy.data.materials],'packed':[i.name for i in bpy.data.images if i.packed_file],'external':list(bpy.utils.blend_paths(absolute=False,packed=False)),'blender':bpy.app.version_string}
def load_relief():
    with bpy.data.libraries.load(job['relief'],link=False) as (a,b):
        b.meshes=['Chased source','Plate proxy']
    high,low=b.meshes
    if high is None or low is None:raise RuntimeError('missing bake proxy')
    for lib in list(bpy.data.libraries):
        if lib.users_id or pathlib.Path(bpy.path.abspath(lib.filepath)).resolve()!=pathlib.Path(job['relief']).resolve():raise RuntimeError('expect local, appended data only')
        bpy.data.libraries.remove(lib)
    # Appending stores Blender library weak references even with link=False. Remap only this bake.
    local_id={}
    for old in list(bpy.data.user_map()):
        ref=old.library_weak_reference
        if not ref:continue
        if pathlib.Path(ref.filepath).resolve()!=pathlib.Path(job['relief']).resolve():raise RuntimeError('foreign library remap')
        name=old.name
        duplicate=old.copy()
        if isinstance(duplicate,bpy.types.Image):
            assert duplicate.packed_file
            duplicate.filepath_raw='//relief/'+name+'.png'
        local_id[old]=(name,duplicate)
    for old,(name,dup) in local_id.items():old.user_remap(dup)
    high,low=local_id[high][1],local_id[low][1]
    bpy.data.batch_remove(ids=tuple(local_id.keys()))
    for name,dup in local_id.values():dup.name=name
    low.use_fake_user=True
    return high,low
relief_meshes=load_relief() if job.get('relief') and not job.get('source') else None
def inlay(p):
    high,low=relief_meshes
    detail=bpy.data.objects.new('Chased plum',high)
    detail['proxy']=low.name
    scene.collection.objects.link(detail)
    detail.location=xyz(p)
    detail.rotation_euler.x=pi*.5
    return detail
if job.get('source'):
    bpy.ops.wm.open_mainfile(filepath=job['source'],load_ui=False,use_scripts=False)
    scene=bpy.context.scene
else:
    runpy.run_path(job['recipe'],init_globals=globals())
    if not len(scene.objects):raise RuntimeError('empty world')
    if cfg.get('surfaces'):
        runpy.run_path(str(pathlib.Path(__file__).with_name('surfaces.py')),init_globals=globals())
    for o in scene.objects:o['worldID']=o.name
    bpy.context.view_layer.update()
    if hasattr(bpy.context.preferences.filepaths,'file_preview_type'):bpy.context.preferences.filepaths.file_preview_type='NONE'
    runpy.run_path(str(pathlib.Path(__file__).with_name('portable.py')))['save'](out/'scene.blend',job.get('compressed',False))
if job.get('masterOnly'):
    assert not job.get('source')
    print('Saved the editable stage. Re-open in a clean process for the runtime mesh.')
else:
    audit=inspect()
    if audit['external']:raise RuntimeError('Unexpected dependencies')
    for o in scene.objects:
        if o.type!='MESH':continue
        if o.get('proxy'):o.data=bpy.data.meshes[o['proxy']]
        for mod in o.modifiers:
            if mod.type=='BEVEL':mod.segments=min(mod.segments,3 if mod.width>.006 else 2)
        mod=o.modifiers.new('Runtime tessellation','TRIANGULATE');mod.quad_method='FIXED';mod.ngon_method='BEAUTY'
        if hasattr(mod,'keep_custom_normals'):mod.keep_custom_normals=True
    bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    fixes=0
    for o in list(scene.objects):
        if o.type!='MESH' or not len(o.modifiers):continue
        # Re-evaluate after bevel. Thin edge strips must not inherit the same UVs on both sides.
        name=o.data.materials[0].name
        if not (o.get('grainAxis') is not None and any(m.type in ('BEVEL','SOLIDIFY') for m in o.modifiers)):continue
        mesh_data=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
        for m in list(o.modifiers):o.modifiers.remove(m)
        old=o.data
        o.data=mesh_data
        if not old.users:bpy.data.meshes.remove(old)
        mesh_data.name=o.name
        uv=mesh_data.uv_layers.active
        if o.get('patternUV'):
            # Preserve custom layouts on both faces of a doubled sheet. The
            # new rim triangles inherit duplicate coordinates from the edge
            # of the source sheet. Extend each collapsed edge perpendicular
            # to its UV tangent by the physical thickness in texture units.
            # Other UVs must pass through without another box projection.
            assert uv and o.get('patternScale',1.)>0
            corrected=0
            bounds=[(min(s.uv[a] for s in uv.data),max(s.uv[a] for s in uv.data)) for a in range(2)]
            center=Vector([(a+b)*.5 for a,b in bounds])
            for poly in mesh_data.polygons:
                ids=list(poly.loop_indices)
                assert len(ids)==3,'triangulate before remapping the rim'
                st=[uv.data[k].uv.copy() for k in ids]
                edges=[(0,1,2),(1,2,0),(2,0,1)]
                pair=next(((i,j,k) for i,j,k in edges if (st[i]-st[j]).length_squared<1e-17),None)
                if not pair:continue
                i,j,k=pair
                tangent=st[k]-st[i];length=tangent.length
                assert length>1.e-9,(o.name,poly.index)
                size=(mesh_data.vertices[mesh_data.loops[ids[i]].vertex_index].co-
                      mesh_data.vertices[mesh_data.loops[ids[j]].vertex_index].co).length
                assert size>1.e-7,(o.name,poly.index,size)
                # Domains may tile. Each small rim island stays on the
                # inside of the corresponding lengthwise boundary.
                across=Vector((-tangent.y,tangent.x))/length
                if across.dot(center-st[i])<0:across.negate()
                uv.data[ids[j]].uv=st[i]+across*(size*o.get('patternScale',1.))
                corrected+=1
            assert corrected==o['patternRimTriangles'],(o.name,corrected,o['patternRimTriangles'])
            audit.setdefault('patternSurfaces',{})[o.name]=dict(preserved=len(mesh_data.polygons)-corrected,rim=corrected)
            mesh_data.update()
            continue
        mapping=cfg.get('surfaces',{}).get(name)
        wood=mapping and 'wood' in mapping[0];scale=mapping[1] if mapping else 1
        shift=o['uvOffset'];longest=o['grainAxis']
        for poly in mesh_data.polygons:
            ax=max(range(3),key=lambda k:abs(poly.normal[k]))
            d=[j for j in range(3) if j!=ax]
            if wood and longest in d:d.sort(key=lambda j:j!=longest)
            for i in poly.loop_indices:
                p=mesh_data.vertices[mesh_data.loops[i].vertex_index].co
                u,v=p[d[0]],p[d[1]]
                if wood and longest==ax:u,v=(u+v)*.67,(v-u)*.67
                if (d in [[0,2],[2,1],[1,0]])==(poly.normal[ax]>0):v=-v
                if wood:u,v=-v,u
                uv.data[i].uv=(u/scale+shift,v/scale+shift*.31)
        fixes+=1
        mesh_data.update()
    bpy.context.view_layer.update()
    audit['reprojected']=fixes
    audit['triangulation']='FIXED / BEAUTY';audit['tangents']='MikkTSpace'
    export(out/'exporter.glb',job.get('animations',False))
    repair=runpy.run_path(str(pathlib.Path(__file__).with_name('tangent.py')))['recover']
    audit['bevelRecovery']=repair(out/'exporter.glb',out/'raw.glb')
    (out/'blender.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2),encoding='utf8')
