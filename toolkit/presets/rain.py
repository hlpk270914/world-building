"""汀岸. Distances are metres above the road surface."""
P=cfg['palette']
for key,h in P.items():
    material(key,h,.28 if key in ['metal','frame','roof','glass'] else .52,.45 if key in ['metal','frame','roof'] else .02,.22 if key=='glass' else 1)
for key,h in {'concrete':'#908e84','curb':'#b5b0a2','trim':'#dec9a1','woodDark':'#734637','rubber':'#171b1c','brass':'#be8b55','bike':'#c35a32','sign':'#234342','panel':'#e4dbb0','poster':'#577378','stop':'#edd7ad','notice':'#ede4ce','steel':'#bcc7bf','flute':'#324e4e','paving':'#7e827b','grate':'#394344'}.items():
    material(key,h,.39 if key in ['steel','bike','brass'] else .61,.66 if key in ['steel','brass'] else 0)
material('light','#ffda8b',.21,0,1,3)
W,H,D=(cfg['geometry'][k] for k in ('width','roof','depth'))
b=W/2
floor=.16
# Stone boarding island and chamfered curb.
base=box('boarding',(0,.068,-1.68),(26,.136,6.3),'paving',.015)
base['collision']='ground'
for i in range(-12,13):
    box('kerb',(i,.078,1.49),(.992,.156,.27),'curb' if i%4 else 'concrete',.016)
for i in range(-5,6):
    for j in range(4):
        box('slab',(i*.94,.145,1.04-j*.62),(.935,.03,.614),'concrete' if rng.random()<.55 else 'paving',.004)
# Riveted edge and two open bays.
for x in [-b+.24,b-.24]:
    for z in [-.89,.93]:
        box('plinth',(x,.28,z),(.26,.24,.29),'curb',.018)
        box('shoe',(x,.405,z),(.215,.025,.215),'metal',.004)
        box('column',(x,(H+.27)/2,z),(.14,H-.28,.14),'frame',.013)
        box('foot',(x,.52,z),(.16,.21,.16),'flute',.009)
        for dx in [-.076,.076]:
            for dz in [-.078,.078]:rod('bolt',(x+dx,.417,z+dz),(x+dx,.436,z+dz),.014,'steel',6)
        rod('brace',(x,2.28,z),(x,2.72,z*.38),.044,'frame')
    box('beam',(x,H-.21,0),(.16,.19,D),'frame',.02)
    box('side',(x,1.49,.02),(.016,1.94,1.68),'glass',.004)
    for y in [.505,1.08,2.48]:
        box('edge',(x,y,.02),(.075,.052,1.73),'metal',.008)
    for y in [1.135,1.18]:
        box('safety stripe',(x, y,.02),(.021,.021,1.69),'bright')
for x in [-1.4,0,1.4]:
    box('mullion',(x,1.517,-.89),(.062,2.38,.068),'frame',.008)
for y in [.38,1.09,2.46]:
    box('rail',(0,y,-.89),(W-.45,.065,.076),'frame',.007)
for x,w in [(-1.98,1.11),(-.7,1.37),(.7,1.37),(1.98,1.11)]:
    box('screen',(x,1.42,-.89),(w,2.04,.016),'glass',.002)
# Radius roof, rolled seams and deep front eave.
for j in range(9):
    t=(j-4)*.32
    y=H+.065-.096*t*t
    box('standing seam',(0,y,t),(W+.55,.115,.34),'roof',.009,(t*.19,0,0))
    if j!=8:box('roof ridge',(0,y+.058,t+.157),(W+.57,.045,.033),'metal',.006,(t*.19,0,0))
for z in [-1.441,1.441]:
    box('fascia',(0,H-.222,z),(W+.62,.255,.128),'frame',.023)
    box('drip edge',(0,H-.103,z),(W+.68,.047,.17),'roof',.011)
    box('thin band',(0,H-.302,z*1.047),(W+.55,.027,.009),'brass',.003)
for x in [-b-.29,b+.29]:
    path('rim',[(x,H+.07-.096*(j/10)**2,j/10) for j in range(-14,15)],.07,'frame',False,10)
for x in [-1.6,1.35]:
    box('luminaire',(x,H-.17,.25),(1.58,.12,.29),'metal',.025)
    for sign in [-1,1]:
        dx=x+sign*.577
        rod('light hanger',(dx,H-.128,.25),(dx,H+.008,.25),.022,'metal',12)
        box('mounting shoe',(dx,H-.012,.25),(.184,.032,.261),'frame',.005)
    for z in [.198,.296]:
        rod('tube',(x-.694,H-.237,z),(x+.694,H-.237,z),.028,'light',14)
