"""眠星阁 · the machinery of a small airborne observatory.
Gilded copper ribs transfer the weight of each sail to an eight-sided column ring.
"""
for k,h in cfg['palette'].items():
    metal={'brass':.82,'gold':.79,'bronze':.63,'enamel':.356,'chalice':.46}.get(k,.044)
    e={'heart':2.72,'spark':3.35,'aqua':1.445,'shell':.505,'glass':.209}.get(k,0)
    material(k,h,.224 if metal>.4 or k=='glass' else .48,metal,1,e)
N=cfg['geometry']['petals']
def radial(t,r,h):return (cos(t)*r,h,sin(t)*r)
def circle(name,rad,h,rr,m,n=96):return loop(name,(0,h,0),rad,rr,m,'xz',n)
def spindle(name,r,h,y,m,n=64):
    return rod(name,(0,y-h*.5,0),(0,y+h*.5,0),r,m,n)
def arc(name,t,a,b,r,h,rr,m):
    return path(name,[radial(t+a+(b-a)*j/16,r,h) for j in range(17)],rr,m,False,8)
# Inverted lotus at the keel is a reflected image of the upper sails.
g=group('keel',(0,-.34,0))
for r,y,rr,m in [(1.91,-.064,.092,'brass'),(2.018,-.126,.023,'gold'),(1.824,-.262,.028,'aqua'),(1.763,-.411,.049,'gold'),(1.03,-.788,.059,'brass'),(.57,-1.022,.026,'aqua'),(.278,-1.313,.043,'gold')]:
    circle('rim',r,y,rr,m)
lathe('precious keel',(0,0,0),[(.02,-1.42),(.3,-1.33),(.425,-1.113),(1.076,-.766),(1.238,-.61),(1.768,-.44),(1.88,-.168),(2.021,-.114),(2.021,-.015),(.01,-.013)],'chalice',96)
for i in range(N*2):
    t=pi*i/N
    parent(path('keel flute',[radial(t+.18*u,1.811-1.546*(u**1.04),-.313-.29*u-.76*u*u) for u in [k/20 for k in range(21)]],.024,'brass'),g)
    parent(ball('wave stud',radial(t,1.766,-.45),(.054,.077,.054),'aqua',10,6),g)
for i in range(3):
    y=-1.42-.17*i
    parent(ball('meteor',(0,y,0),(.106-i*.021,.129,.106-i*.021),'spark' if i!=1 else 'glass',14,8),g)
spindle('floor',1.992,.095,.004,'pine',96)
for r,w,h,k in [(1.87,.031,.058,'gold'),(1.454,.019,.052,'brass'),(.864,.021,.054,'brass'),(.797,.011,.054,'aqua')]:
    circle('floor engraving',r,h,w,k)
for i in range(64):
    t=i*pi/32
    rod('graduation',radial(t,1.575 if i%4==0 else 1.69,.056),radial(t,1.785,.056),.016 if i%4==0 else .0075,'gold',6)
    if i%8==0:ball('north',radial(t,1.536,.051),(.035,.039,.035),'spark',10,6)
