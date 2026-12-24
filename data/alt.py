# Looks for real short cuts: ways through squares, car parks and side streets that leave a track and join it again.
import json,math,sys,numpy as np,cv2
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.ndimage import gaussian_filter1d
sys.argv=['x'];src=open('data/route.py').read();ns={};pre=src[:src.index('seg=[]')];exec(pre,ns);d=ns['d'];smooth=ns['smooth']
a=src.index('def solid()');b=src.index('def room(');s2=src[a:b].replace("return lambda","globals().update(IM=im,WA=wa,GX=X0,GN=N1,GP=PX);return lambda");exec("import json,math,numpy as np,cv2\n"+s2,ns);ns['solid']()
IM,WA,X0,N1,PX=ns['IM'],ns['WA'],ns['GX'],ns['GN'],ns['GP']
bd=cv2.distanceTransform(255-((IM>0)|(WA>0)).astype(np.uint8)*255,cv2.DIST_L2,5)*PX
TR=json.load(open('data/tracks.json'))['tracks'];S=2.;out={}
def clr(p): u=((p[:,0]-X0)/PX).astype(int).clip(0,4095);v=((N1-p[:,1])/PX).astype(int).clip(0,4095);return bd[v,u]
for id,t in TR.items():
    q=np.c_[t['x'],t['n']];n=len(q);loop=t['loop'];hw=np.array(t['hw'])
    x0,y0=q.min(0)-60;x1,y1=q.max(0)+60;W=int((x1-x0)/S);H=int((y1-y0)/S);gx,gy=np.meshgrid(x0+S*np.arange(W),y0+S*np.arange(H));c=clr(np.c_[gx.ravel(),gy.ravel()]).reshape(H,W)
    from scipy.spatial import cKDTree
    kt=cKDTree(q);dm,im_=kt.query(np.c_[gx.ravel(),gy.ravel()]);dm=dm.reshape(H,W);free=c>4.4
    cost=1+np.clip(6.2-c,0,3)*.35+np.where(dm<9,1.6,0);cost[~free]=np.inf
    idx=np.arange(W*H).reshape(H,W);R=[];C=[];V=[]
    for dy,dx in((0,1),(1,0),(1,1),(1,-1),(1,2),(2,1),(1,-2),(2,-1)):
        A=idx[max(0,-dy):H-max(0,dy),max(0,-dx):W-max(0,dx)];B=idx[dy:H,dx:W] if dx>=0 else idx[dy:H,:W+dx];A=A if dx>=0 else idx[:H-dy,-dx:W];h=min(A.shape[0],B.shape[0]);w=min(A.shape[1],B.shape[1]);A=A[:h,:w].ravel();B=B[:h,:w].ravel();m=np.isfinite(cost.ravel()[A])&np.isfinite(cost.ravel()[B]);L=math.hypot(dx,dy)*S
        R.append(A[m]);C.append(B[m]);V.append((cost.ravel()[A[m]]+cost.ravel()[B[m]])/2*L)
    G=coo_matrix((np.concatenate(V),(np.concatenate(R),np.concatenate(C))),shape=(W*H,)*2).tocsr()
    cell=lambda p:int(round((p[1]-y0)/S))*W+int(round((p[0]-x0)/S));cand=[]
    tan=np.roll(q,-3,0)-np.roll(q,3,0);tan/=np.hypot(*tan.T)[:,None]+1e-9
    rng=range(0,n,9) if loop else range(50,n-120,9)
    for i in rng:
        if not np.isfinite(cost.ravel()[cell(q[i])]): continue
        D,P=dijkstra(G,directed=False,indices=cell(q[i]),return_predecessors=True,limit=700)
        for k in range(40,215,9):
            j=(i+k) if not loop else (i+k)%n
            if j>=n-40 and not loop: break
            if abs(i-0)<45 and loop or (loop and i+k>n-25): continue # the start stays clear
            e=cell(q[j]);
            if not np.isfinite(D[e]): continue
            o=[];u=e
            while u!=cell(q[i]) and u>=0: o.append(u);u=P[u]
            p=np.array([(x0+S*(v%W),y0+S*(v//W)) for v in o[::-1]]);
            if len(p)<12: continue
            L=np.hypot(*np.diff(p,axis=0).T).sum();far=kt.query(p)[0]
            if (far>14).sum()*S*1.1<40 or L>k*2*1.08 or L<50: continue
            # leave along the road and come back along the road
            i0=(i-9)%n;j1=(j+9)%n;Z=lambda a,b:[q[(a+z)%n] for z in range(0,(b-a)%n)]
            w=np.vstack([Z(i0,i)]+[p]+[Z(j,j1)]);w=np.vstack([gaussian_filter1d(w[:,0],1,mode='nearest'),gaussian_filter1d(w[:,1],1,mode='nearest')]).T
            try: s=smooth(w,False,5,R=15)
            except Exception: continue
            m=clr(s);ds=kt.query(s)[0];inn=ds>8
            if inn.sum()<14 or m[inn].min()<4.3: continue
            tt=np.gradient(s,axis=0);tt/=np.hypot(*tt.T)[:,None]+1e-9;f=np.where(inn)[0];ia,ib=f[0],f[-1];na=kt.query(s[ia])[1];nb=kt.query(s[ib])[1]
            ang=lambda a,b:math.degrees(math.acos(np.clip(a@b,-1,1)));a0=ang(tt[ia],tan[na]);a1=ang(tt[ib],tan[nb]);cv=np.hypot(*(np.roll(s,-1,0)+np.roll(s,1,0)-2*s)[2:-2].T)/4
            if a0>58 or a1>62 or cv.max()>1/12.5: continue
            cand.append(dict(a=int(i0)*2,b=int(j1)*2,L=len(s)*2,main=((j1-i0)%n)*2,clr=float(m[inn].min()),a0=a0,a1=a1,R=float(1/cv.max()),off=float(ds.max()),p=s.round(2).tolist()))
    out[id]=cand;print(id,'candidates',len(cand),flush=True)
json.dump(out,open('data/alt_cand.json','w'))
