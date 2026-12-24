# overview picture of the raw map, with street names on the bigger streets
import json,sys,cv2,numpy as np
d=json.load(open('data/raw.json'));S=float(sys.argv[1]) if len(sys.argv)>1 else .45;x0,y0,x1,y1=[float(v) for v in (sys.argv[2].split(',') if len(sys.argv)>2 else '-2300,-1850,2420,2010'.split(','))]
W,H=int((x1-x0)*S),int((y1-y0)*S);im=np.full((H,W,3),255,np.uint8)
P=lambda p:np.array([[int((p[i]/10-x0)*S*8),int((y1-p[i+1]/10)*S*8)] for i in range(0,len(p),2)],np.int32)
for n in d['n']:
    g=n['g'];c=None
    if g.get('natural')=='water': c=(230,200,150)
    elif g.get('leisure') in('park','garden','pitch') or g.get('landuse') in('grass','forest','cemetery') or g.get('natural')in('wood','scrub'): c=(170,225,180)
    if c:
        for p in [n['p']] if 'p' in n and n['t']!='n' else [m['p'] for m in n.get('m',[]) if m['r']!='inner']: cv2.fillPoly(im,[P(p)],c,cv2.LINE_AA,3)
for n in d['n']:
    if n['g'].get('natural')=='coastline': cv2.polylines(im,[P(n['p'])],False,(255,60,0),3,cv2.LINE_AA,3)
for b in d['b']:
    for p in [b['p']] if 'p' in b else [m['p'] for m in b.get('m',[])]: cv2.fillPoly(im,[P(p)],(150,150,190) if not b['g'].get('name') else (90,90,220),cv2.LINE_AA,3)
wd={'motorway':5,'primary':5,'secondary':4,'tertiary':3,'residential':2,'unclassified':2,'living_street':2,'pedestrian':2,'service':1}
lab={}
for h in d['h']:
    k=(h['g'].get('highway') or '').replace('_link','')
    if k in wd and 'p' in h:
        col={'motorway':(0,0,200),'primary':(0,60,230),'secondary':(0,140,255),'tertiary':(40,170,40),'pedestrian':(200,0,200)}.get(k,(90,90,90));cv2.polylines(im,[P(h['p'])],False,col,max(1,int(wd[k]*S*1.6)),cv2.LINE_AA,3)
        nm=h['g'].get('name');L=len(h['p'])
        if nm and k!='service': lab.setdefault(nm,[]).append((L,h['p']))
for nm,l in lab.items():
    l.sort(key=lambda t:-t[0]);p=P(l[0][1])/8
    if sum(x[0] for x in l)<(22 if S<.6 else 6): continue
    m=p[len(p)//2];t=nm.replace('ø','oe').replace('Ø','Oe').replace('å','aa').replace('æ','ae').replace('Å','Aa');cv2.putText(im,t,(int(m[0]),int(m[1])),0,.38,(255,255,255),3,cv2.LINE_AA);cv2.putText(im,t,(int(m[0]),int(m[1])),0,.38,(0,0,0),1,cv2.LINE_AA)
cv2.imwrite('shots/map.jpg',im,[1,85]);print(W,H)
