// Jiggy: a calm jigsaw puzzle game. Canvas board, DOM tray, no frameworks.
import { IMG_W, IMG_H, gridForIndex, makePuzzle, neighbors, pickHint, homeSnaps, findJoin, seam, clampShift, centreShift } from './geometry.js';
import { loadState, saveState, clearState, freshState, summaries } from './progress.js';
import { PHOTOS } from './photos.js';
import { quoteAt } from './quotes.js';
import { MODES, MODE_NAMES, play as playSound, unlock as unlockSound, finale, stopFinale } from './sound.js';
import { praiseAt } from './praise.js';

const $ = (id) => document.getElementById(id);
const store = (() => { try { localStorage.setItem('jiggy:t', '1'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; } })();

const imgURL = (id, w, h) => `https://picsum.photos/id/${id}/${w}/${h}`;
const pieceCount = (n) => { const [c, r] = gridForIndex(n); return c * r; };

// ---------- Home ----------
let filter = 'all';
const cards = new Map(); // photo index -> card element

function buildHome() {
  const grid = $('grid');
  const frag = document.createDocumentFragment();
  PHOTOS.forEach((ph, n) => {
    const card = document.createElement('button');
    card.className = 'card';
    card.dataset.n = n;
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.onload = () => img.classList.add('in');
    img.src = imgURL(ph[0], 300, 375);
    card.appendChild(img);
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = n + 1;
    card.appendChild(tag);
    const pcs = document.createElement('span');
    pcs.className = 'pcs';
    pcs.textContent = pieceCount(n) + ' pcs';
    card.appendChild(pcs);
    cards.set(n, card);
    frag.appendChild(card);
  });
  grid.appendChild(frag);
  refreshCards();
  grid.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) openPuzzle(+card.dataset.n, true);
  });
  for (const chip of document.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => {
      filter = chip.dataset.f;
      for (const c of document.querySelectorAll('.chip')) c.classList.toggle('on', c === chip);
      refreshCards();
      window.scrollTo(0, 0);
    });
  }
}

function refreshCards() {
  const sum = summaries(store);
  let shown = 0;
  cards.forEach((card, n) => {
    const pct = sum[PHOTOS[n][0]];
    card.querySelector('.prog')?.remove();
    card.querySelector('.ok')?.remove();
    if (pct === 100) {
      const ok = document.createElement('span');
      ok.className = 'ok';
      ok.textContent = '✓';
      card.appendChild(ok);
    } else if (pct > 0) {
      const bar = document.createElement('span');
      bar.className = 'prog';
      bar.innerHTML = `<i style="width:${Math.max(pct, 2)}%"></i>`;
      card.appendChild(bar);
    }
    card.setAttribute('aria-label', `Puzzle ${n + 1}, ${pieceCount(n)} pieces` + (pct === 100 ? ', done' : pct >= 1 ? `, ${pct}% placed` : pct > 0 ? ', started' : ''));
    const show = filter === 'all' || (filter === 'done' ? pct === 100 : pct > 0 && pct < 100);
    card.hidden = !show;
    if (show) shown++;
  });
  let empty = $('grid').querySelector('.empty');
  if (!shown) {
    if (!empty) { empty = document.createElement('div'); empty.className = 'empty'; $('grid').appendChild(empty); }
    empty.textContent = filter === 'done' ? 'Finished puzzles show up here.' : 'Puzzles you start show up here.';
  } else empty?.remove();
}

function buildCredits() {
  const list = $('credit-list');
  if (list.childElementCount) return;
  const byAuthor = new Map();
  for (const [, author, slug] of PHOTOS) {
    if (!byAuthor.has(author)) byAuthor.set(author, slug);
  }
  const names = [...byAuthor.keys()].sort((a, b) => a.localeCompare(b));
  const frag = document.createDocumentFragment();
  for (const name of names) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = 'https://unsplash.com/photos/' + byAuthor.get(name);
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = name;
    li.appendChild(a);
    frag.appendChild(li);
  }
  list.appendChild(frag);
}

// ---------- Game ----------
let G = null;
const board = $('board');
const bctx = board.getContext('2d');
const area = $('area');
const tray = $('tray');
const bar = $('traybar');
const dragLayer = $('drag');

function toPath(cmds) {
  const p = new Path2D();
  for (const c of cmds) {
    if (c[0] === 'M') p.moveTo(c[1], c[2]);
    else if (c[0] === 'L') p.lineTo(c[1], c[2]);
    else p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
  }
  p.closePath();
  return p;
}

function openPuzzle(n, push) {
  closeGame(false);
  const ph = PHOTOS[n];
  const [cols, rows] = gridForIndex(n);
  const pz = makePuzzle(ph[0], cols, rows);
  const st = loadState(store, pz);
  G = {
    n, ph, pz, st, img: null, placed: null, clean: null, fade: null,
    paths: pz.pieces.map((p) => toPath(p.cmds)),
    canvases: new Map(), slots: new Map(), flying: new Set(), fx: [], drag: null,
    peek: false, edges: false, complete: false,
    dpr: Math.min(window.devicePixelRatio || 1, 3), k: 1, S: 1, ox: 0, oy: 0, aw: 0, ah: 0, A: null,
    pointers: new Map(), gesture: null, lastTap: null, bdrag: null,
  };
  if (push) history.pushState({ jiggy: n }, '');
  document.body.style.overflow = 'hidden';
  $('game').hidden = false;
  $('home').inert = true;
  $('done').hidden = true;
  tray.hidden = false;
  bar.hidden = false;
  tray.classList.remove('edges');
  $('edges').classList.remove('on');
  $('peek').classList.remove('on');
  $('ghost').classList.toggle('on', ghostOn);
  $('count').textContent = `${st.placed.size}/${pz.pieces.length}`;
  tray.innerHTML = '';
  layout(true);
  showMsg('Loading photo…');
  loadImage(ph[0], G);
  showQuote('start');
}

function loadImage(id, g, plain) {
  const img = new Image();
  if (!plain) img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => { if (G === g) { g.img = img; startPlay(); } };
  img.onerror = () => {
    if (G !== g) return;
    if (!plain) loadImage(id, g, true);
    else showMsg("Couldn't load this photo.", true);
  };
  img.src = imgURL(id, IMG_W, IMG_H);
}

function showMsg(text, retry) {
  const m = $('msg');
  m.hidden = !text;
  m.innerHTML = '';
  if (!text) return;
  m.append(text);
  if (retry) {
    const b = document.createElement('button');
    b.className = 'pill';
    b.style.display = 'block';
    b.style.margin = '14px auto 0';
    b.textContent = 'Try again';
    b.onclick = () => { showMsg('Loading photo…'); loadImage(G.ph[0], G); };
    m.appendChild(b);
  }
}

function startPlay() {
  showMsg('');
  const { pz, st } = G;
  // Pieces in the tray are drawn to fit a slot; pieces on the board follow the zoom.
  const slot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--slot')) || 76;
  const b0 = pz.pieces[0].box;
  G.ts = (slot - 2) / Math.max(b0.w, b0.h);
  G.rs = Math.min(260 / b0.w, Math.min(G.dpr, 3) * Math.max(G.ts, G.k * 1.6));

  G.placed = document.createElement('canvas');
  G.placed.width = IMG_W;
  G.placed.height = IMG_H;
  if (st.placed.size === pz.pieces.length) {
    G.complete = true;
    G.clean = cleanImage();
    showDone();
  } else {
    paintPlaced([...st.placed]);
    buildTray();
  }
  requestDraw();
}

