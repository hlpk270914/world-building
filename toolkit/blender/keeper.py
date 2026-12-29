"""Fully clothed adult shopkeeper. Fitted from MPFB's CC0 standard mesh and rig.
The extension is enabled only in this process. No user preferences are saved.
"""
import sys,json,os,math,bpy,addon_utils,importlib,bmesh,random
from mathutils import Vector as V, Matrix, Quaternion
from math import cos,sin,pi,sqrt,radians
from pathlib import Path
sys.dont_write_bytecode=True
job=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
dest=Path(job['output'])
dest.mkdir(parents=True,exist_ok=True)
runtime=Path(job['runtime'])
assets=runtime/'materials'/'people'
bpy.ops.wm.read_factory_settings(use_empty=True)
prefs=bpy.context.preferences
prefs.filepaths.save_version=0
prefs.filepaths.use_auto_save_temporary_files=False
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.fps=30
scene.frame_start=1;scene.frame_end=601
prefs.extensions.repos.new(name='Local production tools',module='local3d',custom_directory=str(runtime/'mpfb'))
addon_utils.enable('bl_ext.local3d.mpfb',default_set=True,persistent=False)
def mp(part):return importlib.import_module('bl_ext.local3d.mpfb.'+part)
svc=mp('services.humanservice').HumanService
prop=mp('entities.objectproperties').HumanObjectProperties
target=mp('services.targetservice').TargetService
body=svc.create_human()
for name,weight in dict(age=.59,gender=.97,muscle=.54,weight=.49,asian=.84,african=.06,caucasian=.10,height=.47).items():
    prop.set_value(name,weight,entity_reference=body)
target.reapply_macro_details(body)
def shape(path,value):
    src=runtime/'mpfb'/'mpfb'/'data'/'targets'/(path+'.target.gz')
    if not src.is_file():raise FileNotFoundError(path)
    target.load_target(body,str(src),weight=value,name=src.name.split('.')[0])
for side in ['r','l']:
    shape(f'ears/{side}-ear-lobe-incr',.14)
    shape(f'ears/{side}-ear-rot-forward',.13)
    shape(f'eyes/{side}-eye-eyefold-up',.22)
    shape(f'eyes/{side}-eye-bag-height-incr',.12)
    shape(f'eyes/{side}-eye-corner2-up',.09 if side=='l' else .15)
    shape(f'hands/{side}-hand-fingers-diameter-incr',.11)
shape('mouth/mouth-cupidsbow-width-incr',.16)
shape('mouth/mouth-lowerlip-volume-incr',.13)
shape('mouth/mouth-upperlip-middle-up',.11)
shape('expression/units/asian/mouth-corner-puller',.10)
bpy.context.view_layer.update()
rig=svc.add_builtin_rig(body,'game_engine')
rig.name='Keeper'
rig.data.name='Keeper · studio rig'
rig['dynamic']=True
bones=rig.data.bones
def head(name):return bones[name].head_local.copy()
def tail(name):return bones[name].tail_local.copy()
def tolin(c):return c/12.92 if c<.04045 else ((c+.055)/1.055)**2.4
def mat(name,h,rough=.63,texture=None,alpha=False):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes['Principled BSDF']
    rgba=tuple(tolin(int(h[i:i+2],16)/255) for i in (1,3,5))+(1,)
    bs.inputs['Base Color'].default_value=rgba;m.diffuse_color=rgba
    bs.inputs['Roughness'].default_value=rough
    if texture:
        tex=m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(assets/texture),check_existing=True)
        tex.image.pack();tex.image.filepath_raw='//'+Path(texture).name
        tex.location=(-380,220)
        tex.image.colorspace_settings.name='sRGB'
        m.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
        if alpha:
            m.node_tree.links.new(tex.outputs['Alpha'],bs.inputs['Alpha'])
            m.surface_render_method='DITHERED'
    return m
def put(o,m):
    o.data.materials.clear();o.data.materials.append(m)
    for p in o.data.polygons:p.use_smooth=True;p.material_index=0
    return o
skin=mat('Skin · tea keeper','#bf865e',.53,'skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png')
put(body,skin)
# Fit the hairline, brows and eyes before discarding the helpers.
parts=[
 ('eyes/high-poly/high-poly.mhclo','Eyes','eyes/materials/brown_eye.png',False),
 ('eyebrows/eyebrow001/eyebrow001.mhclo','Eyebrows','eyebrows/eyebrow001/eyebrow001.png',True),
 ('hair/short02/short02.mhclo','Hair','hair/short02/short02_diffuse.png',True)]
fits=[]
for src,kind,tex,alpha in parts:
    obj=svc.add_mhclo_asset(str(assets/src),body,asset_type=kind,subdiv_levels=0,material_type='NONE',import_subrig=False)
    if kind=='Eyes':
        # The second island maps to a black alpha tile reserved for a clear corneal shell.
        bm=bmesh.new();bm.from_mesh(obj.data)
        uv=bm.loops.layers.uv.active
        hidden=[f for f in bm.faces if all(l[uv].uv.x>.86 and l[uv].uv.y<.15 for l in f.loops)]
        assert len(hidden)==490,len(hidden)
        bmesh.ops.delete(bm,geom=hidden,context='FACES')
        bm.to_mesh(obj.data);bm.free()
    fits.append(obj)
    obj.name=kind
    put(obj,mat(obj.name,'#ffffff',.26 if kind=='Eyes' else .62,tex,alpha))
    if kind=='Hair':
        tr=obj.data.materials[0].node_tree
        nf=tr.nodes.new('ShaderNodeTexImage')
        nf.image=bpy.data.images.load(str(assets/'hair/short02/short02_normal.png'))
        nf.image.colorspace_settings.name='Non-Color'
        nf.image.pack();nf.image.filepath_raw='//short02_normal.png';nf.location=(-740,-238)
        nm=tr.nodes.new('ShaderNodeNormalMap');nm.location=(-354,-180)
        nm.inputs[0].default_value=.413
        tr.links.new(nf.outputs[0],nm.inputs['Color'])
        tr.links.new(nm.outputs[0],tr.nodes['Principled BSDF'].inputs['Normal'])
    print('FITTED',obj.name,len(obj.data.vertices),[(m.name,m.type) for m in obj.modifiers])
def active(ob):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=ob;ob.select_set(True)
# Collapse only the adjusted macro targets. Expression keys are reconstructed after tailoring.
active(body)
bpy.ops.object.shape_key_remove(all=True,apply_mix=True)
for mod in list(body.modifiers):
    if mod.type!='ARMATURE':body.modifiers.remove(mod)
original=[v.co.copy() for v in body.data.vertices]
def load_delta(name):
    import gzip
    p=runtime/'mpfb'/'mpfb'/'data'/'targets'/'expression'/'units'/'asian'/(name+'.target.gz')
    result={}
    with gzip.open(p,'rt',encoding='utf-8') as f:
        for line in f:
            if not line or line.startswith('#'):continue
            row=line.strip().split()
            if len(row)!=4:continue
            i,x,y,z=row
            result[int(i)]=V((float(x),-float(z),float(y)))*.1
    return result
deltas=[(n,load_delta(n)) for n in ['eye-left-closure','eye-right-closure','mouth-corner-puller','mouth-compression','eyebrows-left-inner-up','eyebrows-right-inner-up']]
bm=bmesh.new();bm.from_mesh(body.data);bm.verts.ensure_lookup_table()
kept=[]
for v in bm.verts:
    x,y,z=v.co
    # Only the exposed skin is kept. Complete cloth shells replace the covered areas.
    # Retain the shoulder flanks below the turn of the collar. A flat
    # x cut left the free edge higher than the stand when leaning forward.
    if v.index<13380 and (z>1.306 and abs(x)<.175 or abs(x)>.371 and z<1.137):
        kept.append(v.index)
allowed=set(kept)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in allowed],context='VERTS')
bm.to_mesh(body.data);bm.free()
assert len(body.data.vertices)==len(kept)
for i,v in enumerate(body.data.vertices):
    assert (v.co-original[kept[i]]).length<.0001
body.name='Face and hands'
def armature_obj(o):
    for m in list(o.modifiers):
        if m.type!='ARMATURE':o.modifiers.remove(m)
    if not len(o.modifiers):
        m=o.modifiers.new('Skinning','ARMATURE');m.object=rig
    o.parent=rig
    if len(o.vertex_groups)==0:
        grp=o.vertex_groups.new(name='head');grp.add(list(range(len(o.data.vertices))),1.,'REPLACE')
for ob in [body,*fits]:armature_obj(ob)

