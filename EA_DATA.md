# EA Pro Clubs match data

Checked on 2026-12-10 against live FC 27 data.

## Access

- Endpoint: `https://proclubs.ea.com/api/fc/clubs/matches?platform=common-gen5&clubIds=<id>&matchType=<type>`.
  `matchType` is `leagueMatch`, `playoffMatch` or `friendlyMatch`.
- Club search (to find a club ID): `https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?platform=common-gen5&clubName=<name>`.
  (`/clubs/search` now returns 404.)
- **It works in a normal browser. Server requests get a 403 from EA's CDN.** We don't try to get around that,
  so a member pastes the page into `/importar`.
- It's unofficial and undocumented, so EA can change or remove it at any time. Manual entry stays available.
- It only returns the **last 5 matches per type**, so someone should import after every session.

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