# Bench with stained wood slats, legs, arm rests.
for x in [-2.02,-.54,.94]:
    for z in [-.59,-.23]:
        box('bench leg',(x,.372,z),(.067,.427,.076),'frame',.014)
        box('bench bracket',(x,.175,z),(.15,.032,.14),'metal',.006)
    box('seat base',(x,.55,-.412),(.107,.08,.59),'frame',.008)
    rod('backrest',(x,.505,-.66),(x,1.15,-.792),.034,'frame')
    path('arm',[(x,.573,-.2),(x,.798,-.2),(x,.83,-.24),(x,.83,-.65),(x,.79,-.688),(x,.57,-.688)],.026,'metal')
for j in range(5):
    box('seat slat',(-.54,.61,-.163-j*.111),(3.41,.052,.097),'wood' if j%2==0 else 'woodDark',.009)
for j in range(3):
    box('back slat',(-.54,.835+j*.119,-.666-j*.024),(3.41,.095,.042),'wood' if j!=1 else 'woodDark',.009,(radians(-11),0,0))
    for x in [-2.02,-.54,.94]:
        yc=.835+j*.119;zc=-.666-j*.024
        rod('seat isolator',(x,yc,zc-.065),(x,yc,zc-.018),.024,'rubber',16)
        rod('stud',(x,yc,zc-.062),(x,yc,zc+.027),.013,'brass',12)
        box('stud cut',(x,yc,zc+.02705),(.016,.002,.00033),'dark')
# Signs are printed with generated canvas artwork in the web adapter.
for span,height,centre,z in [(1.134,1.51,1.98,-.817),(1.134,1.83,-1.98,-.831)]:
    for sign in [-1,1]:
        y=height+sign*.399
        box('notice rail',(centre,y,z),(span+.074,.041,.069),'metal',.005)
        for s in [-1,1]:
            u=centre+s*(span/2+.022)
            box('notice clamp',(u,y,-.858),(.069,.064,.106),'frame',.006)
            rod('notice nut',(u,y,-.868),(u,y,-.776),.011,'steel',6)
box('timetable frame',(1.925,1.51,-.74),(.997,1.836,.14),'frame',.032)
pane('timetable',(1.925,1.51,-.66951),.904,1.74,'panel')
box('poster frame',(-1.965,1.83,-.798),(.854,1.025,.063),'frame',.019)
pane('lake print',(-1.965,1.83,-.76601),.776,.953,'poster')
box('name box',(-1.57,H-.229,1.53),(2.426,.435,.095),'frame',.022)
pane('name',(-1.57,H-.229,1.57802),2.35,.38,'sign')
box('route lip',(1.97,H-.218,1.507),(1.27,.175,.022),'trim',.01)
pane('way',(1.97,H-.218,1.51852),1.225,.152,'notice')
x,z=3.94,1.11
rod('stop foot',(x,floor,z),(x,.38,z),.205,'concrete',24,.156)
rod('stop mast',(x,.36,z),(x,2.71,z),.047,'frame',16)
for i in [0,1,2]:
    rod('warning',(x,.52+i*.18,z),(x,.612+i*.18,z),.05,'accent',16)
rod('roundel',(x,2.34,z-.087),(x,2.34,z+.087),.444,'frame',64)
rod('roundel rim',(x,2.34,z+.087),(x,2.34,z+.104),.415,'trim',64)
pane('stop face',(x,2.34,z+.10449),.798,.798,'stop')
box('stop bulletin',(x,1.467,z+.048),(.46,.756,.09),'frame',.02)
pane('directions',(x,1.467,z+.09349),.417,.718,'notice')
# Rainwater downpipe.
path('drain',[(-b+.03,2.806,-1.315),(-b+.03,2.533,-1.315),(-b+.03,2.36,-1.026),(-b+.03,.357,-1.026),(-b+.03,.273,-1.245)],.043,'metal')
for i in range(4):
    box('drain clamp',(-b+.03,.47+.56*i,-1.026),(.118,.036,.105),'frame',.006)
