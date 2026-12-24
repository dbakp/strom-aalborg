# python3 test/music.py [dir] [name ...]: measures the renders of test/music.mjs and prints one table.
# Loudness after BS.1770 (K weighting, gated), loudness range, true peak (4x oversampled), crest, DC, octave balance against a
# reference curve for modern electronic music, stereo correlation (whole band and below 120 Hz), clicks, tempo from the onsets,
# repetition of 16 bar blocks, and from the note lists: notes in key, bass and tune on chord tones on strong beats.
import sys, json, wave, numpy as np
from scipy import signal
D = sys.argv[1] if len(sys.argv) > 1 else 'shots/music'
NAMES = sys.argv[2:] or ['garage', 'havn', 'bro', 'gammelby', 'bakker', 'dag', 'nat', 'jagt', 'maal']
SCALES = dict(minor=[0, 2, 3, 5, 7, 8, 10], dorian=[0, 2, 3, 5, 7, 9, 10], phrygian=[0, 1, 3, 5, 7, 8, 10], major=[0, 2, 4, 5, 7, 9, 11])
# level of each octave relative to the loudest one, dB: what finished electronic tracks tend to look like (wide tolerance)
REF = {31: -8, 63: 0, 125: -3, 250: -7, 500: -9, 1000: -11, 2000: -13, 4000: -15, 8000: -18, 16000: -25}

def read(f):
    w = wave.open(f); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').reshape(-1, 2).astype(np.float64) / 32768; return sr, x

def kweight(x, sr):
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196; K = np.tan(np.pi * f0 / sr); Vh = 10 ** (G / 20); Vb = Vh ** 0.4996667741545416; a0 = 1 + K / Q + K * K
    b = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]; a = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]; y = signal.lfilter(b, a, x, axis=0)
    f0, Q = 38.13547087602444, 0.5003270373238773; K = np.tan(np.pi * f0 / sr); a0 = 1 + K / Q + K * K
    return signal.lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], y, axis=0)

def blocks(y, sr, win, hop):
    n = int(win * sr); h = int(hop * sr); c = np.concatenate([[0], np.cumsum((y ** 2).sum(axis=1))]); i = np.arange(0, len(y) - n, h); return (c[i + n] - c[i]) / n

def lufs(x, sr):
    y = kweight(x, sr); p = blocks(y, sr, 0.4, 0.1); l = -0.691 + 10 * np.log10(p + 1e-12); g = p[l > -70]; rel = -0.691 + 10 * np.log10(g.mean()) - 10; g = p[(l > -70) & (l > rel)]; I = -0.691 + 10 * np.log10(g.mean())
    s = blocks(y, sr, 3, 1); sl = -0.691 + 10 * np.log10(s + 1e-12); sl = sl[sl > -70]; sl = sl[sl > (10 * np.log10(np.mean(10 ** (sl / 10))) - 20)]; lra = np.percentile(sl, 95) - np.percentile(sl, 10)
    return I, lra, l.max()

def octaves(x, sr):
    m = x.mean(axis=1); f, P = signal.welch(m, sr, nperseg=16384); o = {}
    for c in REF: o[c] = 10 * np.log10(P[(f >= c / 2 ** .5) & (f < c * 2 ** .5)].sum() + 1e-20)
    top = max(o.values()); return {c: o[c] - top for c in o}

def tempo(x, sr, bpm):
    m = x.mean(axis=1); h = 512; f, t, Z = signal.stft(m, sr, nperseg=1024, noverlap=1024 - h); S = np.log1p(50 * np.abs(Z)); on = np.maximum(0, np.diff(S, axis=1)).sum(axis=0); on -= on.mean(); fr = sr / h
    ac = np.correlate(on[:int(60 * fr)], on[:int(60 * fr)], 'full')[int(60 * fr) - 1:]; best, bv = 0, -1
    for b in np.arange(70, 190, 0.25):
        lag = 60 / b * fr; v = sum(np.interp(lag * k, np.arange(len(ac)), ac) for k in (1, 2, 4));
        if v > bv: best, bv = b, v
    # regularity: how much of the onset energy sits on the sixteenth grid of the nominal tempo
    st = 15 / bpm * fr; ph = (np.arange(len(on)) % st) / st; w = np.maximum(on, 0); grid = w[(ph < 0.12) | (ph > 0.88)].sum() / (w.sum() + 1e-9)
    return best, grid

