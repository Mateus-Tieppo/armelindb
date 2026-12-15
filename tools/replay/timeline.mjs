// Turns scoreboard samples into matches and goals. Pure, so the rules can be tested without a video.
// A sample is { t, clock, scores, names } from readFrame(), plus the video time `t` in seconds.

// How "AFC" looks on the scoreboard (readNames() output).
export const OUR_NAME = "000000000000000000000000000011000011100001100000000111100111110111111000000111100111100110000000001111110111101110000000001111110110000111111000001000010010000001100000000000000000000000000000";
const NAME_LIMIT = 0.12; // share of cells that may differ between two reads of the same team name
const FULL_TIME = 88 * 60; // a match whose last clock is below this didn't reach the end on video

const differ = (a, b) => [...a].filter((c, i) => c !== b[i]).length / a.length;
const sameTeams = (a, b) => a.names.every((name, i) => differ(name, b.names[i]) <= NAME_LIMIT);
const sameScore = (a, b) => a.scores[0] === b.scores[0] && a.scores[1] === b.scores[1];

// A new half starts again at 45:00 (or 90:00, 105:00) after the previous one ran into added time.
const isNewHalf = (last, s) =>
  [45, 90, 105].some((m) => last.clock >= m * 60 && last.clock < (m + 15) * 60 && s.clock >= m * 60);

// One misread clock jumps away from both neighbours, while the neighbours agree with each other.
const withoutStrays = (samples) => samples.filter((s, i) => {
  const a = samples[i - 1], b = samples[i + 1];
  if (!a || !b || !sameTeams(a, b) || b.clock < a.clock) return true;
  return s.clock >= a.clock && s.clock <= b.clock;
});

// A new match starts when the teams change or the clock goes back.
export function splitMatches(samples) {
  const matches = [];
  for (const s of withoutStrays(samples.filter((x) => x && x.clock !== null && x.scores !== null))) {
    const current = matches.at(-1);
    const last = current?.at(-1);
    if (last && sameTeams(last, s) && (s.clock >= last.clock || isNewHalf(last, s))) current.push(s);
    else matches.push([s]);
  }
  // A stray misread makes a group of one or two samples; a real match has dozens.
  return matches.filter((m) => m.length >= 5);
}

// Minute as the game shows it: { minute: 90, added: 1 } is "90+1". Added time of the first half is only known when the
// second half is on the recording (the clock goes back to 45:00).
function minuteOf(clock, firstHalf) {
  const minute = Math.floor(clock / 60) + 1;
  const limit = firstHalf ? 45 : minute <= 105 ? 90 : 120;
  return minute > limit ? { minute: limit, added: minute - limit } : { minute, added: 0 };
}
export const minuteLabel = (g) => `${g.minute}${g.added ? `+${g.added}` : ""}'`;

export function readMatch(samples, ourSide = null) {
  const first = samples[0];
  const side = ourSide ?? [0, 1].find((i) => differ(first.names[i], OUR_NAME) <= NAME_LIMIT) ?? null;
  const goals = [];
  const warnings = [];
  const secondHalfAt = samples.findIndex((s, i) => i > 0 && s.clock < samples[i - 1].clock && s.clock < 60 * 60);
  let current = first;
  let before = first;
  samples.forEach((s, i) => {
    if (!sameScore(s, current)) {
      const next = samples[i + 1];
      if (next && !sameScore(next, s)) return; // one odd sample: ignore it
      const added = [0, 1].map((k) => s.scores[k] - current.scores[k]);
      if (added.some((n) => n < 0)) {
        warnings.push(`Placar voltou de ${current.scores.join("x")} para ${s.scores.join("x")} aos ${formatClock(s.clock)}`);
      } else {
        added.forEach((n, k) => {
          for (let g = 0; g < n; g++) {
            goals.push({
              side: side === null ? null : k === side ? "for" : "against", row: k,
              ...minuteOf(before.clock, i < secondHalfAt),
              videoFrom: before.t, videoTo: s.t, clockFrom: before.clock, clockTo: s.clock,
            });
          }
        });
        if (added[0] + added[1] > 1) warnings.push(`Mais de um gol entre ${formatClock(before.clock)} e ${formatClock(s.clock)}: ordem desconhecida`);
      }
      current = s;
    }
    before = s;
  });
  const last = samples.at(-1);
  const ordered = (scores) => (side === 1 ? [scores[1], scores[0]] : scores);
  if (side === null) warnings.push("Não achei o AFC no placar: use --nos=cima ou --nos=baixo");
  if (first.scores[0] + first.scores[1] > 0) warnings.push(`A gravação já começa em ${ordered(first.scores).join(" x ")}: gols anteriores não aparecem`);
  if (last.scores.some((n) => n > 3)) warnings.push("Placar com número acima de 3: formato ainda não conferido em gravação real");
  return {
    ourRow: side, videoStart: first.t, videoEnd: last.t, clockStart: first.clock, clockEnd: last.clock,
    reachedFullTime: last.clock >= FULL_TIME,
    startScore: ordered(first.scores), score: ordered(last.scores), goals, warnings, samples: samples.length,
  };
}

export const formatClock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
