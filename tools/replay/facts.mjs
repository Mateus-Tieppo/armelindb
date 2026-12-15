// Turns the timeline and EA's numbers into short sentences. Code writes them, not a model: in 7 real answers, qwen2.5:7b
// always added something false ("dominou a posse", "gols nos acréscimos" for a goal at 68').
import { matchSides } from "../../src/lib/eaStats.ts";
import { formatClock, minuteLabel } from "./timeline.mjs";

const pct = (part, total) => Math.round((part / total) * 100);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`);

// NVIDIA names files after the local time the recording started: "... 2026.12.14-20.48.mp4".
export function startFromName(name) {
  const m = /(\d{4})[.-](\d{2})[.-](\d{2})[-_ T](\d{2})[.:h](\d{2})/.exec(name);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

// EA's timestamp is the end of the match, a little after the last scoreboard frame.
export function findEaMatch(eaMatches, start, match) {
  if (!start) return null;
  const end = start.getTime() / 1000 + match.videoEnd;
  const near = eaMatches
    .map((m) => ({ m, gap: Math.abs(Number(m.timestamp) - end) }))
    .filter((x) => x.gap <= 4 * 60)
    .sort((a, b) => a.gap - b.gap);
  return near[0]?.m ?? null;
}

// { opponent, eaMatchId, worked, failed, rival, info }: lists of sentences. The limits that decide what counts as good or
// bad are in README.md.
export function buildFacts(match, eaMatch, ourId) {
  const worked = [], failed = [], rival = [], info = [];
  const sides = eaMatch ? matchSides(eaMatch, ourId, null) : null;
  const opponent = sides ? String(eaMatch.clubs[sides.them.clubId]?.details?.name ?? "Adversário") : "Adversário";
  const [ours, theirs] = match.score;
  const scored = match.goals.filter((g) => g.side === "for");
  const conceded = match.goals.filter((g) => g.side === "against");
  const fromKickoff = match.startScore[0] + match.startScore[1] === 0;

  if (scored.length) {
    const who = sides?.us.players.filter((p) => p.goals > 0) ?? [];
    // EA doesn't say when each player scored, so the name is only used when one player has all the goals.
    const by = who.length === 1 && who[0].goals === ours ? `, ${ours === 1 ? "de" : "todos de"} ${who[0].name}` : "";
    worked.push(`Marcamos ${plural(scored.length, "gol", "gols")}: ${list(scored.map(minuteLabel))}${by}.`);
  } else if (ours === 0) failed.push("Não marcamos gol.");
  if (conceded.length) failed.push(`Sofremos ${plural(conceded.length, "gol", "gols")}: ${list(conceded.map(minuteLabel))}.`);

  if (fromKickoff && match.reachedFullTime) {
    if (theirs === 0) worked.push("Não sofremos gol.");
    else if (conceded[0]?.minute >= 60) worked.push(`Só sofremos o primeiro gol aos ${minuteLabel(conceded[0])}.`);
  }
  const balance = [match.startScore[0] - match.startScore[1]];
  for (const g of match.goals) balance.push(balance.at(-1) + (g.side === "for" ? 1 : -1));
  const worst = Math.min(...balance), best = Math.max(...balance), end = balance.at(-1);
  if (worst < 0 && end >= 0) worked.push(`Estivemos ${plural(-worst, "gol", "gols")} atrás e ${end ? "viramos" : "buscamos o empate"}.`);
  if (best > 0 && end <= 0) failed.push(`Estivemos ${plural(best, "gol", "gols")} na frente e ${end ? "levamos a virada" : "cedemos o empate"}.`);
  if (!match.reachedFullTime) info.push(`A partida parou aos ${Math.floor(match.clockEnd / 60)} minutos do relógio.`);

  const a = sides?.us.style, b = sides?.them.style;
  if (!a || !b) return { opponent, eaMatchId: eaMatch ? String(eaMatch.matchId) : null, worked, failed, rival, info };
  const put = (diff, limit, text) => (diff >= limit ? worked : diff <= -limit ? failed : info).push(text);

  const shots = (s) => `${s.shots} (${s.shotsOnTarget} no alvo)`;
  put(a.shots - b.shots, 3, `Chutes: nós ${shots(a)}, eles ${shots(b)}.${ours > a.shots ? " A EA não contou todos os nossos gols como chute." : ""}`);
  const located = b.shotsInsideBox + b.shotsOutsideBox;
  if (located >= 4) {
    const inside = b.shotsInsideBox / located;
    (inside >= 0.7 ? failed : inside <= 0.4 ? worked : info).push(`Eles chutaram ${b.shotsInsideBox} de ${located} vezes de dentro da nossa área.`);
  }
  const passing = (side) => side.players.reduce((s, p) => [s[0] + p.passes, s[1] + p.passTries], [0, 0]);
  const [ok, tries] = passing(sides.us), [okB, triesB] = passing(sides.them);
  if (tries >= 30 && triesB >= 30) put(pct(ok, tries) - pct(okB, triesB), 5, `Passes certos: nós ${pct(ok, tries)}% (${ok} de ${tries}), eles ${pct(okB, triesB)}% (${okB} de ${triesB}).`);
  put(a.throughPasses - b.throughPasses, 8, `Enfiadas: nós ${a.throughPasses}, eles ${b.throughPasses}.`);
  (a.lost.defensive >= 3 ? failed : info).push(`Bolas perdidas: ${a.lost.defensive} na nossa defesa, ${a.lost.middle} no meio e ${a.lost.attacking} no ataque.`);
  (a.won.attacking >= 3 ? worked : a.won.attacking === 0 ? failed : info).push(`Bolas recuperadas: ${a.won.defensive} na nossa defesa, ${a.won.middle} no meio e ${a.won.attacking} no ataque.`);
  put(a.interceptions - b.interceptions, 5, `Interceptações: nós ${a.interceptions}, eles ${b.interceptions}.`);

  const shooters = sides.them.players.filter((p) => p.shots >= 2).sort((x, y) => y.shots - x.shots).slice(0, 3);
  if (shooters.length) rival.push(`Quem mais chutou: ${list(shooters.map((p) => `${p.name} (${p.shots})`))}.`);
  const scorers = sides.them.players.filter((p) => p.goals > 0);
  if (scorers.length) rival.push(`Quem marcou: ${list(scorers.map((p) => (p.goals > 1 ? `${p.name} (${p.goals})` : p.name)))}.`);
  const top = sides.them.players[0];
  if (top?.rating) rival.push(`Melhor nota da EA: ${top.name}, ${top.rating.toFixed(1).replace(".", ",")}.`);
  rival.push(`Onde perderam a bola: ${b.lost.defensive} na defesa deles, ${b.lost.middle} no meio e ${b.lost.attacking} no ataque.`);
  if (b.crossTries) rival.push(`Cruzamentos certos: ${b.crosses} de ${b.crossTries}.`);
  info.push(`Jogadores humanos: nós ${sides.us.players.length}, eles ${sides.them.players.length}. Os números da EA não contam bots.`);
  if (sides.them.quit || sides.us.quit) {
    const club = (id) => Number(eaMatch.clubs[id].goals);
    info.push(`${sides.them.quit ? "Eles saíram" : "Saímos"} antes do fim, e a EA registrou ${club(sides.us.clubId)} x ${club(sides.them.clubId)}.`);
  }
  return { opponent, eaMatchId: String(eaMatch.matchId), worked, failed, rival, info };
}

export const videoRange = (g) => `${formatClock(g.videoFrom)} a ${formatClock(g.videoTo)}`;
