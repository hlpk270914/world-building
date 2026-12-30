"""Re-open the frozen editable mesh, evaluate studio animation independently
and trace an aligned reference with the bundled CPU Cycles backend.
The only pixels accepted from the viewer are original flat art, not lit frames."""
import bpy,json,sys,base64,math
from pathlib import Path
from mathutils import Vector as V,Matrix
import numpy as np
from math import sin,cos,pi,atan,tan
sys.dont_write_bytecode=True
J=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
out=Path(J['output']);c=J['config'];o=J['options']
sync=json.loads(Path(J['sync']).read_text(encoding='utf8'))
bpy.ops.wm.open_mainfile(filepath=J['source'],use_scripts=False,load_ui=False)
s=bpy.context.scene
prefs=bpy.context.preferences
prefs.filepaths.save_version=0;prefs.filepaths.use_auto_save_temporary_files=False
if not s.world:s.world=bpy.data.worlds.new('Environment')
def to_b(p):return V((p[0],-p[2],p[1]))
def basis(m):return Matrix(np.array(m).reshape(4,4).T.tolist())
C=Matrix.Rotation(pi*.5,4,'X')
Ci=C.inverted()
def matrix(m):return C@basis(m)@Ci
def surface(name,color,rough=.52,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    bs=m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value=(*color,1.)
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    return m
def shader(m):return m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
t=o.get('time',0)
hour=o.get('hour',c['clock']['startHour'])%24
# Bind the pilot's fitted cut back to the editable rest pattern.
# Keep the high mesh, its modifiers, all relative keys and armature.
# UV splits in the runtime buffer may repeat a source coordinate.
adapted={}
def recut(panel,src,ob):
    from mathutils.kdtree import KDTree
    def floats(field,dtype=np.float32):
        return np.frombuffer(base64.b64decode(panel[field]),dtype=dtype)
    a=floats('original').reshape(-1,3)
    b=floats('positions').reshape(-1,3)
    bones=panel['bones']
    ids=floats('index',np.uint16).reshape(-1,4)
    weights=floats('weights').reshape(-1,4)
    assert a.shape==b.shape and weights.shape==ids.shape and len(a)==len(ids)
    tree=KDTree(len(a))
    for i,p in enumerate(a):tree.insert(to_b(p),i)
    tree.balance()
    worst=changed=0
    keys=ob.data.shape_keys
    groups={}
    for v in src.data.vertices:
        _,j,d=tree.find(v.co)
        worst=max(worst,d)
        if d>.00001:raise ValueError(('pilot pattern mismatch',src.name,v.index,d))
        delta=to_b(b[j]-a[j])
        point=ob.data.vertices[v.index]
        if delta.length>1.e-8:
            changed+=1
            point.co=v.co+delta
            if keys:
                for src_key,dst_key in zip(src.data.shape_keys.key_blocks,keys.key_blocks):
                    dst_key.data[v.index].co=src_key.data[v.index].co+delta
        if abs(float(sum(weights[j]))-1.)>.00012:raise ValueError('non-unit pilot weight')
        groups.setdefault(tuple((bones[n],float(w)) for n,w in zip(ids[j],weights[j]) if w>0),[]).append(v.index)
    before=[g for g in ob.vertex_groups if g.name in bones]
    ix=list(range(len(src.data.vertices)))
    for g in before:g.remove(ix)
    for row,vertices in groups.items():
        for name,w in row:
            group=ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
            group.add(vertices,w,'REPLACE')
    ob.data.update()
    adapted[src.name]=dict(source=len(ix),edited=changed,maximumBasisDistanceMM=worst*1000)
# The delivered GLB refines the cheek and chin after one subdivision
# step. Cycles retains the original cage, relative keys, weights and two
# render subdivisions. Apply the same smooth field separately to the
# cage and every expression, before skinning. No vertex is snapped to
# a rendered triangle. Input and output are in glTF's Y-up coordinates.
def expression_delta(points):
    x,y,z=points.astype(np.float64).T
    X,H,Z=x*1000,y*1000,z*1000
    u=np.abs(X)
    def step(x,a,b):
        p=np.clip((x-a)/(b-a),0.,1.)
        return p*p*(3.-2.*p)
    def bell(x,y,w,h):
        i,j=(u-x)/w,(H-y)/h
        return np.exp(-i*i-j*j)
    signed=np.tanh(X*.113)
    protect=step(H,1398,1417)*(1-step(H,1505,1516))*(1-step(u,66,87))
    rim=protect*step(Z,37,91)
    front=protect*step(Z,96,129)
    corner=bell(21.7,1451.52,10.61,9.96)
    chin=bell(1.3,1422.4,23.64,13.44)
    cheek=bell(38.,1495.6,16.9,12.8)
    tendon=bell(48.,1457.,17.16,19.55)
    wing=bell(12.66,1479.5,6.288,4.846)
    span=bell(15.,1449.5,19.56,13.27)
    fold=bell(4.68,1443.6,11.682,4.41)
    upper=bell(4.21,1452.6,12.9,3.16)
    bridge=bell(2.,1485.,9.63,13.31)
    tip=bell(0.,1481.4,8.641,5.78)
    # Carry the plane down and back from the cheekbone, releasing it
    # into the jaw. Keep clear of the ear, the eye aperture and the mouth.
    # Parameters in millimetres in the neutral mesh.
    # Join the oblique trough to the upper cheek. The last few
    # millimetres of the lid retain the original closure targets.
    orbital=(step(Z,105,126)*step(u,10,19)*(1-step(u,42,54))
        *step(H,1485,1496)*(1-step(H,1514.06,1516.)))
    outer=u-29.72
    hTrough=H-(1508.8+.0731*outer+.008*outer*outer+.43*signed)
    lowerRoll=np.exp(-((hTrough-4.9)**2)/11.-(outer**2)/163)
    transition=np.exp(-((hTrough+.15)**2)/23.-(outer**2)/194)
    canine=bell(15.8,1453.6,7.91,7.56)
    seal=bell(.0,1448.64,4.73,6.91)
    commissure=bell(23.8,1449.12,6.48,7.55)
    philtral=bell(4.46,1463.59,2.71,6.43)
    cheekFold=bell(26.67-.41*(H-1452.),1464.,4.,12.49)
    masseter=bell(51.3,1456.,18.44,14.12)
    hollow=bell(41.13,1473.8,14.7,15.0)
    surface=step(u,25,47)*(1.-step(u,61,70))*step(Z,33,58)
    convergence=bell(38.1,1443.,14.73,13.11)
    mentum=bell(22.26,1427.94,16.9,12.6)
    jawPlane=protect*surface
    sideX=jawPlane*(-(3.23-.31*signed)*masseter-1.986*hollow-.89*convergence)
    chinX=front*(1.699*mentum-.33*chin)
    dx=(front*signed*(.66*canine+.55*commissure)
        +rim*(signed*(-.394*tendon-1.27*cheek-.329*chin)+.296*tendon-.73*chin)+signed*(sideX+chinX)
        +front*(signed*(1.293*corner+.478*span+.722*wing)-.73*bridge+.29*corner))
    dy=(front*(1.036*seal-.457*canine-(.768+.223*signed)*commissure-.372*upper)
        +rim*((.29+.58*signed)*tendon+(.27-.57*signed)*cheek-.795*chin)
        +jawPlane*((1.74-.559*signed)*masseter+.827*convergence)+.752*front*mentum
        +front*((.69-1.116*signed)*corner+.32*upper-.21*fold+.47*tip-.382*wing))
    dz=(orbital*((.714-.106*signed)*transition-(.622+.073*signed)*lowerRoll)
        +front*(.488*philtral+.21*canine+.15*seal-.513*commissure-.443*cheekFold+.299*wing)
        +rim*((.148+.149*signed)*tendon+(.673+.36*signed)*cheek+1.173*chin)
        -jawPlane*(1.356*hollow+.811*masseter+.984*convergence)
        +front*(.98*bell(12.7,1427.11,12.23,9.7)-.866*bell(2.8,1436.13,11.35,3.79))
        +front*(.65*tip-.14*bridge+.449*wing-.42*upper+.659*fold-1.071*corner
        -.641*bell(2.3,1438.1,14.2,4.021)-.48*bell(.0,1425.7,4.1,5.3)))
    # The alar cartilage turns around the vestibule, and the inner
    # margin advances toward the tip. Move the actual surface and carry
    # the local mapping through the morph positions and their normals.
    depth=(Z-145.19)/4.75
    rel=(u-8.76+.663*depth-.176*signed)/4.22
    trim=step(Z,135.3,140.7)*step(H,1470.3,1474.8)*(1.-step(H,1484.7,1493.4))
    well=trim*np.exp(-rel*rel-depth*depth)
    edge=bell(14.22,1478.83,3.93,4.85)*step(Z,135.97,143.18)
    ring=bell(10.06,1478.76,7.43,5.9)*np.exp(-((Z-147.481)**2)/45)
    convex=bell(9.17,1488.53,5.13,8.79)*step(Z,139.7,146.91)
    crura=bell(3.61,1476.31,2.16,4.62)*step(Z,139.66,143.18)
    asym=tip+.82*bridge+.21*convex
    wingX=-well*(.946*depth+.95*rel+.714*depth*rel)+.516*edge+.294*convex
    wingY=.32*well-.568*edge-.562*crura+.447*ring*depth+.57*convex
    wingZ=well*(.43-.61*rel+.65*depth)+.472*tip-.181*edge-.49*convex
    hollowX=front*(-.42*asym+signed*wingX)
    hollowY=front*(wingY+signed*(.193*edge+.453*ring))
    hollowZ=front*(wingZ+signed*(.246*convex-.231*edge))
    # Soften the transition from the upper lip to the philtrum.
    # The two upper lobes turn up very slightly at the centre and
    # meet different pulls at the corners. Keep the mucosa behind
    # them on the same displacement field through the lip seal.
    mouthPlane=step(Z,112.,131.)*step(H,1401.,1414.)*(1.-step(H,1471.,1479.))
    upperLip=bell(2.7,1457.27,15.6,7.23)
    lowerLip=bell(3.1,1443.23,14.96,5.98)
    cupidsBow=bell(4.92,1456.43,3.71,4.77)
    split=bell(.1,1458.25,2.13,3.88)
    cleft=bell(.2,1449.01,4.21,4.29)
    sweep=bell(14.56,1450.21,6.71,6.21)
    angle=bell(20.43,1451.87,6.8,6.6)
    cheekPull=bell(30.2,1457.3,9.31,9.67)
    tension=bell(7.25,1443.87,6.87,3.82)
    chinPad=bell(4.3,1424.18,19.47,9.46)
    lipX=mouthPlane*(signed*(-1.326*angle-.413*cheekPull-.331*sweep)-.159*cleft)
    lipY=(mouthPlane*((.773+.578*signed)*angle+.27*cheekPull-.708*sweep
        +.552*cupidsBow-.327*split-.76*cleft+.306*lowerLip-.363*upperLip))
    lipZ=(mouthPlane*(-2.416*upperLip-1.631*lowerLip-.387*split+.37*cupidsBow
        +.304*tension-.567*angle-.297*cheekPull+.666*chinPad-.543*cleft))
    # Same rest-space support as the browser, including all relative keys.
    inside=(y>1.398)&(y<1.516)&(z>.037)&(np.abs(x)<=.091)
    changes=np.column_stack((dx+hollowX+lipX,dy+hollowY+lipY,dz+hollowZ+lipZ))*.001
    return np.where(inside[:,None],changes,0.)

def shape_cage(data,samples):
    if not data.shape_keys or not data.shape_keys.use_relative:
        raise ValueError('Original relative expression keys required')
    keys=list(data.shape_keys.key_blocks)
    if any(k.relative_key!=keys[0] for k in keys):
        raise ValueError('Nested expression shape keys')
    def apply(vertices):
        original=np.empty(len(vertices)*3,dtype=np.float32)
        vertices.foreach_get('co',original)
        points=original.reshape(-1,3)[:,[0,2,1]]
        points[:,2]*=-1
        changes=expression_delta(points)
        reshaped=(points+changes).astype(np.float32)
        if not np.isfinite(reshaped).all():raise ValueError('Invalid expression field')
        reshaped[:,2]*=-1
        baked=reshaped[:,[0,2,1]].flatten()
        vertices.foreach_set('co',baked)
        distance=np.linalg.norm((baked-original).reshape(-1,3),axis=1)
        return int((distance>1.e-8).sum()),float(distance.max())*1000
    moved,peak=apply(data.vertices)
    for k in keys:apply(k.data)
    data.update()
    # Sampled offsets include the current expression. A neutral evaluation
    # may differ where the expression is active. Report it separately.
    test=expression_delta(samples[:,:3])
    drift=1000*np.linalg.norm(samples[:,3:]-test,axis=1)
    close=int((drift<=.00025).sum())
    if not moved or not close or not np.isfinite(drift).all():
        raise ValueError('Missing shared neutral support')
    return dict(method='source cage and all expression keys',control=len(samples),
        cage=len(data.vertices),moved=moved,peakMM=peak,expressions=len(keys)-1,
        neutralAgreement=close,expressionToNeutralMaxMM=float(drift.max()))

# Transfer the phase-specific garment offsets, jaw field and six arm
# transforms. Work on the appended source after any other cast copies exist.
# Keep the authored topology, rig, shading, modifiers and expression channels.
def keeper_fit(keeper,actor,parts):
    from mathutils.kdtree import KDTree
    import re
    result={'patterns':{},'bones':{}}
    labels={}
    def tag(name):
        return re.sub(r'[^A-Za-z0-9_]+','',name.replace(' ','_'))
    for ob in parts:
        if ob.type=='MESH':
            labels.setdefault(tag(ob.name),[]).append(ob)
    for name,item in keeper['surfaces'].items():
        # Multi-material primitives are split at export. Only use the
        # source with the matching name and neutral vertex positions.
        matches=labels.get(name) or labels.get(re.sub(r'_\d+$','',name),[])
        if len(matches)!=1:raise ValueError(('keeper source',name,[x.name for x in matches],sorted(labels)))
        ob=matches[0]
        data=ob.data
        samples=np.frombuffer(base64.b64decode(item['offsets']),dtype=np.float32).reshape(-1,6)
        if not len(samples) or len(samples)!=item['count'] or not np.isfinite(samples).all():raise ValueError(('keeper chart',name))
        if name=='Face_and_hands':
            result['patterns'][name]=shape_cage(data,samples)
            continue
        tree=KDTree(len(data.vertices))
        for v in data.vertices:tree.insert(v.co,v.index)
        tree.balance()
        moves={}
        worst=0.
        for p in samples:
            point=to_b(p[:3])
            delta=to_b(p[3:])
            _,i,d=tree.find(point)
            if d>.00001:raise ValueError(('keeper anchor mismatch',name,i,d,list(point)))
            worst=max(d,worst)
            for _,j,dist in tree.find_range(point,max(.00000035,d+.0000001)):
                if j in moves and (moves[j]-delta).length>.00001:raise ValueError(('unequal offsets',name,j))
                moves[j]=delta
            if i not in moves:moves[i]=delta
        keys=list(data.shape_keys.key_blocks) if data.shape_keys else []
        for i,delta in moves.items():
            # Apply the evaluated correction once. Moving all relative
            # keys by the same amount preserves the source expression.
            for key in keys:key.data[i].co+=delta
            data.vertices[i].co+=delta
        data.update()
        result['patterns'][name]=dict(control=len(samples),moved=len(moves),peakMM=1000*max(d.length for d in moves.values()),matchMM=1000*worst)
    # Freeze the original action at the reference time before solving
    # the local pose for the two parent chains, shoulder to hand.
    rest={b.name:b.matrix_basis.copy() for b in actor.pose.bones}
    actor.animation_data_clear()
    for b in actor.pose.bones:b.matrix_basis=rest[b.name]
    bpy.context.view_layer.update()
    for side in ['l','r']:
        for joint in ['upperarm','lowerarm','hand']:
            name=joint+'_'+side
            bone=actor.pose.bones[name]
            target=matrix(keeper['pose'][name])@bone.bone.matrix_local
            bone.matrix_basis=bone.bone.convert_local_to_pose(target,bone.bone.matrix_local,parent_matrix=bone.parent.matrix,parent_matrix_local=bone.parent.bone.matrix_local,invert=True)
            bpy.context.view_layer.update()
            actual=bone.matrix.copy()
            residual=max(((actual@V(q))-(target@V(q))).length for q in [(0.,0.,0.),(.1,0.,0.),(0.,.1,0.),(0.,0.,.1)])
            if residual>.00015:raise ValueError(('keeper arm pose',name,residual))
            result['bones'][name]=dict(markerMM=residual*1000)
    return result
keeper_report=None
actors=[]
if J.get('actor'):
    # Append the original action and materials. No web frame or proxy mesh for the keeper.
    actor_file=J['actor']
    with bpy.data.libraries.load(actor_file,link=False) as (a,b):
        b.objects=a.objects
    for ob in b.objects:
        if ob is None:continue
        s.collection.objects.link(ob)
        if not ob.parent:ob.location.z+=c['geometry']['floor']
        actors.append(ob)
    actor=next(a for a in actors if a.type=='ARMATURE')
    plan=json.loads(Path(J['motion']).read_text(encoding='utf8'))
    s.render.fps=plan['fps']
    phase=(t%plan['seconds'])*s.render.fps
    s.frame_set(1+int(phase),subframe=phase%1)
    bpy.context.view_layer.update()
    assert actor.animation_data and len(actor.data.bones)>=50
    for guest in sync.get('background',[]):
        pilot=actor.copy();pilot.data=actor.data.copy();pilot.animation_data_clear()
        pilot.name=guest['name']+' · evaluated world pose'
        s.collection.objects.link(pilot);pilot.matrix_world=matrix(guest['root'])
        jacket=surface(guest['name']+' coat',guest['coat'],.81)
        patterns=guest.get('pattern',{})
        covered=set()
        for a in actors:
            if a.type!='MESH':continue
            ob=a.copy();ob.data=a.data.copy();s.collection.objects.link(ob)
            ob.parent=pilot;ob.matrix_parent_inverse=Matrix.Identity(4)
            for mod in ob.modifiers:
                if mod.type=='ARMATURE':mod.object=pilot
            if ob.data.materials and ob.data.materials[0].name.startswith('Storm blue'):ob.data.materials[0]=jacket
            if ob.data.shape_keys and 'weights' in guest:
                assert ob.data.shape_keys!=a.data.shape_keys
                ob.data.shape_keys.animation_data_clear()
                for key in list(ob.data.shape_keys.key_blocks)[1:]:key.value=guest['weights'].get(key.name,0.)
            key=a.name.replace(' ','_')
            if key in patterns:
                recut(patterns[key],a,ob)
                covered.add(key)
        if covered!=set(patterns):raise ValueError(('missing pilot panels',sorted(set(patterns)-covered)))
        bpy.context.view_layer.update()
        def pose(bone):
            if bone.name in guest['pose']:
                m=matrix(guest['pose'][bone.name])@bone.bone.matrix_local
                if bone.parent:
                    bone.matrix_basis=bone.bone.convert_local_to_pose(m,bone.bone.matrix_local,parent_matrix=bone.parent.matrix,parent_matrix_local=bone.parent.bone.matrix_local,invert=True)
                else:
                    bone.matrix_basis=bone.bone.convert_local_to_pose(m,bone.bone.matrix_local,invert=True)
                bpy.context.view_layer.update()
            for child in bone.children:pose(child)
        for r in pilot.pose.bones:
            if not r.parent:pose(r)
    if sync.get('keeper'):
        keeper_report=keeper_fit(sync['keeper'],actor,actors)
# Apply the world matrices in hierarchy order (animated windows, boat, rod,
# ceremonial rings and hanging silk). The high relief stays three-dimensional.
for ob in sorted(s.objects,key=lambda a:len(a.parent_recursive) if hasattr(a,'parent_recursive') else 0):
    if ob.name in sync['moving']:
        ob.matrix_world=matrix(sync['moving'][ob.name]);bpy.context.view_layer.update()
# Parent update is complete. Re-apply the local oar using its parent's inverse.
for k,v in sync['moving'].items():
    if k in s.objects and s.objects[k].parent:s.objects[k].matrix_world=matrix(v)
bpy.context.view_layer.update()
def unpack(blob,dtype):return np.frombuffer(base64.b64decode(blob),dtype=dtype)
mats={}
for item in sync['meshes']:
    vertices=unpack(item['position'],np.float32).reshape((-1,3))
    indices=(unpack(item['index'],np.uint32) if item['index'] else np.arange(len(vertices))).reshape(-1,3)
    v=vertices[:,[0,2,1]].copy();v[:,1]*=-1.
    data=bpy.data.meshes.new(item['name'])
    data.from_pydata(v.tolist(),[],indices.tolist());data.update()
    ob=bpy.data.objects.new(item['name'],data);s.collection.objects.link(ob)
    ob.matrix_world=matrix(item['transform'])
    mat=surface(item['name'],item['defaultColor'],.814)
    data.materials.append(mat)
    if item['colors']:
        rgba=np.ones((len(v),4),dtype=np.float32)
        rgba[:,:3]=unpack(item['colors'],np.float32).reshape(-1,3)
        att=data.color_attributes.new(name='Painted',type='FLOAT_COLOR',domain='POINT')
        att.data.foreach_set('color',rgba.ravel())
        node=mat.node_tree.nodes.new('ShaderNodeVertexColor')
        node.layer_name='Painted'
        mat.node_tree.links.new(node.outputs['Color'],shader(mat).inputs['Base Color'])
def linear(p):return np.where(p<.04045,p/12.92,((p+.055)/1.055)**2.4)
images={}
def artwork(k,srgb=True):
    if k not in images:
        data=sync['paints'][k]
        if 'png' in data:
            file=out/('art-%d.png'%k)
            file.write_bytes(base64.b64decode(data['png']))
            img=bpy.data.images.load(str(file))
        else:
            w,h=data['width'],data['height']
            img=bpy.data.images.new('Original pattern',width=w,height=h,alpha=False,float_buffer=True)
            rgba=unpack(data['bytes'],np.uint8).reshape(h,w,4).astype('f')/255.
            if srgb:rgba[:,:,:3]=linear(rgba[:,:,:3])
            if not data['flipY']:rgba=rgba[::-1].copy()
            if not srgb:img.colorspace_settings.name='Non-Color'
            img.pixels.foreach_set(rgba.ravel());img.update()
        images[k]=(img,data['flipY'])
    return images[k]
def texture(m,k,srgb=True):
    img,flip=artwork(k,srgb)
    nodes=m.node_tree.nodes;link=m.node_tree.links.new
    u=nodes.new('ShaderNodeTexCoord')
    tex=nodes.new('ShaderNodeTexImage');tex.image=img
    vec=u.outputs['UV']
    if flip:
        inv=nodes.new('ShaderNodeMapping')
        inv.inputs['Scale'].default_value=(1,-1,1)
        inv.inputs['Location'].default_value=(0,1,0)
        link(vec,inv.inputs[0]);vec=inv.outputs[0]
    link(vec,tex.inputs[0]);return tex.outputs[0]
for name,art in sync['paint'].items():
    if name not in s.objects or art.get('map') is None:continue
    key=art['map']
    if key not in mats:
        m=surface('Web art '+art['name'],art['color'],.776)
        bs=shader(m);nodes=m.node_tree.nodes;link=m.node_tree.links.new
        albedo=texture(m,key)
        link(albedo,bs.inputs['Base Color'])
        if max(art['shade'])>0:
            color=nodes.new('ShaderNodeMixRGB');color.blend_type='MULTIPLY'
            color.inputs[0].default_value=1;color.inputs[2].default_value=(*art['shade'],1.)
            link(albedo,color.inputs[1]);link(color.outputs[0],bs.inputs['Emission Color'])
            bs.inputs['Emission Strength'].default_value=art['emission']
        if art['normal'] is not None:
            normal=nodes.new('ShaderNodeNormalMap');normal.inputs[0].default_value=.72
            link(texture(m,art['normal'],False),normal.inputs['Color']);link(normal.outputs[0],bs.inputs['Normal'])
        mats[key]=m
    s.objects[name].data.materials[0]=mats[key]
# Silk is a diffuser. The synchronised point represents the light AFTER
# transmission. Keep the frame, caps and every other surface in the shadow test.
# Otherwise the opaque baked shade intercepts an entire enclosed light twice.
if c['style']=='quay' and not sync['gray']:
    for ob in s.objects:
        if ob.type=='MESH' and ('silkRadius' in ob or ob.name.startswith('Ferry lamp')):
            ob.visible_shadow=False
# Calibrate the original materials to the pre-lighting base values used by the viewer.
def tone(h,gain=1):
    v=linear(np.array([int(h[i:i+2],16) for i in [1,3,5]],float)/255.)
    return tuple(float(x*gain) for x in v)
tints={'lightwood':('#ffe8cc',2.76),'beam':('#c07f58',1),'slate':('#b7bcc0',1),'roof':('#60666c',1),'cobbles':('#a1adb8',1),'blackwood':('#796158',1),'deck':('#b8926d',1),'plaster':('#ffefdd',1.68)}
for m in bpy.data.materials:
    if not shader(m):continue
    bs=shader(m)
    for n in m.node_tree.nodes:
        if n.type=='MIX_RGB' and m.name in tints:n.inputs[2].default_value=(*tone(*tints[m.name]),1.)
    # Mirror the dielectric interpretation in the viewer on the temporary
    # reference scene only. Leave the packed map and the master intact.
    if m.get('surface') in ('fine_grained_wood','grey_plaster_02','mossy_stone_wall','rough_wood','seaworn_stone_tiles'):
        graph=m.node_tree
        for edge in list(bs.inputs['Metallic'].links):graph.links.remove(edge)
        bs.inputs['Metallic'].default_value=0.
        if bs.inputs['Base Color'].links:
            rgb=bs.inputs['Base Color'].links[0].from_socket
            planes=graph.nodes.new('ShaderNodeSeparateColor')
            graph.links.new(rgb,planes.inputs[0])
            def term(op,a,b):
                n=graph.nodes.new('ShaderNodeMath');n.operation=op
                for port,value in zip(n.inputs,(a,b)):
                    if isinstance(value,(int,float)):port.default_value=value
                    else:graph.links.new(value,port)
                return n.outputs[0]
            r,g,b=planes.outputs[:3]
            peak=term('MAXIMUM',r,term('MAXIMUM',g,b))
            over=term('MAXIMUM',0.,term('SUBTRACT',peak,.83))
            weight=term('DIVIDE',term('MULTIPLY',over,over),term('MULTIPLY',term('MAXIMUM',.83,peak),term('ADD',.158,over)))
            scale=graph.nodes.new('ShaderNodeVectorMath');scale.operation='SCALE'
            graph.links.new(rgb,scale.inputs[0])
            graph.links.new(term('SUBTRACT',1.,weight),scale.inputs['Scale'])
            graph.links.new(scale.outputs[0],bs.inputs['Base Color'])
    if m.name=='Storm blue ramie':bs.inputs['Base Color'].default_value=(*tone('#34536a'),1.)
    if m.name=='glass':
        bs.inputs['Alpha'].default_value=.183
        bs.inputs['Transmission Weight'].default_value=.685
        bs.inputs['IOR'].default_value=1.495
    if m.name in ['Hair','Eyebrows','Eyelashes']:
        q=m.node_tree.nodes.new('ShaderNodeMixRGB');q.blend_type='MULTIPLY';q.inputs[0].default_value=1.
        q.inputs[2].default_value=(*tone('#806b60' if m.name=='Hair' else '#49362f'),1.)
        link=m.node_tree.links.new
        if bs.inputs['Base Color'].links:
            link(bs.inputs['Base Color'].links[0].from_socket,q.inputs[1])
            link(q.outputs[0],bs.inputs['Base Color'])
    if m.name=='Eyes':bs.inputs['Roughness'].default_value=.167
    if m.name.startswith('Skin'):
        bs.inputs['Subsurface Weight'].default_value=.151
        bs.inputs['Subsurface Scale'].default_value=.00191
    if m.name in ['silk','Storm blue ramie','Oat linen','Charcoal twill']:
        bs.inputs['Sheen Weight'].default_value=.241
    if c['style']=='quay' and m.name in ['slate','cobbles','moss','beam','lightwood','blackwood']:
        # Physical microfilm uses the same exposed-to-sheltered boundary on the bank.
        nodes=m.node_tree.nodes;link=m.node_tree.links.new
        coord=nodes.new('ShaderNodeNewGeometry')
        split=nodes.new('ShaderNodeSeparateXYZ')
        link(coord.outputs['Position'],split.inputs[0])
        rain=nodes.new('ShaderNodeMapRange')
        rain.inputs['From Min'].default_value=-1.841
        rain.inputs['From Max'].default_value=-.72
        rain.inputs['To Min'].default_value=.66*c['weather']['wet']
        rain.inputs['To Max'].default_value=.0
        link(split.outputs[1],rain.inputs[0])
        link(rain.outputs[0],bs.inputs['Coat Weight'])
        bs.inputs['Coat Roughness'].default_value=.143
    if c['style']=='quay' and m.name in ['glow','wick','bar','lampshade']:
        bs.inputs['Emission Strength'].default_value=max(.021,sync['stats']['style']['lights']*(.48 if m.name=='bar' else .964))
    if c['style']=='quay' and m.name in ['paperDusk','paperEmber']:
        l=sync['stats']['style']['lights']
        bs.inputs['Emission Strength'].default_value=.002+.094*l if m.name=='paperDusk' else .007+.328*l
if c['style']=='quay' and c.get('stern',{}).get('mantle') and not sync['gray']:
    # The effective source already includes transmission through the
    # frosted globe. Keep the reservoir, vented lid and cage opaque.
    mark=c['stern']['mantle']
    targets=[ob for ob in s.objects if ob.type=='MESH' and (ob.name==mark or ob.get('worldID')==mark)]
    if len(targets)!=1:raise ValueError(('work lamp mantle',mark,len(targets)))
    globe=targets[0]
    globe.visible_shadow=False
    glass=globe.data.materials[0].copy()
    glass.name='Work globe'
    globe.data.materials[0]=glass
    bs=shader(glass)
    bs.inputs['Roughness'].default_value=.48
    bs.inputs['Emission Color'].default_value=(*tone('#ffcc83'),1.)
    bs.inputs['Emission Strength'].default_value=.042+1.472*sync['stats']['style']['lights']
def plane(name,y,z,width,depth,base,strength,rough):
    bpy.ops.mesh.primitive_plane_add(size=2,location=(0,-z,y))
    obj=bpy.context.object;obj.name=name;obj.scale=(width/2,depth/2,1.)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    m=surface(name,base,rough)
    bs=shader(m);bs.inputs['IOR'].default_value=1.333
    nodes=m.node_tree.nodes;link=m.node_tree.links.new
    tx=nodes.new('ShaderNodeTexNoise');tx.inputs['Scale'].default_value=3.68;tx.inputs['Detail'].default_value=4.17
    bump=nodes.new('ShaderNodeBump');bump.inputs['Distance'].default_value=strength;bump.inputs['Strength'].default_value=.714
    pos=nodes.new('ShaderNodeNewGeometry');vec=nodes.new('ShaderNodeVectorMath');vec.operation='MULTIPLY'
    vec.inputs[1].default_value=(.713,2.672,1.)
    link(pos.outputs[0],vec.inputs[0]);link(vec.outputs[0],tx.inputs[0])
    link(tx.outputs[0],bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])
    obj.data.materials.append(m)
