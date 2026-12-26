# The check of the whole map: is any house or wall on a street? Every carriageway of OpenStreetMap that a car may use, at its full width in the game, less what stands there according to the picture the car is
# stopped by (assets/solid.png) and according to the houses as drawn (data/drawn.bin). python3 data/check_clear.py [n worst]. Ends with 1 if a street is blocked
import json,pickle,sys,numpy as np,cv2,shapely
from shapely.geometry import LineString
from shapely.ops import unary_union
from shapely.strtree import STRtree
sys.path.insert(0,'data');S=json.load(open('assets/streets.json'));DR=pickle.load(open('data/drawn.bin','rb'));NET=pickle.load(open('data/net.bin','rb'));U8=cv2.imread('assets/solid.png',0);N=int(sys.argv[1]) if len(sys.argv)>1 else 12
G=unary_union(DR['gates']);H=[h for h in shapely.get_parts(shapely.make_valid(np.array(DR['houses'],object))) if h.area>.01];H=[h.difference(G) if h.intersects(G) else h for h in H];T=STRtree(H)
def solid(x,z):
    u=np.clip((x+2399)/2,0,2398.9);v=np.clip((z+2047)/2,0,2046.9);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;A=U8.astype(float);return ((A[j,i]*(1-a)+A[j,i+1]*a)*(1-b)+(A[j+1,i]*(1-a)+A[j+1,i+1]*a)*b-128)/10
def walk(q,s=1.): L=LineString(q);d=np.linspace(0,L.length,max(2,int(L.length/s)+1));P=np.array([L.interpolate(t).coords[0] for t in d]);return P
road=unary_union([g for n in('asphalt','sett','service') for g in NET[n]]);shapely.prepare(road)
R=[];km=0;m2=0;pav=0
for e in S['e']:
    if e[2]>3: continue
    q=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]];nm=S['names'][e[8]] if e[8]>=0 else '-'
    if len(set(map(tuple,q)))<2: continue
    L=LineString([(x,-z) for x,z in q]);km+=L.length/1000;P=walk(q)
    if not e[5]: # on the land: the middle of the lane needs half a car and a little
        m=solid(P[:,0],P[:,1]);k=int(m.argmin());c=float(m[k])
    else: c,k=9,0
    C=L.buffer(max(.5,min(e[3],3.3 if e[2]==3 else 9)/2),cap_style='flat').intersection(road);o=0
    if not e[5] and not C.is_empty: o=sum(C.intersection(H[i]).area for i in T.query(C,predicate='intersects'))
    m2+=o;R.append((o,c,nm,e[2],round(L.length),[round(float(v)) for v in P[k]]))
hit=[r for r in R if r[0]>.05];thin=[r for r in R if r[1]<1.15]
print('%d streets, %.0f km of carriageway: houses on it %.2f m2 in all, %d streets with more than 0.05 m2'%(len(R),km,m2,len(hit)))
for r in sorted(hit,reverse=True)[:N]: print('  house on the street %.2f m2: %s kind %d, %d m, near %s'%(r[0],r[2],r[3],r[4],r[5]))
print('narrower than a car in the middle of the lane: %d streets'%len(thin))
for r in sorted(thin,key=lambda r:r[1])[:N]: print('  %.2f m to the wall: %s kind %d, %d m, near %s'%(r[1],r[2],r[3],r[4],r[5]))
sys.exit(1 if m2>2 or any(r[3]<3 for r in thin) else 0)
