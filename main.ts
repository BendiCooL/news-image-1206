// The World in One Picture — 6 December 2026
// A program that draws one newspaper-style image summing up the world news
// of Sunday 6 December 2026. Written from scratch in this session:
// own PNG encoder, own 5x7 bitmap font, own drawing primitives.
// Node 22, standard library only, no network, fully deterministic.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------------------------------------------------------------- PNG ----
// CRC-32 (IEEE) table, built once from the polynomial.
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(w: number, h: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (1 + w * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- Canvas ----
type RGB = [number, number, number];
class Canvas {
  w: number;
  h: number;
  buf: Uint8Array;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.px(xx, yy, c);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.px(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  // Thick line by stamping small squares along the Bresenham path.
  thickLine(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    const r = Math.floor(t / 2);
    for (;;) {
      this.fillRect(x - r, y - r, t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  fillCircle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y));
      for (let x = -half; x <= half; x++) this.px(cx + x, cy + y, c);
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      this.px(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
    }
  }
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      const edges = [
        [x0, y0, x1, y1],
        [x1, y1, x2, y2],
        [x2, y2, x0, y0],
      ];
      for (const [ax, ay, bx, by] of edges) {
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      if (xs.length >= 2) {
        const lo = Math.min(...xs);
        const hi = Math.max(...xs);
        for (let x = Math.ceil(lo); x <= Math.floor(hi); x++) this.px(x, y, c);
      }
    }
  }
  // Simple even-odd scanline polygon fill.
  fillPolygon(pts: [number, number][], c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) this.px(x, y, c);
      }
    }
  }
}

// --------------------------------------------------------------- Font ----
// Own 5x7 bitmap font. Each glyph is 7 rows of 5 cells ("#" = ink).
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
};

