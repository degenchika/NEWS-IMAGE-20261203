// THE WORLD IN ONE DAY — Thursday 3 December 2026
// make.fun bounty news-image-20261203. Draws a broadsheet front page
// (1024x1024 PNG) summing up the day's world news. No network, no
// randomness, no time: two runs write identical bytes.
// Standard library only. Node 22.18+ runs this TypeScript as-is.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------- palette ----------
type RGB = [number, number, number];
const PAPER: RGB = [248, 243, 232];
const INK: RGB = [15, 59, 60]; // deep teal
const INKSOFT: RGB = [38, 84, 86];
const DARKBG: RGB = [12, 44, 46];
const RED: RGB = [178, 38, 30];
const AMBER: RGB = [192, 122, 18];
const GOLD: RGB = [216, 168, 66];
const GREEN: RGB = [30, 107, 58];
const BLUE: RGB = [43, 95, 138];
const GREY: RGB = [110, 110, 104];
const LIGHT: RGB = [234, 227, 211];
const WHITE: RGB = [255, 255, 255];
const SKY: RGB = [198, 220, 224];
const SKYDARK: RGB = [24, 52, 66];
const SAND: RGB = [226, 210, 178];

// ---------- canvas ----------
const img: Buffer = Buffer.alloc(W * H * 4);
function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 4;
  img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255;
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 4;
      img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255;
    }
  }
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  fillRect(x, y, w, 1, c); fillRect(x, y + h - 1, w, 1, c);
  fillRect(x, y, 1, h, c); fillRect(x + w - 1, y, 1, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (;;) {
    px(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -w; x <= w; x++) px(cx + x, cy + y, c);
  }
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x0, x1, x2)), maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2)), maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
      const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
      const cc = 1 - a - b;
      if (a >= 0 && b >= 0 && cc >= 0) px(x, y, c);
    }
  }
}
function poly(pts: [number, number][], c: RGB): void {
  // scanline fill for a simple polygon
  let minY = H, maxY = 0;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.max(0, minY); y <= Math.min(H - 1, maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(Math.round(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.max(0, xs[i]); x <= Math.min(W - 1, xs[i + 1]); x++) px(x, y, c);
    }
  }
}

