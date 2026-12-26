# A look from above at the whole playable area with the names of its districts, and how much street each has. Writes shots/wide-overlay.png
import json, math
try: import cairo
except ImportError: import cairocffi as cairo
D = '/'.join(__file__.split('/')[:-1]) or '.'; S = json.load(open(D + '/wide/streets.json')); M = json.load(open(D + '/wide/meta.json')); B = S['box']; W, H = 2000, 1540; m = 20; k = min((W - 2 * m) / (B[2] - B[0]), (H - 2 * m) / (B[3] - B[1])); X = lambda x: m + (x - B[0]) * k; Y = lambda z: m + (z - B[1]) * k
img = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); g = cairo.Context(img); g.set_source_rgb(.05, .07, .08); g.paint(); g.set_line_cap(cairo.LINE_CAP_ROUND); g.set_line_join(cairo.LINE_JOIN_ROUND)
pic = cairo.ImageSurface.create_from_png(D + '/../assets/w/map.png'); g.save(); g.translate(X(B[0] - 250), Y(B[1] - 250)); g.scale(8 * k, 8 * k); g.set_source_surface(pic, 0, 0); g.paint_with_alpha(.55); g.restore()
P = [(n, p, x, -y) for n, p, x, y in M['places'] if B[0] < x < B[2] and B[1] < -y < B[3]]; use = [q for q in P if q[1] in ('suburb', 'town', 'city', 'quarter')]; km = {}; box = {}
col = {}
for i, q in enumerate(use): h = i * .381966 % 1; col[q[0]] = [.55 + .4 * math.cos(6.283 * (h + o)) for o in (0, .33, .67)]
for a, b, kind, w, *r in S['e']:
    if kind > 3: continue
    mid = next((v for v in r if isinstance(v, list)), []); p = [S['n'][a], *[[mid[i], mid[i + 1]] for i in range(0, len(mid) - 1, 2)], S['n'][b]]; L = sum(math.dist(p[i], p[i + 1]) for i in range(len(p) - 1)); c = p[len(p) // 2]; q = min(use, key=lambda q: math.dist(c, q[2:])); km[q[0]] = km.get(q[0], 0) + L / 1000; b4 = box.setdefault(q[0], [1e9, 1e9, -1e9, -1e9])
    for x, z in p: b4[0] = min(b4[0], x); b4[1] = min(b4[1], z); b4[2] = max(b4[2], x); b4[3] = max(b4[3], z)
    g.set_source_rgb(*col[q[0]]); g.set_line_width([3.4, 2.4, 1.3, .8][kind]); g.move_to(X(p[0][0]), Y(p[0][1])); [g.line_to(X(x), Y(z)) for x, z in p[1:]]; g.stroke()
c = M['core']; g.set_source_rgb(1, .85, .2); g.set_line_width(3); g.rectangle(X(c[0]), Y(-c[3]), (c[2] - c[0]) * k, (c[3] - c[1]) * k); g.stroke(); g.set_source_rgb(1, 1, 1); g.rectangle(X(B[0]), Y(B[1]), (B[2] - B[0]) * k, (B[3] - B[1]) * k); g.stroke()
g.select_font_face('DejaVu Sans', 0, 1)
for n, p, x, z in P:
    s = 13 if p == 'neighbourhood' else 16 if p == 'quarter' else 21; g.set_font_size(s); e = g.text_extents(n); g.move_to(X(x) - e.width / 2, Y(z)); g.text_path(n); g.set_source_rgb(0, 0, 0); g.set_line_width(5); g.stroke_preserve(); g.set_source_rgb(1, 1, 1); g.fill()
g.set_font_size(17); g.move_to(30, H - 26); g.show_text(f'white: playable area {(B[2] - B[0]) / 1000:.1f} x {(B[3] - B[1]) / 1000:.1f} km, {sum(km.values()):.0f} km of streets for cars; yellow: the area until now ({(c[2] - c[0]) / 1000:.1f} x {(c[3] - c[1]) / 1000:.1f} km)'); img.write_to_png(D + '/../shots/wide-overlay.png')
for n, v in sorted(km.items(), key=lambda a: -a[1]): print(f'{n:22} {v:5.0f} km   x {box[n][0]:.0f}..{box[n][2]:.0f}  z {box[n][1]:.0f}..{box[n][3]:.0f}')