Object.assign(FONT, {
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  "'": ["..#..", "..#..", ".....", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  $: ["..#..", ".####", "#.#.#", ".###.", "..#.#", "####.", "..#.."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  ";": [".....", ".##..", ".##..", ".....", ".##..", ".##..", ".#..."],
});

function drawText(cv: Canvas, text: string, x: number, y: number, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of text) {
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "#") {
          cv.fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
  return cx;
}
function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}
// Wrap text to lines of at most maxWidth px (at the given scale).
function wrapText(text: string, scale: number, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur === "" ? w : cur + " " + w;
    if (textWidth(trial, scale) <= maxWidth || cur === "") {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}
function drawWrapped(cv: Canvas, text: string, x: number, y: number, scale: number, maxWidth: number, c: RGB, lineGap = 3): number {
  const lines = wrapText(text, scale, maxWidth);
  let yy = y;
  for (const ln of lines) {
    drawText(cv, ln, x, yy, scale, c);
    yy += 7 * scale + lineGap;
  }
  return yy;
}
function centerText(cv: Canvas, text: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(cv, text, cx - Math.floor(textWidth(text, scale) / 2), y, scale, c);
}

// ------------------------------------------------------------- Colours ---
const PAPER: RGB = [247, 241, 227];
const NAVY: RGB = [20, 33, 61];
const GOLD: RGB = [201, 162, 39];
const INK: RGB = [26, 26, 26];
const WHITE: RGB = [255, 255, 255];
const TINT: RGB = [243, 234, 216];
const GREY: RGB = [90, 90, 90];

// -------------------------------------------------------- Illustrations --
// Each draws inside the rectangle (x, y, w, h) of a panel's art zone.
function artJet(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [246, 217, 168]);
  cv.fillCircle(x + w - 52, y + 24, 15, [232, 161, 58]);
  // Dunes.
  cv.fillTriangle(x, y + h, x + 190, y + h, x + 60, y + 62, [217, 154, 78]);
  cv.fillTriangle(x + 170, y + h, x + w, y + h, x + 330, y + 58, [201, 138, 62]);
  // Explosion starburst.
  const ex = x + 330;
  const ey = y + 46;
  for (let a = 0; a < 12; a++) {
    const rad = (a * Math.PI) / 6;
    const r = a % 2 === 0 ? 26 : 12;
    cv.thickLine(ex, ey, Math.round(ex + r * Math.cos(rad)), Math.round(ey + r * Math.sin(rad)), 3, [232, 106, 31]);
  }
  cv.fillCircle(ex, ey, 10, [242, 194, 48]);
  // Jet.
  const jx = x + 70;
  const jy = y + 40;
  cv.fillTriangle(jx, jy, jx + 86, jy - 6, jx + 86, jy + 6, [43, 43, 43]);
  cv.fillTriangle(jx + 40, jy - 4, jx + 62, jy - 26, jx + 70, jy - 4, [43, 43, 43]);
  cv.fillTriangle(jx + 40, jy + 4, jx + 62, jy + 26, jx + 70, jy + 4, [43, 43, 43]);
  cv.fillTriangle(jx, jy - 3, jx + 14, jy - 18, jx + 20, jy - 3, [43, 43, 43]);
  // Missile trail.
  cv.thickLine(jx + 88, jy - 5, ex - 22, ey - 14, 2, [120, 120, 120]);
}
function artMine(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [237, 227, 206]);
  cv.fillTriangle(x + 10, y + h, x + 240, y + h, x + 120, y + 8, [138, 123, 99]);
  cv.fillTriangle(x + 210, y + h, x + w - 6, y + h, x + 340, y + 26, [110, 95, 75]);
  // Mine entrance.
  const mx = x + 210;
  const my = y + h - 34;
  cv.fillRect(mx - 2, my - 16, 44, 34, [32, 28, 24]);
  cv.fillCircle(mx + 20, my - 16, 22, [32, 28, 24]);
  cv.fillRect(mx - 2, my - 16, 44, 6, [32, 28, 24]);
  // Gold nuggets.
  const gold: RGB = [232, 178, 44];
  cv.fillCircle(x + 90, y + 52, 5, gold);
  cv.fillCircle(x + 150, y + 30, 4, gold);
  cv.fillCircle(x + 300, y + 62, 5, gold);
  cv.fillCircle(x + 380, y + 44, 4, gold);
  cv.fillCircle(x + 60, y + 76, 4, gold);
  // Pickaxe.
  cv.thickLine(x + 330, y + 66, x + 372, y + 92, 3, [90, 62, 32]);
  cv.thickLine(x + 330, y + 66, x + 316, y + 82, 3, [90, 62, 32]);
  cv.thickLine(x + 330, y + 66, x + 348, y + 84, 3, [90, 62, 32]);
}
function artBars(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [232, 238, 244]);
  const base = y + h - 14;
  cv.fillRect(x + 20, base, w - 40, 2, NAVY);
  // Faint grid.
  for (let g = 1; g <= 3; g++) {
    const gy = base - g * 22;
    for (let gx = x + 20; gx < x + w - 20; gx += 8) cv.px(gx, gy, [180, 190, 200]);
  }
  const bars: [number, number, RGB][] = [
    [70, 22, [122, 155, 184]],
    [150, 44, [90, 127, 166]],
    [230, 68, [179, 64, 42]],
  ];
  for (const [bx, bh, col] of bars) {
    cv.fillRect(x + bx, base - bh, 62, bh, col);
  }
  // Arrow of growth.
  cv.thickLine(x + 330, y + 66, x + 400, y + 18, 4, [179, 64, 42]);
  cv.fillTriangle(x + 400, y + 18, x + 384, y + 16, x + 398, y + 32, [179, 64, 42]);
}
function artWhiteHouse(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [233, 238, 243]);
  cv.fillRect(x, y + h - 14, w, 14, [110, 160, 100]);
  const cx = x + Math.floor(w / 2);
  // Main block and wings.
  cv.fillRect(cx - 110, y + 52, 220, 30, [250, 250, 250]);
  cv.fillRect(cx - 150, y + 60, 40, 22, [238, 238, 238]);
  cv.fillRect(cx + 110, y + 60, 40, 22, [238, 238, 238]);
  // Columns.
  for (const off of [-88, -44, 0, 44, 88]) {
    cv.fillRect(cx + off - 5, y + 52, 10, 30, [210, 214, 220]);
  }
  // Pediment and dome (proper upper semicircle).
  const domePts: [number, number][] = [[cx - 16, y + 32]];
  for (let a = 180; a <= 360; a += 6) {
    const rad = (a * Math.PI) / 180;
    domePts.push([Math.round(cx + 16 * Math.cos(rad)), Math.round(y + 32 + 16 * Math.sin(rad))]);
  }
  domePts.push([cx + 16, y + 32]);
  cv.fillPolygon(domePts, [220, 224, 230]);
  cv.fillTriangle(cx - 70, y + 52, cx + 70, y + 52, cx, y + 30, [240, 240, 240]);
  // Flag.
  cv.thickLine(cx, y + 16, cx, y + 2, 2, NAVY);
  cv.fillRect(cx + 1, y + 4, 22, 12, [179, 64, 42]);
  cv.fillRect(cx + 1, y + 4, 22, 4, [255, 255, 255]);
  cv.fillRect(cx + 1, y + 12, 22, 4, [255, 255, 255]);
}
function artHenna(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [243, 230, 220]);
  const skin: RGB = [217, 160, 107];
  const henna: RGB = [107, 58, 31];
  // Palm and fingers.
  cv.fillRect(x + 150, y + 34, 130, 52, skin);
  cv.fillCircle(x + 150, y + 60, 26, skin);
  cv.fillCircle(x + 280, y + 60, 26, skin);
  for (let f = 0; f < 4; f++) {
    cv.fillRect(x + 162 + f * 30, y + 6, 20, 36, skin);
    cv.fillCircle(x + 172 + f * 30, y + 6, 10, skin);
  }
  // Separate the fingers with thin gaps of the background tint.
  for (let f = 0; f < 3; f++) {
    cv.fillRect(x + 182 + f * 30, y + 8, 10, 34, [243, 230, 220]);
  }
  cv.thickLine(x + 150, y + 70, x + 108, y + 44, 18, skin);
  // Henna dots and swirls on the palm.
  cv.fillCircle(x + 215, y + 60, 7, henna);
  cv.circle(x + 215, y + 60, 14, henna);
  cv.fillCircle(x + 180, y + 76, 3, henna);
  cv.fillCircle(x + 250, y + 76, 3, henna);
  cv.fillCircle(x + 197, y + 44, 3, henna);
  cv.fillCircle(x + 233, y + 44, 3, henna);
  // Paisley teardrop.
  const px = x + 360;
  const py = y + 52;
  cv.fillCircle(px, py, 18, [140, 74, 107]);
  cv.fillTriangle(px - 14, py - 8, px + 14, py - 8, px, py - 34, [140, 74, 107]);
  cv.fillCircle(px, py + 2, 6, [247, 241, 227]);
}
function artGate(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [220, 239, 230]);
  cv.fillCircle(x + w - 70, y + 24, 16, [232, 178, 60]);
  // Ocean.
  cv.fillRect(x, y + h - 22, w, 22, [127, 179, 213]);
  for (let wx = x + 8; wx < x + w - 30; wx += 44) {
    cv.thickLine(wx, y + h - 10, wx + 22, y + h - 10, 2, WHITE);
  }
  // Split temple gate: two stepped pillars.
  const stone: RGB = [154, 139, 122];
  const dark: RGB = [120, 104, 86];
  for (const side of [0, 1]) {
    const gx = x + (side === 0 ? 120 : 250);
    cv.fillRect(gx, y + h - 22, 66, 12, dark);
    cv.fillRect(gx + 6, y + h - 34, 54, 12, stone);
    cv.fillRect(gx + 12, y + h - 46, 42, 12, dark);
    cv.fillRect(gx + 18, y + h - 58, 30, 12, stone);
    cv.fillRect(gx + 22, y + h - 68, 22, 10, dark);
  }
  // Rising arrow.
  cv.thickLine(x + 330, y + 74, x + 420, y + 14, 5, [46, 125, 91]);
  cv.fillTriangle(x + 420, y + 14, x + 400, y + 14, x + 418, y + 32, [46, 125, 91]);
}

