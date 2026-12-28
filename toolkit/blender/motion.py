"""An articulated, metre-based gait. Footfalls and grip constraints are solved in
armature space and sampled into a separate action. No runtime constraints or drivers.
Called by keeper.py with a clean studio rig and a project-owned choreography file.
"""
from collections import defaultdict
plan=json.loads(Path(job.get('choreography',Path(__file__).parent.parent/'presets'/'keeper.json')).read_text(encoding='utf-8-sig'))
FPS=plan['fps'];N=round(plan['seconds']*FPS)
scene.frame_end=N+1;scene.render.fps=FPS
I=Quaternion((1,0,0,0))
def Q(a,angle):return Quaternion(a,angle)
def zrot(yaw):return Q((0,0,1),yaw)
def pitch(q):return Q((1,0,0),q)
def lim(x):return min(1.,max(0.,x))
def mix(a,b,k):return a+(b-a)*k
def smooth(k):return k*k*(3.-2.*k)
def s(t,a,b):return smooth(lim((t-a)/(b-a)))
def arch(t,a,b,c,d):return s(t,a,b)-s(t,c,d)
def place(point,h=0):return V((point[0],-point[1],h))
def gl(p):return [round(i,6) for i in [p.x,p.z,-p.y]]
def perpendicular(a,b):return (b-a*b.dot(a)).normalized()
def basis(fwd,side):
    a=fwd.normalized();b=perpendicular(a,side)
    return Matrix((a,b,a.cross(b))).transposed().to_quaternion()
# The actor moves along the path, without straight interpolation of the support foot.
start=place(plan['start']);end=place(plan['end']);seat=place(plan['seat'])
chair=end+V((0,-.044,0))
sole=-probe['Shoes'][2][0];ankle=head('foot_r').z+sole
P=pi/2
sign={'l':1,'r':-1}
footsteps=[]
def contact(a,b,k,p,angle,side=None,amount=.056):
    stance=.114 if side is None else side
    x=sign[k]
    position=p+zrot(angle)@V((x*stance,-.006,ankle))
    footsteps.append((a,b,k,position,angle,amount))
for k in sign:contact(-2,-1,k,start,P)
def stride(p,q,angle,times):
    a,b,n=times;dt=(b-a)/n
    # n-1 strides separated by a step length. Last step closes the stance.
    for i in range(n):
        u=min(1,(i+1)/(n-1))
        contact(a+i*dt+.017,a+(i+1)*dt,'l' if i%2==0 else 'r',p.lerp(q,u),angle,amount=.067)
stride(start,end,P,plan['stride'])
contact(8.22,8.68,'r',end+V((-.014,-.062,0)),.53)
contact(8.7,9.13,'l',chair,.04,.128)
contact(9.15,9.55,'r',chair,-.05,.126)
contact(25.05,25.47,'l',end,.85)
contact(25.5,25.96,'r',end,P)
contact(25.99,26.39,'l',end,P)
contact(28.04,28.46,'l',end+V((-.03,.024,0)),2.89)
contact(28.5,28.98,'r',end,4.32)
contact(29.,29.4,'l',end,P*3)
stride(end,start,P*3,plan['returnStride'])
contact(34.44,34.87,'r',start,3.36)
contact(34.89,35.3,'l',start,2.21)
contact(35.33,35.74,'r',start,P)
contact(35.75,36.15,'l',start,P)
# Roll the actual shoe profile. In sagittal section, the bottom envelope
# gives the ankle height for a pitch. The integral of its signed height
# gives forward translation with zero tangential velocity at the pivot.
# These are real mesh offsets, not a radius borrowed from a dummy foot.
outsole=scene.objects['Shoes']
profiles={}
scale=2000;zero=450
for side in sign:
    centre=head('foot_'+side)
    section={(round(v.co.y-centre.y,7),round(v.co.z-centre.z,7)) for v in outsole.data.vertices if v.co.x*sign[side]>0 and v.co.z<.004}
    z=[min(y*sin((j-zero)/scale)+h*cos((j-zero)/scale) for y,h in section) for j in range(1351)]
    integral=[0.]
    for a,b in zip(z,z[1:]):integral.append(integral[-1]+(a+b)/(2*scale))
    profiles[side]=[(u-integral[zero],-h)for u,h in zip(integral,z)]
def contact_pose(k,p,y,angle=0.,clearance=0.):
    phase=zero+scale*angle
    j=int(phase)
    assert 0<=j<len(profiles[k])-1
    c=phase-j
    a,b=profiles[k][j:j+2]
    forward=mix(a[0],b[0],c)
    level=mix(a[1],b[1],c)-ankle
    position=p+zrot(y)@V((0,forward,level+clearance))
    return position,zrot(y)@pitch(angle),clearance,angle
