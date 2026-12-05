// Jiggy: saving and resuming each puzzle. `store` is localStorage or a stand-in.
import { shuffled } from './geometry.js';

const KEY = (id) => 'jiggy:p:' + id;

// placed: pieces locked in their spot. tray: pieces waiting at the bottom, in order.
// loose: groups lying on the board, each { t: [dx, dy], m: [pieces] }, bottom to top.
export function freshState(pz) {
  return { placed: new Set(), tray: shuffled(pz.pieces.length, pz.id * 7919 + 17), loose: [] };
}

// Saved state is checked against the puzzle, so a bad or old save can't break a game.
export function loadState(store, pz) {
  let raw = null;
  try { raw = JSON.parse(store.getItem(KEY(pz.id)) || 'null'); } catch { raw = null; }
  const n = pz.pieces.length;
  if (!raw || raw.n !== n || !Array.isArray(raw.p) || !Array.isArray(raw.t)) return freshState(pz);
  const ok = (i) => Number.isInteger(i) && i >= 0 && i < n;
  const placed = new Set(raw.p.filter(ok));
  const seen = new Set(placed), loose = [];
  for (const g of Array.isArray(raw.l) ? raw.l : []) {
    if (!g || !Array.isArray(g.t) || !Array.isArray(g.m)) continue;
    const [dx, dy] = g.t;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
    const m = g.m.filter((i) => ok(i) && !seen.has(i));
    if (!m.length) continue;
    m.forEach((i) => seen.add(i));
    loose.push({ t: [dx, dy], m });
  }
  const tray = [];
  for (const i of raw.t) {
    if (ok(i) && !seen.has(i)) { tray.push(i); seen.add(i); }
  }
  // A piece that is nowhere in the save was on its way into its spot when an old
  // version of the game failed to record it (a sound error stopped it halfway).
  // A few such pieces go where they were going; a save missing many is damaged,
  // so those pieces go back to the tray instead.
  const missing = [];
  for (let i = 0; i < n; i++) if (!seen.has(i)) missing.push(i);
  if (missing.length <= Math.max(4, Math.round(n * 0.15))) missing.forEach((i) => placed.add(i));
  else tray.push(...missing);
  return { placed, tray, loose };
}

// Percent placed, for the puzzle list. A puzzle with pieces out but none placed
// counts as started (0.5), so it still shows under In progress.
export function percent(pz, st) {
  const pct = Math.round((st.placed.size / pz.pieces.length) * 100);
  return pct === 0 && st.loose && st.loose.length ? 0.5 : pct;
}

export function saveState(store, pz, st) {
  try {
    const l = (st.loose || []).map((g) => ({ t: [Math.round(g.t[0] * 10) / 10, Math.round(g.t[1] * 10) / 10], m: g.m }));
    store.setItem(KEY(pz.id), JSON.stringify({ n: pz.pieces.length, p: [...st.placed], t: st.tray, l }));
    const sum = summaries(store);
    sum[pz.id] = percent(pz, st);
    store.setItem('jiggy:sum', JSON.stringify(sum));
  } catch { /* storage full or blocked: play on without saving */ }
}

export function clearState(store, pz) {
  try {
    store.removeItem(KEY(pz.id));
    const sum = summaries(store);
    delete sum[pz.id];
    store.setItem('jiggy:sum', JSON.stringify(sum));
  } catch { /* ignore */ }
}

// Percent done for every puzzle that has been started: { id: 0..100 }.
export function summaries(store) {
  try { return JSON.parse(store.getItem('jiggy:sum') || '{}') || {}; } catch { return {}; }
}
