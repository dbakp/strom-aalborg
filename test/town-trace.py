# top view of test/town-trace.mjs: python3 test/town-trace.py in.json out.png [radius] [scale]
import json,cv2,numpy as np,sys,math,os
A=os.path.dirname(os.path.abspath(__file__))+'/../assets/';S=json.load(open(A+'streets.json'));N=S['n'];im=cv2.imread(A+'solid.png',0);J=json.load(open(sys.argv[1]));R=float(sys.argv[3]) if len(sys.argv)>3 else 60;s=float(sys.argv[4]) if len(sys.argv)>4 else 10
cx,cz=J['x'],J['z'];W=int(2*R*s);X,Z=np.meshgrid(((np.arange(W)/s+cx-R+1649)/2).astype(np.float32),((np.arange(W)/s+cz-R+1121)/2).astype(np.float32));v=cv2.remap(im,X,Z,cv2.INTER_LINEAR);g=np.zeros((W,W,3),np.uint8);g[:]=(205,212,212);f=lambda p:(int((p[0]-cx+R)*s),int((p[1]-cz+R)*s))
near=lambda p:any(abs(a[0]-cx)<R+40 and abs(a[1]-cz)<R+40 for a in p)
E=[([N[e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],N[e[1]]],e) for e in S['e']];E=[q for q in E if near(q[0])]
for want,c in((4,(185,205,225)),(5,(170,190,190)),(6,(200,170,150)),(3,(165,165,165)),(2,(130,130,130)),(1,(120,120,120)),(0,(110,110,110))):
    for p,e in E:
        if e[2]==want:
            for a,b in zip(p,p[1:]): cv2.line(g,f(a),f(b),c,max(1,int(e[3]*s)),cv2.LINE_AA)
g[v<128]=(60,75,105)
for p,e in E:
    if e[2]<=2:
        for a,b in zip(p,p[1:]): cv2.line(g,f(a),f(b),(160,160,160),1,cv2.LINE_AA)
last={};col=lambda k:tuple(int(c) for c in cv2.cvtColor(np.uint8([[[k*47%180,255,235]]]),cv2.COLOR_HSV2BGR)[0,0])
for t in J['tr']:
    k,ty,x,z,a,hl,hw,bl,still,i=t;q=last.get(k)
    if q and math.dist(q[2:4],(x,z))<4 and q[9]>i-8: cv2.line(g,f(q[2:4]),f((x,z)),(40,40,40) if ty==2 and bl!=2 else (0,0,255) if ty==2 else col(k),1 if ty==2 else 2,cv2.LINE_AA)
    last[k]=t
def box(x,z,a,hl,hw,c,th):
    q=[(x+math.sin(a)*l+math.cos(a)*w,z-math.cos(a)*l+math.sin(a)*w) for l,w in((hl,hw),(hl,-hw),(-hl,-hw),(-hl,hw))];cv2.polylines(g,[np.array([f(p) for p in q])],True,c,th,cv2.LINE_AA)
    cv2.line(g,f(q[0]),f(q[1]),(255,255,255),th,cv2.LINE_AA)
for k,t in last.items():
    if t[9]<J['last']: continue
    if t[1]<2: box(*t[2:7],col(k),2)
    else: cv2.circle(g,f(t[2:4]),int(.3*s),(0,0,0),-1,cv2.LINE_AA)
p=J['p'];box(p['x'],p['z'],p['a'],p['hl'],p['hw'],(255,0,255),3)
for h in J['heads']: cv2.circle(g,f(h[:2]),6,{'g':(0,200,0),'y':(0,220,255),'r':(0,0,255)}[h[3]],-1);cv2.line(g,f(h[:2]),f((h[0]+math.sin(h[2])*2.5,h[1]-math.cos(h[2])*2.5)),(255,255,255),2)
cv2.imwrite(sys.argv[2],g)
