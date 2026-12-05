// Jiggy: saving and resuming each puzzle. `store` is localStorage or a stand-in.
import { shuffled } from './geometry.js';

const KEY = (id) => 'jiggy:p:' + id;

export function freshState(pz) {
  return { placed: new Set(), tray: shuffled(pz.pieces.length, pz.id * 7919 + 17) };
}

// Saved state is checked against the puzzle, so a bad or old save can't break a game.
export function loadState(store, pz) {
  let raw = null;
  try { raw = JSON.parse(store.getItem(KEY(pz.id)) || 'null'); } catch { raw = null; }
  const n = pz.pieces.length;
  if (!raw || raw.n !== n || !Array.isArray(raw.p) || !Array.isArray(raw.t)) return freshState(pz);
  const placed = new Set(raw.p.filter((i) => Number.isInteger(i) && i >= 0 && i < n));
  const seen = new Set(), tray = [];
  for (const i of raw.t) {
    if (Number.isInteger(i) && i >= 0 && i < n && !placed.has(i) && !seen.has(i)) { tray.push(i); seen.add(i); }
  }
  for (let i = 0; i < n; i++) if (!placed.has(i) && !seen.has(i)) tray.push(i);
  return { placed, tray };
}

export function saveState(store, pz, st) {
  try {
    store.setItem(KEY(pz.id), JSON.stringify({ n: pz.pieces.length, p: [...st.placed], t: st.tray }));
    const sum = summaries(store);
    sum[pz.id] = Math.round((st.placed.size / pz.pieces.length) * 100);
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