# Lift and sweep the fringe along the frontal dome. Add tapered flyaways and
# small locks across the silhouette with their roots tucked into the surface.
nape_slots=[]
temple_guides=[]
def groom(hair):
    from mathutils.bvhtree import BVHTree
    rand=random.Random(232)
    def sat(t):return max(0.,min(1.,t))
    def smooth(t):t=sat(t);return t*t*(3.-2.*t)
    origin=V((0.,-.046,1.538))
    for v in hair.data.vertices:
        x,y,z=v.co
        front=smooth((-y-.053)/.079)
        top=smooth((1.626-z)/.066)
        k=front*top
        angle=-k*(.286+.023*cos(87.*x+.5)-.026*sin(57*x)+.183*x)
        u=Quaternion((1,0,0),angle)@(v.co-origin)
        u.y-=.003*k;u.x+=.002*k
        v.co=origin+u
        # Taper to the nape rather than ending in a vertical skirt. The
        # crown is slightly flatter and shifts towards the combed side.
        taper=(1.-smooth((z-1.443)/.041))*smooth((y+.029)/.046)
        v.co.y-=taper*(.00486+.00127*sin(156.*x-.36))
        v.co.x*=1.-.046*taper
        wave=smooth((z-1.557)/.082)
        v.co.x+=.00371*wave
        v.co.z+=wave*(.00287*sin(76.*x+18.*y-.471)+.00148*cos(156.*x-54.*y)-.00596)
        v.co.x*=1.-.033*wave
        v.co.y+=.00096*wave*sin(177.*x+.382)
        # Unequal mass either side of a swept parting. Retain the
        # hairline and let the smaller tufts follow the scalp below.
        p=v.co
        crown=smooth((p.z-1.552)/.053)
        part=p.x+.031-.231*(p.y+.124)-.0068*sin(19.*p.y+.79)
        groove=.00526/(1.+(part/.0074)**2)
        left=smooth((-part+.02)/.056)
        sweep=.00434*(1.-left)-.00378*left
        roll=.00283*sin(137.*part+12.57*p.y+.19)+.00148*sin(292.*p.x+156.*p.y)
        radial=(p-origin).normalized()
        side=V((.0026,0,0))
        side-=radial*side.dot(radial)
        # Preserve minimum radial clearance from the original fitted cap.
        # Open the parting by building up the banks instead of cutting skin.
        relief=sweep+roll-groove
        height=.000789+.417*(relief+sqrt(relief*relief+.0000128))
        v.co=p+crown*(radial*height+side)
    hair.data.update()
    # Smooth the angular crown before sampling roots. Keep the rig live.
    assert hair.data.shape_keys is None
    active(hair)
    smooth_cap=hair.modifiers.new('Rolled crown','SUBSURF')
    smooth_cap.levels=1;smooth_cap.render_levels=1
    bpy.ops.object.modifier_move_to_index(modifier=smooth_cap.name,index=0)
    bpy.ops.object.modifier_apply(modifier=smooth_cap.name)
    assert any(m.type=='ARMATURE' for m in hair.modifiers)
    bm=bmesh.new();bm.from_mesh(hair.data);bm.normal_update()
    tree=BVHTree.FromBMesh(bm)
    border=[(e.verts[0].co.copy(),e.verts[1].co.copy()) for e in bm.edges if e.is_boundary]
    bm.free()
    tones=[mat('Soft black','#271a17',.49),mat('Warm black','#3d2d26',.47),mat('Dormant silver','#8a796a',.52)]
    # Keep the densely filled scalp separate from the short, translucent
    # flyaways. Alpha is a property of each fibre, not a postprocess.
    tones.append(mat('Sable undercoat','#2c1c17',.73))
    for colour,density in zip(tones,[.492,.561,.371]):
        colour.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=density
        colour.surface_render_method='DITHERED'
    verts=[];faces=[];idx=[];density_at={}
    def lock(start,edge=False):
        p,n,i,_=tree.find_nearest(start)
        if n.dot(p-origin)<0:n=-n
        c=p.copy()
        x,y,z=p
        lateral=1 if x>-.029 else -1
        whorl=.23+.7*smooth((-y-.033)/.083)
        direction=V((lateral*(.52+.17*rand.random())*whorl,.628-.198*whorl,-.157+(.72 if edge else .47)*whorl))
        direction+=V((rand.uniform(-.126,.126),rand.uniform(-.113,.111),rand.uniform(-.128,.123)))
        d=(direction-n*direction.dot(n)).normalized()
        tangent=d.cross(n).normalized()
        if d.length==0 or tangent.length==0:return
        bend=rand.uniform(-.002,.005)
        size=rand.uniform(.018,.044) if not edge else rand.uniform(.014,.033)
        half=rand.uniform(.000123,.000294) if edge else rand.uniform(.000078,.000234)
        rise=rand.uniform(.00137,.00346)
        tone=rand.choices([0,1,2],weights=[66,31,1.87 if abs(x)>.058 else .82])[0]
        if tone==2:half*=.531
        ofs=len(verts)
        extra=rand.uniform(.0001,.004) if edge else 0.
        points=[]
        for j in range(8):
            t=j/7.
            q=c+d*((size+extra)*t-extra)+tangent*bend*sin(pi*t)
            a,b,i,_=tree.find_nearest(q)
            if b.dot(a-origin)<0:b=-b
            # Let only the root project past the clipped edge.
            point=a.lerp(q,sat((.41-t)*3.) if edge else .0)
            point+=b*(rise*sin(pi*t*.918)-.00063-.00043*t)
            points.append(point)
        for j,point in enumerate(points):
            t=j/7.
            if 0<j<7:point=point*.51+(points[j-1]+points[j+1])*.245
            w=half*(.13+.87*sin(pi*(.06+.902*t))**.64)
            if edge and t<.31:w*=.46
            verts.extend([point+tangent*w,point-tangent*w])
            if j:
                h=ofs+2*j
                faces.append((h-2,h-1,h+1,h));idx.append(tone)
    for a,b in border:
        if min(a.z,b.z)<1.528 or min(a.y,b.y)<-.071:continue
        # Each old boundary edge now has two children.
        lock(a.lerp(b,rand.random()),True)
    pool=[f for f in hair.data.polygons if f.center.z>1.528 or (f.center.y>-.018 and f.center.z>1.475)]
    for f in rand.choices(pool,weights=[f.area for f in pool],k=1352):
        lock(f.center.lerp(hair.data.vertices[rand.choice(list(f.vertices))].co,rand.random()))
    # Start the roots in the actual scalp, using a continuous hairline at
    # the front instead of copying any of the hair asset's internal UV borders.
    face=bmesh.new();face.from_mesh(body.data);face.normal_update()
    skull=BVHTree.FromBMesh(face);face.free()
    # Hair rises a few millimetres from the scalp before sweeping into
    # larger overlapping tufts. Split each lock toward the tip, matching
    # its direction to the parting. Trace the root onto the actual forehead.
    def line(x):
        return 1.5677+.0033*sin(41*x+.391)**2+.00103*sin(149*x-.468)-.016*smooth((abs(x)-.044)/.017)+.00053*sin(221.*x)+.00147*sin(78.*x-.51)+.0028*math.exp(-((x+.032)/.0087)**2)
    def scalp(x,z):
        return skull.ray_cast(V((x,-.22,z)),V((0.,1.,0.)),.18)[0]
    # Fit a combed forelock across the hair card boundary. Evaluate the
    # envelope between the skin and the visible outer shell in a common
    # coordinate frame. Each strand starts in a follicle and ends under a lock.
    def sweep(x,z0,u,slide,loft,skew):
        t=u*u*(3.-2.*u)
        temple=smooth((abs(x)-.032)/.03)
        end=min(1.618-.026*temple,z0+.048-.009*temple+skew)
        # Each group bends toward its neighbour, curls, and begins
        # to fan out near the crest. The part stays open at the temple.
        tuck=sin(pi*u)*(.00391*sin(213*x+.219)+.00246*sin(398*x-.97))
        a=x+slide*(.372*u+.628*t*t)+tuck*(.41+.59*sin(pi*u))
        z=z0+(end-z0)*u
        # A soft roll over each temple, with a lower left parting.
        centre=.1416+.0033*sin(x*66-.413)+.00184*cos(163*x)
        flank=.046*(abs(a)/.062)**3.32
        front=centre-flank+.00397*sin(pi*u)-.011*smooth((u-.63)/.37)
        front+=sin(pi*u)*(.00247*sin(214.*x+.163)+.00186*sin(142.*x+.713))
        root=scalp(x,z0)
        if root is None:root=V((x,-front,z0))
        q=tree.ray_cast(V((a,-.212,z)),V((0.,1.,0.)),.189)[0]
        skin_point=scalp(a,z)
        tip=-q.y if q else front-.006
        derm=-skin_point.y if skin_point else front-.012
        depth=max(derm+.0027,front)
        # Keep the swept ends just outside the raised crest before tucking
        # them back under it. Continuous colour at the root hides no gaps.
        depth+=.48*max(0.,tip+.0028-depth)*smooth(u*2.11)
        dd=(-root.y-.0004)*(1.-smooth(u*3.62))+depth*smooth(u*3.62)
        v=smooth((u-.71)/.29)
        dd=(1.-v)*dd+v*(tip-.0034)
        dd+=loft*(sin(pi*u)**.72)
        pos=V((a,-dd,z))
        if u>.35:
            # At the parting a parallel ray can miss the cap and leave
            # the whole left fan cut off in mid air. Bend behind the crest
            # in the local radial frame, anchoring the last knot to a real
            # cap triangle. The finest hairs still rise above the surface.
            w=smooth((u-.35)/.65)
            aim=V((a,-front+.0065*w,z+.00246*w))
            radial=(aim-origin).normalized()
            cap=tree.ray_cast(origin+radial*.222,-radial,.191)[0]
            if cap is None or (cap-aim).length>.033:
                cap=tree.find_nearest(aim)[0]
            cap+=radial*(.0013+loft*1.81-.0048*smooth((u-.706)/.294))
            pos=pos.lerp(cap,w)
        # The shallower part lies over the left frontal ridge. Move the bend
        # inwards while the root and terminal knots remain pinned.
        loss=math.exp(-((x+.0363)/.0156)**2)*smooth((u-.103)/.414)*(1.-smooth((u-.593)/.397))
        pos.y+=.00762*loss
        pos.z-=.00314*loss
        return pos
    def comb(xx,birth,n,slide,loft,reach):
        path=[sweep(xx,birth,k/(n-1),slide,loft,reach) for k in range(n)]
        for _ in range(2):
            path=[path[0]]+[(a+2*b+c)*.25 for a,b,c in zip(path,path[1:],path[2:])]+[path[-1]]
        return path
    nx,ny=78,16
    start=len(verts)
    pile=[]
    for i in range(nx):
        x=.122*(i/(nx-1)-.5)
        slide=(.0021+.0032*cos(x*55.))*(1. if x>-.025 else -1.)
        pile.append(comb(x,line(x)+.0027,ny,slide,-.0001+.00042*sin(428.*x),.003))
    for j in range(ny):
        u=j/(ny-1)
        for i in range(nx):
            p=pile[i][j]
            density_at[len(verts)]=u
            verts.append(p)
            if i and j:
                h=start+j*nx+i
                faces.append((h-1-nx,h-nx,h,h-1));idx.append(3)
    success=0
    # Not every tuft has the same width, depth or lean. The part is off
    # centre, and the direction changes as the hairs roll into the temple.
    for group in range(167):
        xx=.1214*((group+rand.random())/167.-.5)
        birth=rand.uniform(-.0027,.00461)+.00127*sin(xx*278.)+.00132*cos(172*xx-.338)
        lean=-1 if xx<-.031+.0037*sin(149.*xx) else 1
        part_weight=.411+.589*smooth(abs(xx+.0301)/.0095)
        slope=(.011+.011*cos(xx*49.)+rand.uniform(-.002,.005))*lean*part_weight
        loft=rand.uniform(.00063,.00295)+.0009*sin(xx*310.)
        skew=rand.uniform(-.007,.008)
        for j in range(9):
            x=xx+rand.uniform(-.00131,.00131)
            z=line(x)+birth+rand.uniform(-.00187,.00259)
            if j==0 and group%3==0:z-=rand.uniform(.001,.0047)
            base=scalp(x,z)
            if base is None or base.y>-.069:continue
            success+=1
            slide=slope+rand.uniform(-.0021,.0029)
            width=rand.uniform(.000046,.000132) if j>1 else rand.uniform(.000083,.000191)
            tone=rand.choices([0,1,2],weights=[65,35,.62])[0]
            left=V((1.,1.14*x/.06,-.198*lean)).normalized()
            lift=loft+rand.uniform(-.0005,.00047)
            reach=skew+rand.uniform(-.0025,.0031)
            ofs=len(verts)
            for i,p in enumerate(comb(x,z,10,slide,lift,reach)):
                t=i/9.
                p.x+=(.00082*sin(257.*x+4.21*t)+.00079*sin(group*.76+j*3.19))*sin(pi*t)
                # Divide the first 9 mm into unequal tufts. Keep their roots on
                # the skin, break the uniform straight lines at grazing angles.
                rootArc=sin(pi*min(1.,t*2.53))**2
                p.x+=(.00196*sin(group*.371+.721*j)+.00084*cos(.617*j-221.*x))*rootArc
                p.z-=rootArc*(.00123+.00062*sin(.81*group+.314)+.0004*cos(j*4.9))
                d=width*(.117+.883*sin(pi*t)**.61)
                verts.extend([p+left*d,p-left*d])
                if i:
                    h=ofs+2*i
                    faces.append((h-2,h-1,h+1,h));idx.append(tone)
    assert success>1100
    # Fine, irregular re-growth along the hairline. These shorter strands
    # rise directly from the forehead into the rooted end of the main tufts.
    short=random.Random(17381)
    for i in range(152):
        a=short.uniform(-.0577,.0576)
        bend=(1. if a>-.027 else -1.)*short.uniform(-.0013,.00417)+.00137*sin(a*167.)
        depth=short.uniform(.00046,.00173)
        h=line(a)+short.uniform(-.0066,-.0006)
        for j in range(short.randint(2,4)):
            x=a+short.uniform(-.0016,.0019)
            z0=h+short.uniform(-.00149,.00242)
            high=short.uniform(.00683,.014)
            bow=bend+short.uniform(-.00161,.00161)
            half=short.uniform(.000039,.000091)
            tone=short.choices([0,1],weights=[72,28])[0]
            path=[]
            for k in range(7):
                u=k/6.
                xx=x+bow*(.43*u+.57*sin(2.808*u))+.00101*sin(4.08*u)*u
                zz=z0+high*u
                pos=scalp(xx,zz)
                if pos is None:break
                inward=.00042+.00036*smooth((u-.81)/.19)
                pos.y+=inward-depth*sin(pi*u)**.672-.00059*smooth(u/.4)
                cross=V((1.,.815*xx/.06,-bow/high)).normalized()
                d=half*(.15+.85*sin(pi*u)**.6)
                path.extend([pos-cross*d,pos+cross*d])
            if len(path)!=14:continue
            start=len(verts)
            verts.extend(path)
            for k in range(1,7):
                ii=start+k*2
                faces.append((ii-2,ii-1,ii+1,ii));idx.append(tone)
    # Fine locks breaking over the heavier fringe. Grow each strand
    # from a measured point on the brow, a short distance clear of the
    # face. Keep the tips tapered and the arc off the eyebrows.
    wave=random.Random(732507)
    for j in range(89):
        base_x=wave.uniform(-.0558,.0556)
        direction=-1. if base_x<-.028 else 1.
        turn=wave.uniform(.0047,.0166)*direction
        height=wave.uniform(.0038,.0084)+.00156*smooth((base_x+.031)/.024)
        if j%7==0:height+=.0021
        for strand in range(wave.randint(2,5)):
            x=base_x+wave.uniform(-.0017,.0015)
            z0=line(x)+wave.uniform(.0013,.0045)
            curl=turn+wave.uniform(-.0024,.0022)
            h=height*wave.uniform(.69,1.31)
            rise=wave.uniform(.0011,.0028)
            width=wave.uniform(.000034,.000079)
            tone=wave.choices([0,1],weights=[7,3])[0]
            path=[]
            for i in range(9):
                t=i/8.
                q=t*t
                flex=.00291*sin(114.*base_x+1.183*j)+.000373*cos(1.1*strand+j*.589)
                xx=x+curl*(.386*q+.614*t)+flex*sin(t*pi)
                zz=z0+.00147*sin(t*pi)-h*(.63*t+.37*q)
                pos=scalp(xx,zz)
                if pos is None:break
                pos.y-=rise*sin(t*pi)**.75+.00041*sin(t*2.8)+.00028*t-.00027*(1.-t)**4
                tangent=V((curl*(.614+.772*t)+pi*flex*cos(pi*t),0.,.00147*pi*cos(t*pi)-h*(.63+.74*t)))
                normal=V((pos.x,-.061,.031))
                across=tangent.cross(normal).normalized()
                if across.length<.9:break
                across*=width*(.017+.983*(1.-t**1.421))
                path.extend((pos-across,pos+across))
            if len(path)!=18:continue
            start=len(verts)
            verts.extend(path)
            for i in range(1,9):
                u=start+2*i
                faces.append((u-2,u-1,u+1,u));idx.append(tone)
    # Trace fine descending tufts directly on the temple, clear of the ear.
    for side in (-1,1):
        for j in range(268):
            y=-rand.uniform(.068,.102)
            z=1.504+.034*smooth((-y-.073)/.03)+rand.uniform(-.003,.012)
            dy=rand.uniform(.0017,.0052)
            dz=rand.uniform(.009,.024)
            wide=V((.16*side,1,.12)).normalized()*rand.uniform(.00005,.000143)
            strand=[]
            for k in range(7):
                u=k/6.
                a=y+dy*u+.00072*sin(pi*u)
                h=z+u*dz
                point=skull.ray_cast(V((.113*side,a,h)),V((-side,0,0)),.096)[0]
                if point is None or abs(point.x)<.049 or abs(point.x)>.073:break
                cap=tree.ray_cast(V((.113*side,a,h)),V((-side,0,0)),.096)[0]
                if cap:point.x+=(cap.x-point.x)*smooth(u*1.446)
                point.x+=side*(.00143*sin(pi*u)-.00014)
                w=wide*(.23+.77*sin(pi*u))
                strand.extend([point+w,point-w])
            if len(strand)!=14:continue
            ofs=len(verts)
            verts.extend(strand)
            for k in range(1,7):
                i=ofs+2*k
                faces.append((i-2,i-1,i+1,i));idx.append(0 if j%4 else 1)
    # Fit the inboard roots through the temples. At grazing angles the
    # projected forehead and side cards leave a small triangular opening.
    # The inner patch follows the actual skin and curls under the sideburn.
    def cross_head(side,y,z,factor):
        source=V((.113*side,y,z));d=V((-side,0.,0.))
        point=skull.ray_cast(source,d,.105)[0]
        if point is None:raise ValueError('temple misses skin')
        cap=tree.ray_cast(source,d,.105)[0]
        if cap is not None:
            point.x+=factor*(cap.x-point.x)*.674
        return point
    def corner(v):
        return 1.514+.052*smooth((v-.093)/.024)+.00971*smooth((v-.085)/.011)
    for side in (-1,1):
        ofs=len(verts)
        for j in range(12):
            t=j/11.
            for i in range(19):
                v=.082+.037*i/18.
                z0=corner(v)+.00086*sin(v*571.)
                z=z0+(1.588-z0)*t
                a=cross_head(side,-v,z,smooth(3.1*t))
                a.x+=side*(-.00015+.00157*smooth(t*5.7))
                density_at[len(verts)]=t
                verts.append(a)
                if i and j:
                    h=ofs+19*j+i
                    faces.append((h-20,h-19,h,h-1)[::side]);idx.append(3)
        for j in range(128):
            v=rand.uniform(.092,.116)
            z0=corner(v)+rand.uniform(-.0058,.0013)
            length=rand.uniform(.014,.027)
            drift=rand.uniform(.005,.014)
            wide=V((.16*side,1.,.6)).normalized()*rand.uniform(.000058,.000165)
            ofs=len(verts)
            for k in range(7):
                u=k/6.
                a=cross_head(side,-v+drift*u*u,z0+u*length,smooth(u*2.17))
                a.x+=side*(rand.uniform(.00162,.00217)*sin(pi*u)-.00017)
                w=wide*(.17+.83*sin(pi*u))
                verts.extend([a+w,a-w])
                if k:
                    h=ofs+2*k
                    faces.append((h-2,h-1,h+1,h));idx.append(1 if j%3==0 else 0)
    # A short backing of fine hair and individual wisps share the original
    # combed mesh. Reproject them after the last pass on the skull.
    nx2,ny2=86,9
    root=len(verts)
    for j in range(ny2):
        for i in range(nx2):
            k=len(verts);u=i/(nx2-1.);t=j/(ny2-1.)
            density_at[k]=.198*t*min(1.,20.*min(u,1.-u))
            x=.096*(u-.5)
            nape_slots.append((k,x,t,0.,0.,0.,0.))
            verts.append(V((x,0.,1.446+t*.024)))
            if i and j:
                faces.append((k-nx2-1,k-1,k,k-nx2));idx.append(3)
    for j in range(425):
        x=rand.uniform(-.0485,.0485)
        swing=rand.uniform(-.0027,.0024)-x*.039
        length=rand.uniform(.0136,.0256)
        half=rand.uniform(.000039,.000108)
        band=rand.uniform(-.0045,.00415)
        bend=rand.uniform(-.00119,.001216)
        turn=rand.uniform(.00079,.00198)
        ofs=len(verts)
        for k in range(7):
            u=k/6.
            xx=x+swing*u+bend*sin(pi*u)
            width=half*(.074+.926*sin(pi*u)**.66)
            for side in (-1.,1.):
                nape_slots.append((len(verts),xx+width*side,u,length,band,turn,bend))
                verts.append(V((xx+width*side,0.,1.445+band+u*length)))
            if k:
                h=ofs+2*k
                faces.append((h-2,h-1,h+1,h));idx.append(1 if j%3==0 else 0)
    # Draw a handful of escaping hairs across the outer shell. The tuft
    # centre is picked by surface area and the comb direction lies in its
    # tangent plane. A two-sided ribbon traces an arc, touching the shell at
    # both ends. Keep the foliage and wardrobe on their own random streams.
    crest=random.Random(37946)
    chosen=[f for f in pool if f.center.z>1.558 and f.area>1e-8]
    for f in crest.choices(chosen,weights=[f.area for f in chosen],k=219):
        base=f.center.lerp(hair.data.vertices[crest.choice(list(f.vertices))].co,crest.random()*.841)
        outward=(base-origin).normalized()
        n=f.normal.copy()
        if n.dot(outward)<0:n=-n
        n=n.lerp(outward,.44).normalized()
        up=smooth((base.z-1.541)/.092)
        part=smooth((base.x+.037)/.015)*2.-1.
        flow=V((.341*part-.149*up,.46+.48*up,-.71+.84*up))
        flow-=n*n.dot(flow)
        if flow.length<.03:continue
        flow.normalize()
        normal=n.cross(flow).normalized()
        bank=crest.uniform(-.002,.0021)
        lift=crest.uniform(.00268,.00613)
        if crest.random()<.164:lift*=1.74
        length=crest.uniform(.0198,.043)
        for strand_index in range(crest.randint(2,4)):
            t0=crest.uniform(-.004,.002)
            side=crest.uniform(-.00187,.00242)
            off=crest.uniform(-.0011,.0014)
            arc=crest.uniform(.739,1.265)*lift
            half=crest.uniform(.000098,.000202)
            lean=crest.uniform(-.624,.462)
            tangent=(normal+n*lean).normalized()
            tone=crest.choices([0,1,2],weights=[60,39,1])[0]
            path=[]
            for k in range(9):
                u=k/8.
                point=base+flow*((u-.462)*length+t0)+normal*(side+u*off+bank*sin(pi*u))
                point+=n*(arc*sin(pi*u)**.86-.00027)
                if k in (0,8):
                    a=tree.find_nearest(point)[0]
                    if (a-point).length>.006:break
                    point=a-n*.00043
                path.append(point)
            if len(path)!=9:continue
            first=len(verts)
            for k,p in enumerate(path):
                u=k/8.
                if k in (1,7):p=.362*p+.319*(path[k-1]+path[k+1])
                d=tangent*half*(.13+.87*sin(pi*u)**.61)
                verts.extend([p+d,p-d])
                if k:
                    h=first+k*2
                    faces.append((h-2,h-1,h+1,h));idx.append(tone)
    # Short temple locks start along the ear, turn forward, then taper
    # towards the cheek. Reserve edge pairs here. The final skin surface
    # is available below, after the ear and temple have been shaped.
    rng=random.Random(778093)
    for side in (-1,1):
        for group in range(41):
            base=.061+.042*(group+.37*rng.random())/41.
            cover=smooth((base-.075)/.023)
            edge=1.496+.0167*(1.-smooth((base-.054)/.016))+.007*cover+.030*smooth((base-.09)/.015)
            edge+=.00174*sin(base*471.+side)+.0013*side+.0012*cos(749.*base)
            opening=.0027+.011*cover
            length=rng.uniform(.0086,.0196)+.009*cover
            bend=rng.uniform(-.0017,.0025)
            for _ in range(rng.randint(3,6)):
                forward=base+rng.uniform(-.0011,.0014)
                end=edge+rng.uniform(-.0053,.0053)
                rise=length*rng.uniform(.97,1.326)+.00278
                turn=opening+rng.uniform(-.0032,.004)
                width=rng.uniform(.000091,.000228)
                lift=rng.uniform(.00071,.00189)
                tone=0 if rng.random()>.239 else 1
                offset=len(verts)
                temple_guides.append((offset,side,forward,end,rise,turn,bend,width,lift))
                for k in range(6):
                    verts.extend((V((side*.068,-forward-.00007,1.502-.011*k/5.)),V((side*.068,-forward+.00007,1.502-.011*k/5.))))
                    if k:
                        h=offset+k*2
                        faces.append((h-2,h-1,h+1,h)[::-side]);idx.append(tone)
    mesh=bpy.data.meshes.new('Combed hair')
    mesh.from_pydata(verts,[],faces);mesh.update()
    assert len(density_at)==nx*ny+12*19*2+nx2*ny2
    bud=mesh.attributes.new('_bud','FLOAT','POINT')
    bud.data.foreach_set('value',[density_at.get(k,1.) for k in range(len(verts))])
    ob=bpy.data.objects.new('Combed hair',mesh);scene.collection.objects.link(ob)
    for m in tones:mesh.materials.append(m)
    for j,p in enumerate(mesh.polygons):p.use_smooth=True;p.material_index=idx[j]
    armature_obj(ob)