if c['style']=='quay':plane('River',0,7.817,156,9.24,(.018,.061,.051),.0117,.087)
elif c['style']=='rain':
    plane('Wet road',0,11.77,125,22,(.029,.038,.042),.00198,.213)
    plane('Lake',-1.12,-71.92,290,135,(.06,.159,.177),.0091,.104)
if sync['gray']:
    gray=surface('Checker neutral',(.43,.43,.41),.72)
    for ob in s.objects:
        if ob.type=='MESH' and ob.data.materials and ob.data.materials[0].name!='glass':
            ob.data.materials.clear();ob.data.materials.append(gray)
# Vertical field of view, with the exact camera in metres, focus fixed and no lens blur.
p,g,f=sync['cam'];W,H=o['width'],o['height']
data=bpy.data.cameras.new('Aligned camera')
cam=bpy.data.objects.new('Aligned camera',data);s.collection.objects.link(cam)
data.sensor_fit='VERTICAL';data.sensor_height=24.;data.lens=12./tan(math.radians(f)*.5)
data.clip_start=.035;data.clip_end=c.get('far',270)
data.dof.use_dof=False;cam.location=to_b(p);cam.rotation_euler=(to_b(g)-to_b(p)).to_track_quat('-Z','Y').to_euler()
s.camera=cam
def light(i,v):
    ty=v['kind'];power=v['intensity']
    if power<.00001:return
    name='Source '+str(i)
    data=bpy.data.lights.new(name,ty);data.color=v['color']
    ob=bpy.data.objects.new(name,data);s.collection.objects.link(ob)
    pos=to_b(v['position']);ob.location=pos
    if ty=='SUN':
        data.energy=power;data.angle=.021
        ob.rotation_euler=(-pos).to_track_quat('-Z','Y').to_euler()
    else:
        data.energy=power*4*pi
        data.shadow_soft_size=.064
