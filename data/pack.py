import json,numpy as np,struct,shutil,os
W=json.load(open('data/world.json'));TH=json.load(open('data/things.json'));TR=json.load(open('data/tracks.json'));LM=json.load(open('data/landmarks.json'))
v=np.fromfile('data/city_v.bin',dtype=[('p','<i2',3),('s','<u2'),('uv','<u2',2),('n','i1',4),('m','u1',4),('c','u1',4)]);i=np.fromfile('data/city_i.bin','<u4')
n=len(v);i=i.astype(np.int64);parts=[];head=[]
def add(name,arr,t,**o): # bytes grouped by kind compress better
    head.append({'k':name,'t':t,'n':int(arr.size),**o});b=arr.tobytes();parts.append(b)
pl=lambda a:np.frombuffer(a.astype(a.dtype).tobytes(),np.uint8).reshape(-1,a.dtype.itemsize).T.copy()
# corners in the order they are drawn: then neighbours in the list are neighbours in the house, and three quarters of what a corner says it can say by "as before"
V=[]
for c in W['cells']:
    ix=i[c['i']:c['i']+c['c']];u,f=np.unique(ix,return_index=True);o=u[np.argsort(f)];r=np.zeros(c['n'],np.int64);r[o]=np.arange(len(o));assert len(o)==c['n'];V.append(v[c['v']:c['v']+c['n']][o]);i[c['i']:c['i']+c['c']]=r[ix]
v=np.concatenate(V)
def back(name,c,K=8): # a corner's number is one of the last K (which one), or it is spelled out as the step from the one before. Undone by js/city.js
    c=c.astype(np.int64);code=np.full(len(c),K,np.uint8)
    for k in range(K,0,-1): m=np.zeros(len(c),bool);m[k:]=c[k:]==c[:-k];code[m]=k-1
    d=(c-np.r_[0,c[:-1]])[code==K];add(name,np.concatenate([code,pl(d.astype('<i2')).ravel()]),'bk',c=len(c),K=K)
def same(name,A): # a row of small numbers that is the same as the row before: one bit; the rows that change, column by column
    A=A.copy().view(np.uint8).reshape(len(A),-1);ch=np.r_[True,(A[1:]!=A[:-1]).any(1)];S=A[ch];add(name,np.concatenate([np.packbits(ch,bitorder='little'),S.T.copy().ravel()]),'rw',c=len(A),w=A.shape[1])
def high(name,ix,runs): # triangles: how far below the highest corner used so far; runs: where a new part starts again from nothing
    H=[];o=0
    for l in runs: q=ix[o:o+l];o+=l;H.append(np.maximum.accumulate(np.r_[-1,q])[:-1]+1-q)
    d=np.concatenate(H);assert d.min()>=0;big=d[d>254];add(name,np.concatenate([np.minimum(d,255).astype(np.uint8),pl(big.astype('<u4')).ravel()]),'hi',c=len(d))
for k,d in(('px',v['p'][:,0]),('py',v['p'][:,1]),('pz',v['p'][:,2]),('u',v['uv'][:,0].astype(np.int32)),('v',v['uv'][:,1].astype(np.int32))): back(k,d)
for k,c in(('N',3),('M',4),('C',4)): same(k,v[k.lower()][:,:c])
high('i',i,[c['c'] for c in W['cells']])
for c in W['cells']: c['b']=[round(x) for x in c['b']]
for t in TR['tracks'].values():
    for k in('x','n','y','hw','l','r'): t[k]=[round(x,2) for x in t[k]]
SM=np.load('data/streets_mesh.npz') # the streets: corners in 2 cm steps from the middle of their tile, what they are, which way the paving runs (data/streets_mesh.py)
for k in('px','pz'): back('s'+k,SM[k],4)
for k in('t','a','n'): add('s'+k,SM[k],'u8')
add('sy',pl(np.diff(SM['sy'].astype(np.int64),prepend=0).astype('<i2')),'d16')
import sys;sys.path.insert(0,'data');import decks
_D=json.load(open('data/raw.json'));_B=decks.build(_D);W['decks']=decks.structure(_B,_D)
high('si',SM['i'].astype(np.int64),[int(r[6]) for r in SM['head']]);W['streets']=[[float(v) for v in r] for r in SM['head']]
WL=W.pop('walls');J=json.dumps({'walls':WL,'arrays':head,'nv':n,'ni':len(i),'world':W,'things':TH,'tracks':TR['tracks'],'bridge':TR['bridge'],'landmarks':LM},separators=(',',':')).encode();J+=b' '*(-len(J)%4)
os.makedirs('assets',exist_ok=True);raw=struct.pack('<I',len(J))+J+b''.join(parts);import pngwrap;pngwrap.wrap(raw,'assets/city.png') # the bytes as they are, inside a PNG: a third smaller on the wire than base64 in JSON
for f in('assets/city.json','assets/city.bin'):
    if os.path.exists(f): os.remove(f)
for f in('a','b'): shutil.copy(f'data/ground_{f}.png',f'assets/ground_{f}.png')
print('city.png',len(raw),'->',os.path.getsize('assets/city.png'),{f:os.path.getsize('assets/'+f) for f in os.listdir('assets')})