groom(bpy.data.objects['Hair'])

# Add one real level of geometry around eyelids, mouth, fingers and ears.
# Express the eyelid and brow movements on the corresponding accessory
# meshes. Upper and lower lashes need different anchors during a blink.
def arc(x):
    x=max(0.,min(1.,x))
    return x*x*(3.-2.*x)
blinks=[1.08,4.42,6.5,10.91,14.29,17.74,19.83,22.16,25.52,28.33,31.87,36.54,38.87]
def expression(key,name):
    def put(f,v):
        key.value=v
        key.keyframe_insert(data_path='value',frame=1+round(30*f))
    if name.endswith('closure'):
        put(0.,0.)
        for start in blinks:
            for d,v in [(-.1,0.),(-.018,.86),(.04,.842),(.136,0.)]:put(start+d,v)
        put(40.,0.)
        return
    curve={
        'mouth-corner-puller':[(0,.02),(3.66,.046),(5.15,.14),(6.48,.083),(7.41,.089),(8.44,.164),(9.18,.072),(11.68,.062),(13.22,.143),(14,.092),(17,.039),(17.866,.118),(18.27,.276),(18.56,.419),(18.936,.461),(19.288,.408),(19.55,.396),(20.24,.442),(20.77,.333),(21.54,.273),(23.1,.127),(26,.047),(30,.008),(35,.072),(39,.02),(40,.02)],
        'mouth-compression':[(0,.063),(4,.02),(6.5,.22),(7.3,.21),(8.9,.05),(10.8,.094),(12.8,.229),(15.1,.178),(17,.024),(21,.014),(24,.092),(26,.205),(28.5,.091),(36,.151),(38,.054),(40,.063)],
        'eyebrows-left-inner-up':[(0,.018),(1.71,.124),(5,.011),(9,.051),(12.5,.02),(14.1,.116),(16.1,.023),(17.91,.27),(18.54,.112),(18.95,.096),(20.1,.194),(22.25,.114),(25,.015),(27.2,.117),(32.9,.022),(35,.064),(39.6,.018),(40,.018)],
        'eyebrows-right-inner-up':[(0,.02),(1.75,.106),(5,.012),(9,.048),(12.5,.013),(14.3,.106),(16.3,.031),(17.724,.108),(18.627,.215),(18.97,.153),(20.32,.067),(22.5,.081),(25,.031),(27.1,.094),(32.9,.018),(35,.066),(39.6,.02),(40,.02)]
    }
    for t,v in curve[name]:put(t,v)
def brow_motion(ob,surface=False):
    from mathutils.kdtree import KDTree
    face=KDTree(len(kept))
    for i,v in enumerate(body.data.vertices):
        if 1.495<v.co.z<1.56 and v.co.y<-.09:face.insert(v.co,i)
    face.balance()
    points=ob.data.vertices
    close=[]
    for v in points:
        if surface:
            close.append(v.co.copy())
        else:
            # Slight asymmetric lift, a less graphically straight contour.
            a=arc((abs(v.co.x)-.011)/.036)
            v.co.z+=.00134*sin(3.41*a)-.00131*a+.0007*sin(v.co.x*139.)+.00067
            v.co.x*=.99
            close.append(v.co.copy())
    ob.data.update()
    ob.shape_key_add(name='Basis')
    for name,delta in deltas:
        if not name.startswith('eyebrows-'):continue
        key=ob.shape_key_add(name=name,from_mix=False)
        for v,p in zip(key.data,close):
            q=V();den=0.
            for xyz,i,r in face.find_n(p,4):
                w=1./max(.00046,r)**2
                q+=delta.get(kept[i],V())*w;den+=w
            v.co+=q/den
        expression(key,name)
brow_motion(bpy.data.objects['Eyebrows'])
# The shell is fitted to the particular pair of corneas. Rotate in head
# space about the fitted centres. Smaller movements precede turns of the head.
def gaze(ob):
    def origin(p):return V((.029139*(1 if p.x>0 else -1),-.1175074,1.52255))
    for v in ob.data.vertices:
        o=origin(v.co)
        r=v.co-o
        if r.y<-.004:
            v.co=o+r.lerp(r.normalized()*.01476,.938*arc(-r.y/.009))
        # Vergence at approximately one metre when looking at a nearby object.
        v.co=o+Quaternion((0,0,1),-.017 if v.co.x>0 else .017)@(v.co-o)
    ob.data.update()
    ob.shape_key_add(name='Basis')
    # pitch down is positive about +X. yaw is positive toward local +X.
    keys=[(0.,-.026,.052),(.34,-.04,.113),(.932,-.037,.102),(1.152,.114,.032),(1.55,.116,.02),(2.073,.047,.019),(3.29,.042,.003),
          (3.417,-.101,.051),(4.36,-.075,.054),(4.48,.097,.013),(5.28,.068,.027),(5.421,.146,.166),(6.41,.135,.187),(6.55,.067,.159),
          (7.86,.055,.154),(8.14,-.081,.076),(9.9,-.074,.108),(10.05,.025,.027),(11.,.03,.027),(11.23,.157,.174),
          (12.34,.138,.168),(12.456,.113,.143),(13.05,.09,.1),(14.244,.113,.146),(14.38,.05,.074),(15.541,.05,.088),
          (15.64,.122,.189),(16.51,.11,.169),(16.64,-.057,.02),(17.51,-.075,-.03),(17.674,-.181,-.038),(18.61,-.188,-.025),
          (18.75,-.112,-.011),(19.42,-.116,.023),(19.6,-.057,.034),(20.513,-.019,.021),(20.673,-.095,.068),(21.96,-.077,.086),
          (22.26,.069,.006),(24.3,.022,.047),(25.13,.022,.098),(25.25,.166,.198),(26.45,.16,.185),(27.218,.141,.146),
          (28.43,-.115,.011),(30.047,-.029,.047),(32.,-.024,.019),(33.12,.124,.013),(35.9,.098,.006),(36.81,.053,.117),
          (37.932,.033,.128),(38.13,-.126,.054),(39.814,-.026,.052),(40.,-.026,.052)]
    for name,axis,sign,field in [('read-right',(0,0,1),1,1),('read-left',(0,0,1),-1,1),('read-down',(1,0,0),1,2),('read-up',(1,0,0),-1,2)]:
        q=Quaternion(axis,sign*.22)
        key=ob.shape_key_add(name=name,from_mix=False)
        for p in key.data:
            o=origin(p.co)
            p.co=o+q@(p.co-o)
        for t,yaw,tilt in keys:
            key.value=max(0.,(yaw if field==1 else tilt)*sign/.22)
            key.keyframe_insert(data_path='value',frame=1+round(t*30))
gaze(bpy.data.objects['Eyes'])
# The gaze residual has a rigid pivot per eye. The underlying four shape
# tracks still carry the glances. No constraint or driver is needed at play.
eyes=bpy.data.objects['Eyes']
active(rig)
bpy.ops.object.mode_set(mode='EDIT')
for side,sg in [('l',1),('r',-1)]:
    edit=rig.data.edit_bones
    bone=edit.new('Look_'+side)
    bone.head=(.029139*sg,-.1175074,1.52255)
    bone.tail=bone.head+V((0.,-.012,0.))
    bone.parent=edit['head']
bpy.ops.object.mode_set(mode='OBJECT')
eyes.vertex_groups.clear()
for side,sg in [('l',1),('r',-1)]:
    g=eyes.vertex_groups.new(name='Look_'+side)
    g.add([v.index for v in eyes.data.vertices if v.co.x*sg>0.],1.,'REPLACE')
bones=rig.data.bones

# Carve the paired nasal vestibules into the underside. The base asset
# brings the rim and a set of concentric loops, but caps their centres flush.
# Offsets are applied to the rest mesh before transferring the expressions.
def portrait_detail():
    from math import exp
    for v in body.data.vertices:
        x,depth,height=v.co.x*1000.,-v.co.y*1000.,v.co.z*1000.
        u=abs(x)
        if not 1412.<height<1557. or depth<106.:continue
        def bell(cx,cz,rx,rz):
            return exp(-((u-cx)/rx)**2-((height-cz)/rz)**2)
        if 1471.<height<1483. and u<18. and depth>137.:
            inlet=arc((1480.26-height)/2.06)*arc((height-1471.2)/4.15)
            across=u-8.84-.192*(145.-depth)
            along=depth-145.18-.088*across
            r=((across/(3.92 if x>0 else 3.77))**2+(along/3.97)**2)**.5
            dip=arc((1.-r)/.67)*inlet
            v.co.z+=.00512*dip-.000472*exp(-((r-1.02)/.21)**2)*inlet
            v.co.y+=.00052*dip
            v.co.x-=(.00015 if x>0 else -.00011)*dip
        # Alar wing, infraorbital groove, cheek pad and chin.
        fwd=(.72*bell(14.4,1480.,3.55,3.41)
             +.605*bell(1.,1484.4,7.76,6.25)
             -.57*bell(17.81,1476.7,2.73,5.2)
             +.69*bell(30.9,1513.8,13.2,2.9)
             -.526*bell(29.,1509.2,14.,2.51)
             +(1.42 if x<0 else 1.05)*bell(41.,1496.6,18.6,12.4)
             +1.31*bell(1.,1430.7,18.5,7.79)
             -.76*bell(1.,1440.2,13.,2.56))
        # The nasolabial fold follows a curved path from the nostril.
        # Its outer bank is convex, the inner edge recedes a fraction of a mm.
        d=1477.-height
        line=u-16.18-d*.529+d*d*.0043-.77*(1. if x>0 else -1.)
        crease=arc((d+4.)/6.)*arc((31.-d)/17.)
        fwd+=crease*(1.06*exp(-((line-5.9)/5.73)**2)-1.024*exp(-(line/2.44)**2))
        fwd+=.49*bell(38.44,1511.,11.,5.6)-.38*bell(37.,1506.1,16.1,2.83)
        fwd+=.414*bell(18.,1535.2,9.4,4.21)-.242*bell(5.5,1535.7,1.99,8.)
        fwd+=.692*bell(7.,1465.,7.18,6.33)-.522*bell(1.3,1466.,2.23,6.78)
        # A narrow cheek break beneath the outer eye. Do not move
        # the lid margin used to seat the lashes or reshape the eyeball.
        fwd+=(.93 if x<0 else 1.28)*bell(45.,1501.,13.42,10.3)
        fwd-=.916*bell(51.,1472.4,10.12,18.)
        fwd-=.724*bell(37.,1463.3,8.48,12.3)
        fwd+=.827*bell(44.,1448.2,13.,7.06)
        fwd-=.358*bell(32.,1508.6,10.78,2.44)
        fwd+=.761*bell(12.,1492.2,3.86,10.8)
        fwd+=.995*bell(11.,1533.,5.,4.63)-.593*bell(5.2,1534.,1.21,4.77)
        fwd-=.418*bell(24.3,1452.8,1.8,4.83)
        fwd+=.781*bell(1.,1426.8,17.,7.63)
        fwd-=.361*bell(26.,1451.,1.91,3.89)
        fwd+=.391*bell(25.3,1446.5,3.95,6.6)
        if x>0:
            fwd-=.297*bell(17.,1493.8,7.55,11.67)
            fwd+=.718*bell(34.,1468.,17.,18.)
        rail=arc((depth-111.)/16.)
        v.co.y-=.001*fwd*rail
        # Avoid a perfectly straight mouth line. Retain the commissure.
        v.co.z+=.00131*bell(18.2,1457.,5.2,6.47)*rail*(1. if x<0 else -.41)
        # Break the lower lip plane, with a very shallow cupid's bow.
        v.co.z+=rail*(.00069*bell(6.94,1458.,4.93,4.29)-.0007*bell(0.,1457.,2.19,3.91))
        v.co.z+=rail*(.00052*bell(15.44,1451.,7.62,3.74)-.00046*bell(1.1,1450.,10.57,4.36))
        v.co.y-=rail*(.00079*bell(7.07,1445.4,5.34,3.01)-.00041*bell(0.,1445.,2.57,3.37))
        v.co.y+=.00057*bell(21.2,1456.1,4.2,5.78)*rail
    body.data.update()
portrait_detail()

