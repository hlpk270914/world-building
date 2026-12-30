"""CPU selected-to-active displacement bake. XY is the grain plane, +Z points out.
A continuous, non-mirrored UV island per face prevents tangent discontinuities.
All dimensions used in the relief recipe are in millimetres."""
import bpy,sys,json,math
import numpy as np
from pathlib import Path
sys.dont_write_bytecode=True
J=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
out=Path(J['output'])
cfg=J['settings']
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.use_auto_save_temporary_files=False
s.render.engine='CYCLES'
s.cycles.device='CPU';s.cycles.samples=2;s.cycles.use_denoising=False
s.render.bake.use_selected_to_active=True
s.render.bake.cage_extrusion=.0028;s.render.bake.max_ray_distance=.0041
s.render.bake.use_clear=True;s.render.bake.margin=16
s.render.bake.normal_space='TANGENT'
s.render.bake.normal_r='POS_X';s.render.bake.normal_g='POS_Y';s.render.bake.normal_b='POS_Z'
W,H=cfg['resolution'];dx,dy=cfg['sizeMM']
seed=cfg['seed']
def saturate(x):return np.clip(x,0,1)
def bell(p,w):return np.exp(-np.square(p/w))
def grid(w,h,vertices=False):
    ox,oy=([-.5,.5],[-.5,.5]) if vertices else ([-.5+.5/w,.5-.5/w],[-.5+.5/h,.5-.5/h])
    return np.meshgrid(dx*np.linspace(*ox,w),dy*np.linspace(*oy,h))
# Press marks are spaced by hand, never by a periodic wave. Generate
# their centres once so the high source and pixel-centred reference share
# the same locations. A shallow lip returns metal towards the edge of a
# blow. Overlapping strikes rework part of the preceding impression.
def impinge(seed):
    rng=np.random.default_rng(seed)
    blows=[]
    for radius,density,depth in [(2.67,.72,.059),(1.49,.58,.047),(.862,.12,.023)]:
        for glint in range(round(dx*dy*density/(math.pi*radius**2))):
            a,b=rng.uniform([-dx/2-radius,-dy/2-radius],[dx/2+radius,dy/2+radius])
            r=radius*rng.uniform(.73,1.27)
            yaw=rng.normal(.28,.671);aspect=rng.uniform(.76,1.227)
            blows.append((a,b,r,math.cos(yaw),math.sin(yaw),aspect,depth*rng.uniform(.56,1.28)))
    return blows
blows=impinge(seed+17)
def stipple(x,y):
    marks=np.zeros_like(x);visit=np.zeros_like(x)
    cols,rows=x[0],y[:,0]
    for a,b,r,c,s,aspect,force in blows:
        l,u=cols.searchsorted([a-1.53*r,a+1.53*r]);h,k=rows.searchsorted([b-1.53*r,b+1.53*r])
        xp=cols[None,l:u]-a;yp=rows[h:k,None]-b
        # Rounded punch, sharpest slope inside the displaced rim.
        q=((c*xp+s*yp)**2+((c*yp-s*xp)*aspect)**2)/(r*r)
        v=saturate(1.-q*.823);w=v*v*(3.-2.*v)
        strike=force*(.178*bell(q-.708,.226)-np.square(saturate(1.-q*1.3)))
        marks[h:k,l:u]=marks[h:k,l:u]*(1.-.612*w)+strike*w
        visit[h:k,l:u]+=w
    return marks/np.sqrt(1.+.203*visit)
def drift(x,y,mm,key):
    rng=np.random.default_rng(seed+key)
    u=(x+dx*.5)/mm;v=(y+dy*.5)/mm
    profile=rng.normal(0.,1.,(int(dy/mm)+2,int(dx/mm)+2))
    a=u.astype(int);b=v.astype(int)
    f=u-a;g=v-b
    f=f*f*(3.-2.*f);g=g*g*(3.-2.*g)
    return (profile[b,a]*(1.-f)+profile[b,a+1]*f)*(1.-g)+(profile[b+1,a]*(1.-f)+profile[b+1,a+1]*f)*g
