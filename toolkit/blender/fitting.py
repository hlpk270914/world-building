import bpy,json,numpy as np
from pathlib import Path
import sys
job=json.loads(Path(sys.argv[-1]).read_text(encoding='utf-8-sig'))
folder=Path(job['performer'])
bpy.ops.wm.open_mainfile(filepath=str(folder/'keeper.blend'),load_ui=False,use_scripts=False)
s=bpy.context.scene
rig=s.objects['Keeper']
d=json.loads((folder/'motion.json').read_text())
# Cup volume incl liquid, cross-section i.e. outside contour.
def gap(v):
    h=v[:,2]
    r=np.interp(h/.062,[0,.086,.134,.209,.45,.783,.89,.931],[.51,.53,.48,.69,.874,.962,1,.989])*.062
    return np.maximum(np.hypot(v[:,0],v[:,1])-r,np.maximum(h-.05772,-h))
# Both sleeves are evaluated. The two narrow indigo bands are assigned
# to faces of the same cuff as the linen. Find the closed rings before
# the distance pass so a missing band cannot hide behind a good fit.
def bands(mesh):
    indigo={m.index for m in mesh.polygons if mesh.materials[m.material_index].name=='Indigo binding'}
    assert indigo and len(indigo)<len(mesh.polygons),mesh.name
    mates={}
    for f in indigo:
        for edge in mesh.polygons[f].edge_keys:mates.setdefault(edge,[]).append(f)
    links={f:set() for f in indigo}
    for ids in mates.values():
        assert len(ids)<=2
        if len(ids)==2:
            a,b=ids
            links[a].add(b);links[b].add(a)
    groups=[]
    while indigo:
        pending=[indigo.pop()];isle=set(pending)
        while pending:
            f=pending.pop()
            for other in links[f] & indigo:
                indigo.remove(other);isle.add(other);pending.append(other)
        # A ring is a strip with two boundary loops or a closed torus
        # after solidifying. Its Euler characteristic must remain zero.
        edges={e for i in isle for e in mesh.polygons[i].edge_keys}
        verts={v for edge in edges for v in edge}
        assert len(verts)-len(edges)+len(isle)==0 and len(isle)>=64,mesh.name
        groups.append(len(isle))
    return sorted(groups)
def pair(prefix):
    names=sorted(o.name for o in s.objects if o.name==prefix or o.name.startswith(prefix+'.'))
    assert len(names)==2,(prefix,names)
    return names
cuffs=pair('Cuff seam')
braids=pair('Cuff braid')
rings={name:bands(s.objects[name].data) for name in cuffs}
# Two outward strips plus the two inside the turned cuff.
assert all(count==[64]*4 for count in rings.values()),rings
names=cuffs+braids+['Tailored jacket','Face and hands']
rows={n:[] for n in names}
start,end=job['interval']
for i in range(start,end):
 s.frame_set(1+i)
 dg=bpy.context.evaluated_depsgraph_get()
 x,h,z=d['bowl'][i][0]
 for name in names:
    ob=s.objects[name].evaluated_get(dg)
    arr=np.empty(len(ob.data.vertices)*3,dtype=np.float32)
    ob.data.vertices.foreach_get('co',arr)
    pts=arr.reshape(-1,3)-np.array([x,-z,h])
    g=gap(pts);k=g.argmin()
    rows[name].append((round(g[k]*1e3,2),round(i/30,3),list(np.rint(pts[k]*1000).astype(int)),int(sum(g<-.002))))
report={}
for name,values in rows.items():
 v=np.array([a[0] for a in values])
 m=values[np.argmin(v)]
 report[name]=dict(minimumMM=float(m[0]),sampleSeconds=m[1],pointMM=[int(n) for n in m[2]],penetrationFrames=int(sum(v<-2)))
 if name.startswith('Face'):
    a,b=job['held']
    held=v[a-start:b-start]
    report[name]['heldMaxMM']=float(max(held))
    assert min(v)>-2. and max(held)<2.,report[name]
 else:assert min(v)>1.,report[name]
