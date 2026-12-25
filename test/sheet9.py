# a sheet of stills: python3 test/sheet9.py out.jpg cols scale files...
import sys
from PIL import Image
o, c, s = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); L = [Image.open(f) for f in sys.argv[4:]]; W, H = int(L[0].width * s), int(L[0].height * s); m = Image.new('RGB', (W * c, H * -(-len(L) // c)))
for i, a in enumerate(L): m.paste(a.resize((W, H)), (i % c * W, i // c * H))
m.save(o, quality=88)
