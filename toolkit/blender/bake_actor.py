"""Re-open the studio file without the modelling plugin. Keep skin, shape
keys, action and rig. Applying static modifiers here would drop expressions."""
import bpy,sys,json
from pathlib import Path
job=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
dest=Path(job['output']);dest.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.open_mainfile(filepath=str(job.get('source',dest/'keeper.blend')),load_ui=False,use_scripts=False)
s=bpy.context.scene
assert not bpy.data.texts and not bpy.data.libraries
assert not [i.name for i in bpy.data.images if i.source=='FILE' and not i.packed_file and i.name not in {'Render Result','Viewer Node'}]
rig=s.objects['Keeper'];face=s.objects['Face and hands']
assert rig.animation_data.action and len(face.data.shape_keys.key_blocks)>=4
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.use_auto_save_temporary_files=False
s.frame_set(1)
if job.get('adopted'):
    # Measure the opened artist file, not the unedited procedural pattern.
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    def bounds(ob):
        ev=ob.evaluated_get(graph)
        points=[ev.matrix_world@v.co for v in ev.data.vertices]
        return [[min(p[i] for p in points),max(p[i] for p in points)] for i in range(3)]
    (dest/'fit.json').write_text(json.dumps({o.name:bounds(o) for o in s.objects if o.type=='MESH'},indent=2))
# Sample the actual evaluated skeleton. Make this export independent of a window or add-ons.
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active=rig
def refine_profile(ref,defs):
    """One more Catmull-Clark step on the chin and rolled pinna.

    Every expression uses precisely the same stencils, including transition
    edges. Eyelids, lips, crown, fingers and collar contacts keep their exact
    approved positions. The editable cage stays in the studio file.
    """
    import bmesh
    from mathutils import Vector
    from math import fsum
    bm=bmesh.new()
    bm.from_mesh(ref)
    bm.verts.index_update()
    bm.faces.index_update()
    bm.edges.index_update()
    def zone(p):
        u,h,d=abs(p.x)*1000,p.z*1000,-1000*p.y
        return ((1468<h<1535 and u>71 and 21<d<57 and
                 (h<1484 or h>1521 or d<30.4)) or
                (1403<h<1454 and d>64 and u<62 and
                 (h<1429 or u>46) and (u>27 or d>89)))
    full=[f for f in bm.faces if zone(f.calc_center_median())]
    edges=sorted({e for f in full for e in f.edges},key=lambda e:e.index)
    affected=sorted({f for e in edges for f in e.link_faces},key=lambda f:f.index)
    corners=sorted({v for e in edges for v in e.verts},key=lambda v:v.index)
    if not full:raise ValueError('No profile patch at configured rest coordinates')
    assert all(e.is_manifold for e in edges)
    full=set(full)
    # The weights are functions only of topology. Midpoint edges on the
    # outer ring meet unrefined geometry without a crack or duplicate seam.
    def mix(weights):
        a={}
        for stencil,w in weights:
            for index,k in stencil.items():a[index]=a.get(index,0.)+k*w
        assert abs(fsum(a.values())-1.)<1e-7
        return dict(sorted(a.items()))
    def avg(vs):
        return dict(sorted((v.index,1./len(vs)) for v in vs))
    centers={f:avg(f.verts) for f in affected}
    mids={e:avg(e.verts) for e in edges}
    st={}
    for v in corners:
        fs=sorted(v.link_faces,key=lambda f:f.index)
        es=sorted(v.link_edges,key=lambda e:e.index)
        n=len(fs)
        if n<3 or len(es)!=n or any(f not in full for f in fs):continue
        st[v]=mix([({v.index:1.},(n-3)/n)]+[(centers[f],1/(n*n)) for f in fs]+
                  [(mids[e],2/(n*n)) for e in es])
    originals=list(bm.verts)
    groups=bm.verts.layers.deform.active
    if groups is None:raise ValueError('Missing facial weights')
    def sample(a,i,c):
        return fsum(i[3*k+c]*w for k,w in a.items())
    def add(weights):
        v=bm.verts.new(tuple(sample(weights,defs[0],c) for c in range(3)))
        st[v]=weights
        g={}
        for k,w in weights.items():
            for key,value in originals[k][groups].items():g[key]=g.get(key,0.)+w*value
        for key,value in sorted(g.items()):v[groups][key]=value
        return v
    mid={}
    for e in edges:
        fs=sorted(e.link_faces,key=lambda f:f.index)
        mid[e]=add(mix([(mids[e],.5),(centers[fs[0]],.25),(centers[fs[1]],.25)])
                       if all(f in full for f in fs) else mids[e])
    layers=list(bm.loops.layers.uv.values())
    assert layers and not ref.color_attributes and not ref.has_custom_normals
    for f in affected:
        center=add(centers[f])
        ring=list(f.loops)
        uv={l.vert:[l[k].uv.copy() for k in layers] for l in ring}
        uv[center]=[sum((l[k].uv for l in ring),Vector((0.,0.)))/len(ring) for k in layers]
        for l in ring:
            if l.edge not in mid:continue
            uv[mid[l.edge]]=[(l[k].uv+l.link_loop_next[k].uv)*.5 for k in layers]
        def split(seq):
            new=bm.faces.new(seq)
            new.material_index=f.material_index
            new.smooth=f.smooth
            for l in new.loops:
                for k,v in zip(layers,uv[l.vert]):l[k].uv=v
        if all(l.edge in mid for l in ring):
            for l in ring:split([l.vert,mid[l.edge],center,mid[l.link_loop_prev.edge]])
        else:
            for l in ring:
                a,b=l.vert,l.link_loop_next.vert
                if l.edge in mid:
                    m=mid[l.edge]
                    split([a,m,center]);split([m,b,center])
                else:split([a,b,center])
    for f in affected:bm.faces.remove(f)
    for e in edges:
        assert not e.link_faces
        bm.edges.remove(e)
    bm.verts.index_update()
    assert all(v.index==i for i,v in enumerate(originals))
    assert all(v.is_manifold for v in st)
    count=len(bm.verts)
    for j,values in enumerate(defs):
        grown=values+[0.]*(3*count-len(values))
        for v,a in st.items():
            i=3*v.index
            for k in range(3):grown[i+k]=sample(a,values,k)
            if not j:v.co=grown[i:i+3]
        defs[j]=grown
    bm.normal_update()
    bm.to_mesh(ref)
    bm.free()
    ref.update()
    print('Profile refinement',len(full),len(affected),len(originals),'->',len(ref.vertices))