// --------------------------------------------------------------- Layout --
interface Panel {
  kicker: string;
  accent: RGB;
  headline: string[];
  body: string;
  art: (cv: Canvas, x: number, y: number, w: number, h: number) => void;
}
const PANELS: Panel[] = [
  {
    kicker: "MIDDLE EAST",
    accent: [179, 64, 42],
    headline: ["COALITION HITS BACK", "AT HOUTHIS"],
    body: "Saudi-led coalition launches a decisive response after Houthi threats to Riyadh.",
    art: artJet,
  },
  {
    kicker: "PAKISTAN",
    accent: [122, 92, 46],
    headline: ["MINE ATTACK KILLS 8"],
    body: "Gunmen storm Barrick's Reko Diq copper-gold mine; an Australian and two South Africans among the dead.",
    art: artMine,
  },
  {
    kicker: "UKRAINE WAR",
    accent: [46, 94, 140],
    headline: ["600,000 RUSSIAN TROOPS", "KILLED, UK SPY CHIEF SAYS"],
    body: "Britain's spy chief puts Russia's dead in Ukraine past 600,000.",
    art: artBars,
  },
  {
    kicker: "UNITED STATES",
    accent: [31, 78, 121],
    headline: ["TRUMP NAMES WALTZ", "PRESS SECRETARY"],
    body: "Trump picks UN envoy Mike Waltz as White House press secretary from 1 January.",
    art: artWhiteHouse,
  },
  {
    kicker: "CULTURE",
    accent: [140, 74, 107],
    headline: ["HENNA JOINS UNESCO", "HERITAGE LIST"],
    body: "Henna recognised as Intangible Cultural Heritage; India's 17th listing.",
    art: artHenna,
  },
  {
    kicker: "INDONESIA",
    accent: [46, 125, 91],
    headline: ["BALI PITCHES $194BN", "INVESTMENT PIPELINE"],
    body: "Indonesia showcases a $194bn investment pipeline at the New Asia Forum in Bali.",
    art: artGate,
  },
];
const FOOTER_LEFT = [
  "Lebanon warns Hezbollah",
  "Gukesh draws game 8, chess worlds",
  "KL Rahul is India's ODI vice-captain",
];
const FOOTER_RIGHT = [
  "China tunnel blaze kills 26",
  "Doha Forum debates AI safety",
  "Modi at police chiefs' meet",
];