function cleanImage() {
  const c = document.createElement('canvas');
  c.width = IMG_W;
  c.height = IMG_H;
  c.getContext('2d').drawImage(G.img, 0, 0, IMG_W, IMG_H);
  return c;
}

// Placed pieces live on one canvas at the photo's own size.
function paintPlaced(list) {
  if (!list.length) return;
  const ctx = G.placed.getContext('2d');
  const union = new Path2D();
  for (const i of list) union.addPath(G.paths[i]);
  ctx.save();
  ctx.clip(union);
  ctx.drawImage(G.img, 0, 0, IMG_W, IMG_H);
  ctx.restore();
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  for (const i of list) ctx.stroke(G.paths[i]);
  ctx.restore();
}

const HALO = 0.05; // rim width, as a share of the piece size (half of it shows)

function pieceCanvas(i) {
  let cv = G.canvases.get(i);
  if (cv) return cv;
  const p = G.pz.pieces[i], b = p.box, rs = G.rs, path = G.paths[i];
  cv = document.createElement('canvas');
  cv.width = Math.ceil(b.w * rs);
  cv.height = Math.ceil(b.h * rs);
  const ctx = cv.getContext('2d');
  ctx.setTransform(rs, 0, 0, rs, -b.x * rs, -b.y * rs);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 0.035 * b.w * rs;
  ctx.shadowOffsetY = 0.018 * b.w * rs;
  ctx.fillStyle = '#000';
  ctx.fill(path);
  ctx.restore();
  // A faint light rim just outside the cut, so dark pieces stand out on a dark background.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = HALO * G.pz.s;
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.stroke(path);
  ctx.restore();
  ctx.save();
  ctx.clip(path);
  const img = G.img, fx = img.naturalWidth / IMG_W, fy = img.naturalHeight / IMG_H;
  const sx = Math.max(0, b.x), sy = Math.max(0, b.y);
  const ex = Math.min(IMG_W, b.x + b.w), ey = Math.min(IMG_H, b.y + b.h);
  ctx.drawImage(img, sx * fx, sy * fy, (ex - sx) * fx, (ey - sy) * fy, sx, sy, ex - sx, ey - sy);
  // a soft bevel: light on the top-left rim, shade on the bottom-right
  const d = 0.012 * b.w;
  ctx.lineJoin = 'round';
  ctx.translate(d, d);
  ctx.lineWidth = d * 1.8;
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.stroke(path);
  ctx.translate(-2 * d, -2 * d);
  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.stroke(path);
  ctx.restore();
  cv.style.width = b.w + 'px';
  cv.style.height = b.h + 'px';
  G.canvases.set(i, cv);
  return cv;
}

// ---------- Tray ----------
let io = null;
function buildTray() {
  tray.innerHTML = '';
  G.slots.clear();
  io?.disconnect();
  io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) fillSlot(en.target);
  }, { root: tray, rootMargin: '0px 320px' });
  const frag = document.createDocumentFragment();
  for (const i of G.st.tray) frag.appendChild(makeSlot(i));
  tray.appendChild(frag);
  tray.scrollLeft = 0;
}

// Test aid: with ?debug in the address, tray pieces are labelled with their number.
const DEBUG = new URLSearchParams(location.search).has('debug');

function makeSlot(i) {
  const el = document.createElement('div');
  el.className = 'slot' + (G.pz.pieces[i].edge ? '' : ' mid');
  el.dataset.i = i;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', DEBUG ? 'Puzzle piece ' + i : 'Puzzle piece');
  G.slots.set(i, el);
  io.observe(el);
  return el;
}

function fillSlot(el) {
  if (!G || el.firstChild) return;
  const i = +el.dataset.i;
  if (G.flying.has(i) || (G.drag && G.drag.i === i)) return;
  const cv = pieceCanvas(i);
  cv.style.transform = '';
  cv.style.width = G.pz.pieces[i].box.w * G.ts + 'px';
  cv.style.height = G.pz.pieces[i].box.h * G.ts + 'px';
  el.appendChild(cv);
}

function removeSlot(i) {
  const el = G.slots.get(i);
  if (el) { io.unobserve(el); el.remove(); G.slots.delete(i); }
  const pos = G.st.tray.indexOf(i);
  if (pos >= 0) G.st.tray.splice(pos, 1);
  return pos;
}

// Move a piece's slot to another place in the tray.
function moveSlot(i, pos) {
  const el = G.slots.get(i);
  const cur = G.st.tray.indexOf(i);
  if (cur < 0 || !el) return el;
  G.st.tray.splice(cur, 1);
  pos = Math.max(0, Math.min(pos > cur ? pos - 1 : pos, G.st.tray.length));
  G.st.tray.splice(pos, 0, i);
  const after = G.st.tray[pos + 1];
  const ref = after !== undefined ? G.slots.get(after) : null;
  if (ref !== el) tray.insertBefore(el, ref || null);
  return el;
}

// ---------- Layout & board drawing ----------
function layout(reset) {
  if (!G) return;
  const r = area.getBoundingClientRect();
  G.A = r;
  const changed = r.width !== G.aw || r.height !== G.ah;
  G.aw = r.width;
  G.ah = r.height;
  board.width = Math.round(r.width * G.dpr);
  board.height = Math.round(r.height * G.dpr);
  G.k = Math.min((r.width - 16) / IMG_W, (r.height - 16) / IMG_H);
  if (reset || changed) { G.S = G.k; }
  clampView();
  requestDraw();
}

function clampView() {
  const M = 24, bw = IMG_W * G.S, bh = IMG_H * G.S;
  G.ox = bw <= G.aw ? (G.aw - bw) / 2 : Math.min(M, Math.max(G.aw - bw - M, G.ox));
  G.oy = bh <= G.ah ? (G.ah - bh) / 2 : Math.min(M, Math.max(G.ah - bh - M, G.oy));
}

let drawQueued = false;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(draw);
}

function draw(now) {
  drawQueued = false;
  if (!G) return;
  now = now || performance.now();
  const ctx = bctx, d = G.dpr, S = G.S;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, board.width, board.height);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  const bw = IMG_W * S, bh = IMG_H * S;
  ctx.fillStyle = '#22262e';
  ctx.fillRect(G.ox, G.oy, bw, bh);
  ctx.strokeStyle = '#3d434f';
  ctx.lineWidth = 1;
  ctx.strokeRect(G.ox - 0.5, G.oy - 0.5, bw + 1, bh + 1);
  ctx.imageSmoothingQuality = 'high';
  if (G.clean) {
    ctx.drawImage(G.clean, G.ox, G.oy, bw, bh);
    if (G.fade) {
      const p = Math.min(1, (now - G.fade.t0) / 600);
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(G.fade.c, G.ox, G.oy, bw, bh);
      ctx.globalAlpha = 1;
      if (p >= 1) G.fade = null;
    }
  } else {
    // The faint picture under the pieces, when that view is on.
    if (ghostOn && G.img) {
      ctx.globalAlpha = GHOST_ALPHA;
      ctx.drawImage(G.img, G.ox, G.oy, bw, bh);
      ctx.globalAlpha = 1;
    }
    if (G.placed) ctx.drawImage(G.placed, G.ox, G.oy, bw, bh);
  }
  if (G.img && !G.complete) {
    ctx.save();
    ctx.setTransform(d * S, 0, 0, d * S, d * G.ox, d * G.oy);
    for (const g of G.st.loose) if (!g.lifted) drawGroup(ctx, g);
    ctx.restore();
  }
  if (G.peek && G.img) {
    ctx.globalAlpha = 0.92;
    ctx.drawImage(G.img, G.ox, G.oy, bw, bh);
    ctx.globalAlpha = 1;
  }
  drawEffects(ctx, now);
  if (G.fx.length || G.fade) requestDraw();
}

