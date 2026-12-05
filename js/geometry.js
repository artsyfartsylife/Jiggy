// Jiggy: puzzle geometry, snapping and hint choice.
// Pure functions only, so they run in the browser and in Node tests.

export const IMG_W = 1080;
export const IMG_H = 1350;

// Piece grids (cols x rows) from 56 to 192 pieces, on a 4:5 board.
export const GRIDS = [
  [7, 8], [7, 9], [8, 10], [9, 11], [10, 12], [10, 13], [11, 14], [12, 15], [12, 16],
];

// How big each puzzle is, by its place in the list. A gentle ramp first,
// then waves of harder and easier puzzles.
const WAVE = [2, 4, 6, 3, 7, 5, 8, 2, 6, 4, 8, 3, 5, 7, 1, 6, 8, 4];
export function gridForIndex(n) {
  let tier;
  if (n < 4) tier = 0;
  else if (n < 8) tier = 1;
  else if (n < 12) tier = 2;
  else if (n < 16) tier = 3;
  else tier = WAVE[(n - 16) % WAVE.length];
  return GRIDS[tier];
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAB = 0.1;    // tab size, as a share of the piece size
const JIT = 0.035;  // how much each tab wobbles, so pieces aren't all alike

// Ten points of one jigsaw edge (three cubic curves), in board coordinates.
function edgePoints(S, E, N, s, prm) {
  const t = TAB, { flip, a, b, c, d, e } = prm;
  const uv = [
    [0, 0], [0.2, a], [0.5 + b + d, -t + c], [0.5 - t + b, t + c],
    [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c], [0.5 + t + b, t + c],
    [0.5 + b + d, -t + c], [0.8, e], [1, 0],
  ];
  const dx = E[0] - S[0], dy = E[1] - S[1];
  return uv.map(([u, v]) => [
    S[0] + u * dx + v * flip * s * N[0],
    S[1] + u * dy + v * flip * s * N[1],
  ]);
}

export function makePuzzle(id, cols, rows, W = IMG_W, H = IMG_H) {
  const rnd = mulberry32((id + 1) * 2654435761 + cols * 131 + rows);
  const cw = W / cols, ch = H / rows, s = Math.min(cw, ch);
  const jit = () => (rnd() * 2 - 1) * JIT;
  const prm = () => ({ flip: rnd() < 0.5 ? 1 : -1, a: jit(), b: jit(), c: jit(), d: jit(), e: jit() });

  // h[r][c]: edge on top of row r (1..rows-1). v[r][c]: edge left of column c (1..cols-1).
  const h = [], v = [];
  for (let r = 0; r <= rows; r++) {
    h[r] = [];
    for (let c = 0; c < cols; c++) {
      h[r][c] = r === 0 || r === rows ? null
        : edgePoints([c * cw, r * ch], [(c + 1) * cw, r * ch], [0, 1], s, prm());
    }
  }
  for (let r = 0; r < rows; r++) {
    v[r] = [];
    for (let c = 0; c <= cols; c++) {
      v[r][c] = c === 0 || c === cols ? null
        : edgePoints([c * cw, r * ch], [c * cw, (r + 1) * ch], [1, 0], s, prm());
    }
  }

  const pad = Math.ceil(0.4 * s);
  const pieces = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * cw, y0 = r * ch, x1 = x0 + cw, y1 = y0 + ch;
      const cmds = [['M', x0, y0]];
      addEdge(cmds, h[r][c], false, [x1, y0]);
      addEdge(cmds, v[r][c + 1], false, [x1, y1]);
      addEdge(cmds, h[r + 1][c], true, [x0, y1]);
      addEdge(cmds, v[r][c], true, [x0, y0]);
      pieces.push({
        i: r * cols + c, r, c, x0, y0, cmds,
        edge: r === 0 || c === 0 || r === rows - 1 || c === cols - 1,
        box: { x: x0 - pad, y: y0 - pad, w: cw + 2 * pad, h: ch + 2 * pad },
      });
    }
  }
  return { id, cols, rows, W, H, cw, ch, s, pad, pieces, h, v };
}