seenSun=False
for i,l in enumerate(sync['lights']):
    if l['kind']=='SUN':
        if seenSun:continue
        seenSun=True
    light(i,l)
world=s.world;world.use_nodes=True
wn=world.node_tree.nodes;bg=wn.get('Background') or wn.new('ShaderNodeBackground')
if not wn.get('World Output'):world.node_tree.links.new(bg.outputs[0],wn.new('ShaderNodeOutputWorld').inputs[0])
# Match viewer hemispheric irradiance using the first two spherical bands.
# Radiance a+b*z integrates to pi*(a+2*b*n.z/3) at a diffuse receiver.
hemi=sync['hemi']
sky=np.array(hemi['sky']);floor=np.array(hemi['ground'])
avg=(sky+floor)*.5*hemi['strength']/pi
coef=(sky-floor)*.75*hemi['strength']/pi
link=world.node_tree.links.new
coord=wn.new('ShaderNodeTexCoord')
normal=wn.new('ShaderNodeSeparateXYZ');link(coord.outputs['Generated'],normal.inputs[0])
skyL=wn.new('ShaderNodeVectorMath');skyL.operation='SCALE'
skyL.inputs[0].default_value=tuple(coef);link(normal.outputs['Z'],skyL.inputs['Scale'])
hemiL=wn.new('ShaderNodeVectorMath');hemiL.operation='ADD';hemiL.inputs[1].default_value=tuple(avg)
link(skyL.outputs[0],hemiL.inputs[0])
envL=wn.new('ShaderNodeVectorMath');envL.operation='SCALE'
envL.inputs['Scale'].default_value=sync['environment']
hdr=next((k for k in J['images'] if k.endswith('.hdr')),None)
if hdr and not sync['gray']:
    env=wn.new('ShaderNodeTexEnvironment')
    env.image=bpy.data.images.load(str(Path(J['runtime'])/'materials'/hdr))
    mp=wn.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value[2]=-.21*2*pi
    link(coord.outputs['Generated'],mp.inputs[0]);link(mp.outputs[0],env.inputs[0]);link(env.outputs[0],envL.inputs[0])
