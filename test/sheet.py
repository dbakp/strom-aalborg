import cv2,numpy as np,sys
import os
o=sys.argv[1];w=int(sys.argv[2]);f=[cv2.imread(x) for x in sys.argv[3:] if os.path.exists(x)];h=int(f[0].shape[0]*w/f[0].shape[1]);f=[cv2.resize(x,(w,h),interpolation=cv2.INTER_AREA) for x in f];
if len(f)%2: f.append(np.zeros_like(f[0]))
cv2.imwrite(o,np.vstack([np.hstack(f[i:i+2]) for i in range(0,len(f),2)]),[1,90])