# Final form in the editable asset. Fit the outer and under layers from
# the same field, including each flyaway. The pole-to-scalp test in
# bake_actor is repeated on the evaluated and triangulated mesh.
def rest_finish():
    def ss(x,lo,hi):return arc((x-lo)/(hi-lo))
    def bell(q):return math.exp(-q*q)
    for name in ['Hair','Combed hair']:
        hair=scene.objects[name]
        for vert in hair.data.vertices:
            point=vert.co
            x,y,z=1000*point.x,1000*point.z,-1000*point.y
            u=abs(x)
            front=ss(z,67,124)
            upper=ss(y,1544,1609)
            side=ss(u,43,81)*ss(y,1514,1560)
            band=bell((y-1571)/39)
            sweep=x+28+(144-z)*.176-(y-1561)*.394
            gap=bell(sweep/9.4)
            flow=x-.408*(y-1556)+.38*(z-145)+4.31*sin((y-1551)*.048)
            whorls=.926*sin(.234*flow)+.436*sin(.297*flow+.812)+.227*sin(.482*flow-.81)
            crown=ss(y,1571,1626)
            curl=2.31*sin(.106*sweep+.218)+.724*cos(.227*sweep+.52)
            brim=ss(z,115,149)*bell((y-1591)/26)
            points=.98*sin(.184*z+.15*y)+.42*sin(.31*z-.058*y)+.47*cos(.117*z+.172*y)
            right=ss(x,-36,48)
            ear=side*band*ss(u,67,83)*(1.-ss(z,79,115))
            nap=(1-ss(y,1441,1497))*(1-ss(z,-16,33))
            forelock=3.63*bell((x-28-.264*(y-1568))/20)*bell((y-1576)/20)*front
            dx=(1 if x>0 else -1)*ear*(-6.02-.478*right+.82*points)
            dx+=crown*(1.97+1.05*sin(.121*z+.61)+.697*sin(sweep*.14))*ss(z,-5,46)
            dy=crown*(2.36+1.75*right+1.24*curl+points*.62-3.26*gap)+front*upper*(whorls-1.43)-forelock
            # The brushed side has more volume. Follow its lateral lay.
            drift=bell((x-12.-.157*(y-1593.))/36)*ss(y,1563,1612)*ss(z,2.,114)
            dx+=5.31*drift-1.678*crown*gap*front
            dy+=drift*(2.96+1.714*sin(.187*flow))
            dy+=.918*ear*points+.71*nap*(3.27*cos(.189*x)+5.13)
            dz=brim*(-5.47+1.31*whorls+curl*.603-2.64*gap)+.566*ear*points+.49*forelock
            dz+=nap*(1.3*sin(.21*x)+3.78)
            point+=V((dx,-dz,dy))*.001
        hair.data.update()
    # Do not displace the actual eyelid margins, the point of grip,
    # or the neckline. The expression deltas follow the new neutral face.
    for vert in body.data.vertices:
        pt=vert.co
        if pt.z<1.376 or pt.z>1.542 or abs(pt.x)>.097:continue
        x,y,z=1000*pt.x,1000*pt.z,-1000*pt.y
        u=abs(x);s=1 if x>0 else -1
        def bump(x0,y0,w,h):return bell((u-x0)/w)*bell((y-y0)/h)
        front=ss(z,78,127)
        roll=(1-ss(y,1509.5,1515.6))*ss(y,1415,1438)
        far=roll*ss(z,64,118)
        groove=u-18.3-.591*(1476-y)+.0061*(1476-y)**2-.611*s
        nlf=ss(y,1447,1462)*(1-ss(y,1474,1481))
        alae=bump(15.6,1477,3.9,5.88)
        eye=(1-ss(y,1511,1515.7))*front
        sulcus=1510.7+.014*(u-26.5)**2-.064*(u-24.)
        dz=eye*bell((u-30.5)/13.)*(.56*bell((y-sulcus-2.27)/1.86)-.476*bell((y-sulcus)/1.98))
        dz+=far*((1.817-.45*s)*bump(39.8,1490.6,15.,14.7)-1.114*bump(48.1,1465.,11.83,21.))
        dz+=far*(.481*alae-.586*bump(19,1478.8,3.39,5.1)+.947*bump(4.8,1490.1,7.,21.4))
        dz+=far*nlf*(1.01*bell((groove-4.527)/6.2)-.621*bell(groove/2.52))
        dz+=front*(-.891*bump(4,1439.3,11.47,2.6)+2.24*bump(4,1429.2,17,9.15))
        dz+=front*(.891*bump(12,1444.6,6.54,3.03)-.693*bump(24,1451.2,2.07,7.13))
        jaw=ss(z,66,94)*ss(y,1409,1429)*(1-ss(y,1453,1479))*ss(u,10,43)
        dx=s*(far*.892*bump(48,1494.6,18.3,11.52)+jaw*(1.88-.342*s))
        dy=front*(.825*s*bump(20.,1451.,6.76,7.88)-.669*bump(8.,1447.,11.,4.5))
        dy-=ss(y,1402,1414)*(1-ss(y,1419,1431))*front*1.618
        helix=ss(u,67,78)*(1-ss(z,60,85))*ss(y,1459,1475)*(1-ss(y,1527,1541))
        lobe=helix*(1-ss(y,1473,1488))
        ridge=helix*ss(y,1512,1530)
        dx+=s*(.953*helix-2.346*lobe-.723*ridge)
        dy+=helix*(.91*s-.82+.774*sin(.25*z+.018*y))-2.412*lobe+1.461*ridge
        dz+=.72*lobe-1.633*ridge+helix*.717
        # A short middle tubercle, two shallower upper pads and a less
        # uniform lower lip. Follow the paired inner edges in section
        # rather than sculpting a round dent at the corners of the mouth.
        seam=1449.02+.0094*u*u+.28*math.sin(.222*x)
        pad=front*bell((y-seam)/6.9)
        dy+=pad*(-.351*bell(u/4.06)+.261*bell((u-6.91)/4.68))
        dy+=pad*(-1.362*bell((u-19.86)/7.26)+.528*bell((u-10.73)/4.48)*s)
        corner=bump(22.4,1451.6,4.71,7.32)
        dx+=s*front*(.679*corner+.317*bump(14.3,1446.8,6.,4.28))
        dz+=front*(1.035*bump(.4,1449.5,3.58,3.14)-1.224*bump(11.04,1456.,10.42,4.12)
            +1.179*bump(4.16,1444.2,8.86,3.54)-.488*bump(21.7,1452.1,3.18,3.9))
        # Keep a continuous transition from lip into cheek and provide a
        # padded lower plane and the soft fold under the corner.
        dy+=front*(.586*bump(11.3,1442.,8.68,5.72)-.871*bump(9.23,1459.1,7.41,3.97))
        dz+=front*(.648*bump(27.1,1446.,4.1,7.94)-.422*bump(25.2,1442.6,2.7,6.1))
        # Put the jaw angle further back. Keep the masseter full under the
        # ear while pulling in the lower cheek and the end of the chin.
        plane=ss(z,39,79)*(1.-ss(y,1476,1506))*ss(y,1413,1437)
        dx+=s*((2.36-.323*s)*plane*bump(52,1452.,16.67,10.16)
               -2.38*far*bump(48.2,1472.,14.74,18.21)
               -1.71*front*bump(26.4,1425.71,15.73,14.9))
        dz+=front*(.528*bump(25.89,1456.1,7.12,6.39)-.536*bump(7.,1429.4,18.6,7.95))
        # Model concha, posterior ridge, antitragus, free helix and the
        # detached pad of each lobe in a local sagittal section.
        pinna=ss(u,62.3,70.1)*ss(z,22.9,31.4)*(1.-ss(z,53.1,63.))*ss(y,1467,1475)*(1.-ss(y,1528,1534))
        def earpoint(d,h,rx,ry):
            return bell((z-d)/rx)*bell((y-h-.681*s)/ry)
        bowl=earpoint(43.7,1498.5,4.74,6.92)
        rim=earpoint(36.93,1508.,3.05,10.42)
        fan=earpoint(40.2,1516.3,3.99,5.12)
        teardrop=earpoint(46.1,1479.5,6.13,6.56)
        notch=earpoint(42.15,1486.5,2.87,2.34)
        lip=earpoint(49.3,1494.4,2.96,3.37)
        dx+=s*pinna*(-1.693*bowl+1.976*rim+1.215*fan-.976*notch+.771*lip+1.334*teardrop)
        dy+=pinna*(-1.83*teardrop+.49*rim-.488*bowl-.719*lip)
        dz+=pinna*(1.692*teardrop-1.036*lip-.64*rim+.314*bowl)
        # Roll the helix back around the head and detach the lobe
        # gradually from the face. Preserve the concha depth and tragus.
        curl=ss(u,64.,81.)*ss(y,1468.,1479.)*(1-ss(y,1521.,1532.))
        base=earpoint(44.8,1477.9,7.45,7.91)
        helixvalley=earpoint(34.,1500.,1.976,13.85)
        arch=earpoint(38.9,1516.,3.06,3.03)
        fork=earpoint(39.8,1505.2,2.56,5.24)
        pin=earpoint(48.2,1493.6,3.27,2.37)
        dx+=s*curl*(-(3.19-.388*s)-.911*base-1.816*helixvalley+1.337*arch+1.068*fork+1.021*pin)
        dy+=curl*(3.185*ss(u,75.,82.)*base-1.611*earpoint(37.,1519.,6.75,4.24))
        dz+=curl*(-1.062+.993*earpoint(35.1,1510.7,7.61,11.4)+1.526*base)
        # The tendon runs down and forward from just under the ear.
        # Keep the seam of the stand collar and the occiput fixed.
        h=ss(y,1380.,1399.)*(1.-ss(y,1455.,1471.))*ss(u,9.,27.)
        exposure=ss(z,2.,24.)*(1.-ss(z,71.,92.))
        mastoid=64.7-.437*(y-1393.)
        ridgeZ=bell((z-mastoid)/9.64)
        spine=h*exposure*(1.-ss(y,1421.,1456.)*ss(z,53.,79.))
        channel=bell((z-mastoid+13.42)/8.48)
        dx+=s*spine*(-3.16+3.628*ridgeZ-2.31*channel-1.78*bell((y-1412.)/12.8))
        dz+=spine*(2.016*ridgeZ-.782*channel-.752)
        # A soft submandibular hollow, jaw corner and thyroid notch.
        sub=ss(z,54.,72.)*(1.-ss(z,90.,118.))*ss(y,1388.,1397.)*(1.-ss(y,1427.,1448.))
        dz+=sub*(3.41*bump(1.,1391.6,8.1,5.39)-2.43*bump(7.,1404.,12.2,8.1)-2.786*bump(18.,1398.,8.,14.5))
        dy+=sub*(3.28*bump(20.,1411.2,21.6,13.8)+1.432*bump(36.1,1424.3,16.,11.5))
        mass=bell((y-1436.4+.208*(z-75.))/8.62)*ss(z,40.,64.)*(1.-ss(z,87.,113.))
        dx+=s*mass*ss(u,29.,47.)*1.817
        # The pinna has a rolled outer rim, an undercut at the notch
        # and a convex pad hanging free below the tragus. Work in the
        # shaped sagittal section so these are editable in the cage.
        ex,ey,ez=u+s*dx,y+dy,z+dz
        if 62.<ex and 1464.<ey<1538. and 16.<ez<69.:
            def patch(c,h,b,g):
                return bell((ez-c)/b)*bell((ey-h-.46*s)/g)
            a=ss(ex,62.4,69.8)*ss(ez,16.8,24.6)*(1.-ss(ez,56.,68.))
            a*=ss(ey,1464.,1472.)*(1.-ss(ey,1531.,1538.))
            back=ss(ex,71.,79.)
            pad=patch(47.,1479.3,9.1,8.4)
            hinge=patch(53.4,1481.6,4.1,6.7)
            tragus=patch(51.2,1497.4,3.71,4.88)
            notch=patch(48.9,1489.6,2.48,2.22)
            anti=patch(44.6,1491.1,3.52,2.49)
            crus=patch(40.16,1508.4,3.72,3.08)
            apex=patch(38.,1528.3,12.8,6.11)
            lower=patch(37.,1496.,3.59,9.11)
            gutter=patch(31.9,1509.3,1.88,7.46)
            dx+=s*a*((.8+1.42*ss(ex,70.5,75.))*pad-.65*hinge+
                     3.12*tragus-1.215*notch+1.33*anti-.75*crus+
                     (1.89*lower-1.523*gutter-1.653*apex)*back)
            dx-=s*a*ss(ey,1521.,1532.)*ss(ex,71.2,79.5)*1.735
            dy+=a*(-1.381*pad+.927*hinge-.84*tragus+.913*anti-.692*crus+
                   1.891*patch(33.,1524.2,6.,5.34)-1.781*apex*ss(ez,37.,48.))
            dz+=a*(-1.82*pad-1.63*tragus+1.624*anti+
                   (ez-45.)*.124*pad-1.293*apex+1.812*back*lower+
                   .793*gutter-.712*crus)
            # The scapha dives between the rolled helix and the stem of
            # the antihelix. Its course is narrower in the lower half.
            z0,y0,x0=z+dz,y+dy,u+s*dx
            hh=y0-1509.2-.61*s
            shell=ss(x0,69.4,77.8)
            arch=31.81-.132*hh+.018*hh*hh+.38*s
            scapha=bell((z0-arch)/1.961)*bell((hh-1.3)/14.62)
            outer=bell((z0-arch+3.106)/1.82)*bell(hh/16.17)
            def rise(depth,alt,wide,high,slope=.0):
                return bell((z0-depth)/wide)*bell((hh-alt-slope*(z0-depth))/high)
            # The antihelix forks just above the concha. Leave the
            # triangular fossa shallow and the lower crus in relief.
            fossa=rise(40.91,6.1,3.54,2.64,-.21)
            upper=rise(36.98,7.64,2.477,6.822,-.94)
            lower=rise(40.82,2.02,4.71,1.883,-.24)
            cymba=rise(43.69,-.608,3.42,2.318,-.16)
            root=rise(46.1,-3.71,4.2,1.87,.35)
            trag=rise(51.58,-11.34,3.97,4.017,-.1)
            inter=rise(48.21,-18.634,2.019,2.71)
            anti=rise(43.18,-17.19,3.751,2.341,-.24)
            rim=rise(39.68,-9.83,2.693,7.81)
            tip=rise(46.88,-29.73,8.96,6.63)
            dx+=s*a*(shell*(-2.876*scapha+1.134*outer+1.81*upper-
                  2.475*fossa+1.41*lower+.676*anti+.992*rim)+
                  ss(x0,66.7,72.)*(-.424*cymba+1.176*root+2.699*trag-1.839*inter))
            dy+=a*(shell*(.617*outer+.846*upper+.73*anti)-
                   1.12*inter-.528*trag+.916*cymba+1.482*tip)
            dz+=a*(shell*(-.892*outer+.316*scapha+1.323*anti-.718*rim)-
                   1.461*trag+1.09*inter-1.226*root+.822*tip)
        pt+=V((dx,-dz,dy))*.001
    body.data.update()
rest_finish()

def fit_neck():
    # The fitted collar presses the trapezius and the base of the neck
    # inwards. Ease this off below the shoulder seam and above the binding.
    # The anterior midline, chin, jaw, nape and occiput stay in place.
    for v in body.data.vertices:
        p=v.co
        u,y,z=abs(p.x)*1000.,p.z*1000.,-p.y*1000.-6.
        if not(1300.<y<1422.) or u>=176.:continue
        side=arc((u-17.)/31.)
        last=1406.+8.3*arc((9.-z)/29.)
        reach=max(arc((u-54.)/27.),arc((y-1302.)/19.))*(1.-arc((y-1389.)/(last-1389.)))
        # Upper shoulder seam widens below the stand.
        radius=64.12+13.4*(1.-arc((y-1317.)/52.))
        t=z/max(1.,math.hypot(u,z))
        radius-=3.4*max(0.,-t)*arc((y-1333.)/37.)
        delta=math.hypot(u,z)-radius
        inward=.5*(delta+math.sqrt(delta*delta+14.))*side*reach
        m=1.-inward/max(1.,math.hypot(u,z))
        p.x*=m
        p.y=-(6.+m*z)*.001
    body.data.update()
fit_neck()

# The free edge lies inside the collar, below its turned seam. Attach
# that edge to the same thoracic bone as the seam. Upper neck and jaw
# retain the original rotation. Do not let moving clavicles pull the
# concealed side of the neck out through either layer.
def stand_weights():
    thorax=body.vertex_groups['spine_03']
    for v in body.data.vertices:
        x,y,z=v.co
        if not (1.297<z<1.401 and abs(x)<.116):continue
        u=arc((z-1.348)/.053)
        old=[(g.group,g.weight) for g in v.groups if g.weight>0.]
        for index,weight in old:
            if index==thorax.index:continue
            if u<.0001:body.vertex_groups[index].remove([v.index])
            else:body.vertex_groups[index].add([v.index],u*weight,'REPLACE')
        thorax.add([v.index],1.-u+u*dict(old).get(thorax.index,0.),'REPLACE')
    body.data.update()
stand_weights()

