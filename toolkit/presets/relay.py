# A fully original calibration instrument. No third-party inputs or project history.
P=cfg['palette']
for key,h in P.items():material(key,h,.35 if key=='brass' else .53,.9 if key=='brass' else 0)
material('gray card','#767676',.85)
material('white card','#ededed',.89)
material('light','#ffba53',.47,0,1,3)
material('black','#19252b',.6)
box('pedestal',(0,-.063,0),(3,.126,2),'blue',.055)['collision']='ground'
box('calibration 1m',(-.945,.5,.208),(.06,1,.06),'ivory',.004)['measureM']=1.
for i in range(11):
    box('tick',(-.945,.003+.0994*i,.239),(.038 if i%5==0 else .021,.004,.004),'black')
path('forward arrow',[(-.76,.003,.14),(-.76,.003,.66)],.009,'ivory')
path('arrow head',[(-.82,.003,.56),(-.76,.003,.66),(-.7,.003,.56)],.01,'ivory')
for x in [-.49,.49]:box('jamb',(x,.73,0),(.074,1.46,.106),'wood',.008)
for y in [.145,1.37]:box('rail',(0,y,0),(1.22,.092,.137),'wood',.009)
loop('calendar',(0,.76,-.08),.405,.011,'brass')
loop('phase',(0,.76,-.08),.265,.006,'brass')
rod('wire',(0,1.32,-.05),(0,1.1,-.05),.005,'brass')
rod('heart',(0,.767,-.05),(0,1.104,-.05),.089,'light',30)
for y in [.765,1.108]:rod('cap',(0,y-.017,-.05),(0,y+.017,-.05),.098,'brass',30)
hinge=group('hinge',(-.449,.226,.082))
for x in [-.413,.413]:
    parent(box('window stile',(x,.76,.082),(.052,1.07,.042),'wood',.006),hinge)
for y in [.253,1.267]:
    parent(box('window rail',(0,y,.082),(.814,.055,.045),'wood',.005),hinge)
for i in range(9):
    n=pi/18+i*pi/9
    parent(rod('ray',(-.38*cos(n),.764-.47*sin(n),.082),(.38*cos(n),.764+.47*sin(n),.082),.006,'brass',8),hinge)
for y in [.34,1.17]:
    rod('pin',(-.455,y-.055,.091),(-.455,y+.055,.091),.018,'brass',18)
for i,name in enumerate(['gray card','white card']):
    box('easel',(.66+i*.247,.194,.083),(.021,.388,.029),'brass',.003)
    box('foot',(.66+i*.247,.013,.084),(.114,.026,.125),'wood',.006)
    box('reference',(.66+i*.247,.395,.102),(.235,.24,.018),name,.003)
for y in [.76,1.053]:
    rod('orbit brace',(-.487,y,-.071),(-.063,y,-.071),.004,'brass')
    rod('orbit brace',(.062,y,-.071),(.487,y,-.071),.004,'brass')
for i in range(5):
    name='finish '+str(i)
    material(name,'#a3a4a4',.065+.22*i,1)
    ball('sample',(.574+i*.111,.051,.331),(.051,.051,.051),name,20,10)