// ---------- PNG encoder ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let cc = n;
  for (let k = 0; k < 8; k++) cc = cc & 1 ? 0xedb88320 ^ (cc >>> 1) : cc >>> 1;
  CRC_TABLE[n] = cc >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = (CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function writePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0;
    img.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- 5x7 bitmap font (uppercase, drawn from scratch) ----------
// Each glyph: 7 rows of 5 cells, "1" = ink.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "01110", "00100", "00100", "00000"],
  "$": ["00100", "01111", "10101", "01110", "00101", "11110", "00100"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "°": ["01110", "10001", "10001", "01110", "00000", "00000", "00000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

// ---------- text ----------
function drawChar(ch: string, x: number, y: number, s: number, c: RGB): void {
  const g = FONT[ch] || FONT["?"];
  for (let r = 0; r < 7; r++) {
    for (let col = 0; col < 5; col++) {
      if (g[r][col] === "1") fillRect(x + col * s, y + r * s, s, s, c);
    }
  }
}
function textWidth(s: string, sc: number): number {
  return s.length === 0 ? 0 : s.length * 6 * sc - sc;
}
function drawText(s: string, x: number, y: number, sc: number, c: RGB, bold = false): void {
  for (let i = 0; i < s.length; i++) {
    drawChar(s[i], x + i * 6 * sc, y, sc, c);
    if (bold) drawChar(s[i], x + i * 6 * sc + 1, y, sc, c);
  }
}
function centerText(s: string, cx: number, y: number, sc: number, c: RGB, bold = false): void {
  drawText(s, Math.round(cx - textWidth(s, sc) / 2), y, sc, c, bold);
}
function rightText(s: string, rx: number, y: number, sc: number, c: RGB): void {
  drawText(s, rx - textWidth(s, sc), y, sc, c);
}
function wrapText(s: string, maxW: number, sc: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur === "" ? w : cur + " " + w;
    if (textWidth(t, sc) <= maxW) { cur = t; continue; }
    if (cur !== "") lines.push(cur);
    cur = w;
  }
  if (cur !== "") lines.push(cur);
  return lines;
}
function drawLines(lines: string[], x: number, y: number, sc: number, c: RGB, lh: number, bold = false): void {
  for (let i = 0; i < lines.length; i++) drawText(lines[i], x, y + i * lh, sc, c, bold);
}

// ---------- badges ----------
function badge(x: number, y: number, t: string, bg: RGB): void {
  const w = textWidth(t, 1) + 10;
  fillRect(x, y, w, 12, bg);
  drawText(t, x + 5, y + 2, 1, WHITE);
}

// ---------- drawn scenes (each fills its rect) ----------
// 1. Encryption alarm: cracked padlock on dark teal, circuit traces.
function sceneLock(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKYDARK);
  for (let i = 0; i < 5; i++) {
    const yy = y + 12 + i * 24;
    line(x + 8, yy, x + 30, yy, [46, 96, 110]);
    line(x + w - 30, yy + 10, x + w - 8, yy + 10, [46, 96, 110]);
  }
  fillRect(x + 26, y + 16, 4, 4, GOLD); fillRect(x + w - 34, y + 40, 4, 4, GOLD);
  fillRect(x + 26, y + 88, 4, 4, GOLD); fillRect(x + w - 34, y + 104, 4, 4, GOLD);
  // shackle
  ring(x + w / 2, y + 52, 26, GOLD); ring(x + w / 2, y + 52, 24, GOLD);
  fillRect(x + w / 2 - 28, y + 50, 56, 14, SKYDARK);
  // body
  const bx = x + w / 2 - 42, by = y + 52, bw = 84, bh = 62;
  fillRect(bx, by, bw, bh, GOLD);
  fillRect(bx + 4, by + 4, bw - 8, bh - 8, [230, 184, 84]);
  // crack (jagged white line through the lock)
  const cx = x + w / 2;
  line(cx - 6, by + 2, cx + 2, by + 22, WHITE);
  line(cx + 2, by + 22, cx - 4, by + 40, WHITE);
  line(cx - 4, by + 40, cx + 6, by + 60, WHITE);
  // keyhole
  circle(cx, by + 26, 7, SKYDARK);
  tri(cx - 4, by + 30, cx + 4, by + 30, cx, by + 48, SKYDARK);
  drawText("0101", x + 10, y + h - 16, 1, [120, 170, 180]);
  drawText("1010", x + w - 38, y + h - 16, 1, [120, 170, 180]);
}

// 2. November heat: bar chart 2015-2026 + 2C line + thermometer.
function sceneTemp(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 238, 226]);
  const base = y + h - 22;
  const vals = [18, 22, 20, 26, 24, 30, 28, 34, 32, 40, 46, 62];
  const bw = 16, gap = 7, x0 = x + 14;
  for (let i = 0; i < vals.length; i++) {
    const bh = vals[i];
    fillRect(x0 + i * (bw + gap), base - bh, bw, bh, i === vals.length - 1 ? RED : [64, 110, 140]);
  }
  // 2C dashed line
  const ly = base - 52;
  for (let xx = x + 8; xx < x + w - 46; xx += 10) line(xx, ly, xx + 6, ly, RED);
  drawText("2C LINE", x + w - 62, ly - 12, 1, RED);
  // thermometer
  const tx = x + w - 26, ty = y + 14;
  fillRect(tx, ty, 12, 62, WHITE); rect(tx, ty, 12, 62, INK);
  fillRect(tx + 2, ty + 62 - 56, 8, 56, RED);
  circle(tx + 6, ty + 76, 11, RED);
  circle(tx + 6, ty + 76, 7, [255, 120, 100]);
  drawText("+2.05", x + 12, y + 8, 1, INK, true);
}

