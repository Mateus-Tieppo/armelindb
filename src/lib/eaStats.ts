// Opponent stats pulled from the raw EA matches stored in matches.ea_data (see EA_DATA.md).
// EA sends numbers as strings; anything missing counts as 0. Only human players are in the data.

import { decodeEvents, parseEventAggregates } from "./eaEvents.ts";

type EaPlayer = Record<string, unknown>;
type EaMatch = {
  clubs?: Record<string, Record<string, unknown>>;
  players?: Record<string, Record<string, EaPlayer>>;
};

export type EaOpponentStats = {
  games: number;
  avgHumans: number;
  humanGkGames: number;
  goalsPerGame: number;
  shotsPerGame: number;
  passAccuracy: number | null; // 0..1
  tackleSuccess: number | null; // 0..1
  redCards: number;
  quitGames: number; // games we won because they left
  gkSaves: { label: string; count: number }[];
  players: { name: string; games: number; pos: string; goals: number; shots: number; rating: number | null }[];
};

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

const SAVE_TYPES = [
  ["reflexSaves", "reflexo"],
  ["parrySaves", "espalmada"],
  ["ballDiveSaves", "mergulho"],
  ["punchSaves", "soco"],
  ["crossSaves", "cruzamento"],
  ["goodDirectionSaves", "bom posicionamento"],
] as const;

const POS_LABEL: Record<string, string> = {
  goalkeeper: "GOL",
  defender: "DEF",
  midfielder: "MEI",
  forward: "ATA",
};

// One player's basic numbers. When a club quits, EA zeroes its players' totals but keeps their event counters,
// so those players are read from the events (checked on 10 real matches, 2026-12-15).
function playerTotals(p: EaPlayer) {
  const events = decodeEvents(p);
  const eventPasses = events.passesCompleted + events.passesFailed;
  if (n(p.passattempts) === 0 && eventPasses > 0) {
    return {
      goals: events.goals, assists: events.assists, shots: events.shots,
      passes: events.passesCompleted, passTries: eventPasses,
    };
  }
  return {
    goals: n(p.goals), assists: n(p.assists), shots: n(p.shots),
    passes: n(p.passesmade), passTries: n(p.passattempts),
  };
}

// How a side plays, summed over its human players in every match that has event counters.
// Left out on purpose: lost tackles (event 1), which don't add up to EA's own tackle attempts.
export type EaPlayStyle = {
  games: number;
  shots: number;
  shotsOnTarget: number;
  shotsInsideBox: number;
  shotsOutsideBox: number;
  passesShort: number;
  passesMedium: number;
  passesLong: number;
  crosses: number; // completed
  crossTries: number;
  throughPasses: number;
  interceptions: number;
  lost: Thirds; // possession lost, by third of the pitch from this side's point of view
  won: Thirds;
};
export type Thirds = { defensive: number; middle: number; attacking: number };

export function playStyle(clubId: string, matches: unknown[]): EaPlayStyle | null {
  const sum = new Map<string, number>();
  let games = 0;
  for (const m of matches as EaMatch[]) {
    const players = Object.values(m?.players?.[clubId] ?? {}).filter((p) => parseEventAggregates(p).size > 0);
    if (players.length === 0) continue;
    games++;
    for (const p of players) {
      for (const [name, count] of Object.entries(decodeEvents(p))) sum.set(name, (sum.get(name) ?? 0) + count);
    }
  }
  if (games === 0) return null;
  const s = (name: string) => sum.get(name) ?? 0;
  const thirds = (prefix: string): Thirds => ({
    defensive: s(`${prefix}DefensiveThird`), middle: s(`${prefix}MiddleThird`), attacking: s(`${prefix}AttackingThird`),
  });
  return {
    games,
    shots: s("shots"),
    shotsOnTarget: s("shotsOnTarget"),
    shotsInsideBox: s("shotsOnTargetInsideBox") + s("shotsOffTargetInsideBox"),
    shotsOutsideBox: s("shotsOnTargetOutsideBox") + s("shotsOffTargetOutsideBox"),
    passesShort: s("passesCompletedShort"),
    passesMedium: s("passesCompletedMedium"),
    passesLong: s("passesCompletedLong"),
    crosses: s("passesCompletedCross"),
    crossTries: s("passesCompletedCross") + s("passesFailedCross"),
    throughPasses: s("throughPasses"),
    interceptions: s("interceptions"),
    lost: thirds("possessionLost"),
    won: thirds("possessionWon"),
  };
}

