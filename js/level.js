// The small button that sets how the phone is held now as straight ahead. What it does itself is in input.centre() and tilt.js; here it explains itself once and answers when it is tapped.
const $ = s => document.getElementById(s), ls = { get(k) { try { return localStorage.getItem(k); } catch { return 1; } }, set(k) { try { localStorage.setItem(k, 1); } catch { } } };
export function level(tilt) {
  const b = $('bCentre'), h = $('lvh'), w = b?.querySelector('svg'), s = b?.querySelector('span'); if (!b || b.dataset.on) return; b.dataset.on = 1; let t = 0, ht = 0;
  const hush = () => { clearTimeout(ht); h.hidden = true; };
  // the first time it is on the screen: one sentence beside it
  const hint = () => { if (b.hidden || !b.getClientRects().length || ls.get('stromLevel')) return; ls.set('stromLevel'); h.hidden = false; clearTimeout(ht); ht = setTimeout(hush, 7000); }; new MutationObserver(hint).observe(b, { attributes: true, attributeFilter: ['hidden'] }); hint();
  h.addEventListener('click', hush);
  b.addEventListener('click', () => { hush(); ls.set('stromLevel'); const d = tilt()?.st?.deg || 0, a = Math.max(-60, Math.min(60, Math.abs(d) > 4 ? d * 1.6 : 26)); clearTimeout(t); w.style.setProperty('--a', a + 'deg'); b.classList.remove('set'); b.offsetWidth; b.classList.add('set'); s.textContent = 'Straight ahead set'; t = setTimeout(() => { b.classList.remove('set'); s.textContent = 'Reset tilt'; }, 1700); });
}
