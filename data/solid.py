# What a car cannot drive through: houses and water, as a distance picture (2 m per dot, 128 = the wall, 10 steps per metre)
import json,numpy as np,cv2
src0=open('data/route.py').read();ns={};exec(src0[:src0.index('seg=[]')],ns);a=src0.index('def solid()');b=src0.index('def room(')
exec("import json,math,numpy as np,cv2\n"+src0[a:b].replace("wa=cv2.erode(wa,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13)))","wa=cv2.erode(wa,np.ones((3,3),np.uint8))").replace("return lambda","globals().update(IM=im,WA=wa,GX=X0,GN=N1,GP=PX);return lambda"),ns);ns['solid']()
IM,WA,X0,N1,PX=[ns[k] for k in('IM','WA','GX','GN','GP')];S=json.load(open('assets/streets.json'));P=lambda x,z:(int(round((x-X0)/PX)),int(round((N1+z)/PX)))
br=np.zeros_like(WA)
for e in S['e']:
    if e[5]:
        q=[S['n'][e[0]],*[e[7][i:i+2] for i in range(0,len(e[7]),2)],S['n'][e[1]]]
        for u,v in zip(q,q[1:]): cv2.line(br,P(*u),P(*v),255,int((e[3]+3)/PX))
T=json.load(open('data/tracks.json'))['tracks']['bridge'];q=list(zip(T['x'],[-n for n in T['n']]))
for u,v in zip(q,q[1:]): cv2.line(br,P(*u),P(*v),255,int(15/PX))
WA=WA.copy();WA[br>0]=0;blk=((IM>0)|(WA>0)).astype(np.uint8)*255
sd=(cv2.distanceTransform(255-blk,cv2.DIST_L2,5)-cv2.distanceTransform(blk,cv2.DIST_L2,5))*PX
n=1536;x=np.arange(n)*2.+X0+1;z=np.arange(n)*2.-N1+1;u=((x-X0)/PX).astype(np.float32);v=((N1+z)/PX).astype(np.float32);U,V=np.meshgrid(u,v);o=cv2.remap(sd.astype(np.float32),U-.5,V-.5,cv2.INTER_LINEAR)
cv2.imwrite('assets/solid.png',np.clip(128+o*10,0,255).round().astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,9]);print('origin',X0+1,-N1+1)
