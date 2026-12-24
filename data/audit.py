# Audit: how much of the real street network (data/raw.json, OSM) can be driven in free drive (assets/streets.json), and how far the race routes lie from the real centre lines
import json,math,sys,os,collections,numpy as np
from PIL import Image
from scipy.spatial import cKDTree
D=json.load(open('data/raw.json'));S=json.load(open(os.environ.get('S','assets/streets.json')));TR=json.load(open('data/tracks.json'))['tracks']
X0,X1,N0,N1=-1600,1370,-1900,1070
sol=np.array(Image.open('assets/solid.png')).astype(float)
def solid(x,z):
    u=np.clip((x+1649)/2,0,1534.99);v=np.clip((z+1121)/2,0,1534.99);i=u.astype(int);j=v.astype(int);a=u-i;b=v-j
    return ((sol[j,i]*(1-a)+sol[j,i+1]*a)*(1-b)+(sol[j+1,i]*(1-a)+sol[j+1,i+1]*a)*b-128)/10
def dens(p,st=2.0):
    p=np.asarray(p,float);d=np.hypot(*np.diff(p,axis=0).T);l=np.r_[0,np.cumsum(d)];s=np.arange(0,l[-1]+1e-6,st) if l[-1]>0 else np.zeros(1);return np.c_[np.interp(s,l,p[:,0]),np.interp(s,l,p[:,1])],l[-1]
CL=['primary','secondary','tertiary','residential','unclassified','living_street','pedestrian','service','primary_link','secondary_link','tertiary_link','busway']
# game: sample points of drivable edges that stay open (same test as Streets.close in js/streets.js)
gp=[];closed=0;glen=collections.Counter();gname=collections.Counter();NM=S.get('names',[])
for e in S['e']:
    if e[2]>4: continue
    p=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]];q,L=dens(p)
    if (solid(q[:,0],q[:,1])<(float(os.environ.get('PED',.75)) if e[2]==4 else 1.25)).any(): closed+=L;continue
    gp.append(q);glen[e[2]]+=L
    if len(e)>8 and e[8]>=0: gname[NM[e[8]]]+=L
gk=cKDTree(np.vstack(gp))
tot=collections.Counter();got=collections.Counter();nt=collections.Counter();ng=collections.Counter();why=collections.Counter()
for h in D['h']:
    g=h['g'];k=g.get('highway')
    if h['t']!='w' or k not in CL: continue
    p=np.array(h['p'],float).reshape(-1,2)/10*[1,-1];q,L=dens(p,1.0);m=(q[:,0]>X0)&(q[:,0]<X1)&(-q[:,1]>N0)&(-q[:,1]<N1)
    if not m.any(): continue
    q=q[m];hit=gk.query(q)[0]<3.0;n=len(q);tot[k]+=n;got[k]+=hit.sum()
    nm=g.get('name')
    if nm: nt[nm]+=n;ng[nm]+=hit.sum()
    if not hit.all() and not g.get('area') and not g.get('tunnel') and g.get('service') not in('parking_aisle','driveway','drive-through'):
        mm=q[~hit];edge=((mm[:,0]<X0+150)|(mm[:,0]>X1-150)|(-mm[:,1]<N0+150)|(-mm[:,1]>N1-150)).sum();deep=(solid(mm[:,0],mm[:,1])<1.25).sum();why['..of it within 150 m of the border']+=edge;why['..of it inside or against a house or in water']+=deep
    if not hit.all(): why['area' if g.get('area')=='yes' else 'tunnel/passage' if g.get('tunnel') else 'parking aisle/driveway' if g.get('service') in('parking_aisle','driveway','drive-through') else 'closed by house test or cut at the edge']+=n-hit.sum()
print('drivable game km by kind',{k:round(v/1000,1) for k,v in sorted(glen.items())},'closed by house test km',round(closed/1000,2))
print('%-16s %8s %8s %6s'%('class','OSM km','game km','share'))
for k in CL:
    if tot[k]: print('%-16s %8.2f %8.2f %5.1f%%'%(k,tot[k]/1000,got[k]/1000,100*got[k]/tot[k]))
T=sum(tot.values());G=sum(got.values());print('%-16s %8.2f %8.2f %5.1f%%'%('all',T/1000,G/1000,100*G/T));print('missing metres by reason',dict(why))
W=['Vesterbro','Hobrovej','Østerågade','Boulevarden','Nytorv','Jomfru Ane Gade','Bispensgade','Algade','Strandvejen','Slotspladsen','Nyhavnsgade','Østre Allé','Sønderbro','Kjellerupsgade','Kastetvej','Hasserisvej','Jyllandsgade','Prinsensgade','Danmarksgade','Vingårdsgade','Borgergade','Dag Hammarskjølds Gade','John F. Kennedys Plads','Karolinelundsvej','Sohngårdsholmsvej','Limfjordsbroen','Gammeltorv','Toldbod Plads','Budolfi Plads','Østerbro','Vesterå','Jernbanegade','Kong Christians Allé','Hasserisgade','Reberbansgade','Løkkegade','Sankelmarksgade','Ved Stranden','Musikkens Plads','Stigsborg Brygge','Rendsburggade','Fyensgade','Bornholmsgade','Skovbakkevej','Annebergvej','Vestre Fjordvej','Skydebanevej','Mølleparkvej']
print('\nnamed streets: metres in OSM inside the area, share drivable');bad=[]
for w in W:
    if w not in nt: print('  %-26s not in raw.json inside the area'%w);continue
    print('  %-26s %6d m %5.0f%%'%(w,nt[w],100*ng[w]/nt[w]))
print('named streets in area',len(nt),'fully missing',sorted(n for n in nt if ng[n]==0),'\nunder 60%:',sorted((n,nt[n],round(100*ng[n]/nt[n])) for n in nt if 0<ng[n]<.6*nt[n] and nt[n]>40))
# race routes against real centre lines of car streets
op=[]
for h in D['h']:
    if h['t']=='w' and h['g'].get('highway') in CL+['footway','cycleway','path']: op.append(dens(np.array(h['p'],float).reshape(-1,2)/10,1.0)[0])
ok=cKDTree(np.vstack(op))
print('\nrace routes: distance from the route centre line to the nearest real OSM way (m)')
for k,t in TR.items():
    d=ok.query(np.c_[t['x'],t['n']])[0];print('  %-10s mean %.2f  p95 %.2f  worst %.2f  points over 6 m: %d of %d'%(k,d.mean(),np.percentile(d,95),d.max(),(d>6).sum(),len(d)))
