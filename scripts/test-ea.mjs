// Tests for the EA response parsers and the event decoder. Run: npm run test:ea
// Fixtures follow the anonymized shapes in fc27-clubs-api's endpoint reference ("Example FC" = 1001).

import assert from "node:assert/strict";
import { test } from "node:test";
import { EA_MATCH_TYPES, EA_REQUEST_HEADERS } from "../src/lib/ea.ts";
import { decodeEvents, parseEventAggregates } from "../src/lib/eaEvents.ts";
import { matchSides, opponentStats, playStyle } from "../src/lib/eaStats.ts";
import { fetchEaMatchDatasets } from "../src/lib/eaMatchDatasets.ts";
import {
  parseClubInfo, parseClubMatches, parseClubSearch, parseClubStats, parseMemberCareer, parseMemberStats,
  parsePlayoffAchievements,
} from "../src/lib/eaParse.ts";

const kit = { stadName: "Example Stadium", selectedKitType: "1", crestAssetId: "555", kitColor1: "16777215", kitColor2: "0", kitColor3: "x" };
const info = { name: "Example FC", clubId: 1001, regionId: 1000000, teamId: 100, customKit: kit };

test("EA request headers match the approved compatibility set", () => {
  assert.equal(EA_REQUEST_HEADERS.Accept, "application/json");
  assert.equal(EA_REQUEST_HEADERS["Sec-Fetch-Site"], "same-origin");
  assert.match(EA_REQUEST_HEADERS["User-Agent"], /^Mozilla\/5\.0/);
});

test("EA match refresh stops after a refusal instead of escalating it across types", async () => {
  const calls = [];
  const datasets = await fetchEaMatchDatasets(EA_MATCH_TYPES, async (type) => {
    calls.push(type);
    return { ok: false, error: "ea_refused", retryAfterSeconds: 60, status: 403 };
  });
  assert.deepEqual(calls, ["leagueMatch"]);
  assert.equal(datasets[0].failure.status, 403);
});

test("club search: coerces numbers, keeps crest ids, drops broken rows", () => {
  const parsed = parseClubSearch([
    { clubId: "1001", clubName: "Example FC", wins: "20", ties: "2", losses: "3", currentDivision: "2", bestDivision: null, reputationtier: "1", clubInfo: info },
    { clubId: "nope", clubName: "Broken" },
    "garbage",
  ]);
  assert.equal(parsed.kind, "ok");
  assert.equal(parsed.data.length, 1);
  const [club] = parsed.data;
  assert.equal(club.clubId, "1001");
  assert.equal(club.wins, 20);
  assert.equal(club.bestDivision, null);
  assert.equal(club.crestAssetId, "555");
  assert.equal(club.customCrest, true);
  assert.equal(club.stadium, "Example Stadium");
  assert.equal(parseClubSearch({}).kind, "invalid");
  assert.deepEqual(parseClubSearch([]), { kind: "ok", data: [] });
});

test("club info: dict keyed by id, colours as hex, unknown club is not_found", () => {
  const parsed = parseClubInfo({ 1001: info }, "1001");
  assert.equal(parsed.kind, "ok");
  assert.equal(parsed.data.name, "Example FC");
  assert.equal(parsed.data.teamId, "100");
  assert.deepEqual(parsed.data.colors, ["#ffffff", "#000000", null, null]);
  assert.equal(parseClubInfo({ 1001: info }, "2001").kind, "not_found");
  assert.equal(parseClubInfo([], "1001").kind, "not_found");
  assert.equal(parseClubInfo("<html>", "1001").kind, "invalid");
});