data=dict(cuffBandFaceCounts=rings,method='minimum of maximum signed radial or cap excess, evaluated vertices against revolved profile, including liquid. Proxy, not a triangle intersection proof.',units='mm',firstFrame=start,frames=end-start,fps=s.render.fps,meshes=report)
# During a sit or rise the hand comes quite close to the thigh. A wrist
# constraint alone misses folded fingertips. Test the actual posed surface
# against a fresh trouser BVH, including the return from the teacup.
if 'lap' in job:
 from mathutils.bvhtree import BVHTree
 from mathutils import Vector
 phase=job['lap'];fps=s.render.fps
 first,last=round(phase['sit'][0]*fps),round(phase['rise'][1]*fps)
 lap={k:[] for k in ('l','r')}
 digits=('index','middle','ring','pinky','thumb')
 fingertips={k:{d:[] for d in digits} for k in lap}
 groups=None
 for frame in range(first,last+1):
    s.frame_set(1+frame)
    dg=bpy.context.evaluated_depsgraph_get()
    face=s.objects['Face and hands'].evaluated_get(dg)
    full=np.empty((len(face.data.vertices),3),dtype=np.float32)
    face.data.vertices.foreach_get('co',full.ravel())
    t=frame/fps
    if groups is None:
       # Compute once on the evaluated mesh, not the lower-resolution cage.
       labels={d+'_03_'+k:(k,d) for k in lap for d in digits}
       groups={k:{d:[] for d in digits} for k in lap}
       for v in face.data.vertices:
          if not v.groups:continue
          name=face.vertex_groups[max(v.groups,key=lambda g:g.weight).group].name
          if name in labels:
             k,digit=labels[name];groups[k][digit].append(v.index)
       assert min(len(ids) for hand in groups.values() for ids in hand.values())>200
    for k,vals in lap.items():
       centre=rig.pose.bones['middle_01_'+k].head.copy()
       resting=phase['sit'][1]<=t<=phase['rise'][0] and (k=='r' or not (phase['cup'][0]<t<phase['cup'][1]))
       tree=BVHTree.FromObject(s.objects['leg'+k],dg)
       pts=full[np.sum((full-np.asarray(centre,dtype=np.float32))**2,axis=1)<.117**2]
       assert len(pts)>500
       best=.084
       for pt in pts:
          v=Vector(pt)
          hit,normal,_,dist=tree.find_nearest(v,.055)
          if dist is not None:best=min(best,(v-hit).dot(normal))
       vals.append((best*1000,t,resting))
       if resting:
          for digit,ids in groups[k].items():
             nearest=.084
             for pt in full[ids]:
                v=Vector(pt)
                hit,normal,_,dist=tree.find_nearest(v,.055)
                if dist is not None:nearest=min(nearest,(v-hit).dot(normal))
             fingertips[k][digit].append(nearest*1000)
 data['lap']={'method':'minimum signed separation of posed vertices within 117 mm of middle knuckle to nearest trouser surface within 55 mm. Approximates local contact, not a global collision guarantee.','fps':fps,'first':first,'last':last}
 for k,vals in lap.items():
    worst=min(vals)
    still=[mm for mm,t,resting in vals if resting]
    result=dict(closestMM=round(worst[0],3),atSecond=round(worst[1],4),maxRestGapMM=round(max(still),3),restFrames=len(still),checkedFrames=len(vals))
    # A single point of palm contact can mask four floating fingers.
    result['digits']={d:dict(vertices=len(groups[k][d]),minMM=round(min(mm),4),maxMM=round(max(mm),4),frames=len(mm))for d,mm in fingertips[k].items()}
    result['distance']='minimum signed separation per distal phalanx, vertices assigned by greatest skin weight, all resting frames'
    for digit,probe in result['digits'].items():
       assert probe['frames']==len(still) and probe['minMM']>-.75,(k,digit,probe)
       assert probe['maxMM']<(3.5 if digit in ('thumb','pinky') else 1.5),(k,digit,probe)
    data['lap'][k]=result
    assert worst[0]>-1.5 and max(still)<1.5,result
