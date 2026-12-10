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
- The existing scheduled importer uses ordinary JSON requests and reports failures. The statistics API below reads previously imported rows.

## What one match contains

`matchId` (unique, used to skip duplicates), `timestamp` (unix seconds, the **kickoff**), then for **each of the two clubs**:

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
| Unclear / unused | `match_event_aggregate_0..3` (encoded `id:count` event lists, meaning unknown), `vproattr` (blank in practice), `SCORE`, `gameTime`, `realtimegame`, `realtimeidle`, `namespace`, `userResult`, `vprohackreason` |

### Per club totals (`aggregate.<clubId>`)
The sum of the player stats above.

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

The current data source is Supabase. The route has no transport to EA. The
[community Python client's endpoint reference](https://1erkandogan.github.io/fc27-clubs-api/endpoints/)
documents the club leaderboards, club details, overall stats, club members, member careers, and playoff achievements.
Those datasets require their own permitted feed. The client's default HTTP transport imitates a browser to get past
EA's edge filtering, so it is not a data source for this route. An EA-authorized feed could be imported into Supabase
without changing how the browser authenticates or accesses the website API.
