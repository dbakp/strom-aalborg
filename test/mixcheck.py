# called by test/mix.mjs: measures raw float renders and draws spectrograms.
import sys, json, os, numpy as np
from scipy import signal
# share of each band in the whole, dB, for finished modern electronic music: a rule of thumb (a slope a little steeper than pink noise, with strong sub and bass), not taken from any one record
BANDS = [('sub', 20, 60, -5.5), ('bass', 60, 250, -3), ('lowmid', 250, 500, -9.5), ('mid', 500, 2000, -10), ('pres', 2000, 6000, -14), ('air', 6000, 16000, -18)]
def kw(x, sr):
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196; K = np.tan(np.pi * f0 / sr); Vh = 10 ** (G / 20); Vb = Vh ** 0.4996667741545416; a0 = 1 + K / Q + K * K
    y = signal.lfilter([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x, axis=0)
    f0, Q = 38.13547087602444, 0.5003270373238773; K = np.tan(np.pi * f0 / sr); a0 = 1 + K / Q + K * K; return signal.lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], y, axis=0)
def lufs(x, sr):
    y = kw(x, sr); c = np.concatenate([[0], np.cumsum((y ** 2).sum(axis=1))]); f = lambda w, h: (lambda i, n: (c[i + n] - c[i]) / n)(np.arange(0, len(y) - int(w * sr), int(h * sr)), int(w * sr)); L = lambda p: -0.691 + 10 * np.log10(p + 1e-12)
    p = f(.4, .1); g = p[L(p) > -70]; g = g[L(g) > L(g.mean()) - 10]; s = L(f(3, .5)); s = s[s > -70]; s = s[s > L(np.mean(10 ** ((s + .691) / 10))) - 20]; return L(g.mean()), np.percentile(s, 95) - np.percentile(s, 10)
def bp(x, sr, a, b): return signal.sosfilt(signal.butter(4, [a, min(b, sr * .49)], 'bp', fs=sr, output='sos'), x, axis=0)
def onset(m, sr, a, b, h=256):
    f, t, Z = signal.stft(m, sr, nperseg=1024, noverlap=1024 - h); S = np.log1p(200 * np.abs(Z[(f >= a) & (f < b)])); o = np.maximum(0, np.diff(S, axis=1)).mean(axis=0); return o, sr / h
def tempo(on, fr):
    o = on - on.mean(); n = min(len(o), int(80 * fr)); ac = np.correlate(o[:n], o[:n], 'full')[n - 1:]; ax = np.arange(len(ac)); best = max((sum(np.interp(60 / b * fr * k, ax, ac) for k in (1, 2, 4, 8)), b) for b in np.arange(70, 180, .25)); return best[1]