def shoe(k,t):
    last=None
    for a,b,which,p,y,h in footsteps:
        if k!=which:continue
        if t>=b:
            last=(p,y,b,h)
            continue
        push=1. if h>.062 else .294
        a0,y0,hit,stretch=last
        if t<a:
            if t>=a-.144:
                return contact_pose(k,a0,y0,.182*push*s(t,a-.144,a))
            break
        f=lim((t-a)/(b-a))
        # Heel rising into the swing, then the toe clears the ground and
        # the heel touches first, before the rest of the sole settles.
        angle=push*(.182+.189*s(f,0,.268)-.551*s(f,.268,.816)+.045*s(f,.816,1))
        lift=(.0436 if h>.062 else .038)*sin(pi*f)**1.28
        return contact_pose(k,a0.lerp(p,smooth(f)),mix(y0,y,smooth(f)),angle,lift)
    a0,y0,hit,stretch=last
    angle=-.135*(1. if stretch>.062 else .294)*(1.-s(t,hit,hit+.097))
    return contact_pose(k,a0,y0,angle)
def track(t):
    def avg(q):
        a,b=(shoe(k,q)[0] for k in sign)
        return (a+b)*.5
    # Smooth the centre of mass, preserving foot anchors.
    mid=sum((avg(t+x*.072) for x in range(-4,5)),V())/9
    mid.z=0.
    yaw=P*(1-s(t,8.11,9.26)+s(t,24.94,26.36)+2*s(t,28.02,29.42)-2*s(t,34.41,36.06))
    sitting=s(t,*plan['sit'])-s(t,*plan['rise'])
    walk=arch(t,1.65,2.14,6.,6.53)+arch(t,29.38,29.93,33.74,34.29)
    phase=pi*((t-1.68 if t<20 else t-29.44)/.48)
    mid=mid.lerp(seat,sitting)
    mid+=zrot(yaw)@V((-.027*walk*sin(phase-.096),.016*(1-sitting)-.014*walk,0))
    return mid,yaw,sitting,walk,phase
P0=head('pelvis')
rest={k:b.matrix_local.to_quaternion() for k,b in bones.items()}
parent={k:b.parent.name if b.parent else None for k,b in bones.items()}
heads={k:head(k) for k in bones.keys()}
offset={k:tail(k)-heads[k] for k in bones.keys()}
length={k:v.length for k,v in offset.items()}
# Per-side rest tangents for a seated hand. First number gives lateral
# spread. The other three are downward slopes, fitted at the three bones
# to the evaluated trouser surface at 19.2 s. Recheck with fitting.py
# after changing either the last, the seat, the figure or the cloth cut.
resting_digits={"l":{"index":[-0.12,0.377274,0.592919,0.702024],
           "middle":[-0.031,0.351196,0.562884,0.709892],
           "ring":[0.065,0.403003,0.584805,0.687447],
           "pinky":[0.097,0.710872,1.169376,1.589646],
           "thumb":[-0.337,0.383097,0.505066,0.582321]},
      "r":{"index":[-0.12,0.323067,0.493484,0.568239],
           "middle":[-0.031,0.327108,0.518488,0.647581],
           "ring":[0.065,0.451899,0.676691,0.815115],
           "pinky":[0.097,0.710088,1.167418,1.586026],
           "thumb":[-0.337,0.330955,0.415925,0.465903]}}
def ik(a,b,origin,goal,hint):
    h=goal-origin
    d=max(.001,min(h.length,length[a]+length[b]-.0003))
    u=h.normalized();bend=perpendicular(u,hint)
    px=(length[a]**2-length[b]**2+d*d)/(2*d)
    pos=origin+u*px+bend*sqrt(max(.000001,length[a]**2-px*px))
    vec1=pos-origin;vec2=origin+u*d-pos
    return pos,vec1,vec2
def target_orientation(k,d,basis_q):
    return (basis_q@offset[k]).rotation_difference(d)@basis_q
def reach(k,t,flex,hold):
    sg=sign[k];w=heads['hand_'+k];m=heads['middle_01_'+k]
    normal=(m-w).normalized()
    lateral=perpendicular(normal,heads['index_01_'+k]-heads['pinky_01_'+k])
    palm=normal.cross(lateral)
    if sg*palm.x>0:palm=-palm
    target=basis(V((sg*.048,-.959,-.282)),V((-sg,0,.02)))@basis(normal,lateral).inverted()
    rest_fwd=V((sg*.065,-.22-flex*.42,-.94))
    neutral=basis(rest_fwd,V((0,-1,.28)))@basis(normal,lateral).inverted()
    def orient(fwd,down):
        axis=down.cross(fwd)*normal.cross(lateral).dot(palm)
        return basis(fwd,axis)@basis(normal,lateral).inverted()
    lap=orient(V((sg*.044,-.986,-.226)),V((.028*sg,0,-1)))
    neutral=neutral.slerp(lap,flex)
    if k=='l':
        palm_in=orient(V((.012,-.994,-.121)),V((-.992,-.024,-.083)))
        neutral=neutral.slerp(palm_in,reach_tea(t))
    return neutral.slerp(target,hold),m-w-target.inverted()@V((0,-0.0205,0.028)),lateral,palm
