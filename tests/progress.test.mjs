import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePuzzle } from '../js/geometry.js';
import { freshState, loadState, saveState, clearState, summaries } from '../js/progress.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('a fresh puzzle has every piece in the tray, shuffled', () => {
  const pz = makePuzzle(4, 7, 8);
  const st = freshState(pz);
  assert.equal(st.placed.size, 0);
  assert.equal(st.tray.length, 56);
  assert.deepEqual([...st.tray].sort((a, b) => a - b), [...Array(56).keys()]);
  assert.notDeepEqual(st.tray, [...Array(56).keys()]);
});

test('progress saves and resumes where it left off', () => {
  const store = memStore();
  const pz = makePuzzle(4, 7, 8);
  const st = freshState(pz);
  for (const i of [3, 10, 11]) { st.placed.add(i); st.tray = st.tray.filter((k) => k !== i); }
  saveState(store, pz, st);
  const back = loadState(store, pz);
  assert.deepEqual([...back.placed].sort((a, b) => a - b), [3, 10, 11]);
  assert.deepEqual(back.tray, st.tray);
  assert.equal(summaries(store)[4], 5);
});

test('a broken or mismatched save starts the puzzle fresh instead of failing', () => {
  const store = memStore();
  const pz = makePuzzle(4, 7, 8);
  store.setItem('jiggy:p:4', '{not json');
  assert.equal(loadState(store, pz).tray.length, 56);
  store.setItem('jiggy:p:4', JSON.stringify({ n: 80, p: [1], t: [] }));
  assert.equal(loadState(store, pz).placed.size, 0);
});

test('a save missing tray pieces gets them back, and placed pieces never sit in the tray', () => {
  const store = memStore();
  const pz = makePuzzle(4, 7, 8);
  store.setItem('jiggy:p:4', JSON.stringify({ n: 56, p: [0, 1, 99, -1, 'x'], t: [1, 2, 2, 5] }));
  const st = loadState(store, pz);
  assert.deepEqual([...st.placed].sort(), [0, 1]);
  assert.equal(st.tray.length, 54);
  assert.deepEqual(st.tray.slice(0, 2), [2, 5]);
  assert.ok(!st.tray.includes(0) && !st.tray.includes(1));
});

test('clearing a puzzle removes its progress', () => {
  const store = memStore();
  const pz = makePuzzle(4, 7, 8);
  const st = freshState(pz);
  st.placed.add(0); st.tray.splice(st.tray.indexOf(0), 1);
  saveState(store, pz, st);
  clearState(store, pz);
  assert.equal(loadState(store, pz).placed.size, 0);
  assert.equal(summaries(store)[4], undefined);
});

test('saving survives a full or blocked storage', () => {
  const pz = makePuzzle(4, 7, 8);
  const bad = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem() {} };
  assert.doesNotThrow(() => saveState(bad, pz, freshState(pz)));
  assert.equal(loadState(bad, pz).tray.length, 56);
});
