import cv2,numpy as np,glob,sys
R=[]
for k in range(20):
    f=sorted(glob.glob(f'shots/ang_{k}_*.jpg'))
    if not f: break
    R.append(np.hstack([cv2.resize(cv2.imread(x),(240,125),interpolation=cv2.INTER_AREA) for x in f]))
cv2.imwrite(sys.argv[1],np.vstack(R),[1,88])
