// Sounds for a placed piece, made live with Web Audio (no sound files to load).
// Modes: 'chime' (a deep two-note bell), 'canon' (the next notes of Pachelbel's
// Canon in D on each placement, start to finish), or 'off'.

export const MODES = ['chime', 'canon', 'off'];
export const MODE_NAMES = { chime: 'Deep chime', canon: 'Canon in D', off: 'Sound off' };

let ctx = null, out = null;

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* ignore */ }
  ctx = new AC();
  // A gentle low-pass and limiter keep everything warm and never harsh.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  out = ctx.createGain();
  out.gain.value = 0.9;
  lp.connect(comp).connect(out).connect(ctx.destination);
  out = lp;
  return ctx;
}

// Call from any touch so iOS lets sound play later.
export function unlock() {
  const c = audio();
  if (c && c.state !== 'running') c.resume().catch(() => {});
}

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// A bell: a few partials, the higher ones dying faster, with a soft strike.
function bell(midi, at, len, vol) {
  const f = hz(midi);
  const parts = [[1, 1, 1], [2, 0.42, 0.6], [3.01, 0.2, 0.4], [4.2, 0.09, 0.25], [0.5, 0.28, 1.1]];
  for (const [m, a, d] of parts) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * m;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol * a, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len * d);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + len * d + 0.05);
  }
}

// A soft, round string-like tone for the Canon melody.
function voice(midi, at, len, vol) {
  const f = hz(midi);
  for (const [type, m, a] of [['triangle', 1, 1], ['sine', 2, 0.25], ['sine', 0.5, 0.35]]) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f * m;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol * a, at + 0.03);
    g.gain.setValueAtTime(vol * a * 0.8, at + len * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + len + 0.05);
  }
}

// Pachelbel's Canon in D. The ground bass moves one note per placement
// (D A B F# G D G A), and the melody above it follows the opening of the piece:
// the long notes, then the moving line, then the long notes again lower down.
const BASS = [50, 45, 47, 42, 43, 38, 43, 45];
const STEPS = [
  [78], [76], [74], [73], [71], [69], [71], [73],
  [74], [73], [71], [69], [67], [66], [67], [64],
  [62, 66], [69, 67], [66, 62], [66, 64], [62, 59], [62, 69], [67, 71], [69, 67],
  [66], [64], [62], [61], [59], [57], [59], [61],
  [62], [61], [59], [57], [55], [54], [55], [57],
];
export const CANON_STEPS = STEPS.length;

export function play(mode, step = 0) {
  if (mode === 'off') return;
  const c = audio();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  const t = c.currentTime + 0.02;
  if (mode === 'chime') {
    // Two low bell notes a fifth apart: D3 then A3.
    bell(50, t, 2.6, 0.32);
    bell(57, t + 0.16, 2.4, 0.26);
    return;
  }
  const k = ((step % CANON_STEPS) + CANON_STEPS) % CANON_STEPS;
  const notes = STEPS[k];
  const bass = BASS[k % BASS.length];
  voice(bass, t, 1.7, 0.2);
  voice(bass + 12, t, 1.5, 0.1);
  if (notes.length === 1) voice(notes[0], t, 1.3, 0.22);
  else {
    voice(notes[0], t, 0.55, 0.21);
    voice(notes[1], t + 0.3, 0.95, 0.21);
  }
}
