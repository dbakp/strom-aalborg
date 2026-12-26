# The wide town checked against the map (as data/check_clear.py and data/audit2.py do for the middle): is a house or a wall on a street, and does the street a car follows lie where the map has it? python3 data/check_wide.py [n worst]
import json,math,os,pickle,sys,collections,numpy as np,shapely
from shapely.geometry import LineString
from shapely.strtree import STRtree
from scipy.spatial import cKDTree
N=int(sys.argv[1]) if len(sys.argv)>1 else 10;S=json.load(open('data/wide/streets.json'));M=json.load(open('data/wide/solid_all.json'));U=np.fromfile('data/wide/solid_all.bin',np.uint8).reshape(M['h'],M['w']).astype(float)
def solid(x,z):
    u=np.clip((x-M['dx']+2399)/2,0,M['w']-1.1);v=np.clip((z-M['dz']+2047)/2,0,M['h']-1.1);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j;return ((U[j,i]*(1-a)+U[j,i+1]*a)*(1-b)+(U[j+1,i]*(1-a)+U[j+1,i+1]*a)*b-128)/10
def dens(p,st=1.):
    p=np.asarray(p,float);d=np.hypot(*np.diff(p,axis=0).T);l=np.r_[0,np.cumsum(d)];s=np.linspace(0,l[-1],max(2,int(l[-1]/st)+1));return np.c_[np.interp(s,l,p[:,0]),np.interp(s,l,p[:,1])]
path=lambda e:[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]]
LIMF=LineString([(-275,275),(30,802)]).buffer(19)
thin=[];km=collections.Counter();gp=[]
for e in S['e']:
    q=dens(path(e));L=len(q)-1;km[e[2]]+=L
    if e[2]>3: 
        if e[2]==4: gp.append(q)
        continue
    if e[5]: gp.append(q);continue
    m=solid(q[:,0],q[:,1]);k=int(m.argmin())
    if m[k]>=1.15: gp.append(q)
    else: gp.append(q[m>=1.15]);thin.append((float(m[k]),S['names'][e[8]] if e[8]>=0 else '-',e[2],L,[int(v) for v in q[k]]))
print('streets %.0f km a car can use (%s)'%(sum(km[k] for k in range(4))/1000,', '.join('%s %.0f'%(n,km[k]/1000) for k,n in((0,'main'),(1,'through'),(2,'residential'),(3,'service')))))
pub=[t for t in thin if t[2]<3];print('narrower than a car in the middle of the lane: %d, of them public streets %d'%(len(thin),len(pub)))
for r in sorted(pub)[:N]: print('  %.2f m to the wall: %s kind %d, %d m, near %s'%r)
tot=0;worst=[];nh=0;box=S['box'];P=[];far=[];g=cKDTree(np.vstack([q for q in gp if len(q)]));CAR=('motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway','service','pedestrian');seen=set()
for f in sorted(os.listdir('data/wide')):
    if not f.startswith('o_'): continue
    O=pickle.load(open('data/wide/'+f,'rb'));H=[h for h in shapely.make_valid(np.array(O['houses'],object)) if h.area>.01] if O['houses'] else [];nh+=len(H)
    if H:
        road=O['road'][0];gate=shapely.unary_union(O['psc']) if O['psc'] else None;shapely.prepare(road)
        for h in H:
            if road.intersects(h):
                a=(h.difference(gate) if gate is not None else h).intersection(road).area
                if a>.05: tot+=a;worst.append((round(a,2),[round(v) for v in(h.centroid.x,-h.centroid.y)]))
    b=json.load(open('data/wide/b_'+f[2:-4]+'.json'))
    for h in b['h']:
        t=h['g'];k=t.get('highway')
        if h['t']!='w' or 'p' not in h or k not in CAR or t.get('tunnel') or t.get('area')=='yes' or t.get('service') in('parking_aisle','driveway','drive-through') or h['i'] in seen: continue
        seen.add(h['i']);q=dens(np.array(h['p'],float).reshape(-1,2)/10*[1,-1]);i=(q[:,0]>box[0]+45)&(q[:,0]<box[2]-45)&(q[:,1]>box[1]+45)&(q[:,1]<box[3]-45)
        if i.any(): d=g.query(q[i])[0];P.append(d);far+=[(float(d.max()),t.get('name'),k,[int(v) for v in q[i][d.argmax()]])]
d=np.concatenate(P);print('houses drawn by the tiles %d; houses on carriageways %.2f m2 in all, %d of them'%(nh,tot,len(worst)),sorted(worst,reverse=True)[:N])
print('the map against the lines of the drive, %.0f km of streets for cars: median %.2f m, 95 %% %.2f m, over 3 m %.2f %%, over 10 m %.2f %%'%(len(d)/1000,np.median(d),np.percentile(d,95),100*(d>3).mean(),100*(d>10).mean()))
for r in sorted(far,key=lambda r:-r[0])[:N]: print('  off by %.1f m: %s %s near %s'%r)
