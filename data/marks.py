# Road paint for the whole town, kept in the spare channels of the two ground pictures so the ground shader draws it for nothing:
#   ground_a alpha: signed distance to the nearest centre line, (v-.5)*3 metres, zero on the line (a signed distance stays exact between pixels)
#   ground_b alpha: .5 plain street, towards 1 inside a pedestrian crossing, towards 0 inside a junction (no centre line there)
# Run last: city.py, pack.py, yards.py, shoplight.py, marks.py
import json, zlib, base64, struct, math, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
S = json.load(open('assets/streets.json')); N = S['n']; E = S['e']
raw = zlib.decompress(base64.b64decode(json.load(open('assets/city.json'))['gz']), 31); n = struct.unpack('<I', raw[:4])[0]; pic = json.loads(raw[4:4 + n])['world']['pic']
A = np.array(Image.open('assets/ground_a.png').convert('RGB')); B = np.array(Image.open('assets/ground_b.png').convert('RGB')); H, W = A.shape[:2]; X0, Z0, SZ = pic['x0'], pic['z0'], pic['size']; px = SZ / W
wx = lambda i: X0 + (i + .5) * px; wz = lambda j: Z0 + (j + .5) * px
car = [e for e in E if e[2] <= 3]; deg = {}
for e in car:
    for k in (e[0], e[1]): deg[k] = deg.get(k, 0) + 1
wid = {}
for e in car:
    for k in (e[0], e[1]): wid[k] = max(wid.get(k, 0), e[3])
pts = lambda e: [N[e[0]]] + [[e[7][i], e[7][i + 1]] for i in range(0, len(e[7]), 2)] + [N[e[1]]]
# streets that carry a centre line: two-way main roads and collectors wide enough for two lanes
lined = [e for e in E if e[2] <= 1 and not e[4] and e[3] >= 6.2]
# one direction along each street, so left stays left from one stretch to the next
at = {}
for i, e in enumerate(lined):
    for k in (e[0], e[1]): at.setdefault(k, []).append(i)
flip = [None] * len(lined)
for s in range(len(lined)):
    if flip[s] is not None: continue
    flip[s] = False; st = [s]
    while st:
        i = st.pop(); e = lined[i]; a, b = (e[1], e[0]) if flip[i] else (e[0], e[1])
        for node, isend in ((a, False), (b, True)):
            L = at[node]
            if len(L) != 2: continue
            j = L[0] if L[1] == i else L[1]
            if flip[j] is not None: continue
            f = lined[j]; flip[j] = (f[0] != node) if isend else (f[1] != node); st.append(j)
D = np.full((H, W), 99., np.float32); F = np.full((H, W), 1.5, np.float32)
def seg(ax, az, bx, bz, R=8.):
    i0 = max(0, int((min(ax, bx) - R - X0) / px)); i1 = min(W, int((max(ax, bx) + R - X0) / px) + 2); j0 = max(0, int((min(az, bz) - R - Z0) / px)); j1 = min(H, int((max(az, bz) + R - Z0) / px) + 2)
    if i1 <= i0 or j1 <= j0: return
    x = wx(np.arange(i0, i1))[None, :]; z = wz(np.arange(j0, j1))[:, None]; dx, dz = bx - ax, bz - az; L2 = dx * dx + dz * dz
    if L2 < 1e-6: return
    t = np.clip(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); ex = x - ax - t * dx; ez = z - az - t * dz; d = np.sqrt(ex * ex + ez * ez); s = np.sign((x - ax) * dz - (z - az) * dx); s[s == 0] = 1
    m = (d < D[j0:j1, i0:i1]) & (d < R); D[j0:j1, i0:i1][m] = d[m]; F[j0:j1, i0:i1][m] = np.clip(d * s, -1.5, 1.5)[m]
for i, e in enumerate(lined):
    p = pts(e)
    if flip[i]: p = p[::-1]
    for a, b in zip(p, p[1:]): seg(a[0], a[1], b[0], b[1])
Z = np.full((H, W), .5, np.float32)
def disc(cx, cz, R, fall=3.):
    i0 = max(0, int((cx - R - X0) / px)); i1 = min(W, int((cx + R - X0) / px) + 2); j0 = max(0, int((cz - R - Z0) / px)); j1 = min(H, int((cz + R - Z0) / px) + 2)
    if i1 <= i0 or j1 <= j0: return
    x = wx(np.arange(i0, i1))[None, :]; z = wz(np.arange(j0, j1))[:, None]; v = .5 - .5 * np.clip((R - np.hypot(x - cx, z - cz)) / fall, 0, 1); Z[j0:j1, i0:i1] = np.minimum(Z[j0:j1, i0:i1], v)