def repeat(x, sr, bpm, bars=16):
    n = int(bars * 240 / bpm * sr); m = x.mean(axis=1); k = len(m) // n; fp = []
    for i in range(k):
        f, t, Z = signal.stft(m[i * n:(i + 1) * n], sr, nperseg=4096, noverlap=0); fp.append(np.log1p(100 * np.abs(Z[:400])).ravel())
    run, best, sims = 1, 1, []
    for i in range(1, k):
        c = np.corrcoef(fp[i], fp[i - 1])[0, 1]; sims.append(c); run = run + 1 if c > 0.97 else 1; best = max(best, run)
    return best, max(sims) if sims else 0

def harmony(j):
    sc = SCALES[j['scale']]; semi = lambda d: sc[d % 7] + 12 * (d // 7); tot = out = 0; bs = bok = ms = mok = 0
    for t, ins, m, ln, who, bar, step, sec, ch, key in j['notes']:
        pcs = {(key + s) % 12 for s in sc}; tot += 1; out += (m % 12) not in pcs
        d = int(ch[0]); tones = [0, 3, 4] if '+s' in ch else [0, 2, 4]
        if '+7' in ch or '+9' in ch: tones.append(6)
        if '+9' in ch or '+a' in ch: tones.append(8)
        cp = {(key + semi(d + q)) % 12 for q in tones}
        if '/' in ch: cp.add((key + semi(int(ch.split('/')[1]))) % 12)
        if who == 'B' and step % 4 == 0: bs += 1; bok += (m % 12) in cp
        if who == 'M' and step % 8 == 0: ms += 1; mok += (m % 12) in cp
    return tot, out, 100 * bok / max(1, bs), 100 * mok / max(1, ms)

rows = []
for n in NAMES:
    sr, x = read(f'{D}/{n}.wav'); j = json.load(open(f'{D}/{n}.json')); I, lra, mom = lufs(x, sr)
    tp = 20 * np.log10(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max()); pk = 20 * np.log10(np.abs(x).max()); rms = 20 * np.log10(np.sqrt((x ** 2).mean())); dc = np.abs(x.mean(axis=0)).max()
    o = octaves(x, sr); corr = np.corrcoef(x[:, 0], x[:, 1])[0, 1]; sos = signal.butter(4, 120, 'lp', fs=sr, output='sos'); lo = signal.sosfilt(sos, x, axis=0); lc = np.corrcoef(lo[:, 0], lo[:, 1])[0, 1]; hi = signal.sosfilt(signal.butter(4, 400, 'hp', fs=sr, output='sos'), x, axis=0); hc = np.corrcoef(hi[:, 0], hi[:, 1])[0, 1]
    # clicks: a jump between two samples that the samples around it do not explain (second difference), against the local level
    d2 = np.abs(np.diff(x.mean(axis=1), 2)); env = np.sqrt(signal.lfilter([0.002], [1, -0.998], x.mean(axis=1)[2:] ** 2)) + 0.02; clk = (d2 / env).max(); jump = np.abs(np.diff(x, axis=0)).max()
    bpm, grid = tempo(x, sr, j['bpm']); run, sim = repeat(x, sr, j['bpm']); tot, outk, bass, mel = harmony(j)
    rows.append((n, I, lra, mom, tp, pk - rms, dc, o, corr, lc, clk, jump, bpm, j['bpm'], grid, run, sim, tot, outk, bass, mel, len(x) / sr, hc))
print('track      LUFS  LRA  maxM   dBTP crest      DC  corr lo-corr hi-corr click  jump  bpm(nom) grid  rep16 sim   notes out bass% tune%  sec')
for r in rows: print(f'{r[0]:9s} {r[1]:5.1f} {r[2]:4.1f} {r[3]:5.1f} {r[4]:6.2f} {r[5]:5.1f} {r[6]:7.5f} {r[8]:5.2f} {r[9]:6.3f} {r[22]:6.2f}  {r[10]:5.1f} {r[11]:5.2f} {r[12]:6.2f}({r[13]}) {r[14]:4.2f} {r[15]:4d} {r[16]:5.3f} {r[17]:6d} {r[18]:3d} {r[19]:5.1f} {r[20]:5.1f} {r[21]:4.0f}')
print('\noctave balance, dB below the loudest octave (reference in the first row; within 6 dB is fine)')
print('           ' + ''.join(f'{c:>7}' for c in REF)); print('reference  ' + ''.join(f'{v:7.1f}' for v in REF.values()))
for r in rows: print(f'{r[0]:9s}  ' + ''.join(f'{r[7][c]:7.1f}' for c in REF))
