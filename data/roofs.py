# Roofs for data/city.py. One method for every outline: the contours of the roof are the inward offsets of a polygon `ext`
# (the outline, with the eaves pushed out by the overhang and the gable and party sides pushed far out), cut to the region `C` the
# roof really covers. A side that is not pushed gets an eave and a hip, a side pushed far gets a gable, a side pushed a little a half hip.
# Rings are only laid where the offset changes shape (a wing closes), so a plain house costs about two triangles per corner.
import numpy as np, math, shapely, mapbox_earcut as earcut
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
BIG = 60.
def polys_of(g, amin=1e-3):
    if g is None or g.is_empty: return []
    if g.geom_type == 'Polygon': return [g] if g.area > amin else []
    return [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon' and x.area > amin]
def tess(poly):
    rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(i.coords)[:-1] for i in poly.interiors]
    v = np.vstack(rings); e = np.cumsum([len(r) for r in rings]).astype(np.uint32); return v, earcut.triangulate_float64(v, e)
def quad(a, b, o, e, ma=0., mb=0.):
    d = (b - a) / (np.hypot(*(b - a)) + 1e-12); a = a - d * ma; b = b + d * mb; return Polygon([a, b, b + o * e, a + o * e])
def plan(q, kinds, ov, push):
    """q: ccw ring (n,2). kinds[i] for the side from q[i] to q[i+1]: 'e' eave, 'g' pushed. push[i]: how far. Returns C, ext."""
    n = len(q); p = Polygon(q); add = []; cut = []; conv = []
    for i in range(n):
        a, b, c = q[i - 1], q[i], q[(i + 1) % n]; conv.append(((b - a)[0] * (c - b)[1] - (b - a)[1] * (c - b)[0]) > 1e-9)
    for i in range(n):
        a, b = q[i], q[(i + 1) % n]; L = np.hypot(*(b - a))
        if L < 1e-6: continue
        d = (b - a) / L; o = np.array([d[1], -d[0]])
        if kinds[i] != 'e' and ov > 0: cut.append(quad(a + o * 1e-4, b + o * 1e-4, o, ov + .3, 1. if conv[i] else 0., 1. if conv[(i + 1) % n] else 0.))
    C = p.buffer(ov, join_style=2, mitre_limit=2.5) if ov > 0 else p
    if cut: C = C.difference(unary_union(cut))
    C = unary_union([C, p]).buffer(0)
    for i in range(n):
        a, b = q[i], q[(i + 1) % n]; L = np.hypot(*(b - a))
        if L < 1e-6 or kinds[i] == 'e' or push[i] <= 0: continue
        d = (b - a) / L; o = np.array([d[1], -d[0]]); j = (i + 1) % n; e = push[i]
        ma = ov + .02 if kinds[i - 1] == 'e' and conv[i] else 0.; mb = ov + .02 if kinds[j] == 'e' and conv[j] else 0.
        add.append(quad(a - o * .01, b - o * .01, o, e + .01, ma, mb))
        if kinds[j] != 'e' and conv[j] and push[j] > 0: # two pushed sides meet: fill the corner between them
            c = q[(j + 1) % n]; d2 = (c - b) / (np.hypot(*(c - b)) + 1e-12); o2 = np.array([d2[1], -d2[0]]); add.append(Polygon([b, b + o * e, b + o * e + o2 * push[j], b + o2 * push[j]]).buffer(0))
    ext = unary_union([C] + add).buffer(0) if add else C
    if ext.geom_type != 'Polygon': ext = max(polys_of(ext), key=lambda g: g.area, default=C)
    return C, ext