rad = {}
for k, d in deg.items():
    if d >= 3: rad[k] = wid[k] * .5 + 5.5; disc(N[k][0], N[k][1], rad[k] + 1.5)
for i, e in enumerate(lined): # a line ends cleanly where its street ends
    for k in (e[0], e[1]):
        if len(at[k]) == 1 and k not in rad: disc(N[k][0], N[k][1], 5.)
# pedestrian crossings on every arm of a junction with lights, striped the Danish way
def band(cx, cz, ux, uz, half, lat):
    R = max(half, lat) + 2; i0 = max(0, int((cx - R - X0) / px)); i1 = min(W, int((cx + R - X0) / px) + 2); j0 = max(0, int((cz - R - Z0) / px)); j1 = min(H, int((cz + R - Z0) / px) + 2)
    if i1 <= i0 or j1 <= j0: return
    x = wx(np.arange(i0, i1))[None, :] - cx; z = wz(np.arange(j0, j1))[:, None] - cz; t = x * ux + z * uz; l = -x * uz + z * ux; ins = np.minimum(half - np.abs(t), lat - np.abs(l)); v = .5 + .5 * np.clip(ins / 1.5, -1, 1); m = ins > -1.5; Zs = Z[j0:j1, i0:i1]; Zs[m] = np.where(ins[m] > 0, v[m], np.maximum(np.minimum(Zs[m], .5), v[m]) if 0 else np.where(v[m] > .5, v[m], Zs[m]))
sig = {}
for x, z, k in S['sig']:
    best = min(deg, key=lambda q: (N[q][0] - x) ** 2 + (N[q][1] - z) ** 2)
    if math.hypot(N[best][0] - x, N[best][1] - z) < 12: sig[best] = 1
nz = 0
for e in car:
    p = pts(e)
    for k, pl in ((e[0], p), (e[1], p[::-1])):
        if k not in sig or e[2] > 2: continue
        need = rad.get(k, 0) + 2.6; acc = 0
        for a, b in zip(pl, pl[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if acc + L >= need and L > 1e-3:
                f = (need - acc) / L; ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L; band(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, ux, uz, 2., e[3] * .5 + 3.); nz += 1; break
            acc += L
TEETH = False # not good enough yet: the triangles come out ragged at 1.5 m a pixel. Kept for the next pass
# give way: a row of white triangles (shark teeth) where a side street meets a bigger road, across the lane that drives in. They live in the centre line channel, inside the junction where no centre line is drawn
F[Z < .45] = 1.5; major = {}
for e in car:
    for k in (e[0], e[1]): major[k] = min(major.get(k, 9), e[2])
mw = {}
for e in car:
    if e[2] <= 1:
        for k in (e[0], e[1]): mw[k] = max(mw.get(k, 0), e[3])
nt = 0
for e in car:
    if e[2] < 2 or e[2] > 3: continue
    p = pts(e)
    for k, pl, toward in ((e[0], p, False), (e[1], p[::-1], True)):
        if not TEETH or k not in rad or k in sig or major.get(k, 9) > 1 or (e[4] and not toward): continue
        need = mw[k] * .5 + 1.2; acc = 0
        for a, b in zip(pl, pl[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if acc + L >= need and L > 1e-3:
                f = (need - acc) / L; cx, cz = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f; ux, uz = (a[0] - b[0]) / L, (a[1] - b[1]) / L; hw = e[3] * .5; R = hw + 3
                i0 = max(0, int((cx - R - X0) / px)); i1 = min(W, int((cx + R - X0) / px) + 2); j0 = max(0, int((cz - R - Z0) / px)); j1 = min(H, int((cz + R - Z0) / px) + 2)
                if i1 > i0 and j1 > j0:
                    x = wx(np.arange(i0, i1))[None, :] - cx; z = wz(np.arange(j0, j1))[:, None] - cz; s = -(x * ux + z * uz); l = -x * uz + z * ux; lo = -hw - 1.6 if e[4] else -.9; mk = (np.abs(s) < 2.4) & (l > lo) & (l < hw + 1.6) & (Z[j0:j1, i0:i1] < .3); F[j0:j1, i0:i1][mk] = np.clip(s, -1.5, 1.5)[mk]; nt += 1
                break
            acc += L
print('give way lines', nt)
Image.fromarray(np.dstack([A, np.clip((F / 3 + .5) * 255 + .5, 0, 255).astype(np.uint8)])).save('assets/ground_a.png'); Image.fromarray(np.dstack([B, np.clip(Z * 255 + .5, 0, 255).astype(np.uint8)])).save('assets/ground_b.png')
print('lined', len(lined), 'junctions', len(rad), 'crossings', nz, 'px', round(px, 3))