dock=place(plan['lamp']['dock'],plan['height']+plan['lamp']['top'])
table=place(plan['lamp']['table'],dock.z)
tea=plan['tea']
def reach_tea(t):return arch(t,*tea['reach'],*tea['release'])
bowl_rest=place([tea['at'][0],tea['at'][2]],tea['at'][1])
bowl_samples=[]
samples=[];foot_phase=[];targets=[];curves=defaultdict(list);lastQ={}
def animate(k,field,v):
    if field=='rotation_quaternion':
        v.normalize()
        if k in lastQ and lastQ[k].dot(v)<0:v.negate()
        lastQ[k]=v.copy()
    for i,x in enumerate(v):curves[(k,field,i)].append(x)
flexion=defaultdict(list)
# Locate each pupil in the actual texture island. Solve a sub-triangle
# position in UV space. Evaluate all four authored saccades before adding
# a rigid vergence correction. This keeps the glTF and master aligned.
from mathutils.geometry import barycentric_transform
attention=plan.get('attention',{})
points=attention.get('pupilUV',{'l':[.292061,.290020],'r':[.707834,.702060]})
def morph_channels(ob):
    anim=ob.data.shape_keys.animation_data
    return {c.data_path:c for c in anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves}
def locate_eye(k):
    src=eyes.data
    src.calc_loop_triangles()
    uv=src.uv_layers.active
    p=V((*points[k],0.))
    for tri in src.loop_triangles:
        x,y,z=(uv.data[j].uv.to_3d() for j in tri.loops)
        if abs((x-z).cross(y-z).z)<.0000001:continue
        weights=barycentric_transform(p,x,y,z,V((1.,0.,0.)),V((0.,1.,0.)),V((0.,0.,1.)))
        if min(weights)<-.00002:continue
        assert src.vertices[tri.vertices[0]].co.x*sign[k]>0
        morph=src.shape_keys
        origin=heads['Look_'+k]
        def at(key):
            return sum((key.data[i].co*w for i,w in zip(tri.vertices,weights)),V())-origin
        ref=at(morph.reference_key)
        fc=morph_channels(eyes)
        jig=[(at(q)-ref,fc[q.path_from_id('value')]) for q in morph.key_blocks if q!=morph.reference_key]
        def ray(t):
            return sum((a*f.evaluate(t*FPS+1) for a,f in jig),ref.copy()).normalized()
        return ray
    raise ValueError('Pupil centre outside iris UV')
iris={k:locate_eye(k) for k in sign}
lids=[]
def follow(t):
    best=(0.,0.,None)
    for a in attention.get('times',[]):
        # Allow an anticipation before the first frame across the loop.
        for h in (t,t-N/FPS):
            neck=arch(h,*a['head'])
            eyes=arch(h,*a['eyes'])
            if neck+eyes>sum(best[:2]):best=(neck,eyes,a['target'])
    return best
def near_angles(v):
    return math.atan2(v.x,-v.y),math.atan2(-v.z,math.hypot(v.x,v.y))
def look(t,origin,delta,facing,gaze,nod,torso,lantern,bowl):
    weight,track,what=follow(t)
    target=bowl+V((0.,0.,attention.get('cupRise',.052))) if what=='bowl' else lantern
    # The neck straightens as the shoulders settle and the mandible comes
    # over the collar. Share the lift along the neck chain. Solve the eyes
    # against the new centres, not the unbent head position.
    tea=what=='bowl'
    clear=weight*(.0129 if tea else .0063)
    extra=V((0.,0.,clear))
    neck=origin['neck_01']+extra
    origin['neck_01']+=extra*.339
    animate('neck_01','location',rest['neck_01'].inverted()@delta['spine_03'].inverted()@(extra*.339))
    flexion['collar'].append((.942 if tea else .704)*weight)
    mid=(heads['Look_l']+heads['Look_r'])*.5
    def joints(a,b):
        q=facing@zrot(.479*a)@pitch(.584*b+torso*.372)
        h=facing@zrot(a)@pitch(b)
        return q,h,neck+q@(heads['head']-heads['neck_01'])
    # Let the shoulders lead a little. The head does most of the turn.
    # Re-evaluate the finite working distance after moving the neck.
    yaw,angle=gaze,nod
    if weight>0:
        for i in range(6):
            q,h,p=joints(yaw,angle)
            aim=facing.inverted()@(target-p-h@(mid-heads['head']))
            a,b=near_angles(aim)
            a=max(-attention['yawLimit'],min(attention['yawLimit'],attention['lateral']*a))
            b=max(-.3,min(attention['pitchLimit'],attention['vertical']*b))
            yaw=mix(yaw,a,.64)
            angle=mix(angle,b,.64)
    yaw=mix(gaze,yaw+.009*sin(t*3.77),weight)
    angle=mix(nod,angle+.006*sin(3.141593*t+.836),weight)
    q,h,p=joints(yaw,angle)
    delta['neck_01']=q;delta['head']=h;origin['head']=p
    animate('head','location',rest['head'].inverted()@q.inverted()@(extra*.661))
    for k in sign:
        name='Look_'+k
        axis=iris[k](t)
        neutral=iris[k](0.)
        # At rest the two visual axes share elevation, with a small toe-in.
        centre=(iris['l'](0.)+iris['r'](0.)).normalized()
        # Between close fixations, relax the convergence onto the bank.
        # During the turn let the eyes find the low seat before the shoulders.
        next_step=arch(t,8.116,8.506,9.489,10.016)
        distance=mix(.0087,attention.get('vergence',.041),max(track,next_step))
        common=zrot(-distance*sign[k]-.213*next_step)@pitch(.157*next_step)@centre
        idle=neutral.rotation_difference(common)@axis
        pivot=p+h@(heads[name]-heads['head'])
        ray=h.inverted()@(target-pivot).normalized()
        desired=idle.lerp(ray,track).normalized()
        a,b=near_angles(desired)
        a=max(-.56,min(.56,a))
        b=max(-.33,min(.54,b))
        aimed=zrot(a)@pitch(b)@V((0.,-1.,0.))
        delta[name]=h@axis.rotation_difference(aimed)
        if k=='l':lids.append([0.,0.])
        lids[-1][int(k=='r')]=min(.334,max(0.,b-.145)*.857)