// Each piece's light rim shows only around the group's outside: the pieces are
// drawn once, then their bodies again on top so no rim crosses a joined seam.
function drawGroup(ctx, g, dx = g.t[0], dy = g.t[1]) {
  for (const i of g.m) {
    const b = G.pz.pieces[i].box;
    ctx.drawImage(pieceCanvas(i), b.x + dx, b.y + dy, b.w, b.h);
  }
  if (g.m.length < 2) return;
  for (const i of g.m) {
    const b = G.pz.pieces[i].box;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.clip(G.paths[i]);
    ctx.drawImage(pieceCanvas(i), b.x, b.y, b.w, b.h);
    ctx.restore();
  }
}

// A group drawn onto its own canvas, so it can be dragged above everything else.
function groupCanvas(g) {
  if (g.m.length === 1) {
    const i = g.m[0], b = G.pz.pieces[i].box, cv = pieceCanvas(i);
    cv.style.width = b.w + 'px';
    cv.style.height = b.h + 'px';
    return { cv, x0: b.x, y0: b.y };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of g.m) {
    const b = G.pz.pieces[i].box;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  const rs = G.rs, cv = document.createElement('canvas');
  cv.width = Math.ceil((x1 - x0) * rs);
  cv.height = Math.ceil((y1 - y0) * rs);
  const ctx = cv.getContext('2d');
  ctx.setTransform(rs, 0, 0, rs, -x0 * rs, -y0 * rs);
  drawGroup(ctx, g, 0, 0);
  cv.style.width = (x1 - x0) + 'px';
  cv.style.height = (y1 - y0) + 'px';
  return { cv, x0, y0 };
}

// The loose group a piece is in, if any.
function groupOf(i) {
  for (const g of G.st.loose) if (g.m.includes(i)) return g;
  return null;
}

function drawEffects(ctx, now) {
  if (!G.fx.length) return;
  const d = G.dpr, S = G.S;
  ctx.save();
  ctx.setTransform(d * S, 0, 0, d * S, d * G.ox, d * G.oy);
  ctx.lineJoin = 'round';
  G.fx = G.fx.filter((f) => {
    const dur = f.kind === 'place' ? 700 : f.kind === 'touch' ? 520 : 1100;
    const p = (now - f.t0) / dur;
    if (p < 0) return true;
    if (p >= 1) return false;
    if (f.kind === 'all') { sheen(ctx, null, { x: 0, y: 0, w: IMG_W, h: IMG_H }, p, 0.32); return true; }
    const path = G.paths[f.i], box = G.pz.pieces[f.i].box;
    const peak = f.kind === 'place' ? 0.95 : 0.7;
    const lg = G.st.placed.has(f.i) ? null : groupOf(f.i);
    if (lg) { ctx.save(); ctx.translate(lg.t[0], lg.t[1]); }
    const a = peak * (p < 0.12 ? p / 0.12 : Math.pow(1 - (p - 0.12) / 0.88, 1.6));
    ctx.save();
    ctx.shadowColor = `rgba(255,226,150,${a})`;
    ctx.shadowBlur = 14 * d;
    ctx.strokeStyle = `rgba(255,246,220,${a})`;
    ctx.lineWidth = 2.2 / S;
    ctx.stroke(path);
    ctx.restore();
    if (f.kind === 'place') sheen(ctx, path, box, p, 0.5);
    if (lg) ctx.restore();
    return true;
  });
  ctx.restore();
}

// A band of light passing once across a piece (or the whole picture).
function sheen(ctx, path, b, p, alpha) {
  const c = -0.25 + 1.5 * p, w = 0.2;
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  const stop = (t, a) => { if (t >= 0 && t <= 1) g.addColorStop(t, `rgba(255,255,255,${a})`); };
  g.addColorStop(0, 'rgba(255,255,255,0)');
  stop(c - w, 0);
  stop(c, alpha);
  stop(c + w, 0);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  if (c < 0 || c > 1) return;
  ctx.save();
  if (path) ctx.clip(path);
  ctx.fillStyle = g;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.restore();
}

// ---------- Dragging pieces ----------
// Anything let go below this line goes back into the tray.
function trayTop() {
  return (bar.hidden ? tray : bar).getBoundingClientRect().top;
}

// Keep a group inside the part of the board you can see.
function keepInView(g) {
  const pz = G.pz, S = G.S;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of g.m) {
    const p = pz.pieces[i];
    x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0);
    x1 = Math.max(x1, p.x0 + pz.cw); y1 = Math.max(y1, p.y0 + pz.ch);
  }
  const vx0 = Math.max(0, -G.ox / S), vy0 = Math.max(0, -G.oy / S);
  const vx1 = Math.min(pz.W, (G.aw - G.ox) / S), vy1 = Math.min(pz.H, (G.ah - G.oy) / S);
  const fit = (t, a, b, lo, hi) => (b - a > hi - lo ? t : Math.min(hi - b, Math.max(lo - a, t)));
  g.t = [fit(g.t[0], x0, x1, vx0, vx1), fit(g.t[1], y0, y1, vy0, vy1)];
}
function setXform(cv, x, y, s) {
  cv.style.transform = `translate3d(${x}px,${y}px,0) scale(${s})`;
}

// Where a dragged piece sits, drawn at scale s: its cell centre a little above the finger.
function dragSpot(fx, fy, f, s = G.S) {
  const pz = G.pz;
  const lift = Math.max(44, 0.5 * pz.ch * s + 30) * (f === undefined ? 1 : f);
  return { x: fx - (pz.pad + pz.cw / 2) * s, y: fy - lift - (pz.pad + pz.ch / 2) * s };
}

// A held tray piece is shown a bit bigger so its picture is easy to see. It shrinks
// back to board size as the finger moves up from the tray toward the puzzle.
const GROW = 1.3, SHRINK_PX = 140;
function heldScale(fy) {
  const k = Math.max(0, Math.min(1, 1 - (trayTop() - fy) / SHRINK_PX));
  const e = k * k * (3 - 2 * k);
  return G.S * (1 + (GROW - 1) * e);
}

function boardSpot(i) {
  const b = G.pz.pieces[i].box;
  return { x: G.A.left + G.ox + b.x * G.S, y: G.A.top + G.oy + b.y * G.S };
}

