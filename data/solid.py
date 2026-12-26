# What a car cannot drive through: houses and water, as a distance picture (2 m a dot, 128 = the wall, 10 steps a metre), 2400 x 2048 dots from (-2400, -2048). Read by js/streets.js (Solid)
# The houses are the ones data/city.py really draws (data/drawn.bin), with their gateways open. No street needs opening afterwards: data/check_clear.py proves that none is blocked
import json,pickle,numpy as np,cv2
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union,polygonize,linemerge
import shapely
D=json.load(open('data/raw.json'));X0,Z0,PX=-2400.,-2048.,.5;W,H=9600,8192;R=lambda p:np.array(p,float).reshape(-1,2)/10
P=lambda q:np.round(np.c_[(q[:,0]-X0)/PX-.5,(-q[:,1]-Z0)/PX-.5]*16).astype(np.int32)
im=np.zeros((H,W),np.uint8);wa=im.copy();op=im.copy();NET=pickle.load(open('data/net.bin','rb'));DR=pickle.load(open('data/drawn.bin','rb'))
def fill(a,g,v):
    for p in shapely.get_parts(g):
        if p.geom_type!='Polygon' or p.is_empty: continue
        cv2.fillPoly(a,[P(np.array(p.exterior.coords))]+[P(np.array(i.coords)) for i in p.interiors],v,cv2.LINE_8,4)
for p in DR['houses']: fill(im,p,255)
for p in DR['gates']: fill(im,p,0)
# a gap between two houses that is hardly wider than a car is where cars get stuck: closed, unless something paved leads through it
raw=im.copy();pv=np.zeros_like(im)
for n in('asphalt','sett','service','cycle','slab','square','gravel','path'):
    for g in NET[n]: fill(pv,g,255)
k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11));im=cv2.morphologyEx(im,cv2.MORPH_CLOSE,k);im[(pv>0)&(raw==0)]=0;print('gaps closed %d m2'%(((im>0)&(raw==0)).sum()*PX*PX))
ml=linemerge(unary_union([LineString(R(n['p'])) for n in D['n'] if n['g'].get('natural')=='coastline']));fr=box(-2560,-2100,2800,2160)
for p in polygonize(unary_union([fr.boundary]+(list(ml.geoms) if hasattr(ml,'geoms') else [ml]))):
    if p.contains(Point(60,560)) or p.contains(Point(1200,250)): fill(wa,p,255)
for n in D['n']:
    if n['g'].get('natural')=='water' and 'p' in n and len(n['p'])>5: cv2.fillPoly(wa,[P(R(n['p']))],255,cv2.LINE_8,4)
for n in('asphalt','sett','service','cycle','slab','square'): # what is paved is not water: quays, and small bridges
    for g in NET[n]: fill(wa,g,0)
S=json.load(open('assets/streets.json'));Q=lambda x,z:tuple(P(np.array([[x,-z]]))[0].tolist());BR=json.load(open('data/tracks.json'))['bridge'];LIMF=LineString([(-275,275),(30,802)]).buffer(17)
for e in S['e']: # small bridges over water: a little wider than the way itself. Limfjordsbroen has its own floor (js/decks.js)
    if not e[5] or len(e)>9: continue
    q=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]]
    if LIMF.contains(LineString([(a,-b) for a,b in q])): continue
    for u,v in zip(q,q[1:]): cv2.line(wa,Q(*u),Q(*v),0,int(round((e[3]+(3 if e[2]<4 else 1))/PX)),cv2.LINE_8,4)
print('street taken out of the water, houses on streets: %d m2'%(((im>0)&(op>0)).sum()*PX*PX))
# the ramps of the bridge stand on the land like a wall, from where they are higher than a kerb
B=np.array(BR['deck']);G=json.load(open('data/world.json'))['grid'];HY=np.array(G['y'],float).reshape(G['h'],G['w'])
def land(x,n): u=(x-G['x0'])/G['s'];v=(-n-G['z0'])/G['s'];i,j=int(u),int(v);a,b=u-i,v-j;return (HY[j,i]*(1-a)+HY[j,i+1]*a)*(1-b)+(HY[j+1,i]*(1-a)+HY[j+1,i+1]*a)*b
k0,k1=[int(np.hypot(*(B[:,:2]-np.array(e)).T).argmin()) for e in((-269,285),(24,792))]
for r in(B[:k0+1],B[k1:]):
    r=np.array([p for p in r if p[2]-land(p[0],p[1])>.45])
    if len(r)>1: fill(im,LineString(r[:,:2]).buffer(14.2,cap_style='flat'),255)
import decks
DKB=decks.build(D);DKS=decks.structure(DKB,D)
for g in decks.solid(DKB,DKS): fill(im,g,255)
blk=((im>0)|(wa>0)).astype(np.uint8)*255
sd=(cv2.distanceTransform(255-blk,cv2.DIST_L2,5)-cv2.distanceTransform(blk,cv2.DIST_L2,5))*PX
o=cv2.resize(sd.astype(np.float32),(W//4,H//4),interpolation=cv2.INTER_AREA)
# the picture is coarser than the houses: where reading between its dots would put a wall on a carriageway, the dots give way
C=np.zeros((H,W),np.uint8)
for n in('asphalt','sett','service'):
    for g in NET[n]: fill(C,g,1)
for g in DR['gates']: fill(C,g,1)
yy,xx=np.nonzero((C>0)&(sd<3.4)&(blk==0));tg=np.minimum(sd[yy,xx]-.18,2.4);u=(xx+.5)/4-.5;v=(yy+.5)/4-.5;i=np.clip(u.astype(int),0,W//4-2);j=np.clip(v.astype(int),0,H//4-2);a=(u-i).astype(np.float32);b=(v-j).astype(np.float32)
for it in range(16):
    r=(o[j,i]*(1-a)+o[j,i+1]*a)*(1-b)+(o[j+1,i]*(1-a)+o[j+1,i+1]*a)*b;m=r<tg-.05
    if m.sum()<5: break
    for dj,di,w in((0,0,(1-a)*(1-b)),(0,1,a*(1-b)),(1,0,(1-a)*b),(1,1,a*b)): np.maximum.at(o,(j[m]+dj,i[m]+di),o[j[m]+dj,i[m]+di]+(tg[m]-r[m])*w[m]*.9)
print('dots that gave way, rounds',it,'left',int(m.sum()),'worst %.2f m'%(tg-r).max())
cv2.imwrite('assets/solid.png',np.clip(128+o*10,98,216).round().astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,9]);print('solid',o.shape)
# the floor of the bridge for the drive, the traffic and the tests (js/streets.js, Decks): x, z, height, between the railings
rows=lambda R:[round(float(v),2) for p in R for v in(p[0],-p[1],p[2],p[2]-land(p[0],p[1]))]
S['dk']=[{'k':'limfjord','w':11.2,'a':1,'b':1,'p':rows(B[k0:])},{'k':'limfjord','w':13.4,'a':1,'b':1,'p':rows(B[:k0+1])}]
S['dk']+=decks.patches(DKB,'assets/decks.png')
# gateways: the way through, its width and the height of the ceiling, for the camera
S['gt']=[[round(float(v),1) for v in(g['q'][0][0],-g['q'][0][1],g['q'][-1][0],-g['q'][-1][1],g['w'])]+[round(land(*g['q'].mean(0))+g['top'],2)] for g in NET['pass']]
json.dump(S,open('assets/streets.json','w'),separators=(',',':'))