def field(x,y):
    # Repoussé border, plum branches, stippled hammer and hand polish.
    edge=np.minimum(dx/2-np.abs(x),dy/2-np.abs(y))
    trim=bell(edge-2.02,.606)+.324*bell(edge-3.95,.281)
    vine=-9.2+8.3*np.sin(y*.051+.63)+6.3*np.cos(y*.092-.47)
    cut=bell(x-vine,.693)*saturate((86-np.abs(y))*.52)
    flowers=np.zeros_like(x);outline=np.zeros_like(x)
    for cx,cy,r,angle in cfg['blooms']:
        v=-9.2+8.3*math.sin(cy*.051+.63)+6.3*math.cos(cy*.092-.47)
        rel=(x-v)/((cx-v) if cx!=v else 1.)
        cut=np.maximum(cut,bell((y-cy)-(rel-1)*11.6,.472)*(rel>=0)*(rel<=1))
        px=x-cx;py=y-cy
        phi=np.arctan2(py,px)+angle;dist=np.sqrt(px**2+py**2)
        radius=r*(.817+.183*np.cos(phi*5))
        petal=saturate((radius-dist)*.834)*(.71+.29*np.cos(phi*5))*saturate(dist*.461)
        flowers=np.maximum(flowers,petal+.838*bell(dist,1.194))
        outline=np.maximum(outline,bell(dist-radius,.447)+bell(dist-2.164,.391))
    d=stipple(x,y)
    land=1.-saturate(1.06*trim+.937*flowers+.89*cut+.963*outline)
    plate=.205+.0147*drift(x,y,5.52,73)+.00765*drift(x,y,1.42,84)
    h=plate+.63*trim+.391*cut+1.012*flowers-.125*outline+d*(.27+.73*land)
    return h*saturate(edge*.889),flowers,outline,cut,trim,edge
x,y=grid(W+1,H+1,True)
z,*_=field(x,y)
def target(name,verts,faces,uv=None):
    m=bpy.data.meshes.new(name)
    m.from_pydata(verts,[],faces);m.update()
    if uv is not None:
        layer=m.uv_layers.new(name='UVMap')
        for i,a in enumerate(m.loops):layer.data[i].uv=uv[a.vertex_index]
    o=bpy.data.objects.new(name,m);s.collection.objects.link(o)
    return o
i=np.arange((W+1)*(H+1)).reshape(H+1,W+1)[:-1,:-1].reshape(-1)
idx=np.stack((i,i+1,i+W+2,i,i+W+2,i+W+1),1).reshape(-1,3)
verts=np.stack((x,y,z),-1).reshape(-1,3)*.001
hi=target('Chased source',verts.tolist(),idx.tolist(),np.stack((x/dx+.5,y/dy+.5),-1).reshape(-1,2))
for p in hi.data.polygons:p.use_smooth=True
lo=target('Plate proxy',[(a*dx*.001,b*dy*.001,0) for a,b in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]],[(0,1,2),(0,2,3)],[(0,0),(1,0),(1,1),(0,1)])
def image(name,srgb=False):
    im=bpy.data.images.new(name,width=W,height=H,alpha=False,float_buffer=False)
    im.colorspace_settings.name='sRGB' if srgb else 'Non-Color'
    im.filepath_raw=str(out/(name+'.png'));im.file_format='PNG'
    return im
def material(o,name):
    m=bpy.data.materials.new(name);m.use_nodes=True;o.data.materials.append(m)
    return m
src=material(hi,'Repoussé')
m=material(lo,'Copper relief')
ns=m.node_tree.nodes
bake=ns.new('ShaderNodeTexImage')
normal=image('normal');bake.image=normal;ns.active=bake
hi.select_set(True);lo.select_set(True);bpy.context.view_layer.objects.active=lo
assert 'FINISHED' in bpy.ops.object.bake(type='NORMAL')
normal.save()
baked=np.empty(H*W*4,dtype=np.float32);normal.pixels.foreach_get(baked)
n=baked.reshape(H,W,4)[:,:,:3]*2-1
x,y=grid(W,H)
fieldZ,mask,incision,twig,border,edge=field(x,y)
# An independent derivative check rejects penetration, green flip and tangent handedness errors.
b,a=np.gradient(fieldZ,dy/H,dx/W)
ref=np.stack((-a,-b,np.ones_like(a)),-1);ref=ref/np.linalg.norm(ref,axis=-1,keepdims=True)
dots=(n*ref).sum(-1)
miss=int((n[:,:,2]<.12).sum())
corr=[np.corrcoef(n[:,:,k].ravel(),ref[:,:,k].ravel())[0,1] for k in [0,1]]
print('Ray misses',miss,'normal correlation',corr,'min/p01',dots.min(),np.percentile(dots,1))
assert not miss and min(corr)>.88 and np.percentile(dots,1)>.91
# Hemisphere horizons on the actual displaced surface. No lighting in the sRGB base colour.
pad=np.pad(fieldZ,32,mode='edge')
occluded=np.zeros_like(fieldZ)
for angle in np.arange(16)*math.pi/8:
    horizon=np.zeros_like(fieldZ)
    for radius in (1,2,4,8,16,32):
        u=round(radius*math.cos(angle));v=round(radius*math.sin(angle))
        rise=pad[32+v:32+v+H,32+u:32+u+W]-fieldZ
        horizon=np.maximum(horizon,rise/math.hypot(u*dx/W,v*dy/H))
    occluded+=horizon/np.sqrt(1+horizon**2)/16
