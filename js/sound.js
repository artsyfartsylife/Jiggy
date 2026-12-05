// Sounds for a placed piece, played from real recordings of a grand piano
// (Salamander Grand Piano by Alexander Holm, CC BY 3.0), not synthesized.
// Modes: 'chime' (two deep piano notes), 'canon' (the next notes of
// Pachelbel's Canon in D on each placement, start to finish), or 'off'.

export const MODES = ['chime', 'canon', 'off'];
export const MODE_NAMES = { chime: 'Deep piano', canon: 'Canon in D', off: 'Sound off' };

// The recorded notes we keep, by MIDI number. Any other note is played from the
// nearest one, nudged at most a semitone and a half.
const SAMPLES = [39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78];

let ctx = null, out = null;
const buffers = new Map();
let loading = null;

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* ignore */ }
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 3;
  out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(comp).connect(ctx.destination);
  return ctx;
}

function decode(c, data) {
  return new Promise((resolve, reject) => {
    const p = c.decodeAudioData(data, resolve, reject);
    if (p && p.then) p.then(resolve, reject);
  });
}

function load() {
  if (loading) return loading;
  const c = audio();
  if (!c) return Promise.resolve();
  loading = Promise.allSettled(SAMPLES.map(async (m) => {
    const res = await fetch(`sounds/p${m}.mp3`);
    if (!res.ok) throw new Error('missing sound');
    buffers.set(m, await decode(c, await res.arrayBuffer()));
  }));
  return loading;
}

// Call from any touch so iOS lets sound play later. Also starts loading the notes.
export function unlock() {
  const c = audio();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  load();
}

function note(midi, at, vol, len, dest = out) {
  let best = null, gap = 99;
  for (const m of buffers.keys()) {
    if (Math.abs(m - midi) < gap) { gap = Math.abs(m - midi); best = m; }
  }
  if (best === null) return;
  const src = ctx.createBufferSource();
  src.buffer = buffers.get(best);
  src.playbackRate.value = Math.pow(2, (midi - best) / 12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  if (len) {
    // Let it ring, then fade out gently so notes never pile up.
    g.gain.setValueAtTime(vol, at + len);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len + 0.6);
  }
  src.connect(g).connect(dest);
  // A sound can only be told when to stop after it has been told when to start.
  src.start(at);
  if (len) src.stop(at + len + 0.7);
}

// Pachelbel's Canon in D. The ground bass moves one note per placement
// (D A B F# G D G A), and the melody above it follows the opening of the piece:
// the long notes, then the moving line, then the long notes again lower down.
const BASS = [38, 45, 47, 42, 43, 38, 43, 45];
const STEPS = [
  [78], [76], [74], [73], [71], [69], [71], [73],
  [74], [73], [71], [69], [67], [66], [67], [64],
  [62, 66], [69, 67], [66, 62], [66, 64], [62, 59], [62, 69], [67, 71], [69, 67],
  [66], [64], [62], [61], [59], [57], [59], [61],
  [62], [61], [59], [57], [55], [54], [55], [57],
];
export const CANON_STEPS = STEPS.length;

// Sound must never get in the way of the game, so any trouble here is ignored.
export function play(mode, step = 0) {
  try { playNotes(mode, step); } catch { /* no sound this time */ }
}

function playNotes(mode, step) {
  if (mode === 'off') return;
  const c = audio();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  if (!buffers.size) {
    // First sound: wait for the notes to arrive, then play it.
    load().then(() => { if (buffers.size) play(mode, step); }).catch(() => {});
    return;
  }
  const t = c.currentTime + 0.02;
  if (mode === 'chime') {
    // A low D (with its octave underneath for weight), then the A above it.
    note(38, t, 0.55);
    note(50, t, 0.5);
    note(57, t + 0.2, 0.45);
    return;
  }
  const k = ((step % CANON_STEPS) + CANON_STEPS) % CANON_STEPS;
  const notes = STEPS[k];
  const bass = BASS[k % BASS.length];
  note(bass, t, 0.42, 1.8);
  note(bass + 12, t, 0.22, 1.6);
  if (notes.length === 1) note(notes[0], t, 0.5, 1.6);
  else {
    note(notes[0], t, 0.48, 0.5);
    note(notes[1], t + 0.3, 0.48, 1.3);
  }
}

// The reward for a finished puzzle: about twenty seconds of the Canon itself,
// played straight through over its ground bass, ending on a ringing D major
// chord. It plays in both sound modes (not when sound is off) and fades away
// if they leave the puzzle before it ends.
const BEAT = 0.55;
const SONG_A = [78, 76, 74, 73, 71, 69, 71, 73];
const SONG_B = [74, 73, 71, 69, 67, 66, 67, 64, 62, 66, 69, 67, 66, 62, 66, 64];
let song = null, songToken = 0;

export function finale(mode) {
  try { startFinale(mode); } catch { /* no song this time */ }
}

function startFinale(mode) {
  stopFinale();
  if (mode === 'off') return;
  const c = audio();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  const token = ++songToken;
  const go = () => { if (token === songToken && buffers.size) { try { scheduleFinale(c); } catch { /* ignore */ } } };
  if (buffers.size) go();
  else load().then(go).catch(() => {});
}

function scheduleFinale(c) {
  const g = c.createGain();
  g.gain.value = 1;
  g.connect(out);
  song = g;
  const t0 = c.currentTime + 0.05;
  const half = BEAT * 2;
  // First pass: the long notes over the bass.
  for (let k = 0; k < 8; k++) {
    const t = t0 + k * half;
    note(BASS[k], t, 0.4, half, g);
    note(BASS[k] + 12, t, 0.2, half, g);
    note(SONG_A[k], t, 0.5, half * 0.95, g);
  }
  // Second pass: the moving line, two notes to each bass note.
  const t1 = t0 + 8 * half;
  for (let k = 0; k < 8; k++) {
    const t = t1 + k * half;
    note(BASS[k], t, 0.4, half, g);
    note(BASS[k] + 12, t, 0.2, half, g);
    note(SONG_B[k * 2], t, 0.5, BEAT * 0.95, g);
    note(SONG_B[k * 2 + 1], t + BEAT, 0.5, BEAT * 0.95, g);
  }
  // Last: a D major chord, rolled from the bottom up, left to ring.
  const t2 = t1 + 8 * half;
  [38, 50, 57, 62, 66, 69, 74].forEach((m, i) => note(m, t2 + i * 0.06, i < 2 ? 0.4 : 0.36, 3.2, g));
}

export function stopFinale() {
  songToken++;
  const g = song;
  song = null;
  if (!g || !ctx) return;
  try {
    const t = ctx.currentTime;
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + 0.5);
    setTimeout(() => { try { g.disconnect(); } catch { /* ignore */ } }, 700);
  } catch { /* ignore */ }
}