# Fit the cut line to the real intersection between hair and neck at rest.
# A rigid head weight at the nape slips under the skin when looking down.
# The lower fade gets evaluated neck weights, the upper tips follow the cap.
def fit_nape():
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    hair=scene.objects['Hair']
    tuft=scene.objects['Combed hair']
    arm=next(m for m in body.modifiers if m.type=='ARMATURE')
    arm.show_viewport=False
    smooth=body.modifiers.new('Neck rest surface','SUBSURF')
    smooth.levels=1
    bpy.context.view_layer.update()
    base=body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    def surface(ob,mesh):
        coords=[v.co.copy() for v in mesh.vertices]
        mesh.calc_loop_triangles()
        faces=[list(t.vertices) for t in mesh.loop_triangles if t.center.y>-.062 and 1.38<t.center.z<1.55 and abs(t.center.x)<.082]
        groups={v.index:{ob.vertex_groups[g.group].name:g.weight for g in v.groups if g.weight>.00002} for v in mesh.vertices if 1.35<v.co.z<1.57 and abs(v.co.x)<.092}
        return BVHTree.FromPolygons(coords,faces,all_triangles=True),coords,faces,groups
    # Lay the trimmed hair back along the temples. Displace the whole
    # groom by the same continuous field, including its undercoat and
    # crest, with zero displacement and slope near the scalp.
    origin=V((0.,-.046,1.538))
    skull=BVHTree.FromPolygons([v.co for v in base.vertices],[list(f.vertices) for f in base.polygons])
    def settle(p):
        if p.z<1.513:return p
        d=p-origin
        ray=d.normalized()
        pt=skull.ray_cast(origin+ray*.234,-ray,.215)[0]
        if pt is None:return p
        excess=max(0.,d.length-(pt-origin).length-.0026)
        if excess==0.:return p
        x,y,z=pt
        crown=arc((z-1.565)/.048)
        front=arc((-y-.031)/.074)
        side=arc((abs(x)-.014)/.048)
        mass=.457+.093*side+.046*front-.215*crown
        # Flat at the part and deeper where a lock leaves the forehead.
        part=x+.029-.208*(y+.112)-.0051*sin(26.*y+.16)
        valley=.083/(1.+(part/.012)**2)
        lane=part-.051*(z-1.571)-.00176*sin(y*54.-x*15.)
        streak=.113*sin(lane*439.-.4)*sin(14.*x+17.*y)+.072*sin(lane*202.+.54)
        k=arc((p.z-1.513)/.039)
        depth=excess*excess/(excess+.0033)*k
        move=V((.221*crown-.147*side,.099*front,.0))
        move-=ray*move.dot(ray)
        return p+depth*(move-ray*(mass+valley+streak))
    for ob in (hair,tuft):
        for v in ob.data.vertices:
            if v.co.z>1.513:v.co=settle(v.co)
        ob.data.update()
    shell=BVHTree.FromPolygons([v.co for v in hair.data.vertices],[list(f.vertices) for f in hair.data.polygons])
    root_error=0.
    for first,side,depth,bottom,rise,turn,bend,wide,lift in temple_guides:
        points=[]
        vector=V((-side,0.,0.))
        for k in range(6):
            t=k/5.
            h=bottom+rise*(1.-t)
            a=depth-turn*(1.-t)**1.54+bend*sin(t*pi)
            origin=V((side*.111,-a,h))
            root=skull.ray_cast(origin,vector,.09)[0]
            cap=shell.ray_cast(origin,vector,.09)[0]
            if root is None:raise ValueError(('missing skin at temple',side,a,h))
            inset=0. if cap is None else max(0.,min(.009,side*(cap.x-root.x)))
            amount=arc(t/.34)*(1.-arc((t-.37)/.63))
            off=-.000203+.00077*arc(t/.47)+lift*sin(t*pi)*(.82+.18*t)+.993*inset*amount
            if not k:root_error=max(root_error,abs(off))
            points.append(root+V((side*off,0.,0.)))
        outward=V((side,0.,0.))
        for k,p in enumerate(points):
            t=k/5.
            tangent=points[min(5,k+1)]-points[max(k-1,0)]
            w=outward.cross(tangent).normalized()*(wide*(.203+.797*(1.-t**1.67)))
            tuft.data.vertices[first+2*k].co=p+w
            tuft.data.vertices[first+2*k+1].co=p-w
    assert root_error<.00034
    print('Temple guide centres',len(temple_guides),root_error*1000.)
    tuft.data.update()
    skin=surface(body,base)
    hat=surface(hair,hair.data)
    body.modifiers.remove(smooth)
    arm.show_viewport=True
    bpy.context.view_layer.update()
    def cast(layer,x,z):
        return layer[0].ray_cast(V((x,.123,z)),V((0.,-1.,0.)),.184)
    def influence(layer,hit,amount,dst):
        if amount<.000001:return
        pts=layer[2][hit[2]]
        w=barycentric_transform(hit[0],*(layer[1][i] for i in pts),V((1,0,0)),V((0,1,0)),V((0,0,1)))
        for i,a in zip(pts,w):
            for group,p in layer[3][i].items():
                dst[group]=dst.get(group,0.)+amount*max(0.,a)*p
    rows=[]
    for k in range(125):
        x=(k-62)*.001
        z=1.429
        while z<1.503:
            f=cast(skin,x,z)[0];c=cast(hat,x,z)[0]
            if f and c and c.y>=f.y:break
            z+=.00066
        rows.append(z)
    for it in range(8):rows=rows[:1]+[(a+b*2+c)/4 for a,b,c in zip(rows,rows[1:],rows[2:])]+rows[-1:]
    def contour(x):
        u=x*1000+62;i=int(u)
        return rows[i]+(rows[i+1]-rows[i])*(u-i)+.00192*sin(151*x+.15)+.00073*sin(651*x)
    # Taper the visible edge of the cap itself. Its local rest-space
    # value is stable through the blink, turn and neck flexion.
    edge=hair.data.attributes.new('_nape','FLOAT','POINT')
    limits=[]
    for vertex in hair.data.vertices:
        x,y,z=vertex.co
        if z>1.51 or abs(x)>.059 or y<-.026:
            limits.append(1.)
        else:
            hairline=contour(x)
            fall=arc((z-hairline+.004)/.014)
            corner=arc((abs(x)-.044)/.014)
            limits.append(1.-(1.-fall)*(1.-corner))
    edge.data.foreach_set('value',limits)
    maxErr=0.
    indices=[k for k,*_ in nape_slots]
    tuft.vertex_groups['head'].remove(indices)
    for k,x,t,length,band,turn,bend in nape_slots:
        corner=arc((abs(x)-.0319)/.016)
        rail=contour(x)+.0034*corner
        z=rail-.00794+t*.0207 if length==0 else rail-.00779+band+t*length
        f=cast(skin,x,z);c=cast(hat,x,z)
        if not f[0]:raise ValueError(('empty nape',x,z))
        reach=max(0.,c[0].y-f[0].y) if c[0] else 0.
        amount=arc((z-rail+.005)/.017)*arc(reach/.0039)*arc(t*4.7)
        cover=reach*amount
        if not length:
            leaf=.0014*arc(t*6.2)*(1.-arc((t-.54)/.43))-.00026-.0003*arc((t-.68)/.28)
        else:
            leaf=-.00019-.00021*t+turn*sin(pi*t)**.721+.162*bend*sin(2*pi*t)
            if length>.029:leaf+=.00052*sin(pi*t)
        p=f[0].copy()
        p.y+=cover+leaf
        tuft.data.vertices[k].co=p
        if t==0:maxErr=max(maxErr,abs(cover+leaf))
        weights={}
        influence(skin,f,1.-amount,weights)
        influence(hat,c,amount,weights)
        weights=sorted(weights.items(),key=lambda p:-p[1])[:4]
        total=sum(w for _,w in weights)
        for name,val in weights:
            if val<=.0000001:continue
            group=tuft.vertex_groups.get(name) or tuft.vertex_groups.new(name=name)
            group.add([k],val/total,'REPLACE')
    tuft.data.update()
    print('Nape edge',maxErr*1000.,len(nape_slots),'vertices')
    assert maxErr<.00063
fit_nape()

