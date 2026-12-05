// Draws Jiggy's app icons (a light puzzle piece on a warm gradient) as PNGs, no dependencies.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// Piece outline in a unit square: tabs out on top and right, blanks on bottom and left.
function edge(S, E, N, flip) {
  const t = 0.1, uv = [[0,0],[0.2,0],[0.5,-t],[0.5-t,t],[0.5-2*t,3*t],[0.5+2*t,3*t],[0.5+t,t],[0.5,-t],[0.8,0],[1,0]];
  return uv.map(([u, v]) => [S[0] + u * (E[0] - S[0]) + v * flip * N[0], S[1] + u * (E[1] - S[1]) + v * flip * N[1]]);
}
function bez(p0, p1, p2, p3, out) {
  for (let i = 1; i <= 24; i++) {
    const t = i / 24, m = 1 - t;
    out.push([m*m*m*p0[0] + 3*m*m*t*p1[0] + 3*m*t*t*p2[0] + t*t*t*p3[0], m*m*m*p0[1] + 3*m*m*t*p1[1] + 3*m*t*t*p2[1] + t*t*t*p3[1]]);
  }
}
const edges = [
  edge([0,0],[1,0],[0,1],-1), edge([1,0],[1,1],[1,0],1),
  edge([1,1],[0,1],[0,-1],1), edge([0,1],[0,0],[-1,0],-1),
];
const poly = [[0, 0]];
for (const e of edges) for (let k = 0; k < 9; k += 3) bez(e[k], e[k+1], e[k+2], e[k+3], poly);

function inside(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  }
  return c;
}

function icon(size, file) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size * 0.5, off = size * 0.25; // piece body is half the icon, centred
  const P = poly.map(([x, y]) => [off - 0.035 * size + x * scale, off + 0.03 * size + y * scale]);
  const SS = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      let r = 255 * (1 - t) + 236 * t, g = 186 * (1 - t) + 112 * t, b = 92 * (1 - t) + 99 * t;
      let cover = 0, shadow = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
        if (inside(px, py, P)) cover++;
        else if (inside(px, py - size * 0.02, P)) shadow++;
      }
      cover /= SS * SS; shadow /= SS * SS;
      r *= 1 - 0.18 * shadow; g *= 1 - 0.18 * shadow; b *= 1 - 0.18 * shadow;
      r = r * (1 - cover) + 255 * cover; g = g * (1 - cover) + 250 * cover; b = b * (1 - cover) + 242 * cover;
      const o = (y * size + x) * 4;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = 255;
    }
  }
  writeFileSync(file, png(size, size, buf));
}
icon(512, 'icons/icon-512.png');
icon(192, 'icons/icon-192.png');
icon(180, 'icons/apple-touch-icon.png');
