# After data/tiles.py. python3 data/wide_pack.py walls: the walls of all tiles in one picture for the two node scripts. python3 data/wide_pack.py base: what is loaded once for the whole wide town:
# assets/w/base.png (heights, street graph, pavements and lanes, street signs) and assets/w/map.png (the overview for the big map)
import json,math,os,pickle,struct,sys,numpy as np,cv2
sys.path.insert(0,'data');import pngunwrap
MT=json.load(open('data/wide/meta.json'));GX,GN,TS=MT['gx'],MT['gn'],MT['ts'];i0,j0,i1,j1=MT['tiles'];X0,N1=GX+i0*TS,GN+j1*TS;W=(i1-i0)*396;H=(j1-j0)*396
def tile(i,j):
    r=pngunwrap.unwrap(f'assets/w/{i}_{j}.png');n=struct.unpack('<I',r[:4])[0];J=json.loads(r[4:4+n]);o=4+n;A={}
    for a in J['arrays']: A[a['k']]=(a,r[o:o+a['n']]);o+=a['n']
    return J,A
def i16(A,k): a,b=A[k];w=a['w'];q=np.frombuffer(b,np.uint8).reshape(2,-1).T.copy().view('<i2').reshape(-1,w);return q.astype(float)
if sys.argv[1]=='walls':
    U=np.full((H,W),98,np.uint8);things=[];miss=0
    for j in range(j0,j1):
        for i in range(i0,i1):
            if not os.path.exists(f'assets/w/{i}_{j}.png'): miss+=1;continue
            J,A=tile(i,j);q=np.cumsum(np.cumsum(np.frombuffer(A['solid'][1],np.uint8).reshape(398,398),axis=0,dtype=np.uint8),axis=1,dtype=np.uint8);r=(j1-1-j)*396;c=(i-i0)*396;U[r:r+396,c:c+396]=q[1:-1,1:-1];cx=GX+(i+.5)*TS;cz=-(GN+(j+.5)*TS)
            for k,rad in(('trees',.35),('lamps',.2),('park',1.1)):
                q=i16(A,k)
                for t in q: things+=[cx+t[0]/10,cz+t[1]/10,rad]
            for t in i16(A,'walls'):
                n=max(1,int(math.hypot(t[2]-t[0],t[3]-t[1])/12))
                for u in range(n+1): things+=[cx+(t[0]+(t[2]-t[0])*u/n)/10,cz+(t[1]+(t[3]-t[1])*u/n)/10,.4]
    T=json.load(open('data/things.json'))
    for k,rad in(('trees',.35),('lamps',.2),('park',1.1)):
        for t in T[k]: things+=[t[0],t[1],rad]
    U.tofile('data/wide/solid_all.bin');np.array(things,'<f4').tofile('data/wide/things_all.bin');json.dump({'w':W,'h':H,'dx':X0+2400,'dz':-N1+2048},open('data/wide/solid_all.json','w'))
    d=cv2.imread('assets/decks.png',cv2.IMREAD_UNCHANGED);(d if d.ndim==2 else d[:,:,0]).tofile('data/wide/decks.bin');r=cv2.imread('assets/roadline.png',0);r.tofile('data/wide/roadline.bin')
    S=json.load(open('data/wide/streets.json'));PW=json.load(open('data/plates.json'));json.dump([PW[n] for n in S['names']],open('data/wide/plates.json','w'));print('walls',U.shape,'tiles not there',miss,'things',len(things)//3,'names',len(S['names']));sys.exit()
from tiles import Pack,pl
S=json.load(open('data/wide/streets.json'));B=pickle.load(open('data/wide/base.pkl','rb'));P=Pack()
h=np.round(B['y']*50).astype(np.int64);d=np.diff(np.diff(h,axis=1,prepend=0),axis=0,prepend=0);P.add('hy',np.frombuffer(d.astype('<i2').tobytes(),np.uint8).reshape(-1,2).T.copy(),'h16') # two centimetres a step, each number less what its neighbours foretell
wm=np.round(B['wm']*9).astype(np.uint8);P.add('hw',wm,'u8')
n=np.round(np.array(S['n'])*10).astype(np.int64);E=S['e'];P.delta32('nx',n[:,0]);P.delta32('nz',n[:,1])
P.delta32('ea',np.array([e[0] for e in E]));P.delta32('eb',np.array([e[1]-e[0] for e in E]));P.add('ek',np.array([e[2] for e in E],np.uint8),'u8');P.add('ew',np.array([round(e[3]*10) for e in E],np.uint8),'u8');P.add('ef',np.array([e[4]|e[5]<<1|e[6]<<2|(1<<3 if len(e)>9 else 0) for e in E],np.uint8),'u8');P.delta('en',np.array([e[8] for e in E]));P.add('ec',np.array([len(e[7])//2 for e in E],np.uint8),'u8');assert max(len(e[7])//2 for e in E)<256
m=[];q=[]
for e in E: # the points between, as steps from the one before
    x,z=n[e[0]]
    for a,b in zip(e[7][::2],e[7][1::2]): a,b=round(a*10),round(b*10);m.append(a-x);q.append(b-z);x,z=a,b
for k,v in(('mx',m),('mz',q)): v=np.array(v,np.int64);assert abs(v).max()<32768;P.add(k,np.frombuffer(v.astype('<i2').tobytes(),np.uint8).reshape(-1,2).T.copy(),'i16')
N=json.load(open('data/wide/net.json'));raw=open('data/wide/net.bin','rb').read();o=0
for k,t,c in N['h']:
    dt={'Uint8Array':'u1','Int8Array':'i1','Int16Array':'<i2'}[t];a=np.frombuffer(raw,dt,c,o);o+=(a.nbytes+3)//4*4
    if k=='BD': a=a.copy();ix=np.nonzero(a>=0)[0];N['BD']=[[int(i),int(a[i])] for i in ix];continue
    P.add('_'+k,a.view(np.uint8) if dt!='<i2' else pl(a).ravel(),'u8' if dt=='u1' else 'i8')
G=json.load(open('data/wide/signs.json'));A=np.array([[s[0]*10,s[1]*10,s[2]*1000,s[3]*100,s[4]*100,s[5]] for s in G]).round().astype(np.int64);A=A[np.lexsort((A[:,1],A[:,0]//640))]
for c,k in enumerate(('gx','gz','ga','gh','gp','gn')): P.delta32(k,A[:,c]) if c<2 else P.add(k,np.frombuffer(A[:,c].astype('<i2').tobytes(),np.uint8).reshape(-1,2).T.copy(),'i16')
gates=[]
for f in sorted(os.listdir('data/wide')):
    if f.startswith('o_'): gates+=pickle.load(open('data/wide/'+f,'rb'))['gates']
have={f[:-4] for f in os.listdir('assets/w') if '_' in f};T=[[i,j,1 if f'{i}_{j}n' in have else 0] for j in range(j0,j1) for i in range(i0,i1) if f'{i}_{j}' in have]
import tiles;keep=[]
for i,c in enumerate(json.load(open('data/world.json'))['cells']): # the cells of the middle in the order they lie in assets/city.png: whose square is it?
    b=c['b'];best=max(((min(b[3],-2400+300*k+300)-max(b[0],-2400+300*k))*(min(b[5],-2100+300*l+300)-max(b[2],-2100+300*l)),k,l) for k in range(17) for l in range(15) if min(b[3],-2100+300*k)>max(b[0],-2400+300*k) and min(b[5],-1800+300*l)>max(b[2],-2100+300*l));keep+=[i] if tiles.kept(best[1:]) else []
# the houses of the middle once more, nine squares a file: a phone that has driven far away lets them go and fetches them back
_r=pngunwrap.unwrap('assets/city.png');_n=struct.unpack('<I',_r[:4])[0];_J=json.loads(_r[4:4+_n]);CJ=_J['world']['cells'];_o=4+_n;AR={}
def undo(b,a,runs): # what data/pack.py did, undone
    u=np.frombuffer(b,np.uint8);m=a.get('c')
    if a['t']=='bk':
        K=a['K'];n=(a['n']-m)//2;st=(u[m:m+n].astype(np.int32)|u[m+n:].astype(np.int32)<<8).tolist();r=[0]*m;q=0
        for i,c in enumerate(u[:m].tolist()):
            if c<K: r[i]=r[i-c-1]
            else: r[i]=((r[i-1] if i else 0)+st[q]+32768)%65536-32768;q+=1
        return np.array(r)
    if a['t']=='rw':
        w=a['w'];f=(m+7)//8;ch=np.unpackbits(u[:f],bitorder='little')[:m];return u[f:].reshape(w,-1).T[np.cumsum(ch)-1]
    d=u[:m].astype(np.int64);big=u[m:].reshape(4,-1);d[d==255]=big[0].astype(np.int64)|big[1].astype(np.int64)<<8|big[2].astype(np.int64)<<16|big[3].astype(np.int64)<<24;r=np.zeros(m,np.int64);i=0;D=d.tolist()
    for l in runs:
        hi=0
        for k in range(i,i+l):
            v=hi-D[k];r[k]=v
            if v==hi: hi+=1
        i+=l
    return r
for a in _J['arrays']:
    b=_r[_o:_o+a['n']];_o+=a['n']
    if a['k'] in('px','py','pz','u','v','N','M','C','i'): AR[a['k']]=undo(b,a,[c['c'] for c in CJ])
grp={};files=[]
for k in keep: b=CJ[k]['b'];grp.setdefault((int(((b[0]+b[3])/2+2400)//900),int(((b[2]+b[5])/2+2100)//900)),[]).append(k)
for f in os.listdir('assets/w'):
    if f.startswith('c'): os.remove('assets/w/'+f)
for (a,b),L in sorted(grp.items()):
    Q=Pack();vs=[];ii=[];cs=[]
    for k in L: # corners in the order of data/pack.py
        c=CJ[k];vs.append(slice(c['v'],c['v']+c['n']));ii.append(AR['i'][c['i']:c['i']+c['c']]);cs.append({'x':0,'z':0,'n':c['n'],'c':c['c'],'f':c['f'],'b':c['b']})
    for k in('px','py','pz','u','v'): Q.back(k,np.concatenate([AR[k][s] for s in vs]))
    for k in 'NMC': Q.same(k,np.concatenate([AR[k][s] for s in vs]))
    Q.high('i',np.concatenate(ii),[c['c'] for c in cs]);Q.write(dict(cells=cs),f'assets/w/c{a}{b}.png');files.append([f'c{a}{b}',L])
print('middle for the way back',len(files),'files',sum(os.path.getsize('assets/w/'+f+'.png') for f,_ in files))
meta=dict(files=files,names=S['names'],sig=S['sig'],places=S['places'],box=S['box'],dk=S['dk'],gt=gates,plates=json.load(open('data/wide/plates.json')),stops=N['stops'],BD=N['BD'],ctl=N['ctl'],heads=N['heads'],lights=N['lights'],grid=dict(x0=float(B['x0']),z0=-float(B['n0']),s=B['s'],w=B['w'],h=B['h']),tiles=T,gx=GX,gz=-GN,ts=TS,keep=keep,places2=MT['places'],nn=len(n),ne=len(E))
raw_=P.write(meta,'assets/w/base.png');print('base',raw_,'->',os.path.getsize('assets/w/base.png'),'tiles',len(T),'signs',len(G),'gates',len(gates))
# ---- the overview: eight metres a dot
px=8.;w,h_=int((i1-i0)*TS/px),int((j1-j0)*TS/px);K=2;im=np.zeros((h_*K,w*K,3),np.uint8);im[:]=(40,36,28);U=np.fromfile('data/wide/solid_all.bin',np.uint8).reshape(H,W)
q=lambda a:np.round((np.array(a,float).reshape(-1,2)-[X0,-N1])/px*K*16).astype(np.int32)
import shapely;wet=B['wet'].intersection(shapely.box(*B['box']))
hs=(cv2.resize(((U<124)*255).astype(np.uint8),(w*K,h_*K),interpolation=cv2.INTER_AREA)/255.)[:,:,None];im=(im*(1-hs)+np.array([74,68,60])*hs).astype(np.uint8)
for t,p in S['places']:
    if t==1: cv2.fillPoly(im,[q(p)],(50,68,44),cv2.LINE_AA,4)
for g in shapely.get_parts(wet):
    if g.geom_type=='Polygon': cv2.fillPoly(im,[q(np.array(r.coords)*[1,-1]) for r in(g.exterior,*g.interiors)],(92,74,30),cv2.LINE_AA,4)
for k,wd,col in((4,3,(144,139,127)),(3,1.5,(100,94,84)),(2,4.5,(160,156,146)),(1,8,(205,205,198)),(0,12,(230,239,243))):
    for e in E:
        if e[2]==k: cv2.polylines(im,[q([S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]])],False,col,max(1,int(round(wd/px*K))),cv2.LINE_AA,4)
im=cv2.resize(im,(w,h_),interpolation=cv2.INTER_AREA);cv2.imwrite('assets/w/map.png',im//4*4,[cv2.IMWRITE_PNG_COMPRESSION,9]);print('map',im.shape,os.path.getsize('assets/w/map.png'))
