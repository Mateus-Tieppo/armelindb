# EA Pro Clubs match data

Checked on 2026-12-10 against live FC 27 data.

## Access

- Endpoint: `https://proclubs.ea.com/api/fc/clubs/matches?platform=common-gen5&clubIds=<id>&matchType=<type>`.
  `matchType` is `leagueMatch`, `playoffMatch` or `friendlyMatch`.
- Club search (to find a club ID): `https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?platform=common-gen5&clubName=<name>`.
  (`/clubs/search` now returns 404.)
- The match-linking window has an **Atualizar partidas do EA** button. It starts the existing import workflow and refreshes the page after the workflow completes.
- It's unofficial and undocumented, so EA can change or remove it at any time. Manual entry stays available.
- The workflow requests the default window (five matches per type). The community client documents up to ten with `maxResultCount`, with no pagination.
- EA match imports run only when a member presses **Atualizar partidas do EA**; the workflow has no schedule and reports failures. `/api/pro-clubs/matches` reads previously imported rows; the live routes under `/api/pro-clubs/clubs` read EA directly (below).
- The manual importer uses the EA-approved browser-compatible request headers and acquires the same shared Supabase quota slot as live stats requests. EA 403/429 responses are recorded into shared exponential backoff; the importer stops rather than retrying.

## What one match contains

`matchId` (unique, used to skip duplicates), `timestamp` (unix seconds, when the match **ended**: checked on 2026-12-15 against 5 recordings), then for **each of the two clubs**:

### Club line (`clubs.<clubId>`)
| Field | Meaning |
|---|---|
| `goals`, `goalsAgainst` | score |
| `result` | `1` win · `2` loss · `4` draw |
| `winnerByDnf` | `1` if the win came from the other team disconnecting or quitting |
| `matchType` | `1` league · `3` playoff |
| `details.name`, `details.clubId` | club name and EA ID (the ID survives renames) |
| `details.customKit` | crest and kit colours, stadium name |
| `details.regionId`, `TEAM`/`teamId` | region, base team ID |

### Per **human** player (`players.<clubId>.<playerId>`)
AI-controlled players are **not** listed, so the number of entries = how many humans that team had.

| Group | Fields |
|---|---|
| Identity | `playername` (gamertag), `pos` (`goalkeeper`/`defender`/`midfielder`/`forward`), `archetypeid` (Pro archetype) |
| Attack | `goals`, `assists`, `shots` |
| Passing | `passesmade`, `passattempts` (→ pass accuracy) |
| Defence | `tacklesmade`, `tackleattempts`, `redcards` |
| Goalkeeper | `saves`, `goalsconceded`, `cleansheetsgk`, and save types: `reflexSaves`, `parrySaves`, `ballDiveSaves`, `punchSaves`, `crossSaves`, `goodDirectionSaves` |
| Overall | `rating` (match rating), `mom` (man of the match), `secondsPlayed` |
| Events | `match_event_aggregate_0..3`: `id:count` lists, decoded in `src/lib/eaEvents.ts` (see below) |
| Unclear / unused | `vproattr` (blank in practice), `SCORE`, `gameTime`, `realtimegame`, `realtimeidle`, `namespace`, `userResult`, `vprohackreason` |

### Per club totals (`aggregate.<clubId>`)
The sum of the player stats above.

### How far the event counters can be trusted

Checked on 2026-12-15 against our 10 latest league matches (133 player entries):

- Shots on target split by inside/outside the box add up for every player.
- Completed passes match EA's `passesmade` or differ by 1 to 3. One player who left early differed by more.
- Lost tackles (event 1) don't add up to `tackleattempts`, so the pages don't use them.
- **When a club quits, EA zeroes its players' totals and records 3 x 0, but keeps their events.** `src/lib/eaStats.ts`
  reads those players from the events. Goals scored by AI players are still missing.

The match page ("Estatísticas da partida") and the opponent page ("Como eles jogam") show these numbers.

## What it does NOT have

Possession, xG, shot locations, penalty shootout details, formation, the AI players, half-by-half events.
Those stay manual (tags, placement heatmaps) or come from the AI replay analysis later.

## How we store it

`matches.ea_data` keeps the whole raw match (both clubs, every player), so new stats can be extracted later
without re-importing. Score, date, type and opponent are copied into normal columns. See
`supabase/migrations/20261210000300_ea_import.sql`.

## Website statistics API

Use the same-origin `GET /api/pro-clubs/matches` with a signed-in squad member's session.

| Query | Result |
|---|---|
| `?limit=20` | Recent imported matches. The default is 20, with a range of 1 to 50. |
| `?matchId=1000000000001` | An imported match and its human player statistics for both clubs. Use the EA match ID returned by the list, as a string. |

The list returns `{source: "stored_ea_matches", matches: [...]}`. Each match has `id`, `ea_match_id`,
`ea_match_type`, `played_at`, `goals_for`, `goals_against`, `result`, and `teams` (`name` and `ea_club_id`).
The detail response returns `{source, match, players}`. Each player has `clubId`, `playerId`, `name`,
`position`, `rating`, and `stats` (goals, assists, shots, passes, tackles, saves, goals conceded,
clean sheets, match awards, red cards and seconds played). Missing or invalid numbers are `null`.
The API returns `404` when an EA match ID has never been imported. An empty list means there are no imported matches.

Queries are limited to five seconds. The API caches successful results for 30 seconds and allows 30 requests per
minute per member, per running instance. Serverless instances have independent limits and caches. Clients receive
`Retry-After` with `429` responses. Responses are private and excluded from browser/CDN caches. Membership is checked
before the server cache is used, and Supabase reads use the signed-in member's session and existing RLS.

