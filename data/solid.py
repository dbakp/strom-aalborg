# What a car cannot drive through: houses and water, as a distance picture (2 m a dot, 128 = the wall, 10 steps a metre), 2400 x 2048 dots from (-2400, -2048). Read by js/streets.js (Solid)
# Every street of the map is open: where a house picture leans over a street, the street wins
import json,pickle,numpy as np,cv2
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,polygonize,linemerge
D=json.load(open('data/raw.json'));X0,Z0,PX=-2400.,-2048.,.5;W,H=9600,8192;R=lambda p:np.array(p,float).reshape(-1,2)/10
P=lambda q:np.round(np.c_[(q[:,0]-X0)/PX-.5,(-q[:,1]-Z0)/PX-.5]*16).astype(np.int32)
im=np.zeros((H,W),np.uint8);wa=im.copy();op=im.copy()
for b in D['b']:
    g=b['g']
    if g.get('building') in('roof','carport','bridge','shelter','bicycle_parking') or g.get('location')=='underground' or str(g.get('layer','0'))[0]=='-': continue
    for m in [b['p']] if 'p' in b else [m['p'] for m in b.get('m',[]) if m['r']!='inner']:
        if len(m)>=6: cv2.fillPoly(im,[P(R(m))],255,cv2.LINE_8,4)
ml=linemerge(unary_union([LineString(R(n['p'])) for n in D['n'] if n['g'].get('natural')=='coastline']));fr=box(-2560,-2100,2800,2160)
for p in polygonize(unary_union([fr.boundary]+(list(ml.geoms) if hasattr(ml,'geoms') else [ml]))):
    if p.contains(Point(60,560)) or p.contains(Point(1200,250)): cv2.fillPoly(wa,[P(np.array(p.exterior.coords))],255,cv2.LINE_8,4);[cv2.fillPoly(wa,[P(np.array(i.coords))],0,cv2.LINE_8,4) for i in p.interiors]
for n in D['n']:
    if n['g'].get('natural')=='water' and 'p' in n and len(n['p'])>5: cv2.fillPoly(wa,[P(R(n['p']))],255,cv2.LINE_8,4)
S=json.load(open('assets/streets.json'));Q=lambda x,z:tuple(P(np.array([[x,-z]]))[0].tolist())
for e in S['e']:
    if e[2]>4 and not e[5]: continue
    q=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]];w=max(3.4,min(e[3],5.)) if not e[5] else e[3]+3
    for u,v in zip(q,q[1:]): cv2.line(op,Q(*u),Q(*v),255,int(round(w/PX)),cv2.LINE_8,4)
T=json.load(open('data/tracks.json'))['bridge']['deck']
for u,v in zip(T,T[1:]): cv2.line(op,Q(u[0],-u[1]),Q(v[0],-v[1]),255,int(15/PX),cv2.LINE_8,4)
print('street opened through a house picture: %d m2'%(((im>0)&(op>0)).sum()*PX*PX))
blk=((((im>0)|(wa>0))&(op==0))).astype(np.uint8)*255
sd=(cv2.distanceTransform(255-blk,cv2.DIST_L2,5)-cv2.distanceTransform(blk,cv2.DIST_L2,5))*PX
o=cv2.resize(sd.astype(np.float32),(W//4,H//4),interpolation=cv2.INTER_AREA)
cv2.imwrite('assets/solid.png',np.clip(128+o*10,98,216).round().astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,9]);print('solid',o.shape)