# Sunken three-dimensional plinth.
lathe('globe plinth',(0,0,0),[(.01,.07),(.61,.04),(.702,.097),(.641,.213),(.43,.29),(.322,.418),(.376,.495),(.212,.574),(.01,.576)],'enamel',60)
for rr,y,m in [(.688,.125,'brass'),(.643,.211,'gold'),(.341,.384,'gold'),(.355,.494,'heart')]:circle('globe footing',rr,y,.024,m)
for i in range(N):
    t=(i+.5)*2*pi/N
    d=pi/N
    def R(r,y):return radial(t,r,y)
    p=R(1.596,0)
    lathe('fluted standard',p,[(.153,.015),(.151,.157),(.112,.212),(.09,.356),(.073,.494),(.057,1.982),(.083,2.455),(.123,2.571),(.141,2.644),(.112,2.847)],'pine',18)
    for y,rr,k in [(.177,.128,'brass'),(.287,.102,'gold'),(.413,.092,'bronze'),(.456,.085,'aqua'),(2.397,.082,'gold'),(2.531,.12,'bronze'),(2.601,.137,'brass')]:
        loop('ferrule',R(1.596,y),rr,.014,k,'xz',24)
    for shift in [-.053,.053]:
        rod('column inlay',radial(t+shift*.476,1.652,.352),radial(t+shift*.476,1.652,2.405),.008,'gold',6)
    for sign in [-1,1]:
        v1=Vector(R(1.596,2.102));v2=Vector(radial(t+sign*.204,1.53,2.719))
        path('arched spandrel',[v1.lerp(v2,u)+Vector((0,sin(u*pi)*.139,0)) for u in [j/18 for j in range(19)]],.033,'brass')
    path('bracket',[R(1.59,2.293),R(1.866,2.561),R(2.01,2.569),R(2.224,2.69),R(2.397,2.703)],.054,'enamel')
    path('stepped eave',[R(1.59,2.452),R(1.925,2.634),R(2.19,2.639),R(2.271,2.708)],.026,'gold')
    for j in range(3):
        rod('brace',R(1.521,2.54+j*.084),R(1.849+j*.135,2.54+j*.084),.05,'pine',8)
    if i not in [1,5]:
        for y0,rr,k in [(.193,.031,'enamel'),(.74,.026,'gold'),(.802,.046,'enamel')]:
            arc('balustrade',t,0,2*d,1.607,y0,rr,k)
        for j in [1,2,3,4,5]:
            a=t+d*j/3
            rod('baluster',radial(a,1.607,.194),radial(a,1.607,.761),.017,'brass',9)
            if j%2:
                path('enamel lozenge',[radial(a+dt,1.607,y) for dt,y in [(0,.224),(.071,.458),(0,.711),(-.071,.458)]],.016,'glass',True)
                ball('cabochon',radial(a,1.607,.46),(.037,.082,.037),'heart',10,6)
    else:
        t+=d
        for j in range(3):
            h=.046-j*.117
            step=box('boarding step',R(1.971+j*.217,h-.046),(1.28,.096,.26),'enamel',.019,(0,pi/2-t,0))
            box('boarding hem',R(2.096+j*.217,h-.017),(1.27,.021,.021),'brass',.006,(0,pi/2-t,0))
        for k in [-1,1]:
            a=radial(t+k*.31,1.922,-.061);b=radial(t+k*.232,2.46,-.307)
            rod('outrigger',a,b,.057,'bronze')
for r,y,w,k in [(1.595,2.696,.123,'chalice'),(1.691,2.731,.021,'gold'),(1.455,2.634,.023,'spark'),(2.155,2.765,.045,'pine')]:
    circle('crown ring',r,y,w,k)

# Double convex, curved cloth canopy, with a folded underside, rolled edges and suspended silk.
for stage in [0,1]:
    H=2.729 if stage==0 else 3.566
    for i in range(N):
        t=(i+.5+stage*.5)*2*pi/N
        d=pi/N
        def point(v,u,margin=0):
            rib=abs(v)**1.71
            rho=.094+u*((2.544 if not stage else 1.453)-.13*rib)
            bulge=.047*sin(6*u*pi+v*.35)*sin(pi*u)*cos(v*pi*.5)
            h=H+(.988 if not stage else .833)*((1-u)**2.18)+(.355 if not stage else .207)*(u**5)*rib+bulge
            return radial(t+v*d,rho,h+margin)
        for half in [0,1]:
            parts,faces=[],[]
            n=11;m=19
            for u in range(m+1):
                for k in range(n+1):
                    a=u*(n+1)+k
                    parts.append(point(half-1+k/n,u/m))
                    if u*k:faces.append((a-n-2,a-n-1,a,a-1))
            ob=mesh('sail',parts,faces,('enamel' if i%2==0 else 'chalice') if not stage else ('cloth' if i%2==0 else 'shell'),smooth=True)
            skin=ob.modifiers.new('Sail thickness','SOLIDIFY');skin.thickness=.036
        for v,m in [(-1,'gold'),(-.66,'brass'),(0,'gold'),(.66,'brass')]:
            path('golden rib',[point(v,j/27,.019) for j in range(28)],.021 if v in [-1,0] else .012,m)
        path('rolled eave',[point(j/20-1,1,.018) for j in range(41)],.047,'gold',False,9)
        path('drip edge',[point(j/20-1,.989,-.04) for j in range(41)],.026,'pine')
        path('glow thread',[point(j/20-1,.982,-.058) for j in range(41)],.009,'spark')
        tip=Vector(point(-1,1,.018))
        up=Vector(radial(t-d,(2.687 if stage==0 else 1.426),H+(.63 if not stage else .42)))
        path('finial',[tip.lerp(up,j/12)+Vector((0,-.058*sin(j*pi/12),0)) for j in range(13)],.024,'gold')
        ball('dewdrop',up,(.051,.082,.051),'aqua',14,7)
        if stage:continue
        p=Vector(point(0,.982,-.04))
        j=group('chime'+str(i),p)
        drop=.39+(.233 if i%2 else .045)
        def here(y):return p+Vector((0,y,0))
        parent(rod('thread',p,here(-drop),.009,'gold',9),j)
        parent(ball('eye',here(-.117),(.038,.060,.038),'aqua',10,6),j)
        parent(ball('seed',here(-drop),(.123,.163,.123),'heart',24,12),j)
        for y in [-.128,.128]:
            parent(rod('cap',here(-drop+y-.022),here(-drop+y+.022),.088,'bronze',16),j)
            parent(loop('cap band',here(-drop+y),.091,.007,'gold','xz',22),j)
        for l in range(6):
            a=l*pi/3
            parent(path('stave',[here(-drop+.143*cos(v))+Vector(radial(a,.126*sin(v),0)) for v in [u*pi/18 for u in range(19)]],.006,'gold',False,5),j)
        parent(rod('tassel',here(-drop-.137),here(-drop-.391),.014,'cloth',9,.036),j)
        parent(ball('end',here(-drop-.193),(.028,.033,.028),'aqua',10,6),j)
    circle('silk lantern ring',1.12 if not stage else .535,H+.266,.048,'heart')