// 3. Kyiv mall strike: building, smoke, fire, drone.
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  circle(x + w - 34, y + 20, 14, [250, 226, 150]);
  // building
  fillRect(x + 14, y + h - 58, w - 28, 58, [226, 220, 204]);
  fillRect(x + 14, y + h - 58, w - 28, 6, INK);
  for (let i = 0; i < 6; i++) {
    fillRect(x + 24 + i * 44, y + h - 46, 26, 14, [90, 120, 130]);
    fillRect(x + 24 + i * 44, y + h - 26, 26, 12, [90, 120, 130]);
  }
  // fire + smoke
  tri(x + w / 2 - 22, y + h - 58, x + w / 2 + 22, y + h - 58, x + w / 2, y + h - 96, [232, 110, 20]);
  tri(x + w / 2 - 12, y + h - 58, x + w / 2 + 12, y + h - 58, x + w / 2, y + h - 82, GOLD);
  circle(x + w / 2 - 8, y + h - 104, 12, [120, 120, 116]);
  circle(x + w / 2 + 10, y + h - 118, 16, [90, 90, 88]);
  circle(x + w / 2 + 26, y + h - 132, 12, [120, 120, 116]);
  // drone
  const dx = x + w - 78, dy = y + 18;
  fillRect(dx - 10, dy - 3, 20, 6, INK);
  line(dx - 16, dy - 8, dx + 16, dy - 8, INK);
  line(dx - 16, dy + 8, dx + 16, dy + 8, INK);
  circle(dx - 16, dy - 8, 3, INK); circle(dx + 16, dy - 8, 3, INK);
  circle(dx - 16, dy + 8, 3, INK); circle(dx + 16, dy + 8, 3, INK);
}

// 4. India parliament: dome + seat arc.
function sceneIndia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [238, 232, 214]);
  // dome
  fillRect(x + w / 2 - 52, y + h - 52, 104, 52, [214, 200, 168]);
  for (let i = 0; i < 5; i++) fillRect(x + w / 2 - 44 + i * 20, y + h - 44, 10, 44, [190, 174, 138]);
  circle(x + w / 2, y + h - 52, 34, [214, 200, 168]);
  fillRect(x + w / 2 - 2, y + h - 96, 4, 12, INK);
  // seat arc (hemicycle dots)
  for (let r = 0; r < 3; r++) {
    for (let a = 0; a <= 180; a += 18) {
      const t = (a * Math.PI) / 180;
      const px2 = x + w / 2 + Math.round((34 + r * 12) * Math.cos(t));
      const py2 = y + 62 - Math.round((34 + r * 12) * Math.sin(t) * 0.7);
      circle(px2, py2, 4, r === 0 ? RED : r === 1 ? BLUE : AMBER);
    }
  }
  drawText("550-850", x + w - 58, y + 8, 1, RED, true);
}

// 5. Bargny boat: sea + pirogue.
function sceneBoat(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  circle(x + w - 30, y + 18, 12, [250, 226, 150]);
  // sea
  fillRect(x, y + h - 46, w, 46, [52, 110, 150]);
  for (let i = 0; i < 4; i++) {
    line(x + 8 + i * 8, y + h - 38 + (i % 2) * 8, x + 40 + i * 8, y + h - 34 + (i % 2) * 8, WHITE);
  }
  // boat hull
  poly([[x + 46, y + h - 52], [x + w - 40, y + h - 52], [x + w - 56, y + h - 30], [x + 62, y + h - 30]], [120, 70, 30]);
  line(x + w / 2, y + h - 52, x + w / 2, y + h - 92, INK);
  tri(x + w / 2 + 2, y + h - 90, x + w / 2 + 2, y + h - 56, x + w / 2 + 34, y + h - 56, WHITE);
  // figures
  circle(x + 78, y + h - 62, 4, INK); circle(x + 96, y + h - 62, 4, INK); circle(x + 114, y + h - 62, 4, INK);
}

// 6. Kim train: armoured train + flags.
function sceneTrain(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [226, 232, 220]);
  // flags
  line(x + 20, y + 10, x + 20, y + 44, INK);
  fillRect(x + 20, y + 10, 26, 16, RED);
  circle(x + 33, y + 18, 4, WHITE);
  line(x + w - 46, y + 10, x + w - 46, y + 44, INK);
  fillRect(x + w - 46, y + 10, 26, 16, [210, 30, 40]);
  // train
  fillRect(x + 14, y + h - 52, w - 28, 30, [30, 90, 60]);
  fillRect(x + 14, y + h - 52, w - 28, 6, GOLD);
  for (let i = 0; i < 5; i++) fillRect(x + 26 + i * 32, y + h - 44, 20, 14, [190, 220, 225]);
  circle(x + 40, y + h - 16, 7, INK); circle(x + w - 40, y + h - 16, 7, INK);
  circle(x + w / 2, y + h - 16, 7, INK);
  line(x, y + h - 8, x + w, y + h - 8, INK);
}

