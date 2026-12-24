import cv2,numpy as np
r=lambda n:cv2.imread(f'/home/claude/ev/shots/{n}.jpg')
a=[cv2.resize(r(n),(900,506)) for n in('q0','q1')]+[cv2.resize(r('w1'),(900,416))];b=[cv2.resize(r(n),(900,416)) for n in('s0','s1','s2')];c=[cv2.resize(r(n),(430,930)) for n in('u0','u1','u2')]
L=np.vstack(a);R=np.vstack(b);h=max(L.shape[0],R.shape[0]);pad=lambda x,h:np.vstack([x,np.zeros((h-x.shape[0],x.shape[1],3),np.uint8)])
T=np.hstack([pad(L,h),pad(R,h)]);B=np.hstack(c);B=np.hstack([B,np.zeros((930,1800-B.shape[1],3),np.uint8)]);cv2.imwrite('/home/claude/ev/shots/x.jpg',np.vstack([T,B]),[1,88])
