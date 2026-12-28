# New work starts in an empty metre-based stage, with removable floor and calibration guide.
material('neutral','#8c8c8c',.74)
material('guide','#dddddd',.46)
box('floor',(0,-.05,0),(10,.1,10),'neutral',.01)['collision']='ground'
box('ruler',(0,.5,0),(.025,1,.025),'guide',.002)['dynamic']=True