function drawPanel(cv: Canvas, p: Panel, x: number, y: number, w: number, h: number): void {
  // Card + border.
  cv.fillRect(x, y, w, h, WHITE);
  cv.fillRect(x, y, w, 2, NAVY);
  cv.fillRect(x, y + h - 2, w, 2, NAVY);
  cv.fillRect(x, y, 2, h, NAVY);
  cv.fillRect(x + w - 2, y, 2, h, NAVY);
  // Kicker strip.
  cv.fillRect(x + 2, y + 2, w - 4, 28, p.accent);
  drawText(cv, p.kicker, x + 14, y + 10, 2, WHITE);
  // Art zone.
  p.art(cv, x + 8, y + 36, w - 16, 96);
  // Headline (scale 3, up to two lines).
  let hy = y + 140;
  for (const ln of p.headline) {
    drawText(cv, ln, x + 14, hy, 3, INK);
    hy += 24;
  }
  // Body (scale 2, wrapped). The font is capitals-only, so render in caps.
  drawWrapped(cv, p.body.toUpperCase(), x + 14, y + 192, 2, w - 28, GREY);
}

function main(): void {
  const W = 1000;
  const H = 1000;
  const cv = new Canvas(W, H, PAPER);
  // Header band.
  cv.fillRect(0, 0, W, 108, NAVY);
  drawText(cv, "THE WORLD IN ONE PICTURE", 24, 26, 4, WHITE);
  const date = "6 DECEMBER 2026";
  drawText(cv, date, W - 24 - textWidth(date, 3), 22, 3, GOLD);
  drawText(cv, "SUNDAY", W - 24 - textWidth("SUNDAY", 2), 58, 2, WHITE);
  cv.fillRect(0, 108, W, 6, GOLD);
  // Panels: 2 columns x 3 rows.
  const pw = 474;
  const ph = 242;
  for (let i = 0; i < PANELS.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawPanel(cv, PANELS[i], 20 + col * (pw + 12), 126 + row * (ph + 12), pw, ph);
  }
  // Footer band: six more stories.
  cv.fillRect(0, 888, W, 100, NAVY);
  drawText(cv, "ALSO TODAY", 24, 900, 2, GOLD);
  for (let r = 0; r < 3; r++) {
    const yy = 926 + r * 22;
    cv.fillRect(24, yy + 4, 6, 6, GOLD);
    drawText(cv, FOOTER_LEFT[r].toUpperCase(), 38, yy, 2, WHITE);
    cv.fillRect(512, yy + 4, 6, 6, GOLD);
    drawText(cv, FOOTER_RIGHT[r].toUpperCase(), 526, yy, 2, WHITE);
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "entry.png"), encodePng(W, H, cv.buf));
}
main();