def bake_shapes(ob):
    """Evaluate each expression on the same rest subdivision, then reattach the action."""
    src=ob.data
    keys=src.shape_keys
    basis=keys.reference_key
    if any(k.relative_key!=basis for k in keys.key_blocks):
        raise ValueError('Nested shape keys require an explicit bake recipe')
    action=keys.animation_data.action if keys.animation_data else None
    slot=keys.animation_data.action_slot if action else None
    if action:keys.animation_data.action=None
    inputs=[(k.name,k.value,k.slider_min,k.slider_max) for k in keys.key_blocks]
    for k in keys.key_blocks:k.value=0.
    arm=next(m for m in ob.modifiers if m.type=='ARMATURE')
    arm.show_viewport=False
    for m in ob.modifiers:
        if m.type=='SUBSURF':m.levels=1
        elif m.type!='ARMATURE':raise ValueError('Unexpected shape-changing modifier '+m.name)
    defs=[]
    for i,k in enumerate(keys.key_blocks):
        if i:k.value=1.
        bpy.context.view_layer.update()
        graph=bpy.context.evaluated_depsgraph_get()
        ev=ob.evaluated_get(graph)
        rest=bpy.data.meshes.new_from_object(ev,preserve_all_data_layers=True,depsgraph=graph)
        if defs:
            assert (len(rest.vertices),len(rest.polygons))==(len(ref.vertices),len(ref.polygons))
        else:ref=rest
        coords=[0.]*(3*len(rest.vertices))
        rest.vertices.foreach_get('co',coords)
        defs.append(coords)
        if i:bpy.data.meshes.remove(rest);k.value=0.
    for mod in list(ob.modifiers):
        if mod.type!='ARMATURE':ob.modifiers.remove(mod)
    arm.show_viewport=True
    if ob.get('refineProfile',False):
        before=len(ref.vertices)
        refine_profile(ref,defs)
        assert len(ref.vertices)>before
    ob.data=ref
    for i,(name,value,low,high) in enumerate(inputs):
        item=ob.shape_key_add(name=name,from_mix=False)
        item.data.foreach_set('co',defs[i])
        item.slider_min=low;item.slider_max=high;item.value=value
    if action:
        animation=ref.shape_keys.animation_data_create()
        animation.action=action
        if slot:animation.action_slot=slot
    # OpenSubdiv also interpolates deform groups. Reduce the interpolated set only.
    bpy.context.view_layer.objects.active=ob;ob.select_set(True)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL',limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    assert len(ref.shape_keys.key_blocks)==len(inputs) and len(ref.uv_layers)
    assert all(len(v.groups) for v in ref.vertices)
    print('Evaluated rest shape',len(src.vertices),'->',len(ref.vertices),[q[0] for q in inputs])
    bpy.context.view_layer.objects.active=rig
    ob.select_set(False)
    bpy.context.scene.frame_set(1)