test("overall stats: recent form pairs results with opponents and skips -1", () => {
  const parsed = parseClubStats([{
    clubId: "1001", wins: "20", ties: "2", losses: "3", wstreak: "3", unbeatenstreak: "8", skillRating: "1500",
    lastMatch0: "1", lastOpponent0: "2001", lastMatch1: "3", lastOpponent1: "2002", lastMatch2: "-1", lastOpponent2: "2003",
  }], "1001");
  assert.equal(parsed.kind, "ok");
  assert.equal(parsed.data.skillRating, 1500);
  assert.equal(parsed.data.winStreak, 3);
  assert.deepEqual(parsed.data.recentForm, [
    { opponentClubId: "2001", result: "win" },
    { opponentClubId: "2002", result: "draw" },
  ]);
  assert.equal(parseClubStats([], "1001").kind, "not_found");
  assert.equal(parseClubStats([{ clubId: "9" }], "1001").kind, "invalid");
});

test("members and career: blank fields of members without games become null", () => {
  const stats = parseMemberStats({
    members: [
      { name: "Player1", gamesPlayed: "18", winRate: "94", ratingAve: "7.4", proOverall: "78", favoritePosition: "defender", cleanSheetsGK: "0" },
      { name: "Player2", gamesPlayed: "0", favoritePosition: "", proName: "" },
      { gamesPlayed: "3" },
    ],
    positionCount: { defender: 1 },
  });
  assert.equal(stats.kind, "ok");
  assert.equal(stats.data.length, 2);
  assert.equal(stats.data[0].averageRating, 7.4);
  assert.equal(stats.data[0].cleanSheetsGk, 0);
  assert.equal(stats.data[1].position, null);
  assert.equal(stats.data[1].proName, null);

  const career = parseMemberCareer({ members: [{ name: "Player1", gamesPlayed: "29", goals: "5", favoritePosition: "forward" }] });
  assert.deepEqual(career.data[0], {
    gamertag: "Player1", position: "forward", gamesPlayed: 29, goals: 5, assists: null, averageRating: null, manOfTheMatch: null,
  });
  assert.equal(parseMemberStats({ nothing: true }).kind, "invalid");
});

const player = {
  playername: "Player1", pos: "midfielder", rating: "6.10", goals: "1", assists: "0", shots: "2", passesmade: "20",
  passattempts: "25", secondsPlayed: "635", match_event_aggregate_0: "215:18,216:5,30:8,108:2", match_event_aggregate_1: "30:1,bad,7:x",
};
const match = (us, them) => ({
  matchId: "1000000000001",
  timestamp: 1767297600,
  clubs: {
    1001: { goals: "2", goalsAgainst: "1", winnerByDnf: "0", details: info, ...us },
    2001: { goals: "1", goalsAgainst: "2", winnerByDnf: "0", details: { name: "Opponent A", clubId: 2001 }, ...them },
  },
  players: { 1001: { 501: player }, 2001: { 601: { ...player, playername: "Rival" } } },
});

test("matches: league result from wins/losses, friendly result from the score", () => {
  const league = parseClubMatches([match({ wins: "0", losses: "1", ties: "0" }, {})], "1001", { events: false });
  assert.equal(league.kind, "ok");
  const [game] = league.data;
  assert.equal(game.result, "loss"); // EA's flags win over the score
  assert.equal(game.playedAt, "2026-01-01T20:00:00.000Z");
  assert.deepEqual(game.opponent, { clubId: "2001", name: "Opponent A" });
  assert.equal(game.players.length, 2);
  assert.equal(game.players[0].events, undefined);

  const friendly = parseClubMatches([match({ wins: "0", losses: "0", ties: "0" }, { winnerByDnf: "1" })], "1001", { events: false });
  assert.equal(friendly.data[0].result, "win");
  assert.equal(friendly.data[0].dnf, true);

  assert.deepEqual(parseClubMatches([{ matchId: "1", clubs: {} }], "1001", { events: false }), { kind: "ok", data: [] });
  assert.equal(parseClubMatches({}, "1001", { events: false }).kind, "invalid");
});