export type EaMatchPlayer = {
  id: string; name: string; pos: string; rating: number | null;
  goals: number; assists: number; shots: number; passes: number; passTries: number;
};
export type EaMatchSide = {
  clubId: string; quit: boolean; humanGoals: number; style: EaPlayStyle | null; players: EaMatchPlayer[];
};

// Both sides of one stored match. `opponentId` falls back to "the club that isn't ours".
export function matchSides(match: unknown, ourId: string | null, opponentId: string | null): { us: EaMatchSide; them: EaMatchSide } | null {
  const m = match as EaMatch | null;
  const ids = Object.keys(m?.clubs ?? {});
  if (!m || ids.length !== 2) return null;
  const them = ids.find((id) => id === opponentId) ?? (ids.includes(ourId ?? "") ? ids.find((id) => id !== ourId) : undefined);
  const us = ids.find((id) => id !== them);
  if (!them || !us) return null;

  const side = (clubId: string, otherId: string): EaMatchSide => {
    const players = Object.entries(m.players?.[clubId] ?? {}).map(([id, p]) => {
      const { goals, assists, shots, passes, passTries } = playerTotals(p);
      return {
        id, goals, assists, shots, passes, passTries,
        name: String(p.playername ?? "?"),
        pos: POS_LABEL[String(p.pos ?? "")] ?? "?",
        rating: n(p.rating) > 0 ? n(p.rating) : null,
      };
    });
    return {
      clubId,
      quit: n(m.clubs![otherId].winnerByDnf) === 1,
      humanGoals: players.reduce((total, p) => total + p.goals, 0),
      style: playStyle(clubId, [m]),
      players: players.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)),
    };
  };
  return { us: side(us, them), them: side(them, us) };
}

export function opponentStats(clubId: string, matches: unknown[]): EaOpponentStats | null {
  const games = (matches as EaMatch[]).filter((m) => m?.clubs?.[clubId]);
  if (games.length === 0) return null;

  let humans = 0, humanGk = 0, goals = 0, shots = 0, passes = 0, passTries = 0;
  let tackles = 0, tackleTries = 0, reds = 0, quits = 0;
  const saves = new Map<string, number>();
  const players = new Map<string, { games: number; pos: Map<string, number>; goals: number; shots: number; ratingSum: number; rated: number }>();

  for (const m of games) {
    const club = m.clubs![clubId];
    goals += n(club.goals);
    const other = Object.keys(m.clubs!).find((k) => k !== clubId);
    if (other && n(m.clubs![other].winnerByDnf) === 1) quits++;

    const list = Object.values(m.players?.[clubId] ?? {});
    humans += list.length;
    if (list.some((p) => p.pos === "goalkeeper")) humanGk++;
    for (const p of list) {
      const totals = playerTotals(p);
      shots += totals.shots;
      passes += totals.passes;
      passTries += totals.passTries;
      tackles += n(p.tacklesmade);
      tackleTries += n(p.tackleattempts);
      reds += n(p.redcards);
      if (p.pos === "goalkeeper") for (const [key, label] of SAVE_TYPES) saves.set(label, (saves.get(label) ?? 0) + n(p[key]));

      const name = String(p.playername ?? "?");
      const entry = players.get(name) ?? { games: 0, pos: new Map(), goals: 0, shots: 0, ratingSum: 0, rated: 0 };
      entry.games++;
      const pos = String(p.pos ?? "");
      entry.pos.set(pos, (entry.pos.get(pos) ?? 0) + 1);
      entry.goals += totals.goals;
      entry.shots += totals.shots;
      if (n(p.rating) > 0) {
        entry.ratingSum += n(p.rating);
        entry.rated++;
      }
      players.set(name, entry);
    }
  }

  const g = games.length;
  return {
    games: g,
    avgHumans: humans / g,
    humanGkGames: humanGk,
    goalsPerGame: goals / g,
    shotsPerGame: shots / g,
    passAccuracy: passTries ? passes / passTries : null,
    tackleSuccess: tackleTries ? tackles / tackleTries : null,
    redCards: reds,
    quitGames: quits,
    gkSaves: [...saves].filter(([, c]) => c > 0).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    players: [...players]
      .map(([name, e]) => ({
        name,
        games: e.games,
        pos: POS_LABEL[[...e.pos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""] ?? "?",
        goals: e.goals,
        shots: e.shots,
        rating: e.rated ? e.ratingSum / e.rated : null,
      }))
      .sort((a, b) => b.games - a.games || b.goals - a.goals)
      .slice(0, 10),
  };
}