function pickUp(i, e) {
  setPeek(false);
  // The slot keeps its space but goes invisible: iOS keeps sending this touch to the
  // node it started on, and the row doesn't shuffle under the finger.
  const el = G.slots.get(i);
  if (el) el.classList.add('lifted');
  const pos = G.st.tray.indexOf(i);
  const cv = pieceCanvas(i);
  cv.style.width = G.pz.pieces[i].box.w + 'px';
  cv.style.height = G.pz.pieces[i].box.h + 'px';
  dragLayer.appendChild(cv);
  const t0 = performance.now();
  const x0 = e.x0 ?? e.clientX, y0 = e.y0 ?? e.clientY;
  G.drag = { i, id: e.pointerId, cv, pos, t0, x0, y0, far: 0, fx: e.clientX, fy: e.clientY, s: G.ts };
  G.drag.at = dragSpot(e.clientX, e.clientY, 0, G.ts);
  setXform(cv, G.drag.at.x, G.drag.at.y, G.ts);
  // The piece starts at tray size under the finger, then grows and floats up above it.
  const dr = G.drag;
  const rise = () => {
    if (!G || G.drag !== dr) return;
    placeDrag(dr);
    if (performance.now() - dr.t0 < LIFT_MS) requestAnimationFrame(rise);
  };
  requestAnimationFrame(rise);
}

const LIFT_MS = 160;
function placeDrag(dr) {
  const p = Math.min(1, (performance.now() - dr.t0) / LIFT_MS);
  const e = 1 - Math.pow(1 - p, 3);
  dr.s = G.ts + (heldScale(dr.fy) - G.ts) * e;
  dr.at = dragSpot(dr.fx, dr.fy, e, dr.s);
  setXform(dr.cv, dr.at.x, dr.at.y, dr.s);
}

function moveDrag(e) {
  const dr = G.drag;
  dr.fx = e.clientX;
  dr.fy = e.clientY;
  dr.far = Math.max(dr.far, Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0));
  placeDrag(dr);
}

function dropDrag() {
  const dr = G.drag;
  G.drag = null;
  const pz = G.pz;
  // Where the middle of the piece was, just as it was drawn, measured from the middle
  // of its own spot on the board.
  const cx = (dr.at.x + (pz.pad + pz.cw / 2) * dr.s - G.A.left - G.ox) / G.S;
  const cy = (dr.at.y + (pz.pad + pz.ch / 2) * dr.s - G.A.top - G.oy) / G.S;
  const t = centreShift(pz, dr.i, cx, cy);
  // A piece whose middle is near its spot (or lined up with a neighbour) goes in,
  // even when the finger is down over the tray, as it is for bottom-edge pieces.
  const fits = dr.far >= 10 && (homeSnaps(pz, t) || findJoin(pz, [dr.i], t, G.st.loose));
  if (!fits && dr.fy > trayTop()) {
    // A touch that barely moved puts the piece back where it was.
    returnToTray(dr.i, dr.cv, dr.at, dr.far < 10 ? dr.pos : trayIndexAt(dr.fx, dr.fy), dr.s);
    return;
  }
  // Anywhere on the board: the piece stays where it was let go, at board size,
  // centred where the held piece was.
  dr.cv.remove();
  removeSlot(dr.i);
  const g = { t, m: [dr.i] };
  if (!fits) keepInView(g);
  G.st.loose.push(g);
  settle(g);
}

// A group was let go: keep it on the board, then lock it in if it's at its spot,
// or join it to a loose group holding a neighbour if it's lined up with one.
function settle(g) {
  if (!G) return;
  g.t = clampShift(G.pz, g.m, g.t);
  if (homeSnaps(G.pz, g.t)) {
    slide(g, [0, 0], 120, () => {
      G.st.loose = G.st.loose.filter((o) => o !== g);
      placeMany(g.m);
    });
    return;
  }
  const other = findJoin(G.pz, g.m, g.t, G.st.loose.filter((o) => o !== g));
  if (other) {
    slide(g, other.t, 120, () => {
      const glow = seam(G.pz, g.m, other.m);
      other.m.push(...g.m);
      G.st.loose = G.st.loose.filter((o) => o !== g && o !== other);
      G.st.loose.push(other);
      const now = performance.now();
      for (const i of glow) G.fx.push({ i, kind: 'touch', t0: now });
      for (const i of glow) if (g.m.includes(i)) for (const n of neighbors(G.pz, i)) if (G.st.placed.has(n)) G.fx.push({ i: n, kind: 'touch', t0: now });
      settle(other);
    });
    return;
  }
  saveState(store, G.pz, G.st);
  requestDraw();
}

// Glide a loose group to a new shift on the board.
function slide(g, to, dur, done) {
  const from = g.t.slice(), t0 = performance.now(), gg = G, token = {};
  g.anim = token;
  const step = (now) => {
    if (G !== gg || g.anim !== token) return;
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    g.t = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
    requestDraw();
    if (p < 1) requestAnimationFrame(step);
    else { g.anim = null; done(); }
  };
  requestAnimationFrame(step);
}

function trayIndexAt(x, y) {
  const r = tray.getBoundingClientRect();
  const slotW = r.height > 0 ? tray.firstElementChild?.getBoundingClientRect().width || 76 : 76;
  const visible = [...G.slots.values()].filter((el) => !el.hidden && el.offsetParent !== null);
  let best = G.st.tray.length, bestD = Infinity;
  for (const el of visible) {
    const sr = el.getBoundingClientRect();
    const dd = Math.hypot(sr.left + slotW / 2 - x, sr.top + sr.height / 2 - y);
    if (dd < bestD) { bestD = dd; best = G.st.tray.indexOf(+el.dataset.i); }
  }
  return best;
}

function returnToTray(i, cv, from, pos, s0 = G.S) {
  const el = pos >= 0 ? moveSlot(i, pos) : G.slots.get(i);
  G.flying.add(i);
  el.hidden = false;
  el.classList.remove('lifted');
  const sr = el.getBoundingClientRect();
  const b = G.pz.pieces[i].box;
  const to = { x: sr.left + (sr.width - b.w * G.ts) / 2, y: sr.top + (sr.height - b.h * G.ts) / 2 };
  flyTo(cv, from, s0, to, G.ts, 140, () => {
    G.flying.delete(i);
    if (!G.slots.has(i)) return;
    fillSlot(el);
    if (pos >= 0) saveState(store, G.pz, G.st);
  });
}

function flyTo(cv, from, s0, to, s1, dur, done) {
  const t0 = performance.now();
  const g = G;
  const step = (now) => {
    if (G !== g) { cv.remove(); return; }
    const p = Math.min(1, (now - t0) / dur);
    const e = dur > 200 ? (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2) : 1 - Math.pow(1 - p, 3);
    setXform(cv, from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, s0 + (s1 - s0) * e);
    if (p < 1) requestAnimationFrame(step);
    else done();
  };
  requestAnimationFrame(step);
}

function place(i, cv) {
  if (!G) return;
  cv.remove();
  G.flying.delete(i);
  placeMany([i]);
}

