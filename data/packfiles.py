# The files of assets/w gathered into fewer (a host takes only so many). Run last by data/wide.sh.
# python3 data/packfiles.py pack     several parts (a tile <i>_<j>, its full houses <i>_<j>n, a piece of the middle cXY or dXY) go into one file pNNN.png, their bytes end to end;
#                                    assets/w/base.png says where each is: pk = {part: [file, offset, length]}. A part that is not named there is a file of its own, as before
# python3 data/packfiles.py unpack   back to one file a part (the other build scripts read and write those)
# Which parts share a file: those that are wanted at the same places, so that hardly more is fetched than before. No file grows past CAP
import json, os, re, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pngunwrap, pngwrap

W = os.path.dirname(os.path.abspath(__file__)) + '/../assets/w'
FILES, CAP = 236, 880_000                       # files in assets/w at most; bytes of one file at most
GX, GZ, TS = -2340, -2016, 792                  # js/tiles.js
START = (-330.5, 627.4)                         # where the free drive begins (js/roam.js spawn)
# how far js/tiles.js asks for a tile and for its full houses: phone, desktop
REACH = ((1410, 350), (2360, 610))
PART = re.compile(r'(-?\d+_-?\d+n?|[cd]\d\d)\.png$')

def split(raw):
    n = struct.unpack('<I', raw[:4])[0]
    return json.loads(raw[4:4 + n]), raw[4 + n:]

def join(meta, arrays):
    j = json.dumps(meta, separators=(',', ':'), ensure_ascii=False).encode()
    return struct.pack('<I', len(j)) + j + arrays

def base():
    return split(pngunwrap.unwrap(W + '/base.png'))

def unpack():
    meta, arrays = base()
    pk = meta.pop('pk', None)
    if pk is None:
        return
    held = {}
    for part, (f, o, n) in pk.items():
        if f not in held:
            held[f] = pngunwrap.unwrap(f'{W}/{f}.png')
        pngwrap.wrap(held[f][o:o + n], f'{W}/{part}.png')
    for f in held:
        os.remove(f'{W}/{f}.png')
    pngwrap.wrap(join(meta, arrays), W + '/base.png')
    print('unpacked', len(pk), 'parts out of', len(held), 'files')

def places(meta, arrays):
    'points on the streets of the whole area, where a player may be'
    o, A = 0, {}
    for a in meta['arrays']:
        A[a['k']] = (a, arrays[o:o + a['n']])
        o += a['n']
    def numbers(k):                             # data/pack.py, undone
        a, b = A[k]
        u = np.frombuffer(b, np.uint8).astype(np.int64)
        m = len(u) // (4 if a['t'] == 'd32' else 2)
        v = sum(u[i * m:(i + 1) * m] << (8 * i) for i in range(len(u) // m))
        if a['t'][0] == 'd':
            bits = 32 if a['t'] == 'd32' else 16
            v = (np.cumsum(v) + (1 << (bits - 1))) % (1 << bits) - (1 << (bits - 1))
        else:
            v = (v + 32768) % 65536 - 32768
        return v / 10
    P = np.stack([numbers('nx'), numbers('nz')], 1)
    return P[::max(1, len(P) // 900)]

def pack():
    unpack()
    meta, arrays = base()
    names = sorted(f[:-4] for f in os.listdir(W) if PART.match(f))
    size = np.array([os.path.getsize(f'{W}/{k}.png') for k in names], float)
    raw = {k: pngunwrap.unwrap(f'{W}/{k}.png') for k in names}
    others = len([f for f in os.listdir(W) if not PART.match(f)])

    # need[part, place]: is the part fetched by a player there
    P = places(meta, arrays)
    S = np.array([START])
    pts = np.concatenate([P, S])
    weight = np.concatenate([np.full(len(P), 1 / len(P)), [1.0]])   # the start counts as much as all other places together
    def near_box(b):                            # distance from every place to a box x0, z0, x1, z1
        dx = np.maximum(np.maximum(b[0] - pts[:, 0], 0), pts[:, 0] - b[2])
        dz = np.maximum(np.maximum(b[1] - pts[:, 1], 0), pts[:, 1] - b[3])
        return np.hypot(dx, dz)
    need = np.zeros((len(names), len(pts) * len(REACH)), np.float32)
    kind = []
    for r, k in enumerate(names):
        if k[0] == 'd':                         # all of these come back together when the free drive is left
            need[r] = 1
            kind.append('d')
            continue
        if k[0] == 'c':                         # by the box of its houses, on a phone (REACH[0]) only
            b = np.array([c['b'] for c in split(raw[k])[0]['cells']])
            need[r, :len(pts)] = near_box((b[:, 0].min(), b[:, 2].min(), b[:, 3].max(), b[:, 5].max())) < REACH[0][0]
            kind.append('c')
            continue
        i, j = map(int, k.rstrip('n').split('_'))
        d = near_box((GX + i * TS, GZ - (j + 1) * TS, GX + (i + 1) * TS, GZ - j * TS))
        need[r] = np.concatenate([d < reach[k[-1] == 'n'] for reach in REACH])
        kind.append('t')
    need *= np.sqrt(np.tile(weight, len(REACH))).astype(np.float32)

    # join, again and again, the two files whose joining costs the fewest bytes fetched for nothing
    G = [[r] for r in range(len(names))]
    total = size.copy()
    seen = need.copy()
    both = (seen @ seen.T).astype(float)        # weight of the places that need both
    alone = np.diag(both).copy()
    kinds = np.array(kind)
    alive = np.ones(len(names), bool)

    def costs(a):
        c = total * np.maximum(alone[a] - both[a], 0) + total[a] * np.maximum(alone - both[a], 0)
        c += 1e-9 * (total + total[a])          # among equals: the small ones first
        c[~alive | (kinds != kinds[a]) | (total + total[a] > CAP)] = np.inf
        c[a] = np.inf
        return c

    C = np.stack([costs(a) for a in range(len(names))])
    while alive.sum() + others > FILES:
        a, b = divmod(int(np.argmin(C)), len(names))
        assert np.isfinite(C[a, b]), 'cannot get down to FILES files within CAP'
        G[a] += G[b]
        total[a] += total[b]
        alive[b] = False
        seen[a] = np.maximum(seen[a], seen[b])
        both[a] = both[:, a] = seen @ seen[a]
        alone[a] = both[a, a]
        C[b, :] = C[:, b] = np.inf
        C[a, :] = C[:, a] = costs(a)

    pk, packs = {}, sorted(sorted(names[r] for r in G[a]) for a in range(len(names)) if alive[a] and len(G[a]) > 1)
    for n, parts in enumerate(packs):
        f, o = f'p{n:03d}', 0
        # the tiles first, then full houses
        parts.sort(key=lambda k: (k[-1] == 'n', k))
        for k in parts:
            pk[k] = [f, o, len(raw[k])]
            o += len(raw[k])
        pngwrap.wrap(b''.join(raw[k] for k in parts), f'{W}/{f}.png')
        for k in parts:
            os.remove(f'{W}/{k}.png')
    meta['pk'] = pk
    pngwrap.wrap(join(meta, arrays), W + '/base.png')
    left = os.listdir(W)
    print('packed', len(pk), 'parts into', len(packs), 'files;', len(left), 'files,', sum(os.path.getsize(f'{W}/{f}') for f in left), 'bytes, the largest',
          max(os.path.getsize(f'{W}/{f}') for f in left if f[0] == 'p'), 'of the packed ones')

if __name__ == '__main__':
    {'pack': pack, 'unpack': unpack}[sys.argv[1]]()