else:
    # Studio environment used for presets without an HDRI.
    envL.inputs[0].default_value=(.65,.65,.65)
mixed=wn.new('ShaderNodeVectorMath');mixed.operation='ADD'
link(hemiL.outputs[0],mixed.inputs[0]);link(envL.outputs[0],mixed.inputs[1])
link(mixed.outputs[0],bg.inputs['Color']);bg.inputs['Strength'].default_value=1.
s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=J['samples']
s.cycles.max_bounces=7;s.cycles.diffuse_bounces=3;s.cycles.glossy_bounces=4
s.cycles.transparent_max_bounces=10
s.cycles.use_denoising=True;s.cycles.denoiser='OPENIMAGEDENOISE'
if hasattr(s.cycles,'denoising_use_gpu'):s.cycles.denoising_use_gpu=False
s.cycles.seed=c['seed']%2147483647
s.cycles.use_adaptive_sampling=True;s.cycles.adaptive_threshold=.015
s.render.resolution_x=W;s.render.resolution_y=H;s.render.resolution_percentage=100
s.render.film_transparent=False
s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGB';s.render.image_settings.color_depth='16'
s.view_settings.view_transform='AgX'
s.view_settings.exposure=math.log2(sync['exposure'])
s.view_settings.gamma=1.
s.render.filepath=str(out/'cycles.png')
bpy.context.view_layer.update()
assert abs(2*atan(12/data.lens)-math.radians(f))<.00001
assert 'FINISHED' in bpy.ops.render.render(write_still=True)
(out/'reference.json').write_text(json.dumps(dict(source='high editable original',pilotPanels=adapted,keeperFit=keeper_report,actorParts=len(actors),pilotBones=len(sync['pilot']),cast=len(sync.get('background',[])),
    hemi=hemi,lights=len(sync['lights']),environment=hdr,transform='AgX, sRGB',linearExposure=sync['exposure'],ev=s.view_settings.exposure,
    lens=data.lens,verticalFov=f,camera=sync['cam'],seed=c['seed'],width=W,height=H,engine='Cycles CPU',samples=s.cycles.samples,denoising=s.cycles.denoiser,
    t=t,hour=hour,proceduralGeometry=len(sync['meshes']),artTextures=len(images),
    differences=['AgX instead of ACES Filmic','path traced GI and opaque solids instead of cached local bounce and CSM',
                 'point power approximates 4π emission','noise water and physical coat reference, no exact WebGL wave/film/varying match',
                 'original editable character mesh evaluated in Blender; web-only secondary motion may differ']),
    ensure_ascii=False,indent=2),encoding='utf8')
