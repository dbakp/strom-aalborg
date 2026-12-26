# The walls of a tile reach a metre into its neighbours. Where two tiles were made from different data (the rim of the middle) those two rows did not agree, which left a wall a metre thick in the open.
# Each tile takes the row beyond its edge from the tile that lies there. Run after data/tiles.py; a second run changes nothing
import sys,struct,json,os,re,numpy as np
import pngunwrap,pngwrap
os.chdir(os.path.dirname(os.path.abspath(__file__))+'/..');F={}
for f in sorted(os.listdir('assets/w')):
    m=re.match(r'(-?\d+)_(-?\d+)\.png$',f)
    if not m: continue
    r=pngunwrap.unwrap('assets/w/'+f);n=struct.unpack('<I',r[:4])[0];o=4+n
    for a in json.loads(r[4:4+n])['arrays']:
        if a['k']=='solid': q=np.frombuffer(r[o:o+a['n']],np.uint8).reshape(398,398);F[int(m[1]),int(m[2])]=[f,o,np.cumsum(np.cumsum(q,axis=0,dtype=np.uint8),axis=1,dtype=np.uint8)]
        o+=a['n']
new={}
for (i,j),(f,o,q) in F.items():
    p=q.copy();g=lambda a,b:F[a,b][2] if (a,b) in F else None
    for a,b,to,fr in((i+1,j,np.s_[1:397,397],np.s_[1:397,1]),(i-1,j,np.s_[1:397,0],np.s_[1:397,396]),(i,j+1,np.s_[0,1:397],np.s_[396,1:397]),(i,j-1,np.s_[397,1:397],np.s_[1,1:397]),(i+1,j+1,np.s_[0,397],np.s_[396,1]),(i-1,j+1,np.s_[0,0],np.s_[396,396]),(i+1,j-1,np.s_[397,397],np.s_[1,1]),(i-1,j-1,np.s_[397,0],np.s_[1,396])):
        s=g(a,b)
        if s is not None: p[to]=s[fr]
    if (p!=q).any(): new[f]=(o,p,int((np.abs(p.astype(int)-q)>5).sum()))
for f,(o,p,_) in new.items():
    r=bytearray(pngunwrap.unwrap('assets/w/'+f));e=np.diff(np.diff(p,axis=1,prepend=np.uint8(0)),axis=0,prepend=np.uint8(0)).astype(np.uint8);r[o:o+398*398]=e.tobytes();pngwrap.wrap(bytes(r),'assets/w/'+f)
print('seams: tiles changed',len(new),'dots by more than half a metre',sum(v[2] for v in new.values()))