def fixation():
    from mathutils import Vector as Vec
    from mathutils.geometry import barycentric_transform as bary
    from math import atan2,ceil,floor,degrees,sin
    obj=s.objects['Eyes']
    uv=obj.data.uv_layers.active
    spec=d['attention']
    hz=s.render.fps
    def index(k):
        target=Vec((*spec['pupilUV'][k],0.))
        for tri in obj.data.loop_triangles:
            a,b,c=(uv.data[j].uv.to_3d() for j in tri.loops)
            if abs((c-b).cross(a-b).z)<1.e-8:continue
            w=bary(target,a,b,c,Vec((1.,0.,0.)),Vec((0.,1.,0.)),Vec((0.,0.,1.)))
            if min(w)>=-.00001:return list(zip(tri.vertices,w))
        raise AssertionError('pupil UV outside mesh')
    obj.data.calc_loop_triangles()
    indices={k:index(k) for k in ['l','r']}
    report=[]
    for hint in spec['times']:
        tag=hint['target']
        start=ceil(max(0.,hint['eyes'][1],hint['head'][1])*hz)
        end=floor(min(d['seconds'],hint['eyes'][2],hint['head'][2])*hz)
        values=[]
        for f in range(start,end+1):
            s.frame_set(f+1)
            it=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            x,y,z=d[tag][f][0]
            target=Vec((x,-z,y+(spec['cupRise'] if tag=='bowl' else 0.)))
            for k,pairs in indices.items():
                centre=rig.matrix_world@rig.pose.bones['Look_'+k].head
                pupil=it.matrix_world@sum((it.data.vertices[j].co*c for j,c in pairs),Vec())
                look=pupil-centre
                assert .011<look.length<.017
                want=target-centre
                angle=atan2(want.cross(look).length,want.dot(look))
                values.append((degrees(angle),1000.*sin(angle)*want.length,k,f))
        worst=max(values)
        report.append(dict(target=tag,first=start,last=end,samples=len(values),maxDegrees=worst[0],worstSide=worst[2],
                           at=worst[3],maxMM=max(a[1]for a in values)))
    return dict(fps=hz,includesBlinks=True,trials=report)

def jaw_clearance():
    """Separate the chin from the concealed skin below the neck opening."""
    from mathutils.bvhtree import BVHTree
    def vertices(ob):
        p=np.empty((len(ob.data.vertices),3),dtype=np.float32)
        ob.data.vertices.foreach_get('co',p.reshape(-1))
        return p
    def region(ob,keep):
        ob.data.calc_loop_triangles()
        return [tuple(p.vertices) for p in ob.data.loop_triangles if all(j in keep for j in p.vertices)]
    # ROI is selected only in the undeformed rest space. Retain the same
    # indexed subset through every morph and every pose.
    base=s.objects['Face and hands']
    rig.data.pose_position='REST'
    bpy.context.view_layer.update()
    rest=base.evaluated_get(bpy.context.evaluated_depsgraph_get())
    p=vertices(rest)
    keep=set(np.where((np.abs(p[:,0])<.070)&(p[:,2]<1.465)&(p[:,2]>1.399)&(p[:,1]<-.069))[0])
    triangles=region(rest,keep)
    assert len(triangles)>2000
    rig.data.pose_position='POSE'
    bpy.context.view_layer.update()
    names=['Raised collar','Collar braid']
    results={name:dict(frames=0,peak=0,at=-1)for name in names}
    for i in range(s.frame_start,s.frame_end+1):
        s.frame_set(i)
        graph=bpy.context.evaluated_depsgraph_get()
        skin=base.evaluated_get(graph)
        surf=BVHTree.FromPolygons(vertices(skin),triangles,all_triangles=True)
        for name in names:
            trim=s.objects[name].evaluated_get(graph)
            assert all(abs(a-b)<1.e-6 for a,b in zip(sum(map(list,trim.matrix_world),[]),sum(map(list,skin.matrix_world),[])))
            layer=BVHTree.FromObject(s.objects[name],graph)
            pairs=len(surf.overlap(layer))
            a=results[name]
            if pairs:a['frames']+=1
            if pairs>a['peak']:a['peak']=pairs;a['at']=i-s.frame_start
    return dict(triangles=len(triangles),skinVertices=len(keep),frames=s.frame_end-s.frame_start+1,hz=s.render.fps,intersections=results,
       method='all vertices of each jaw triangle in the rest-space selection: abs X under 70 mm, Z between 1399 and 1465 mm, Y below -69 mm. Evaluated source vs each collar layer. Counts intersecting triangle pairs. Excludes the sewn throat and other garment seams.')

if d.get('attention',{}).get('times'):
 data['fixation']=fixation()
 data['jaw']=jaw_clearance()
(Path(job['output'])/'fitting.json').write_text(json.dumps(data,indent=2),encoding='utf-8')
print('Bowl fitting',data)
if 'fixation' in data:
 assert all(a['maxDegrees']<.65 and a['maxMM']<4. for a in data['fixation']['trials']),data['fixation']
 assert all(a['frames']==0 for a in data['jaw']['intersections'].values()),data['jaw']