// 7. Nepal mountains.
function sceneNepal(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  circle(x + w - 28, y + 16, 11, [250, 226, 150]);
  tri(x + 6, y + h - 8, x + 66, y + h - 8, x + 36, y + 26, [90, 110, 130]);
  tri(x + 28, y + 34, x + 44, y + 34, x + 36, y + 26, WHITE);
  tri(x + 52, y + h - 8, x + 132, y + h - 8, x + 92, y + 16, [60, 84, 106]);
  tri(x + 82, y + 26, x + 102, y + 26, x + 92, y + 16, WHITE);
  tri(x + 118, y + h - 8, x + w - 6, y + h - 8, x + w - 44, y + 34, [110, 128, 146]);
  // tents
  tri(x + 22, y + h - 8, x + 44, y + h - 8, x + 33, y + h - 24, RED);
  tri(x + 52, y + h - 8, x + 74, y + h - 8, x + 63, y + h - 24, AMBER);
}

// 8. Riyadh tower + missile burst.
function sceneRiyadh(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [240, 226, 200]);
  // tower
  fillRect(x + w / 2 - 16, y + 30, 32, h - 30, [200, 190, 164]);
  tri(x + w / 2 - 16, y + 30, x + w / 2 + 16, y + 30, x + w / 2, y + 8, INK);
  for (let i = 0; i < 4; i++) fillRect(x + w / 2 - 10, y + 44 + i * 18, 20, 8, [90, 120, 130]);
  // missile
  const mx = x + 30, my = y + 26;
  tri(mx, my - 12, mx - 6, my + 8, mx + 6, my + 8, RED);
  fillRect(mx - 6, my + 8, 12, 10, GREY);
  line(mx, my + 18, mx - 4, my + 30, AMBER); line(mx, my + 18, mx + 4, my + 30, AMBER);
  // burst star
  for (let a = 0; a < 360; a += 45) {
    const t = (a * Math.PI) / 180;
    line(x + w - 34, y + 22, x + w - 34 + Math.round(14 * Math.cos(t)), y + 22 + Math.round(14 * Math.sin(t)), AMBER);
  }
  circle(x + w - 34, y + 22, 4, RED);
}

// 9. Denmark + France flags + shield.
function sceneFlags(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [238, 232, 214]);
  // Denmark flag
  fillRect(x + 14, y + 18, 66, 44, RED);
  fillRect(x + 14 + 20, y + 18, 10, 44, WHITE);
  fillRect(x + 14, y + 18 + 17, 66, 10, WHITE);
  // France flag
  fillRect(x + w - 80, y + 18, 66, 44, WHITE);
  fillRect(x + w - 80, y + 18, 22, 44, BLUE);
  fillRect(x + w - 36, y + 18, 22, 44, RED);
  // shield
  poly([[x + w / 2 - 22, y + h - 46], [x + w / 2 + 22, y + h - 46], [x + w / 2 + 22, y + h - 22], [x + w / 2, y + h - 8], [x + w / 2 - 22, y + h - 22]], INK);
  drawText("FR", x + w / 2 - 7, y + h - 40, 1, GOLD, true);
}

// 10. Markets: diverging lines.
function sceneMarket(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 238, 226]);
  // grid
  for (let i = 1; i < 4; i++) line(x + 8, y + i * 20, x + w - 8, y + i * 20, [210, 214, 204]);
  // Nasdaq up (green)
  line(x + 12, y + 66, x + 52, y + 52, GREEN); line(x + 52, y + 52, x + 92, y + 58, GREEN);
  line(x + 92, y + 58, x + 132, y + 34, GREEN); line(x + 132, y + 34, x + w - 14, y + 22, GREEN);
  // Dow down (red)
  line(x + 12, y + 30, x + 52, y + 38, RED); line(x + 52, y + 38, x + 92, y + 36, RED);
  line(x + 92, y + 36, x + 132, y + 48, RED); line(x + 132, y + 48, x + w - 14, y + 56, RED);
  // arrow heads
  tri(x + w - 14, y + 22, x + w - 26, y + 18, x + w - 26, y + 28, GREEN);
  tri(x + w - 14, y + 56, x + w - 26, y + 52, x + w - 26, y + 62, RED);
  drawText("NASDAQ +0.34%", x + 30, y + 8, 1, GREEN, true);
  drawText("DOW -0.20%", x + 30, y + h - 16, 1, RED, true);
}

