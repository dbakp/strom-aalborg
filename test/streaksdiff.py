# what the speed lines add to a picture: light or dark? python3 test/streaksdiff.py  (after test/streaks.mjs)
from PIL import Image, ImageChops
import numpy as np, sys
bad = 0
for n in ['day', 'dayboost', 'night', 'nightboost']:
    a = np.asarray(Image.open(f'shots/streaks-{n}.jpg').convert('RGB')).astype(np.int16); b = np.asarray(Image.open(f'shots/streaks-{n}-off.jpg').convert('RGB')).astype(np.int16)
    d = (a - b).sum(axis=2); lighter = int((d > 40).sum()); darker = int((d < -40).sum()); print(f'{n:11s} pixels lighter with lines {lighter:6d}, darker {darker:6d}')
    if darker > max(30, lighter * .05): bad += 1
print('FAIL: the lines darken the picture' if bad else 'PASS'); sys.exit(bad)
