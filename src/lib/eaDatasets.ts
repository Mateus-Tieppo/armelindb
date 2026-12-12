import "server-only";
import { json } from "@/lib/apiRoute";
import { eaGet, type EaFailure } from "@/lib/eaClient";
import {
  parseClubInfo, parseClubMatches, parseClubSearch, parseClubStats, parseMemberCareer, parseMemberStats,
  parsePlayoffAchievements, type Parsed,
} from "@/lib/eaParse";

// What /api/pro-clubs/clubs/[clubId]/[dataset] can serve. To add a statistic, add an entry: the EA
// endpoint and its club parameter (EA mixes clubId and clubIds), how long to cache it, which query
// parameters it accepts, and its parser in eaParse.ts.

const MINUTE = 60_000;

type Query = Record<string, string>;

type Dataset = {
  endpoint: string;
  clubParam: "clubId" | "clubIds";
  ttlMs: number;
  // Validates the route's query string; returns the EA parameters and parser options, or null.
  query?: (params: URLSearchParams) => { ea: Query; options: Query } | null;
  parse: (raw: unknown, clubId: string, options: Query) => Parsed<unknown>;
};

const MATCH_TYPES: Record<string, string> = { league: "leagueMatch", playoff: "playoffMatch", friendly: "friendlyMatch" };

export const CLUB_DATASETS: Record<string, Dataset> = {
  info: { endpoint: "clubs/info", clubParam: "clubIds", ttlMs: 60 * MINUTE, parse: parseClubInfo },
  stats: { endpoint: "clubs/overallStats", clubParam: "clubIds", ttlMs: 5 * MINUTE, parse: parseClubStats },
  members: { endpoint: "members/stats", clubParam: "clubId", ttlMs: 10 * MINUTE, parse: parseMemberStats },
  career: { endpoint: "members/career/stats", clubParam: "clubId", ttlMs: 30 * MINUTE, parse: parseMemberCareer },
  // The 10 most recent matches of one type (EA's maximum; there is no paging), each with every human
  // player's stats for both clubs. ?events=1 adds the decoded event stats per player.
  matches: {
    endpoint: "clubs/matches",
    clubParam: "clubIds",
    ttlMs: 2 * MINUTE,
    query: (params) => {
      const type = params.get("type") ?? "league";
      const events = params.get("events") ?? "0";
      if (!MATCH_TYPES[type] || !/^[01]$/.test(events) || !onlyKeys(params, ["type", "events"])) return null;
      return { ea: { matchType: MATCH_TYPES[type], maxResultCount: "10" }, options: { events } };
    },
    parse: (raw, clubId, options) => parseClubMatches(raw, clubId, { events: options.events === "1" }),
  },
  "playoff-achievements": {
    endpoint: "club/playoffAchievements",
    clubParam: "clubId",
    ttlMs: 6 * 60 * MINUTE,
    parse: parsePlayoffAchievements,
  },
};

const SEARCH_ENDPOINTS: Record<string, string> = {
  all_time: "allTimeLeaderboard/search",
  current_season: "currentSeasonLeaderboard/search",
};

function onlyKeys(params: URLSearchParams, allowed: string[]) {
  const keys = [...params.keys()];
  return keys.every((key) => allowed.includes(key)) && new Set(keys).size === keys.length;
}

export function parseClubId(value: string) {
  return /^\d{1,15}$/.test(value) && Number(value) > 0 ? value : null;
}

// ?name=<2-32 chars>&scope=all_time|current_season
export function parseSearchQuery(params: URLSearchParams) {
  const name = params.get("name")?.trim() ?? "";
  const scope = params.get("scope") ?? "all_time";
  if (!onlyKeys(params, ["name", "scope"]) || name.length < 2 || name.length > 32 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return SEARCH_ENDPOINTS[scope] ? { name, scope } : null;
}

const FAILURE_STATUS: Record<EaFailure, number> = {
  ea_not_found: 404,
  ea_refused: 503,
  ea_busy: 503,
  ea_quota_unavailable: 503,
  ea_timeout: 504,
  ea_unreachable: 502,
  ea_bad_response: 502,
};

async function respond(endpoint: string, eaParams: Query, ttlMs: number, parse: (raw: unknown) => Parsed<unknown>, meta: Query) {
  const result = await eaGet(endpoint, eaParams, ttlMs);
  if (!result.ok) {
    if (result.error === "ea_not_found") return json({ error: "club_not_found" }, 404);
    return json({ error: result.error }, FAILURE_STATUS[result.error], { "Retry-After": String(result.retryAfterSeconds) });
  }
  const parsed = parse(result.data);
  if (parsed.kind === "not_found") return json({ error: "club_not_found" }, 404);
  if (parsed.kind === "invalid") {
    console.error(`EA ${endpoint}: unexpected response shape`);
    return json({ error: "ea_bad_response" }, 502);
  }
  return json({
    source: "ea_live",
    ...meta,
    fetchedAt: new Date(result.fetchedAt).toISOString(),
    // True when EA failed and this is the last good answer (up to 6 hours old).
    stale: result.stale,
    data: parsed.data,
  });
}

export function serveClubDataset(clubId: string, name: string, params: URLSearchParams) {
  const dataset = Object.hasOwn(CLUB_DATASETS, name) ? CLUB_DATASETS[name] : null;
  if (!dataset) return Promise.resolve(json({ error: "unknown_dataset" }, 404));
  const query = dataset.query ? dataset.query(params) : onlyKeys(params, []) ? { ea: {}, options: {} } : null;
  if (!query) return Promise.resolve(json({ error: "invalid_query" }, 400));
  return respond(
    dataset.endpoint,
    { [dataset.clubParam]: clubId, ...query.ea },
    dataset.ttlMs,
    (raw) => dataset.parse(raw, clubId, query.options),
    { dataset: name, clubId, ...query.options },
  );
}

export function serveClubSearch(name: string, scope: string) {
  // EA matches names case-insensitively, so lowercase them to share cache entries.
  return respond(SEARCH_ENDPOINTS[scope], { clubName: name.toLowerCase() }, 10 * MINUTE, parseClubSearch, {
    dataset: "search",
    scope,
  });
}