function addEdge(cmds, pts, reverse, end) {
  if (!pts) { cmds.push(['L', end[0], end[1]]); return; }
  const p = reverse ? pts.slice().reverse() : pts;
  for (let k = 1; k < 10; k += 3) {
    cmds.push(['C', p[k][0], p[k][1], p[k + 1][0], p[k + 1][1], p[k + 2][0], p[k + 2][1]]);
  }
}

// Every point a piece's outline touches (curve ends and control points).
export function outlinePoints(piece) {
  const out = [];
  for (const cmd of piece.cmds) {
    for (let k = 1; k < cmd.length; k += 2) out.push([cmd[k], cmd[k + 1]]);
  }
  return out;
}

export function neighbors(pz, i) {
  const r = Math.floor(i / pz.cols), c = i % pz.cols, out = [];
  if (r > 0) out.push(i - pz.cols);
  if (r < pz.rows - 1) out.push(i + pz.cols);
  if (c > 0) out.push(i - 1);
  if (c < pz.cols - 1) out.push(i + 1);
  return out;
}

// How close a drop has to be to its spot to snap in, as a share of the piece size.
// It is measured from the middle of the piece to the middle of its spot, so a piece
// whose tabs hang off the board's edge still goes in. Just under half a piece, so a
// drop is never near two spots at once.
export const SNAP_TOL = 0.48;

// x, y: where the piece's cell corner was dropped, in board coordinates.
export function snapDistance(pz, piece, x, y) {
  return Math.hypot(x - piece.x0, y - piece.y0) / pz.s;
}
export function snaps(pz, piece, x, y) {
  return snapDistance(pz, piece, x, y) <= SNAP_TOL;
}

// ---------- Loose pieces ----------
// A loose group is a set of pieces already joined correctly to each other, lying
// somewhere on the board. Because they're joined correctly, the whole group is
// described by one shift `t` = [dx, dy] from where its pieces belong.

// A group lands home when its shift is small enough.
// How far a piece's middle (cx, cy, in board coordinates) is from the middle of its spot.
export function centreShift(pz, i, cx, cy) {
  const p = pz.pieces[i];
  return [cx - (p.x0 + pz.cw / 2), cy - (p.y0 + pz.ch / 2)];
}

export function homeSnaps(pz, t) {
  return Math.hypot(t[0], t[1]) / pz.s <= SNAP_TOL;
}

// The other loose group this one should join, if any: one holding a true
// neighbour of one of its pieces, lying at almost the same shift. Nearest wins.
export function findJoin(pz, members, t, groups) {
  let best = null, bestD = Infinity;
  for (const o of groups) {
    const d = Math.hypot(t[0] - o.t[0], t[1] - o.t[1]) / pz.s;
    if (d > SNAP_TOL || d >= bestD) continue;
    const om = new Set(o.m);
    if (members.some((i) => neighbors(pz, i).some((n) => om.has(n)))) { best = o; bestD = d; }
  }
  return best;
}

// Pairs of pieces, one from each group, that touch once the groups join.
export function seam(pz, a, b) {
  const bs = new Set(b), out = [];
  for (const i of a) for (const n of neighbors(pz, i)) if (bs.has(n)) out.push(i, n);
  return [...new Set(out)];
}

// Keep a group's pieces on the board.
export function clampShift(pz, members, t) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of members) {
    const p = pz.pieces[i];
    x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0);
    x1 = Math.max(x1, p.x0 + pz.cw); y1 = Math.max(y1, p.y0 + pz.ch);
  }
  return [
    Math.min(pz.W - x1, Math.max(-x0, t[0])),
    Math.min(pz.H - y1, Math.max(-y0, t[1])),
  ];
}

// Which tray piece a hint places: one that joins pieces already down,
// else a corner, else an edge, else the first in the tray.
export function pickHint(pz, placed, tray) {
  if (!tray.length) return -1;
  let best = -1, bestScore = -1;
  for (const i of tray) {
    const p = pz.pieces[i];
    let score = 0;
    const nb = neighbors(pz, i);
    const touching = nb.filter((n) => placed.has(n)).length;
    if (touching) score = 10 + touching;
    else if (nb.length === 2) score = 3;
    else if (p.edge) score = 2;
    else score = 1;
    if (score > bestScore) { best = i; bestScore = score; }
  }
  return best;
}

export function shuffled(n, seed) {
  const a = Array.from({ length: n }, (_, k) => k);
  const rnd = mulberry32(seed);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}
