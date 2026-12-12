// Validates and normalizes EA Pro Clubs responses. Pure functions, no I/O, so `npm run test:ea` runs them
// directly in Node.
//
// Field names, quirks and the derived values (match result, recent form) follow the endpoint reference of
// fc27-clubs-api (MIT, https://1erkandogan.github.io/fc27-clubs-api/endpoints/), checked against live FC 27
// responses on 2026-12-10. EA sends almost every number as text, so every field is coerced here, and a
// missing or malformed field becomes null instead of failing the whole response. A response whose overall
// shape is wrong is rejected ("invalid"), since that usually means EA changed the endpoint.

import { decodeEvents } from "./eaEvents.ts";
import { playerMatchStats } from "./proClubs.ts";

export type Parsed<T> = { kind: "ok"; data: T } | { kind: "not_found" } | { kind: "invalid" };

const ok = <T>(data: T): Parsed<T> => ({ kind: "ok", data });
const NOT_FOUND = { kind: "not_found" } as const;
const INVALID = { kind: "invalid" } as const;

type Raw = Record<string, unknown>;

function asObject(value: unknown): Raw | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Raw : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^-?\d{1,15}(?:\.\d{1,6})?$/.test(value.trim())) return null;
  return Number(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function id(value: unknown): string | null {
  const s = typeof value === "number" ? String(value) : value;
  return typeof s === "string" && /^\d{1,15}$/.test(s) && Number(s) > 0 ? s : null;
}

// Kit and crest colours are decimal RGB ("16777215" = #ffffff).
function color(value: unknown): string | null {
  const n = num(value);
  return n !== null && Number.isInteger(n) && n >= 0 && n <= 0xffffff ? `#${n.toString(16).padStart(6, "0")}` : null;
}

// Club identity shared by clubs/info, the search results' clubInfo and the match details.
// Crest ids are returned as ids, not EA CDN URLs, so the browser only ever talks to our own server.
function clubInfo(info: Raw) {
  const kit = asObject(info.customKit) ?? {};
  return {
    clubId: id(info.clubId),
    name: text(info.name),
    regionId: num(info.regionId),
    teamId: id(info.teamId),
    crestAssetId: id(kit.crestAssetId),
    // "1" was observed with a custom crest, "0" with a real-world badge.
    customCrest: kit.selectedKitType === "1" ? true : kit.selectedKitType === "0" ? false : null,
    stadium: text(kit.stadName),
    colors: [kit.kitColor1, kit.kitColor2, kit.kitColor3, kit.kitColor4].map(color),
  };
}

// --- allTimeLeaderboard/search, currentSeasonLeaderboard/search -----------------------------------

export function parseClubSearch(raw: unknown) {
  if (!Array.isArray(raw)) return INVALID;
  return ok(raw.flatMap((entry) => {
    const club = asObject(entry);
    const clubId = id(club?.clubId);
    const name = text(club?.clubName);
    if (!club || !clubId || !name) return [];
    const info = clubInfo(asObject(club.clubInfo) ?? {});
    return [{
      clubId,
      name,
      currentDivision: num(club.currentDivision),
      bestDivision: num(club.bestDivision),
      gamesPlayed: num(club.gamesPlayed),
      gamesPlayedPlayoff: num(club.gamesPlayedPlayoff),
      wins: num(club.wins),
      ties: num(club.ties),
      losses: num(club.losses),
      goals: num(club.goals),
      goalsAgainst: num(club.goalsAgainst),
      cleanSheets: num(club.cleanSheets),
      points: num(club.points),
      promotions: num(club.promotions),
      relegations: num(club.relegations),
      reputationTier: num(club.reputationtier),
      teamId: info.teamId,
      crestAssetId: info.crestAssetId,
      customCrest: info.customCrest,
      stadium: info.stadium,
    }];
  }));
}

// --- clubs/info: {"<clubId>": {...}} ------------------------------------------------------------------

export function parseClubInfo(raw: unknown, clubId: string) {
  if (Array.isArray(raw) && raw.length === 0) return NOT_FOUND; // EA's null is normalized to []
  const byId = asObject(raw);
  if (!byId) return INVALID;
  const info = asObject(byId[clubId]);
  if (!info) return NOT_FOUND;
  const club = clubInfo(info);
  return club.clubId === clubId && club.name ? ok({ ...club, clubId, name: club.name }) : INVALID;
}

// --- clubs/overallStats: [{...}] --------------------------------------------------------------------

// lastMatch0..9: 1 win, 2 loss, 3 draw (checked against clubs/matches); older entries can be -1.
const FORM: Record<string, "win" | "loss" | "draw"> = { "1": "win", "2": "loss", "3": "draw" };

export function parseClubStats(raw: unknown, clubId: string) {
  if (!Array.isArray(raw)) return INVALID;
  const stats = raw.map(asObject).find((entry) => id(entry?.clubId) === clubId);
  if (!stats) return raw.length === 0 ? NOT_FOUND : INVALID;
  const recent = Array.from({ length: 10 }, (_, i) => ({
    opponentClubId: id(stats[`lastOpponent${i}`]),
    result: FORM[String(stats[`lastMatch${i}`])] ?? null,
  })).filter((game) => game.opponentClubId && game.result);
  return ok({
    clubId,
    gamesPlayed: num(stats.gamesPlayed),
    gamesPlayedPlayoff: num(stats.gamesPlayedPlayoff),
    wins: num(stats.wins),
    ties: num(stats.ties),
    losses: num(stats.losses),
    goals: num(stats.goals),
    goalsAgainst: num(stats.goalsAgainst),
    skillRating: num(stats.skillRating),
    winStreak: num(stats.wstreak),
    unbeatenStreak: num(stats.unbeatenstreak),
    promotions: num(stats.promotions),
    relegations: num(stats.relegations),
    bestDivision: num(stats.bestDivision),
    bestFinishGroup: num(stats.bestFinishGroup),
    reputationTier: num(stats.reputationtier),
    leagueAppearances: num(stats.leagueAppearances),
    // EA's own last-10 list, newest first. It can miss matches; use the matches dataset for history.
    recentForm: recent,
  });
}

// --- members/stats and members/career/stats: {members: [...], positionCount: {...}} ---------------

function memberList(raw: unknown) {
  const body = asObject(raw);
  if (Array.isArray(raw) && raw.length === 0) return [];
  return body && Array.isArray(body.members) ? body.members.map(asObject) : null;
}

export function parseMemberStats(raw: unknown) {
  const members = memberList(raw);
  if (!members) return INVALID;
  return ok(members.flatMap((member) => {
    const gamertag = text(member?.name);
    if (!member || !gamertag) return [];
    return [{
      gamertag,
      proName: text(member.proName),
      // Empty for members who haven't played this season.
      position: text(member.favoritePosition),
      overall: num(member.proOverall),
      heightCm: num(member.proHeight),
      gamesPlayed: num(member.gamesPlayed),
      winRate: num(member.winRate),
      goals: num(member.goals),
      assists: num(member.assists),
      averageRating: num(member.ratingAve),
      manOfTheMatch: num(member.manOfTheMatch),
      shotSuccessRate: num(member.shotSuccessRate),
      passesMade: num(member.passesMade),
      passSuccessRate: num(member.passSuccessRate),
      tacklesMade: num(member.tacklesMade),
      tackleSuccessRate: num(member.tackleSuccessRate),
      cleanSheetsDef: num(member.cleanSheetsDef),
      cleanSheetsGk: num(member.cleanSheetsGK),
      redCards: num(member.redCards),
    }];
  }));
}

export function parseMemberCareer(raw: unknown) {
  const members = memberList(raw);
  if (!members) return INVALID;
  return ok(members.flatMap((member) => {
    const gamertag = text(member?.name);
    if (!member || !gamertag) return [];
    return [{
      gamertag,
      position: text(member.favoritePosition),
      gamesPlayed: num(member.gamesPlayed),
      goals: num(member.goals),
      assists: num(member.assists),
      averageRating: num(member.ratingAve),
      manOfTheMatch: num(member.manOfTheMatch),
    }];
  }));
}

// --- clubs/matches: [{matchId, timestamp, clubs, players, aggregate}] ------------------------------

export function parseClubMatches(raw: unknown, clubId: string, options: { events: boolean }) {
  if (!Array.isArray(raw)) return INVALID;
  return ok(raw.flatMap((entry) => {
    const match = asObject(entry);
    const clubs = asObject(match?.clubs);
    const us = asObject(clubs?.[clubId]);
    const matchId = id(match?.matchId);
    const timestamp = num(match?.timestamp);
    if (!match || !clubs || !us || !matchId || timestamp === null) return [];

    const opponentId = Object.keys(clubs).find((key) => key !== clubId) ?? null;
    const them = asObject(opponentId ? clubs[opponentId] : null) ?? {};
    const goals = num(us.goals);
    const goalsAgainst = num(us.goalsAgainst);

    // League matches say who won in wins/ties/losses. Friendlies leave them at "0" for both clubs, so
    // there the score decides.
    let result: "win" | "loss" | "draw" | null = null;
    if (us.wins === "1") result = "win";
    else if (us.losses === "1") result = "loss";
    else if (us.ties === "1") result = "draw";
    else if (goals !== null && goalsAgainst !== null) {
      result = goals > goalsAgainst ? "win" : goals < goalsAgainst ? "loss" : "draw";
    }

    const rawPlayers = asObject(match.players) ?? {};
    const players = playerMatchStats(match).map((player) => {
      if (!options.events) return player;
      const rawPlayer = asObject(asObject(rawPlayers[player.clubId])?.[player.playerId]) ?? {};
      return { ...player, events: decodeEvents(rawPlayer) };
    });

    return [{
      matchId,
      playedAt: new Date(timestamp * 1000).toISOString(),
      goals,
      goalsAgainst,
      result,
      // "Did not finish": someone quit and the other club was awarded the win.
      dnf: us.winnerByDnf === "1" || them.winnerByDnf === "1",
      opponent: { clubId: id(opponentId), name: text(asObject(them.details)?.name) },
      players,
    }];
  }));
}

// --- club/playoffAchievements: array; populated item shape is undocumented -------------------------

export function parsePlayoffAchievements(raw: unknown) {
  if (!Array.isArray(raw)) return INVALID;
  return ok(raw);
}
