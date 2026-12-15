// Reads the FC 27 scoreboard (score + clock) from one small grayscale crop. Pure functions, no dependencies.
//
// The scoreboard never moves and uses one font, so each digit is cut out, scaled to a small grid and compared with
// the templates in digits.json. Anything that doesn't look like the scoreboard is null, never a guess.
import { readFileSync } from "node:fs";

// The crop ffmpeg produces (see CROP_FILTER): the score box and the clock under it.
export const W = 400;
export const H = 232;
// Ultrawide recordings keep the HUD inside a centred 16:9 area, so cut that first. Then everything has one size.
export const CROP_FILTER =
  `crop='min(iw,ih*16/9)':ih,scale=1280:720,crop=100:58:100:36,scale=${W}:${H}:flags=bicubic,format=gray`;

const CLOCK = { x: 30, y: 172, w: 205, h: 38, white: true };
const SCORES = [{ x: 290, y: 24, w: 66, h: 56, white: false }, { x: 290, y: 88, w: 66, h: 52, white: false }];
const NAMES = [{ x: 30, y: 22, w: 162, h: 56 }, { x: 30, y: 82, w: 162, h: 54 }];
const GRID_W = 10;
const GRID_H = 14;
const MAX_DISTANCE = 0.16; // mean cell difference (0..1) above which a digit is "not sure"

const mean = (f, x, y, w, h) => {
  let sum = 0;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) sum += f[j * W + i];
  return sum / (w * h);
};

// Dark gap after the clock, white strip between crest and score: true only when the scoreboard is on screen.
// The gap stops before x = 290 because added time shows a green "+2" there.
export const hasScoreboard = (f) => mean(f, 236, 178, 50, 26) < 40 && mean(f, 358, 45, 8, 50) > 215;

// Glyphs in a region, split where a column is empty.
export function glyphs(f, { x, y, w, h, white }) {
  const on = (i, j) => (white ? f[(y + j) * W + x + i] > 140 : f[(y + j) * W + x + i] < 110);
  const found = [];
  let start = -1;
  for (let i = 0; i <= w; i++) {
    let any = false;
    for (let j = 0; i < w && j < h && !any; j++) any = on(i, j);
    if (any && start < 0) start = i;
    if (!any && start >= 0) {
      let top = h, bottom = -1;
      for (let j = 0; j < h; j++) for (let k = start; k < i; k++) if (on(k, j)) { top = Math.min(top, j); bottom = Math.max(bottom, j); }
      found.push({ x: start, w: i - start, y: top, h: bottom - top + 1, white, left: x + start, top: y + top });
      start = -1;
    }
  }
  return found;
}

// Ink per cell (0..1) after stretching the glyph to the grid, plus its width/height ratio.
export function shape(f, g) {
  const cells = [];
  for (let r = 0; r < GRID_H; r++) {
    for (let c = 0; c < GRID_W; c++) {
      const x0 = g.left + (c * g.w) / GRID_W, x1 = g.left + ((c + 1) * g.w) / GRID_W;
      const y0 = g.top + (r * g.h) / GRID_H, y1 = g.top + ((r + 1) * g.h) / GRID_H;
      let sum = 0, n = 0;
      for (let y = Math.floor(y0); y < Math.ceil(y1); y++) for (let x = Math.floor(x0); x < Math.ceil(x1); x++) { sum += f[y * W + x]; n++; }
      const v = sum / n / 255;
      cells.push(Math.round((g.white ? v : 1 - v) * 100) / 100);
    }
  }
  return { ratio: Math.round((g.w / g.h) * 100) / 100, cells };
}

const loadTemplates = () => JSON.parse(readFileSync(new URL("./digits.json", import.meta.url), "utf8"));
let templates;

export function distance(a, b) {
  const cells = a.cells.reduce((s, v, i) => s + Math.abs(v - b.cells[i]), 0) / a.cells.length;
  return cells + Math.abs(a.ratio - b.ratio) * 0.5;
}

// { digit, distance, margin } of the best template; margin is how much worse the next digit is.
export function classify(s, kind, list = (templates ??= loadTemplates())) {
  const best = new Map();
  for (const t of list) if (t.kind === kind) best.set(t.digit, Math.min(best.get(t.digit) ?? 9, distance(s, t)));
  const [first, second] = [...best].sort((a, b) => a[1] - b[1]);
  return { digit: first[0], distance: first[1], margin: (second?.[1] ?? 9) - first[1] };
}

function digits(f, list, kind) {
  const read = list.map((g) => classify(shape(f, g), kind));
  return read.every((r) => r.distance <= MAX_DISTANCE && r.margin > 0.02) ? read.map((r) => r.digit).join("") : null;
}

// Clock in seconds. The colon sits between the minutes and the seconds; seconds always have two digits.
export function readClock(f) {
  const all = glyphs(f, CLOCK).filter((g) => g.h > 8);
  const colon = all.findIndex((g) => g.w <= 15 && g.h >= 20 && g.h <= 28);
  if (colon < 1 || colon > 3 || all.length !== colon + 3) return null;
  const minutes = digits(f, all.slice(0, colon), "clock");
  const seconds = digits(f, all.slice(colon + 1), "clock");
  if (minutes === null || seconds === null || Number(seconds) > 59) return null;
  return Number(minutes) * 60 + Number(seconds);
}

export function readScores(f) {
  const scores = SCORES.map((region) => {
    const list = glyphs(f, region).filter((g) => g.h > 30);
    if (list.length < 1 || list.length > 2) return null;
    const text = digits(f, list, "score");
    return text === null ? null : Number(text);
  });
  return scores.includes(null) ? null : scores;
}

// Signature of each team's three letters, to tell teams apart without reading them.
export const readNames = (f) => NAMES.map((n) => {
  const cells = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 24; c++) {
    cells.push(mean(f, Math.round(n.x + (c * n.w) / 24), Math.round(n.y + (r * n.h) / 8), Math.ceil(n.w / 24), Math.ceil(n.h / 8)) < 128 ? 1 : 0);
  }
  return cells.join("");
});

export function readFrame(f) {
  if (!hasScoreboard(f)) return null;
  const clock = readClock(f);
  const scores = readScores(f);
  return clock === null || scores === null ? { clock, scores, names: null } : { clock, scores, names: readNames(f) };
}