def follow_lid(ob):
    fcurves=morph_channels(ob)
    for i,side in enumerate(('left','right')):
        key=ob.data.shape_keys.key_blocks['eye-'+side+'-closure']
        c=fcurves[key.path_from_id('value')]
        values=[max(a[i],float(c.evaluate(j+1.))) for j,a in enumerate(lids)]
        c.keyframe_points.clear()
        c.keyframe_points.add(len(values))
        c.keyframe_points.foreach_set('co',[x for j,v in enumerate(values) for x in (j+1.,v)])
        for p in c.keyframe_points:p.interpolation='LINEAR'
        c.update()
def pose(t):
    centre,yaw,sitting,walking,phase=track(t)
    facing=zrot(yaw)
    ankles={k:shoe(k,t) for k in sign}
    hip=P0.copy()+V((0,0,sole-.007))
    hip.z-=walking*.009*cos(phase*2)
    hip.z=mix(hip.z,plan['sittingHip'],sitting)
    hipYaw=zrot(.049*walking*cos(phase-.064))
    for k,(foot,rotation,lift,angle) in ankles.items():
        a='thigh_'+k;b='calf_'+k
        # The pelvis rotates relative to the path even when both feet are
        # fixed. Allow 4.8 mm of knee reserve for stone dressing and subframes.
        local=hipYaw@(heads[a]-P0)
        d=facing.inverted()@(foot-centre)-local-hip
        maxheight=foot.z+sqrt(max(0.,(length[a]+length[b]-.0048)**2-d.x*d.x-d.y*d.y))-local.z
        hip.z=min(hip.z,maxheight)
    rootPos=centre+heads['Root']-facing@heads['Root']
    pelvis=centre+facing@hip
    turns=arch(t,.02,.65,1.24,1.76)+arch(t,6.45,7.61,8.02,8.57)+arch(t,26.15,26.94,27.87,28.24)+arch(t,35.65,36.92,37.6,38.18)
    bow=arch(t,9.21,10.2,10.66,11.7)+arch(t,22.91,23.71,24.16,25.19)
    breath=sin(t*2*pi/4)
    torsoPitch=.021+(.096+.016*sin(phase*2.-.58))*walking+.124*turns+.34*bow+.041*sitting+.008*breath
    twist=-.087*walking*cos(phase-.21)+.043*turns+.024*sitting*sin(t*1.33)
    delta={'Root':facing,'pelvis':facing@hipYaw}
    origin={'Root':heads['Root']+rootPos,'pelvis':pelvis}
    def bind(k,q):
        par=parent[k]
        if k not in origin:origin[k]=origin[par]+delta[par]@(heads[k]-heads[par])
        delta[k]=q
        return origin[k]
    for i,k in enumerate(['spine_01','spine_02','spine_03']):
        f=(i+1)/3;bind(k,facing@zrot(twist*f)@pitch(torsoPitch*f))
    lookRight=arch(t,11.24,13.2,15.,17.45)
    lookLeft=arch(t,16.,19.3,20.6,23.75)
    gaze=-.23*turns+.29*lookRight-.388*lookLeft+.032*sin(t*pi*.55)-.15*arch(t,3.15,4.04,5.74,6.3)-.4*arch(t,7.88,8.48,9.07,9.67)
    nod=.23*turns+.09*bow+(.096+.06*arch(t,1.88,2.41,3.53,4.11)+.018*cos(phase*2+.349))*walking+.019*breath+.05*sitting+.239*reach_tea(t)-.081*lookLeft
    bind('neck_01',facing@zrot(gaze*.48)@pitch(nod*.65+torsoPitch*.42))
    bind('head',facing@zrot(gaze)@pitch(nod))
    for k,(foot,orientation,lift,angle) in ankles.items():
        a='thigh_'+k;b='calf_'+k;c='foot_'+k
        thigh=bind(a,facing)
        joint,h1,h2=ik(a,b,thigh,foot,facing@V((sign[k]*(.032+sitting*.13),-1,0)))
        delta[a]=target_orientation(a,h1,facing)
        bind(b,target_orientation(b,h2,facing));bind(c,orientation)
        flexion['Knee '+k].append(smooth(lim((h1.angle(h2)-.084)/1.632)))
        bind('ball_'+k,orientation)
    loop=t-N/FPS if t>N/FPS-1. else t
    hold=arch(loop,-.081,.413,8.16,8.802)+arch(t,26.08,26.58,37.75,38.4)
    grasp=arch(t,.42,.66,7.84,8.14)+arch(t,26.67,26.94,37.37,37.66)
    carry=arch(t,*plan['pickup'],*plan['place'])+arch(t,*plan['returnPickup'],*plan['returnPlace'])
    lamp=table if 4.<t<32. else dock
    for k in sign:
        sg=sign[k];cl='clavicle_'+k;a='upperarm_'+k;b='lowerarm_'+k;c='hand_'+k
        holdK=hold if k=='r' else 0.;curl=grasp if k=='r' else 0.
        lift=holdK*(.068+.02*carry)
        bind(cl,delta['spine_03']@Q((0,1,0),-sg*lift))
        shoulder=bind(a,facing)
        wristQ,grip,lateral,palm=reach(k,t,sitting,holdK)
        wrap=pitch(-.49*holdK)
        wristQ=facing@wrap@wristQ
        # The free elbow counter-swings against the advancing leg.
        # Preserve hand and lamp contact constraints on the loaded side.
        advance=sg*walking*cos(phase-.272)
        wrist=shoulder+facing@V((sg*(.09-.031*walking),-.061-.149*advance+.016*walking,
                                         -.432+.024*advance*advance+.019*max(.0,advance)))
        if k=='l':
            wristQ=facing@pitch(-.312*advance+.124*walking)@zrot(-.28*walking)@facing.inverted()@wristQ
        wrist=wrist.lerp(pelvis+facing@V((sg*.145,-.17,.10384+sg*.00093)),sitting)
        wrist.z+=.053*sin(pi*sitting)*sitting
        if k=='l':
            tea_reach=reach_tea(t)
            tea_lift=arch(t,*tea['raise'],*tea['land'])
            cup_position=bowl_rest.lerp(place([.061,-.059],.974),tea_lift)
            cup_position.z+=.036*sin(pi*tea_lift)
            axis=V((.034,-.0897,.009)).normalized()
            offsetPalm=V((.08446,-.0157,.051))
            # Turn about the vessel centre. Rotate the five finger targets
            # together or the thumb will clip the rim as the hand tilts.
            around=zrot(.472*tea_reach-.707*tea_lift)
            wristQ=around@pitch(-.402*tea_lift)@wristQ
            offsetPalm=around@(offsetPalm+V((.0018*tea_lift,0,0)))
            cup_target=cup_position+offsetPalm-wristQ@(heads['middle_01_l']-heads['hand_l'])
            wrist=wrist.lerp(cup_target,smooth(lim(tea_reach*1.36)))
            # Approach from above with the palm already open. Lower onto the rim
            # only after the thumb has passed the far side of the china.
            arch_in=sin(pi*tea_reach)
            # Leave vertical clearance during the fast reach, including
            # interpolated frames halfway between the authored samples.
            wrist.z+=(.142+.008*arch(t,11.704,11.848,12.067,12.266)+.008*arch(t,16.629,16.845,17.017,17.114))*arch_in
            wrist.x+=.039*arch_in
            curl=arch(t,12.218,12.59,16.27,16.713)*.71
        cargo=shoulder+facing@V((-.218,-.294+.035*walking*sin(phase),-.226+.033*walking*cos(phase)+.009*breath))
        # Lift first, translate second. Land vertically on the support.
        ramp=lim(carry*1.84)
        lateralTravel=s(t,.89,1.5)-s(t,6.62,7.42)+s(t,27.33,27.99)-s(t,35.77,36.88)
        free=arch(loop,-.093,.632,7.982,8.861)+arch(t,26.019,26.883,37.558,38.334)
        if k=='r':
            goal=lamp.lerp(cargo,lateralTravel)
            goal.z=mix(lamp.z,cargo.z,carry)+.065*sin(pi*carry)
            # The lantern must stay above the table until it clears the rim.
            rim=arch(t,.66,.938,2.42,2.95)+arch(t,5.65,6.19,7.44,7.84)+arch(t,26.94,27.34,28.6,29.04)+arch(t,35.13,35.67,36.97,37.37)
            goal.z=mix(goal.z,max(goal.z,lamp.z+.075),rim)
            # Sweep over the finial. The loaded wrist and finger targets share
            # a rotation about the handle. Avoid dropping the elbow late.
            raised=goal-wristQ@grip
            above=mix(wrist.z,raised.z,free)
            wrist=wrist.lerp(raised,free**1.314)
            wrist.z=above+.158*sin(pi*free)
        joint,h1,h2=ik(a,b,shoulder,wrist,facing@V((sg*(.38-.196*walking),.64,-.88)))
        delta[a]=target_orientation(a,h1,facing)
        bind(b,target_orientation(b,h2,facing))
        flexion['Elbow '+k].append(smooth(lim((h1.angle(h2)-.246)/1.721)))
        if k=='r':
            # Share a fast change of heading with the unloaded wrist.
            # Fade out the correction before the fingers embrace the bar.
            axis=wristQ@(heads['middle_01_r']-heads[c])
            error=axis.angle(h2)
            # The seated solution has its own ten cloth constraints.
            weight=(1.-s(free,.623,.924))*s(error,.36,.758)*(1.-s(sitting,0.,.31))
            if weight>0:
                amount=weight*(1.-.36/error)
                wristQ=I.slerp(axis.rotation_difference(h2),amount)@wristQ
        hand=bind(c,wristQ)
        if k=='l':
            touch=hand+wristQ@(heads['middle_01_l']-heads['hand_l'])-offsetPalm
            diff=(cup_position-touch).length if tea_reach>.999 else None
            bowl_samples.append([gl(cup_position),round(tea_lift,6),round(diff,6) if diff is not None else None])
        if k=='r':
            pos=hand+wristQ@grip
            expected=goal if .66<=t<=7.84 or 26.94<=t<=37.37 else lamp
            if .66<=t<=7.84 or 26.94<=t<=37.37:lamp=pos
            gap=(expected-pos).length if curl>.985 else None
            targets.append((gl(lamp),round(yaw,6),round(curl,5),round(gap,5) if gap is not None else None))
        for digit,base in [('index',.88),('middle',1.),('ring',1.04),('pinky',1.08),('thumb',.58)]:
            amount=mix((.244-.061*sitting-.111*walking*(1.-holdK))*base+.035*abs(sin(2.2*t))*(.3+.7*walking),base,curl)
            # An unloaded hand curls gently, with progressively more
            # flexion toward the small finger. Fade before sitting or grasping.
            relaxed=(1.-smooth(lim(3.9*sitting)))*(1.-smooth(lim(3.1*holdK))) if k=='r' else 1.-smooth(lim(3.9*sitting))
            extra={'index':.009,'middle':.031,'ring':.074,'pinky':.098,'thumb':.007}[digit]
            amount+=relaxed*base*(extra+walking*(.121+.016*cos(phase-.63)))
            for i in range(1,4):
                name=digit+'_0'+str(i)+'_'+k
                d=offset[name].normalized()
                axis=lateral
                if digit=='thumb':
                    axis=d.cross(-palm*.35-offset['index_01_'+k].normalized()*.12+V((.0,.1,-1))).normalized()
                    ang=[.73,.6,.4][i-1]
                else:
                    if axis.cross(d).dot(palm)<0:axis=-axis
                    ang=[.94,1.33,.89][i-1]
                ordinary=delta[parent[name]]@Q(axis,ang*amount)
                if i==1:origin[name]=hand+wristQ@(heads[name]-heads[c])
                else:origin[name]=origin[parent[name]]+delta[parent[name]]@(heads[name]-heads[parent[name]])
                startJoint=origin[name]
                if k=='r':
                    # Wrap the four phalange chains around the horizontal bar. At each
                    # knuckle the centre line lies outside the grip plus the finger pad.
                    near=facing.inverted()@(startJoint-pos)
                    y,z=near.y,near.z;dist=max(.001,math.hypot(y,z))
                    if digit=='thumb':
                        goals=[(.039,.039,.016),(.034,.01233,-.017),(.014,.012,-.012)]
                        d=facing@(wrap@V(goals[i-1])-near)
                    else:
                        r={'index':[.02411,.02292,.0168], 'middle':[.02515,.0236,.0162], 'ring':[.02351,.0212,.0169],'pinky':[.0196,.018,.0173]}[digit][i-1]
                        tangent=min(1.,r/dist)
                        inward=-sqrt(max(.0,1-tangent*tangent))
                        d=facing@V((-.022 if digit=='pinky' else .016,(y*inward-z*tangent)/dist,(z*inward+y*tangent)/dist))
                    release=1.-(arch(t,.48,.661,7.84,8.094)+arch(t,26.798,26.935,37.37,37.552))
                    opened=V((.09 if digit=='thumb' else 0.,.61 if digit=='thumb' else -.833,-.81 if digit=='thumb' else -.43))
                    d=d.normalized().lerp(facing@wrap@opened,release)
                    pinch=arch(t,.251,.406,8.274,8.541)+arch(t,26.344,26.663,37.716,38.097)
                else:
                    # An open C around the china. Keep the fourth finger clear of the saucer.
                    fingerTargets={
                       'thumb':[(.049,.065,.079),(.018,.0744,.06),(-.011,.0711,.046)],
                       'index':[(.0594,-.047,.065),(.039,-.0634,.059),(.014,-.072,.052)],
                       'middle':[(.0617,-.0483,.046),(.0357,-.0633,.045),(.009,-.0709,.044)],
                       'ring':[(.0592,-.038,.031),(.0392,-.0553,.029),(.009,-.0648,.029)],
                       'pinky':[(.0476,-.0303,.017),(.0322,-.0437,.017),(.009,-.0517,.017)]}
                    target=V(fingerTargets[digit][i-1])
                    hinge=1.-arch(t,12.18,12.502,16.433,16.794)
                    target.x+=hinge*.013
                    target.y+=hinge*(.011 if digit=='thumb' else -.014)
                    d=touch+around@target-startJoint
                    pinch=arch(t,11.88,12.187,16.744,17.036)
                if pinch>0:
                    direction=d.normalized()
                    align=target_orientation(name,direction,ordinary)
                    ordinary=ordinary.slerp(align,pinch)
                # Spread over the thigh. The asymmetric wrist heights follow
                # the two different knee angles. Release before reaching for tea.
                drape=sitting*(1.-reach_tea(t) if k=='l' else 1.)
                if drape>0:
                    fan,*curvature=resting_digits[k][digit]
                    depth=curvature[i-1]
                    aim=facing@V((sg*fan,-1,-depth))
                    ordinary=ordinary.slerp(target_orientation(name,aim,ordinary),drape)
                bind(name,ordinary)
    look(t,origin,delta,facing,gaze,nod,torsoPitch,lamp,cup_position)
    for k in bones.keys():
        p=parent[k];parQ=delta[p] if p else I
        q=rest[k].inverted()@parQ.inverted()@delta[k]@rest[k]
        animate(k,'rotation_quaternion',q)
    animate('Root','location',rest['Root'].inverted()@rootPos)
    animate('pelvis','location',rest['pelvis'].inverted()@(hip-P0))
    foot_phase.append([[round(ankles[k][2],7),round(ankles[k][3],7)] for k in sign])
    samples.append([gl(pelvis),gl(origin['head']),*[gl(ankles[k][0]) for k in sign],gl(pos)])
