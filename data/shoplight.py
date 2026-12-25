# Light from shop windows on the pavement at night: added to the lamp light in assets/ground_b.png (red). Run after data/yards.py.
# Always starts from the lamp light as data/city.py left it (data/ground_b.png), so running it twice changes nothing.
import cv2, numpy as np, json, gzip, base64, struct
B0 = cv2.imread('data/ground_b.png'); A = cv2.imread('assets/ground_b.png'); M = A.shape[0]
raw = gzip.decompress(base64.b64decode(json.load(open('assets/city.json'))['gz'])); n = struct.unpack('<I', raw[:4])[0]; J = json.loads(raw[4:4 + n]); pic = J['world']['pic']; PX = pic['size'] / M
lamp = (B0[:, :, 2].astype(np.float32) / 255) ** 2 * 2; shop = np.zeros((M * 2, M * 2), np.float32); k = 0
# every ground floor with a shop in it, read from the packed house walls themselves (the wall list only knows the race tracks)
o = 4 + n; Ar = {}
for a in J['arrays']:
    u = np.frombuffer(raw, np.uint8, a['n'], o); o += a['n']
    if a['t'] == 'u8': Ar[a['k']] = u
    elif a['t'] == 'd16': m = a['n'] // 2; Ar[a['k']] = np.cumsum(u[:m].astype(np.uint16) | (u[m:].astype(np.uint16) << 8), dtype=np.uint16).astype(np.int16)
    else: m = a['n'] // 4; Ar[a['k']] = np.cumsum(u[:m].astype(np.uint32) | (u[m:2 * m].astype(np.uint32) << 8) | (u[2 * m:3 * m].astype(np.uint32) << 16) | (u[3 * m:].astype(np.uint32) << 24), dtype=np.uint32)
ix = Ar['i'].astype(np.int64).copy()
for c in J['world']['cells']: ix[c['i']:c['i'] + c['c']] += c['v']
T = ix.reshape(-1, 3); fl = Ar['m3'].astype(np.int32); wall = Ar['m0'] < 9; sh = ((fl // 2) % 2 == 1) & (fl % 2 == 0) & wall; T = T[sh[T].all(1)]; X = (Ar['px'].astype(np.float32) * .08 - pic['x0']) / PX * 2; Z = (Ar['pz'].astype(np.float32) * .08 - pic['z0']) / PX * 2
for t in T:
    x, z = X[t], Z[t]; i, j = (int(np.argmin(x)), int(np.argmax(x))) if np.ptp(x) > np.ptp(z) else (int(np.argmin(z)), int(np.argmax(z)))
    cv2.line(shop, (int(x[i]), int(z[i])), (int(x[j]), int(z[j])), 1., 3, cv2.LINE_AA); k += 1
shop = cv2.resize(cv2.GaussianBlur(shop, (0, 0), 3.4), (M, M), interpolation=cv2.INTER_AREA); shop = np.clip(shop * 2.6, 0, 1) * .55
A[:, :, 2] = np.clip(np.sqrt((lamp + shop) / 2) * 255, 0, 255).astype(np.uint8); cv2.imwrite('assets/ground_b.png', A, [cv2.IMWRITE_PNG_COMPRESSION, 9]); print('shop fronts', k, 'lamp max', float(lamp.max()), 'shop max', float(shop.max()))
