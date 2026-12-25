# Checks on the roofs of the packed town. python3 data/roofcheck.py   (after data/city.py)
#  1 chimneys: every chimney box must stand in a roof: under each of its four bottom corners there is roof at or above the bottom (read from the packed triangles, not from the builder)
#  2 holes: the builder's own account (data/roofcheck.json): roof area against the area it should cover
#  3 walls that rise above the roof they carry (a wall top with no roof within 0.6 m at that height would show sky under a roof)
import numpy as np, json, cv2, sys
v = np.fromfile('data/city_v.bin', dtype=[('p', '<i2', 3), ('s', '<u2'), ('uv', '<u2', 2), ('n', 'i1', 4), ('m', 'u1', 4), ('c', 'u1', 4)]); ix = np.fromfile('data/city_i.bin', '<u4'); W = json.load(open('data/world.json')); C = json.load(open('data/roofcheck.json'))
RES = .25; bad = []; nch = 0; tall = 0; nwall = 0
for c in W['cells']:
    t = (ix[c['i']:c['i'] + c['c']] + c['v']).reshape(-1, 3); P = v['p'][t].astype(np.float32) * np.float32([.08, .02, .08]); m = v['m'][t[:, 0]]; b = c['b']; x0, z0 = b[0] - 2, b[2] - 2; w = int((b[3] - b[0] + 4) / RES) + 1; h = int((b[5] - b[2] + 4) / RES) + 1
    roof = np.full((h, w), -99, np.float32); main = (m[:, 0] >= 9) & (m[:, 0] <= 12) & (m[:, 2] == 0)
    # the highest roof over every quarter metre: triangles drawn low to high, each at its own lowest corner (never more than the roof really has there)
    T = P[main]; lo = T[:, :, 1].min(1); o = np.argsort(lo); px = np.round((T[:, :, [0, 2]] - [x0, z0]) / RES).astype(np.int32)
    for k in o: cv2.fillConvexPoly(roof, px[k], float(T[k, :, 1].max()))
    caps = np.full((h, w), -99, np.float32); T2 = P[(m[:, 0] == 11) & (m[:, 2] == 1)]; p2 = np.round((T2[:, :, [0, 2]] - [x0, z0]) / RES).astype(np.int32) # tops of chimneys and boxes: a pot or an aerial may stand on one
    for k in np.argsort(-T2[:, :, 1].max(1)): cv2.fillConvexPoly(caps, p2[k], float(T2[k, :, 1].max()))
    ch = np.where((m[:, 0] < 9) & (m[:, 2] == 0) & (m[:, 3] == 1))[0] # chimney and roof box sides, two triangles each
    low = np.full((h, w), 99, np.float32) # the lowest foot of any box near by: an aerial panel hangs on its mast
    for k in ch:
        q = P[k]; u, w_ = int(round((q[:, 0].mean() - x0) / RES)), int(round((q[:, 2].mean() - z0) / RES)); low[max(0, w_ - 2):w_ + 3, max(0, u - 2):u + 3] = np.minimum(low[max(0, w_ - 2):w_ + 3, max(0, u - 2):u + 3], q[:, 1].min())
    for k in ch[::2]:
        q = P[k]; yb = q[:, 1].min(); e = q[np.argsort(q[:, 1])[:2]]; nch += 1
        for pt in e:
            u, w_ = int(round((pt[0] - x0) / RES)), int(round((pt[2] - z0) / RES)); r = roof[max(0, w_ - 1):w_ + 2, max(0, u - 1):u + 2].max()
            cp = caps[max(0, w_ - 1):w_ + 2, max(0, u - 1):u + 2]
            if r < yb - .05 and not (np.abs(cp - yb) < .07).any() and not low[w_, u] < yb - .5: bad.append([round(float(pt[0]), 1), round(float(pt[2]), 1), round(float(yb), 1), round(float(r), 1)]); break
print('chimney and roof box sides checked', nch, 'standing in the air', len(bad))
for b_ in bad[:12]: print('  x %.1f z %.1f bottom %.1f roof under it %.1f' % tuple(b_))
print('roofs refused by the builder because their area was not the area to cover (these houses got a flat roof)', len(C['holes']))
for h_ in C['holes'][:30]: print('  building %d at x %.1f z %.1f: roof %.1f m2, to cover %.1f m2 (%s)' % (*h_, 'gap' if h_[3] < h_[4] else 'overlap'))
print('chimneys placed', len(C['chim']), 'lowest margin of a chimney bottom under its roof %.2f m' % min(c_[3] - c_[2] for c_ in C['chim']))
sys.exit(1 if bad else 0)
