import json,gzip,numpy as np,struct,shutil,os
W=json.load(open('data/world.json'));TH=json.load(open('data/things.json'));TR=json.load(open('data/tracks.json'));LM=json.load(open('data/landmarks.json'))
v=np.fromfile('data/city_v.bin',dtype=[('p','<i2',3),('s','<u2'),('uv','<u2',2),('n','i1',4),('m','u1',4),('c','u1',4)]);i=np.fromfile('data/city_i.bin','<u4')
n=len(v);parts=[];head=[]
def add(name,arr,t): # bytes grouped by kind compress better
    head.append({'k':name,'t':t,'n':int(arr.size)});b=arr.tobytes();parts.append(b)
pl=lambda a:np.frombuffer(a.astype(a.dtype).tobytes(),np.uint8).reshape(-1,a.dtype.itemsize).T.copy()
for k,d in(('px',v['p'][:,0]),('py',v['p'][:,1]),('pz',v['p'][:,2]),('u',v['uv'][:,0]),('v',v['uv'][:,1])): add(k,pl(np.diff(d.astype(np.int64),prepend=0).astype('<i2')),'d16')
for k,c in(('n',3),('m',4),('c',4)):
    for j in range(c): add(k+str(j),v[k][:,j].astype(np.uint8),'u8')
add('i',pl(np.diff(i.astype(np.int64),prepend=0).astype('<i4')),'d32')
for c in W['cells']: c['b']=[round(x) for x in c['b']]
for t in TR['tracks'].values():
    for k in('x','n','y','hw','l','r'): t[k]=[round(x,2) for x in t[k]]
SM=np.load('data/streets_mesh.npz') # the streets: corners in 2 cm steps from the middle of their tile, what they are, which way the paving runs (data/streets_mesh.py)
for k in('px','pz'): add('s'+k,pl(np.diff(SM[k].astype(np.int64),prepend=0).astype('<i2')),'d16')
for k in('t','a','n'): add('s'+k,SM[k],'u8')
add('si',pl(np.diff(SM['i'].astype(np.int64),prepend=0).astype('<i4')),'d32');W['streets']=[[float(v) for v in r] for r in SM['head']]
WL=W.pop('walls');J=json.dumps({'walls':WL,'arrays':head,'nv':n,'ni':len(i),'world':W,'things':TH,'tracks':TR['tracks'],'bridge':TR['bridge'],'landmarks':LM},separators=(',',':')).encode();J+=b' '*(-len(J)%4)
os.makedirs('assets',exist_ok=True);raw=struct.pack('<I',len(J))+J+b''.join(parts);z=gzip.compress(raw,9);open('assets/city.bin','wb').write(z) # the bytes as they are: a third smaller on the wire than base64 in JSON
if os.path.exists('assets/city.json'): os.remove('assets/city.json')
for f in('a','b'): shutil.copy(f'data/ground_{f}.png',f'assets/ground_{f}.png')
print('city.bin',len(raw),'->',len(z),{f:os.path.getsize('assets/'+f) for f in os.listdir('assets')})
