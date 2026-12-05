import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GRIDS, gridForIndex, makePuzzle, outlinePoints, neighbors, snaps, snapDistance, SNAP_TOL, pickHint, shuffled,
} from '../js/geometry.js';
import { PHOTOS } from '../js/photos.js';

// Split a piece outline into its four edges (top, right, bottom, left) as point lists.
function edges(piece) {
  const out = [];
  let k = 1, at = [piece.cmds[0][1], piece.cmds[0][2]];
  for (let e = 0; e < 4; e++) {
    const pts = [at];
    const n = piece.cmds[k][0] === 'L' ? 1 : 3;
    for (let j = 0; j < n; j++, k++) {
      const c = piece.cmds[k];
      for (let m = 1; m < c.length; m += 2) pts.push([c[m], c[m + 1]]);
    }
    at = pts[pts.length - 1];
    out.push(pts);
  }
  assert.equal(k, piece.cmds.length);
  return out;
}
const close = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
const samePts = (a, b) => a.length === b.length && a.every((p, i) => close(p, b[i]));

const SAMPLE = [0, 1, 17, 123, 999, 1084];

test('piece counts stay between 50 and 200, with near-square pieces', () => {
  for (const [c, r] of GRIDS) {
    assert.ok(c * r >= 50 && c * r <= 200, `${c}x${r}`);
    const pz = makePuzzle(1, c, r);
    const ratio = pz.cw / pz.ch;
    assert.ok(ratio > 0.8 && ratio < 1.25, `piece shape ${ratio}`);
  }
  for (let n = 0; n < 1000; n++) {
    const [c, r] = gridForIndex(n);
    assert.ok(c * r >= 50 && c * r <= 200);
  }
  const first = gridForIndex(0);
  assert.equal(first[0] * first[1], 56, 'the first puzzle is the smallest');
});

test('neighbouring pieces share exactly the same edge', () => {
  for (const [c, r] of GRIDS) {
    for (const id of SAMPLE) {
      const pz = makePuzzle(id, c, r);
      for (const p of pz.pieces) {
        const [top, right, bottom, left] = edges(p);
        if (p.c < c - 1) {
          const q = pz.pieces[p.i + 1];
          assert.ok(samePts(right, edges(q)[3].slice().reverse()), `right of ${p.i}`);
        } else assert.equal(right.length, 2, 'outer edge is straight');
        if (p.r < r - 1) {
          const q = pz.pieces[p.i + c];
          assert.ok(samePts(bottom, edges(q)[0].slice().reverse()), `bottom of ${p.i}`);
        } else assert.equal(bottom.length, 2);
        if (p.r === 0) assert.equal(top.length, 2);
        if (p.c === 0) assert.equal(left.length, 2);
      }
    }
  }
});

test('every outline is closed and starts and ends on the cell corners', () => {
  const pz = makePuzzle(5, 10, 12);
  for (const p of pz.pieces) {
    const [top, right, bottom, left] = edges(p);
    assert.ok(close(top[0], [p.x0, p.y0]));
    assert.ok(close(right[0], [p.x0 + pz.cw, p.y0]));
    assert.ok(close(bottom[0], [p.x0 + pz.cw, p.y0 + pz.ch]));
    assert.ok(close(left[0], [p.x0, p.y0 + pz.ch]));
    assert.ok(close(left[left.length - 1], [p.x0, p.y0]));
  }
});

test('tabs stay inside each piece box and inside the board', () => {
  for (const [c, r] of GRIDS) {
    for (const id of SAMPLE) {
      const pz = makePuzzle(id, c, r);
      for (const p of pz.pieces) {
        for (const [x, y] of outlinePoints(p)) {
          assert.ok(x >= p.box.x && x <= p.box.x + p.box.w, 'x in box');
          assert.ok(y >= p.box.y && y <= p.box.y + p.box.h, 'y in box');
          // the curve stays inside its control points, so these bound the shape
          assert.ok(x > -1e-9 && x < pz.W + 1e-9 && y > -1e-9 && y < pz.H + 1e-9, 'on the board');
        }
      }
    }
  }
});