class Roof:
    def __init__(s, C, ext, f, forced=(), cap=None, step=.6, eps=.04):
        s.C = C; s.ext = ext; s.f = f; s.ok = True
        D = lambda x: ext.buffer(-x, join_style=2, mitre_limit=3.) if x > 0 else ext
        R = lambda x: D(x).intersection(C)
        hi = cap if cap is not None else BIG
        if R(hi).area > .02: m = hi; capped = True
        else:
            lo = 0.
            for _ in range(11):
                md = (lo + hi) / 2
                if R(md).area > .02: lo = md
                else: hi = md
            m = lo; capped = False
        s.m = m; top = m if capped else max(m - eps, m * .9)
        lv = [0.]
        if m > 1.2: # where a wing closes the outline of the offset drops at once
            xs = np.arange(0, top, step); Ls = [R(x).length for x in xs]; prev = None
            for i in range(len(xs) - 1):
                drop = Ls[i] - Ls[i + 1]
                if prev is not None and drop > 1.8 * max(prev, 0) + 2.2 or prev is None and drop > 22 * step + 3:
                    a, b_ = xs[i], xs[i + 1]; La = Ls[i]; pr = max(prev or 0, 0)
                    for _ in range(5):
                        md = (a + b_) / 2
                        if La - R(md).length > pr * (md - xs[i]) / step * 1.8 + 2.2: b_ = md
                        else: a = md
                    if a > lv[-1] + .12: lv.append(a)
                    prev = None
                else: prev = drop
        for x in forced:
            if .05 < x < top - .05: lv.append(x)
        lv = sorted(set(lv)); lv = [x for i, x in enumerate(lv) if i == 0 or x - lv[i - 1] > .05]
        if top > lv[-1] + .02: lv.append(top)
        s.lv = lv; s.D = [D(x) for x in lv]
        for i in range(1, len(s.D)): s.D[i] = s.D[i].intersection(s.D[i - 1]) # a mitre may stand out beyond the ring before it: rings are kept inside one another, so no two pieces of roof overlap
        s.B = [d.boundary for d in s.D]; s.R = [d.intersection(C) for d in s.D]; s.capped = capped
    def depth(s, P):
        P = np.asarray(P, float).reshape(-1, 2); pts = shapely.points(P); n = len(s.lv); din = np.array([shapely.distance(pts, d) for d in s.D]); db = np.array([shapely.distance(pts, b_) for b_ in s.B])
        k = np.zeros(len(P), int)
        for i in range(1, n): k = np.where(din[i] < 2e-5, i, k)
        out = np.zeros(len(P)); ar = np.arange(len(P))
        for i in range(len(P)):
            j = k[i]
            if j == n - 1: out[i] = s.lv[j]
            else:
                dA = db[j, i]; dB = din[j + 1, i]; out[i] = s.lv[j] + (s.lv[j + 1] - s.lv[j]) * (dA / (dA + dB) if dA + dB > 1e-9 else 0.)
        out[din[0] > 2e-5] = 0.; return out
    def mesh(s):
        """list of (xy (n,2), height above the roof's zero (n,), triangles)"""
        out = []; n = len(s.lv)
        for k in range(n - 1):
            band = s.R[k].difference(s.R[k + 1]) if not s.R[k + 1].is_empty else s.R[k]
            for g in polys_of(band, 4e-3):
                v, ix = tess(g)
                if len(ix): out.append((v, s.f(s.depth(v)), ix))
        for g in polys_of(s.R[-1], 1e-4):
            v, ix = tess(g)
            if len(ix): out.append((v, np.full(len(v), float(s.f(np.array([s.lv[-1]]))[0])), ix))
        return out
    def profile(s, a, b):
        """break points along the wall from a to b: (t, height)"""
        seg = LineString([a, b]); L = seg.length; ts = [0., 1.]
        for bd in s.B[1:]:
            I = seg.intersection(bd)
            if I.is_empty: continue
            for g in (I.geoms if hasattr(I, 'geoms') else [I]):
                for c in np.asarray(g.coords): ts.append(float(np.hypot(*(c - a)) / L))
        ts = sorted(ts); ts = [t for i, t in enumerate(ts) if i == 0 or t - ts[i - 1] > .02 / max(L, .02)]
        if ts[-1] < 1: ts[-1] = 1.
        P = np.array([a + (b - a) * t for t in ts]); return list(zip(ts, s.f(s.depth(P))))
    def top(s): return [g for g in polys_of(s.R[-1], 1e-4)]
def pw(breaks):
    """piecewise linear height over depth: breaks [(d, z), ...], flat after the last"""
    d = np.array([b[0] for b in breaks], float); z = np.array([b[1] for b in breaks], float); return lambda x: np.interp(np.asarray(x, float), d, z)
def area_of(meshes):
    A = 0.
    for v, h, ix in meshes:
        t = v[np.asarray(ix).reshape(-1, 3)]; e = t[:, 1] - t[:, 0]; g = t[:, 2] - t[:, 0]; A += float(np.abs(e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]).sum() / 2)
    return A
if __name__ == '__main__': # a picture of a few outlines, to look at
    import cv2
    shapes = [([(0, 0), (12, 0), (12, 8), (0, 8)], 'egeg'), ([(0, 0), (12, 0), (12, 8), (0, 8)], 'eeee'), ([(0, 0), (16, 0), (16, 7), (8, 7), (8, 14), (0, 14)], 'eegeeg'), ([(0, 0), (20, 0), (20, 6), (13, 6), (13, 16), (7, 16), (7, 6), (0, 6)], 'egeegeeg'), ([(0, 0), (12, 0), (12, 8), (0, 8)], 'eheh')]
    im = np.zeros((300, 1500, 3), np.uint8)
    for i, (sh, kd) in enumerate(shapes):
        q = np.array(sh, float); kinds = ['e' if c == 'e' else 'g' for c in kd]; push = [BIG if c == 'g' else 2.2 if c == 'h' else 0 for c in kd]; C, ext = plan(q, kinds, .35, push); r = Roof(C, ext, pw([(0, 0), (30, 30)])); M = r.mesh(); print(kd, 'levels', [round(x, 2) for x in r.lv], 'tris', sum(len(m[2]) // 3 for m in M), 'area', round(area_of(M), 2), round(C.area, 2), [(round(t, 2), round(float(h), 2)) for t, h in r.profile(q[1], q[2])])
        for v, h, ix in M:
            for t in np.asarray(ix).reshape(-1, 3):
                P3 = np.c_[v[t], h[t]]; nrm = np.cross(P3[1] - P3[0], P3[2] - P3[0]); nrm = nrm / (np.linalg.norm(nrm) + 1e-9); nrm *= np.sign(nrm[2]) or 1; sh_ = max(0, nrm @ np.array([.5, .4, .76])); cv2.fillConvexPoly(im, (np.c_[v[t][:, 0] * 12 + 30 + i * 290, 250 - v[t][:, 1] * 12]).astype(np.int32), (int(60 + 190 * sh_),) * 3, cv2.LINE_AA)
    cv2.imwrite('/tmp/roofs.png', im)