bake_shapes(face)
def micro_visibility(ob):
    # No pigment is baked. A separate scalar visibility channel catches small
    # cavities beyond the screen-space budget. Sample a cosine-weighted
    # hemisphere at the rest pose; the transport travels with the surface.
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    import math
    data=ob.data
    # The cap and brow ridge move with the head. Transport the
    # occlusion from the fringe onto the ear and forehead too.
    cap=bpy.data.objects['Hair'].data
    # Catch an exposed crown before exporting the run-time skeleton.
    # Test unique points of the evaluated scalp. The temple margin and
    # open fringe below the crown still require visual review.
    outer=BVHTree.FromPolygons([v.co for v in cap.vertices],[list(f.vertices) for f in cap.polygons])
    pole=Vector((0.,-.046,1.538))
    rows=[]
    for a in sorted(set(tuple(v.co) for v in data.vertices if v.co.z>=1.585)):
        pt=Vector(a)
        side=(pt-pole).normalized()
        top=outer.ray_cast(pole+side*.256,-side,.256)[0]
        assert top is not None,('uncovered crown sample',a)
        rows.append((top-pole).length-(pt-pole).length)
    assert len(rows)>150 and min(rows)>.0002,('insufficient hair clearance',len(rows),min(rows) if rows else None)
    ob['crownSamples']=len(rows)
    ob['crownMinimumMM']=min(rows)*1000.
    offset=len(data.vertices)
    tree=BVHTree.FromPolygons([v.co for v in data.vertices]+[v.co for v in cap.vertices],
            [list(f.vertices) for f in data.polygons]+[[offset+i for i in f.vertices] for f in cap.polygons])
    att=data.attributes.get('_MICRO_AO') or data.attributes.new('_MICRO_AO','FLOAT','POINT')
    n=64
    dirs=[]
    for k in range(n):
        r=(k+.5)/n
        dirs.append(Vector((math.sqrt(r)*math.cos(k*2.399963),math.sqrt(r)*math.sin(k*2.399963),math.sqrt(1.-r))))
    vis=[]
    for vertex in data.vertices:
        p=vertex.co
        normal=vertex.normal.normalized()
        if normal.length<.01:
            vis.append(1.)
            continue
        turn=normal.to_track_quat('Z','Y')
        x=p+normal*.00014
        reach=.046 if p.z>1.52 else .03 if p.z>1.409 else .011
        hit=0.
        for axis in dirs:
            q,nn,k,r=tree.ray_cast(x,turn@axis,reach)
            if q is not None:hit+=(1-r/reach)**.79
        vis.append(max(.126,1.-1.26*hit/n))
    # A single neighbour pass removes the ray quantisation on broad cheeks.
    sums=vis.copy()
    counts=[1]*len(vis)
    for edge in data.edges:
        a,b=edge.vertices
        sums[a]+=vis[b];sums[b]+=vis[a]
        counts[a]+=1;counts[b]+=1
    values=[.56*q+.44*s/n for q,s,n in zip(vis,sums,counts)]
    att.data.foreach_set('value',values)
    print('Rest occlusion range',min(values),max(values))
micro_visibility(face)
status=bpy.ops.export_scene.gltf(filepath=str(dest/'raw.glb'),export_format='GLB',
 export_apply=False,export_attributes=True,export_yup=True,export_normals=True,export_texcoords=True,export_tangents=True,
 export_extras=True,export_animations=True,export_animation_mode='SCENE',
 export_anim_slide_to_zero=True,export_force_sampling=True,export_frame_range=True,export_frame_step=1,
 export_morph=True,export_morph_normal=True,export_skins=True,export_def_bones=False,
 export_cameras=False,export_lights=False,export_materials='EXPORT',export_image_format='AUTO')
assert 'FINISHED' in status
(dest/'actor.json').write_text(json.dumps(dict(clipSeconds=(s.frame_end-s.frame_start)/s.render.fps,
 expressionMeshes=[o.name for o in s.objects if o.type=='MESH' and o.data.shape_keys and o.data.shape_keys.animation_data and o.data.shape_keys.animation_data.action],
 fps=s.render.fps,bones=len(rig.data.bones),shapes=list(face.data.shape_keys.key_blocks.keys()),
 crownSamples=face["crownSamples"],crownMinimumMM=face["crownMinimumMM"],packed=[im.name for im in bpy.data.images if im.packed_file],blender=bpy.app.version_string,
 exporter=list(__import__('io_scene_gltf2').bl_info['version'])),indent=2),encoding='utf8')
