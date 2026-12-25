# contact sheet: looksheet.py OUT COLS CELLW files...   ("A:B" pairs are set side by side as before/after)
import cv2, numpy as np, sys, os
o, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); cells = []
for a in sys.argv[4:]:
    ims = [cv2.imread(x) for x in a.split(':') if os.path.exists(x)]
    if not ims: continue
    ims = [cv2.resize(x, (w, int(x.shape[0] * w / x.shape[1])), interpolation=cv2.INTER_AREA) for x in ims]; h = min(x.shape[0] for x in ims); c = np.hstack([x[:h] for x in ims])
    if len(ims) > 1: c[:, w - 1:w + 1] = (255, 255, 255)
    cells.append(c)
h = min(c.shape[0] for c in cells); cells = [c[:h] for c in cells]
while len(cells) % cols: cells.append(np.zeros_like(cells[0]))
cv2.imwrite(o, np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)]), [1, 90])