test('every inner edge has a real tab that sticks out on one side', () => {
  const pz = makePuzzle(42, 9, 11);
  for (let r = 1; r < pz.rows; r++) {
    for (let c = 0; c < pz.cols; c++) {
      const ys = pz.h[r][c].map((p) => p[1] - r * pz.ch);
      const far = ys.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
      assert.ok(Math.abs(far) > 0.25 * pz.s, 'tab is deep enough');
    }
  }
  // tabs point both ways across the puzzle, not all one way
  const flips = new Set();
  for (let r = 1; r < pz.rows; r++) for (let c = 0; c < pz.cols; c++) flips.add(Math.sign(pz.h[r][c][4][1] - r * pz.ch));
  assert.equal(flips.size, 2);
});

test('the same puzzle id always cuts the same way', () => {
  const a = makePuzzle(77, 8, 10), b = makePuzzle(77, 8, 10), c = makePuzzle(78, 8, 10);
  assert.deepEqual(a.pieces[30].cmds, b.pieces[30].cmds);
  assert.notDeepEqual(a.pieces[30].cmds, c.pieces[30].cmds);
});

test('a piece snaps when dropped near its spot and not elsewhere', () => {
  const pz = makePuzzle(3, 10, 12);
  const p = pz.pieces[45];
  assert.ok(snaps(pz, p, p.x0, p.y0), 'exact');
  assert.ok(snaps(pz, p, p.x0 + 0.3 * pz.s, p.y0 - 0.2 * pz.s), 'a little off slides in');
  assert.ok(!snaps(pz, p, p.x0 + 0.6 * pz.s, p.y0), 'too far');
  assert.ok(!snaps(pz, p, p.x0 + pz.cw, p.y0), "a neighbour's spot");
  assert.ok(!snaps(pz, p, p.x0, p.y0 + pz.ch));
  // no drop point can snap to two spots at once
  assert.ok(SNAP_TOL < 0.5 * Math.min(pz.cw, pz.ch) / pz.s);
  assert.ok(Math.abs(snapDistance(pz, p, p.x0 + pz.s, p.y0) - 1) < 1e-9);
});

test('hints join placed pieces first, then corners, then edges', () => {
  const pz = makePuzzle(9, 8, 10);
  const all = shuffled(80, 1);
  const corners = new Set([0, 7, 72, 79]);
  assert.ok(corners.has(pickHint(pz, new Set(), all)), 'a corner first');
  const placed = new Set([0]);
  const tray = all.filter((i) => !placed.has(i));
  assert.ok([1, 8].includes(pickHint(pz, placed, tray)), 'next to the placed corner');
  assert.equal(pickHint(pz, placed, []), -1);
  // a middle piece with three placed neighbours beats one with one
  const p2 = new Set([20, 22, 13, 40]);
  const t2 = all.filter((i) => !p2.has(i));
  assert.equal(pickHint(pz, p2, t2), 21);
});

test('hints alone finish a whole puzzle, every hint landing on its own spot', () => {
  const pz = makePuzzle(11, 12, 16);
  const placed = new Set();
  let tray = shuffled(pz.pieces.length, 5);
  while (tray.length) {
    const i = pickHint(pz, placed, tray);
    assert.ok(!placed.has(i) && tray.includes(i));
    const p = pz.pieces[i];
    assert.ok(snaps(pz, p, p.x0, p.y0));
    placed.add(i);
    tray = tray.filter((k) => k !== i);
  }
  assert.equal(placed.size, 192);
});