`/api/pro-clubs/matches` reads only Supabase. Live data comes from the routes below.

## Live EA API (`/api/pro-clubs/clubs/...`)

Same-origin, members only (same session check as above), with a local cap of 20 requests per minute per member
per live route and Vercel instance. The browser only talks to these routes; the server talks to EA. Any club ID
works, so opponents can be scouted too.

Outbound EA traffic is additionally governed by a shared Supabase-backed quota gate, so Vercel instances share
the approved application allowance: 120 requests per minute, a burst of 30 per 10 seconds, at most 10 concurrent
requests, and 50,000 requests per UTC day. The gate is member-checked through RPC functions; its tables have RLS
enabled and are not directly accessible through the Supabase API.

| Route | EA endpoint | Server cache |
|---|---|---|
| `GET /api/pro-clubs/clubs?name=<2-32 chars>&scope=all_time\|current_season` | `allTimeLeaderboard/search`, `currentSeasonLeaderboard/search` | 10 min |
| `GET /api/pro-clubs/clubs/<clubId>/info` | `clubs/info` | 1 h |
| `GET /api/pro-clubs/clubs/<clubId>/stats` | `clubs/overallStats` | 5 min |
| `GET /api/pro-clubs/clubs/<clubId>/members` | `members/stats` (current season) | 10 min |
| `GET /api/pro-clubs/clubs/<clubId>/career` | `members/career/stats` (totals at the club) | 30 min |
| `GET /api/pro-clubs/clubs/<clubId>/matches?type=league\|playoff\|friendly&events=0\|1` | `clubs/matches` (10 most recent, every human player of both clubs) | 2 min |
| `GET /api/pro-clubs/clubs/<clubId>/playoff-achievements` | `club/playoffAchievements` | 6 h |

Responses: `{source: "ea_live", dataset, clubId, fetchedAt, stale, data}`. Numbers are numbers (EA sends text),
missing or malformed fields are `null`, and crests are returned as ids (`teamId`, `crestAssetId`,
`customCrest`), not EA image URLs. `events=1` adds about 90 stats per player decoded from
`match_event_aggregate_*` (passes by direction and length, possession won/lost per third, fouls, ...).
`stats.recentForm` is EA's own last-10 list and can miss matches; use `matches` for history.

| Status | `error` | Meaning |
|---|---|---|
| 400 | `invalid_query`, `invalid_club_id` | Unknown query parameter or bad value |
| 404 | `club_not_found`, `unknown_dataset` | EA answers an unknown club ID with a 500. `clubs/info` names the error (`CLUBS_ERR_INVALID_CLUB_ID`), so `info` gives 404; the other endpoints send a generic error page, so they give 502 `ea_unreachable` |
| 503 | `ea_refused` | EA answered 403/429. Shared exponential backoff honors `Retry-After` |
| 503 | `ea_busy` | The shared EA quota or bounded local queue is full |
| 503 | `ea_quota_unavailable` | The shared quota could not be checked; no request is sent to EA |
| 504 | `ea_timeout` | EA took more than 8 seconds |
| 502 | `ea_unreachable`, `ea_bad_response` | Network error, 5xx, non-JSON (often a block page) or an unexpected shape |

Errors from EA carry `Retry-After`. When EA fails but an earlier answer (up to 6 hours old) is cached, that answer
is returned with `stale: true` instead.

### How it talks to EA (`src/lib/eaClient.ts`)

- Read-only GETs use the browser-compatible headers required by the supported community client, under EA's
  approval for this integration. No EA account credentials or cookies are sent.
- Identical concurrent requests share one call per Vercel instance. Response caches and in-flight request
  deduplication are instance-local; the Supabase quota gate is shared across instances and enforces the approved
  application-level rate, burst, concurrency, and daily limits.
- Every dataset is cached for at least 2 minutes (the minimum approved is 60 seconds). On 403/429, the client
  honors `Retry-After`, records a shared exponential backoff, and stops sending EA requests until it expires.
  If the shared quota service is unavailable, the client fails closed without contacting EA.
- Validation and normalization: `src/lib/eaParse.ts`, tested by `npm run test:ea`. A wrong overall shape is
  rejected (EA probably changed the endpoint); a bad single field becomes `null`.

The **Atualizar partidas do EA** button uses the authenticated Next.js backend and the same shared quota/cache
as live route requests. The operator-triggered GitHub Actions importer (`scripts/import-ea.mjs`) also uses the
approved headers and shared quota RPCs; it remains manual-only and is not required by the website button.

### Adding a statistic

Add an entry to `CLUB_DATASETS` in `src/lib/eaDatasets.ts` (endpoint, club parameter, cache time, accepted
query) and a parser in `src/lib/eaParse.ts` with a test in `scripts/test-ea.mjs`.

### Relation to fc27-clubs-api

The [fc27-clubs-api](https://github.com/1erkandogan/fc27-clubs-api) Python client (MIT) documents these
endpoints; its endpoint map, field meanings, match-result rule and event-id table are ported to TypeScript here
(`eaParse.ts`, `eaEvents.ts`) rather than running Python next to Next.js. The browser-compatible request headers
documented by that client are used under the approval text shared for this integration. `eaClient.ts` adds the
shared application quota, caching, timeouts, response validation, and backoff; it stops on EA refusals rather than
trying alternate routes or bypassing the quota.

The endpoints are unofficial and undocumented: EA can change or remove them, and its terms govern automated
access. Keep the traffic low (the caches above) and treat EA data as best effort.
