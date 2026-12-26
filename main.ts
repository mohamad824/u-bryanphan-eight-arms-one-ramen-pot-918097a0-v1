import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024, H = 1024;
const buf = new Uint8ClampedArray(W * H * 4);

function setPixel(x: number, y: number, r: number, g: number, b: number, a = 255) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
}

function fillRect(x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number) {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) setPixel(x, y, r, g, b);
}

function fillCircle(cx: number, cy: number, rad: number, r: number, g: number, b: number) {
  const r2 = rad * rad;
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r2) setPixel(x, y, r, g, b);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, r: number, g: number, b: number) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPixel(x, y, r, g, b);
    }
  }
}

// Background warm kitchen
fillRect(0, 0, W, H, 245, 210, 160);

// Counter
fillRect(0, 700, W, H, 120, 70, 40);
fillRect(0, 690, W, 705, 160, 100, 55);

// Octopus hero center
const ox = 512, oy = 420;
// body outline + body
fillCircle(ox, oy, 275, 40, 20, 30);
fillCircle(ox, oy, 260, 180, 60, 80);
// headband
fillRect(ox - 290, oy - 260, ox + 290, oy - 180, 255, 240, 220);
fillRect(ox - 290, oy - 260, ox + 290, oy - 230, 200, 40, 40);
// eyes
fillCircle(ox - 90, oy - 60, 40, 255, 255, 255);
fillCircle(ox + 90, oy - 60, 40, 255, 255, 255);
fillCircle(ox - 90, oy - 55, 18, 20, 20, 40);
fillCircle(ox + 90, oy - 55, 18, 20, 20, 40);
// arms (8)
for (let i = 0; i < 8; i++) {
  const ang = (i / 8) * Math.PI * 2;
  const ax = ox + Math.cos(ang) * 300;
  const ay = oy + Math.sin(ang) * 260;
  fillEllipse(ax, ay, 40, 90, 180, 60, 80);
}
// bowls on counter
for (let i = 0; i < 6; i++) {
  const bx = 80 + i * 160;
  fillCircle(bx, 760, 46, 240, 230, 200);
  fillCircle(bx, 755, 38, 200, 120, 60);
  // steam
  for (let s = 0; s < 3; s++) fillCircle(bx - 10 + s * 10, 700 - s * 8, 8, 230, 230, 240);
}
// steam curls from pot
for (let s = 0; s < 8; s++) fillCircle(512 - 40 + s * 12, 150 - s * 6, 10, 235, 235, 245);

mkdirSync("/output", { recursive: true });

// PNG encode
function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const len = data.length;
  const out = new Uint8Array(12 + len);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, len);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + len, crc32(new Uint8Array([...type.split("").map(c => c.charCodeAt(0)), ...data])));
  return out;
}

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
// IHDR
const ihdr = new Uint8Array(13);
const dv = new DataView(ihdr.buffer);
dv.setUint32(0, W); dv.setUint32(4, H);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

// raw image data with filter bytes
const raw = new Uint8Array(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0;
  for (let x = 0; x < W; x++) {
    const si = (y * W + x) * 4;
    const di = y * (1 + W * 4) + 1 + x * 4;
    raw[di] = buf[si]; raw[di + 1] = buf[si + 1]; raw[di + 2] = buf[si + 2]; raw[di + 3] = buf[si + 3];
  }
}
const idat = deflateSync(raw);

const ihdrChunk = chunk("IHDR", ihdr);
const idatChunk = chunk("IDAT", idat);
const iendChunk = chunk("IEND", new Uint8Array(0));

const total = signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length;
const png = new Uint8Array(total);
let off = 0;
png.set(signature, off); off += signature.length;
png.set(ihdrChunk, off); off += ihdrChunk.length;
png.set(idatChunk, off); off += idatChunk.length;
png.set(iendChunk, off);

writeFileSync("/output/entry.png", png);
console.log("done", png.length);
