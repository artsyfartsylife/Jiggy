import { test } from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the browser's audio that behaves like Safari: telling a sound
// when to stop before telling it when to start is an error.
const errors = [];
let starts = 0;
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
class FakeAudio {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  resume() { return Promise.resolve(); }
  createDynamicsCompressor() { return { threshold: param(), ratio: param(), connect: (n) => n }; }
  createGain() { return { gain: param(), connect: (n) => n, disconnect() {} }; }
  createBufferSource() {
    let started = false;
    return {
      playbackRate: param(), connect: (n) => n,
      start() { started = true; starts++; },
      stop() { if (!started) { errors.push('stop before start'); throw new Error('InvalidStateError'); } },
    };
  }
  decodeAudioData(data, ok) { ok({}); }
}
globalThis.window = { AudioContext: FakeAudio };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });

const { play, unlock, CANON_STEPS, finale, stopFinale } = await import('../js/sound.js');

test('every sound plays without an error, so placing a piece is never interrupted', async () => {
  unlock();
  await new Promise((r) => setTimeout(r, 20));
  for (const mode of ['chime', 'canon', 'off']) {
    for (let k = 0; k < CANON_STEPS + 2; k++) assert.doesNotThrow(() => play(mode, k));
  }
  assert.deepEqual(errors, []);
});

test('finishing a puzzle plays a stretch of the song, and leaving stops it', async () => {
  unlock();
  await new Promise((r) => setTimeout(r, 20));
  let before = starts;
  assert.doesNotThrow(() => finale('off'));
  assert.equal(starts, before);
  for (const mode of ['chime', 'canon']) {
    before = starts;
    assert.doesNotThrow(() => finale(mode));
    assert.ok(starts - before > 40, 'the song has its notes');
    assert.doesNotThrow(() => stopFinale());
  }
  assert.doesNotThrow(() => stopFinale());
  assert.deepEqual(errors, []);
});
