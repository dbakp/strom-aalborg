# The proof: the surfaces the game draws, OSM centre lines in blue, race barriers in red, the race line in yellow, corners of street signs. python3 data/overlays.py  writes data/overlays/after_*.jpg
import sys,json;sys.path.insert(0,'data');import netview as v,cv2,numpy as np
T=json.load(open('data/tracks.json'))['tracks']
def go(out,x0,z0,sz,k):
    v.draw('/tmp/o.png',x0,z0,sz,k);im=cv2.imread('/tmp/o.png')
    for id,t in T.items():
        x=np.array(t['x']);z=-np.array(t['n']);tx=np.gradient(x);tz=np.gradient(z);l=np.hypot(tx,tz);rx=-tz/l;rz=tx/l
        L=np.minimum(np.array(t['l'])-.3,np.array(t['hw'])+.55);R=np.minimum(np.array(t['r'])-.3,np.array(t['hw'])+.55)
        for a,b,c in((x-rx*L,z-rz*L,(0,0,255)),(x+rx*R,z+rz*R,(0,0,255)),(x,z,(0,200,255))): cv2.polylines(im,[np.round((np.c_[a,b]-[x0,z0])*k*16).astype(np.int32)],t['loop'],c,1,cv2.LINE_AA,4)
    cv2.imwrite(out,im,[1,82])
if __name__=='__main__':
    go('data/overlays/after_all.jpg',-2400,-2100,4800,.4)
    for i,x in enumerate((-1600,-600,400,1400)):
        for j,z in enumerate((-2000,-1000,0,1000)): go(f'data/overlays/after_{"ABCD"[i]}{j}.jpg',x,z,1000,1.5)
