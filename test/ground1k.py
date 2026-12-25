# second half of test/ground1k.mjs: packs its three pictures into assets/, the road strip as one channel
from PIL import Image
import numpy as np, os
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
for n in 'ab':
    Image.open(f'/tmp/ground_{n}_1k.png').save(f'{A}/ground_{n}_1k.png', optimize=True)
a = np.asarray(Image.open('/tmp/roadline.png').convert('RGB')); assert (a[..., 0] == a[..., 1]).all(); Image.fromarray(a[..., 0]).save(f'{A}/roadline.png', optimize=True)
