// Smooth heatmap for the goal frame: each point spreads a small Gaussian "blob" and the blobs add up. Colors run
// from see-through (nothing) through light blue to dark blue. One spot on its own only reaches about a third of the
// scale (FULL_AT), so dark blue means several spots close together; above that it is scaled to the busiest spot. The result is a small PNG (one pixel per 5 x 5 SVG units)
// returned as a data URL; the browser scales it up smoothly, so no client JS or canvas is needed.
// Pure JS (no node: imports), so it works on the server and in the browser.

// [position, color, opacity]. Starts see-through white so the goal net shows where nothing happened.
export const HEAT_STOPS: [number, string, number][] = [
  [0, "#ffffff", 0],
  [0.12, "#cce3fd", 1],
  [0.3, "#9dc8f7", 1],
  [0.48, "#6aabf1", 1],
  [0.65, "#338ced", 1],
  [0.82, "#2370cd", 1],
  [1, "#1757ac", 1],
];

// Summed blob height that maps to the darkest color when the map has less than that anywhere.
const FULL_AT = 3;

const RGBA = HEAT_STOPS.map(([t, hex, a]) => [t, parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), a * 255]);

function color(t: number): number[] {
  for (let i = 1; i < RGBA.length; i++) {
    if (t <= RGBA[i][0]) {
      const lo = RGBA[i - 1];
      const hi = RGBA[i];
      const f = (t - lo[0]) / (hi[0] - lo[0]);
      return [1, 2, 3, 4].map((c) => Math.round(lo[c] + (hi[c] - lo[c]) * f));
    }
  }
  return RGBA[RGBA.length - 1].slice(1);
}

// points: normalized goal coordinates (x 0..1 post to post, y 0..1 ground to bar).
// width/height: the frame in SVG units (300 x 100); sigma: blob spread in the same units.
export function heatImage(points: { x: number; y: number }[], { width = 300, height = 100, cell = 5, sigma = 14 } = {}) {
  const w = Math.round(width / cell);
  const h = Math.round(height / cell);
  const density = new Float64Array(w * h);
  const twoS2 = 2 * sigma * sigma;
  for (let j = 0; j < h; j++) {
    const sy = (j + 0.5) * cell; // from the top of the frame
    for (let i = 0; i < w; i++) {
      const sx = (i + 0.5) * cell;
      let d = 0;
      for (const p of points) {
        const dx = sx - p.x * width;
        const dy = sy - (1 - p.y) * height;
        d += Math.exp(-(dx * dx + dy * dy) / twoS2);
      }
      density[j * w + i] = d;
    }
  }
  const max = Math.max(FULL_AT, ...density);
  const rgba = new Uint8Array(w * h * 4);
  for (let k = 0; k < w * h; k++) rgba.set(color(density[k] / max), k * 4);
  return `data:image/png;base64,${png(w, h, rgba)}`;
}

// ---------------------------------------------------------------- minimal PNG encoder (RGBA, uncompressed)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];

function chunk(type: string, data: Uint8Array) {
  const body = new Uint8Array(4 + data.length);
  body.set([...type].map((ch) => ch.charCodeAt(0)));
  body.set(data, 4);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

function png(w: number, h: number, rgba: Uint8Array) {
  // Scanlines with filter byte 0.
  const raw = new Uint8Array(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);

  // zlib stream with "stored" (uncompressed) deflate blocks; the image is a few KB, so compression isn't worth it.
  const z: number[] = [0x78, 0x01];
  for (let off = 0; off < raw.length || off === 0; off += 65535) {
    const len = Math.min(65535, raw.length - off);
    const last = off + len >= raw.length ? 1 : 0;
    z.push(last, len & 0xff, len >>> 8, ~len & 0xff, (~len >>> 8) & 0xff);
    for (let i = 0; i < len; i++) z.push(raw[off + i]);
    if (last) break;
  }
  let a = 1;
  let b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  z.push(...u32(((b << 16) | a) >>> 0));

  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", new Uint8Array([...u32(w), ...u32(h), 8, 6, 0, 0, 0])),
    ...chunk("IDAT", new Uint8Array(z)),
    ...chunk("IEND", new Uint8Array()),
  ]);
  let bin = "";
  for (const v of bytes) bin += String.fromCharCode(v);
  return btoa(bin);
}
