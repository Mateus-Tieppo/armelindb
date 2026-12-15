// Tests for the replay HUD reader. Run: npm run test:replay
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { H, W, classify, distance, hasScoreboard, readFrame } from "../tools/replay/hud.mjs";
import { OUR_NAME, minuteLabel, readMatch, splitMatches } from "../tools/replay/timeline.mjs";

const THEM = "1".repeat(OUR_NAME.length);
const at = (t, clock, scores, names = [THEM, OUR_NAME]) => ({ t, clock, scores, names });
// One sample every 2 s of video, about 15 s of game clock apart.
const run = (t0, from, to, scores, names) =>
  Array.from({ length: Math.floor((to - from) / 15) + 1 }, (_, i) => at(t0 + i * 2, from + i * 15, scores, names));

test("goals: side, minute and video time come from the score change", () => {
  const [m] = splitMatches([...run(0, 0, 600, [0, 0]), ...run(100, 615, 1200, [0, 1]), ...run(200, 1215, 5400, [1, 1])]).map((x) => readMatch(x));
  assert.deepEqual(m.score, [1, 1]);
  assert.deepEqual(m.goals.map((g) => [g.side, g.minute, g.videoFrom, g.videoTo]), [["for", 11, 80, 100], ["against", 21, 178, 200]]);
  assert.equal(m.reachedFullTime, true);
  assert.deepEqual(m.warnings, []);
});

test("half time: the clock going back to 45:00 stays in the same match, and added time is labelled", () => {
  const samples = [...run(0, 2400, 2745, [0, 0]), ...run(50, 2760, 2790, [0, 1]), ...run(120, 2700, 5430, [0, 1]), ...run(600, 5445, 5500, [1, 1])];
  const matches = splitMatches(samples).map((x) => readMatch(x));
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].goals.map(minuteLabel), ["45+1'", "90+1'"]);
});

test("two matches in one file are split, also against the same opponent", () => {
  const matches = splitMatches([...run(0, 0, 5400, [0, 0]), ...run(900, 0, 3000, [0, 0])]).map((x) => readMatch(x));
  assert.deepEqual(matches.map((m) => m.reachedFullTime), [true, false]);
});

test("misreads: a stray clock or a one-frame score creates neither a match nor a goal", () => {
  const samples = run(0, 0, 1500, [0, 0]);
  samples[20] = { ...samples[20], clock: 5000 };
  samples[40] = { ...samples[40], scores: [0, 1] };
  samples[60] = null;
  const matches = splitMatches(samples).map((x) => readMatch(x));
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].goals, []);
});

test("warns when the recording starts late, when we aren't found, and when the score goes back", () => {
  const late = readMatch(run(0, 700, 1500, [1, 1]));
  assert.match(late.warnings.join(), /já começa em 1 x 1/);
  const unknown = readMatch([...run(0, 0, 600, [0, 0], [THEM, THEM]), ...run(100, 615, 900, [1, 0], [THEM, THEM])]);
  assert.equal(unknown.goals[0].side, null);
  assert.match(unknown.warnings.join(), /--nos/);
  assert.match(readMatch([...run(0, 0, 600, [1, 0]), ...run(100, 615, 900, [0, 0])]).warnings.join(), /voltou/);
});

test("digit templates: all ten digits for both fonts, each closest to itself", () => {
  const templates = JSON.parse(readFileSync(new URL("../tools/replay/digits.json", import.meta.url), "utf8"));
  for (const kind of ["clock", "score"]) {
    assert.equal(new Set(templates.filter((t) => t.kind === kind).map((t) => t.digit)).size, 10);
  }
  for (const t of templates) {
    assert.equal(classify(t, t.kind, templates).digit, t.digit);
    const others = templates.filter((o) => o.kind === t.kind && o.digit !== t.digit);
    assert.ok(Math.min(...others.map((o) => distance(o, t))) > 0.08);
  }
});

test("a frame without the scoreboard is null", () => {
  for (const level of [0, 128, 255]) {
    assert.equal(hasScoreboard(Buffer.alloc(W * H, level)), false);
    assert.equal(readFrame(Buffer.alloc(W * H, level)), null);
  }
});