ao=saturate(1-occluded*.84)
rand=np.random.default_rng(seed)
weather=.235*drift(x,y,12.7,55)+.147*drift(x,y,3.58,77)
smear=saturate(.449+weather+.082*drift(x,y*.751,1.38,78))
grain=rand.normal(0,.031,size=x.shape)
polish=saturate(mask+border*.741+twig*.81+bell(x+2.83*weather,17)*bell(y-9.31,67)*.263+bell(edge,1.11))
oxide=saturate(.193+.326*smear+.68*incision+occluded*.634+grain*.891-polish*.619)
copper=np.array([.707,.459,.182])+polish[...,None]*np.array([.236,.282,.239])
colour=saturate(copper*(1-oxide[...,None])+np.array([.189,.353,.274])*oxide[...,None]+grain[...,None])
rough=saturate(.413+.089*smear+grain-.261*polish+.292*oxide)
metal=saturate(.971-.849*oxide)
def save(name,vals,srgb=False):
    im=image(name,srgb)
    arr=np.ones((H,W,4),dtype=np.float32)
    arr[:,:,:3]=vals[...,None] if vals.ndim==2 else vals
    im.pixels.foreach_set(arr.reshape(-1));im.update();im.save()
    return im
for k,channel in [('occlusion',ao),('roughness',rough),('metal',metal),('mask',polish),('relief',fieldZ/2)]:
    save(k,channel)
diff=save('base',colour,True)
orm=save('orm',np.stack((ao,rough,metal),-1))
def plug(mat,applyNormal):
    nodes=mat.node_tree.nodes;link=mat.node_tree.links.new
    bs=nodes.get('Principled BSDF')
    def tex(img,x,y):
        t=nodes.new('ShaderNodeTexImage');t.image=img;t.location=(x,y);t.extension='EXTEND'
        return t.outputs[0]
    link(tex(diff,-738,448),bs.inputs['Base Color'])
    sep=nodes.new('ShaderNodeSeparateColor');sep.location=(-471,130)
    link(tex(orm,-823,115),sep.inputs[0]);link(sep.outputs[1],bs.inputs['Roughness']);link(sep.outputs[2],bs.inputs['Metallic'])
    if applyNormal:
        output=bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
        output.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
        ao_n=nodes.new('ShaderNodeGroup');ao_n.node_tree=output;ao_n.location=(-208,300)
        link(sep.outputs[0],ao_n.inputs[0])
        nm=nodes.new('ShaderNodeNormalMap');nm.uv_map='UVMap';nm.location=(-382,-338)
        link(tex(normal,-783,-345),nm.inputs[1]);link(nm.outputs[0],bs.inputs['Normal'])
ns.remove(bake);plug(src,False);plug(m,True)
for im in [normal,diff,orm]:im.pack();im.filepath_raw='//relief/'+im.name+'.png'
for im in list(bpy.data.images):
    if not im.users and im.name not in {'Render Result','Viewer Node'}:bpy.data.images.remove(im)
lo.hide_render=True;lo.hide_set(True)
import runpy
runpy.run_path(str(Path(__file__).with_name('portable.py')))['save'](out/'metal.blend',True)
(out/'projection.json').write_text(json.dumps(dict(software=bpy.app.version_string,device=s.cycles.device,
    source=len(idx),target=2,projection='selected to active / +Z / Cycles normal',maxDistance=.0041,extrusion=.0028,uv='single non-mirrored, fixed diagonal, clamp to edge, no atlas neighbours',
    tangent='MikkTSpace +Y',miss=miss,correlation=corr,p01=float(np.percentile(dots,1)),
    channels='R occlusion from 16 directions × 6 distances, G roughness, B metallic; base unlit sRGB, mask polish',
    minmaxMM=[float(z.min()),float(z.max())],recipe=cfg),ensure_ascii=False,indent=2),encoding='utf8')
