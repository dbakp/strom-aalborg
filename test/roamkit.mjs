// what the free drive tests share: a phone page in the city with the drawing loop stopped, real fingers, and frames on demand
import { createRequire } from 'module'; const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
export async function open(o = {}) {
  const w = o.w || 844, h = o.h || 390, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), cx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: o.touch !== false, isMobile: o.touch !== false, deviceScaleFactor: o.dpr || 1 }), p = await cx.newPage(), K = { b, cx, p, bad: 0, w, h }; p.setDefaultTimeout(280000);
  p.on('pageerror', e => { K.bad++; console.log('ERR', e.stack.slice(0, 700)); }); p.on('console', m => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 300)); });
  await p.goto(`http://localhost:${process.env.PORT || 8171}/index.html?still&lang=${o.lang || 'en'}&q=${o.q || process.env.Q || 'low'}`); await p.waitForFunction('window.__ready', null, { timeout: 280000 });
  await p.evaluate(o => { document.getElementById('who').hidden = true; document.getElementById('menu').inert = false; STROM.S.rh = 9; STROM.S.rl = o.li ?? 5; STROM.S.found = {}; if (!o.tilt) STROM.S.thumb = 'sides'; STROM.free(); }, { li: o.li, tilt: !!o.tilt }); await p.waitForFunction("STROM.state==='roam'", null, { timeout: 280000 }); await p.waitForTimeout(1500);
  const cdp = await cx.newCDPSession(p); K.touch = (t, pts) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: pts.map(([x, y, id = 0]) => ({ x, y, id })) });
  // n frames of a sixtieth without drawing; draw: the last one is drawn
  K.run = (s, draw) => p.evaluate(([n, d]) => { const S = STROM, v = S.g.view; S.g.view = () => { }; for (let i = 0; i < n; i++) S.frame(1 / 60); S.g.view = v; if (d) S.frame(1 / 60); }, [Math.round(s * 60), !!draw]);
  K.shot = async n => { await p.screenshot({ path: `shots/${n}.jpg`, type: 'jpeg', quality: 88, timeout: 240000 }); }; K.ev = (f, a) => p.evaluate(f, a);
  K.ok = (c, s) => { console.log((c ? 'ok   ' : 'FAIL ') + s); if (!c) K.bad++; }; K.end = async () => { await b.close(); console.log(K.bad ? `FAIL ${K.bad}` : 'PASS'); process.exit(K.bad ? 1 : 0); };
  return K;
}
