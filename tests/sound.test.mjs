import { test } from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the browser's audio that behaves like Safari: telling a sound
// when to stop before telling it when to start is an error.
const errors = [];
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
class FakeAudio {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  resume() { return Promise.resolve(); }
  createDynamicsCompressor() { return { threshold: param(), ratio: param(), connect: (n) => n }; }
  createGain() { return { gain: param(), connect: (n) => n }; }
  createBufferSource() {
    let started = false;
    return {
      playbackRate: param(), connect: (n) => n,
      start() { started = true; },
      stop() { if (!started) { errors.push('stop before start'); throw new Error('InvalidStateError'); } },
    };
  }
  decodeAudioData(data, ok) { ok({}); }
}
globalThis.window = { AudioContext: FakeAudio };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });

const { play, unlock, CANON_STEPS } = await import('../js/sound.js');

test('every sound plays without an error, so placing a piece is never interrupted', async () => {
  unlock();
  await new Promise((r) => setTimeout(r, 20));
  for (const mode of ['chime', 'canon', 'off']) {
    for (let k = 0; k < CANON_STEPS + 2; k++) assert.doesNotThrow(() => play(mode, k));
  }
  assert.deepEqual(errors, []);
});