# Root a sparse second layer of eyebrow fibres on the evaluated skin.
# Both lift tracks use the same distance weights as the underlying brows.
def brow_mesh():
    from mathutils.bvhtree import BVHTree
    from math import exp
    rand=random.Random(94481)
    active(body)
    smooth=body.modifiers.new('Brow rest surface','SUBSURF')
    smooth.levels=1
    bpy.context.view_layer.update()
    ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    tree=BVHTree.FromPolygons([v.co.copy() for v in ev.data.vertices],[list(f.vertices) for f in ev.data.polygons])
    body.modifiers.remove(smooth)
    verts=[];faces=[]
    for side in [-1,1]:
        for i in range(286):
            t=rand.uniform(.007,1.)**1.17
            x=.0108+.0383*t+.00043*side
            centre=1.5307+.00326*sin(t*3.28)-.00029*side-.00145*t+.00044*sin(213*x+.86*side)
            b=max(-1.3,min(1.41,rand.gauss(-.26,.56)))
            h=centre+b*(.00358-.00159*t)
            dx=rand.uniform(.0038,.0087)*(.54+.63*arc(t*3.6))
            dy=rand.uniform(.00081,.00469)*(1.-t)-.00167*t-.00085*b+.00067*cos(9*t)
            thickness=rand.uniform(.000042,.000086)
            extension=rand.uniform(.00065,.00171)
            samples=[]
            for j in range(5):
                w=j*.25
                a=(x+dx*w)*side;z=h+dy*w+.00052*sin(pi*w)
                p=tree.ray_cast(V((a,-.198,z)),V((0.,1.,0.)),.11)[0]
                if p is None:break
                p.y+=.000254-.00072*w-extension*sin(pi*w*.81)
                half=V((-.33*dy*side/max(.002,dx),.076,1.)).normalized()*thickness*(1-.74*w)*(.23+.77*arc(w*4.))
                samples.extend([p-half,p+half])
            if len(samples)<10:continue
            start=len(verts)
            verts.extend(samples)
            for j in range(4):
                a=start+j*2;faces.append((a,a+2,a+3,a+1))
    if len(verts)<4560:raise ValueError('Missing brow surface')
    mesh=bpy.data.meshes.new('Guard hairs')
    mesh.from_pydata(verts,[],faces);mesh.update()
    uv=mesh.uv_layers.new(name='Fibre')
    for l in mesh.loops:
        i=l.vertex_index
        uv.data[l.index].uv=(i%2,(i%10//2)*.25)
    ob=bpy.data.objects.new('Brow fibres',mesh)
    scene.collection.objects.link(ob)
    colour=mat('Guard hairs','#4b2d20',.771)
    colour.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.462
    colour.surface_render_method='DITHERED'
    put(ob,colour)
    armature_obj(ob)
    brow_motion(ob,True)
brow_mesh()

active(body)
body['refineProfile']=True
sub=body.modifiers.new('Facial refinement','SUBSURF')
sub.levels=1;sub.render_levels=2
shapes=body.shape_key_add(name='Basis')
for name,delta in deltas:
    key=body.shape_key_add(name=name)
    for i,source in enumerate(kept):
        if source in delta:key.data[i].co+=delta[source]
        if name!='mouth-corner-puller':continue
        pos=shapes.data[i].co
        if not (1.439<pos.z<1.516 and pos.y<-.091):continue
        # Lift the malar pad with the corner of the mouth. The outgoing
        # smile is slightly stronger on the right, through the cheek.
        x,h,d=abs(pos.x)*1000.,pos.z*1000.,-1000.*pos.y
        roll=arc((d-91.)/21.)*arc((1516.-h)/10.)*arc((h-1439.)/10.)
        cheek=math.exp(-((x-35.)/15.9)**2-((h-1481.8)/24.1)**2)
        pad=roll*cheek*(1.17 if pos.x<0 else .79)
        key.data[i].co.z+=.00496*pad
        # A smile lifts the outer commissure first. Let the lower lip
        # stretch with the cheek, with a little asymmetry across the centre.
        if h<1472.:
            tip=math.exp(-((x-20.94)/7.46)**2-((h-1450.9)/7.42)**2)
            bridge=math.exp(-((x-8.31)/12.27)**2-((h-1449.2)/6.46)**2)
            key.data[i].co.z+=roll*(-.00142*tip*(.82 if pos.x<0 else 1.287)+.00073*bridge)
            key.data[i].co.y+=roll*(.0026*tip-.00096*bridge)
        key.data[i].co.y-=.00298*pad
        key.data[i].co.x+=(-.00292 if pos.x<0 else .0011)*pad
    expression(key,name)
# The upper margin moves by 9 mm at the pupil but much less at either
# corner. Attach each tapered fibre to a triangle of the open eyelid.
# Interpolate its closure with the same barycentric weights, then bend
# only the distal portion. A shape key on a flat lash card slipped here.
def eyelashes():
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    from math import exp
    arm=next(m for m in body.modifiers if m.type=='ARMATURE')
    keys=body.data.shape_keys
    anim=keys.animation_data
    action,slot=anim.action,anim.action_slot
    values=[k.value for k in keys.key_blocks]
    anim.action=None
    arm.show_viewport=False
    for k in keys.key_blocks:k.value=0.
    def posed():
        bpy.context.view_layer.update()
        graph=bpy.context.evaluated_depsgraph_get()
        return body.evaluated_get(graph).data
    data=posed()
    points=[v.co.copy() for v in data.vertices]
    data.calc_loop_triangles()
    triangles=[list(t.vertices) for t in data.loop_triangles if .009<abs(t.center.x)<.052 and -t.center.y>.119 and 1.509<t.center.z<1.534]
    tree=BVHTree.FromPolygons(points,triangles,all_triangles=True)
    both=['eye-left-closure','eye-right-closure']
    for name in both:keys.key_blocks[name].value=1.
    closed=[v.co.copy() for v in posed().vertices]
    for k,v in zip(keys.key_blocks,values):k.value=v
    arm.show_viewport=True
    anim.action=action
    if slot:anim.action_slot=slot
    bpy.context.view_layer.update()
    # Measurements on the tailored rest surface in mm. Final placement
    # snaps to the closest triangle separately on the two sides.
    curve=[(19,20.61,133.33,17.27,132.72),(21,22.36,133.89,17.61,132.79),
           (23,23.61,134.79,17.41,133.49),(25,24.05,135.19,17.32,133.95),
           (27,24.44,135.68,17.26,134.17),(29,24.64,135.91,17.18,134.18),
           (31,24.77,136.03,17.15,133.92),(33,24.68,135.87,17.28,133.29),
           (35,24.39,135.22,17.63,132.54),(37,23.85,134.12,18.25,131.47),
           (39,23.31,132.89,18.96,130.52),(41,22.88,130.83,19.67,128.81),
           (43,22.54,128.62,20.33,127.04)]
    rng=random.Random(211259)
    rr=rng.uniform
    vertices=[];targets=[];faces=[];sides=[]
    errors=[];roots=[]
    for side in (-1,1):
        for upper,count in [(True,124),(False,68)]:
            for i in range(count):
                t=(i+rr(.03,.97))/count
                # Vary the spacing on each lid. The four-hair tufts share
                # a small fan rather than a uniformly distributed tangent.
                t+=sin(pi*t)*(.0023*sin(73*t+.43*side)+.00175*sin(111*t-1.12*side))
                bunch=sin(92.*t+side*.973+(0 if upper else .534))
                x=19.87+22.18*t
                region=int((x-19.)/2.)
                frac=(x-curve[region][0])/2.
                def at(k):return curve[region][k]*(1.-frac)+curve[region+1][k]*frac
                height=at(1 if upper else 3)+rr(-.108,.186)
                depth=at(2 if upper else 4)+rr(-.16,.174)
                pos,n,k,dist=tree.find_nearest(V((x*side,-depth,1500.+height))*.001)
                tri=triangles[k]
                blink_pos=barycentric_transform(pos,*(points[j] for j in tri),*(closed[j] for j in tri))
                d=blink_pos-pos
                errors.append(dist*1000.)
                growth=.38+.62*sin(pi*t*.92)**.491
                length=(rr(4.13,6.67) if upper else rr(1.27,3.29))*growth
                length*=.89+.116*bunch+.083*sin(t*31.7+side*.516)
                group=.083*sin(50.*t+.83*side)+.064*cos(130.*t)
                outward=side*(-.214+.924*t+group+.103*bunch+rr(-.152,.179))
                bend=rr(.154,.396) if upper else -rr(.149,.328)
                down=rr(-.309,-.019) if upper else rr(-.69,-.404)
                blink=(.542+.197*sin(t*pi)) if upper else .052
                radius=rr(.046,.093) if upper else rr(.032,.057)
                edge=V((1.,outward,.23*sin(t*152.))).normalized()
                direction=V((outward,-1.,down)).normalized()
                start=len(vertices)
                roots.append([start,side,upper,*[round(v,9) for v in pos],*[round(v,9) for v in d]])
                for j in range(6):
                    f=j/5.
                    v=direction*(f*length-.119)
                    v.z+=length*bend*f*f
                    v.x+=length*(group*.316-.097*side*bunch)*f*f
                    width=radius*(1.-.902*f**1.366)
                    for sign in [-1,1]:
                        root=pos+(v+edge*(sign*width))*.001
                        vertices.append(root)
                        targets.append(root+d+V((0.,.164,-1.))*(.001*blink*length*f**1.28))
                        sides.append(side)
                    if j<5:
                        u=start+2*j
                        faces.append((u,u+2,u+3,u+1))
    if max(errors)>1.3:raise ValueError('Lash rail mismatch '+str(max(errors)))
    print('EYELIDS',len(roots),'roots',max(errors),'mm to guide')
    (dest/'lashes.json').write_text(json.dumps({'guideMaxMM':max(errors),'roots':roots}))
    mesh=bpy.data.meshes.new('Lid fibres')
    mesh.from_pydata(vertices,[],faces);mesh.update()
    uv=mesh.uv_layers.new(name='Fibre')
    for l in mesh.loops:
        i=l.vertex_index
        uv.data[l.index].uv=(i%2,(i%12//2)*.2)
    ob=bpy.data.objects.new('Eyelashes',mesh)
    scene.collection.objects.link(ob)
    color=mat('Eyelashes','#281814',.73)
    color.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.406
    color.surface_render_method='DITHERED'
    put(ob,color)
    armature_obj(ob)
    ob.shape_key_add(name='Basis')
    for name,side in zip(both,(1,-1)):
        block=ob.shape_key_add(name=name,from_mix=False)
        for p,which,point in zip(block.data,sides,targets):
            if which==side:p.co=point
        expression(block,name)
eyelashes()
# Indigo work coat. Dress forms and radial seams follow the rest rig in metres.
coat=mat('Storm blue ramie','#375065',.83)
trousers=mat('Charcoal twill','#283136',.86)
collar=mat('Oat linen','#c3b595',.74)
border=mat('Indigo binding','#1a3343',.64)
belt=mat('Waxed belt','#493127',.5)
fastener=mat('Knot buttons','#8c714b',.74)
cloth={}
def loft(name,sections,m,segments=38,fold=.004,thick=.003,stripes=()):
    verts=[];faces=[];weights=[];uvs=[]
    # Subdivide the authored cross-sections before displacing their surface.
    # A running seam is stiffer than bias cloth. Let the creases die out there.
    tailoring=name=='Tailored jacket' or name.startswith(('leg','sleeve'))
    if tailoring:
        rows=[]
        for a,b in zip(sections,sections[1:]):
            rows.append(a)
            # Vertex-group insertion order must not depend on a process hash seed.
            keys=sorted(set(a[3])|set(b[3]))
            rows.append((*(a[i].lerp(b[i],.5) for i in range(3)),{k:.5*(a[3].get(k,0)+b[3].get(k,0)) for k in keys}))
        sections=rows+[sections[-1]]
        segments=42 if name.startswith('leg') else 52
    total=len(sections)
    for i,(p,u,v,weight) in enumerate(sections):
        for j in range(segments):
            t=2*pi*j/segments
            rad=u*cos(t)+v*sin(t)
            k=fold*(.64*sin(t*9+i*.33)+.47*sin(t*14-.26*i)+.64*sin(2.1*i+t*3)+.2*sin(4*i+t*7))
            if tailoring:
                q=i/(total-1)
                # Compress around the sash and diagonal tension from the armholes.
                if name=='Tailored jacket':
                    h=p.z
                    z=(h-1.006)+.013*sin(t*3.2+3*h)+.008*sin(4*t-7*h)
                    belt=math.exp(-((h-1.048)/.097)**2)
                    bias=math.exp(-((h-1.219+.059*cos(t*2.))/.067)**2)
                    breakline=1.-abs(sin(t+.16))**14
                    k=.0027*sin(17*t-5*q)+.0021*cos(11*t+8*q)+.002*sin(4*t+q*17.)
                    k+=breakline*(belt*(.0069*sin(136*z)+.0033*cos(229*z-9*t))+.0054*bias*sin(85*z-t))
                    k+=.0034*math.exp(-((h-1.311)/.082)**2)*cos(20*t+q*14)
                    # Tension fan from each button. Keep the fastener and
                    # armhole borders seated. Valleys and ridges are asymmetric.
                    if sin(t)<-.08:
                        x=rad.x
                        chest=arc((h-1.004)/.079)*arc((1.347-h)/.068)
                        lap=min(.124,max(.026,(1.361-h)*.82))
                        span=arc(abs(x-lap)/.062)*arc((-sin(t)-.101)/.438)
                        d=h+.074*x+.015*sin(23*x-.48)-.076*abs(x-.112)
                        crease=.0048*sin((d-.331)*99.+8.*x)+.0023*sin(d*145.-21*x+.59)
                        k+=chest*span*(crease+.0037*cos(74*x+15.*h))
                        k-=.0032*chest*span*math.exp(-((d-1.196)/.011)**2)
                        k-=.0022*math.exp(-((h-1.225)/.145)**2)*math.exp(-((x-lap)/.018)**2)
                    # Gravity below the arm hole. The open side of the
                    # fold is broader than the turned, compressed side.
                    def dart(d,w):
                        q=d/w
                        return .761*math.exp(-((q+1.27)/1.3)**2)-math.exp(-q*q)+.279*math.exp(-((q-1.69)/1.2)**2)
                    x=rad.x;rad_x=abs(x)
                    pylon=arc((rad_x-.041)/.103)*arc((h-1.19)/.07)*arc((1.355-h)/.031)
                    front=arc((-sin(t)-.08)/.51)
                    vig=arc((h-1.006)/.029)*arc((1.341-h)/.042)
                    arm_pull=h-.234*rad_x+.026*math.sin(x*12.19+.613)
                    toward=h+.44*rad_x-.037*math.exp(-((x-.048)/.063)**2)
                    k+=pylon*(.0069*dart(arm_pull-1.209,.0163)+.0073*dart(toward-1.362-.063*x,.0126))
                    k+=vig*front*.0063*dart(h+.252*x+.043*sin(14*x+.471)-1.14,.0147)
                    k+=vig*(.0051*dart(h-.269*x-.041*sin(20*x+.917)-1.094,.015)*front+.0048*dart(toward-1.163,.0107))
                    k+=.0081*dart(h-.068*x+.01*cos(26*x+.731)-1.031,.0126)*arc((h-1.001)/.018)*(.67+.33*sin(6*t+.47))
                    k+=.00397*dart(h+.116*x+.011*sin(27*x+.321)-1.068,.0122)*arc((h-1.001)/.023)
                    k+=vig*arc((sin(t)-.07)/.82)*(.00656*dart(h+.247*x-.021*sin(32*x-.261)-1.146,.0149)+.0061*dart(h-.298*x-1.276,.0164))
                    # The sash presses down the sharp ridges directly under it.
                    k*=1.-.68*arc((h-.952)/.021)*arc((1.023-h)/.019)
                else:
                    side=1 if name.endswith('l') else -1
                    arch=math.exp(-((q-.509)/.163)**2)
                    end=math.exp(-((q-.821)/.11)**2)
                    strain=.74+.26*cos(t*3+side*2)
                    bias=q+.016*cos(2*t+.3)+.013*sin(3*t+side*1.9*q)
                    k=fold*(.58*sin(7*t+5*q)+.39*sin(13*t-7*q+side*.42))
                    k+=fold*(arch+end*.66)*strain*(1.63*sin(bias*73+t*side)+.93*sin(bias*107-4*t))
                    if name.startswith('sleeve'):
                        # Seams are stiffer than diagonal folds. Stagger the
                        # two arms without disturbing the fitted wrist.
                        shoulder=math.exp(-((q-.344)/.138)**2)
                        relax=math.exp(-((q-.683)/.17)**2)
                        sideface=side*cos(t)
                        ridge=q+.022*sin(t+.47)-.016*sideface+.007*cos(3*t+.313)
                        def turn(r,w):
                            d=r/w
                            return .57*math.exp(-((d+.976)/1.47)**2)-math.exp(-d*d)+.213*math.exp(-((d-1.59)/1.37)**2)
                        k+=shoulder*(.0095*turn(ridge-.323-.095*sin(t+.3),.031)+.0073*turn(ridge-.419+.041*cos(t),.027))
                        k+=relax*(.0096*turn(ridge-.714+.081*sin(t+.46)+side*.016,.026)+.00823*turn(ridge-.637-.083*sideface,.027))
                        k+=relax*(.0037*cos(t*8+.711+q*13)+.0031*sin(t*5+q*7-side*.49))
                    if name.startswith('leg'):
                        # Long lines under weight, diagonals pulled into the side seams.
                        # The cloth rounds the kneecap. Fold surplus behind it.
                        # On the shins the cloth falls from a stretched knee to
                        # alternating seam tucks. Gather more cloth on one side.
                        knee=math.exp(-((q-.462)/.132)**2)
                        ankle=math.exp(-((q-.853)/.125)**2)
                        inward=arc((.59-sin(t))/.93)
                        line=cos(t)*side
                        pull=q+.069*line+.039*sin(t)+.013*sin(4*t-4.2*q)
                        k=.00189*sin(7*t+side*4*q)+.0023*cos(5*t-2*q+.61*side)
                        k+=.00132*sin(11*t+4*q)+.00129*cos(3*t+q*11+.15)
                        prev=k+.00285*inward*math.exp(-((q-.447)/.147)**2)*(1.57*sin(65.*(q+.043*sin(t+side*.48)+.017*cos(2*t+3.1*q)))+.71*sin(106.*(q+.043*sin(t+side*.48)+.017*cos(2*t+3.1*q))+2.*t))
                        prev+=.00189*sin(47*q+4.*t+side)*math.exp(-((q-.373)/.12)**2)
                        def tuck(x,w):
                            z=x/w
                            return .637*math.exp(-((z+1.45)/1.32)**2)-math.exp(-z*z)+.281*math.exp(-((z-1.57)/1.39)**2)
                        k+=.0043*inward*knee*tuck(pull-.431-.128*sin(t+.21),.025)
                        k+=.0033*tuck(q-.611+.059*line-.008*side,.021)*arc((sin(t)-.11)/.766)
                        k+=.0048*tuck(pull-.791+.038*cos(t+side),.024)*arc((line+.561)/1.04)
                        k+=.00672*tuck(q-.831-.041*line+.028*sin(t+.61),.031)
                        k+=.00628*tuck(pull-.911+.014*side,.026)*arc((.431-line)/.789)
                        k+=.0035*sin(5*t+3.5*q+side)*arc((q-.44)/.15)
                        k-=.00406*math.exp(-((line+.134+.084*sin(7*q))/.2)**2)*arc((q-.489)/.124)
                        # Preserve the fitted palm rest higher on the thigh.
                        k=prev+(k-prev)*arc((q-.299)/.121)
                    k*=min(1.,max(0.,(1.-q)*17.5))*min(1.,max(0.,q*10.))
            if name.startswith('sleeve'):k*=1.-.948*arc((q-.682)/.151)
            # Turn the shoulder fabric into the stand collar, between the
            # linen facing and its binding. The top seam follows the same
            # offset ellipse. Keep the ripples in the shoulder below it.
            if name=='Tailored jacket':k*=1.-.946*arc((p.z-1.339)/.024)
            point=p+rad+rad.normalized()*k
            if name=='Tailored jacket' and point.y<-.056 and p.z>1.33:
                # The linen is drawn in below the split in the braid.
                # Recess the front edge under the fold, not the whole neck.
                tuck=math.exp(-((point.x-.021)/.036)**2)
                point.y+=.00515*tuck*arc((p.z-1.33)/.022)
            # Linen returns under the indigo binding. The fold has the
            # same centreline and crease angle in all three layers.
            if name.startswith('sleeve') or name in ['Cuff seam','Cuff braid']:
                if name.startswith('sleeve'):
                    amt=arc((q-.621)/.186)
                    a=1 if name.endswith('l') else -1
                else:
                    amt=1.
                    a=1 if point.x>0 else -1
                carrier=V((a*.426,-.144,1.0236))
                axis=V((a*.47,-.731,-.481)).normalized()
                shift=point-carrier
                along=shift.dot(axis)
                radial=shift-axis*along
                u0=axis.cross(V((0,0,1))).normalized()
                v0=axis.cross(u0)
                aa=math.atan2(radial.dot(u0),radial.dot(v0))
                strain=.958+.033*cos(2*aa-.317)-.034*sin(aa+.161)+.019*cos(4*aa-.963)+.014*sin(6*aa+along*26)
                point+=radial*((strain-1)*amt)
                point+=axis*amt*(.00251*sin(3*aa+.487*a)+.00109*cos(6*aa+along*18))
            if name.startswith('leg'):
                # Bias cut along the instep. The narrow turn-up is part of the
                # same trouser panel, so its lip cannot clip through the leg.
                tension=arc((q-.764)/.218)
                point.z+=tension*(.0061+.0148*arc((sin(t)-.19)/.766)+.0023*sin(3*t+side*.566)+.0018*sin(5*t-.322))
                point+=rad.normalized()*(tension*(.00167*sin(7*t+side)+.00271*cos(4*t-.77)))
            if name=='Tailored jacket':
                a=abs(math.atan2(point.x/.215,(-point.y+.005)/.155))
                spring=arc((a-1.609)/.386)*(1.-arc((a-2.75)/.38))*max(0.,min(1.,(.961-point.z)/.178))*.013
                point.x+=point.x*spring/.213
                point.y+=spring
            verts.append(point)
            weights.append(weight)
            if i:
                a=(i-1)*segments+j;b=(i-1)*segments+(j+1)%segments
                faces.append([a,b,b+segments,a+segments])
                if name=='Raised collar':
                    # Keep the running stitch 5 mm below the rolled edge
                    # when specifying extra rings on the turned-in facing.
                    folds=(0.,.173,.387,.59,.65,.707,.766,.826,.863,.886,.901,.914,.924,.935,.946,.959,.974,.988)
                    assert len(folds)==total
                    lo,hi=folds[i-1:i+1]
                else:lo,hi=(i-1)/(total-1),i/(total-1)
                uvs.extend([(j/segments,lo),((j+1)/segments,lo),((j+1)/segments,hi),(j/segments,hi)])

    if name=='Raised collar':
        # Continue the facing inwards to the shoulder yoke. A low
        # camera looking into a lifted collar must meet fabric before
        # it can reach the unlined reverse of the back panel. Close the
        # concealed opening under the free edge of the truncated neck.
        first=len(verts)-segments
        centre=len(verts)
        verts.append(V((0.,-.002,1.275)))
        weights.append(weights[first])
        for j in range(segments):
            a=first+j;b=first+(j+1)%segments
            faces.append([a,b,centre])
            for i in (a,b,centre):
                uvs.append((.5+verts[i].x*4.61,.744+(verts[i].y+.002)*4.61))
    if name=='Tailored jacket' or name.startswith('sleeve'):
        cloth[name]=(verts,faces,weights,segments)
        return
    if name.startswith('leg'):
        # Wrap back inside the leg. Leave a crease just above the cut edge.
        final=verts[-segments:]
        row0=len(verts)-segments
        hem=[(.0017,-.0021),(.0018,-.0047),(.0009,-.0054),(.0009,-.0116),(.00062,-.0131),(-.0013,-.0142),(-.0055,-.0141),(-.0068,-.0116),(-.007,.0127),(-.011,.0278)]
        for k,(roll,z) in enumerate(hem):
            for j,pt in enumerate(final):
                delta=pt-sections[-1][0]
                delta.z=0
                verts.append(pt+delta.normalized()*roll+V((0,0,z)))
                weights.append(weights[row0+j])
                a=row0+k*segments+j;b=row0+k*segments+(j+1)%segments
                faces.append([a,b,b+segments,a+segments])
                q0=1+k*.008
                uvs.extend([(j/segments,q0),((j+1)/segments,q0),((j+1)/segments,q0+.008),(j/segments,q0+.008)])
        uvs=[(s,t/1.08) for s,t in uvs]
    return garment(name,verts,faces,weights,uvs,m,tailoring,thick,stripes,segments)
def garment(name,verts,faces,weights,uvs,m,tailoring,thick,stripes=(),segments=0):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces);data.update()
    tex=data.uv_layers.new(name='UVMap')
    for i,uv in enumerate(uvs):tex.data[i].uv=uv
    obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj);put(obj,m)
    if stripes:
        # Indigo stripes share the exact hem vertices. Preserve closed,
        # continuous rings even when the cloth ripples or the wrist bends.
        data.materials.append(border)
        for p in data.polygons:
            if p.index//segments in stripes:p.material_index=1
        assert sum(p.material_index for p in data.polygons)==len(stripes)*segments
    for i,d in enumerate(weights):
        for k,w in sorted(d.items()):
            if w>0:
                g=obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k);g.add([i],w,'REPLACE')
    active(obj)
    if tailoring:
        mod=obj.modifiers.new('Tailoring','SUBSURF');mod.levels=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if thick:
        front_count=len(data.vertices)
        mod=obj.modifiers.new('Bound edges','SOLIDIFY');mod.thickness=thick;mod.offset=0
        if tailoring:mod.use_rim_only=True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        # Solidify duplicates the UV at the two ends of a thickness edge.
        # Carry the grain along the hem, stepping across the edge in a
        # perpendicular direction at its physical width. Keep the primary
        # cloth islands intact, including the intentional selvedge seam.
        data=obj.data
        uv=data.uv_layers.active.data
        cut=0
        for f in data.polygons:
            ids=list(f.loop_indices)
            outer=[i for i in ids if data.loops[i].vertex_index<front_count]
            if not outer or len(outer)==len(ids):continue
            assert len(ids)==4 and len(outer)==2
            if ids.index(outer[1])!=ids.index(outer[0])+1:outer.reverse()
            a,b=outer
            point=lambda i:data.vertices[data.loops[i].vertex_index].co
            run=(point(a)-point(b)).length
            along=uv[b].uv-uv[a].uv
            assert run>1e-7 and along.length>1e-7,(name,f.index,run,along)
            cross=V((along.y,-along.x))/run
            for i in ids:
                if i in outer:continue
                front=min(outer,key=lambda j:(uv[j].uv-uv[i].uv).length)
                assert (uv[i].uv-uv[front].uv).length<1e-6
                uv[i].uv=uv[front].uv+cross*max(.00001,(point(i)-point(front)).length)
            cut+=1
        assert cut>0
        obj['hemUVFaces']=cut
        data.update()
    armature_obj(obj)
    return obj
# Original cotton slip-ons. The outsole is measured from the same last as the
# gait rig. Build both feet, including the underside, in a single skinned asset.
# y=-forward, x runs along the foot width. The heel and forefoot plant on
# one common plane. Avoid the large air gap of a boot with a raised heel.
def shoes():
    upper=mat('Shoes','#232326',.815)
    sole=mat('Worked sole','#988369',.857)
    piping=mat('Shoe binding','#161c21',.692)
    lining=mat('Dark socks','#332e28',.828)
    verts=[];faces=[];weights=[];uvs=[];orders=[]
    n=52
    # height above floor, toe, heel and facing step in millimetres.
    # region, radial ease, curvature, and strip material at the LOWER edge
    # of each section. Extra loops ease the laminated edge of the outsole.
    hoops=[
      (0,191,54,.953,1,1),(.69,194,56,.982,1,1),
      (1.87,195,57,.994,1,1),(3.51,195.7,57.6,1.,1,1),
      (4.61,195.6,57.4,.996,1,1),(5.1,195.1,57.2,.991,1,1),
      (5.84,196,57.8,1.004,1,1),(10.61,197.2,58.1,1.013,1,1),
      (11.27,197.1,58.15,1.011,1,1),(11.87,196.4,57.35,1.,1,1),
      (12.66,196.9,57.75,1.008,1,1),(15.2,197.38,57.86,1.012,.96,1),
      (16.65,196.2,57.5,.999,.94,2),(16.82,194.22,56.6,.958,.92,2),
      (17.3,194.43,56.9,.964,.91,2),(18.1,194.76,57.1,.977,.9,2),
      (19.87,194.13,56.88,.97,.87,2),(20.47,193.2,56.56,.954,.86,0),
      (24,192.96,56.1,.952,.76,0),(31,192.33,55.44,.932,.582,0),
      (38.51,189.02,54.82,.916,.44,0),(42,185.31,54.31,.903,.41,0),
      (46,174.87,53.66,.887,.36,0),(49.83,154.6,53.16,.859,.24,0),
      (53.48,130.85,52.52,.84,.203,0),(60.9,106.23,51.65,.814,.06,0),
      (72,90,49.88,.772,0,0),(78.16,84.34,49.11,.762,0,2),
      (79,84.1,49.34,.776,0,2),(81,83.65,49.24,.791,0,2),
      (85.26,81.28,48.71,.783,0,2),(86.41,79.41,48.24,.758,0,2),
      (86.72,76.35,45.56,.721,0,3),(91,71.4,44.41,.718,0,3),
      (108,63.9,43.22,.703,0,3),(128,57.8,41.34,.717,0,3),
      (147,56.9,40.15,.719,0,3),(171,57.6,39.61,.716,0,3)]
    for side,sg in [('l',1),('r',-1)]:
        bone='foot_'+side
        start=len(verts)
        for j,(level,toe,heel,r,bend,strip) in enumerate(hoops):
            for i in range(n):
                theta=2*pi*i/n
                u=.5-.5*sin(theta)
                span=(toe+heel)*.001
                tip=arc((u-.796)/.197)
                arch=math.exp(-((u-.341)/.146)**2)
                lat=cos(theta)*sg
                # Narrow below the ankle. The inside edge tucks under the arch.
                wide=.0441+.0285*abs(2*u-1)**2+.0093*math.exp(-((u-.752)/.193)**2)
                wide-=.0046*arch+.0052*arch*max(-lat,0)
                narrow=arc((level-53)/38)
                width=(wide*(1-narrow)+(.0539+.0096*abs(2*u-1)**2)*narrow)*r
                x=head(bone).x+sg*(.0046*u+.0031*sin(4.8*u-.413))
                forward=-heel*.001+span*u
                rise=(.0061*tip+.00426*arch*(.836-.234*lat))*bend
                z=-.01702156849205494+.001*level+rise
                # Follow the instep. The rim curves down to cup the heel.
                z+=arc((level-47)/29)*(1-arc((level-85)/29))*(.0159*u*u-.006*lat*lat-.0039+.0018*sin(3*theta))
                # Crease in the vamp is skewed and fades at the lasting edge.
                tension=arc((level-23)/18)*(1.-arc((level-67)/21))
                fold=forward-.115-.174*lat*.061-.0023*sg
                z+=tension*(.00196*math.exp(-((fold-.013)/.008)**2)-.00133*math.exp(-(fold/.0058)**2))
                width+=.00096*tension*sin(15.*theta+level*.042)
                width+=.00083*arc((level-89)/20)*sin(7.*theta+level*.317)
                verts.append(V((x+cos(theta)*width,-forward,z)))
                transfer=.724*arc((level-88.)/51.)
                weights.append({bone:1-transfer,'calf_'+side:transfer})
                if j:
                    a=start+(j-1)*n+i;b=start+(j-1)*n+(i+1)%n
                    faces.append([a,b,b+n,a+n])
                    uvs.extend([(i/n,(j-1)/40),((i+1)/n,(j-1)/40),((i+1)/n,j/40),(i/n,j/40)])
                    orders.append(hoops[j-1][-1])
        # Join the bottom rails across the last, keeping the instep raised.
        # Start at the midpoint of the heel and march toward the toe.
        for i in range(n//2):
            a=n//4-i;b=n//4+i
            ring=list(dict.fromkeys(start+p%n for p in [a,b,b+1,a-1]))
            faces.append(ring)
            # Planar sole chart independent of the curved sidewall.
            uvs.extend([(.5+3.64*(verts[p].x-head(bone).x),.247-3.64*verts[p].y) for p in ring])
            orders.append(1)
        # The sock continues inside the leg. Close it without an exposed hole.
        ring=[len(verts)-n+i for i in range(n)]
        centre=len(verts)
        verts.append(sum((verts[p] for p in ring),V((0.,0.,0.)))/n)
        weights.append(weights[ring[0]].copy())
        for i,p in enumerate(ring):
            cap=[p,ring[(i+1)%n],centre]
            faces.append(cap)
            uvs.extend([(.5+6.*(verts[q].x-head(bone).x),.5-6.*verts[q].y) for q in cap])
            orders.append(3)
    obj=garment('Shoes',verts,faces,weights,uvs,upper,False,0)
    for m in [sole,piping,lining]:obj.data.materials.append(m)
    for poly,idx in zip(obj.data.polygons,orders):poly.material_index=idx
    # The two lips must be closed, and so must both outsoles.
    bm=bmesh.new();bm.from_mesh(obj.data)
    assert all(e.is_manifold for e in bm.edges)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:]);bm.to_mesh(obj.data);bm.free()
    obj.data.update()
