# triangles of the packed city by kind. python3 data/meshstat.py
import numpy as np,json
v=np.fromfile('data/city_v.bin',dtype=[('p','<i2',3),('s','<u2'),('uv','<u2',2),('n','i1',4),('m','u1',4),('c','u1',4)]);i=np.fromfile('data/city_i.bin','<u4')
W=json.load(open('data/world.json'));tm=np.vstack([v['m'][(i[c['i']:c['i']+c['c']]+c['v'])[::3]] for c in W['cells']]);mt=tm[:,0];aux=tm[:,2]
print('verts',len(v),'tris',len(tm))
for name,sel in(('walls',(mt<9)&(aux>0)),('chimneys, roof boxes',(mt<9)&(aux==0)),('tile roofs',(mt>=9)&(mt<=10)&(aux==0)),('flat roofs',(mt==11)&(aux==0)),('metal roofs',(mt==12)&(aux==0)),('eaves, caps, dormer lids',(mt>=9)&(mt<13)&(aux==1)),('glass, relief',(mt>=13))): print(' ',name,int(sel.sum()))
