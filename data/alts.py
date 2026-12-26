# Turns the chosen short cuts into small tracks of their own: centre line, height, width and surface. Writes js/alts.js
import json,math,numpy as np,cv2
from scipy.ndimage import gaussian_filter1d as gf,minimum_filter1d
from scipy.spatial import cKDTree
src0=open('data/route.py').read();ns={};exec(src0[:src0.index('seg=[]')],ns)
a=src0.index('def solid()');b=src0.index('def room(');exec("import json,math,numpy as np,cv2\n"+src0[a:b].replace("return lambda","globals().update(IM=im,WA=wa,GX=X0,GN=N1,GP=PX);return lambda"),ns);ns['solid']()
IM,WA,X0,N1,PX=[ns[k] for k in('IM','WA','GX','GN','GP')];blk=((IM>0)|(WA>0));TR=json.load(open('data/tracks.json'))['tracks'];K=json.load(open('data/alt_keep.json'));G=json.load(open('data/world.json'))['grid'];HY=np.array(G['y'],float).reshape(G['h'],G['w'])
def land(q):
    u=(q[:,0]-G['x0'])/G['s'];v=(-q[:,1]-G['z0'])/G['s'];i=np.floor(u).astype(int);j=np.floor(v).astype(int);f=u-i;g=v-j
    return (HY[j,i]*(1-f)+HY[j,i+1]*f)*(1-g)+(HY[j+1,i]*(1-f)+HY[j+1,i+1]*f)*g
PICK=[('hills',1332,2,4.3),('hills',1710,2,4.4),('vestby',1548,0,4.3),('ostby',630,2,4.6)];out={}
for id,at,sf,hw in PICK:
    c=next(k for k in K[id] if k['a']==at);t=TR[id];q=np.c_[t['x'],t['n']];n=len(q);kq=cKDTree(q);ia=int(kq.query(c['p'][0])[1]);ib=int(kq.query(c['p'][-1])[1]);E=24;print(id,at,'joins',[round(float(kq.query(c['p'][i])[0]),1) for i in(0,-1)],'main',((ib-ia)%n)*2,'was',c['main'])
    pre=np.array([q[(ia-E+k)%n] for k in range(E)]);post=np.array([q[(ib+k)%n] for k in range(1,E)]);p=np.vstack([pre,np.array(c['p'])[2:-2],post])
    def res(p): s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];k=np.r_[True,np.diff(s)>.2];p=p[k];s=s[k];m=int(s[-1]/2);u=np.arange(m+1)*2.;return np.c_[np.interp(u,s,p[:,0]),np.interp(u,s,p[:,1])]
    p=res(p);p=np.c_[gf(p[:,0],2.2,mode='nearest'),gf(p[:,1],2.2,mode='nearest')];p=res(p)
    for it in range(1500): # no bend tighter than a car can take
        A=np.roll(p,1,0);B=np.roll(p,-1,0);c2=A+B-2*p;k=np.hypot(*c2.T)/4;k[:3]=0;k[-3:]=0;w=gf(np.clip(k*15-1,0,1),3)[:,None]
        if (k*15).max()<1.03: break
        w[:3]=0;w[-3:]=0;p=p+c2*.5*np.minimum(1,w*1.5)
        if it%40==39: p=res(p)
    d,i=cKDTree(q).query(p);y=land(p);my=np.array(t['y'])[i];w=np.clip(1-(d-6)/22,0,1);w=w*w*(3-2*w);y=gf(y,5,mode='nearest');y=gf(y*(1-w)+my*w,3,mode='nearest');near=d<2;y[near]=my[near];y=gf(y,1.5,mode='nearest')
    tt=np.gradient(p,axis=0);tt/=np.hypot(*tt.T)[:,None];R=np.c_[tt[:,1],-tt[:,0]];side=np.zeros((len(p),2))
    for c_,sg in((0,-1),(1,1)):
        for j in range(len(p)):
            m=hw+2.6
            for dd in np.arange(2,hw+2.7,.25):
                x,yy=p[j]+R[j]*sg*dd
                if blk[int((N1-yy)/PX),int((x-X0)/PX)]: m=dd-.35;break
            side[j,c_]=m
        side[:,c_]=gf(minimum_filter1d(side[:,c_],9,mode='nearest'),2.5,mode='nearest')
    H=np.minimum(hw,side.min(1)-.4);k=np.hypot(*(np.roll(p,1,0)+np.roll(p,-1,0)-2*p)[2:-2].T)/4
    print(id,at,'len',len(p)*2,'narrowest',side.min().round(1),'hw',H.min().round(1),'R',(1/k.max()).round(1),'climb',np.abs(np.diff(y)).max().round(2)/2,'height off land',np.abs(y-land(p)).max().round(2))
    out.setdefault(id,[]).append(dict(loop=False,x=p[:,0].round(2).tolist(),n=p[:,1].round(2).tolist(),y=y.round(2).tolist(),hw=H.round(2).tolist(),l=side[:,0].round(2).tolist(),r=side[:,1].round(2).tolist(),sf=[sf]*len(p),zs=[]))
open('js/alts.js','w').write('// Ways off the main route and back to it. Made by data/alts.py from the map.\nexport const ALTS = '+json.dumps(out,separators=(',',':'))+';\n')