shoes()
def spine(z):
    if z<.91:return {'pelvis':1.}
    # Use the same weights through and just above the wrapped sash.
    # A hard change at its upper edge let the jacket fold through it
    # while the wearer leaned forward to sit or to stand.
    a=arc((z-1.031)/.082)
    b=arc((z-1.105)/.072)
    if z<1.178:return {'spine_01':.8*(1-a),'spine_02':(.2+.47*a)*(1-b),'spine_03':.33*a+.67*b}
    return {'spine_03':1}
def vest(name,sec,m,fold=.004):
    obj=loft(name,[(V((0,y,z)),V((a,0,0)),V((0,b,0)),spine(z)) for z,y,a,b in sec],m,82,fold)
    if name in ['Raised collar','Collar braid']:
        for v in obj.data.vertices:
            p=v.co
            slit=math.exp(-((p.x-.0195)/.017)**2)*arc((-p.y-.048)/.031)
            p.z-=slit*(.012 if name=='Raised collar' else .019)*arc((p.z-1.346)/.029)+.0027*sin(37*p.x+3.5*p.y)
            p.y+=.0037*slit
        obj.data.update()
    return obj
profile=[(.783,.002,.216,.155),(.795,.003,.218,.157),(.82,.005,.214,.151),(.85,.007,.207,.149),(.92,.012,.187,.143),(.964,.014,.166,.133),(.983,.015,.162,.13),(1.002,.015,.163,.127),(1.025,.009,.17,.135),(1.045,.004,.183,.14),(1.061,.009,.18,.142),(1.09,.008,.181,.142),(1.14,.008,.186,.143),(1.18,.002,.202,.146),(1.229,.003,.21,.139),(1.26,.005,.215,.137),(1.288,.009,.22,.127),(1.306,.012,.216,.119),(1.325,.007,.207,.11),(1.347,.006,.16,.097),(1.364,-.004,.0845,.087)]
vest('Tailored jacket',profile,coat)
# Fit the wrapped sash after the placket is sewn.
vest('Raised collar',[(1.331,0.,.0976,.091),(1.355,-.004,.092,.089),(1.384,-.008,.083,.085),(1.392,-.009,.081,.083),(1.395,-.009,.0795,.081),(1.3962,-.009,.0774,.0796),(1.3952,-.009,.0753,.078),(1.391,-.008,.074,.0774),(1.38,-.006,.0763,.0794),(1.372,-.005,.0779,.081),(1.364,-.004,.0781,.081),(1.354,-.003,.0798,.082),(1.343,-.002,.083,.083),(1.321,-.003,.0855,.085),(1.309,-.004,.086,.086),(1.295,-.004,.085,.085),(1.282,-.003,.058,.057),(1.277,-.002,.028,.027)],collar,.00093)
vest('Collar braid',[(1.343,.001,.106,.099),(1.352,-.004,.1,.097),(1.371,-.007,.093,.094),(1.377,-.008,.091,.094),(1.38,-.01,.09,.094),(1.382,-.01,.087,.091),(1.378,-.008,.081,.088)],border,.00067)
def blend(a,b,s):
    k=max(0.,min(1.,s));return {a:1.-k,b:k}
for side in ('l','r'):
    sign=1 if side=='l' else -1
    for limb in ['leg','sleeve']:
        arm=limb=='sleeve'
        upper=('upperarm_' if arm else 'thigh_')+side
        lower=('lowerarm_' if arm else 'calf_')+side
        h,e,w=head(upper),head(lower),tail(lower)
        types=[(-.221,.005),(-.18,.035),(-.12,.055),(-.06,.076),(.02,.083),(.18,.084),(.37,.078),(.56,.074),(.74,.077),(.82,.081),(.88,.077),(.92,.08),(1,.085),(1.06,.079),(1.15,.077),(1.26,.072),(1.36,.071),(1.52,.07),(1.65,.065),(1.72,.066),(1.77,.062),(1.82,.066),(1.87,.056),(1.95,.052),(1.98,.052)] if arm else [(-.16,.058),(-.01,.076),(.16,.088),(.34,.093),(.62,.093),(.78,.09),(.89,.084),(.94,.09),(1,.084),(1.09,.086),(1.18,.083),(1.29,.079),(1.44,.079),(1.55,.078),(1.68,.072),(1.78,.071),(1.84,.072),(1.93,.067),(1.976,.0693),(1.992,.0681)]
        sections=[]
        for t,r in types:
            if arm:
                snug=max(0.,min(1.,(t-1.46)/.52))
                t-=.183*snug
                r*=1.-.167*snug
                # Gather the sleeve into the wide, folded hem. The blue
                # fabric should lie underneath both rows of the linen braid.
                if t>1.56:r=min(r,.067-.019*arc((t-1.555)/.080))
            center=h.lerp(e,t) if t<1 else e.lerp(w,t-1)
            d=(e-h).normalized().lerp((w-e).normalized(),max(0,min(1,(t-.73)/.52))).normalized()
            a=d.cross(V((0,1,0))).normalized()
            weight=blend(upper,lower,(t-.77)/.48)
            if t<.2:
                k=max(.18,min(1.,(t+.19)*2.6))
                weight={upper:k,('spine_03' if arm else 'pelvis'):1-k}
            if not arm and t>1.74:
                k=.427*arc((t-1.74)/.237)
                weight={lower:1-k,'foot_'+side:k}
            if not arm and t<.45:center.x-=sign*.022*(.45-t)/.45
            if arm and t<.17:center.z+=.012*(.15-t)/.37
            sections.append((center,a*r,d.cross(a)*r*(1.096 if arm else 1.16),weight))
        loft(limb+side,sections,coat if arm else trousers,38,.005 if arm else .0075)
        if arm:
            joint=sections[-1][0];delta=(joint-sections[-2][0]).normalized()
            _,u,v,weights=sections[-1]
            transitions=[(-.043,1.231),(-.036,1.205),(-.031,1.181),(-.018,1.155),(-.013,1.151),(-.01165,1.15),(-.010,1.139),(-.007,1.139),(-.00565,1.136),(-.003,1.12),(.002,1.099),(.004,1.060),(.004,.931),(.001,.86),(-.006,.801),(-.014,.674),(-.028,.593),(-.052,.55)]
            def cuff(points):
                return [(joint+delta*down,u*narrow,v*narrow,weights) for down,narrow in points]
            loft('Cuff seam',cuff(transitions),collar,64,.00032,.0014,(4,7))
            loft('Cuff braid',cuff([(-.056,1.146),(-.049,1.294),(-.043,1.31),(-.037,1.268),(-.031,1.244),(-.018,1.215),(-.016,1.188),(-.016,1.132)]),border,56,.00058,.0019)