test('neighbors are the four touching cells', () => {
  const pz = makePuzzle(1, 7, 8);
  assert.deepEqual(neighbors(pz, 0).sort((a, b) => a - b), [1, 7]);
  assert.deepEqual(neighbors(pz, 8).sort((a, b) => a - b), [1, 7, 9, 15]);
  assert.equal(neighbors(pz, 55).length, 2);
});

test('the photo list has several hundred distinct, credited photos', () => {
  assert.ok(PHOTOS.length >= 300);
  const ids = new Set(PHOTOS.map((p) => p[0]));
  assert.equal(ids.size, PHOTOS.length);
  for (const [id, author, slug] of PHOTOS) {
    assert.ok(Number.isInteger(id) && id >= 0);
    assert.ok(author && typeof author === 'string' && !author.includes('\\'));
    assert.ok(/^[A-Za-z0-9_-]+$/.test(slug), slug);
  }
});

import { homeSnaps, findJoin, clampShift, seam } from '../js/geometry.js';

test('a loose group locks in only when it is close to its spot', () => {
  const pz = makePuzzle(9, 7, 8);
  assert.ok(homeSnaps(pz, [0, 0]));
  assert.ok(homeSnaps(pz, [0.3 * pz.s, -0.2 * pz.s]));
  assert.ok(!homeSnaps(pz, [0.6 * pz.s, 0]));
});

test('loose pieces join only true neighbours that are lined up', () => {
  const pz = makePuzzle(9, 7, 8);
  const t = [300, 200];
  const right = { t: [300 + 0.2 * pz.s, 200], m: [11] }; // piece 10's right-hand neighbour
  const below = { t: [300, 200 + 0.1 * pz.s], m: [17] }; // piece 10's lower neighbour
  const stranger = { t: [300, 200], m: [40] };            // lined up but not a neighbour
  const far = { t: [300 + 1.2 * pz.s, 200], m: [9] };     // a neighbour, but not lined up
  assert.equal(findJoin(pz, [10], t, [stranger, far]), null);
  assert.equal(findJoin(pz, [10], t, [right, stranger]), right);
  assert.equal(findJoin(pz, [10], t, [right, below]), below, 'the closer match wins');
  assert.deepEqual(seam(pz, [10], [11, 12]).sort((a, b) => a - b), [10, 11]);
});

test('a loose group is kept on the board', () => {
  const pz = makePuzzle(9, 7, 8);
  const [dx, dy] = clampShift(pz, [0], [-500, 99999]);
  assert.equal(dx + 0, 0);
  assert.equal(dy + pz.pieces[0].y0 + pz.ch, pz.H);
  assert.deepEqual(clampShift(pz, [24], [10, -20]), [10, -20]);
});

import { centreShift } from '../js/geometry.js';
test('a piece snaps in by its middle, even hanging off the board edge', () => {
  const pz = makePuzzle(7, 8, 12);
  const corner = pz.pieces[pz.pieces.length - 1]; // bottom-right corner
  const mx = corner.x0 + pz.cw / 2, my = corner.y0 + pz.ch / 2;
  // Middle a little low and right: most of the piece is off the board, but it goes in.
  const t = centreShift(pz, corner.i, mx + 0.3 * pz.s, my + 0.3 * pz.s);
  assert.ok(corner.y0 + pz.ch + t[1] > pz.H, 'piece hangs off the bottom');
  assert.ok(homeSnaps(pz, t));
  // Almost half a piece off in one direction still goes in; a whole piece off doesn't.
  assert.ok(homeSnaps(pz, centreShift(pz, corner.i, mx, my + 0.45 * pz.s)));
  assert.ok(!homeSnaps(pz, centreShift(pz, corner.i, mx, my - pz.ch)));
});

test('a drop is never close enough to two spots at once', () => {
  for (const [c, r] of [[7, 8], [8, 12], [12, 16]]) {
    const pz = makePuzzle(1, c, r);
    assert.ok(2 * SNAP_TOL * pz.s < Math.min(pz.cw, pz.ch));
  }
});