// Lock pieces into their spots, with the glow and sheen.
function placeMany(list) {
  if (!G) return;
  const step = G.st.placed.size;
  // Record the pieces as placed and save first, so nothing below can lose them.
  for (const i of list) {
    const k = G.st.tray.indexOf(i);
    if (k >= 0) G.st.tray.splice(k, 1);
    G.st.placed.add(i);
  }
  G.st.loose = G.st.loose.filter((o) => !o.m.some((i) => G.st.placed.has(i)));
  saveState(store, G.pz, G.st);
  $('count').textContent = `${G.st.placed.size}/${G.pz.pieces.length}`;
  const now = performance.now();
  for (const i of list) {
    if (G.slots.has(i)) removeSlot(i);
    G.canvases.delete(i);
    G.fx.push({ i, kind: 'place', t0: now });
  }
  try { paintPlaced(list); } catch { /* drawn again on the next open */ }
  const fresh = new Set(list);
  for (const i of list) for (const n of neighbors(G.pz, i)) if (G.st.placed.has(n) && !fresh.has(n)) G.fx.push({ i: n, kind: 'touch', t0: now + 60 });
  playSound(soundMode, step);
  if (G.edges && !G.st.tray.some((k) => G.pz.pieces[k].edge)) setEdges(false);
  requestDraw();
  if (G.st.placed.size === G.pz.pieces.length) finish();
}

function finish() {
  G.complete = true;
  G.clean = cleanImage();
  G.fade = { c: G.placed, t0: performance.now() + 500 };
  G.fx.push({ kind: 'all', t0: performance.now() + 450 });
  setTimeout(() => { if (G && G.complete) showDone(); }, 650);
  // The reward: a stretch of the Canon and a word of praise over the picture.
  // Nothing is blocked, so they can look at the picture or move on any time.
  finale(soundMode);
  const g = G;
  setTimeout(() => { if (G === g) showPraise(); }, 700);
  requestDraw();
}

let praiseTimer = 0;
function showPraise() {
  const i = (parseInt(store.getItem('jiggy:praise') || '-1', 10) || 0) + 1;
  try { store.setItem('jiggy:praise', String(i)); } catch { /* ignore */ }
  const p = praiseAt(i, G.pz.pieces.length);
  $('praise-big').textContent = p.big;
  $('praise-small').textContent = p.small;
  const el = $('praise');
  el.classList.remove('out');
  el.hidden = false;
  clearTimeout(praiseTimer);
  praiseTimer = setTimeout(() => hidePraise(), 8000);
}
function hidePraise(now) {
  clearTimeout(praiseTimer);
  const el = $('praise');
  if (el.hidden) return;
  if (now) { el.hidden = true; return; }
  el.classList.add('out');
  praiseTimer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 600);
}
// Any tap clears the praise early, so the whole picture shows.
document.addEventListener('pointerdown', () => { if (!$('praise').hidden && !$('praise').classList.contains('out')) hidePraise(); }, true);

function showDone() {
  tray.hidden = true;
  bar.hidden = true;
  setEdges(false);
  $('done').hidden = false;
}

// ---------- Hint, preview, edges ----------
function hint() {
  if (!G || !G.img || G.complete || G.drag || G.bdrag) return;
  const free = G.st.tray.filter((k) => !G.flying.has(k));
  const edgeOnly = G.edges ? free.filter((k) => G.pz.pieces[k].edge) : [];
  const choice = pickHint(G.pz, G.st.placed, edgeOnly.length ? edgeOnly : free);
  if (choice < 0) {
    // Nothing left in the tray: send the biggest loose group home instead.
    const g = G.st.loose.filter((o) => !o.anim).sort((a, b) => b.m.length - a.m.length)[0];
    if (!g) return;
    setPeek(false);
    slide(g, [0, 0], 380, () => {
      G.st.loose = G.st.loose.filter((o) => o !== g);
      placeMany(g.m);
    });
    return;
  }
  setPeek(false);
  const el = G.slots.get(choice);
  const b = G.pz.pieces[choice].box;
  const tr = tray.getBoundingClientRect();
  let from;
  if (el && el.firstChild) {
    const r = el.firstChild.getBoundingClientRect();
    const inView = r.right > tr.left && r.left < tr.right;
    from = inView ? { x: r.left, y: r.top } : null;
  }
  if (!from) from = { x: tr.left + tr.width / 2 - (b.w * G.ts) / 2, y: tr.top + 8 };
  if (el) el.hidden = true;
  G.flying.add(choice);
  const cv = pieceCanvas(choice);
  cv.style.width = b.w + 'px';
  cv.style.height = b.h + 'px';
  dragLayer.appendChild(cv);
  setXform(cv, from.x, from.y, G.ts);
  flyTo(cv, from, G.ts, boardSpot(choice), G.S, 380, () => place(choice, cv));
}

function setPeek(on) {
  if (!G) return;
  G.peek = on;
  $('peek').classList.toggle('on', on);
  requestDraw();
}

// Second view: the picture shown faintly under the board, with every piece still
// there to play. It stays on, across puzzles, until turned off.
const GHOST_ALPHA = 0.3;
let ghostOn = store.getItem('jiggy:ghost') === '1';
function setGhost(on) {
  ghostOn = on;
  try { store.setItem('jiggy:ghost', on ? '1' : '0'); } catch { /* ignore */ }
  $('ghost').classList.toggle('on', on);
  requestDraw();
}

function setEdges(on) {
  if (!G) return;
  G.edges = on;
  $('edges').classList.toggle('on', on);
  tray.classList.toggle('edges', on);
  if (on) tray.scrollLeft = 0;
}

// ---------- Input ----------
let trayPress = null;
let glide = 0;

// Is the touch on the piece itself (with a little give), or on the space around it?
function onPiece(slot, x, y) {
  const i = +slot.dataset.i, p = G.pz.pieces[i], b = p.box, ts = G.ts, pz = G.pz;
  const sr = slot.getBoundingClientRect();
  const px = b.x + (x - (sr.left + (sr.width - b.w * ts) / 2)) / ts;
  const py = b.y + (y - (sr.top + (sr.height - b.h * ts) / 2)) / ts;
  const give = 0.3 * pz.s;
  if (px > p.x0 - give && px < p.x0 + pz.cw + give && py > p.y0 - give && py < p.y0 + pz.ch + give) return true;
  return hitCtx.isPointInPath(G.paths[i], px, py);
}

// A sideways swipe anywhere on the tray slides the row. A piece is picked up by
// holding it for a moment or by drawing it upward; once picked up it stays with the
// finger until it is let go.
const HOLD_MS = 200, DECIDE_PX = 9;
tray.addEventListener('pointerdown', (e) => {
  if (!G || !G.img || G.drag || G.bdrag || G.complete) return;
  if (trayPress) clearTimeout(trayPress.timer);
  cancelAnimationFrame(glide);
  e.preventDefault();
  const slot = e.target.closest('.slot');
  let piece = -1;
  if (slot && !slot.classList.contains('lifted') && slot.firstChild && !G.flying.has(+slot.dataset.i) && onPiece(slot, e.clientX, e.clientY)) piece = +slot.dataset.i;
  const tp = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, sl: tray.scrollLeft, trail: [[performance.now(), e.clientX]], piece, mode: piece >= 0 ? 'wait' : 'scroll', timer: 0 };
  if (piece >= 0) tp.timer = setTimeout(() => grabFromPress(tp), HOLD_MS);
  trayPress = tp;
});

function grabFromPress(tp) {
  if (trayPress !== tp || tp.mode !== 'wait' || !G || G.drag || G.bdrag) return;
  clearTimeout(tp.timer);
  trayPress = null;
  if (!G.slots.has(tp.piece) || G.flying.has(tp.piece)) return;
  pickUp(tp.piece, { pointerId: tp.id, clientX: tp.lx, clientY: tp.ly, x0: tp.x, y0: tp.y });
}

