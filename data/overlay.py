# Overlays: what OSM says against what the game builds. python3 data/overlay.py OUT x0 z0 size [px per m]
# grey: painted asphalt (assets/ground_a.png). orange: race ribbons with their pavements (light) and asphalt (dark). black: houses. blue: OSM car streets. green: OSM foot/cycle. red: street graph of the drive.
import json,sys,zlib,struct,numpy as np,cv2
import sys;sys.path.insert(0,'data');import pngunwrap
D=json.load(open('data/raw.json'));S=json.load(open('assets/streets.json'));raw=pngunwrap.unwrap('assets/city.png');n=struct.unpack('<I',raw[:4])[0];J=json.loads(raw[4:4+n])
CAR={'motorway','motorway_link','primary','secondary','tertiary','primary_link','secondary_link','tertiary_link','residential','unclassified','living_street','busway'}
GA=cv2.imread('assets/ground_a.png',cv2.IMREAD_UNCHANGED);pic=J['world']['pic'] # bgra: b = houses, g = green, r = road
def draw(out,x0,z0,size,k=1.,ribbon=True,graph=True,names=False):
    M=int(size*k);u=((np.arange(M)+.5)/k+x0-pic['x0'])/pic['size']*GA.shape[1]-.5;v=((np.arange(M)+.5)/k+z0-pic['z0'])/pic['size']*GA.shape[0]-.5;U,V=np.meshgrid(u.astype(np.float32),v.astype(np.float32));a=cv2.remap(GA,U,V,cv2.INTER_LINEAR,borderValue=(0,0,0,0))
    im=np.full((M,M,3),255,np.uint8);im[a[...,2]>127]=(190,190,190)
    P=lambda q:np.round((np.asarray(q,float).reshape(-1,2)-[x0,z0])*k*16).astype(np.int32)
    if ribbon:
        for id,t in J['tracks'].items():
            x=np.array(t['x']);z=-np.array(t['n']);m=len(x);tx=np.roll(x,-1)-np.roll(x,1);tz=np.roll(z,-1)-np.roll(z,1)
            if not t['loop']: tx[0]=x[1]-x[0];tz[0]=z[1]-z[0];tx[-1]=x[-1]-x[-2];tz[-1]=z[-1]-z[-2]
            l=np.hypot(tx,tz);rx=-tz/l;rz=tx/l
            for w0,w1,c in((np.array(t['l']),np.array(t['r']),(170,215,255)),(np.array(t['hw']),np.array(t['hw']),(60,150,240))):
                L=np.c_[x-rx*w0,z-rz*w0];R=np.c_[x+rx*w1,z+rz*w1]
                for i in range(m-(0 if t['loop'] else 1)): j=(i+1)%m;cv2.fillConvexPoly(im,P([L[i],L[j],R[j],R[i]]),c,cv2.LINE_8,4)
    im[a[...,0]>127]=(60,60,60)
    for h in D['h']:
        if h['t']!='w' or 'p' not in h: continue
        kk=h['g'].get('highway');q=np.array(h['p'],float).reshape(-1,2)/10*[1,-1]
        if kk in CAR: cv2.polylines(im,[P(q)],False,(255,60,0),2,cv2.LINE_AA,4)
        elif kk=='service': cv2.polylines(im,[P(q)],False,(255,170,90),1,cv2.LINE_AA,4)
        elif kk in('footway','cycleway','path','pedestrian','steps'): cv2.polylines(im,[P(q)],False,(60,170,60),1,cv2.LINE_AA,4)
    if graph:
        for e in S['e']:
            if e[2]<5: cv2.polylines(im,[P([S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]])],False,(0,0,230),1,cv2.LINE_AA,4)
    cv2.imwrite(out,im)
if __name__=='__main__': a=sys.argv;draw(a[1],*map(float,a[2:5]),float(a[5]) if len(a)>5 else 1.)
