# The spare channels of the two ground pictures. They used to carry a painted centre line; the paint is in the street mesh now (data/net.py), so they are left plain.
# Run last: see data/all.sh
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
A = np.array(Image.open('assets/ground_a.png').convert('RGB')); B = np.array(Image.open('assets/ground_b.png').convert('RGB'))
Image.fromarray(A).save('assets/ground_a.png'); Image.fromarray(np.dstack([B, np.full(B.shape[:2], 128, np.uint8)])).save('assets/ground_b.png')