# Original commuter bicycle.
def bicycle(cx,z):
    cy=.506
    def pos(x,y,d=0):return (cx+x,cy+y,z+d)
    material('saddle hide','#55362b',.41)
    material('tirewall','#97714a',.72)
    material('hub alloy','#7b807e',.29,.74)
    for x in [-.55,.55]:
        # The loaded casing flattens onto the slab. Sample all four
        # cardinal directions so the underside isn't lost between facets.
        tire=path('tire',[pos(x+.319*cos(t),.319*sin(t)) for t in [i*pi/64 for i in range(128)]],.029,'rubber',True,16)
        for v in tire.data.vertices:v.co.z=max(.15991,v.co.z)
        tire.data.update()
        loop('rim',pos(x,0),.291,.010,'steel',n=80)
        rod('hub',pos(x,0,-.037),pos(x,0,.037),.021,'metal',16)
        rod('spindle',pos(x,0,-.086),pos(x,0,.086),.010,'steel',12)
        for d in [-1,1]:
            loop('sidewall',pos(x,0,.0271*d),.311,.0038,'tirewall',n=96)
            rod('flange',pos(x,0,.029*d),pos(x,0,.033*d),.036,'hub alloy',18)
            rod('track nut',pos(x,0,.064*d),pos(x,0,.077*d),.016,'steel',6)
        for i in range(28):
            t=pi*i/14
            v=t+(.73 if i%4<2 else -.73)
            rod('spoke',pos(x+.027*cos(v),.027*sin(v),.032 if i%2 else -.032),pos(x+.29*cos(t),.29*sin(t)),.00136,'steel',5)
        rod('valve',pos(x-.274,0),pos(x-.293,0),.004,'rubber',8)
        lo,hi=(.372,3.242) if x<0 else (.437,2.18)
        for offset in [-.017,0,.017]:
            path('fender',[pos(x+.365*cos(t),.365*sin(t),offset) for t in [lo+i*(hi-lo)/28 for i in range(29)]],.011,'bike')
        for d in [-1,1]:
            path('mudguard brace',[pos(x,0,.055*d),pos(x+.365*cos(lo+.12),.365*sin(lo+.12),.026*d),pos(x+.365*cos(lo+.12),.365*sin(lo+.12),0)],.0035,'steel')
    for a,b1,r in [((-.046,-.038),(-.178,.411),.018),((-.046,-.038),(.398,.345),.021),((-.16,.347),(.372,.442),.017),((.406,.343),(.331,.542),.024)]:
        rod('frame',pos(*a),pos(*b1),r,'bike',16)
    for d in [-1,1]:
        path('fork',[pos(.55,0,.052*d),pos(.504,.078,.054*d),pos(.415,.331,.05*d),pos(.405,.359,.037*d),pos(.402,.36)],.015,'bike',n=12)
        path('dropout',[pos(-.55,0,.058*d),pos(-.176,-.027,.041*d),pos(-.046,-.038,.024*d)],.012,'bike',n=10)
        path('seat stay',[pos(-.55,0,.058*d),pos(-.241,.337,.044*d),pos(-.178,.405)],.011,'bike',n=10)
        rod('stirrup',pos(.42,.321,.047*d),pos(.44,.264,.026*d),.008,'hub alloy')
        box('brake shoe',pos(.44,.264,.018*d),(.048,.015,.014),'rubber',.003,(0,0,.389))
    rod('seat post',pos(-.174,.401),pos(-.21,.532),.013,'steel',14)
    rod('seat clamp',pos(-.17,.389),pos(-.178,.412),.022,'hub alloy',16)
    ball('saddle',pos(-.242,.548),(.092,.034,.084),'saddle hide')
    ball('nose',pos(-.15,.547),(.092,.025,.038),'saddle hide')
    path('handlebars',[pos(.21,.606,-.292),pos(.32,.63,-.166),pos(.365,.624,-.113),pos(.365,.624,.113),pos(.32,.63,.166),pos(.21,.606,.292)],.012,'steel')
    for d in [-1,1]:
        rod('handgrip',pos(.294,.627,.197*d),pos(.212,.605,.293*d),.019,'rubber',14)
        rod('end plug',pos(.212,.605,.293*d),pos(.208,.604,.298*d),.0195,'brass',14)
        rod('collar',pos(.309,.627,.18*d),pos(.298,.626,.195*d),.019,'hub alloy')
        path('brake lever',[pos(.313,.629,.178*d),pos(.375,.601,.17*d),pos(.354,.591,.211*d),pos(.293,.58,.269*d)],.007,'hub alloy')
        ball('lever end',pos(.293,.58,.269*d),(.009,.009,.009),'steel',10,6)
        path('cable',[pos(.367,.601,.176*d),pos(.407,.543,.154*d),pos(.46,.479,.092*d),pos(.458,.422,.058*d),pos(.419,.34,.043*d),pos(.42,.32,.047*d)],.0033,'rubber')
    path('stem',[pos(.34,.515),pos(.309,.59),pos(.31,.61),pos(.365,.624)],.016,'steel',n=12)
    rod('clamp',pos(.365,.624,-.023),pos(.365,.624,.023),.022,'metal',14)
    rod('headset',pos(.354,.482),pos(.344,.509),.026,'steel',16)
    rod('bracket',pos(-.046,-.038,-.041),pos(-.046,-.038,.041),.028,'bike',16)
    rod('crank spindle',pos(-.046,-.038,-.087),pos(-.046,-.038,.087),.016,'hub alloy',12)
    loop('chainring',pos(-.046,-.038,.065),.088,.009,'steel')
    loop('rear sprocket',pos(-.55,0,.065),.036,.006,'metal')
    for i in range(5):
        t=2*pi*i/5
        for x,y,r in [(-.046,-.038,.09),(-.55,0,.037)]:
            rod('spider',pos(x,y,.065),pos(x+r*cos(t),y+r*sin(t),.065),.008,'steel',8,.006)
    chain=[pos(-.046+.098*cos(t),-.038+.098*sin(t),.065) for t in [pi/2-i*pi/17 for i in range(18)]]
    chain+=[pos(-.55+.043*cos(t),.043*sin(t),.065) for t in [-pi/2-i*pi/10 for i in range(11)]]
    path('chain',chain,.006,'dark',True)
    for d in [-1,1]:
        x,y=(-.046+.115*d,-.038-.122*d)
        rod('crank',pos(-.046,-.038,.086*d),pos(x,y,.086*d),.016,'hub alloy',10,.012)
        rod('pedal shaft',pos(x,y,.08*d),pos(x,y,.194*d),.008,'steel',10)
        box('tread',pos(x,y,.149*d),(.081,.022,.089),'rubber',.005)
        for s in [-1,1]:
            box('reflector',pos(x+s*.04,y,.149*d),(.004,.012,.063),'accent',.001)
            for j in range(4):
                box('tooth',pos(x+s*.027,y,.149*d+(j-1.5)*.022),(.011,.026,.006),'steel',.001)
        rod('crank bolt',pos(-.046,-.038,.088*d),pos(-.046,-.038,.105*d),.011,'steel',6)
    rod('kickstand',pos(-.157,-.028,-.036),pos(-.27,-.345,-.169),.009,'metal')
    box('stand shoe',pos(-.27,-.339,-.169),(.043,.014,.018),'rubber',.005)
    for j in range(5):box('rack',pos(-.56,.391,j*.04-.08),(.46,.016,.013),'steel')
    for u in [-.733,-.368]:
        rod('rack crosspiece',pos(u,.384,-.091),pos(u,.384,.091),.009,'steel',9)
    rod('axle',pos(-.55,0,-.096),pos(-.55,0,.096),.015,'steel',12)
    for d in [-.08,.08]:
        rod('stay',pos(-.55,0,d),pos(-.739,.39,d),.009,'steel')
        rod('rack strut',pos(-.368,.39,d),pos(-.189,.417,0),.008,'steel',9)
        rod('axle nut',pos(-.55,0,d*.966),pos(-.55,0,d*1.22),.016,'metal',6)