for frame in range(N+1):pose(frame/FPS)
follow_lid(body)
follow_lid(scene.objects['Eyelashes'])
# Pose-space cloth correctives. A pinched valley with a broad lip on one
# side and a shallow shoulder on the other is gathered into each seam.
# Project the field in armature space first. Then the regular bone weights
# transport it into the deformed pose. This keeps the depth pass and the
# actual silhouette together, including Cycles and glTF playback.
def gather(objectName,track,side,arm):
    ob=scene.objects[objectName]
    if not ob.data.shape_keys:ob.shape_key_add(name='Basis')
    shape=ob.shape_key_add(name=track,from_mix=False)
    sign=1 if side=='l' else -1
    group=('lowerarm_' if arm else 'calf_')+side
    other=('upperarm_' if arm else 'thigh_')+side
    ids={g.index for g in ob.vertex_groups if g.name in (group,other)}
    center=heads[group]
    axis=(offset[group].normalized()+offset[other].normalized()).normalized()
    front=perpendicular(V((0,-1,0)),axis)
    lateral=axis.cross(front).normalized()*sign
    changed=0
    def bell(x):return math.exp(-x*x) if abs(x)<3.3 else 0.
    def pinch(x,w):return .73*bell((x+w*1.54)/(1.24*w))+.32*bell((x-w*1.91)/(1.37*w))-bell(x/w)
    for v in ob.data.vertices:
        share=sum(g.weight for g in v.groups if g.group in ids)
        if share<.08:continue
        p=v.co-center
        h=p.dot(axis)
        gate=smooth(lim((h+(.137 if arm else .126))/.063))*smooth(lim(((.117 if arm else .198)-h)/.058))
        if gate<=0:continue
        radial=(p-h*axis).normalized()
        x=p.dot(lateral)
        f=p.dot(front)
        a=x+.0027*sin(75*h+19*x+sign)+.0018*sign
        # The inside of an elbow faces forward, the back of a knee does not.
        inner=smooth(lim(.68+f*(8.8 if arm else -7.7)))
        skew=h-.202*a+.051*sign*f+.128*abs(a+.016)
        delta=inner*(.0107*pinch(skew+.023,.014)+.0087*pinch(skew-.032+.482*a,.013))
        delta+=inner*.0059*pinch(h-.081-.48*a+.19*f,.016)*smooth(lim((.054-a)*9))
        delta+=.0046*bell((h-.019+sign*.17*x)/.071)*(1-inner)
        delta+=.0026*bell((h+.037-.8*x)/.035)*bell((f-.008)/.051)
        delta-=.0028*bell((h-.024-.57*x-.22*f)/.019)*bell((f-.013)/.063)
        if not arm:
            # Downward pull to one seam below a bent knee.
            delta+=.0032*pinch(h-.113+.59*x-.124*f,.016)*bell((f-.038)/.06)
        shape.data[v.index].co+=radial*(delta*gate*share)
        changed+=1
    assert changed>250,(track,changed)
    values=flexion[track]
    assert len(values)==N+1 and max(values)-min(values)>.18,(track,min(values),max(values))
    for i,value in enumerate(values):
        if 0<i<N and abs(values[i-1]-value)+abs(values[i+1]-value)<.00000001:continue
        shape.value=value
        shape.keyframe_insert(data_path='value',frame=i+1,group='Compression')
    print('Gather',track,changed,min(values),max(values))
    return dict(vertices=changed,liftMM=round(1000*max((v.co-shape.data[v.index].co).length for v in ob.data.vertices),3),
                min=round(min(values),5),max=round(max(values),5),values=[round(x,6) for x in values])