// 11. Chip probe: chip + capitol dome.
function sceneChip(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKYDARK);
  // capitol dome
  fillRect(x + 16, y + h - 34, 56, 34, [200, 190, 164]);
  circle(x + 44, y + h - 34, 18, [214, 200, 168]);
  fillRect(x + 42, y + h - 58, 4, 8, GOLD);
  // chip
  const cx = x + w - 66, cy = y + 26;
  fillRect(cx, cy, 52, 52, [40, 90, 80]);
  fillRect(cx + 8, cy + 8, 36, 36, [24, 52, 66]);
  for (let i = 0; i < 4; i++) {
    fillRect(cx + 6 + i * 12, cy - 8, 4, 8, GOLD);
    fillRect(cx + 6 + i * 12, cy + 52, 4, 8, GOLD);
    fillRect(cx - 8, cy + 6 + i * 12, 8, 4, GOLD);
    fillRect(cx + 52, cy + 6 + i * 12, 8, 4, GOLD);
  }
  drawText("AI", cx + 18, cy + 20, 2, GOLD, true);
  // probe line
  line(x + 72, y + h - 34, cx + 6, cy + 60, RED);
  circle(cx + 6, cy + 60, 4, RED);
}

// 12. Europa Clipper: Earth + spacecraft + orbit arc.
function sceneClipper(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [16, 24, 44]);
  // stars
  const stars: [number, number][] = [[18, 12], [52, 26], [96, 10], [150, 30], [30, 52], [120, 48]];
  for (const s of stars) fillRect(x + s[0], y + s[1], 2, 2, WHITE);
  // orbit arc
  for (let a = 200; a <= 340; a += 3) {
    const t = (a * Math.PI) / 180;
    px(x + w / 2 + Math.round(78 * Math.cos(t)), y + h - 20 + Math.round(46 * Math.sin(t)), GOLD);
  }
  // Earth
  circle(x + 52, y + h - 30, 26, [52, 110, 190]);
  circle(x + 44, y + h - 38, 8, [70, 160, 90]);
  circle(x + 62, y + h - 22, 6, [70, 160, 90]);
  // spacecraft
  const sx = x + w - 62, sy = y + 30;
  fillRect(sx, sy, 26, 10, [200, 200, 200]);
  fillRect(sx - 18, sy + 2, 18, 6, BLUE);
  fillRect(sx + 26, sy + 2, 18, 6, BLUE);
  tri(sx + 26, sy, sx + 40, sy + 5, sx + 26, sy + 10, GOLD);
  // Jupiter
  circle(x + w - 22, y + h - 26, 12, [200, 160, 110]);
  fillRect(x + w - 34, y + h - 30, 24, 3, [170, 120, 80]);
  fillRect(x + w - 34, y + h - 24, 24, 3, [170, 120, 80]);
  drawText("20:14 UTC", x + 10, y + 8, 1, WHITE, true);
}

// 13. Jobless claims: falling bars.
function sceneJobs(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [232, 238, 226]);
  const base = y + h - 20;
  const vals = [58, 54, 50, 46, 42, 38, 34, 28];
  const bw = 14, gap = 6, x0 = x + 16;
  for (let i = 0; i < vals.length; i++) {
    fillRect(x0 + i * (bw + gap), base - vals[i], bw, vals[i], i === vals.length - 1 ? GREEN : [64, 110, 140]);
  }
  line(x + 10, base - 28, x + w - 10, base - 62, RED);
  tri(x + w - 10, base - 62, x + w - 22, base - 66, x + w - 22, base - 56, RED);
  drawText("181,000", x + 34, y + 8, 1, INK, true);
  drawText("SINCE 1969", x + w - 62, y + h - 14, 1, GREY);
}