bicycle(-4.04,1.013)
# Roadside utility poles, rail, distant power lines.
for i in range(-4,5):
    x=i*14-7.75
    rod('pole',(x,0,-2.46),(x,7.82,-2.46),.151,'concrete',13,.088)
    for j in [0,1]:
        box('crossarm',(x,7.24-j*.7,-2.46),(.086,.102,1.962),'woodDark')
        for k in [-1,1]:
            z=-2.46+k*.733
            rod('insulator',(x,7.24-j*.7,z),(x,7.48-j*.7,z),.056,'dark',8)
            if i<4:path('cable',[(x+f,7.47-j*.7-.66*sin(pi*f/14),z) for f in [n*.5 for n in range(29)]],.013,'dark',False,5)
    if i in [0,1]:
        for j in range(5):rod('warning band',(x,.54+j*.227,-2.46),(x,.653+j*.227,-2.46),.153,'accent' if j%2 else 'dark')
for i in range(-12,13):
    box('barrier strut',(i*2,.495,-3.33),(.093,.765,.13),'metal',.006)
for y in [.52,.86]:box('lake rail',(0,y,-3.33),(50,.095,.085),'steel',.018)
# Continuous roadbed around each open drain. The reflection surface at
# zero height has the same apertures. Keep its machined rim proud by 4 mm.
for a,b1 in [(1.399,1.676),(1.872,7.5)]:
    box('road foundation',(0,-.095,(a+b1)*.5),(65,.184,b1-a),'dark')