clothKeys={}
for side in ['l','r']:
    for arm in [False,True]:
        track=('Elbow ' if arm else 'Knee ')+side
        clothKeys[track]=gather('Tailored jacket' if arm else 'leg'+side,track,side,arm)
# Compress the two collar layers at their exposed edges. Keep the sewn
# lower lip still. A softer shoulder above each seam takes up the slack.
def fold_collar(ob_name,track,drop,length):
    ob=scene.objects[ob_name]
    ob.shape_key_add(name='Basis')
    key=ob.shape_key_add(name=track,from_mix=False)
    changed=0
    for v in ob.data.vertices:
        x,y,z=v.co
        u=lim((z-1.335)/length)
        w=u*lim((.041-y)/.079)
        if w<=0:continue
        edge=.00231*sin(pi*u)
        key.data[v.index].co+=V((x*.011,-edge,-drop))*w
        changed+=1
    values=flexion['collar']
    for j,value in enumerate(values):
        if 0<j<N and abs(values[j-1]-value)+abs(values[j+1]-value)<.00000001:continue
        key.value=value
        key.keyframe_insert(data_path='value',frame=j+1,group='Neckline')
    return dict(vertices=changed,liftMM=round(1000*max((v.co-key.data[v.index].co).length for v in ob.data.vertices),3),
                min=round(min(values),5),max=round(max(values),5),values=[round(x,6) for x in values])