def sew():
    # Sew each sleeve into an actual armhole. There are no separate overlapping
    # shoulder caps. Woven coordinates are generated before the bind pose changes.
    verts,panels,weights,n=cloth['Tailored jacket']
    assert n==52
    edges=6
    low,high=24,38
    def block(f):
        i,j=divmod(f[0],n)
        return low<=i<high and (j<edges or n-j<=edges or -edges<=j-n//2<edges)
    faces=[f for f in panels if not block(f)]
    # The jacket is cut as a body and two sleeves. A planar projection
    # collapses the weave on the sides. Unroll each piece on its ring
    # topology, preserving mean distances between successive rows and
    # columns in metres. Seam vertices retain independent loop UVs.
    def pattern(rows,offset,cut):
        def length(a,b):return (verts[a]-verts[b]).length
        u=[offset];v=[0.]
        for k in range(n):
            j=(k+cut)%n
            u.append(u[-1]+sum(length(a[j],a[(j+1)%n]) for a in rows)/len(rows))
        for a,b in zip(rows,rows[1:]):
            v.append(v[-1]+sum(length(i,j) for i,j in zip(a,b))/n)
        def quad(i,j):
            k=(j-cut)%n
            return [(u[k],v[i]),(u[k+1],v[i]),(u[k+1],v[i+1]),(u[k],v[i+1])]
        return quad
    body=[list(range(i,i+n)) for i in range(0,len(verts),n)]
    sleeveCharts=[]
    for side in ['l','r']:
        sign=1 if side=='l' else -1
        sv,_,sw,nn=cloth['sleeve'+side]
        assert nn==n
        centre=0 if side=='l' else n//2
        def at(i,j):return n*i+(centre+j)%n
        loop=[at(high,j) for j in range(0,-edges,-1)]
        loop+=[at(i,-edges) for i in range(high,low,-1)]
        loop+=[at(low,j) for j in range(-edges,edges)]
        loop+=[at(i,edges) for i in range(low,high)]
        loop+=[at(high,j) for j in range(edges,0,-1)]
        assert len(loop)==n and len(set(loop))==n
        def stitch(row):
            nonlocal loop
            for j in range(n):
                k=(j+1)%n
                faces.append([loop[j],loop[k],row[k],row[j]])
            rings.append(row)
            loop=row
        def putv(p,w):
            verts.append(p)
            weights.append(w)
            return len(verts)-1
        for j,idx in enumerate(loop):
            v=verts[idx]
            angle=2*pi*j/n
            down=max(0.,-cos(angle))**3
            v.x-=sign*(.018*down+.006*abs(sin(angle)))
            v.z+=.003*down
            k=.18-.036*cos(angle)
            weights[idx]={'spine_03':1.-k,'clavicle_'+side:k}
        start=12
        seam=loop[:]
        rings=[seam]
        for q in [.24,.51,.793]:
            row=[]
            for j,idx in enumerate(seam):
                theta=2.*pi*j/n
                p=verts[idx].lerp(sv[start*n+(j+centre)%n],q)
                v=sin(pi*q)
                cap=max(0.,cos(theta))
                axilla=max(0.,-cos(theta))
                p.x+=sign*v*(.003+.019*cap+.0017*sin(5.*theta+4.*q))
                p.y-=sign*v*sin(theta)*(.007+.004*sin(theta*11.+q*4))
                p.z+=v*(.013*cap+.004*axilla+.0015*cos(theta*8.-q*5))
                k=q*q*(3.-2.*q)
                w={'spine_03':(1.-k)*.694,'clavicle_'+side:(1.-k)*.306,'upperarm_'+side:k}
                row.append(putv(p,w))
            stitch(row)
        for i in range(start,len(sv)//n):
            inds=[i*n+(j+centre)%n for j in range(n)]
            stitch([putv(sv[idx],sw[idx]) for idx in inds])
        sleeveCharts.append((pattern(rings,1.45 if side=='l' else 2.26,n//2),len(rings)-1))
    surface=pattern(body,0.,0)
    uvs=[uv for f in panels if not block(f) for uv in surface(*divmod(f[0],n))]
    for arcMap,count in sleeveCharts:
        for i in range(count):
            for j in range(n):uvs.extend(arcMap(i,j))
    assert len(uvs)==4*len(faces)
    keep=sorted({x for f in faces for x in f})
    mapping={x:i for i,x in enumerate(keep)}
    pts=[verts[i] for i in keep]
    wt=[weights[i] for i in keep]
    fs=[[mapping[k] for k in f] for f in faces]
    # Each edge belongs to exactly two panels except at the hem, neck and cuffs.
    from collections import Counter
    freq=Counter((min(i,j),max(i,j)) for f in fs for i,j in zip(f,f[1:]+f[:1]))
    assert max(freq.values())==2 and sum(i==1 for i in freq.values())==4*n
    garment('Tailored jacket',pts,fs,wt,uvs,coat,True,.003)
sew()
def embroidered_closure():
    # Construct the facing on the sewn shell itself. Inherit the closest
    # armature weights. A rounded folded edge crosses under the mandarin collar.
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
    ob=bpy.data.objects['Tailored jacket']
    fab=bmesh.new();fab.from_mesh(ob.data);fab.normal_update()
    panel=BVHTree.FromBMesh(fab);fab.free()
    kd=KDTree(len(ob.data.vertices))
    for v in ob.data.vertices:kd.insert(v.co,v.index)
    kd.balance()
    def fabric(x,z,lift=0):
        p,n,_,_=panel.ray_cast(V((x,-.261,z)),V((0.,1.,0.)),.314)
        if not p:raise ValueError(('out of cloth',x,z))
        p.y-=lift
        return p
    def weights(p):
        influence={}
        for xyz,i,d in sorted(kd.find_n(p,4),key=lambda row:(row[2],row[1])):
            for g in ob.data.vertices[i].groups:
                key=ob.vertex_groups[g.group].name
                influence[key]=influence.get(key,0)+g.weight/max(.000025,d*d)
        n=math.fsum(influence.values())
        return {k:w/n for k,w in influence.items() if w>0}
    def curve(z):
        # Ease the two bends. There is no exposed round hose along the join.
        q=(1.366-z)*.858
        m=.024
        s=.124
        q=.5*(q+m+sqrt((q-m)**2+.000252))
        return .5*(q+s-sqrt((q-s)**2+.000282))+.0021*sin(z*49.+1)
    def strip(name,u,mat):
        vertices=[];polys=[];w=[];uv=[]
        for i in range(87):
            z=.79+.565*i/86
            c=curve(z)
            for j,(l,h) in enumerate(u):
                p=fabric(c+l,z,h)
                vertices.append(p);w.append(weights(p));uv.append((j/(len(u)-1),i/86))
                if j and i:
                    a=i*len(u)+j
                    polys.append([a-1-len(u),a-len(u),a,a-1])
        if mat==coat:uv=[(3.17+.007*s,.565*t) for s,t in uv]
        garment(name,vertices,polys,w,[uv[i] for f in polys for i in f],mat,True,.0013)
    strip('Folded placket',[(-.0135,-.0025),(-.012,.002),(-.01,.0036),(-.007,.0037),(-.004,.0032),(.001,.0032),(.0063,.0033),(.008,.0029),(.0115,.0021),(.013,-.002)],border)
    strip('Rolled piping',[(-.0101,.0029),(-.0095,.0047),(-.0083,.0051),(-.0078,.0048),(-.0074,.0033)],coat)
    def stock():return [],[],[],[]
    cotton,knot,thread=stock(),stock(),stock()
    def trace(store,pts,r,closed=False,dim=7):
        vertices,polys,w,uv=store
        start=len(vertices)
        n=len(pts)
        last=None
        for i,p in enumerate(pts):
            d=(pts[(i+1)%n if closed else min(i+1,n-1)]-pts[(i-1)%n if closed else max(i-1,0)]).normalized()
            tangent=d.cross(V((0,1,0))).normalized()
            if tangent.length<.5:tangent=d.cross(V((0,0,1))).normalized()
            if last is not None and last.dot(tangent)<0:tangent=-tangent
            last=tangent
            b=d.cross(tangent).normalized()
            wt=weights(p)
            for j in range(dim):
                a=j*2*pi/dim
                vertices.append(p+(tangent*cos(a)+b*sin(a))*r)
                w.append(wt);uv.append((j/dim,i/max(1,n-1)))
                if i or closed:
                    k=start+i*dim+j;l=start+i*dim+(j+1)%dim
                    g=-dim if i else (n-1)*dim
                    polys.append([k+g,l+g,l,k])
    # Fine running stitches. Small loops are sunk into the weave on both ends.
    for i in range(131):
        z=.794+.00421*i
        trace(thread,[fabric(curve(z+d)+.0069,z+d,depth) for d,depth in [(0,.0026),(.0007,.0044),(.0022,.00435),(.0031,.0027)]],.000303,False,5)
    for j,z in enumerate([.921,1.057,1.158,1.247,1.309]):
        c=curve(z)
        def pin(dx,dz,h=.0):
            return fabric(c+dx,z+dz-(.041+.063*sin(2.743*j))*dx+.00094*sin(j*1.686+dx*119.),.00237+h+.0029*arc((.018-abs(dx))/.007))
        for s in [-1,1]:
            # Sewn doubled cord, looped at each end, and two short ties.
            line=[(.006,.0018,.0026),(.012,.0026,.0017),(.024,.0027,0),(.031,.0022,.0002),(.035,.0016,.0009),(.037,.0042,.001),(.041,.0045,.00086),(.043,.0024,0),(.043,-.0018,0),(.041,-.004,.00063),(.037,-.0043,.001),(.034,-.0018,.00031),(.031,-.0016,0),(.024,-.0022,0),(.012,-.0026,.0011),(.006,-.0022,.0021)]
            # Keep the doubled straight runs, but cut the tight corners of
            # the eye. The return is a sewn loop with both ends fixed.
            def round_eye(points):
                result=points[:4]
                for a,b in zip(points[3:12],points[4:13]):
                    result.extend([tuple(i*.75+j*.25 for i,j in zip(a,b)),
                                   tuple(i*.25+j*.75 for i,j in zip(a,b))])
                return result+points[12:]
            cord=round_eye(line)
            run=[pin(s*x,y,h) for x,y,h in cord]
            trace(cotton,run,.00178,False,9)
            for x in [.0184,.0206,.03,.032]:
                # Intersect each parallel welt with a plane across the body.
                # The windings lie on the two cords, even when the cloth
                # is concave. The two ends dive back through the weave.
                plane=c+s*x
                ends=[a.lerp(b,(plane-a.x)/(b.x-a.x)) for a,b in zip(run,run[1:])
                      if min(a.x,b.x)<plane<max(a.x,b.x)]
                assert len(ends)==2
                lo,hi=sorted(ends,key=lambda p:p.z)
                d=(hi-lo).normalized()
                front=V((0.,-d.z,d.y))
                wrap=[fabric(plane,lo.z-.00228,-.001)]
                for u in [-1.64,-1.09,-.52,0.]:
                    wrap.append(lo+.001938*(front*cos(u)+d*sin(u)))
                wrap.append(lo.lerp(hi,.5)+front*.00186)
                for u in [0.,.52,1.09,1.64]:
                    wrap.append(hi+.001938*(front*cos(u)+d*sin(u)))
                wrap.append(fabric(plane,hi.z+.00228,-.001))
                trace(knot,wrap,.000736,False,6)
        trace(cotton,[pin(.00883*cos(t),.00542*sin(t),.0049-.00189*cos(t)) for t in [2*pi*k/22 for k in range(22)]],.00166,True)
        # Wrapped button. Five intersecting turns around a compressed core.
        for side in [-1,1]:
            pts=[]
            for k in range(41):
                a=k/40*2*pi
                pts.append(pin(.0043*cos(a),.00574*sin(a),.0062+.0022*side+.00244*sin(2*a+.62)))
            trace(knot,pts[:-1],.0022,True)
        trace(cotton,[pin(-.006+.012*k/8,.0007*sin(k*.93),.0088+.0013*sin(pi*k/8))for k in range(9)],.00112)
    for pack,name,m in [(cotton,'Interlocked cord',fastener),(knot,'Silk wrapped toggles',border),(thread,'Placket stitches',collar)]:
        verts,faces,w,uv=pack
        # Keep the full cords and every winding. The editable mesh gets
        # additional subdivision at film-render time, independent of skin export.
        closure=garment(name,verts,faces,w,[uv[i] for f in faces for i in f],m,False,0.)
        mod=closure.modifiers.new('Finishing pass','SUBSURF')
        mod.levels=0;mod.render_levels=1
embroidered_closure()

# A sash has to sit on the actual folds under tension. Cast through
# the jacket, facing and piping, following the outermost surface. Each
# layer is rolled underneath. All points share the local torso binding.
def sash():
    from mathutils.bvhtree import BVHTree
    cloth_trees=[]
    for name in ['Tailored jacket','Folded placket','Rolled piping','Placket stitches']:
        data=scene.objects[name].data
        cloth_trees.append(BVHTree.FromPolygons([v.co for v in data.vertices],[list(f.vertices) for f in data.polygons]))
    n=152
    depths=[]
    def ray(j,z):
        t=j*2*pi/n
        return V((0.,.014,z)),V((cos(t),sin(t),0.))
    def surface(j,z):
        c,r=ray(j,z)
        hits=[.31-d for tree in cloth_trees if (d:=tree.ray_cast(c+r*.31,-r,.31)[3]) is not None]
        if not hits:raise ValueError(('missing garment below belt',j,z))
        return max(hits)
    levels=[.969,.9705,.972,.975,.983,.994,1.001,1.005,1.007,1.008]
    for k,h in enumerate(levels):
        vals=[surface(j,h) for j in range(n)]
        base=vals[:]
        for _ in range(3):
            # Carry tension over small recesses without passing through
            # the crown of a fold. Do not bridge to a different body part.
            vals=[max(base[j],(vals[(j-1)%n]+vals[(j+1)%n]+vals[j]*2)/4-.00008) for j in range(n)]
        depths.append(vals)
    profile=[(0,-.00035),(0,.0007),(1,.00231),(2,.00281),(3,.00277),(4,.00291),(5,.00305),(6,.00291),(7,.00324),(8,.00257),(9,.00075),(9,-.00037),(8,-.00085),(6,-.00084),(5,-.00073),(4,-.00073),(3,-.00084),(1,-.00086)]
    verts=[];faces=[];weights=[];uvs=[]
    for i,(k,offset) in enumerate(profile):
        for j in range(n):
            p,u=ray(j,levels[k])
            z=depths[k][j]
            if offset<0:z=surface(j,levels[k])
            phase=2*pi*j/n
            ripple=(.000211*sin(19*phase-4.13*i/len(profile))+.000164*cos(38*phase+.29*i)) if offset>.001 else 0
            verts.append(p+u*(z+offset+ripple));weights.append(spine(p.z))
            next_i=(i+1)%len(profile)
            faces.append([i*n+j,i*n+(j+1)%n,next_i*n+(j+1)%n,next_i*n+j])
            top,bot=(levels[k]-.969)/.039,(levels[profile[next_i][0]]-.969)/.039
            if top==bot:bot+=(.005 if i==0 else -.005)
            uvs.extend([(j/n,top),((j+1)/n,top),((j+1)/n,bot),(j/n,bot)])
    ob=garment('Waist sash',verts,faces,weights,uvs,border,False,0.)
    bm=bmesh.new();bm.from_mesh(ob.data)
    assert all(e.is_manifold for e in bm.edges)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:]);bm.to_mesh(ob.data);bm.free()
    ob.data.update()
sash()

# A close view sometimes sees the oral wall through the moving lip seam.
# Model the two anterior arcs inside the actual vestibule. Section positions
# are fitted to this character in mm. This rig never articulates the jaw.
def oral_arch():
    pts=[];faces=[];colours=[]
    def pigment(s):
        return tuple(tolin(int(s[i:i+2],16)/255.) for i in (0,2,4))+(1.,)
    def oval(a): return math.copysign(abs(a)**.621,a)
    def pt(x,h,d,shade):
        pts.append((.001*x,-.001*d,.001*h))
        colours.append(shade)
    def skin(start,n,m):
        for j in range(1,m):
            for i in range(n):
                a=start+n*(j-1)+i;b=start+n*(j-1)+(i+1)%n
                faces.append((a,b,b+n,a+n))
        faces.append(tuple(start+k for k in reversed(range(n))))
        faces.append(tuple(start+(m-1)*n+k for k in range(n)))
    for upper in [1,-1]:
        inc=1 if upper>0 else 0
        sizes=[0.,8.03,14.62,20.17,24.55] if inc else [0.,6.39,12.48,18.08,22.92]
        for sign in [1.,-1.]:
            for k,(lo,hi) in enumerate(zip(sizes,sizes[1:])):
                c=(lo+hi)*.5
                start=len(pts)
                h=1447.12 if inc else 1446.53
                h+=.134*sign+.048*sign*k+.00097*c*c
                h+=upper*[.0,.586,.146,.435][k]
                depth=134.13 if inc else 128.51
                height=[10.4,9.14,10.33,9.16][k] if inc else 8.36
                width=(hi-lo)*.5-.046
                # Rounded incisal edge, labial face, neck buried in the ridge.
                contour=[(0.,.847,.314),(.041,.986,.427),(.296,1.,.696),(.617,.943,.987),(.9,.842,1.),(1.,.656,.81)]
                n=14
                for u,w,m in contour:
                    tint=pigment(['d6ccae','ded1bb','d9c9ae','d6c6ad','c8b898','ac9379'][int(u*5+.5)] if k!=2 else 'ccbb9f')
                    for i in range(n):
                        a=i*(2.*pi/n)
                        t=oval(cos(a))
                        x=sign*(c+width*w*t)
                        y=h+upper*(height*u+(.231+.678*(k==2))*t*t*(1-u))
                        z=depth-.02035*x*x+.127*sign-.056*k
                        z-=2.611*m*(1.-oval(sin(a)))+.42*(u-.441)**2*4.+.22*t*t
                        pt(x,y,z,tint)
                skin(start,n,len(contour))
        # A curved gum ridge supports the roots. A narrow strip of gum
        # remains behind the contact points, out of the direct sky.
        n=12
        start=len(pts)
        for j in range(45):
            x=(j-22)*1.083
            lip=sin(abs(x)*.813-.296)*.48
            depth=(130.77 if inc else 125.61)-.02132*x*x
            y=(1456.45 if inc else 1440.82)+.00104*x*x+lip
            for i in range(n):
                a=i*2.*pi/n
                pt(x,y+oval(sin(a))*(3.82 if inc else 3.29),depth-1.03+oval(cos(a))*3.82,pigment('924844'))
        skin(start,n,45)
    # Low, rounded tongue tip behind the incisor gap, rising towards
    # a slightly grooved dorsum. The rear and floor stay inside the sac.
    start=len(pts)
    n=18
    for j in range(37):
        x=(j-18)*1.343
        shoulder=1.-(abs(x)/24.7)**4
        taper=shoulder**.43
        for i in range(n):
            a=i*2*pi/n
            depth=92.3+24.7*oval(cos(a))-.0162*x*x
            depth+=1.1*math.sin(.076*x+.412)-.185*math.cos(.846*x)
            y=1446.37+8.83*oval(sin(a))*taper
            y+=1.53*sin(.094*depth-.816)-.694*math.exp(-.142*x*x)
            pt(x,y,depth,pigment('95413a'))
    skin(start,n,37)
    geo=bpy.data.meshes.new('Dental arches')
    geo.from_pydata(pts,[],faces)
    geo.update()
    ob=bpy.data.objects.new('Dental arches',geo)
    scene.collection.objects.link(ob)
    bm=bmesh.new()
    bm.from_mesh(geo)
    assert all(e.is_manifold for e in bm.edges)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(geo);bm.free()
    geo.update()
    rgb=geo.color_attributes.new(name='Crown tone',type='FLOAT_COLOR',domain='POINT')
    rgb.data.foreach_set('color',[v for rgba in colours for v in rgba])
    dye=mat('Enamel and gums','#ffffff',.384)
    colour=dye.node_tree.nodes.new('ShaderNodeVertexColor')
    colour.layer_name=rgb.name
    colour.location=(-353,-132)
    dye.node_tree.links.new(colour.outputs['Color'],dye.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    put(ob,dye)
    armature_obj(ob)
oral_arch()

def scrub(obj):
    for k in list(obj.keys()):
        if k not in ['dynamic','worldID','refineProfile','hemUVFaces']:del obj[k]
def bounds(ob):
    dg=bpy.context.evaluated_depsgraph_get();ev=ob.evaluated_get(dg)
    pts=[ev.matrix_world@v.co for v in ev.data.vertices]
    return [[min(p[i] for p in pts),max(p[i] for p in pts)] for i in range(3)]
for ob in scene.objects:
    scrub(ob);scrub(ob.data);ob['worldID']='keeper/'+ob.name;ob['dynamic']=True
    if ob.type=='MESH':
        for g in list(ob.vertex_groups):
            if g.name not in bones:ob.vertex_groups.remove(g)
        # glTF exports 4 strongest influences, normalized here to avoid dropping weight.
        active(ob)
        bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL',limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
for img in list(bpy.data.images):
    if not img.packed_file:
        bpy.data.images.remove(img)
bpy.ops.outliner.orphans_purge(do_recursive=True)
scene.frame_set(1);bpy.context.view_layer.update()
probe={o.name:bounds(o) for o in scene.objects if o.type=='MESH'}
(dest/'fit.json').write_text(json.dumps(probe,indent=2))
print('FIT',probe['Shoes'],probe[body.name])
run=Path(__file__).with_name('motion.py')
if run.is_file():
    exec(compile(run.read_text(encoding='utf8'),str(run),'exec'))
scene.frame_set(1)
if not job.get('metadataOnly'):
    import runpy
    runpy.run_path(str(Path(__file__).with_name('portable.py')))['save'](dest/'keeper.blend')
    print('SAVED',len(scene.objects),'components',len(rig.data.bones),'bones')