left=-32.5
for k in range(-4,6):
    right=k*3.44+.44 if k<5 else 32.5
    box('drain haunch',((left+right)/2,-.094,1.774),(right-left,.182,.221),'dark')
    left=right+.72
for j in range(-5,6):
    box('road paint',(5*j,-.001,4.482),(2.8,.006,.098),'bright')
box('edge paint',(0,-.001,1.974),(65,.008,.114),'accent')
# Seat fixings, retaining shoes, clips and rubber pads are physical geometry.
for x in [-2.02,-.54,.94]:
    for j in range(5):
        # Keep the front washer clear of the armrest ferrule.
        z=-.1455 if j==0 else -.163-j*.111
        rod('seat washer',(x,.636,z),(x,.638,z),.0148,'steel',18)
        rod('coach bolt',(x,.638,z),(x,.642,z),.0121,'brass',6)
        box('drive slot',(x,.6421,z),(.011,.0007,.0023),'dark',.0002)
    for z in [-.59,-.23]:
        for u in [-.048,.048]:
            rod('anchor',(x+u,.19,z),(x+u,.207,z),.012,'steel',6)
for x in [-b+.24,b-.24]:
    for y in [.65,1.97,2.258]:
        for z in [-.759,.787]:
            box('glass clip',(x,y,z),(.066,.074,.131),'metal',.006)
            for sg in [-1,1]:
                rod('clip bolt',(x+sg*.027,y,z),(x+sg*.04,y,z),.017,'steel',12)
    for y in [.57,2.312]:
        for z in [-.481,.501]:
            rod('tension pad',(x-.018,y,z),(x+.018,y,z),.021,'rubber',16)
for x in [-2.348,-1.517,-1.288,-.109,.109,1.286,1.529,2.365]:
    for y in [.544,2.259]:
        box('backing plate',(x,y,-.89),(.053,.108,.056),'metal',.003)
        rod('flat rivet',(x,y,-.927),(x,y,-.85),.012,'steel',12)
# The slots remain open on the underside.
for j in range(-4,5):
    x=j*3.44+.8
    for z in [1.667,1.88]:
        box('drain lip',(x,-.008,z),(.766,.024,.023),'metal',.003)
    for d in [-.371,.371]:box('drain rim',(x+d,-.008,1.775),(.023,.025,.24),'metal',.002)
    for k in range(14):
        box('drain crossbar',(x-.339+k*.052,-.006,1.773),(.017,.021,.226),'grate',.004)
box('reverse verge',(0,-.002,10.76),(48,.124,6.93),'paving',.012)
for x in [-9.6,-5.3,5.9,9.74]:
    box('tree base',(x,.122,-1.962),(1.032,.094,1.021),'concrete',.008)
    box('Tree surround',(x,.182,-1.962),(.998,.034,.988),'metal',.006)
    rod('Mulch',(x,.194,-1.962),(x,.211,-1.962),.469,'woodDark',52)
for x in [-11.,11.]:
    box('Bank',(x,-.522,-3.775),(27,1.11,1.776),'curb',.031)

# Sunken catch basins. Slots are cut through the planar water layer in the viewer.
for j in range(-4,5):
    x=j*3.44+.8
    box('sump',(x,-.064,1.774),(.72,.024,.206),'dark')
    for z in [1.674,1.871]:
        box('return flange',(x,-.042,z),(.72,.063,.013),'grate')
    for s in [-1,1]:
        box('cross flange',(x+.357*s,-.042,1.774),(.014,.063,.206),'grate')
        for z in [1.669,1.88]:
            rod('locking pin',(x+.347*s,.003,z),(x+.347*s,.006,z),.006,'steel',8)
for x in [-2.02,-.54,.94]:
    rod('spacer',(x,.626,-.2),(x,.651,-.2),.034,'frame',20)
    rod('arm mount',(x,.805,-.675),(x,.85,-.675),.036,'frame',18)
for x in [-b+.24,b-.24]:
    for y in [.57,2.312]:
        for z in [-.481,.501]:
            box('glass gasket',(x,y,z),(.055,.059,.086),'frame',.005)
            for sg in [-1,1]:
                rod('gasket fastener',(x+sg*.021,y,z),(x+sg*.03,y,z),.012,'steel',16)
    for y in [.65,1.97,2.258]:
        for z in [-.785,.813]:
            box('clip mount',(x,y,z),(.074,.088,.096),'frame',.008)