window.addEventListener('pointermove', (e) => {
  if (!G) return;
  if (G.drag && e.pointerId === G.drag.id) { moveDrag(e); return; }
  if (G.bdrag && e.pointerId === G.bdrag.id) { moveBoardDrag(e); return; }
  const tp = trayPress;
  if (!tp || e.pointerId !== tp.id) return;
  tp.lx = e.clientX;
  tp.ly = e.clientY;
  if (tp.mode === 'wait') {
    const dx = e.clientX - tp.x, dy = e.clientY - tp.y;
    if (Math.hypot(dx, dy) < DECIDE_PX) return;
    // Mostly upward: pick the piece up. Anything else: slide the row.
    if (dy < 0 && -dy > Math.abs(dx) * 0.6) { grabFromPress(tp); if (G.drag) moveDrag(e); return; }
    clearTimeout(tp.timer);
    tp.mode = 'scroll';
  }
  tray.scrollLeft = tp.sl - (e.clientX - tp.x);
  tp.trail.push([performance.now(), e.clientX]);
  if (tp.trail.length > 6) tp.trail.shift();
}, { passive: true });

// Let a swipe carry on a little after the finger lifts.
function coast(tp) {
  const now = performance.now();
  const recent = tp.trail.filter(([t]) => now - t < 100);
  if (recent.length < 2) return;
  const [t1, x1] = recent[0], [t2, x2] = recent[recent.length - 1];
  let v = t2 > t1 ? -(x2 - x1) / (t2 - t1) : 0;
  let last = now;
  const step = (t) => {
    const dt = Math.min(32, t - last);
    last = t;
    tray.scrollLeft += v * dt;
    v *= Math.pow(0.994, dt);
    if (Math.abs(v) > 0.03) glide = requestAnimationFrame(step);
  };
  if (Math.abs(v) > 0.1) glide = requestAnimationFrame(step);
}

// ---------- The bar above the tray: shows where you are in the row, drag it to slide ----------
const thumb = bar.querySelector('.thumb');
const INSET = 16;
function barGeom() {
  const track = bar.clientWidth - 2 * INSET;
  const sw = tray.scrollWidth, cw = tray.clientWidth;
  const tw = Math.max(44, Math.min(track, track * (cw / Math.max(sw, 1))));
  return { track, tw, max: Math.max(0, sw - cw) };
}
function updateBar() {
  if (bar.hidden) return;
  const { track, tw, max } = barGeom();
  thumb.style.width = tw + 'px';
  thumb.style.transform = `translateX(${max ? (tray.scrollLeft / max) * (track - tw) : 0}px)`;
  bar.style.opacity = max ? '1' : '0.4';
}
let barRaf = 0;
const queueBar = () => { if (!barRaf) barRaf = requestAnimationFrame(() => { barRaf = 0; updateBar(); }); };
tray.addEventListener('scroll', queueBar, { passive: true });
new MutationObserver(queueBar).observe(tray, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
window.addEventListener('resize', queueBar);

let barPress = null;
function barSeek(x) {
  const { track, tw, max } = barGeom();
  const r = bar.getBoundingClientRect();
  const p = Math.max(0, Math.min(1, (x - r.left - INSET - tw / 2) / Math.max(1, track - tw)));
  tray.scrollLeft = p * max;
}
bar.addEventListener('pointerdown', (e) => {
  if (!G || G.drag || G.bdrag) return;
  cancelAnimationFrame(glide);
  barPress = e.pointerId;
  try { bar.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  barSeek(e.clientX);
});
bar.addEventListener('pointermove', (e) => { if (barPress === e.pointerId) barSeek(e.clientX); });
const barUp = (e) => { if (barPress === e.pointerId) barPress = null; };
bar.addEventListener('pointerup', barUp);
bar.addEventListener('pointercancel', barUp);

function endPointer(e) {
  if (trayPress && e.pointerId === trayPress.id) {
    clearTimeout(trayPress.timer);
    if (trayPress.mode === 'scroll') coast(trayPress);
    trayPress = null;
  }
  if (G && G.drag && e.pointerId === G.drag.id) dropDrag();
  if (G && G.bdrag && e.pointerId === G.bdrag.id) dropBoardDrag(e);
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', (e) => {
  if (trayPress && e.pointerId === trayPress.id) { clearTimeout(trayPress.timer); trayPress = null; }
  if (G && G.drag && e.pointerId === G.drag.id) dropDrag();
  if (G && G.bdrag && e.pointerId === G.bdrag.id) dropBoardDrag(e);
});

// A new first finger means every earlier touch is over, even if the phone never said
// so. Finish anything left hanging, so a lost touch can't leave pieces stuck.
window.addEventListener('pointerdown', (e) => {
  if (!G || !e.isPrimary) return;
  if (trayPress && trayPress.id !== e.pointerId) { clearTimeout(trayPress.timer); trayPress = null; }
  if (G.drag && G.drag.id !== e.pointerId) dropDrag();
  if (G.bdrag && G.bdrag.id !== e.pointerId) {
    const bd = G.bdrag;
    dropBoardDrag({ clientX: bd.fx ?? bd.x0, clientY: bd.fy ?? bd.y0 });
  }
  if (G.pointers.size) { G.pointers.clear(); G.gesture = null; }
}, true);

// ---------- Moving loose pieces on the board ----------
const hitCtx = document.createElement('canvas').getContext('2d');

// The loose group under a point on screen, topmost first.
function groupAt(cx, cy) {
  const bx = (cx - G.A.left - G.ox) / G.S, by = (cy - G.A.top - G.oy) / G.S;
  const L = G.st.loose, pz = G.pz;
  for (let k = L.length - 1; k >= 0; k--) {
    const g = L[k];
    for (const i of g.m) if (hitCtx.isPointInPath(G.paths[i], bx - g.t[0], by - g.t[1])) return g;
  }
  // A little forgiveness for fingers: the nearest piece whose cell is just under the touch.
  const m = 0.2 * pz.s;
  for (let k = L.length - 1; k >= 0; k--) {
    const g = L[k];
    for (const i of g.m) {
      const p = pz.pieces[i], x = bx - g.t[0], y = by - g.t[1];
      if (x > p.x0 - m && x < p.x0 + pz.cw + m && y > p.y0 - m && y < p.y0 + pz.ch + m) return g;
    }
  }
  return null;
}

function startBoardDrag(g, e) {
  g.anim = null;
  setPeek(false);
  G.st.loose = G.st.loose.filter((o) => o !== g);
  G.st.loose.push(g);
  const bd = { g, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: g.t.slice(), far: 0, moved: false };
  bd.from = () => ({ x: G.A.left + G.ox + (bd.x0b + g.t[0]) * G.S, y: G.A.top + G.oy + (bd.y0b + g.t[1]) * G.S });
  G.bdrag = bd;
  requestDraw();
}

function moveBoardDrag(e) {
  const bd = G.bdrag;
  const dx = e.clientX - bd.x0, dy = e.clientY - bd.y0;
  bd.far = Math.max(bd.far, Math.hypot(dx, dy));
  if (!bd.moved && bd.far < 4) return;
  if (!bd.moved) {
    // Lift the group off the board onto its own layer, above the tray and everything else.
    const gc = groupCanvas(bd.g);
    bd.cv = gc.cv; bd.x0b = gc.x0; bd.y0b = gc.y0;
    dragLayer.appendChild(bd.cv);
    bd.g.lifted = true;
  }
  bd.moved = true;
  bd.fx = e.clientX;
  bd.fy = e.clientY;
  // Ease the piece up above the finger as it starts to move, so it stays in view.
  const lift = Math.max(44, 0.5 * G.pz.ch * G.S + 30) * Math.min(1, bd.far / 30);
  bd.g.t = [bd.t0[0] + dx / G.S, bd.t0[1] + (dy - lift) / G.S];
  setXform(bd.cv, bd.from().x, bd.from().y, G.S);
  requestDraw();
}

function dropBoardDrag(e) {
  const bd = G.bdrag;
  G.bdrag = null;
  if (!bd.moved) { saveState(store, G.pz, G.st); return; }
  const g = bd.g;
  g.lifted = false;
  // Judge by the middle of the piece: near its spot, or lined up with a neighbour, it goes in.
  const fits = homeSnaps(G.pz, g.t) || findJoin(G.pz, g.m, g.t, G.st.loose.filter((o) => o !== g));
  if (!fits && g.m.length === 1 && e.clientY > trayTop()) {
    // A single piece dropped on the tray flies back into it, where you can see it land.
    const i = g.m[0];
    G.st.loose = G.st.loose.filter((o) => o !== g);
    const pos = Math.max(0, Math.min(trayIndexAt(e.clientX, e.clientY), G.st.tray.length));
    G.st.tray.splice(pos, 0, i);
    const el = makeSlot(i);
    const after = G.st.tray[pos + 1];
    tray.insertBefore(el, after !== undefined ? G.slots.get(after) || null : null);
    returnToTray(i, bd.cv, bd.from(), -1);
    saveState(store, G.pz, G.st);
    requestDraw();
    return;
  }
  bd.cv.remove();
  if (!fits) keepInView(g);
  settle(g);
}

function addToTray(i, pos) {
  pos = Math.max(0, Math.min(pos, G.st.tray.length));
  G.st.tray.splice(pos, 0, i);
  const el = makeSlot(i);
  const after = G.st.tray[pos + 1];
  tray.insertBefore(el, after !== undefined ? G.slots.get(after) || null : null);
  fillSlot(el);
}

// Board: pinch to zoom, drag to pan when zoomed, double-tap to zoom in or out.
area.addEventListener('pointerdown', (e) => {
  if (!G || G.drag || G.bdrag) return;
  if (!G.pointers.size && G.img && !G.complete) {
    const g = groupAt(e.clientX, e.clientY);
    if (g) {
      try { area.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      G.lastTap = null;
      startBoardDrag(g, e);
      return;
    }
  }
  area.setPointerCapture(e.pointerId);
  G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  startGesture();
  if (G.pointers.size === 1) {
    const now = performance.now(), lt = G.lastTap;
    if (lt && now - lt.t < 300 && Math.hypot(lt.x - e.clientX, lt.y - e.clientY) < 30) {
      G.lastTap = null;
      zoomAt(e.clientX, e.clientY, G.S > G.k * 1.05 ? G.k : G.k * 2.2);
    } else G.lastTap = { t: now, x: e.clientX, y: e.clientY };
  }
});
area.addEventListener('pointermove', (e) => {
  if (!G || !G.pointers.has(e.pointerId) || G.drag || G.bdrag) return;
  G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const gs = G.gesture;
  if (!gs) return;
  const pts = [...G.pointers.values()];
  if (pts.length >= 2 && gs.d0) {
    const m = mid(pts), dd = dist(pts);
    const S = Math.min(G.k * 4.5, Math.max(G.k, gs.S0 * dd / gs.d0));
    const ix = (gs.m0.x - G.A.left - gs.ox0) / gs.S0, iy = (gs.m0.y - G.A.top - gs.oy0) / gs.S0;
    G.S = S;
    G.ox = m.x - G.A.left - ix * S;
    G.oy = m.y - G.A.top - iy * S;
  } else if (pts.length === 1 && G.S > G.k * 1.01) {
    G.ox = gs.ox0 + pts[0].x - gs.m0.x;
    G.oy = gs.oy0 + pts[0].y - gs.m0.y;
  } else return;
  clampView();
  requestDraw();
});
const liftPointer = (e) => {
  if (!G) return;
  G.pointers.delete(e.pointerId);
  startGesture();
};
area.addEventListener('pointerup', liftPointer);
area.addEventListener('pointercancel', liftPointer);

function startGesture() {
  const pts = [...G.pointers.values()];
  if (!pts.length) { G.gesture = null; return; }
  G.gesture = { m0: mid(pts), d0: pts.length >= 2 ? dist(pts) : 0, S0: G.S, ox0: G.ox, oy0: G.oy };
}
const mid = (p) => ({ x: (p[0].x + p[p.length - 1].x) / 2, y: (p[0].y + p[p.length - 1].y) / 2 });
const dist = (p) => Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y));