// ---------- cards ----------
function numPin(cx: number, cy: number, n: number): void {
  circle(cx, cy, 11, RED);
  const t = String(n);
  drawText(t, Math.round(cx - textWidth(t, 1) / 2), cy - 3, 1, WHITE);
}
function heroCard(x: number, y: number, n: number, scene: (a: number, b: number, c: number, d: number) => void,
  kicker: string, headline: string, body: string, why: string, source: string, bdg: string, bcol: RGB): void {
  const w = 320, h = 254;
  rect(x, y, w, h, INK);
  scene(x + 1, y + 1, w - 2, 128);
  numPin(x + 16, y + 16, n);
  drawText(kicker, x + 10, y + 136, 1, RED, true);
  drawLines(wrapText(headline, w - 20, 2), x + 10, y + 150, 2, INK, 17, true);
  drawLines(wrapText(body, w - 20, 1), x + 10, y + 188, 1, INKSOFT, 10);
  drawText(why, x + 10, y + 222, 1, INK, true);
  drawText(source, x + 10, y + 240, 1, GREY);
  const bw = textWidth(bdg, 1) + 10;
  badge(x + w - 10 - bw, y + 238, bdg, bcol);
}
function smallCard(x: number, y: number, n: number, scene: (a: number, b: number, c: number, d: number) => void,
  kicker: string, headline: string, body: string, source: string, bdg: string, bcol: RGB): void {
  const w = 188, h = 182;
  rect(x, y, w, h, INK);
  scene(x + 1, y + 1, w - 2, 84);
  numPin(x + 14, y + 14, n);
  drawText(kicker, x + 8, y + 90, 1, RED, true);
  drawLines(wrapText(headline, w - 16, 1), x + 8, y + 104, 1, INK, 10, true);
  drawLines(wrapText(body, w - 16, 1), x + 8, y + 136, 1, INKSOFT, 10);
  drawText(source, x + 8, y + 168, 1, GREY);
  const bw = textWidth(bdg, 1) + 10;
  badge(x + w - 8 - bw, y + 166, bdg, bcol);
}

