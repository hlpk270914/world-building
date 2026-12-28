"""Rain over a tea house. Positive z faces the canal. Heights in metres.
All joints and moving assemblies have local pivots, no external object links."""
G=cfg['geometry'];P=cfg['palette'];F=G['floor'];wall=G['front']
for name,h in P.items():
    material(name,h,{'copper':.32,'darkBronze':.52,'silk':.77,'roof':.74,'lattice':.46}.get(name,.66),.93 if name in ('copper','darkBronze') else 0)
for k,h,rough,metal in [
 ('flax','#a08054',.884,0),('pewter','#78857e',.36,.78),('dragon','#7b4128',.61,.01),('lacquer','#6c2e1f',.38,.0),
 ('selvedge','#b4a77e',.76,0),('damask','#802516',.804,0),('sienna','#ac4820',.821,0),('ruby','#99351b',.747,0),
 ('zinc','#47655a',.49,.4),('cobbles','#b7bdbf',.81,0),('moss','#e7e6c9',.88,0),('deck','#c2a48d',.68,0),
 ('clay','#9c5539',.72,0),('coal','#1c201e',.39,.02),('ash','#4e4b40',.87,0),('edge','#394449',.65,.12),
 ('pitch','#221c17',.53,.07),('linen','#cebea1',.86,0),('earthenware','#9c6144',.63,0),('tileEnd','#4a4b47',.58,0),
 ('celadon','#889e8c',.19,.06),('china','#d7ded2',.22,.01),('tea','#67371c',.13,.02),('reed','#c59763',.8,0),
 ('soil','#62402b',.98,0),('mineral','#b4966b',.891,0),('tealichen','#69743a',.86,0),('twigs','#795031',.843,0),('slip','#d5a362',.66,.031),('bore','#603826',.96,0),
 ('pottery','#97583f',.66,0),('gold','#ba863e',.32,.9),('rope','#8b704d',.91,0),('shingle','#242f34',.67,.06),
 ('lichen','#394329',.96,0),('fern','#546328',.67,0),('leaves','#697d34',.74,0),('reedleaf','#8f913e',.7,0),
 ('canopy','#322c24',.64,.04),('leather','#382621',.62,.03),('ink','#172226',.61,0),('stamp','#982c23',.56,0),
 ('signboard','#31221b',.58,0),('matte','#39414a',.83,0),('mortar','#413f38',.91,.01),('stonewall','#858686',.73,0)]:
    material(k,h,rough,metal)
material('linenIndigo','#2b5262',.832,0)
material('glass','#b8d8da',.17,.03,.21)
material('glow','#ffd18a',.67,0,1,1.3)
material('wick','#ffba63',.56,0,1,3.6)
material('bar','#f8d9ac',.56,0,1,.38)
material('lampshade','#ff964d',.83,0,1,.44)
material('paperDusk','#806c4c',.876,0,1,.089)
material('paperEmber','#bf8357',.921,0,1,.139)
material('ember','#f66331',.7,0,1,2.3)
rnd=rng.uniform
def attach(g,start):
    for item in list(scene.objects)[start:]:
        if item!=g and item.parent is None:parent(item,g)
def wood(name,p,d,m='beam',bev=.006,r=(0,0,0)):return box(name,p,d,m,bev,r)
def peg(name,p,r=.009,m='copper'):
    x,y,z=p
    return rod(name,(x,y,z-.006),(x,y,z+.004),r,m,12,r*.86)
def cluster(name,pieces,mat,smooth=False):
    v=[];f=[]
    for pts,faces in pieces:
        j=len(v);v+=pts;f+=[tuple(j+i for i in part) for part in faces]
    return mesh(name,v,f,mat,smooth=smooth)