test("matches: ?events=1 decodes each player's event counters", () => {
  const parsed = parseClubMatches([match({ wins: "1" }, {})], "1001", { events: true });
  const events = parsed.data[0].players.find((p) => p.playerId === "501").events;
  assert.equal(events.passesCompleted, 18);
  assert.equal(events.passesCompletedForward, 9); // summed across buckets
  assert.equal(events.passesCompletedDirectionUnknown, 9);
  assert.equal(events.possessionWonDefensiveThird, 2);
  assert.equal(events.goals, 0);
});

test("event aggregates: malformed pairs ignored, remainders floored at 0", () => {
  assert.deepEqual([...parseEventAggregates({ match_event_aggregate_0: "1:2, 3:4,x:1,5", other: "9:9" })], [[1, 2], [3, 4]]);
  assert.equal(decodeEvents({ match_event_aggregate_0: "215:1,30:5" }).passesCompletedDirectionUnknown, 0);
});

test("playoff achievements: preserve the undocumented response shape", () => {
  const response = [{ futureField: "EA-defined", nested: { value: 7 } }];
  assert.deepEqual(parsePlayoffAchievements(response), { kind: "ok", data: response });
  assert.deepEqual(parsePlayoffAchievements([]), { kind: "ok", data: [] });
  assert.equal(parsePlayoffAchievements({ achievements: [] }).kind, "invalid");
});

test("play style: sums every human's events and keeps thirds apart", () => {
  const withEvents = (aggregate) => ({ ...player, match_event_aggregate_0: aggregate, match_event_aggregate_1: "" });
  const game = match({}, {});
  game.players[2001] = {
    601: withEvents("215:10,24:7,28:3,217:2,218:1,13:2,19:1,37:2,36:1,107:4,108:1"),
    602: withEvents("215:5,24:5,217:1,18:1,107:2,106:1"),
    603: withEvents(""), // never on the pitch
  };
  const style = playStyle("2001", [game, { clubs: {}, players: {} }, null]);
  assert.equal(style.games, 1);
  assert.deepEqual([style.shots, style.shotsOnTarget, style.shotsInsideBox, style.shotsOutsideBox], [4, 3, 2, 2]);
  assert.deepEqual([style.passesShort, style.passesLong, style.crosses, style.crossTries], [12, 3, 1, 3]);
  assert.deepEqual(style.lost, { defensive: 0, middle: 1, attacking: 6 });
  assert.deepEqual(style.won, { defensive: 1, middle: 0, attacking: 0 });
  assert.equal(playStyle("3001", [game]), null);
});

test("a club that quit has its zeroed totals recovered from the events", () => {
  const game = match({ goals: "3", goalsAgainst: "0", winnerByDnf: "1" }, { goals: "0", goalsAgainst: "3" });
  game.players[2001][601] = {
    ...player, goals: "0", shots: "0", passesmade: "0", passattempts: "0",
    match_event_aggregate_0: "215:13,216:2,217:3,218:1,214:1", match_event_aggregate_1: "",
  };
  const { us, them } = matchSides(game, "1001", null);
  assert.equal(us.quit, false);
  assert.equal(them.quit, true);
  assert.equal(them.humanGoals, 1);
  assert.deepEqual([them.players[0].shots, them.players[0].passes, them.players[0].passTries], [4, 13, 15]);
  // EA's own totals win whenever they are there.
  assert.deepEqual([us.players[0].passes, us.players[0].passTries], [20, 25]);
  assert.equal(opponentStats("2001", [game]).shotsPerGame, 4);
  assert.equal(opponentStats("2001", [game]).quitGames, 1);
});

test("match sides: found from either club id, null when neither is known", () => {
  const game = match({}, {});
  assert.equal(matchSides(game, null, "2001").us.clubId, "1001");
  assert.equal(matchSides(game, "1001", null).them.clubId, "2001");
  assert.equal(matchSides(game, null, null), null);
  assert.equal(matchSides(null, "1001", "2001"), null);
});
