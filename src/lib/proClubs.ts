const PLAYER_STATS = {
  goals: "goals",
  assists: "assists",
  shots: "shots",
  passAttempts: "passattempts",
  passesMade: "passesmade",
  tackleAttempts: "tackleattempts",
  tacklesMade: "tacklesmade",
  saves: "saves",
  goalsConceded: "goalsconceded",
  cleanSheetsAny: "cleansheetsany",
  cleanSheetsDef: "cleansheetsdef",
  cleanSheetsGk: "cleansheetsgk",
  manOfTheMatch: "mom",
  redCards: "redcards",
  secondsPlayed: "secondsPlayed",
} as const;

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asStat(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value))) return null;
  const stat = Number(value);
  return Number.isFinite(stat) && stat >= 0 ? stat : null;
}

export function playerMatchStats(payload: unknown) {
  const data = asObject(payload);
  const clubs = asObject(data.clubs);

  return Object.entries(asObject(data.players)).flatMap(([clubId, players]) => {
    if (!Object.hasOwn(clubs, clubId) || !/^\d+$/.test(clubId)) return [];
    return Object.entries(asObject(players)).flatMap(([playerId, entry]) => {
      const player = asObject(entry);
      if (typeof player.playername !== "string" || !player.playername.trim()) return [];
      return [{
        clubId,
        playerId,
        name: player.playername,
        position: typeof player.pos === "string" && player.pos ? player.pos : null,
        rating: asStat(player.rating),
        stats: Object.fromEntries(Object.entries(PLAYER_STATS).map(([name, field]) => [name, asStat(player[field])])),
      }];
    });
  });
}

export function parseMatchQuery(params: URLSearchParams) {
  const matchIds = params.getAll("matchId");
  const limits = params.getAll("limit");
  if ([...params.keys()].some((key) => key !== "matchId" && key !== "limit")) return null;
  if (matchIds.length) {
    const [matchId] = matchIds;
    return matchIds.length === 1 && limits.length === 0 && /^\d{1,32}$/.test(matchId)
      ? { kind: "detail" as const, matchId }
      : null;
  }
  if (limits.length > 1 || (limits.length === 1 && !/^(?:[1-9]|[1-4]\d|50)$/.test(limits[0]))) return null;
  return { kind: "list" as const, limit: Number(limits[0] ?? 20) };
}