# Continue the embankment beyond the shelter and road, with a real up-slope behind the viewer.
box('far garden',(0,-.543,38.92),(117,1.052,49.45),'paving',.016)
for s in [-1,1]:
    box('road extension',(s*35,-.148,-1.659),(44,.43,6.23),'paving',.013)
    for j in range(6):
        box('further rail',(s*(26+j*4),.537,-3.33),(.081,.975,.129),'metal',.004)
    box('further hand rail',(s*38,.86,-3.33),(26,.078,.09),'steel',.014)
    box('verge continuation',(s*38.22,-.108,10.76),(28.51,.326,6.93),'paving',.012)
    box('further guard',(s*39.52,.291,13.944),(24.01,.513,.228),'concrete',.014)
    box('top rail',(s*39.52,.841,13.944),(24.01,.067,.067),'frame',.004)
    for j in range(12):
        x=s*(28.4+2*j)
        box('bridge rail pier',(x,.556,13.944),(.165,1.09,.155),'frame',.013)
    for j in range(13,60):
        box('verge coping',(s*j,.054,1.489),(.997,.149,.271),'curb',.012)
    for j in range(6,13):box('centre stripe',(s*5*j,-.001,4.482),(2.8,.006,.098),'bright')
    box('outer line',(s*46.51,-.001,1.974),(28.072,.008,.114),'accent')
    box('reverse paint',(s*30.27,-.001,7.012),(60.54,.007,.102),'bright')
    # At each end the road enters a mountain gallery. Model the entire
    # vaulted lining and continuous raised walkways, including the soffit.
    box('asphalt subgrade',(s*46.79,-.096,4.459),(28.582,.184,6.44),'dark')
    def arch(station,spread,ri,ro,stone,wedges):
        for i in range(wedges):
            a=i*pi/wedges;b1=(i+1)*pi/wedges
            def pt(x,t,r):return (s*x,2.671+sin(t)*r,4.455+cos(t)*r)
            vs=[pt(x,t,r) for x in [station,station+spread] for t,r in [(a,ri),(a,ro),(b1,ro),(b1,ri)]]
            fs=[(0,1,2,3),(4,5,6,7)]+[(k,(k+1)%4,4+(k+1)%4,4+k) for k in range(4)]
            mesh('tunnel voussoir',vs,fs,stone,bev=.007 if spread<1 else 0)
    arch(51.66,9.83,3.86,4.813,'dark',34)
    arch(51.28,.384,3.828,4.741,'concrete',33)
    arch(51.19,.21,4.615,4.81,'trim',34)
    box('tunnel return',(s*61.5,3.27,4.455),(.164,7.13,8.29),'dark',.003)
    for side in [-1,1]:
        z=4.455+side*4.31
        box('tunnel pier',(s*51.492,1.324,z),(.414,2.728,.963),'concrete',.022)
        box('arch spring',(s*51.46,2.66,z),(.568,.171,1.094),'trim',.009)
        box('sidewall masonry',(s*56.54,1.323,z),(9.844,2.712,.907),'dark')
        box('elevated walk',(s*57,.004,4.455+side*3.38),(11.1,.224,.978),'metal')
        box('wing wall',(s*52.108,1.817,z+side*2.61),(1.206,4.32,4.39),'concrete',.016)
        for j in range(6):
            box('cat eye',(s*51.283,.4+.256*j,z),(.024,.107,.751),'accent' if j%2 else 'frame',.006)
        for j in range(4):
            box('tunnel marker',(s*(52.42+j*2.416),2.402,z-side*.458),(.791,.056,.023),'light',.003)
    for j in range(5):box('tunnel soffit light',(s*(52.1+2.27*j),6.51,4.455),(.402,.077,.984),'light',.008)
for i in range(-14,15):
    x=i*1.91
    box('verge wall',(x,.318,13.94),(1.906,.551,.227),'concrete',.012)
    box('wall crown',(x,.615,13.94),(1.904,.063,.28),'curb',.009)
    if i%2==0:
        box('pier',(x-.949,.539,13.94),(.29,1.02,.287),'curb',.018)
        box('pier slab',(x-.949,1.061,13.94),(.33,.059,.361),'concrete',.015)
    for k in (0,1):
        box('guard rail',(x,.751+.174*k,13.94),(1.914,.044,.049),'frame',.005)
