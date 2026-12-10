// Opponent stats pulled from the raw EA matches stored in matches.ea_data (see EA_DATA.md).
// EA sends numbers as strings; anything missing counts as 0. Only human players are in the data.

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
  players: { name: string; games: number; pos: string; goals: number; rating: number | null }[];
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

export function opponentStats(clubId: string, matches: unknown[]): EaOpponentStats | null {
  const games = (matches as EaMatch[]).filter((m) => m?.clubs?.[clubId]);
  if (games.length === 0) return null;

  let humans = 0, humanGk = 0, goals = 0, shots = 0, passes = 0, passTries = 0;
  let tackles = 0, tackleTries = 0, reds = 0, quits = 0;
  const saves = new Map<string, number>();
  const players = new Map<string, { games: number; pos: Map<string, number>; goals: number; ratingSum: number; rated: number }>();

  for (const m of games) {
    const club = m.clubs![clubId];
    goals += n(club.goals);
    const other = Object.keys(m.clubs!).find((k) => k !== clubId);
    if (other && n(m.clubs![other].winnerByDnf) === 1) quits++;

    const list = Object.values(m.players?.[clubId] ?? {});
    humans += list.length;
    if (list.some((p) => p.pos === "goalkeeper")) humanGk++;
    for (const p of list) {
      shots += n(p.shots);
      passes += n(p.passesmade);
      passTries += n(p.passattempts);
      tackles += n(p.tacklesmade);
      tackleTries += n(p.tackleattempts);
      reds += n(p.redcards);
      if (p.pos === "goalkeeper") for (const [key, label] of SAVE_TYPES) saves.set(label, (saves.get(label) ?? 0) + n(p[key]));

      const name = String(p.playername ?? "?");
      const entry = players.get(name) ?? { games: 0, pos: new Map(), goals: 0, ratingSum: 0, rated: 0 };
      entry.games++;
      const pos = String(p.pos ?? "");
      entry.pos.set(pos, (entry.pos.get(pos) ?? 0) + 1);
      entry.goals += n(p.goals);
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
        rating: e.rated ? e.ratingSum / e.rated : null,
      }))
      .sort((a, b) => b.games - a.games || b.goals - a.goals)
      .slice(0, 10),
  };
}