lathe('prayer mast',(0,0,0),[(.197,3.973),(.287,4.314),(.154,4.408),(.097,4.499),(.04,4.783)],'brass',42)
for r,y in [(.279,4.281),(.148,4.421),(.093,4.522),(.068,4.637)]:circle('mast ring',r,y,.024,'aqua',36)
ball('zenith',(0,4.819,0),(.116,.204,.116),'spark',24,12)
# A ring of openwork struts transfers the upper canopy into the lower
# frame. The socket flares into the mast behind the folded fabric.
for i in range(N):
    angle=(i+1)*2*pi/N
    rod('clerestory post',radial(angle,.742,3.113),radial(angle,.742,3.917),.047,'brass',12)
    for side in [-1,1]:
        rod('clerestory brace',radial(angle,.742,3.462),radial(angle+side*pi/N,.794,3.794),.021,'gold',8)
    for y in [3.378,3.542]:
        loop('clerestory light',radial(angle,.742,y),.049,.012,'aqua','xz',18)
spindle('flared crown',.232,.096,4.023,'bronze',32)
# The heart is free to rotate independently of the three gimbals.
spindle('mast socket',.172,.725,3.709,'brass',36)
for i in range(3):
    g=group('axis'+str(i),(0,1.504,0))
    r=.856-.122*i
    g['orbitRadius']=r
    parent(loop('meridian',(0,1.504,0),r,.021 if i!=1 else .014,'gold' if i!=1 else 'aqua','xy',76),g)
    for j in range(4+i*2):
        t=2*pi*j/(4+i*2)
        parent(ball('satellite',(r*cos(t),1.504+r*sin(t),0),(.049,.049,.049),'aqua' if i!=1 else 'spark',12,7),g)
g=group('sunstone',(0,1.504,0))
material('sunstone glass','#bd5622',.168,.284,1,1.284)
parent(lathe('rising star',(0,1.504,0),[(.001,-.496),(.212,-.21),(.272,-.095),(.281,.044),(.138,.341),(.001,.504)],'sunstone glass',8),g)
for j in range(8):
    t=pi*j/4
    parent(path('star line',[(0,1.006,0),radial(t,.215,1.294),radial(t,.275,1.409),radial(t,.286,1.548),radial(t,.142,1.845),(0,2.011,0)],.0053,'gold'),g)
    v=t+pi/8
    parent(path('solar petal',[radial(v,.226,1.628),radial(v+.113,.184,1.726),radial(v,.133,1.838),radial(v-.113,.184,1.726)],.0058,'spark',True,6),g)
    parent(ball('stone setting',radial(v,.264,1.538),(.016,.024,.016),'gold',10,6),g)
# Counterweights below the compass and three tilted orbital tracks.
for j in range(3):
    p=(0,-.768-j*.18,0)
    r=2.651+j*.342
    g=group('orbit'+str(j),p)
    parent(loop('loop',p,r,.012,'brass' if j!=1 else 'aqua','xz',128),g)
    for k in range(12):
        a=pi*k/6
        parent(ball('pointer',radial(a,r,p[1]),(.034,.034,.034) if k%3 else (.088,.088,.088),'aqua' if k%3 else 'spark',12,6),g)
    for k in range(48):
        a=k*pi/24
        parent(rod('dial',radial(a,r-.012,p[1]),radial(a,r+.062,p[1]),.008,'gold',5),g)