function zoomAt(cx, cy, S1) {
  const S0 = G.S, ox0 = G.ox, oy0 = G.oy;
  const ix = (cx - G.A.left - ox0) / S0, iy = (cy - G.A.top - oy0) / S0;
  const t0 = performance.now(), g = G;
  const step = (now) => {
    if (G !== g) return;
    const p = Math.min(1, (now - t0) / 180), e = 1 - Math.pow(1 - p, 3);
    G.S = S0 + (S1 - S0) * e;
    G.ox = cx - G.A.left - ix * G.S;
    G.oy = cy - G.A.top - iy * G.S;
    clampView();
    requestDraw();
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

$('hint').addEventListener('click', hint);
$('peek').addEventListener('click', () => G && G.img && setPeek(!G.peek));
$('ghost').addEventListener('click', () => G && setGhost(!ghostOn));
$('edges').addEventListener('click', () => G && !G.complete && setEdges(!G.edges));
$('back').addEventListener('click', () => {
  if (history.state && history.state.jiggy !== undefined) history.back();
  else closeGame(true);
});
$('next').addEventListener('click', () => {
  const sum = summaries(store);
  let n = G ? G.n : 0;
  for (let k = 1; k <= PHOTOS.length; k++) {
    const m = (n + k) % PHOTOS.length;
    if (sum[PHOTOS[m][0]] !== 100) { n = m; break; }
  }
  openPuzzle(n, false);
  history.replaceState({ jiggy: n }, '');
});
$('again').addEventListener('click', () => {
  if (!G) return;
  clearState(store, G.pz);
  openPuzzle(G.n, false);
});
window.addEventListener('popstate', () => { if (G) closeGame(true); });
// Save again whenever the app goes into the background or the page is left,
// so an update or iOS closing the app can never cost a move.
const saveNow = () => { if (G && G.st) saveState(store, G.pz, G.st); };
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
// Re-measure whenever the play area changes size, including after the phone is
// turned and turned back (iOS can report the old size on the first resize event).
function relayout() {
  layout(false);
  queueBar();
}
window.addEventListener('resize', relayout);
window.addEventListener('orientationchange', () => {
  for (const ms of [0, 120, 350, 700]) setTimeout(relayout, ms);
});
if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
if ('ResizeObserver' in window) new ResizeObserver(() => relayout()).observe(area);
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- Quote, first-run tips, sound ----------
// A new quote every time a puzzle opens, new or in progress. The count of quotes
// shown is kept on the device so they keep rotating between visits.
let quoteTimer = 0, quoteMode = 'start';
function nextQuoteIndex() {
  const i = (parseInt(store.getItem('jiggy:quote') || '-1', 10) || 0) + 1;
  try { store.setItem('jiggy:quote', String(i)); } catch { /* ignore */ }
  return i;
}
function setQuote(i, flip) {
  if (G) G.qi = i;
  const t = $('quote-text');
  t.textContent = quoteAt(i);
  if (flip) { t.classList.remove('flip'); void t.offsetWidth; t.classList.add('flip'); }
}
function showQuote(mode) {
  clearTimeout(quoteTimer);
  quoteMode = mode;
  const browse = mode === 'browse';
  if (!browse) setQuote(nextQuoteIndex());
  else setQuote(G.qi);
  $('q-prev').hidden = $('q-next').hidden = !browse;
  $('q-tap').textContent = browse ? 'Tap to close' : 'Tap to start';
  document.querySelector('.q-foot').classList.toggle('browse', browse);
  const q = $('quote');
  q.classList.remove('out');
  q.hidden = false;
  if (!browse) quoteTimer = setTimeout(() => hideQuote(), 5000);
}
function hideQuote(now) {
  clearTimeout(quoteTimer);
  const q = $('quote');
  if (q.hidden) return;
  if (now) { q.hidden = true; return; }
  q.classList.add('out');
  setTimeout(() => { q.hidden = true; q.classList.remove('out'); }, 350);
  if (quoteMode === 'start') maybeTour();
}
function browseQuote(step) {
  const i = G.qi + step;
  setQuote(i, true);
  // Quotes read while browsing count as shown, so the next puzzle starts past them.
  const seen = parseInt(store.getItem('jiggy:quote') || '0', 10) || 0;
  if (i > seen) { try { store.setItem('jiggy:quote', String(i)); } catch { /* ignore */ } }
}
$('quote').addEventListener('pointerdown', (e) => {
  e.stopPropagation(); e.preventDefault();
  const arrow = e.target.closest('.q-arrow');
  if (arrow) { browseQuote(arrow.id === 'q-next' ? 1 : -1); return; }
  hideQuote();
});
$('quote-btn').addEventListener('click', () => {
  if (!G) return;
  endTour();
  showQuote('browse');
});

// The first couple of times a device plays, point out what each button does.
const TOUR_TIMES = 2, TIP_MS = 2800;
const TIPS = [
  ['tray', 'Drag a piece up. Swipe the row for more.'],
  ['quote-btn', 'See the quote again, or more'],
  ['edges', 'Show edge pieces only'],
  ['peek', 'Peek at the photo'],
  ['ghost', 'Faint photo under the pieces'],
  ['hint', 'Stuck? This places one piece'],
  ['sound', 'Tap to change the sound'],
];
let tour = null;
function maybeTour() {
  if (!G || tour) return;
  const seen = parseInt(store.getItem('jiggy:tour') || '0', 10) || 0;
  if (seen >= TOUR_TIMES && !/[?&]tour\b/.test(location.search)) return;
  try { store.setItem('jiggy:tour', String(seen + 1)); } catch { /* ignore */ }
  const steps = TIPS.filter(([id]) => !(id === 'tray' && (G.complete || tray.hidden)));
  tour = { steps, k: -1, timer: 0, at: 0, g: G };
  nextTip();
}
function nextTip() {
  if (!tour) return;
  clearTimeout(tour.timer);
  document.querySelectorAll('.icon.pulse').forEach((el) => el.classList.remove('pulse'));
  tour.k++;
  if (tour.k >= tour.steps.length || G !== tour.g) { endTour(); return; }
  const [id, text] = tour.steps[tour.k];
  const target = $(id);
  const tip = $('tip');
  tip.querySelector('.tip-text').textContent = text;
  tip.querySelector('.tip-step').textContent = `${tour.k + 1} of ${tour.steps.length} · tap to go on`;
  tip.hidden = false;
  const r = target.getBoundingClientRect();
  const above = id === 'tray';
  tip.classList.toggle('above', above);
  tip.classList.toggle('below', !above);
  if (!above) target.classList.add('pulse');
  const w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth;
  const cx = above ? r.left + r.width / 2 : r.left + r.width / 2;
  const left = Math.max(8, Math.min(vw - w - 8, cx - w / 2));
  tip.style.left = left + 'px';
  tip.style.top = (above ? r.top - h - 4 : r.bottom + 4) + 'px';
  const off = Math.max(-(w / 2 - 18), Math.min(w / 2 - 18, cx - (left + w / 2)));
  tip.querySelector('.tip-arrow').style.left = off + 'px';
  tour.at = performance.now();
  tour.timer = setTimeout(nextTip, TIP_MS);
}
function endTour() {
  if (tour) clearTimeout(tour.timer);
  tour = null;
  $('tip').hidden = true;
  document.querySelectorAll('.icon.pulse').forEach((el) => el.classList.remove('pulse'));
}
// Any touch moves the tips along (and lets sound play on iPhone).
window.addEventListener('pointerdown', () => {
  unlockSound();
  if (tour && performance.now() - tour.at > 400) nextTip();
}, true);

// Placement sound: deep chime, Canon in D, or off. Tap the speaker to switch.
let soundMode = store.getItem('jiggy:sound');
if (!MODES.includes(soundMode)) soundMode = 'chime';
$('sound').dataset.mode = soundMode;
let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 1400);
}
$('sound').addEventListener('click', () => {
  soundMode = MODES[(MODES.indexOf(soundMode) + 1) % MODES.length];
  try { store.setItem('jiggy:sound', soundMode); } catch { /* ignore */ }
  $('sound').dataset.mode = soundMode;
  toast(MODE_NAMES[soundMode]);
  // Let them hear it straight away.
  playSound(soundMode, G ? Math.max(0, G.st.placed.size - 1) : 0);
});

function closeGame(show) {
  if (!G) return;
  hideQuote(true);
  hidePraise(true);
  stopFinale();
  endTour();
  if (G.drag) G.drag.cv.remove();
  dragLayer.innerHTML = '';
  io?.disconnect();
  tray.innerHTML = '';
  G = null;
  trayPress = null;
  if (show) {
    $('game').hidden = true;
    $('home').inert = false;
    document.body.style.overflow = '';
    refreshCards();
    if (pendingReload) location.reload();
  }
}

$('credits-btn').addEventListener('click', () => { buildCredits(); $('credits').hidden = false; });
$('credits-close').addEventListener('click', () => { $('credits').hidden = true; });
$('credits').addEventListener('click', (e) => { if (e.target.id === 'credits') $('credits').hidden = true; });

// ---------- Updates ----------
let pendingReload = false;
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    if (G) pendingReload = true;
    else location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // Look for a new version on launch and whenever the app comes back to the front.
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}

buildHome();
// Expose a little state for automated checks.
window.__jiggy = { get G() { return G; }, PHOTOS, openPuzzle, hint };