rows, bad = [], 0
for p in sys.argv[1:]:
    j = json.load(open(p + '.json')); sr = j['sr']; x = np.fromfile(p + '.f32', dtype='<f4').reshape(-1, 2).astype(float); m = x.mean(axis=1); r = {'n': j['name'], 'tag': j['tag'], 'nom': j['bpm'], 'vo': j['voices'], 'vm': j['mean'], 'cpu': j['cpu']}
    r['I'], r['LRA'] = lufs(x, sr); r['tp'] = 20 * np.log10(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max()); r['crest'] = 20 * np.log10(np.abs(x).max() / np.sqrt((x ** 2).mean())); r['clip'] = 100 * np.mean(np.abs(x) >= .999); f, P = signal.welch(x, sr, nperseg=16384, axis=0); P = P.sum(axis=1); tot = P[(f > 20) & (f < 16000)].sum(); r['b'] = [10 * np.log10(P[(f >= a) & (f < b)].sum() / tot) for _, a, b, _ in BANDS]
    # width: side against mid, dB, per band; correlation under 120 Hz
    lo = signal.sosfilt(signal.butter(6, 100, 'lp', fs=sr, output='sos'), x, axis=0); r['lc'] = np.corrcoef(lo.T)[0, 1]; w = []
    for _, a, b, _ in BANDS[1:]: y = bp(x, sr, max(a, 120), b); w.append(20 * np.log10(np.std(y[:, 0] - y[:, 1]) / np.std(y[:, 0] + y[:, 1])))
    r['w'] = w; r['corr'] = np.corrcoef(x.T)[0, 1]
    # what a small speaker keeps: loudness without everything under 200 Hz; and how full the middle is (spectral flatness 250 Hz to 5 kHz: thin single tones score low)
    r['ph'] = lufs(signal.sosfilt(signal.butter(4, 200, 'hp', fs=sr, output='sos'), x, axis=0), sr)[0] - r['I']; ff, tt, Z = signal.stft(m, sr, nperseg=4096); A = np.abs(Z[(ff > 250) & (ff < 5000)]) ** 2 + 1e-12; en = A.mean(axis=0); q = en > np.percentile(en, 30); r['flat'] = 10 * np.log10(np.median(np.exp(np.log(A[:, q]).mean(axis=0)) / A[:, q].mean(axis=0)))
    on, fr = onset(m, sr, 30, 14000); b = tempo(on, fr); r['bpm'] = min((b * k for k in (.5, .75, 1, 4 / 3, 1.5, 2)), key=lambda v: abs(v - j['bpm'])); r['tok'] = abs(r['bpm'] - j['bpm']) < 1.2
    # transients: how far the strongest onsets stand out of the median, in the kick's band and in the snare's
    for k, a, c in (('kick', 35, 110), ('snare', 1500, 6000)): y = np.abs(bp(m, sr, a, c)); e = signal.sosfilt(signal.butter(2, 60, 'lp', fs=sr, output='sos'), y)[::64]; n = int(sr / 64 * 60 / j['bpm'] * 4); e = e[:len(e) // n * n].reshape(-1, n); r[k] = np.median(20 * np.log10(e.max(axis=1) / (np.percentile(e, 25, axis=1) + 1e-5)))
    # clicks: a sample that jumps out of what its surroundings explain, against the local level above 5 kHz; seams are where the chunks are glued, joins are where sections meet
    d = np.abs(signal.sosfilt(signal.butter(4, 9000, 'hp', fs=sr, output='sos'), m)); en = np.sqrt(signal.sosfilt(signal.butter(1, 60, 'lp', fs=sr, output='sos'), d ** 2).clip(0)) + .004; q = d / en; near = lambda P: max([q[max(0, int(i) - 24):int(i) + 24].max() for i in P if 50 < i < len(q) - 50] or [0]); r['ck'] = near(j['seams']); r['rnd'] = near(np.random.RandomState(1).randint(1000, len(q) - 1000, len(j['seams'])))
    # shape: short-term loudness of the loudest and the quietest section, and how far the brightness climbs in the bars before a drop
    y = kw(x, sr); ma = j['marks'] + [[len(x) / sr, '']]; sec = [(n, -0.691 + 10 * np.log10((y[int(a * sr):int(c[0] * sr)] ** 2).sum(axis=1).mean() + 1e-12)) for (a, n), c in zip(ma, ma[1:]) if c[0] - a > 3]; v = [s[1] for s in sec]; r['span'] = max(v) - min(v); r['sec'] = sec
    rows.append(r)
    if os.environ.get('PNG') == '1':
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        s0, n = 0, min(len(m), 60 * sr); fg, ax = plt.subplots(2, 1, figsize=(15, 7), height_ratios=[4, 1], sharex=True); f, t, Z = signal.stft(m[:n], sr, nperseg=4096, noverlap=4096 - 1024); ax[0].pcolormesh(t, f, 20 * np.log10(np.abs(Z) + 1e-6), vmin=-90, vmax=-15, cmap='magma', shading='nearest', rasterized=True); ax[0].set_yscale('log'); ax[0].set_ylim(25, 18000); ax[0].set_title(f"{j['tag']}: {j['name']}, {j['bpm']} bpm")
        e = np.abs(x[:n]).max(axis=1); e = e[:len(e) // 441 * 441].reshape(-1, 441); ax[1].fill_between(np.arange(len(e)) * 441 / sr, -e.max(axis=1), e.max(axis=1), lw=0); [(ax[0].axvline(a, c='c', lw=.7), ax[0].text(a + .2, 13000, k, c='c')) for a, k in j['marks'] if a < 60]; fg.tight_layout(); fg.savefig(p + '.png', dpi=75); plt.close(fg)
print('piece         LUFS  LRA    TP crest clip%  bpm(nominal)   kick snare  span  corr <100Hz  phone  flat  seam(rnd)  voices max/mean  cpu%')
for r in rows:
    ok = r['tag'] == 'old' or (r['clip'] == 0 and r['tp'] < -1 and abs(r['I'] + 14) < 1.6 and r['lc'] > .97 and r['tok'] and r['ck'] < max(7, r['rnd'] * 1.25) and r['vo'] <= 40); bad += not ok
    print(f"{r['tag']} {r['n']:9s} {r['I']:5.1f} {r['LRA']:4.1f} {r['tp']:5.2f} {r['crest']:5.1f} {r['clip']:5.2f}  {r['bpm']:6.2f}({r['nom']}) {r['kick']:6.1f} {r['snare']:5.1f} {r['span']:5.1f} {r['corr']:5.2f} {r['lc']:6.3f} {r['ph']:6.1f} {r['flat']:5.1f} {r['ck']:5.1f} ({r['rnd']:4.1f}) {r['vo']:6d} {r['vm']:5.1f} {r['cpu']:8.1f}{'' if ok else '   FAIL'}")
print('\nshare of each band, dB (target), and width of each band, side against mid, dB\n' + ' ' * 14 + ''.join(f"{b[0]:>7}" for b in BANDS) + '   |' + ''.join(f"{b[0]:>7}" for b in BANDS[1:])); print('target        ' + ''.join(f"{b[3]:7.1f}" for b in BANDS))
for r in rows: print(f"{r['tag']} {r['n']:9s} " + ''.join(f'{v:7.1f}' for v in r['b']) + '   |' + ''.join(f'{v:7.1f}' for v in r['w']))
if os.environ.get('SECT'): [print(r['tag'], r['n'], ' '.join(f'{n}:{v:.1f}' for n, v in r['sec'])) for r in rows]
print('failed checks', bad); sys.exit(1 if bad else 0)