def cylinder(a,b,r,n=8,r2=None):
    a=Vector(a);b=Vector(b);axis=(b-a).normalized()
    s=axis.cross(Vector((0,1,0) if abs(axis.y)<.94 else (1,0,0))).normalized();v=axis.cross(s)
    vs=[p+(cos(t*pi*2/n)*s+sin(t*pi*2/n)*v)*rad for p,rad in [(a,r),(b,r if r2 is None else r2)] for t in range(n)]
    return vs,[tuple(range(n)),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
def cube(p,d):
    x,y,z=p;a,b,c=[w*.5 for w in d]
    pts=[(x+i*a,y+j*b,z+k*c) for k in [-1,1] for j in [-1,1] for i in [-1,1]]
    return pts,[(0,1,3,2),(4,5,7,6),(0,2,6,4),(1,3,7,5),(2,3,7,6),(0,1,5,4)]
def heartwood():
    # Four different off-centre cuts of an exposed timber. Each patch is
    # 160 mm wide. More than 18 texels remain outside the finished bevel.
    # Work in millimetres for the saw marks, split widths and bump height.
    # Keep the raw channels local to the Blender job and pack into the source.
    import numpy as np, struct, zlib
    tile=384
    y,x=np.mgrid[0:tile,0:tile]
    x=(x+.5-tile*.5)*160/tile
    y=(tile*.5-y-.5)*160/tile
    data=np.empty((2*tile,2*tile,3),'uint8')
    normal=np.empty_like(data)
    def ease(v):
        t=np.clip(v,0,1)
        return t*t*(3-2*t)
    def patch(index):
        gen=np.random.default_rng(cfg['seed']+20577+113*index)
        pick=gen.uniform
        sx,sy=pick(-18,22),pick(-16,17)
        p,q=x-sx,y-sy
        a=np.arctan2(q,p)
        width=pick(.92,1.08)
        r=np.hypot(p*width,q/width)
        # Wind stress and knots displace rings together. The denser late
        # growth follows a narrow crescent inside each irregular year.
        offset=pick(-2,2)
        k=np.hypot(p+pick(-36,38),q-pick(21,52))
        tr=r*(1+.029*np.sin(3*a+offset)+.037*np.cos(a+.063*r)+.013*np.cos(6*a-offset))
        tr+=.28*np.sin(.093*x+.123*y)+.117*np.cos(.63*x-.084*y)+.078*np.sin(.48*y+.07*x)-1.988*np.exp(-.006*k*k)
        # Do not make a uniformly spaced target pattern. This stock was
        # cut off-axis. A few wide early years precede slower growth in
        # each sector. Split the curves near a healed branch scar.
        tr+=.42*np.cos(.117*y+offset)*np.cos(.203*x)+.115*np.cos(.407*y+.29*x)
        tr+=1.191*np.cos(2*a+offset)*ease(r/35)+.64*np.sin(5*a+.083*r)*ease(r/39)
        age=np.arange(68)
        spacing=(2.59+2.24*np.exp(-age/6.07))*pick(.59,1.246,len(age))+.581*np.sin(age*1.71)
        widths=np.concatenate(([0.],np.cumsum(spacing)))
        index_at_radius=np.interp(tr,widths,np.arange(len(widths)))
        cycle=index_at_radius+.029*gen.normal(0,1,x.shape)
        span=np.floor(index_at_radius).astype('int')%len(age)
        density=pick(.54,1.35,len(age))[span]
        rays=pick(.13,.94,len(age))[span]
        late=(.5-.5*np.cos(2*pi*cycle))**6.1*density
        early=.5-.5*np.cos(2*pi*(cycle-.29))
        pith=np.exp(-r*r*.246)
        curl=.5+.5*np.sin(53*a+2.421*np.cos(14*a-offset)+.082*tr)
        annual=.072*early-.195*late*(.59+.41*curl)+.072*(rays-.5)
        ray=.5+.5*np.cos(139*a+1.59*np.cos(27*a+offset)+np.sin(tr*.166))
        ray*=ease((r-9)/21)
        grain=gen.normal(0,1,x.shape)
        blade=np.sin(8.32*x+4.29*y+.197*np.sin(.46*y))
        cut=np.zeros_like(x)
        for j in range(4+(index%3)):
            angle=pick(-pi,pi)
            t=p*cos(angle)+q*sin(angle)
            line=q*cos(angle)-p*sin(angle)-.61*np.sin(t*.23+angle)-.287*np.cos(t*.67)-.122*grain
            spread=pick(.212,.49)*(.34+ease((t-16)/57))
            check=np.exp(-(line/spread)**2)*ease((t-pick(6,48))/17)
            if j%2:check*=1-ease((t-60)/9)
            cut=np.maximum(cut,check)
        end=np.hypot(x,y)
        border=ease((end-56+.49*grain)/11)
        patina=.112*np.sin(.189*x+.02*y)*np.cos(.093*y)+.083*np.sin(.034*y-.062*x)
        # Staining collects at checks and across the exposed bottom of
        # the cut. Keep the fibres and the short saw scratches visible.
        spall=gen.normal(0,1,x.shape)
        bleached=ease((np.cos(.118*y+.24*np.cos(.33*x))+np.sin(.091*x+offset)+.23*spall)*.401+.16)
        pores=ease((spall-1.07)*1.462)
        ring=.831+annual-.441*pith+.066*ray+.067*grain+.028*blade-.136*pores+.081*bleached
        tone=(ring+patina+.074*ease((r-22)/28))*(1-.689*cut)*(1-.268*border)*pick(.861,1.073)
        tint=np.array([112.,70.,52.])*(1+.076*border[...,None]*np.array([.1,.71,1.4]))
        rgb=tint*tone[...,None]+np.minimum(r,34)[...,None]*np.array([-4.,1.,4.])/34
        relief=.057*late-.029*early-.236*cut+.023*grain+.011*blade+.018*ray+.043*patina-.047*pores-.122*pith
        dy,dx=np.gradient(relief,160/tile)
        bump=np.stack([-dx,dy,np.ones_like(dx)],axis=-1)
        bump/=np.linalg.norm(bump,axis=-1,keepdims=True)
        a0=(index%2)*tile;b0=(index//2)*tile
        data[b0:b0+tile,a0:a0+tile,:]=np.uint8(np.clip(np.rint(rgb),0,255))
        normal[b0:b0+tile,a0:a0+tile,:]=np.uint8(np.clip(np.rint(127.5+127.5*bump),0,255))
    for j in range(4):patch(j)
    m=material('Heartwood','#ffffff',.737)
    tree=m.node_tree;bs=tree.nodes.get('Principled BSDF')
    def encode(name,pix,cs,pos):
        # Untagged RGB8. Colour interpretation is explicit on the image
        # node. Never colour-convert the tangent-space normal channel.
        word=lambda n:struct.pack('>I',n)
        chunk=lambda k,d:word(len(d))+k+d+word(zlib.crc32(k+d))
        file=out/(name+'.png')
        rows=b''.join([b'\0'+line.tobytes() for line in pix])
        raw=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',pix.shape[1],pix.shape[0],8,2,0,0,0))
        file.write_bytes(raw+chunk(b'IDAT',zlib.compress(rows,7))+chunk(b'IEND',b''))
        im=bpy.data.images.load(str(file),check_existing=False)
        im.colorspace_settings.name=cs
        im.pack();im.filepath_raw='//textures/'+file.name
        node=tree.nodes.new('ShaderNodeTexImage');node.image=im;node.location=pos
        return node.outputs['Color']
    tree.links.new(encode('heartwood',data,'sRGB',(-630,384)),bs.inputs['Base Color'])
    nm=tree.nodes.new('ShaderNodeNormalMap');nm.uv_map='UVMap';nm.location=(-337,-125)
    tree.links.new(encode('heartwood-normal',normal,'Non-Color',(-630,-125)),nm.inputs['Color'])
    tree.links.new(nm.outputs[0],bs.inputs['Normal'])
    return m
def roof_timber(x,high,zmin,L,j,face):
    # The shank is a single mesh sweeping the pitched deck. Opposite
    # grain on the return is allowed to rotate but must not mirror.
    n=24;phase=.223*j+sin(2.149*j);radius=.069
    a=.28+2.521*j;ca=cos(a);sa=sin(a)
    vertices=[];ff=[];rings=[]
    # Use the deck's own division points. The last 4.6 mm roll into a
    # narrower edge. The asymmetric rim and cuts are in the editable mesh.
    sections=[(t,radius) for t in (0,2/9,4/9,6/9,8/9,1-.0046/L)]+[(1,.0645)]
    saved=rng_uv.getstate()
    for k,(t,rad) in enumerate(sections):
        ring=[]
        for i in range(n):
            ang=2*pi*i/n
            chip=max(0,cos(ang+phase*3.3))**64
            r=rad+.00079*sin(3*ang+phase)+.00052*cos(5*ang-2*phase)
            if k==len(sections)-1:r-=.00104*chip
            u,v=r*cos(ang),r*sin(ang)
            ring.append(len(vertices))
            vertices.append((u,high(t)-.153+v,zmin+L*t))
        if rings:
            for i in range(n):
                h=(i+1)%n
                ff.append((rings[-1][i],rings[-1][h],ring[h],ring[i]))
        rings.append(ring)
    ff.extend([tuple(reversed(rings[0])),tuple(rings[-1])])
    beam=mesh('Exposed rafter',vertices,ff,'beam',(x,0,0),smooth=True)
    dat=beam.data;dat.materials.append(face);uv=dat.uv_layers.active.data
    for f in dat.polygons:
        ids=list(f.vertices)
        ends=len(ids)==n
        if ends:
            f.material_index=1;f.use_smooth=False
        edge=not ends and {0,n-1}==set(i%n for i in ids)
        for li in f.loop_indices:
            idx=dat.loops[li].vertex_index;row=idx//n
            u,v,z=vertices[idx]
            if ends:
                cell=(j+2*int(row==0))%4
                v-=high(sections[row][0])-.153
                s=(u*ca-v*sa)/.160;h=(u*sa+v*ca)/.160
                uv[li].uv=((cell%2+.5+s)*.5,(1-cell//2+.5+h)*.5)
            else:
                p=(idx%n)/n if not edge or idx%n else 1.
                uv[li].uv=(beam['uvOffset']-p*.29,.153*j+(z-zmin)/1.48)
    # Match the three UV draws of the previous segmented timber, so
    # unrelated joinery does not change between before and after frames.
    rng_uv.setstate(saved)
    for _ in range(3):rng_uv.random()
def awning(xmin,xmax,zmin,zmax,ylo,yhi,close=True):
    # Rolled clay caps follow a curved stack. Exposed courses have an underside and lip.
    N=9 if close else 5;L=zmax-zmin;W=xmax-xmin
    def high(t):return yhi+(ylo-yhi)*(1-(1-t)**1.29)
    for k in range(N):
        t=k/N;dz=L/N;v=high(t);b=high(t+1/N)
        wood('Roof underdeck',((xmin+xmax)/2,(b+v)/2-.043,zmin+L*(t+.5/N)),(W,.094,math.hypot(dz,v-b)+.025),'roof',.008,(math.atan2(v-b,dz),0,0))
    width=.191 if close else .218
    n=round(W/width);width=W/n
    # The eave is seen from above the last step. Give the lip, drip
    # and convex cover tiles separate sections, with small firing variation.
    def disc(x,y,z,s,phase):
        vv=[];ff=[];n=32
        rings=[(.051,-.026),(.061,-.018),(.064,-.006),(.064,.004),(.061,.01),(.055,.011),(.051,.009),(.049,.002),(.044,.001),(.034,.002),(.021,.002),(.012,.004),(.008,.01),(.004,.011)]
        for i,(rad,d) in enumerate(rings):
            for j in range(n):
                a=2*pi*j/n;curl=.00066*sin(a*6+phase)+.00047*sin(a*3+2.549*phase)
                r=(rad+curl)*s
                flower=sin(a*4+phase+.221*i)**2 if 8<=i<=10 else 0
                vv.append((x+r*cos(a),y+r*sin(a),z+d+flower*.008+.00023*sin(a*5+phase)))
                if i:
                    k=i*n+j;l=i*n+(j+1)%n
                    ff.append((k-n,l-n,l,k))
        ff+=[tuple(reversed(range(n))),tuple(range(len(vv)-n,len(vv)))]
        return vv,ff
    def bob(x,y,z,s):
        # Cut the pendent drip edge to a double curve and bevel its front.
        profile=[(-.09,.017),(-.059,.036),(-.04,.022),(-.02,.016),(0,.015),(.02,.016),(.04,.022),(.059,.036),(.09,.017),(.067,-.003),(.039,-.017),(.014,-.041),(0,-.067),(-.014,-.041),(-.039,-.017),(-.067,-.003)]
        n=len(profile);vv=[];ff=[]
        for i,(r,d) in enumerate([(1,-.042),(1,-.006),(.956,0),(.88,.002),(.818,-.001),(.77,-.004)]):
            for j,(a,b) in enumerate(profile):
                vv.append((x+r*s*a,y-.007+r*s*b,z+d))
                if i:
                    k=i*n+j;l=i*n+(j+1)%n
                    ff.append((k-n,l-n,l,k))
        ff+=[tuple(range(n)),tuple(reversed(range(len(vv)-n,len(vv))))]
        return vv,ff
    ribs=[];caps=[];edges=[];pans=[]
    for k in range(n+1):
        x=xmin+k*width
        shift=.0022*sin(k*1.62)+.00074*cos(k*3.41)
        shear=.0018*cos(k*2.162)
        for j in range(N):
            t=j/N;z=zmin+t*L;u=t+1/N
            start=(x+shear,high(t)+.018+shift,z)
            end=(x+shear,high(u)+.018+shift,z+L/N+.023)
            ribs.append(cylinder(start,end,.05,12 if close else 6,.056))
            if close and k<n:
                # Hollow runoff channel, overlap and visible edge of the pan.
                vv=[];ff=[]
                for row,(h,zz,extra) in enumerate([(high(t)+.006,z,0),(high(u)+.008,z+L/N,0),(high(u)+.004,z+L/N+.009,0),(high(u)-.009,z+L/N+.009,.004)]):
                    for i in range(7):
                        a=i/6
                        rise=.034*(2*a-1)**2
                        vv.append((x+width*(.063+a*.874),h+rise+shift,zz-extra))
                        if i and row:
                            c=row*7+i;ff.append((c-1,c,c-7,c-8))
                pans.append((vv,ff))
        if close:
            scale=1.+.029*sin(k*2.283)
            caps.append(disc(x+shear,ylo+.014+shift,zmax+.051+2*shear,scale,k*.863))
            if k<n:edges.append(bob(x+width*.5,ylo+.003+shift,zmax+.031+shear,scale))
    cluster('Curved tile caps',ribs,'roof',True)
    if caps:
        cluster('Ceramic drip ends',caps,'tileEnd',True)
        cluster('Pendent clay drips',edges,'tileEnd',True)
        cluster('Channel tiles',pans,'shingle',True)
    wood('Eave end grain',((xmin+xmax)/2,ylo-.122,zmax-(.11 if L>0 else -.093)),(W,.16,.16),'blackwood',.011)
    if close:
        end_faces=heartwood()
        for j in range(round(W/.411)+1):
            x=xmin+.06+j*(W-.12)/round(W/.411)
            roof_timber(x,high,zmin,L,j,end_faces)
# The bank and all six treads. A dark bed remains visible through the joints.
box('Embankment',(0,.258,-1.518),(20,1.325,6.526),'moss',.008)['collision']='land'
box('Sandstone bed',(0,-.441,2.764),(18,.76,2.062),'moss',.017)
drains=[-5.5,-3.317,-1.134,1.049,3.232,5.415]
# Saw through the dressed stone.  A real opening to the bed, with eased arrises,
# cast shadow and a seam extending down the riser. No coloured marks above grade.
def units(lo,hi):
    left=lo+.004
    for q in drains:
        if q+.021<lo or q-.021>hi:continue
        if q-.021-left>.019:yield ((left+q-.021)/2,q-.021-left)
        left=q+.021
    if hi-left>.024:yield ((left+hi-.004)/2,hi-.004-left)
# Cut each course from a continuous, mineral-bearing surface. A tile sheet
# baked joints into unbroken stone. The top and front are now a single
# chart. One wrap seam lies on the underside. All real saw cuts are retained.
material('waterside slate','#a7b5c1',.821,0)
cfg['surfaces']['waterside slate']=[cfg['surfaces']['slate'][0],.736,1.078]
def dressed_step(center,top,z,w,bevel,row,idx):
    seed=random.Random(cfg['seed']+71723+1981*row+idx*79)
    b=min(.28*w,bevel)
    hx=.5*w;hy=.085;hz=.169
    # Draw on a separate random stream so chips cannot move any furniture,
    # drops, trees, collision bodies or supporting stones.
    chips=[]
    if w>.17:
        for n in range(1+int(seed.random()*w*1.77)):
            extent=min(w*.16,seed.uniform(.014,.066))
            at=seed.uniform(-hx+extent+b,hx-extent-b)
            chips.append((at,extent,seed.uniform(.0037,.0177),seed.uniform(-.65,.82)))
    xs={-hx+b,hx-b}
    for k in range(1,int(w/.194)+1):
        xs.add(-hx+b+(w-2*b)*k/(1+int(w/.194)))
    for at,extent,amp,skew in chips:
        for s in [-1.,-.27,.34,1.]:xs.add(at+s*extent)
    stations=[]
    for x in sorted(xs):
        if x>hx-b-.004 or stations and x-stations[-1]<.004:continue
        stations.append(x)
    stations.append(hx-b)
    stations=[-hx,-hx+.24*b]+stations+[hx-.24*b,hx]
    rings=[];verts=[];faces=[]
    phase=seed.uniform(0,2*pi)
    for j,x in enumerate(stations):
        t=(x+hx)/w
        cap=min(j,len(stations)-1-j)
        side=b*(.813 if cap==0 else .252 if cap==1 else 0.)
        # Keep a planar bearing band for each tread. Recess the front
        # arris, not the step elevation or the collision surface.
        y=hy-side;z0=hz-side
        crush=.0;offset=.0
        for at,extent,amp,skew in chips:
            s=(x-at)/extent
            u=amp*max(0.,1.-abs(s))**.63
            crush+=u
            offset+=skew*u
        crush=min(.024,crush)
        grind=.00114+.00064*sin(17.49*x+phase)+.00039*cos(37.48*x+phase)
        wear=grind+.0023*sin(pi*t)**4
        rolled=max(.002,b-side*.77)
        lip=rolled+wear+crush
        run=rolled+wear*.61+crush*.75+offset*.29
        face=z0-grind
        # Clockwise around the section, beginning under the rear edge.
        shape=[(-y,-z0+rolled),(-y+rolled,-z0),(y-rolled,-z0),
               (y-.237*rolled,-z0+.236*rolled),(y,-z0+rolled),
               (y,face-run), (y-.094*lip-.078*crush,face-.542*run),
               (y-.337*lip-.074*crush,face-.194*run),
               (y-.751*lip,face-.038*run),(y-lip,face),
               (-y+rolled*1.18,face-.00115),(-y+.295*rolled,face-.212*rolled-.0014),
               (-y,face-1.064*rolled-.0014)]
        if not rings:n=len(shape)
        for k,(h,d) in enumerate(shape):verts.append((x,h,d))
        rings.append(shape)
        if j:
            for k in range(n):
                a=j*n+k;r=j*n+(k+1)%n
                faces.append((a-n,r-n,r,a))
    faces+=[tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    obj=mesh('Nosing',verts,faces,'slate' if row<3 else 'waterside slate',(center,top-hy,z))
    data=obj.data
    # Average per-ring edge length avoids a texture jump at each chip.
    metric=[0.]
    for k in range(n):
        metric.append(metric[-1]+sum(math.dist(q[k],q[(k+1)%n]) for q in rings)/len(rings))
    tex=data.uv_layers.active
    scale=cfg['surfaces'][obj.data.materials[0].name][1]*seed.uniform(.943,1.168)
    angle=seed.uniform(.347,.863)*(-1 if seed.random()<.5 else 1)
    c=cos(angle)/scale;s=sin(angle)/scale
    u0,v0=seed.random(),seed.random()
    for face in data.polygons:
        ids=[data.loops[i].vertex_index for i in face.loop_indices]
        ids0=[i%n for i in ids]
        wrap=0 in ids0 and n-1 in ids0
        for loop,idx0 in zip(face.loop_indices,ids):
            x,h,d=verts[idx0]
            k=idx0%n
            if len(ids)==4:u,v=x,metric[n if wrap and k==0 else k]
            else:u,v=d,h
            tex.data[loop].uv=(u0+c*u-s*v,v0+s*u+c*v)
    return obj

stones=[]
for r in range(5):
    z=1.464-r*.572
    x=-7.16-rng.random()*.46
    while x<7.08:
        length=rnd(.63,1.27);th=rnd(.083,.108)
        dh=rnd(-.0017,.0017);bevel=rnd(.005,.012)
        for center,w in units(x,x+length) if r==0 else [(x+length/2,length-.007)]:
            block=box('Paving stone',(center,F-th/2+dh,z),(w,th,.564),'slate' if r>0 else 'waterside slate',bevel)
            block['contact']='floor'
            stones.append((center,z,w*.5-bevel,.282-bevel,F+dh))
        x+=length
treads=[[] for _ in range(6)]
for r in range(6):
    top=F-(r+1)*.16+(.006 if r==5 else 0.)
    z=1.75+.34*(r+.5)
    x=-8.47-.777*rng.random()
    box('Riser bed',(0,(top-.284)*.5,z-.018),(16,top+.18,.31),'moss',.004)
    while x<8.17:
        length=rnd(.78,1.83)
        bevel=rnd(.009,.017)
        for center,w in units(x,x+length):
            t=dressed_step(center,top,z,w,bevel,r,len(treads[r]))
            t['step']=r
            treads[r].append((center,w,bevel))
        x+=length
# The guide rope wraps around each post, travels between them as a
# continuous catenary-like lead, then runs out to a short tucked end.
# The UV chart follows strand pitch along actual arc length. Reuse it on
# the smaller boat fenders so the twist is attached in local coordinates.
material('hawser','#826643',.847,0)
material('peened','#825738',.419,.793)
def lay(name,points,r,closed=False,n=9):
    o=path(name,points,r,'hawser',closed,n)
    data=o.data;layer=data.uv_layers.active
    along=[0.]
    for a,b in zip(points,points[1:]+points[:1]):
        along.append(along[-1]+(Vector(b)-Vector(a)).length/(2*pi*r))
    if closed:
        repeat=max(1,round(along[-1]))
        along=[x*repeat/along[-1] for x in along]
    for face in data.polygons:
        vi=[data.loops[j].vertex_index for j in face.loop_indices]
        ring=[u//n for u in vi];strand=[u%n for u in vi]
        across=max(strand)-min(strand)>1
        turn=max(ring)-min(ring)>1
        for j,u,v in zip(face.loop_indices,ring,strand):
            if turn and u==0:u=len(points)
            if across and v==0:v=n
            layer.data[j].uv=(along[u],v/n)
    return o

for x in [-5.99,-3.133,3.756,6.297]:
    for z,top in [(2.44,.64),(3.63,.025)]:
        box('Landing pier',(x,(top-.32)/2,z),(.45,top+.32,.513),'moss',.016)
        rod('Mooring post',(x,-.48,z+.29),(x,top+.446,z+.29),.108,'blackwood',16,.098)
        rod('Sleeve',(x,top+.365,z+.29),(x,top+.451,z+.29),.104,'peened',48,.101)
        for h,r in [(.369,.104),(.393,.104),(.441,.103),(.449,.101)]:
            loop('Peened rim',(x,top+h,z+.29),r,.0029,'darkBronze','xz',36)
        for i in range(7):
            angle=2*pi*i/7
            ball('Post rivet',(x+cos(angle)*.103,top+.381,z+.29+sin(angle)*.103),(.005,.005,.005),'copper',10,6)
        rod('Brass plug',(x,top+.446,z+.29),(x,top+.453,z+.29),.076,'darkBronze',32,.074)
    sag=.089+.034*cos(4.68*x);twist=.01418
    pts=[]
    for k in range(-105,1):
        a=k*pi/18;u=-a/(2*pi)
        slack=.1138+.0013*sin(5*a+x)
        pts.append((x+slack*cos(a),.8174+u*.0291+.0029*cos(a)+.003*sin(2*a+x),2.73+slack*sin(a)))
    for j in range(1,39):
        t=j/39;e=t*t*(3-2*t)
        h=.8203-.539*e-(sag+.106)*sin(t*pi)**1.62
        pts.append((x+.114+.0147*sin(t*pi)*sin(4*x)+.003*cos(12*t+x),h,2.73+1.19*t))
    for k in range(97):
        a=k*pi/18;u=a/(2*pi)
        slack=.1136+.0017*sin(3*a+x)
        pts.append((x+slack*cos(a),.2813-u*.0299+.0019*sin(2*a+x),3.92+slack*sin(a)))
    v=Vector(pts[-1])
    for j in range(1,14):
        t=j/13
        pts.append(tuple(v+Vector((-.026*t+.022*sin(pi*t),-.153*t**1.87,-.086*t+.028*t*t))))
    lay('Mooring line',pts,twist,False,11)
    for j in range(3):
        a=v+Vector((-.004+.003*j,-.144,-.057))
        path('Unravelled end',[a,a+Vector((.019*(j-1),-.017,.007)),a+Vector((.014*(j-1),-.034-.014*j,.028))],.0024,'rope',False,4)
# Behind the counter. Planks, drainage, threshold, mortices, corner posts.
for k in range(21):
    z=-1.258-(k+.5)*.172
    for x in [-3.46,3.46]:wood('Interior floor',(x,F-.044,z),(6.913,.087,.169),'deck',.0026)
# Close the full attic under the same nine pitch segments used above.
# The back edge of the slate is at z = -4.996. Do not extend a square
# wall above the falling front pitch or leave a triangle of sky inside.
def soffit(z):
    t=max(0,min(1,(z+4.996)/6.573))
    return 3.87+1.465*(1.-t)**1.29-.053
box('Rear lime wall',(0,3.066,-4.9),(14.06,4.34,.189),'plaster',.011)
wood('Wall plate',(0,5.203,-4.901),(14.169,.104,.217),'beam',.007)
for side in [-1,1]:
    steps=[-4.94]+[-4.996+6.573*k/9 for k in range(1,6)]+[-1.105]
    vv=[];ff=[]
    for i,z in enumerate(steps):
        for xx in [-.086,.086]:
            vv.extend([(side*6.95+xx,4.209,z),(side*6.95+xx,soffit(z),z)])
        if i:
            a=4*i
            for u,v in [(0,2),(2,3),(3,1),(1,0)]:ff.append((a-4+u,a-4+v,a+v,a+u))
    n=len(vv)
    ff.extend([(0,1,3,2),(n-4,n-2,n-1,n-3)])
    mesh('Gable infill',vv,ff,'plaster')
    wood('Gable beam',(side*6.916,4.218,-3.017),(.213,.149,3.833),'blackwood',.007)
for sign,name in [(-1,'WestPanel'),(1,'EastPanel')]:
    x=sign*6.95
    # Sliding doors lead into short side passages. The seating is placed
    # so the aisle remains clear when a guest enters or leaves a table.
    for z,length in [(-4.571,.492),(-2.143,2.076)]:
        box('Side wall',(x,2.57,z),(.176,3.329,length),'plaster',.009)
    box('Side lintel',(x,3.59,-3.755),(.184,1.292,1.174),'plaster',.006)
    for z in [-4.327,-3.181]:
        wood('Side jamb',(x,1.993,z),(.234,2.127,.134),'blackwood',.007)
        box('Passage',(x+sign*1.797,1.973,z), (3.613,2.262,.108),'plaster',.003)
    wood('Threshold',(x,.969,-3.752),(.302,.03,1.146),'lightwood',.009)
    wood('Side head',(x,3.086,-3.752),(.263,.165,1.315),'blackwood',.007)
    wood('Passage end',(x+sign*3.547,1.963,-3.755),(.134,2.371,1.177),'blackwood')
    for y in [.894,3.2]:box('Passage floor',(x+sign*1.787,y,-3.754),(3.609,.132,1.169),'slate',.007)
    px=x-sign*.157
    panel=group(name,(px,.97,-3.754));first=len(scene.objects)
    for j in range(8):
        z=-3.754+(j-3.5)*.144
        wood('Painted door',(px,2.003,z),(.054,2.074,.143),'lattice',.0041)
    for y in [1.052,1.803,2.902]:
        wood('Door bar',(px-.047*sign,y,-3.754),(.052,.108,1.146),'beam',.006)
    rod('Door ring',(px-.068*sign,1.777,-3.448),(px-.092*sign,1.777,-3.448),.043,'copper',16)
    attach(panel,first)
for x in [-6.8,-4.18,-2.017,0,2.166,4.05,6.8]:
    wood('Rear joinery',(x,2.747,-4.779),(.132,3.622,.164),'beam',.008)
for x0,x1 in [(-7.0,-3.79),(-2.31,-1.735),(1.735,2.48),(3.98,7)]:
    x=(x1+x0)*.5;w=x1-x0
    box('Plaster infill',(x,2.601,wall),(w,3.264,.19),'plaster',.007)
    box('Water table',(x,1.175,wall+.047),(w,.42,.224),'moss',.017)
    wood('Skirt',(x,1.424,wall+.128),(w,.088,.094),'beam',.005)
    for u in range(max(1,int(w/.447))):
        rod('Open batten',(x0+.082+u*.457,1.473,wall+.115),(x0+.082+u*.457,3.328,wall+.115),.024,'lattice',10)
for x in [-3.066,3.23]:
    w=1.49
    wood('Door saddle',(x,F+.023,wall),(w,.05,.327),'blackwood',.009)
    wood('Door opening lintel',(x,3.406,wall),(w,.232,.309),'beam',.012)
    for dy in [-.073,.073]:
        rod('Bronze strip',(x-w/2,F+.051,wall+dy),(x+w/2,F+.051,wall+dy),.007,'darkBronze')
for x in [-6.796,-3.792,-2.308,-1.734,1.734,2.482,3.986,6.796]:
    wood('Inner upright',(x,2.579,wall),(.123,3.24,.229),'beam',.007)
    for y in [1.07,3.289]:
        box('Iron hoop',(x,y,wall),(.135,.049,.24),'darkBronze',.003)
for x in [-6.4,-5.266,-2.29,2.054,4.72,6.44]:
    z=.948
    box('Column pad',(x,F+.097,z),(.373,.194,.372),'slate',.017)
    lathe('Lotus foot',(x,F+.188,z),[(.155,0),(.157,.047),(.136,.056),(.12,.093),(.126,.122),(.109,.142)],'cobbles',32)
    depth=3.694-F-.281
    shaft=lathe('Porch post',(x,F+.281,z),[(.111,0),(.099,depth)],'beam',40)
    # Wrap one continuous length of wood around the pillar.
    for p in shaft.data.polygons:
        for li in p.loop_indices:
            n=shaft.data.loops[li].vertex_index
            u=1. if p.index==39 and n%40==0 else (n%40)/40
            shaft.data.uv_layers.active.data[li].uv=(.773*x-u*.45,(n//40)*depth/1.48)
    for y in [1.283,1.318,3.18,3.38]:
        r=.111-.012*(y-F-.281)/depth
        lathe('Copper band',(x,y,z),[(r-.002,0),(r+.005,0),(r+.007,.002),(r+.007,.022),(r+.005,.024),(r-.002,.024)],'darkBronze',30)
    for sg in [-1,1]:
        wood('Bracket arm',(x+sg*.194,3.398,z),(.584,.113,.109),'blackwood',.006,(0,0,.572*sg))
    for k in range(3):
        wood('Bracket block',(x,3.482+.078*k,z),(.316+.198*k,.078,.138+.069*k),'beam',.005)
    wood('Porch tie',(x,3.71,-.81),(.156,.197,3.928),'blackwood',.008)
for y,z,s in [(3.674,.946,.183),(3.516,wall,.252),(3.78,-4.35,.174),(3.294,wall,.117)]:
    wood('Lintel',(0,y,z),(14.568,s,.216),'beam',.009)
box('Transom',(0,3.938,wall),(14,.73,.154),'plaster',.009)
wood('Inside plate',(0,4.246,wall-.019),(14.08,.131,.229),'beam',.006)
awning(-7.43,7.43,-4.996,1.577,3.87,5.335)
# Deep window, joinery on both sides and bronze hardware.
box('Half wall',(0,1.354,wall),(3.429,.789,.164),'plaster',.011)
for z in [wall-.114,wall+.114]:
    for x in [-1.58,-.844,-.062,.741,1.578]:
        wood('Panel stile',(x,1.386,z),(.056,.717,.065),'lattice',.005)
    for y in [1.062,1.689]:wood('Panel rail',(0,y,z),(3.394,.08,.081),'lattice',.005)
wood('Service sill',(0,1.769,wall),(3.6,.092,.451),'lightwood',.012)
for side in [-1,1]:
    start=side*1.64
    hinge=group('ShutterL' if side<0 else 'ShutterR',(start,1.837,wall+.206))
    first=len(scene.objects)
    width=.793;x=start-side*width*.5;z=wall+.166
    for k in [-1,1]:
        wood('Lacquer stile',(x+k*(width/2-.035),2.536,z),(.07,1.391,.071),'lattice',.004)
        wood('Glazing bead',(x+k*(width/2-.073),2.538,z+.012),(.014,1.346,.038),'beam',.002)
    for y in [1.893,2.244,2.982,3.184]:
        wood('Lacquer rail',(x,y,z),(width-.091,.097 if y<2 else .06,.065),'lattice',.005)
    wood('Carved panel',(x,2.09,z),(width-.131,.337,.043),'lattice',.003)
    box('Crystal pane',(x,2.733,z),(width-.133,.893,.009),'glass',.002)
    for i in range(-2,3):
        wood('Lattice bar',(x+.124*i,2.704,z+.019),(.019,.889,.026),'lattice',.0025)
    for i in range(-2,3):
        wood('Transverse lattice',(x,2.684+i*.146,z+.018),(.651,.019,.028),'lattice',.0021)
    for dx in [-.248,0,.248]:
        for y in [2.394,2.973]:
            wood('Meander',(x+dx,y,z+.028),(.088,.088,.019),'lattice',.003,(0,0,pi*.25))
            peg('Rivet',(x+dx,y,z+.04),.008,'copper')
    for y in [2.003,3.019]:
        xx=start-side*.119
        wood('Hinge strap',(xx,y,z+.039),(.252,.053,.0175),'copper',.003)
        ball('Strap tip',(xx-.123*side,y,z+.048),(.04,.036,.006),'copper',16,8)
        for d in [.056,.191,.238]:peg('Peened stud',(start-side*d,y,z+.051),.008,'darkBronze')
    x=start-side*(width-.073)
    box('Escutcheon',(x,2.183,z+.0395),(.088,.212,.014),'copper',.006)
    if relief_meshes:inlay((x,2.183,z+.04653))
    for y in [2.105,2.246]:
        peg('Grip rivet',(x,y,z+.055),.013,'darkBronze')
        rod('Bail collar',(x,y,z+.043),(x,y,z+.071),.0122,'copper',22,.0099)
        loop('Retaining ring',(x,y,z+.062),.012,.0019,'darkBronze','xy',26)
    bail=[(x,2.246,z+.052),(x,2.246,z+.083)]
    for j in range(1,13):
        a=j*pi/24
        bail.append((x,2.218+.028*cos(a),z+.083+.028*sin(a)))
    for j in range(13):
        a=j*pi/24
        bail.append((x,2.133-.028*sin(a),z+.083+.028*cos(a)))
    bail.append((x,2.105,z+.052))
    path('Bronze bail',bail,.0092,'copper',False,18)
    for yy in [2.137,2.143,2.208,2.214]:loop('Incised hoop',(x,yy,z+.111),.0092,.000826,'gold','xz',24)
    for y in [2.093,2.274]:
        peg('Screw',(x,y,z+.048),.006,'darkBronze')
        box('Cut slot',(x,y,z+.052),(.0089,.0015,.00046),'coal',.00021,(0,0,.382))
    attach(hinge,first)
    for y in [2.003,3.019]:
        rod('Hinge pin',(start,y-.084,z+.04),(start,y+.084,z+.04),.024,'darkBronze',16)
        for k in [-1,1]:
            # The pin is captive in the outer leaves. Clear the rotating
            # strap by fitting the two fixed hinge ends above and below it.
            wood('Hinge shoe',(start+side*.091,y+k*.056,z-.077),(.096,.054,.061),'darkBronze',.005)
            rod('Hinge return',(start+side*.091,y+k*.056,z-.075),(start+side*.087,y+k*.056,z+.04),.017,'copper',12)
            rod('Hinge socket',(start+side*.088,y+k*.056,z+.04),(start,y+k*.056,z+.04),.017,'darkBronze',12)
            ball('End cap',(start,y+k*.086,z+.04),(.024,.022,.024),'copper',16,8)
    # A split heading hangs from eight moving rings. The warp below
    # the tie falls under its own weight. The inner edge is shorter:
    # more of it has been pulled across the opening above the knot.
    # Keep the same row at the tie and at each of the tabs on both faces.
    nx=112;ny=64;bound=25
    verts=[];faces=[]
    for j in range(ny+1):
        low=max(0.,(bound-j)/bound);high=max(0.,(j-bound)/(ny-bound))
        pull=high*high*(2.61-1.61*high)
        drop=low*low*(2.78-1.78*low)
        loose=drop+pull
        head=high**6
        width=.139+pull*(.567+.021*side)+drop*(.195+.055*side)
        for i in range(nx+1):
            u=i/nx
            wave=14*pi*u
            phase=wave+(1.-head)*(.81*sin(13.74*u+5.*high+2.51*low+side)
                    +.583*sin(6.44*u+6.05*low-2.1*high+side*1.632)+.392*cos(26.3*u+side+low*4.736))
            sweep=.011*sin(7.97*u+side)+.0061*sin(19.1*u-1.43*side)
            edgeWind=.016*(side-.43)*sin(low*2.5)*drop+.0112*sin(3.18*high+side)*pull*(1.-head)
            x=side*(1.6085-width*u+loose*sweep+edgeWind)
            lift=(.508-.006*side)-(.124+.031*side)*u*u-.0134*u
            y=2.374+high*.769-low*lift
            y-=head*(.0088+.0025*side)*(.5-.5*cos(wave))
            y+=drop*(.0091*sin(phase-.517)+.0048*cos(12.5*u+side+.35*phase)+.0083*sin(10.7*u+side*2.35))
            y+=.00416*sin(1.61*phase+.37)*(1.-loose)
            # Irregular, asymmetric ridges. High-frequency crumples near
            # the waist die out at the pinned heading and weighted edge.
            crush=math.exp(-((high+low-.144)/.21)**2)
            radius=(.021+.028*pull+.015*drop)*(.941-.146*cos(2*pi*u))
            radius+=loose*(.0069*sin(18.671*u+side*1.672-4.4*high)+.0045*cos(24.16*u-3.91*low+side))
            ridge=sin(phase)+(.126+.147*crush)*(sin(2.*phase-.634)+.27)
            z=wall-.038-.063*pull-.043*drop+radius*ridge
            z+=(.0068*sin(phase*1.93+11.51*high-.371*side)+.00392*cos(28.*u+11.*low))*crush
            z+=.019*sin(pi*high)*sin(7.8*u+1.86*side)+.024*drop*sin(5.8*u+3.11*low+side)
            z+=.0091*sin(23.7*high-4.3*u+side)*sin(high*pi)*(.56+.44*sin(5.*u+1.77))
            z+=.00683*sin(22.1*low+8.77*u)*sin(low*pi)
            if j==ny and not i%16:z=wall-.101
            verts.append((x,y,z))
            if i and j:
                a=j*(nx+1)+i;faces.append((a-1,a,a-nx-1,a-nx-2))
    # Integrate the laid-out warp and weft, not the projected box of
    # each triangle. This atlas survives the editable solidify modifier.
    def seam_distance(i,j):
        return (Vector(verts[i])-Vector(verts[j])).length
    weft=[0.];warp=[0.]
    for i in range(1,nx+1):
        weft.append(weft[-1]+sum(seam_distance(j*(nx+1)+i-1,j*(nx+1)+i) for j in range(ny+1)))
    for j in range(1,ny+1):
        warp.append(warp[-1]+sum(seam_distance((j-1)*(nx+1)+i,j*(nx+1)+i) for i in range(nx+1)))
    silk=mesh('Curtain',verts,faces,'silk',smooth=True)
    tex=silk.data.uv_layers.active.data
    for l in silk.data.loops:
        j,i=divmod(l.vertex_index,nx+1)
        tex[l.index].uv=(weft[i]/weft[-1],warp[j]/warp[-1])
    silk['dynamic']=True
    silk['patternUV']=True
    silk['patternRimTriangles']=4*(nx+ny)
    silk['tieV']=warp[bound]/warp[-1]
    mod=silk.modifiers.new('Hem thickness','SOLIDIFY');mod.thickness=.00142;mod.offset=0.
    for k in [0,nx]:
        pipe=path('Bound silk edge',[verts[j*(nx+1)+k] for j in range(ny+1)],.00263,'selvedge')
        pipe['dynamic']=True
    for name,points in [('Silk hem',verts[:nx+1]),('Silk heading',verts[-nx-1:])]:
        pipe=path(name,points,.00307,'selvedge')
        pipe['dynamic']=True
    for i in range(0,nx+1,16):
        x,y,z=verts[ny*(nx+1)+i]
        loop('Curtain eye',(x,3.192,z),.025,.00355,'copper','yz',48)
        # A single woven, folded tab loops over the lower arc. Shape
        # the flattened cross-section around the ring, then sew the
        # two ends together into the doubled silk heading.
        line=[(y-.006,-.00048),(y,-.00324),(3.159,-.00585),(3.165,-.00533)]
        line.extend((3.167+.00434*sin(m*pi/12),-.00519*cos(m*pi/12)) for m in range(13))
        line.extend([(3.165,.00533),(3.159,.00585),(y,.00324),(y-.006,.00048)])
        ribbon=[];stitches=[];steps=12
        for k,(h,w) in enumerate(line):
            tangent=(Vector(line[min(k+1,len(line)-1)])-Vector(line[max(0,k-1)])).normalized()
            width=.00664+.00127*math.exp(-((y-h)/.007)**2)
            for n in range(steps):
                a=2*pi*n/steps
                across=math.copysign(abs(cos(a))**.54,cos(a))
                depth=.00106*math.copysign(abs(sin(a))**.61,sin(a))
                ribbon.append((x+width*across,h-depth*tangent.y,z+w+depth*tangent.x))
                if k:
                    u=k*steps+n;v=k*steps+(n+1)%steps
                    stitches.append((u-steps,v-steps,v,u))
        stitches.extend([tuple(range(steps-1,-1,-1)),tuple(range(len(ribbon)-steps,len(ribbon)))])
        mesh('Heading tab',ribbon,stitches,'selvedge',smooth=True)
    rod('Rod socket',(side*1.654,3.196,wall-.101),(side*1.709,3.196,wall-.101),.0288,'darkBronze',22)
    loop('Socket bead',(side*1.659,3.196,wall-.101),.02827,.0029,'copper','yz',31)
    # Triple silk tie with a return loop. Place the tassel on the inner
    # edge of the tie, where gravity lets it hang in front of the cloth.
    cx=side*1.539;cy=2.374;cz=wall-.038
    for b in range(3):
        points=[]
        for j in range(54):
            a=2*pi*j/54
            points.append((cx+side*.091*cos(a),cy+(b-1)*.011+.0064*sin(a)+.0083*cos(a),cz+.043*sin(a)))
        path('Plait',points,.006,'damask',True,9)
    # Keeper and return cord loop over a hook anchored in the jamb.
    rod('Tie hook',(side*1.735,cy+.022,cz),(side*1.621,cy+.013,cz),.0075,'copper',12)
    path('Tie clasp',[(side*1.642,cy+.015,cz),(side*1.615,cy-.006,cz+.007),(side*1.604,cy+.019,cz+.033)],.0067,'damask')
    tx=side*1.436;tz=wall+.009
    path('Tie loop',[(tx+side*.041,cy,cz+.04),(tx,cy-.009,tz),(tx-side*.018,cy-.023,tz+.006),(tx-side*.019,cy-.047,tz+.014),(tx-side*.004,cy-.069,tz+.018)],.0048,'damask')
    path('Tie return',[(tx+side*.027,cy-.011,cz+.04),(tx+side*.012,cy-.016,tz+.008),(tx+side*.002,cy-.047,tz+.021),(tx-side*.004,cy-.066,tz+.018)],.00374,'damask')
    for i in [-1,1]:
        loop('Cord knot',(tx+side*.013*i,cy-.018,tz+.008),.0124,.0042,'damask','xy',17)
    tx-=side*.006;tz+=.02
    ball('Cinnabar bead',(tx,cy-.069,tz),(.0125,.015,.0125),'lacquer',23,13)
    # The gold wire seats against the bead or the varying turned profile.
    for offset,size in zip([.056,.082,.088,.092,.098,.113,.119,.123],[.0067,.0114,.013,.0139,.0166,.0152,.0181,.0178]):
        loop('Tassel band',(tx,cy-offset,tz),size,.00192,'gold','xz',22)
    lathe('Tassel cap',(tx,cy-.127,tz),[(.0167,0),(.018,.0091),(.015,.014),(.019,.025),(.014,.034),(.011,.048),(.008,.05)],'damask',28)
    for c,key in enumerate(['damask','sienna','ruby']):
        hangs=[]
        for j in range(25):
            phi=(j*3+c)*2.39996+side*1.454
            r=.0162*(.23+.77*abs(sin(1.795*j+2.79*c)))
            pts=[];faces=[]
            for k in range(8):
                t=k/7.
                v=r*(1.+.63*t)
                x=tx+cos(phi)*v+(.009*side+.007*sin(phi*31))*t*t
                z=tz+sin(phi)*v+.012*t+.009*t*t+.0021*sin(t*3.74+phi)*t
                y=cy-.125-t*(.111+.0081*sin(phi*22.568)+.014*cos(phi*4.122))
                for i in range(5):
                    a=i*2*pi/5+phi
                    width=.00213*(1.-.731*t**5)
                    pts.append((x+width*cos(a),y,z+width*sin(a)))
                    if k:
                        b=k*5+i;n=k*5+(i+1)%5
                        faces.append((b-5,n-5,n,b))
            hangs.append((pts,faces))
        cluster('Swinging fringe',hangs,key,True)
rod('Curtain rod',(-1.678,3.196,wall-.101),(1.678,3.196,wall-.101),.01756,'darkBronze',32)

# Joinery and tea service
def bench(x,z,w,d,h,top='lightwood',base='blackwood',floor=F):
    height=floor+h
    n=max(1,round(d/.163));b=d/n
    for j in range(n):
        wood('Tongue and groove',(x,height-.022,z+(j-(n-1)/2)*b),(w,.044,b-.0014),top,.005)
    for zz in [-1,1]:
        v=z+(d/2-.051)*zz
        wood('Apron',(x,height-.08,v),(w-.07,.081,.036),base,.006)
        wood('Bead',(x,height-.114,v+zz*.017),(w-.08,.012,.012),'beam',.003)
        wood('Stretcher',(x,floor+h*.293,v),(w-.103,.039,.034),base,.004)
        for xx in [-1,1]:
            u=x+(w/2-.064)*xx
            wood('Table leg',(u,floor+(h-.052)/2,v),(.059,h-.052,.059),base,.006)
            wood('Ferrule',(u,floor+.022,v),(.061,.042,.061),'darkBronze',.003)
            peg('Tenon',(u,height-.082,v+.031),.007,'umber')
            wood('Knee',(u-xx*.047,height-.144,v),(.037,.171,.026),base,.005,(0,0,-xx*.7))
    for xx in [-1,1]:
        u=x+(w/2-.063)*xx
        for y in [floor+h*.394,height-.0644]:wood('Side stretcher',(u,y,z),(.036,.043,d-.096),base,.005)
def cup(x,y,z,r=.053,liquid=True,mat='china'):
    profile=[(.001,0),(.51,0),(.53,.086),(.48,.134),(.69,.209),(.874,.45),(.962,.783),(1,.89),(.989,.931),(.934,.919),(.922,.79),(.82,.47),(.593,.271),(.1,.153),(.001,.153)]
    lathe('Teacup',(x,y,z),[(a*r,b*r) for a,b in profile],mat,58)
    loop('Gilt rim',(x,y+.906*r,z),.98*r,.00135,'gold','xz',56)
    loop('Celadon foot',(x,y+.098*r,z),.513*r,.00087,'gold','xz',32)
    if liquid:
        # Physical lip climbing the glazed stoneware. Radial coordinates survive
        # batching and continue to move with the handled cup. One closed centre.
        levels=[(.192,.696),(.486,.696),(.736,.696),(.849,.696),(.87,.699),(.881,.705),(.894,.725)]
        v=[(0,.696*r,0)];faces=[]
        for j,(a,b) in enumerate(levels):
            for i in range(64):
                t=i*pi/32
                v.append((r*a*cos(t),b*r,r*a*sin(t)))
                x0=1+j*64+i;x1=1+j*64+(i+1)%64
                faces.append((0,x1,x0) if not j else (x0-64,x1-64,x1,x0))
        tea=mesh('Tea',(v),faces,'tea',(x,y,z),smooth=True)
        uv=tea.data.uv_layers.active
        for i,loop_id in enumerate(tea.data.loops):
            u,b,w=v[loop_id.vertex_index];uv.data[i].uv=(.5+.54*u/r,.5-.54*w/r)
        # Tea dust and the three small bubbles collect near the rim.
        for i in range(3):
            d=2.167+.093*i+.3*sin(4.7*x)
            rad=r*(.0141-.00246*i)
            ball('Infusion bead',(x+cos(d)*.841*r,y+.697*r,z+sin(d)*.841*r),(rad,.44*rad,rad),'tea',9,5)
def pot(x,y,z,r=.085,mat='earthenware'):
    # Thrown clay. The top of the body returns down the inner wall. The lid
    # seats on its own flange with a daylight joint, a shoulder, and a vent.
    def turn(name,profile,m=mat,n=73):
        return lathe(name,(x,y,z),[(a*r,b*r) for a,b in profile],m,n)
    turn('Teapot',[(.001,.034),(.485,.034),(.492,.003),(.547,0),(.568,.007),(.574,.092),(.629,.13),(.746,.182),(.833,.257),(.917,.36),(.975,.486),(1,.624),(.998,.723),(.961,.871),(.908,.967),(.846,1.048),(.767,1.117),(.674,1.164),(.615,1.179),(.591,1.198),(.591,1.223),(.566,1.231),(.515,1.231),(.496,1.214),(.489,1.164),(.679,1.072),(.81,.951),(.88,.806),(.918,.668),(.871,.493),(.806,.388),(.724,.268),(.511,.132),(.003,.108)])
    turn('Pot lid',[(.002,1.149),(.442,1.135),(.472,1.136),(.477,1.24),(.597,1.241),(.627,1.252),(.633,1.286),(.614,1.304),(.511,1.331),(.407,1.37),(.263,1.392),(.129,1.398),(.005,1.397)])
    turn('Moulded finial',[(.011,1.385),(.15,1.393),(.164,1.416),(.12,1.438),(.14,1.471),(.174,1.49),(.177,1.551),(.151,1.59),(.108,1.617),(.053,1.635),(.001,1.637)])
    for h,d,m in [(1.227,.563,'darkBronze'),(1.303,.583,'zinc'),(.077,.569,'darkBronze')]:
        loop('Inlaid line',(x,y+h*r,z),d*r,.000646,m,'xz',58)
    # Inlay a little bamboo spray into the thrown surface. Follow all
    # shoulders of the profile to avoid floating marks on the silhouette.
    def contour(h):
        knots=[(.36,.917),(.486,.975),(.624,1.),(.723,.998),(.871,.961),(.967,.908),(1.048,.846)]
        for (p,u),(q,v) in zip(knots,knots[1:]):
            if p<=h<=q:return u+(v-u)*(h-p)/(q-p)
        raise ValueError('slip painting outside profile')
    def brush(a,h,dx,dh,bow,wd,twig=False):
        v=[];f=[];l=math.hypot(dx,dh)
        for i in range(16):
            t=i/15;w=wd*(.189+.811*(sin(pi*t)**.61 if not twig else 1.-.864*t))
            for j in [-1,0,1]:
                sag=bow*sin(pi*t)+w*j
                az=a+dx*t+sag*dh/l;height=h+dh*t-sag*dx/l
                rr=(contour(height)+(.00461 if not twig else .0035)+.00177*(j==0))*r
                v.append((x+cos(az)*rr,y+height*r,z+sin(az)*rr))
            if i:
                k=3*i;f.extend([(k-3,k-2,k+1,k),(k-2,k-1,k+2,k+1)])
        return v,f
    sprigs=[brush(.873,.537,.761,.29,.057,.0097,True),brush(1.231,.616,.213,.044,-.031,.006,True)]
    for u,h,p,q,k,b in [(.945,.545,-.161,.09,.047,.015),(.989,.559,-.084,.228,-.037,.018),
      (1.093,.568,.157,-.137,.034,.021),(1.215,.596,-.029,.317,.048,.028),
      (1.256,.609,.203,-.146,-.044,.021),(1.349,.665,.072,.255,-.031,.018),
      (1.392,.685,.277,-.097,.027,.022),(1.49,.744,.306,.019,.034,.018),
      (1.537,.764,.125,.195,.043,.015),(1.61,.803,.218,.133,-.014,.012)]:
        sprigs.append(brush(u,h,p,q,k,b))
    cluster('Slip painted bamboo',sprigs,'gold' if mat=='celadon' else 'slip',True)
    path('Handle',[(x+r*(.662+.88*sin(t)),y+r*(.722+.386*cos(t)),z) for t in [pi*i/37 for i in range(38)]],r*.086,mat,False,15)
    # Variable section sweep. Turn over the rim and follow the bore back
    # into the body. Open end faces and a painted circle would read flat.
    spine=[(.77,.458,.197),(.896,.503,.19),(1.008,.555,.156),(1.106,.605,.139),(1.189,.679,.123),(1.273,.793,.114),(1.355,.918,.106),(1.429,1.027,.101),(1.491,1.104,.097),(1.566,1.172,.094),(1.645,1.228,.093),(1.707,1.258,.097),(1.755,1.277,.113)]
    section=[]
    for k,(a,b,rad) in enumerate(spine):
        prev=spine[max(0,k-1)];nxt=spine[min(k+1,len(spine)-1)]
        n=Vector((nxt[1]-prev[1],nxt[0]-prev[0],0.)).normalized()
        section.append((Vector((x-r*a,y+b*r,z)),n,r*rad))
    centre,axis,last=section[-1]
    tangent=Vector((-axis.y,axis.x,0.))
    lip=[(centre+tangent*r*.007,axis,last-r*.008),(centre+tangent*r*.008,axis,last-r*.025)]
    vv=[];ff=[];m=24
    for k,(origin,normal,rad) in enumerate(section+lip+[(o,n,ra-.032*r) for o,n,ra in reversed(section)]):
        for i in range(m):
            a=i*2*pi/m
            vv.append(tuple(origin+rad*(cos(a)*normal+Vector((0,0,sin(a)*1.047)))))
            if k:
                b=k*m+i;d=k*m+(i+1)%m
                ff.append((b-m,d-m,d,b))
    spout=mesh('Spout bore',vv,ff,mat,smooth=True)
    spout.data.materials.append(bpy.data.materials['bore'])
    for poly in spout.data.polygons:
        if poly.index>=(len(section)+2)*m:poly.material_index=1
    # Fired thumb rests blended into handle ends.
    for dx,h,rw in [(.801,1.077,.133),(.939,.36,.159)]:
        ball('Handle pad',(x+dx*r,y+h*r,z),(rw*r,.093*r,.103*r),mat,29,11)
def tray(x,y,z):
    wood('Tea boat',(x,y+.018,z),(.528,.035,.334),'blackwood',.008)
    for dz in [-.149,.149]:wood('Lip',(x,y+.043,z+dz),(.529,.03,.028),'beam',.004)
    for dx in [-.247,.247]:wood('Lip',(x+dx,y+.043,z),(.029,.03,.333),'beam',.004)
    for j in range(9):wood('Tea slat',(x,y+.037,z+(j-4)*.03),(.477,.011,.026),'lightwood',.002)
    pot(x+.087,y+.0425,z-.023,.078)
    cup(x-.121,y+.0425,z+.071,.052)
    cup(x-.121,y+.0425,z-.061,.05,False,'celadon')
def planter(x,y,z,r=.23,h=.316):
    lathe('Glazed stoneware',(x,y,z),[(a*r,b*h) for a,b in [(.49,0),(.787,0),(.797,.063),(.729,.11),(.86,.29),(.96,.743),(.936,.89),(1,.891),(.986,1),(.872,.99),(.864,.87),(.681,.098)]],'pottery',58)
    # Surface just below the rim. Keep chips embedded in the mound, including
    # the outermost pebbles. A private RNG leaves the rest of the world unchanged.
    earth=random.Random(cfg['seed']+round((x+7)*1024)+round(z*19))
    def ground(t):return y+.879*h+.067*r*(1.-t*t)
    a=.881*r
    lathe('Soil',(x,y,z),[(max(.0001,a*t),ground(t)-y) for t in [1,.79,.51,.28,.09,.001]],'soil',36)
    parts={'mineral':[],'soil':[],'tealichen':[],'twigs':[]}
    for n in range(133):
        t=earth.random()**.53*.944
        d=earth.uniform(0,2*pi)
        px=x+a*t*cos(d);pz=z+a*t*sin(d);py=ground(t)
        hue=earth.choices(list(parts),[16,45,25,14])[0]
        rad=earth.uniform(.019,.055)*r
        if hue=='twigs':
            ax=earth.uniform(0,pi);sx=rad*cos(ax);sz=rad*sin(ax)
            parts[hue].append(cylinder((px-sx,py-.001,pz-sz),(px+sx,py+.001,pz+sz),rad*.327,5,rad*.236))
        else:
            if hue=='tealichen':rad*=1.286
            roll=earth.uniform(0,2*pi)
            pts=[(px+rad*.14,py+rad*earth.uniform(.35,.88),pz),(px,py-rad*.47,pz)]
            for j in range(6):
                ang=roll+j*pi/3
                pts.append((px+rad*cos(ang),py+earth.uniform(-.16,.24)*rad,pz+rad*earth.uniform(.56,1.16)*sin(ang)))
            parts[hue].append((pts,[(i,2+j,2+(j+1)%6) for i in range(2) for j in range(6)]))
    for k,parts0 in parts.items():
        if parts0:cluster('Pot dressing '+k,parts0,k,True)
    def blade_strip(j,d,root,length,droop,wd):
        vs=[];fs=[];chart=[]
        direction=Vector((cos(d),0,sin(d)))
        cross=Vector((-sin(d),0,cos(d)))
        # Each lanceolate blade starts with a long petiole. As the tip
        # sags the midrib twists, so the lit edge changes along the blade.
        bias=sin(j*2.791+x*8.6+z*1.72)
        arch=.97+.166*cos(j*3.83+x*2.31)
        neck=.216+.073*bias
        stem=.002047*r/.23
        up=Vector((0,1,0))
        # A waxy leaf close to the viewer needs a smooth curved edge.
        # Taller interior leaves have narrower, less drooping blades. Growth
        # away from the masonry is redistributed into vertical extension.
        near=z<5.
        sections=24 if near else 14
        row=[-1,-.618,-.196,0,.196,.618,1] if near else [-1,-.53,0,.53,1]
        curl=sin(11.372*j+x*.947+2.53*z)
        droop*=.94+.117*curl
        stiffness=.927+.119*sin(j*7.442-z*.773)
        # Bound the reach on each side of the planter, with clearance for wind.
        if near:
            bounds=(-1.012,3.) if z>-1.24 else (-4.76,-1.492)
        else:bounds=(10.902,11.913)
        delta=direction.z*length*.735*arch
        room=(bounds[1]-root.z if delta>0 else root.z-bounds[0])-.036
        ratio=min(1.,max(.136,room)/max(.001,abs(delta)))
        if near and x< -5.71:
            cap=.307 if direction.x<0 else .391
            ratio=min(ratio,cap/max(.001,abs(direction.x)*length*.736*arch))
        # Petioles turn gradually before a wall. The tip carries just the
        # weight of its own blade, sometimes twisting back on itself.
        arch*=ratio
        droop*=.747+.253*ratio
        # A hanging blade may fall back onto a rim. Bound the tip at the
        # lip plus the blade's thickness, changing curvature, not cutting it.
        droop=min(droop,(1.199-(.12*h+.019)/length)/.98)
        for i in range(sections+1):
            t=i/sections
            t0=max(0.,(t-neck)/(1.-neck))
            swing=.043*bias*sin(2.614*t)*t+.037*curl*t0**2
            mid=root+direction*length*(.106*t+.628*t*t)*arch+cross*length*swing
            mid.y+=length*(1.286*t-droop*.98*t*t)-.087*length*t0**4
            tangent=(direction*(.106+1.256*t)*arch+up*(1.286-1.96*droop*t-.348*t0**3/(1.-neck))).normalized()
            twist=bias*(.131+.595*t)+.41*curl*t0*t0+.124*sin(7.98*t+j*.326)
            side=cross*cos(twist)+tangent.cross(cross)*sin(twist)
            normal=side.cross(tangent).normalized()
            blade=max(0.,sin(pi*t0))**(.68+.082*curl)*(1.232-.531*t0)
            width=stem*(1.-.91*t)+wd*(1.46+.182*bias)*blade*stiffness
            for u in row:
                edge=1.+.054*sin(12.2*t+j*1.9)*u+.059*sin(j+18.*t)*u*u
                # A small notch at the edge of a handful of mature leaves.
                nick=1. if j%6==2 and u*curl>0 else 0.
                edge-=nick*max(.0,1.-abs(t-.726-.14*bias)*18.4)*abs(u)**5*.278
                rib=.0028*(1.-t) if u==0 else 0.
                fold=.148*u*u+.062*abs(u)+.094*sin(17.8*t+2*j)*u*u*u+.069*cos(23*t+j)*abs(u)**3
                cup=width*fold
                vs.append(mid+side*(u*width*edge)+normal*(cup+rib))
                # Offset by an integer to vary vein spacing, speckles and
                # dry-edge colour per leaf without another texture lookup.
                chart.append(((u+1)*.5+2*j,t))
            if i:
                m=len(row);a=len(vs)-m
                for k in range(m-1):fs.append((a-m+k,a-m+1+k,a+1+k,a+k))
        return vs,fs,chart
    # Plant long leaves first. Retain the original six layout draws per blade
    # so that a petiole never changes the houses, equipment or camera course.
    samples=[]
    for j in range(42):
        d=rnd(0,pi*2);root=Vector((x+r*rnd(-.263,.264),y+h*.88,z+r*rnd(-.343,.343)))
        samples.append((j,d,root,r*rnd(.94,2.9),rnd(.41,1.08),r*rnd(.071,.118)))
    vs=[];fs=[];chart=[];occupied=[];checked=0;clashes=0;firstHits=0
    bloom=random.Random(cfg['seed']+round((x+36)*7201)+round(z*129))
    from mathutils.bvhtree import BVHTree
    for j,d,root,length,droop,wd in sorted(samples,key=lambda p:-p[3]):
        winner=100000
        for attempt in range(84 if z<5 else 42):
            if attempt:
                # Let a mature tip bow outward. Small leaves seek gaps
                # between the longer stems. No geometry is deleted.
                theta=d+attempt*2.399963+bloom.uniform(-.341,.341)
                eccentric=bloom.uniform(.067,.421)
                root2=Vector((x+r*(eccentric*cos(theta)+bloom.uniform(-.21,.21)),root.y,z+r*(eccentric*sin(theta)+bloom.uniform(-.21,.21))))
                extent=length*bloom.uniform(.889,1.071)
                petal=blade_strip(j,theta,root2,extent,bloom.uniform(.396,1.079),wd*bloom.uniform(.885,1.051))
            else:petal=blade_strip(j,d,root,length,droop,wd)
            points,faces1,uvs1=petal
            tree=BVHTree.FromPolygons(points,faces1,epsilon=.00038 if attempt<35 else .000071)
            cost=0
            for other in occupied:
                pairs=tree.overlap(other)
                if pairs:
                    cost+=len(pairs)+sum(12 for a,b in pairs if a>=.187*len(faces1) and b>=.187*len(faces1))
                    if cost>=winner:break
            checked+=1
            if not attempt:firstHits+=int(cost>0)
            if cost<winner:
                best=(petal,tree);winner=cost
                if not winner:break
        clashes+=int(winner>0)
        (vv,ff,tt),chosen=best
        offset=len(vs)
        fs.extend(tuple(offset+k for k in face) for face in ff)
        vs.extend(vv);chart.extend(tt);occupied.append(chosen)
    plant=mesh('Aspidistra',vs,fs,'fern',smooth=True)
    plant['leafAttempts']=checked;plant['initialOverlap']=firstHits;plant['overlap']=clashes
    tex=plant.data.uv_layers.active
    for loop in plant.data.loops:tex.data[loop.index].uv=chart[loop.vertex_index]
def lantern(name,x,y,z,r,h,mobile=False,shade='glow'):
    g=group(name,(x,y,z),mobile)
    first=len(scene.objects)
    # Bend all twelve battens against a monotone Hermite profile.
    # The measured stations at the hoop heights are interpolation knots.
    controls=[(.45,.08),(.72,.136),(.934,.238),(1,.42),(.996,.585),(.93,.743),(.734,.868),(.41,.92)]
    bands=(1,2,4,6)
    sec=[(c-a)/(d-b) for (a,b),(c,d) in zip(controls,controls[1:])]
    tangent=[sec[0]]
    for i in range(1,len(controls)-1):
        s,t=sec[i-1:i+1]
        l=controls[i][1]-controls[i-1][1]
        u=controls[i+1][1]-controls[i][1]
        tangent.append(0. if s*t<=0 else 3.*(l+u)/((2*u+l)/s+(u+2*l)/t))
    tangent.append(sec[-1])
    close=mobile or name in ['Prow oil lamp','Pendant']
    n=120 if mobile else 84 if close else 60
    steps=6 if mobile else 4 if close else 3
    profile=[]
    for i,((a,b),(c,d)) in enumerate(zip(controls,controls[1:])):
        for j in range(steps):
            t=j/steps
            R=a+(c-a)*t*t*(3-2*t)+(d-b)*t*(1-t)*(tangent[i]*(1-t)-t*tangent[i+1])
            assert min(a,c)-1e-8<=R<=max(a,c)+1e-8
            profile.append((R,b+(d-b)*t))
    profile.append(controls[-1])
    # Hang the silk between ribs. It meets each round hoop along a full
    # circle. The tension varies slightly from panel to panel in between.
    skin=lathe('Oiled silk',(x,y,z),[(r*a,h*b) for a,b in profile],shade,n)
    for v in skin.data.vertices:
        k,j=divmod(v.index,n)
        q=j*2*pi/n
        a,b=profile[k]
        db=min(abs(b-controls[m][1]) for m in bands)
        stretch=min(1.,db/.063)
        slack=(sin(6*q)**2)*stretch*stretch*(3-2*stretch)
        ripple=.0147+.0028*sin(5*q+13*b)+.0017*sin(7*q-31*b)
        v.co.x*=1.-slack*ripple
        v.co.y*=1.-slack*ripple
    skin.data.update()
    uv=skin.data.uv_layers.active
    for p in skin.data.polygons:
        for i in p.loop_indices:
            vi=skin.data.loops[i].vertex_index
            u=(vi%n)/n
            if vi%n==0 and p.index%n==n-1:u=1.
            uv.data[i].uv=(u,profile[vi//n][1])
    skin['silkRadius']=r
    skin['stations']=len(profile)
    skin['sectors']=n
    skin['profileHeight']=h
    skin['bandRows']=[i*steps for i in bands]
    for j in range(12):
        k=pi*j/6
        ribs=[(cos(k)*r*a,h*b,sin(k)*r*a) for a,b in profile]
        rib=path('Bamboo rib',ribs,.0021 if mobile else .0032,'darkBronze',False,8 if mobile else 6)
        rib.location=xyz((x,y,z))
    for index in bands:
        a,b=controls[index]
        # Place the circular binder outside the silk, still overlapping
        # the top of each vertical rib. Use the same local origin.
        gauge=.00173 if mobile else .00231
        binding=loop('Bound silk',(0.,0.,0.),r*a+gauge*.44,gauge,'reed','xz',n)
        binding.location=xyz((x,y+b*h,z))
    for start in [0,.883]:
        bore=.26 if start>.5 else .001
        turned=[(bore,0),(.566,0),(.607,.004),(.62,.014),(.613,.02),(.606,.023),(.603,.074),(.608,.082),(.619,.093),(.613,.102),(.59,.11),(.552,.112),(bore,.112),(bore,0)]
        lathe('Cap',(x,y+h*start,z),[(r*a,h*b) for a,b in turned],'lacquer',72 if mobile else 38)
        if start>.5:
            loop('Smoke hole',(x,y+h*.994,z),.266*r,.0025,'darkBronze','xz',48)
            loop('Crown beading',(x,y+h*.994,z),.542*r,.00101,'copper','xz',48)
            rod('Vent hearth',(x,y+.891*h,z),(x,y+.9*h,z),.271*r,'pitch',24)
            for k in range(-3,4):
                zz=k*.062*r;span=sqrt((r*.261)**2-zz*zz)
                rod('Vent rib',(x-span,y+h*.988,z+zz),(x+span,y+h*.988,z+zz),.00153,'darkBronze',7)
            if mobile:
                for k in range(16):
                    th=(k+.5)*pi/8
                    a=x+r*.397*cos(th);b=z+r*.397*sin(th)
                    ball('Crown rivet',(a,y+h*.994,b),(.00175,.00113,.00175),'copper',9,4)
        loop('Gilding',(x,y+h*(start+.077),z),r*.614,.0023,'copper','xz',36)
    rod('Collar',(x,y+.001,z),(x,y+.016,z),r*.663,'darkBronze',54 if mobile else 32)
    if mobile:
        for rr,height in [(.661,.005),(.651,.014)]:
            loop('Base tooling',(x,y+height,z),r*rr,.00108,'copper','xz',51)
        # Carrying bar centre is the exported grip. Two leather loops leave space for the fingers.
        for side in [-1,1]:
            path('Handle',[(x+.058*side,y+h*.944,z),(x+side*.087,y+h+.061,z),(x+side*.087,y+.501,z),(x+side*.077,y+.532,z)],.0043,'darkBronze',False,18)
            a=x+side*(.058+.029*(.05*h)/(.056*h+.061))
            loop('Bail ferrule',(a,y+h*.994,z),.007,.00253,'copper','xz',20)
            ball('Bail foot',(a,y+h*.995,z),(.007,.006,.007),'darkBronze',14,7)
        rod('Grip',(x-.092,y+.532,z),(x+.092,y+.532,z),.0083,'beam',30)
        for side in [-1,1]:
            for u in [.073,.076,.079]:
                path('Ferrule',[(x+side*u,y+.532+.00824*cos(k*pi/12),z+.00824*sin(k*pi/12)) for k in range(24)],.00092,'copper',True,7)
        for side in [-1,1]:ball('Knop',(x+.092*side,y+.532,z),(.0117,.0117,.0117),'copper',28,15)
    else:
        for k in range(3):
            a=k*2*pi/3
            rod('Sling',(x+.416*r*cos(a),y+.982*h,z+.416*r*sin(a)),(x,y+h+.063,z),.00338,'darkBronze',7)
        head=y+h
        socket={'Prow oil lamp':head+.247,'Far lamp':3.099,'Pendant':3.646 if z>0 else 3.665,'Sluice light':head+.388}[name]
        assert socket>head+.064
        rod('Lamp tie',(x,head+.057,z),(x,socket,z),.006,'rope',9)
        rod('Drop',(x,y-.079,z),(x,y+.008,z),.006,'gold',9)
        # A short tied knot carries the fibres. Terminating a solid cone at
        # the hem would present a red disk to an observer below the light.
        rod('Fringe knot',(x,y-.084,z),(x,y-.062,z),.0128,'stamp',18,.0117)
        for j in range(3):
            loop('Silk tie',(x,y-.064-j*.004,z),.013,.00223,'copper','xz',15)
        floss=[]
        phase=3.521*x+2.13*z
        # Loose singles around a denser core of distinct, tapered hanks.
        # Silhouette sets ring and section counts for each lamp type.
        close=name in ('Pendant','Prow oil lamp')
        core,total=(41,82) if close else (21,39)
        for k in range(total):
            a=k*2.39996+phase
            outer=k>=core
            radius=(.88+.117*cos(7*a)) if outer else sqrt((.61+k)/core)
            length=.182+.015*sin(k*5.753)+.011*cos(8*a+x*5.31)+.011*outer
            base=(.00134 if outer else .00347)*(1. if close else 1.37)
            verts=[];faces=[]
            n=4 if not outer else 3
            knots=[0.,.39,.81,1.] if close else [0.,.79,1.]
            for j,t in enumerate(knots):
                s=radius*(.0101+t*(.011+.006*outer))+.00177*sin(2.3*k)*t*t
                v=a+.159*sin(phase+3.*t)*t+.047*cos(a*2.37)*t
                X=x+s*cos(v)+t*t*(.0062*cos(phase)+.0024*sin(a*17.))
                Z=z+s*sin(v)+t*(.0037*sin(phase)+.0031*sin(8*a)*t)
                Y=y-.078-length*t
                size=base*(.784+.217*t+.137*sin(a*12.))*(1.-(.807 if outer else .696)*t**9)
                for l in range(n):
                    r=2*pi*l/n+a+.342*t
                    verts.append((X+size*cos(r),Y,Z+size*sin(r)))
                    if j:
                        h=j*n+l;i=j*n+(l+1)%n
                        faces.append((h-n,i-n,i,h))
            faces.extend([tuple(reversed(range(n))),tuple(range(n*j,n*j+n))])
            floss.append((verts,faces))
        cluster('Loose fringe',floss,'stamp',True)
    attach(g,first)
    return g
def tea_counter(bounds):
    x0,x1,z0,z1=bounds
    bench((x0+x1)/2,(z0+z1)/2,x1-x0,z1-z0,.74)
    for i in range(7):
        x=x0+(x1-x0)*(.11+.13*i)
        for edge,sg in [(z0,-1),(z1,1)]:
            # Seat a two-sided peg through the apron, clear of the tabletop bevel.
            z=edge-sg*.033
            rod('Counter peg',(x,F+.662,z-sg*.006),(x,F+.662,z+sg*.004),.005,'darkBronze',12,.0043)
tea_counter(G['counter'])
bench(-4.128,.393,.354,.354,.74)
bench(-.1,-.36,.358,.326,.47)
bx,by,bz=G['bowl']
bench(bx,bz-.044,.29,.301,by-.012,'beam')
rod('Saucer',(bx,F+by-.012,bz),(bx,F+by,bz),.072,'china',32,.083)
loop('Foot ring',(bx,F+by-.001,bz),.081,.003,'celadon','xz',39)
teaBowl=group('TeaBowl',(bx,F+by,bz))
topCup=len(scene.objects)
cup(bx,F+by,bz,.062,True,'celadon')
attach(teaBowl,topCup)
tray(.955,F+.74,.438)
cup(.596,F+.74,.279,.057,True,'celadon')
# Bound ledger and one Peking fan at the end of the counter.
for j in range(3):
    wood('Ledger',(1.311,F+.747+.016*j,.45),(.186,.015,.291),'linen' if j==1 else 'ink',.003,(0,.065*j,0))
    for i in range(4):
        rod('Stitch',(1.221,F+.755+.016*j,.345+.066*i),(1.242,F+.755+.016*j,.345+.066*i),.0021,'linen')
for x,z,r,h in [(-5.486,-.409,.298,.375),(1.991,-.683,.261,.431),(4.418,.488,.259,.361),(-1.638,-.643,.167,.242),(-2.06,-1.937,.177,.252),(-5.921,1.482,.244,.334)]:
    # Set a foot ring on the tallest flat portion under its circumference.
    floorY=F-.0005 if z< -1.17 else max(level for cx,cz,w,d,level in stones
        if any(abs(x+.783*r*cos(u*pi/29)-cx)<w and abs(z+.783*r*sin(u*pi/29)-cz)<d for u in range(58)))
    planter(x,floorY,z,r,h)
for x in [-5.086,3.151]:
    bench(x,-3.15,1.59,.782,.726)
    tray(x,F+.726,-3.226)
    for xx in [x-.448,x+.448]:
        for z in [-2.414,-4.112]:bench(xx,z,.387,.33,.435)
def tea_caddy(u,y,a,r,h,m,i,j,bay):
    # Profiles rolled on a wheel. The lower and upper closures sit on the
    # shelf and shoulder respectively. A separate local RNG keeps the lighting,
    # masonry and distant houses stable when the shop changes its stock.
    choice=random.Random(cfg['seed']+i+32*j+907*bay)
    pick=choice.uniform
    saved_uv=rng_uv.getstate()
    group=(2*i+j*3+bay)%5
    ceramic=group in (0,3)
    base=y+.0335
    H=h-.0335
    lip=r*(.816 if ceramic else (.919 if group==2 else 1.013))
    foot=r*(.864 if ceramic else .992)
    n=36
    step=2*pi/n
    angle=pick(-.42,.416)+.064*sin(u*.83)
    def spun(name,rows,finish):
        pts=[(rr*sin(step*t),v,rr*cos(step*t)) for v,rr in rows for t in range(n)]
        fs=[(k+t,k+(t+1)%n,k+n+(t+1)%n,k+n+t) for k in range(0,len(pts)-n,n) for t in range(n)]
        fs.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
        obj=mesh(name,pts,fs,finish,(u,base,a),(0,angle,0),smooth=True)
        for f in obj.data.polygons:
            if len(f.vertices)>4:f.use_smooth=False
        return obj
    shoulder=H-.015 if ceramic else H-.007
    barrel=[(.0042,foot-.001),(.009,foot+.001),(.017,r-.001),(.021,r),(shoulder-.008,r),(shoulder,r-.0005)]
    if ceramic:barrel.extend([(H-.009,r*.968),(H-.004,r*.839)])
    barrel.extend([(H-.002,lip-.004),(H,lip-.004)])
    spun('Tea caddy',barrel,m)
    spun('Caddy shoe',[(0,foot-.0023),(.0004,foot+.0002),(.0022,foot+.0014),(.0059,foot+.0012),(.007,foot-.0004)],m if ceramic else 'darkBronze')
    cap=m if ceramic else ('darkBronze','zinc','blackwood','lacquer')[group-1]
    rise=.014 if ceramic else .019
    spun('Tea lid',[(H-.001,lip-.0027),(H,lip+.001),(H+.0028,lip+.0021),(H+rise-.003,lip+.0012),(H+rise,lip-.0021)],cap)
    spun('Lid lip',[(H+rise-.0007,lip-.003),(H+rise+.001,lip-.002),(H+rise+.0021,lip-.0067),(H+rise+.0017,lip-.01)],'copper' if (i+j)%4==1 else cap)
    spun('Neck thread',[(shoulder-.0087,r-.00035),(shoulder-.008,r+.00055),(shoulder-.0057,r+.00063),(shoulder-.0054,r-.00029)],'gold' if not ceramic else 'slip')
    if (i+j)%3==0 or ceramic:
        knob=r*(.196 if ceramic else .233)
        spun('Tea cork',[(H+rise+.0008,knob*.81),(H+rise+.0053,knob*.718),(H+rise+.0131,knob*1.032),(H+rise+.0174,knob*.992),(H+rise+.02,knob*.631)],m if ceramic else 'blackwood')
    # Conform every sliver of paper to the actual chord, including a cut
    # part-way along the last face. A flat quad leaves both corners floating.
    labelH=min(.092,H-.051)*pick(.823,1.)
    mid=(.021+shoulder-.009)*.5+pick(-.0031,.0031)
    for name,layer,extra,finish in [('Paper label',.00019,.00124,'linen'),('Tea scroll',.00051,0.,'lime')]:
        hw=(labelH*.293+extra)/(step*r)
        hh=labelH*.5+extra
        steps=[-hw]+list(range(-int(hw),int(hw)+1))+[hw]
        pts=[];faces=[];uv=[]
        for t,w in enumerate(steps):
            # Each of the strip's corner pairs follows the same cylinder.
            s=math.floor(w);f=w-s
            p=(1.-f)*sin(step*s)+f*sin(step*(s+1))
            q=(1.-f)*cos(step*s)+f*cos(step*(s+1))
            for d in [-1,1]:
                bulge=layer+.000071*sin(step*w*9.7+i+d*j+.775)
                pts.append(((r+bulge)*p,mid+d*hh,(r+bulge)*q))
                uv.append((.5+.5*w/hw,.5+.5*d))
            if t:faces.append((2*t-2,2*t,2*t+1,2*t-1))
        ob=mesh(name,pts,faces,finish,(u,base,a),(0,angle,0),smooth=True)
        if name=='Tea scroll':ob['seal']=(i*3+j*5+bay*7+i//3+j//2)%6
        uv0=ob.data.uv_layers.active
        for k,v in enumerate(ob.data.loops):uv0.data[k].uv=uv[v.vertex_index]

    # Reserve only the finish, metal lip and handle slots from the master
    # grain sequence. Extra bands never shuffle the masonry across the river.
    rng_uv.setstate(saved_uv)
    for k in (m,'copper' if (i+j)%4==1 else 'blackwood','blackwood' if (i+j)%3==0 else ''):
        if k in cfg.get('surfaces',{}):rng_uv.random()

for bay,x in enumerate([-4.137,.203,4.685]):
    for k in [-1,1]:
        wood('Shelf standard',(x+k*1.29,2.014,-4.555),(.082,2.119,.298),'blackwood',.009)
    for j in range(4):
        y=F+.262+.569*j
        wood('Shelf',(x,y,-4.54),(2.64,.067,.357),'beam',.006)
        for i in range(8):
            u=x-1.062+i*.307+.031*sin(i*12.89+j*3.7+x*2.16)
            if (i+j)%4==0:continue
            h=rnd(.169,.281);r=rnd(.072,.119)
            a=-4.511+.032*sin(i*4.121+j*2.1+x*3.16)
            tea_caddy(u,y,a,r,h,rng.choice(['ink','lacquer','pottery','earthenware']),i,j,bay)
        if j==0:
            for u in [x-1.062,x+.166]:
                size=.93+.069*sin(10.477*u)
                w=.0971*size;b=.0873*size;d=.07911*size
                yy=y+.0335+d;zz=-4.461+.028*cos(9.7*u)
                wood('Parcel',(u,yy,zz),(2*w,2*d,2*b),'linen' if u<.9 else 'selvedge',.0072)
                # Folded paper outside the end of the packet. Bind both ways
                # with round cord, one uneven loop and a frayed tail.
                for t in [-1,1]:
                    path('Parcel crease',[(u+t*(w-.003),yy+d-.005,zz+b-.001),(u+t*w*.52,yy+d*.24,zz+b+.00017),(u+t*.023,yy-.003,zz+b+.00013)],.00074,'flax',False,4)
                for t in [0,1]:
                    a0=w if t else b
                    points0=[]
                    for s1,s2 in [(1,1),(1,-1),(-1,-1),(-1,1)]:
                        sx=s1*(a0-.0077);sy=s2*(d-.0077)
                        for ang in ([90,60,30,0] if s1*s2>0 else [0,30,60,90]):
                            h1=sx+s1*.00877*cos(radians(ang))
                            h2=sy+s2*.00877*sin(radians(ang))
                            points0.append((u+(h1 if t else .0047),yy+h2,zz+(.00273 if t else h1)))
                    path('Red cord',points0,.00191,'stamp',True,7)
                path('Cord bow',[(u+.0047+.0315*sin(t*pi/12),yy+d+.0033+.0062*sin(pi*t/12)**2,zz+.003+.00871*sin(t*pi/6)) for t in range(24)],.00222,'stamp',True,7)
                path('Cord tail',[(u+.0047,yy+d+.003,zz+.003),(u-.011,yy+d+.001,zz+.02),(u-.031,yy+d+.0014,zz+.032),(u-.034,yy+d+.003,zz+.04)],.00217,'stamp',False,6)
# Two separate orders on the sill. An unglazed pot turned to the room, a
# single empty green cup and two different foot sizes on the paired whites.
cup(-1.303,1.815,wall-.039,.051,False)
cup(-1.162,1.815,wall-.086,.057,False)
cup(-.607,1.815,wall+.073,.062,False,'celadon')
for k,(x,z,r,m,t) in enumerate([(-.913,wall+.008,.089,'celadon',-.669),(-.339,wall-.036,.069,'earthenware',1.909)]):
    pivot=group('Sill service',(x,1.815,z),False)
    start=len(scene.objects)
    pot(x,1.815,z,r,m)
    attach(pivot,start)
    pivot.rotation_euler.z=t
# A split-bamboo scoop rests across two felt loops. Its channel is concave.
for z in (wall-.063,wall+.051):
    wood('Scoop rest',(-.078,1.822,z),(.063,.014,.024),'lacquer',.005)
vv=[];ff=[]
for k in range(13):
    t=k/12
    w=.007+.019*(1.-t*t)
    for j in range(9):
        u=j/4-1.
        vv.append((-.078+w*u,1.829+.41*w*u*u+.009*(t**7),wall-.124+.25*t-.008*u*u*(1.-t)**3))
        if k*j:
            i=len(vv)-1;ff.append((i-10,i-9,i,i-1))
scoop=mesh('Bamboo tea scoop',vv,ff,'reed',smooth=True)
scoop.modifiers.new('Cane wall','SOLIDIFY').thickness=.00148
for i in range(7):
    t=i*2.39996
    v=(.063+.031*sin(t))/.25
    w=.007+.019*(1.-v*v)
    floor_y=1.829+.41*(.009*cos(t))**2/w+.009*v**7
    ball('Dried leaf',(-.078+.009*cos(t),floor_y+.00148,wall-.061+.031*sin(t)),(.0026,.0016,.0081),'lichen' if i%2 else 'umber',9,5)
for x,y,z in G['pendants']:
    if z>0:
        wood('Lamp bracket',(x,3.661,(z+.946)*.5),(.077,.082,1.016-z),'beam',.006)
    else:
        wood('Ceiling tie',(x,3.712,(-4.35+wall)*.5),(.102,.16,4.43+wall),'beam',.006)
    lantern('Pendant',x,y,z,.183,.476,False,'lampshade' if z>0 else 'bar')
lantern('TravelLamp',-4.128,F+.74,.393,.126,.368,True)
for u in [-.662,.662]:
    wood('Sign block',(u,3.512,wall+.126),(.103,.204,.091),'blackwood',.006)
wood('Name plaque',(.0,3.509,wall+.186),(1.753,.298,.075),'signboard',.014)
pane('Lettering',(0,3.507,wall+.22372),1.697,.259,'lime')
for x,z in [(-4.568,-1.047),(4.497,-1.035)]:
    wood('Hanging sign',(x,2.386,z),(.365,1.439,.071),'beam',.009)
    pane('Shop strip',(x,2.386,z+.03572),.333,1.361,'linen')
    for d in [-1,1]:
        path('Strap',[(x+d*.106,3.084,z),(x+d*.106,3.272,z),(x+d*.106,3.296,wall)],.009,'darkBronze')

# A shallow-draft wooden ferry. The hull is planked, double sided and built around real frames.
boat=group('Ferry');first=len(scene.objects)
def chine(t):
    width=.679*(1-.94*abs(t)**2.41)
    rise=.246*abs(t)**2.88
    return (width,rise)
xlist=[i/18 for i in range(-18,19)]
for side in [-1,1]:
    for plank in range(6):
        verts=[];faces=[]
        for i,t in enumerate(xlist):
            w,r=chine(t)
            for q in [plank/6,(plank+1)/6+.004]:
                y=-.212+.616*q+r
                z=side*w*(.534+.43*sin(q*pi*.62)+.078*q)
                verts.append((t*2.652,y,z))
            if i:faces.append((i*2-2,i*2,i*2+1,i*2-1))
        hull=mesh('Carvel plank',verts,faces,'blackwood' if plank%3 else 'deck',smooth=True)
        watertight=hull.modifiers.new('Plank thickness','SOLIDIFY');watertight.thickness=.031
    for y,tube,m in [(.418,.041,'beam'),(.351,.018,'reed'),(.227,.023,'pitch'),(.135,.012,'beam')]:
        path('Sheer strake',[(2.652*t,y+chine(t)[1],side*chine(t)[0]*(1.043 if y>.3 else 1.006)) for t in xlist],tube,m,False,9)
    for i in range(11):
        t=(i-5)/5*.816;w,r=chine(t)
        rod('Rib',(t*2.652,.045+r,side*w*.759),(t*2.652,.39+r,side*w*.958),.023,'beam',7)
for i in range(29):
    t=(i-14)/15;w,r=chine(t)
    wood('Thwart plank',(t*2.652,.059+r*.66,0),(.172,.038,w*1.73),'deck',.003,(0,0,t**3*.15))
for i in [-1,1]:
    rod('Stem',(i*2.604,.034,0),(i*2.703,.724,0),.065,'beam',9,.093)
    for t in [.1,.27,.932]:
        xx=2.652*i*t
        wood('Bench',(xx,.316+chine(t)[1],0),(.245,.039,chine(t)[0]*1.924),'beam',.005)
wood('Oarsman seat',(1.414,.412,.179),(.537,.066,.336),'blackwood',.008)
wood('Oarsman brace',(1.414,.234,.181),(.419,.384,.132),'beam',.008)
for x in [-1.853,-.379,.745]:
    for side in [-1,1]:
        rod('Spreader',(x,.312,side*.51),(x,1.22,side*.535),.021,'beam',9)
    rod('Tie beam',(x,1.191,-.547),(x,1.191,.547),.027,'beam',9)
def canopy(x,t):
    return (x,.615+.898*sin(t)+.036*cos(x*6),.694*cos(t))
for i in range(2):
    a=-1.959+i*1.447;b=a+1.483
    pts=[];faces=[];n=32
    for j in range(15):
        x=a+(b-a)*j/14
        for k in range(n+1):
            t=.009+3.123*k/n
            u,y,z=canopy(x,t)
            pts.append((x,y+(.026 if i==0 else 0),z*(1.014 if i==0 else 1)))
            if k and j:
                l=j*(n+1)+k
                faces.append((l,l-1,l-n-2,l-n-1))
    shell=mesh('Bamboo awning',pts,faces,'canopy',smooth=True)
    uv=shell.data.uv_layers.active
    for j,v in enumerate(shell.data.loops):
        idx=v.vertex_index
        uv.data[j].uv=(pts[idx][0]*2.52,(idx%(n+1))*6.118/n)
    shell['patternUV']=True
    shell['patternRimTriangles']=4*(14+n)
    shell['patternScale']=2.52
    mod=shell.modifiers.new('Woven layers','SOLIDIFY');mod.thickness=.021
    for k in [1,2,5,9,16,23,27,30,31]:
        rail=[]
        for j in range(36):
            x=a+j*(b-a)/35
            t=k*pi/n
            rail.append(tuple(Vector(canopy(x,t))+Vector((0,(.033 if not i else .007),.021*cos(t)))))
        path('Woven seam',rail,.0041,'leather',False,5)
    for j in range(7):
        x=a+j*(b-a)/6
        path('Hoop',[tuple(Vector(canopy(x,t*pi/n))+Vector((0,.047 if not i else .026,0))) for t in range(n+1)],.019,'blackwood' if j not in (0,6) else 'beam',False,8)
    for k in [-1,1]:
        for j in range(35):
            x=a+.024+j*(b-a-.048)/34
            height=canopy(x,0)[1]+(.029 if i==0 else 0)
            path('Reed lashing',[(x+.009*sin(v),height+.027*sin(v),k*(.69+.055*cos(v))) for v in [q*pi*.125 for q in range(16)]],.0029,'rope',True,4)
for k in [-1,1]:
    for h in [.561,.624]:
        rod('Bamboo batten',(-1.963,h,k*.687),(.982,h,k*.687),.024,'beam',9)
    for x in [-1.879,-.528,.846]:
        path('Awning tie',[(x,.559,k*.678),(x-.034,.468,k*.665),(x-.063,.353,k*.597)],.008,'rope')
for k in [-1,1]:
    for j in range(15):
        t=(j-7)/8
        w,r=chine(t)
        rod('Hull peg',(2.652*t,.284+r,k*w*.979),(2.652*t,.284+r,k*w*1.031),.0098,'darkBronze',9)
    for tie_x in [-1.933,-.552,.887]:
        path('Binding tail',[(tie_x+.008*sin(i*.648),.596-i*.0112,k*(.712-.007*i)) for i in range(20)],.0047,'rope')
rod('Lamp pole',(-2.111,.203,0),(-2.251,1.536,0),.022,'beam',12)
rod('Lantern bracket',(-2.238,1.497,0),(-2.627,1.462,0),.022,'beam')
# The bow lantern reuses the physical paper, battens, cap and tassel.
# It is local to the vessel, including the suspension and lateral stay.
oil=lantern('Prow oil lamp',-2.535,.895,0,.123,.332,False,'lampshade')
rod('Light stay',(-2.418,1.478,0),(-2.535,1.319,0),.0041,'rope',7)
for i in range(3):
    path('Cord wrap',[(-2.535+.015*i,1.472+.0248*cos(t*pi/8),.0248*sin(t*pi/8)) for t in range(16)],.0049,'rope',True,6)
# The stern work light hangs from the last bamboo hoop. A cast guard
# and a vented hood surround its frosted globe, clear of the scull.
def storm_lamp():
    x,z=1.021,-.407
    rim=[(.041,0),(.06,.004),(.061,.013),(.058,.02),(.046,.027),(.043,.042),(.046,.048),(.043,.052),(.0,.052),(.0,0)]
    lathe('Oil foot',(x,.875,z),rim,'darkBronze',36)
    loop('Reservoir bead',(x,.888,z),.061,.0023,'copper','xz',36)
    lathe('Frosted mantle',(x,.925,z),[(.033,0),(.042,.003),(.051,.016),(.056,.033),(.056,.052),(.052,.066),(.046,.093),(.042,.114),(.039,.14)],'bar',36)
    lathe('Smoke funnel',(x,1.059,z),[(.032,0),(.057,.005),(.056,.013),(.041,.016),(.038,.027),(.024,.052),(.025,.059),(.018,.059),(.017,.043)],'darkBronze',36)
    for k in range(10):
        a=k*2*pi/10
        rod('Vent',(x+.022*sin(a),1.115,z+.022*cos(a)),(x+.022*sin(a),1.135,z+.022*cos(a)),.003,'copper',6)
    lathe('Rain cap',(x,1.131,z),[(.001,0),(.032,0),(.033,.006),(.028,.011),(.0,.017)],'darkBronze',32)
    for k in range(6):
        a=k*pi/3+.274
        path('Globe cage',[(x+r*sin(a),y,z+r*cos(a)) for r,y in [(.044,.912),(.061,.943),(.063,.965),(.063,.988),(.054,1.069)]],.0029,'darkBronze',False,7)
    for y,r in [(.953,.063),(1.013,.061)]:loop('Globe band',(x,y,z),r,.0021,'copper','xz',32)
    path('Bail',[(x,1.076,z-.048),(x,1.083,z-.082),(x,1.152,z-.081)]+[(x,1.152+.083*sin(a*pi/12),z-.081*cos(a*pi/12)) for a in range(1,13)]+[(x,1.083,z+.082),(x,1.076,z+.048)],.0032,'darkBronze',False,8)
    frame=canopy(.971,2.201)
    rod('Stern bracket',frame,(1.082,frame[1]+.004,z),.011,'darkBronze',10)
    path('S hook',[(x,frame[1]+.014,z+.015),(x,frame[1]+.016,z-.011),(x,frame[1]-.011,z-.016),(x,1.234,z+.013),(x,1.228,z),(x-.006,1.232,z-.013),(x-.01,1.241,z-.012)],.00334,'copper',False,7)
storm_lamp()
# Low lacquer stripe, small bronze cleats, damp bump ropes and hull rub strips.
for k in [-1,1]:
    for y,m,r in [(.254,'lacquer',.012),(.112,'pitch',.014)]:
        path('Repair chine',[(2.652*t,y+chine(t)[1],k*chine(t)[0]*(1.051 if y>.2 else 1.012)) for t in xlist],r,m,False,7)
    for t in [-.746,.274]:
        xx=2.652*t
        w,b=chine(t)
        z=k*(w*1.05)
        rod('Bitt',(xx,b+.391,z),(xx,b+.491,z),.024,'darkBronze',9)
        rod('Cleat',(xx-.064,b+.493,z),(xx+.064,b+.493,z),.018,'darkBronze',12)
        path('Fender fall',[(xx,b+.471,z),(xx+.069,b+.435,z+.064*k),(xx+.085,b+.131,z+.076*k)],.008,'rope')
        path('Fender hitch',[(xx+.085,b+.187,z+.076*k),(xx+.084,b+.126,z+.076*k),(xx+.112,b+.132,z+.079*k),(xx+.127,b+.182,z+.08*k)],.0084,'rope',False,6)
        for j in range(9):
            radius=.033+.017*sin(j*pi/8)
            lay('Fender',[(xx+.082+radius*cos(t),b+.147+j*.018+.0022*sin(3*t),z+.079*k+radius*sin(t)) for t in [i*pi/9 for i in range(18)]],.0101,True,7)
for i in range(2):
    rod('Spare pole',(-1.592,.31+i*.027,-.434),(.942,.263+i*.027,-.457),.018,'reed',10)
for j in range(5):
    r=.164+.022*j
    loop('Coil',(.238,.0925,.198),r,.014,'rope','xz',30)
for i in range(4):loop('Dock line',(-2.133,.214+i*.018,.078),.136-i*.012,.011,'rope','xz',23)
# Yuloh mounted at a pin on the edge of the stern.
pin=G['boat']['pin']
rod('Scull rest',(1.981,.368,-.425),pin,.046,'darkBronze',13)
ball('Ball pivot',pin,(.054,.054,.054),'copper',13,8)
oar=group('Scull',pin);subStart=len(scene.objects)
# Keep the entire timber core below the hand winding. Its shallow
# grooves track the pitch and the varying diameter of the scull itself.
shaft=(pin[0]-.851,pin[1],pin[2])
neck=(pin[0]-.381,pin[1],pin[2])
rod('Elm core',shaft,neck,.022,'lightwood',32,.02394)
rod('Shaft',neck,(pin[0]+1.148,pin[1],pin[2]),.02512,'lightwood',28,.032)
def whipping():
    pts=[];uv=[];faces=[]
    turns,n=76,36
    m=turns*6
    for j in range(m+1):
        t=j/m
        centre=shaft[0]+.47*t
        for k in range(n+1):
            s=k/n;ang=2*pi*s
            spin=t*turns+s+.014*sin(ang*6+j*.174)
            radius=max(.024,.023+.009*.47*t/1.999)
            radius-=.00053*(.5+.5*cos(2*pi*spin))**3
            pts.append((centre,pin[1]+cos(ang)*radius,pin[2]+sin(ang)*radius))
            uv.append((s,spin))
            if k and j:
                h=len(pts)-1
                faces.append((h-n-2,h-n-1,h,h-1))
    g=mesh('Whipped grip',pts,faces,'flax',smooth=True)
    layer=g.data.uv_layers.active
    for li,x in enumerate(g.data.loops):layer.data[li].uv=uv[x.vertex_index]
    for d in [.0036,.0068,.462,.465]:
        path('Double half hitch',[(shaft[0]+d,pin[1]+cos(i*pi/18)*(.0238+.0026*d),pin[2]+sin(i*pi/18)*(.0238+.0026*d)) for i in range(36)],.00183,'pitch',True,6)
    rod('Hilt ferrule',(shaft[0]-.009,pin[1],pin[2]),(shaft[0]+.001,pin[1],pin[2]),.0242,'darkBronze',36)
    rod('Hilt end grain',(shaft[0]-.0104,pin[1],pin[2]),(shaft[0]-.0086,pin[1],pin[2]),.0201,'beam',36)
whipping()
end,w,d,r=G['boat']['blade']
wood('Oar blade',(pin[0]+end-.312,pin[1],pin[2]),(.624,w,d),'beam',r)
attach(oar,subStart)
attach(boat,first)
# Stone abutments and a stepped hump-backed bridge. The tunnel and intrados are open.
bx=G['bridge'];zc=6.54;w=3.25
for sign in [-1,1]:
    # Keep a full-height bearing below the spring. Shoreward courses drop
    # onto a buried sill. Neither a level plinth through the last stairs nor
    # a jump from the last riser to the street is required.
    spring=zc+sign*w
    near=sign==-1
    level=F if near else .921
    run=.207 if near else .201
    rise=(3.248-level)/13.
    depth=1.729 if near else 1.126
    box('Bridge pier',(bx,.227,spring+sign*(depth/2-.013)),(2.407,1.412,depth),'moss',.014)
    # Locate the east stair well clear of the porch and rain pipe.
    # Shift the newels smoothly onto the narrower flights.
    edges=[[],[]]
    for k in range(12):
        top=3.248-rise*(k+1)
        z=spring+sign*run*(k+.5)
        x=bx+(.064 if near else 0.)
        foot=.86
        height=top-.088-foot
        bearing=box('Stair bearing',(x,foot+.5*height,z),(2.076,height,run),'moss')
        # Adjacent cheeks occupy the same masonry course. Sample in common
        # coordinates across risers and never overlap coplanar side faces.
        uv=bearing.data.uv_layers.active
        for face in bearing.data.polygons:
            if abs(face.normal.x)<.95:continue
            for li in face.loop_indices:
                p=bearing.data.vertices[bearing.data.loops[li].vertex_index].co+bearing.location
                uv.data[li].uv=(-p.y/2.2,p.z/2.2)
        tread=box('Access step',(x,top-.054,z+sign*.014),(2.118,.108,run+.031),'slate',.006)
        tread['seatHeight']=top
        tread['stair']=sign
        for j,face in enumerate([-1,1]):
            u=x+.951*face
            if k not in (0,3,6,9,11):continue
            box('Stair newel',(u,top+.316,z),(.115,.648,.118),'slate',.005)
            box('Handrail shoe',(u,top+.077,z),(.159,.161,.158),'cobbles',.005)
            edges[j].append((u,top+.642,z))
            if k==11:
                lathe('End stone',(u,top+.615,z),[(.077,0),(.091,.035),(.083,.068),(.069,.081),(.085,.104),(.083,.167),(.06,.197),(.0001,.202)],'slate',16)
    for side,rail in zip([-1,1],edges):
        path('Stair guard',[(bx+side*1.077,3.921,spring-sign*.068)]+rail,.057,'slate',False,11)
def intrados(t):return zc+w*sin(t),.108+2.684*cos(t)
def roadway(t):return 3.629-.381*abs(sin(t))**1.32
for i in range(31):
    a=(i/31-.5)*pi+.00053;b=((i+1)/31-.5)*pi-.00053
    za,ya=intrados(a);zb,yb=intrados(b)
    va=[(za,ya),(zb,yb),(zb,roadway(b)),(za,roadway(a))]
    crown=mesh('Arch fill',[(bx+x,y,z) for x in [-1.152,1.152] for z,y in va],[(0,1,2,3),(4,5,6,7),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'cobbles',bev=.0064)
    # Treat the lime joints as courses in the same wall. Do not restart the
    # rough stone pattern along each vertical division of the geometry.
    activeUV=crown.data.uv_layers.active
    for poly in crown.data.polygons:
        if abs(poly.normal.x)<.95:continue
        for loopIndex in poly.loop_indices:
            v=crown.data.vertices[crown.data.loops[loopIndex].vertex_index].co
            activeUV.data[loopIndex].uv=(-v.y/2.379+.046,v.z/2.379)
    # Separate worn edge course carries the rail shoes.
    for j in [-1,1]:
        edge=bx+j*1.093
        rod('Bridge quoin',(edge,roadway(a)-.015,za),(edge,roadway(b)-.015,zb),.091,'slate',10)
    for side in [-1,1]:
        x=bx+side*1.172
        ring=[(za,ya),(zb,yb),(zb+.328*sin(b),yb+.328*cos(b)),(za+.328*sin(a),ya+.328*cos(a))]
        mesh('Voussoir',[(x+dx,y,z) for dx in [-.071,.071] for z,y in ring],[(0,1,2,3),(4,5,6,7),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'slate',bev=.007)
for side in [-1,1]:
    coords=[]
    for i in range(-8,9):
        z=zc+i*(w-.068)/8;level=roadway(math.asin((z-zc)/w))
        x=bx+side*1.077
        box('Baluster',(x,level+.347,z),(.142,.746,.129),'slate',.013)
        if i%2==0:
            lathe('Finial base',(x,level+.624,z),[(.056,0),(.102,.027),(.112,.052),(.078,.073),(.074,.092),(.081,.106)],'slate',24)
            ball('Finial',(x,level+.787,z),(.116,.139,.116),'slate',29,16)
            loop('Stone braid',(x,level+.741,z),.11,.0128,'slate','xz',22)
        coords.append((x,level+.662,z))
    path('Parapet',coords,.073,'slate',False,8)
# The opposite bank. Deep recessed bays with continuous reveals, real
# paper sidelights, timber gratings and shutters with visible side returns.
# House number, reveal depths and bays are project decisions. They never
# enter the shared viewer. The end of a gable is closed even seen from above.
box('Far quay',(0,.23,12.248),(59,1.382,3.158),'moss',.04)
# The alleys behind the shade houses make a turn into a second street.
# They have paving, returns, and roofs at staggered distances. A narrow
# gap between adjacent bays never looks straight through to the horizon.
box('Far paving',(0,.206,18.891),(61.32,1.43,11.476),'moss',.017)
for j in range(-6,7):
    xx=j*4.74
    z=19.182+.752*cos(2.79*j+.839)
    h=4.982+1.416*sin(2.383*j+.39)
    box('Lane wall',(xx,.906+h/2,z+1.91),(4.792,h,4.219),'plaster')
    box('Lane skirt',(xx,1.56,z-.233),(4.79,1.293,.142),'moss')
    for k in [-1,1]:
        box('Lane roof',(xx,h+1.175,z+1.876+k*1.321),(4.998,.262,2.851),'roof',0,(k*.314,0,0))
        box('Lane post',(xx+k*2.209,.934+h/2,z-.245),(.161,h,.158),'beam')
        box('Lane shutter',(xx+k*1.061,2.703,z-.262),(1.31,1.378,.185),'blackwood')
    rod('Lane ridge',(xx-2.528,h+1.653,z+1.876),(xx+2.528,h+1.653,z+1.876),.112,'roof',9)
bankRng=rng.getstate()
def opposite_house(i):
    x=i*4.87+1.41
    z=12.418+(.048,.443,-.114,.224,-.245,.396)[(i+1)%6]
    if i==1:z=13.321 # room for the abutment
    tall=i%4!=2
    h=(5.294,4.605,4.96,5.76,4.831)[i%5] if tall else (2.881 if i>0 else 3.157)
    eave=.938+h
    n=2 if tall else 1
    depth=4.44;w=4.756
    # A full volume behind the lattices. The glass panes look into the rooms.
    box('Back of bay',(x,.94+h/2,z+depth),(w,h,.176),'lime',.012)
    for dx in [-2.261,2.261]:
        box('Party wall',(x+dx,.937+h/2,z+2.21),(.158,h,4.52),'plaster',.014)
        tm=[(x+dx+xx,y,v) for xx in [-.078,.078] for y,v in [(eave-.124,z-.126),(eave-.124,z+4.59),(eave+1.186,z+2.189)]]
        mesh('Closed gable',tm,[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],'plaster')
    base=.939
    cut=.481*h if tall else h
    for row in range(n):
        floor=base+row*cut;head=base+(cut if not row and tall else h)
        box('Floor joists',(x,floor,z+2.145),(4.571,.126,4.43),'blackwood',.007)
        centre=floor+1.306
        height=min(1.368,head-centre-.139)
        bottom,top=centre-height*.5,centre+height*.5
        # Keep a three-dimensional daylight slot and a shadow line above the lintel.
        wood('Architrave',(x,bottom-.034,z-.081),(4.592,.108,.317),'beam',.007)
        wood('Door head',(x,top+.043,z-.074),(4.611,.144,.248),'blackwood',.009)
        sill='blackwood' if i%4 in [1,3] or row else 'plaster'
        box('Knee wall',(x,(bottom+floor)/2,z+.098),(4.51,bottom-floor,.233),sill,.007)
        box('Bay return',(x,(top+head)/2,z+.106),(4.51,head-top,.24),sill,.006)
        posts=[];blades=[];grille=[];transom=[]
        for side in [-1,1]:
            box('Window jamb',(x+side*2.036,centre,z+.026),(.424,height,.318),'plaster',.01)
            posts.append(cube((x+side*2.266,(head+floor)/2,z-.052),(.156,head-floor,.173)))
        layout=i%4
        count=4 if layout in [0,3] else 6
        span=3.641/count
        for k in range(count):
            px=x+(k+.5-count*.5)*span
            dx=span*.5
            mood=(i*11+k*5+row*15)%19
            # Hinged boards, plain silk backing or glass with a view into the room.
            screen=mood in (1,3,6,9,12,14,15,17) and not (i==1 and row==1)
            posts.append(cube((px-dx,centre,z-.048),(.064,height+.081,.117)))
            if screen:
                name='Bank rice paper'
                box(name,(px,centre,z+.097),(span-.028,height,.046),'paperDusk' if (i+k)%3 else 'paperEmber',.003)
            else:
                box('Glass',(px,centre,z+.082),(span-.029,height-.024,.019),'glass',.002)
                if mood in (0,13,4,8):
                    for f in range(5):
                        blades.append(cube((px+(f-2)*span/5,centre,z+.141),(span/5-.008,height-.018,.04)))
                    for dy in [-.311,.311]:posts.append(cube((px,centre+dy,z+.115),(span,.061,.041)))
                else:
                    # Recessed cupboard reflects only the indirect component of street light.
                    box('Inner wall',(px,(floor+head)/2,z+1.135),(span+.06,head-floor,.093),'blackwood',.008)
                    if not (k+i+row)%3:
                        box('Inside shade',(px-.093,centre+.091,z+.851),(.118,.391,.124),'paperEmber',.007)
                        box('Inside stand',(px-.093,centre-.276,z+.851),(.047,.369,.054),'beam')
                        wood('Lamp shelf',(px-.093,centre-.482,z+.955),(.488,.074,.406),'beam',.004)
            transom.extend([cube((px,centre+dy*height,z-.083),(span,.042,.049)) for dy in ((-.391,.193,.402) if layout==0 else (-.24,.24))])
            spacing=span/(5 if layout in (0,1) else 4)
            for b in range(1,5 if layout in (0,1) else 4):
                bx=px-dx+spacing*b
                grille.append(cube((bx,centre,z-.047),(.023,height+.019,.052)))
                if (i+row)%2==0:grille.append(cube((bx+spacing/2,centre+height*.371,z-.048),(.021,height*.249,.041)))
            if mood in (17,5,7) and -3<=i<=3:
                sign=1 if k<count/2 else -1
                angle=sign*rnd(.48,1.174)
                width=span*.871
                pivot=px+sign*dx
                # Wing opens towards the water, around a solid upright.
                wood('Louvred shutter',(pivot-sign*width*cos(angle)/2,centre,z-.139-width*abs(sin(angle))*.5),(width,height-.034,.048),'beam',.006,(0,-angle,0))
        posts.append(cube((x+1.82,centre,z-.049),(.067,height+.08,.112)))
        cluster('Bay stiles',posts,'blackwood')
        cluster('Lattice',grille,'beam');cluster('Transom',transom,'blackwood')
        if blades:cluster('Closed shutters',blades,'beam')
        if not row and tall:wood('Crossbeam',(x,head-.078,z-.143),(4.79,.227,.395),'beam',.006)
    # Pitched pan tiles, top and bottom closures and offset capstones.
    pitch=.484+(i%3)*.028
    ridge=eave+1.234
    for sg in [-1,1]:
        dz=2.817
        ends=[];tile=[]
        rz=z+2.19;rz2=rz+sg*dz
        low=ridge-dz*pitch
        wood('Bank roof',(x,(ridge+low)*.5,rz+sg*dz*.5),(4.828,.136,dz*sqrt(1+pitch*pitch)+.039),'roof',.009,(sg*math.atan(pitch),0,0))
        for j in range(29):
            u=x+(j-14)*.168
            tile.append(cylinder((u,ridge+.062,rz),(u,low+.064,rz2),.043,7,.052))
            ends.append(cylinder((u,low+.045,rz2),(u,low+.033,rz2+sg*.061),.066,9))
        for dx in [-2.358,2.358]:
            tile.append(cylinder((x+dx,ridge+.145,rz),(x+dx,low+.175,rz2),.089,8))
        cluster('Pan tile',tile,'roof',True)
        cluster('Rounded drip cap',ends,'tileEnd',True)
        wood('Bargeboard',(x,low-.066,rz2-.048*sg),(4.822,.154,.181),'blackwood',.012)
    rod('Raise ridge',(x-2.426,ridge+.127,z+2.19),(x+2.426,ridge+.127,z+2.19),.131,'shingle',12)
    for side in [-1,1]:
        path('Upturned ridge',[(x+side*(2.137+.355*k/8),ridge+.139+.218*(k/8)**2,z+2.19) for k in range(9)],.093,'roof',False,8)
    if abs(i)<=3:
        zx=z-.931
        if i%4!=2:awning(x-2.411,x+2.411,z-.04,z-1.274,3.137,min(3.721,eave-.27),False)
        for sign in [-1,1]:
            xx=x+sign*1.964
            wood('Far porch post',(xx,2.066,zx),(.129,2.264,.135),'beam',.008)
            box('Post shoe',(xx,1.04,zx),(.22,.238,.225),'cobbles',.011)
        if i%4!=2:
            wood('Under eave',(x,3.155,zx),(4.46,.142,.109),'beam',.005)
        if i%4==2:
            wood('Lintern beam',(x,3.126,zx),(4.185,.161,.151),'beam',.005)
            for xx in [x-1.964,x+1.964]:wood('Lean tie',(xx,3.125,z-.49),(.127,.123,1.082),'beam',.005)
        height=(.46,.365,.418,.382,.508)[i%5]
        lantern('Far lamp',x-1.68,2.778-height,zx,.149+.017*cos(2.74*i),height,False,'lampshade')
        # Three neighbouring trades. Thin strip blinds, a dye rack with
        # three draped bolts and nested drying trays interrupt the facade.
        pin=z-1.094
        if i in (-1,1,2):
            u=x+(.541 if i==-1 else -.413)
            wide=1.636 if i==-1 else 1.274
            length=.986 if i==-1 else (.417 if i==1 else 1.197)
            strips=[];lash=[]
            for k in range(int(length/.024)):
                yy=3.055-.024*k
                z0=pin-.028*sin(k*.085)
                strips.append(cube((u,yy,z0),(wide+.017*cos(3.7*k),.021,.017)))
            b=3.065-length
            for m in [-1,-.33,.33,1]:
                a=u+wide*.449*m
                lash.append(cylinder((a,3.151,zx),(a,3.085,pin),.009,6))
                for k in range(4):
                    def knot(j):
                        return a,3.077-j*length/4,pin-.028*sin(j*length/.096*.085)-.013
                    lash.append(cylinder(knot(k),knot(k+1),.007,5))
            rod('Blind header',(u-wide*.54,3.077,pin),(u+wide*.54,3.077,pin),.038,'beam',10)
            rod('Rolled blind',(u-wide*.514,b,pin),(u+wide*.514,b,pin),.069,'flax',18)
            for dx in [-.427,.42]:
                loop('Blind foot tie',(u+dx*wide,b,pin),.069,.011,'pitch','yz',11)
            cluster('Slatted shade',strips,'flax')
            cluster('Blind warp',lash,'pitch')
        if i==0:
            # Indigo yard. The cloth passes around the spar and returns
            # down the inside. Each fabric has independent hanging folds.
            bar=2.842
            for dx in [-1.246,1.244]:
                rod('Rack arm',(x+dx,2.978,pin-.071),(x+dx,bar,pin-.071),.026,'blackwood',10)
            rod('Drying bar',(x-1.312,bar,pin-.071),(x+1.336,bar,pin-.071),.027,'reed',42)
            for j,(colour,length) in enumerate([('linenIndigo',1.025),('linen',.686),('linenIndigo',.863)]):
                pts=[];quads=[];width=.693;warp=[]
                # Cotton lies over the actual 27 mm pole, turns over its
                # semicircle and falls away. Warp density follows the length
                # of the cloth, including the real arc over the spar.
                curve=[(.048,.618),(.051,.28),(.046,.063),(.03,.019)]
                curve+=[(.02709*cos(i*pi/14),-.02709*sin(i*pi/14)/length) for i in range(15)]
                curve+=[(-.031,.018),(-.049,.046),(-.063,.179),(-.06,.35),(-.078,.591),(-.074,.83),(-.094,.919),(-.092,.947),(-.091,.981),(-.089,1)]
                for k,(dep,v) in enumerate(curve):
                    for l in range(23):
                        t=l/22.;h=length*v
                        scale=max(.0,v)
                        a=x+(j-1)*.749+(t-.5)*width+.028*scale*sin(5*v+j*7.13)
                        yy=bar-h-.029*scale*cos(5.1*t+.68*j)-.009*scale*sin(13*t+2*v)
                        d=pin-.071+dep+.043*sqrt(scale)*sin(t*17+.76*j+.74*v)+.014*scale*cos(38*t+1.21*v)
                        pts.append((a,yy,d))
                        warp.append(1-length+(v*length if k>=19 else .02709*pi*((k-4)/14-1) if k>=4 else -v*length-pi*.02709))
                        if k*l:
                            n=k*23+l
                            quads.append((n-24,n-23,n,n-1))
                sheet=mesh('Dyers cloth',pts,quads,colour,smooth=True)
                for poly in sheet.data.polygons:
                    for li in poly.loop_indices:
                        n=sheet.data.loops[li].vertex_index
                        sheet.data.uv_layers.active.data[li].uv=(n%23/22.,warp[n])
                sheet['dye']=j
        if i in (-2,0):
            # Water-side trays are suspended from two angled hooks.
            u=x+(1.421 if i==0 else .694)
            for k in range(2):
                a=u+.517*k if i==-2 else u+.012*k
                h=(2.616 if i==0 else 2.29)-.48*k
                z0=pin-.037
                rod('Winnower',(a,h,z0),(a,h,z0+.063),.214,'flax',23)
                rod('Tray cord',(a,3.13,zx),(a,h+.197,z0+.033),.009,'rope',5)
                loop('Winnower rim',(a,h,z0),.217,.015,'reed','xy',24)
                for v in [-.134,0,.134]:
                    r=sqrt(.214**2-v*v)
                    rod('Cane weft',(a+v,h-r,z0-.007),(a+v,h+r,z0-.007),.009,'beam',6)
            if i==0:
                for dx in [-1.136,1.04]:
                    rod('Sill knee',(x+dx,3.78,z-.113),(x+dx,4.228,z-.622),.041,'beam',7)
                wood('Upper drying sill',(x,4.235,z-.417),(2.836,.106,.682),'beam',.005)
                for dx in [-1.328,-.536,.507,1.323]:
                    box('Sill guard',(x+dx,4.432,z-.706),(.074,.431,.07),'blackwood')
                box('Upper cap rail',(x,4.603,z-.706),(2.769,.073,.074),'lattice')
                for j in range(6):
                    xx=x-1.077+j*.417
                    m=['earthenware','celadon','pottery'][j%3]
                    v=.287+.058*cos(j*3.172)
                    lathe('Glaze jar',(xx,4.288,z-.502),[(.081,0),(.124,.023),(.153,.161),(.14,v*.847),(.081,v),(.081,v+.034),(.079,v+.056),(.061,v+.056),(.061,v)],m,16)
                    rod('Jar cork',(xx,4.308+v,z-.502),(xx,4.351+v,z-.502),.061,'rope',12)
        if i!=1:
            # Both feet sit on the quay behind the cap. Mirror the final
            # bay so that the large pot clears the lock house return.
            shift=(-1 if i in (-2,3) else 1)
            planter(x+shift*(1.021+.173*cos(i*2.31)),.921,11.473+.033*cos(i*3.84),.268,.427)
            planter(x+shift*(.327+.099*sin(i*2.27)),.921,11.362+.033*sin(i*4.19),.16,.281)
        # Timber rails, posts and alternating diagonal bracing over the river.
        if i%3!=1:
            # Return the rail around the planting beds. Each foot sits on a
            # capstone and every crossover has a through-pin and a ferrule.
            pieces=[];pins=[]
            stems=[a for a,_,b,*_ in G['bankTrees'] if b>10 and abs(a-x)<3.1]
            def position(j):
                u=x-2.298+j*1.149
                off=max([max(0,min(1,(1.48-abs(u-q))/.541)) for q in stems]+[0])
                return u,10.783-.294*off
            for k in range(5):
                xx,d=position(k)
                pieces.append(cube((xx,1.446,d),(.092,.88,.101)))
                pieces.append(cube((xx,1.078,d),(.138,.134,.141)))
                pieces.append(cube((xx,1.839,d),(.121,.027,.143)))
                pins.append(cube((xx,1.789,d),(.094,.023,.103)))
                if k==4:continue
                xx2,d2=position(k+1)
                for y in [1.273,1.738]:
                    pieces.append(cylinder((xx,y,d),(xx2,y,d2),.057,8))
                if i!=-1 or k==0:
                    for sign in (-1,1):
                        pieces.append(cylinder((xx,1.479+sign*.183,d+sign*.017),(xx2,1.479-sign*.183,d2+sign*.017),.031,6))
                    pins.append(cylinder(((xx+xx2)/2,1.479,(d+d2)/2-.069),((xx+xx2)/2,1.479,(d+d2)/2+.066),.018,8))
                else:
                    for u in [.22,.5,.78]:
                        pieces.append(cube((xx+1.149*u,1.504,d+(d2-d)*u),(.054,.454,.053)))
            cluster('Balustrade',pieces,'blackwood')
            cluster('Rail stud',pins,'darkBronze')
    for j in range(3):
        u=x+(j-1)*1.6233
        cuts=[a for a,_,b,*_ in G['bankTrees'] if b>10 and abs(u-a)<1.166]
        if not cuts:
            box('Coping',(u,.919,10.711),(1.611,.181,.79),'slate',.012)
        else:
            # The tree is rooted in earth. Run the back of the coping up to its well.
            box('Coping lip',(u,.919,10.567),(1.611,.181,.502),'slate',.012)
            cut=cuts[0]
            for l,r in [(u-.8055,min(u+.8055,cut-.362)),(max(u-.8055,cut+.362),u+.8055)]:
                if r-l>.06:box('Coping tail',((l+r)/2,.919,10.966),(r-l,.181,.28),'slate',.008)
        if not j%2:
            box('Buttress',(u,.157,10.552),(.292,1.41,.404),'cobbles',.012)
            wood('Mooring post',(u,.457,10.343),(.134,1.653,.14),'beam',.017)
            for k in range(4):
                loop('Bank binding',(u,1.213-.024*k,10.343),.096,.012,'rope','xz',12)
for i in range(-5,6):opposite_house(i)
rng.setstate(bankRng)
# Level landing between the deep treads and the lane. A dark course under
# the cover stones also closes the exposed riser viewed from the west.
for sg in [-1,1]:
    box('Landing stem',(sg*8.899,.096,2.519),(1.823,1.422,1.653),'moss',.005)
    for j in range(3):
        dz=1.736+(j+.5)*.372
        box('Landing corner',(sg*8.688,.834,dz),(1.447,.166,.366),'cobbles',.009)
        box('Landing course',(sg*16.908,.837,dz),(14.976,.16,.366),'cobbles',.009)
for idx,(x,y,z,h,*_) in enumerate(G['bankTrees']):
    # Planting pockets match the world-space roots shared with the viewer.
    mound=lathe('Tree well',(x,y,z),[(.357,-.103),(.357,-.023),(.336,.004),(.235,.021),(.136,.037),(.00001,.037)],'soil',28)
    rim=[];sprouts=[]
    for k in range(10):
        p=k*pi/5.+.11
        if z>9 and sin(p)<-.56:continue
        def shoe(a,dy):
            return (x+.352*cos(a),y+dy,z+.352*sin(a))
        rim.append(cylinder(shoe(p-.293,0),shoe(p+.293,0),.044,7))
    for k in range(51):
        a=(13+idx*4+k)*2.39996
        r=.236+.084*(.5+.5*sin(k*11.393))
        px=x+r*cos(a);pz=z+r*sin(a)
        for n in range(3):
            b=a+.89*n;size=.078+.061*cos(k*3.74+idx*1.92+n)
            w=.008+.003*cos(b)
            sprouts.append(([(px-w*sin(b),y+.001,pz+w*cos(b)),(px+w*sin(b),y+.001,pz-w*cos(b)),(px+size*cos(b)*.684,y+size,pz+size*sin(b)*.684)],[(0,1,2)]))
    cluster('Tree curb',rim,'cobbles')
    cluster('Root grass',sprouts,'lichen')

# Extend the canal beyond the playable foreground. Roofs turn away behind the tree line.
for side in [-1,1]:
    box('Near continuation',(side*15.8,.21,-.314),(17.8,1.404,4.052),'moss')
    for i in range(4):
        x=side*(9.62+i*4.26)
        h=rnd(3.8,5.74)
        box('End wall',(x,.91+(h-.91)/2,-2.462),(4.197,h-.91,4.611),'plaster',.014)
        wood('House ridge',(x,h+.12,-2.34),(4.342,.288,5.346),'roof',.025)


# Working edges of the canal. A bend behind the two terminal boathouses keeps
# an eye-level view down the arch in the neighbourhood.
for sg in [-1,1]:
    box('Quay extension',(sg*17,.134,2.17),(16,1.286,2.644),'moss',.01)
    for k in range(10):
        x=sg*(9.127+1.703*k)
        box('Bank course',(x,.819,3.146),(1.691,.196,.516),'cobbles',.012)
        box('Curb',(x,.912,3.396),(1.681,.057,.087),'slate',.012)
        if k%2==0:
            box('Finger pier',(x,.348,3.682),(.24,1.219,.417),'moss',.02)
            rod('Mooring',(x,.908,3.583),(x,1.249,3.583),.094,'beam',9)
        if k%3==0:
            if k==0 and sg<0:x=G['bankLanternX']
            rod('Canal lamp pole',(x,.732,2.965),(x,3.188,2.965),.059,'blackwood',10)
            rod('Canal bracket',(x,3.095,2.965),(x,3.066,3.437),.031,'blackwood',8)
            rod('Canal shade',(x,2.572,3.366),(x,3.044,3.366),.138,'paperEmber',23)
            for k in range(10):
                t=k*pi/5.
                rod('Canal rib',(x+.139*cos(t),2.572,3.366+.139*sin(t)),(x+.139*cos(t),3.038,3.366+.139*sin(t)),.005,'beam',6)
            for yy in [2.719,2.859]:
                loop('Binding ribbon',(x,yy,3.366),.14,.0056,'lacquer','xz',24)
            for h in [2.571,3.013]:rod('Canal shade collar',(x,h,3.366),(x,h+.05,3.366),.157,'blackwood',12)
    # A recessed water gate in the terminal building provides a covered passage.
    x=sg*(18.61 if sg>0 else 20.052)
    for k in [-1,1]:
        box('Lock house',(x,1.413,6.615+k*3.192),(4.76,3.746,2.696),'moss',.026)
        box('Plaster return',(x,2.714,6.615+k*3.192),(4.83,1.867,2.799),'plaster',.018)
    box('Gate lintel',(x,3.536,6.615),(4.93,.464,8.612),'beam',.019)
    box('Gatehouse',(x,4.822,6.615),(4.77,2.371,9.63),'plaster',.043)
    attic=[(1.809,5.895),(11.421,5.895),(11.421,6.131),(6.615,7.186),(1.809,6.131)]
    mesh('Lock attic',[(x+dx,y,z) for dx in (-2.381,2.381) for z,y in attic],
         [(0,1,2,3,4),(9,8,7,6,5)]+[(i,(i+1)%5,5+(i+1)%5,5+i) for i in range(5)],'plaster')
    for k in [-1,1]:
        box('Gabled roof',(x,6.62,6.615+k*2.766),(5.74,.217,5.777),'roof',.037,(k*.216,0,0))
    rod('Roof ridge',(x-2.881,7.259,6.615),(x+2.881,7.259,6.615),.117,'shingle',10)
    faceX=x-sg*2.409
    wood('Lock cornice',(faceX,5.926,6.615),(.259,.21,9.817),'blackwood',.005)
    # The ridgeline carries the vent, a real recessed round grille.
    for k in [-1,1]:
        rod('Lock bargeboard',(faceX-sg*.12,7.114,6.615),(faceX-sg*.12,5.928,6.615+k*5.411),.114,'beam',8)
        rod('Attic stay',(faceX,5.997,6.615+k*3.446),(faceX-sg*.052,6.706,6.615+k*1.481),.062,'beam',7)
        box('King post',(faceX,6.308,6.615+k*1.781),(.163,.767,.141),'beam')
    rod('Louvre shadow',(faceX+sg*.121,6.468,6.615),(faceX-sg*.044,6.468,6.615),.366,'pitch',32)
    loop('Attic vent',(faceX-sg*.06,6.468,6.615),.361,.044,'beam','yz',36)
    for v in range(-3,4):
        r=sqrt(.365**2-(v*.087)**2)
        box('Attic grille',(faceX-sg*.073,6.468,6.615+v*.087),(.081,2*r,.024),'lattice')
    for k in range(-2,3):
        z=6.615+k*1.794
        box('Studio window',(faceX,4.766,z),(.063,1.438,1.328),'bar' if k%2==0 else 'pitch')
        for j in range(-4,5):
            wood('Vertical grille',(faceX-sg*.074,4.766,z+j*.158),(.054,1.534,.041),'beam')
        for j in [-.758,0,.758]:
            wood('Window rail',(faceX-sg*.071,4.766+j,z),(.087,.081,1.575),'blackwood')
        wood('Timber lining',(faceX-sg*.079,4.779,z-.892),(.168,2.421,.147),'beam')
    for k in [-1,1]:
        z=6.62+k*1.886
        rod('Guide post',(faceX-sg*.092,-.37,z),(faceX-sg*.092,3.458,z),.144,'beam',12)
        lantern('Sluice light',faceX-sg*.537,2.226,z,.212,.593,False,'lampshade')
        rod('Hanger',(faceX-sg*.537,3.192,z),(faceX-sg*.537,3.579,z),.016,'rope')
        rod('Side hanger',(faceX-sg*.537,3.391,z),(faceX+.012*sg,3.432,z),.033,'beam')
    # Retractable timber leaves close behind a boat. Both gates are closed at
    # the return instant, so there is no teleport through an open arch.
    gx=G['boat']['locks'][0 if sg>0 else 1][0]
    gate=group('LockEast' if sg>0 else 'LockWest',(gx,0,6.615))
    first=len(scene.objects)
    for j in range(16):
        z=6.615+(j-7.5)*.235
        wood('Sluice plank',(gx,1.567,z),(.106,3.582,.235),'beam',.0026)
    for y in [.253,1.157,2.914]:
        wood('Lock reinforcement',(gx-sg*.067,y,6.615),(.082,.161,3.79),'blackwood',.01)
        for j in [-7.5,-5.5,-3.5,-1.5,1.5,3.5,5.5,7.5]:
            z=6.615+j*.235
            rod('Sluice stud',(gx-sg*.102,y,z),(gx-sg*.125,y,z),.025,'darkBronze',9)
    for z in [5.627,7.603]:
        path('Sluice lift ring',[(gx-sg*.178,1.037+.111*sin(2*pi*i/22),z+.111*cos(2*pi*i/22)) for i in range(22)],.018,'darkBronze',True)
        rod('Sluice shackle',(gx-sg*.068,1.146,z),(gx-sg*.208,1.146,z),.036,'darkBronze',12)
    attach(gate,first)
    # The buildings at the end face a row of granite steps and a deep passage.
    x=sg*27.864
    box('Lock termination',(x,2.098,6.295),(1.649,5.937,15.633),'moss',.01)
    box('Lock deep door',(x-sg*.839,1.514,6.412),(.298,3.614,4.877),'blackwood')
    for k in [-2,-1,0,1,2]:wood('Lock trim',(x-sg*1.052,1.563,6.412+.965*k),(.171,3.779,.19),'beam')
    box('Outer bank',(sg*32.58,-.64,5.85),(16.72,1.34,36.1),'moss')
    for k in range(-3,4):
        x2=sg*rnd(26.,38.);z=k*5.016+5.85
        h=rnd(5.4,9.002)
        box('Outer house',(x2,h/2,z),(3.457,h,5.273),'plaster')
        box('Outer ridge',(x2,h,z),(3.991,.495,5.964),'roof')
# Half-round copper rain gutters and projecting scuppers under the eaves.
for x,post in [(-6.366,-6.4),(6.341,6.44)]:
    # Rolled outlet, hollow return, bronze saddle, stand-off and head.
    # Use the developed tube with an open end up against the lip of the eave.
    pipe=[(1.53,3.832),(1.53,3.687),(1.529,3.646),(1.507,3.618),(1.467,3.593),(1.269,3.504),(1.186,3.46),(1.152,3.429),(1.143,3.389),(1.143,1.254),(1.147,1.221),(1.155,1.194),(1.178,1.162),(1.215,1.132),(1.453,1.026),(1.473,1.017)]
    n=30
    vv=[];ff=[]
    for j,(z,y) in enumerate(pipe):
        za,ya=pipe[max(j-1,0)];zb,yb=pipe[min(j+1,len(pipe)-1)]
        angle=math.atan2(zb-za,ya-yb)
        for k in range(n):
            q=k*2*pi/n
            r=.036 if j<len(pipe)-1 else .037
            vv.append((x+r*cos(q),y+r*sin(q)*sin(angle),z+r*sin(q)*cos(angle)))
            if j:
                h=(j-1)*n+k;p=(j-1)*n+(k+1)%n
                ff.append((h,p,p+n,h+n))
    shell=list(vv)
    for j in [len(pipe)-2,len(pipe)-1]:
        for k in range(n):
            p=Vector((x,pipe[j][1],pipe[j][0]))
            vv.append(p.lerp(Vector(shell[j*n+k]),.86))
    end=n*len(pipe)
    for k in range(n):
        p=(k+1)%n
        ff.append((end+k,end+p,end+n+p,end+n+k))
        ff.append((end+n+k,end+n+p,end-n+p,end-n+k))
    mesh('Downspout',vv,ff,'darkBronze',smooth=True)
    rod('Outlet shadow',(x,1.026,1.453),(x,1.024,1.4573),.0333,'pitch',24)
    for k in range(4):
        y=1.301+.633*k
        lathe('Downspout clip',(x,y,1.143),[(.035,-.014),(.039,-.014),(.041,-.012),(.042,-.008),(.042,.008),(.041,.012),(.039,.014),(.035,.014),(.035,-.014)],'copper',32)
        dx=x-post
        rod('Saddle stud',(x,y,1.107),(post+dx*.471,y,1.029),.011,'darkBronze',12)
        rod('Saddle pin',(x,y,1.179),(x,y,1.188),.0076,'darkBronze',9)
        rod('Saddle head',(x,y,1.187),(x,y,1.193),.009,'copper',6)
for q in drains:
    # Each drop strikes a cast strainer before entering the recess.
    for side in [-1,1]:
        box('Gully frame',(q+.017*side,F-.003,1.458),(.007,.008,.553),'darkBronze',.0013)
        for zz in [1.219,1.704]:box('Strainer foot',(q+.017*side,F-.017,zz),(.009,.031,.027),'darkBronze',.0015)
    for i in range(25):
        box('Slotted gully',(q,F-.003,1.19+.0218*i),(.031,.006,.007),'darkBronze',.0016)
    box('Soakaway',(q,F-.032,1.466),(.049,.008,.561),'mortar',.002)
    for v in range(6):
        z=1.75+.34*v
        y=F-.16*(v+1)+(.006 if v==5 else 0.)
        box('Limestone runnel',(q,y-.024,z+.157),(.052,.006,.353),'mortar',.0018,(-.022,0,0))
        box('Damp backing',(q,y+.052,z-.013),(.049,.163,.016),'mortar',.002)
        if v<5:
            for side in [-1,1]:
                box('Dressed lip',(q+side*.019,y-.019,z+.178),(.006,.014,.316),'slate',.002)
    # The partly submerged tread above the water line has a real 42 mm slot.
    # Anchor to both shoulders of that cut. The ring is embedded by 10-16 mm.
    def sleeve(name,profile,mat,n=22):
        vs=[];fs=[]
        for index,(z,rad) in enumerate(profile):
            y=.064-(z-3.423)/11.
            for i in range(n):
                a=2*pi*i/n
                vs.append((q+rad*cos(a),y+rad*sin(a),z))
                j=(index+1)%len(profile)
                h=(i+1)%n
                fs.append((index*n+i,index*n+h,j*n+h,j*n+i))
        return mesh(name,vs,fs,mat,smooth=True)
    sleeve('Lapped outlet',[(3.436,.0181),(3.436,.053),(3.453,.053),(3.457,.051),
          (3.457,.032),(3.46,.029),(3.472,.026),(3.474,.022),(3.474,.0181)],'peened')
    for a in [.58,pi-.58,pi+.58,2*pi-.58]:
        x=q+.041*cos(a);y=.062+.041*sin(a)
        rod('Outlet rivet',(x,y,3.453),(x,y,3.462),.0057,'copper',12,.0043)
    # Slightly tapered bronze body, rolled lip and continuous inner wall.
    sleeve('Drain spout',[(3.423,.020),(3.466,.0204),(3.669,.0185),(3.726,.019),
          (3.741,.0235),(3.749,.024),(3.753,.021),(3.753,.0167),
          (3.75,.015),(3.423,.015)],'peened',24)
    sleeve('Outlet flange',[(3.472,.019),(3.472,.0235),(3.475,.0245),(3.481,.023),(3.481,.019)],'zinc')
    sleeve('Outlet bead',[(3.727,.0184),(3.727,.021),(3.729,.022),(3.733,.022),(3.734,.019)],'copper')
    sleeve('Spout patina',[(3.744,.023),(3.744,.0244),(3.748,.0247),(3.749,.023)],'zinc')
    rod('Drain bore',(q,.061,3.448),(q,.06,3.462),.0152,'pitch',15)
# Counter and window details: end caps, seams, exposed pegs and screen.
for xx in [-1.592,1.592]:
    for y in [1.062,1.689]:
        peg('Through peg',(xx,y,wall+.1545),.011,'darkBronze')
# Bark leaves and spent flowers in the tread joints, swept away from the walking line.
for j in range(79):
    x=rnd(-6.28,6.28)
    if abs(x)<1.71:continue
    k=rng.choice([0,0,1,2,3,4])
    z=1.75+.34*k+rnd(.052,.083);y=F-.16*(k+1)+.00008+(.006 if k==5 else 0.)
    center,w,bv=min((v for v in treads[k] if v[1]>.156),key=lambda v:abs(x-v[0])-v[1]*.5)
    x=center+max(-w*.5+bv+.047,min(w*.5-bv-.047,x-center))
    r=rnd(.013,.043);s=rnd(.006,.016)
    shape=[(-r,0,0),(-.2*r,.001,s),(r,.0051,0),(.29*r,0,-s),(.21*r,.004,0)]
    mesh('Drift',shape,[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],rng.choice(['umber','linen','leaves','lichen']),(x,y,z),(0,rnd(-pi,pi),0))

