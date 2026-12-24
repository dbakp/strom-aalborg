// Progress kept outside the browser, per person, where the page is allowed to (Claude's db). Without it the game saves in this browser only.
// Rules kept here: never write before a read has answered, one write at a time, only on change.
let doc = null, opened = null, known = false, busy = false, want = null, sent = '', state = 'local', tell = () => { }, timer = 0, tries = 0;
const set = s => { if (s !== state) { state = s; tell(s); } };
async function open() {
  return opened ??= (async () => { try { const C = window.claude; if (!C?.use) return null; const [db, user] = await Promise.all([C.use('db'), C.use('user')]); if (!db || !user) return null; const id = await user.id(); if (!id) return null; return doc = db.doc('data/users/' + id + '/strom'); } catch { return null; } })();
}
async function read() { const d = await open(); if (!d) return undefined; try { const s = await d.get(); if (!s.exists && s.metadata?.fromCache) return undefined; known = true; set('cloud'); if (!s.exists) return null; const v = s.data(); return v && typeof v.s === 'string' ? JSON.parse(v.s) : null; } catch { return undefined; } }
async function flush() { if (busy || !known || !doc || want === null || want === sent) return; busy = true; const s = want; try { await doc.set({ t: Date.now(), s }); sent = s; set('cloud'); tries = 0; } catch { set('local'); if (++tries < 6) setTimeout(flush, 15000); } busy = false; if (want !== s) flush(); }
export const cloud = {
  get state() { return state; }, on(f) { tell = f; }, has: () => !!window.claude?.use,
  // undefined: not known (no cloud, or it did not answer). null: nothing stored. Otherwise the stored game.
  async load() { let v = await read(); for (let i = 0; v === undefined && doc && i < 3; i++) { await new Promise(r => setTimeout(r, 8000)); v = await read(); } return v; },
  push(S, now) { want = JSON.stringify(S); clearTimeout(timer); if (now) return flush(); timer = setTimeout(flush, 4000); },
};
addEventListener('pagehide', () => { clearTimeout(timer); flush(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); flush(); } });