// ---------- layout ----------
function main(): void {
  fillRect(0, 0, W, H, PAPER);

  // Masthead
  fillRect(0, 0, W, 56, DARKBG);
  drawText("THE WORLD IN ONE DAY", 24, 16, 2, GOLD, true);
  rightText("29 STORIES - 13 SCENES - ALL TIMES UTC", 1000, 21, 1, WHITE);
  fillRect(0, 56, W, 2, GOLD);

  // Date
  centerText("THURSDAY 3 DECEMBER 2026", 512, 70, 5, INK, true);
  fillRect(24, 118, 976, 3, INK);

  // Sub-head strip
  centerText("AI CRACKS THE CODE  |  NOVEMBER PASSES 2°C  |  KYIV MALL HIT", 512, 128, 1, INKSOFT, true);

  // Numbers strip
  const nums: [string, string, string][] = [
    ["5", "KILLED IN KYIV", "MALL STRIKE"],
    ["+2.05°C", "NOVEMBER VS", "PRE-INDUSTRIAL"],
    ["543-850", "INDIA LOK SABHA", "SEATS AFTER VOTE"],
    ["224", "DEAD IN BARGNY", "BOAT DISASTER"],
    ["-12%", "BITCOIN TO", "$52,500"],
    ["3,915", "NEPAL MISSING", "DECLARED DEAD"],
  ];
  fillRect(24, 146, 976, 1, INK);
  for (let i = 0; i < 6; i++) {
    const cx = 24 + i * 163 + 81;
    if (i > 0) fillRect(24 + i * 163 - 1, 148, 1, 50, [200, 192, 172]);
    centerText(nums[i][0], cx, 152, 3, RED, true);
    centerText(nums[i][1], cx, 178, 1, INK);
    centerText(nums[i][2], cx, 188, 1, INK);
  }
  fillRect(24, 200, 976, 1, INK);

  // Hero row
  heroCard(24, 208, 1, sceneLock, "GLOBAL - TECH",
    "AI CRACKS THE CODE: NSA SOUNDS THE ALARM",
    "NSA WARNS FRONTIER AI CAN SOLVE MATH ONCE THOUGHT UNCRACKABLE. BIG TECH CALLS FOR A RUSH TO POST-QUANTUM ENCRYPTION.",
    "WHY IT MATTERS: THE LOCKS ON EVERY SECRET",
    "3 DEC - FOOL - BBN TIMES", "CONFIRMED", GREEN);
  heroCard(352, 208, 2, sceneTemp, "GLOBAL - CLIMATE",
    "NOVEMBER CROSSES 2°C HEAT MARK FOR FIRST TIME",
    "COPERNICUS PUTS NOVEMBER 2.05C ABOVE PRE-INDUSTRIAL LEVELS - A FIRST FOR ANY MONTH - AS A SUPER EL NINO PEAKS.",
    "WHY IT MATTERS: ONE MONTH IS NOT THE PARIS AVERAGE",
    "3 DEC - LE MONDE - CNN", "CONFIRMED", GREEN);
  heroCard(680, 208, 3, sceneKyiv, "UKRAINE - WAR",
    "RUSSIAN STRIKE HITS KYIV SHOPPING MALL, 5 DEAD",
    "DAYTIME STRIKE HIT OBOLON'S OASIS MALL AFTER AN ALL-CLEAR. TOLL ROSE FROM FOUR AS KYIV MOURNS ON FRIDAY.",
    "WHY IT MATTERS: DAYTIME STRIKES HIT A BUSY HUB",
    "3 DEC - AP - KYIV POST", "CONFIRMED", GREEN);

  // Small rows
  const xs = [24, 221, 418, 615, 812];
  smallCard(xs[0], 470, 4, sceneIndia, "INDIA - PARLIAMENT",
    "UPPER HOUSE BACKS BILL TO ENLARGE PARLIAMENT",
    "RAJYA SABHA VOTES 177-65 TO LET THE LOWER HOUSE GROW TO 850 SEATS.",
    "3 DEC - NPR - WSJ", "CONFIRMED", GREEN);
  smallCard(xs[1], 470, 5, sceneBoat, "AFRICA - DISASTER",
    "224 DEAD AS MIGRANT BOAT SINKS OFF MAURITANIA",
    "PIROGUE LEFT SENEGAL 19 NOV WITH 395 ABOARD. 171 SURVIVED.",
    "3 DEC - BBC", "CONFIRMED", GREEN);
  smallCard(xs[2], 470, 6, sceneTrain, "CHINA - N. KOREA",
    "KIM WRAPS THREE-DAY CHINA VISIT",
    "FIRST STATE VISIT BY A NORTH KOREAN LEADER SINCE 1982 ENDS IN TIANJIN.",
    "3 DEC - REUTERS", "CONFIRMED", GREEN);
  smallCard(xs[3], 470, 7, sceneNepal, "NEPAL - DISASTER",
    "NEPAL LISTS 3,915 FLOOD MISSING AS DEAD",
    "OFFICIALS CLASSIFY 3,292 NEPALIS AND 623 FOREIGNERS FROM AUGUST FLOODS.",
    "3 DEC - ITV - CNN", "CONFIRMED", GREEN);
  smallCard(xs[4], 470, 8, sceneRiyadh, "GULF - CONFLICT",
    "HOUTHI MISSILE DEBRIS HITS RIYADH, 4 HURT",
    "SAUDI INTERCEPTS MISSILE ON DOWNTOWN; 4 SYRIAN OFFICERS KILLED AT NAVAL BASE.",
    "3 DEC - AFP", "CONFIRMED", GREEN);
  smallCard(xs[0], 660, 9, sceneFlags, "EUROPE - DEFENCE",
    "DENMARK JOINS FRENCH NUCLEAR SHIELD",
    "COPENHAGEN SIGNS PACT TO JOIN FRANCE'S NUCLEAR DETERRENCE FORCE.",
    "3 DEC - REUTERS", "CONFIRMED", GREEN);
  smallCard(xs[1], 660, 10, sceneMarket, "US - MARKETS",
    "NASDAQ UP, DOW SNAPS WINNING STREAK",
    "NASDAQ +0.34% TO 24,773. DOW -0.20% TO 51,157. GOLD +2.36%.",
    "3 DEC - FOOL - BBN", "OFFICIAL", BLUE);
  smallCard(xs[2], 660, 11, sceneChip, "US - TECH",
    "SENATE GRILLS NVIDIA CHIEF ON CHIPS",
    "HUANG ADMITS CHIPS ARE BEING SMUGGLED IN 3-HOUR HEARING. NVDA -0.76%.",
    "3 DEC - BBN - FOOL", "CONFIRMED", GREEN);
  smallCard(xs[3], 660, 12, sceneClipper, "SPACE - SCIENCE",
    "EUROPA CLIPPER SWINGS PAST EARTH",
    "FLYBY 20:14 UTC AT 3,228 KM WEST OF AFRICA, ON TO JUPITER IN 2030.",
    "3 DEC - NASA", "OFFICIAL", BLUE);
  smallCard(xs[4], 660, 13, sceneJobs, "US - ECONOMY",
    "JOBLESS CLAIMS LOWEST SINCE 1969",
    "WEEKLY FILINGS FELL TO 181,000. FOUR-WEEK AVERAGE 194,000.",
    "3 DEC - US LABOR", "OFFICIAL", BLUE);

  // Bottom: map + briefs
  rect(24, 850, 320, 130, INK);
  drawText("THE DAY ON THE MAP", 34, 858, 1, INK, true);
  rightText("PINS 1-13", 334, 858, 1, GREY);
  // schematic continents
  poly([[40, 880], [110, 876], [120, 892], [100, 908], [70, 912], [46, 900]], SAND);
  poly([[96, 916], [118, 914], [124, 930], [112, 952], [100, 940]], SAND);
  poly([[168, 880], [196, 878], [200, 890], [184, 898], [170, 892]], SAND);
  poly([[168, 900], [196, 898], [202, 916], [190, 940], [172, 936], [162, 916]], SAND);
  poly([[202, 878], [300, 874], [320, 888], [300, 906], [240, 912], [206, 900]], SAND);
  poly([[276, 932], [306, 930], [312, 942], [296, 950], [278, 944]], SAND);
  const pins: [number, number, number][] = [
    [1, 108, 880], [2, 250, 950], [3, 186, 884], [4, 246, 900], [5, 164, 914],
    [6, 292, 886], [7, 232, 894], [8, 200, 902], [9, 178, 878], [10, 62, 886],
    [11, 96, 894], [12, 140, 936], [13, 76, 906],
  ];
  for (const p of pins) {
    circle(p[1], p[2], 7, RED);
    const t = String(p[0]);
    drawText(t, Math.round(p[1] - textWidth(t, 1) / 2), p[2] - 3, 1, WHITE);
  }
  drawText("PINS MATCH STORIES 1-13. PIN 2 IS GLOBAL.", 34, 966, 1, GREY);

  // Briefs
  rect(352, 850, 648, 130, INK);
  drawText("ALSO ON THURSDAY 3 DECEMBER", 362, 858, 1, INK, true);
  rightText("16 MORE STORIES", 990, 858, 1, GREY);
  const briefs = [
    "ETHIOPIA PARLIAMENT BACKS PRESIDENTIAL SWITCH",
    "HAITI JOINT FORCE RETAKES CARREFOUR PLANT",
    "KOREA EX-FIRST LADY GETS 5 YEARS UPHELD",
    "QUAKE M5.3 SHAKES MACKAY COAST, NO TSUNAMI",
    "GAZA STORMS FLOOD SHELTERS, 20,000 TENTS HIT",
    "EISENKOT BACK ON TRACK TO OUST NETANYAHU",
    "IRAN TANKER HITS MINE OFF HORMUZ",
    "ISRAEL RAZES 6 SETTLER OUTPOSTS, TESTS ARROW-4",
    "FRANCE-HAITI 134-0 VOTE ON 1825 DEBT PANEL",
    "MEXICO 4 MAYORS HELD IN GRAFT SWEEP",
    "SERBIA 2 RUSSIANS HELD IN CRYPTO LAUNDERING",
    "NOBEL PEACE CHAIR REMOVED BY LABOUR PARTY",
    "PAPUA AT LEAST 37 DEAD IN UNREST",
    "CANADA CARNEY: 2030 CLIMATE GOAL WILL MISS",
    "SUDAN DRONE HITS UN GUESTHOUSE IN NYALA",
    "VENEZUELA GONZALEZ RETURNS FROM EXILE",
  ];
  for (let i = 0; i < 16; i++) {
    const col = i < 8 ? 0 : 1;
    const row = i % 8;
    const bx = col === 0 ? 362 : 674;
    const by = 874 + row * 12;
    const sp = briefs[i].indexOf(" ");
    const kick = briefs[i].slice(0, sp);
    const rest = briefs[i].slice(sp + 1);
    drawText(kick, bx, by, 1, RED, true);
    drawText(rest, bx + textWidth(kick, 1) + 6, by, 1, INK);
  }

  // Footer: date check + credit
  fillRect(24, 986, 976, 16, [240, 220, 180]);
  drawText("DATE CHECK - NOT 3 DEC: 2 DEC KYIV EMBASSY DAMAGED - 2 DEC BARGNY TOLL CONFIRMED - 1 DEC INDIA LOWER-HOUSE VOTE - 30 NOV KIM LEAVES PYONGYANG", 30, 990, 1, RED, true);
  centerText("ALL 29 STORIES OCCURRED OR BROKE ON THURSDAY 3 DECEMBER 2026. ILLUSTRATIONS ARE DRAWN EDITORIAL ARTWORK.", 512, 1008, 1, GREY);

  const outDir = process.argv[2] || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "entry.png"), writePNG());
}

main();