clothKeys['Collar linen']=fold_collar('Raised collar','Collar linen',.0194,.048)
clothKeys['Collar indigo']=fold_collar('Collar braid','Collar indigo',.0147,.040)
act=bpy.data.actions.new('Quay · lantern, gait, stool and return')
rig.animation_data_create();rig.animation_data.action=act
slot=act.slots.new('OBJECT',rig.name);rig.animation_data.action_slot=slot
layer=act.layers.new('Performance');strip=layer.strips.new(type='KEYFRAME')
bag=strip.channelbag(slot,ensure=True)
for (k,field,i),values in curves.items():
    bone=rig.pose.bones[k];bone.rotation_mode='QUATERNION'
    fc=bag.fcurves.new(data_path=bone.path_from_id(field),index=i)
    data=[(i+1,v) for i,v in enumerate(values) if i==0 or i==len(values)-1 or abs(v-values[i-1])+abs(values[min(i+1,N)]-v)>.00000042]
    fc.keyframe_points.add(len(data))
    fc.keyframe_points.foreach_set('co',[v for pair in data for v in pair])
    for p in fc.keyframe_points:p.interpolation='LINEAR'
    fc.update()
events=[{'at':round(b,5),'what':'foot','point':gl(p)} for a,b,k,p,y,h in footsteps if b>0]
events.extend([{'at':t,'what':'wood','point':gl(p)} for t,p in [(7.84,table),(37.37,dock)]])
events.append({'at':tea['land'][1],'what':'bowl','point':gl(bowl_rest)})
bowl_error=max(i[2] or 0 for i in bowl_samples)
print('Cup error',bowl_error)
assert bowl_error<.009,('bowl grip error',bowl_error)
data=dict(lapTime=(tea['release'][1]+plan['rise'][0])*.5,attention=attention,pivots={k:gl(heads['Look_'+k]) for k in sign},footPhase=foot_phase,cloth=clothKeys,bowl=bowl_samples,teaError=bowl_error,seconds=N/FPS,fps=FPS,lantern=targets,checks=samples,events=events)
(dest/'motion.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf8')
print('POSES',N+1,'gap',max((f[3] or 0) for f in targets))
for f in [0,17,53,101,232,321,352,490,710,828,934,N]:
    scene.frame_set(1+f);bpy.context.view_layer.update()
    err=max((rig.pose.bones[k].head-V((v[0],-v[2],v[1]))).length for k,v in zip(['pelvis','head','foot_l','foot_r'],samples[f]))
    if err>.002:raise AssertionError((f,'pose error',err,gl(rig.pose.bones['pelvis'].head),samples[f][:2]))

