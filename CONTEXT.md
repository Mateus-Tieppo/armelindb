# Armelin FC — Opponent Scouting DB

Private website for **Armelin FC** (EA FC 27 Pro Clubs). When we face a team we have played
before, we want to know our history against them and what we learned about how they play.
Every match adds more data to that opponent's record.

> Status: **requirements phase**. Decisions below are agreed; anything still open is listed in
> [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

## Goals

- Look up an opponent **fast** (e.g. during matchmaking or before kickoff) and see:
  record (W/D/L) across **all** games, goals for/against, aggregated tags, notes, heatmaps.
- Logging a match must be **quick**. The minimum is opponent + score; everything else is optional.
- Over time, build enough data to spot patterns (GK weaknesses, penalty habits, where they
  attack/defend).

## Users and access

- Squad only, about 15 people. **No roles**: every member can create, edit, delete, rename and merge.
- Login with **Supabase Auth, e-mail + password**. (Discord login was dropped on 2026-12-10.)
- **Self sign-up for listed e-mails** (decided 2026-12-11): a member adds a player's e-mail on the **Membros**
  page, the player creates their own account. A "Before User Created" auth hook (`hook_before_user_created`)
  refuses e-mails not on the list. E-mail confirmation is off (free mailer limits), accepting that a listed
  e-mail could be claimed by someone else before the player signs up (fix: remove and re-add, delete the account).
- Members page `/membros`: list with account status and last sign-in, add, remove (not yourself, never the
  last one), own nickname, change own password (current password required).
- Access is also limited to an **allowlist of e-mails** (`public.members`), enforced in the database
  with Postgres Row Level Security (RLS), not only in the UI. An account that isn't on the list sees nothing.
- Every record stores who created it and who last edited it (taken from the login).

## UI

- Language: **Portuguese (pt-BR)**. Code and docs are in English.
- **Web first** (desktop), still usable on a phone.
- **Windows XP look**, using the [XP.css](https://github.com/botoxparty/XP.css) library (MIT):
  windows with title bars, Luna-blue buttons, Tahoma. It's a trial; if the look doesn't work out, swapping
  the CSS layer shouldn't touch the logic.
- Name field: shows existing teams **as you type** (autocomplete). There are no typo / "did you mean" suggestions.

## Domain rules

### Opponent identity (the team name is the key)

- A team is identified by its **name**. Names are compared after normalizing them
  (`name_key`): lowercase, trimmed, internal spaces collapsed, accents stripped.
  `"Réal  Madird FC "` → `real madird fc`.
- When someone logs a match with a name that matches an existing `name_key` (or an alias),
  the match is attached to that team. Otherwise a new team is created.
- **No fuzzy or typo suggestions.**
- **Rename**: changes the display name. The old name stays as an **alias**, so it still
  resolves to the same team.
- **Merge**: moves all matches, notes and aliases from team B into team A; B's name
  becomes an alias of A.
- **No platform** field (PS/Xbox/PC are irrelevant to us).

### Match

- Minimum: opponent, our goals, their goals, date (defaults to now).
- Optional: went to penalties? shootout result, their GK human/AI, their formation, a few style tags, notes,
  penalty kicks, goal placements.
- **Their formation** is back (2026-12-11, migration `20261211000600`): typed or picked on the match form in the
  game's format ("4-3-3", "4-3-3 (2)"); the team page and the top of the match page show the share of each
  formation among the matches where it was recorded.
- **Not tracked** (decided 2026-12-11): how full their squad is.
- No game mode field.
- Our own lineup and scorers are **not** tracked. The site is about the opponent.

### Notes and tags

- Both **quick tags** (tap to add) and **free text**.
- Notes exist **per match** and **per team** (general scouting notes). The team page
  shows the per-match notes aggregated alongside the general ones.
- Tags: a **short list** of 7 (decided 2026-12-11) in `src/lib/tags.ts`. The longer idea list stays in
  [TAGS.md](TAGS.md) to pick from later. Tags saved under ids that are later removed still show and can be unticked.

### Placement data and heatmaps (built 2026-12-11)

- **Free placement**: click anywhere on a drawn goal (no pitch: decided 2026-12-11, no shot origin). Every shot
  can be marked, not only goals (2026-12-11, migration `20261211000700`). We store normalized coordinates
  (`x`, `y` in 0..1, allowing slightly outside the frame for misses).
- Points from every match against the same team are combined into **heatmaps** on the team page and at the top of
  the match page: a smooth density map (each spot spreads a small soft blob; see-through = nothing, dark blue =
  several spots close together; one spot alone stays light blue), drawn as a small PNG built on the server (`src/lib/heatImage.ts`), with every exact spot on top.
  Hovering one of the six zones (thirds x high/low, "baixo, esquerda") shows the counts.
  Penalties get two maps per side: where the ball went and where the keeper went (a save counts as the keeper
  at the ball).
- Coordinate convention: seen from **behind the shooter** (as the game camera shows it).
- Events to record (all optional per match):

| Event | Where | Extra fields | Heatmap shows |
|---|---|---|---|
| Their penalty kick | goal | result (goal/saved/missed), where our keeper went | where their takers shoot |
| Our penalty kick | goal | result, where their keeper went | their GK's habits, where we beat him |
| Open-play shot **by us** | goal | result (goal/saved/missed) | their GK's weak spots, where we shoot |
| Open-play shot **by them** | goal | result | where they shoot and finish |

- Stored in `goal_events` (`kind` shot/penalty, `side` for/against, `x`, `y`, `outcome`, `gk_x`, `gk_y`). Each click
  is saved immediately on the match page; a shot clicked outside the frame is recorded as missed. `outcome` is
  required; the keeper position is penalties only.
- Tabs "Chute nosso" / "Chute deles": tick "Goleiro defendeu" for a save; "Somar no placar" (ticked by default)
  adds the shot to the score only when it is a goal. The +1 score buttons open the shot tab with it unticked.
- The match page has one tab per event type, each with its own goal. Penalty entry (2026-12-11, replaces the
  left/center/right "dive" radios): tick "Goleiro defendeu" and click the shot (keeper = ball), or click the shot and
  then where the keeper went (drawn as a keeper icon; "Não sei" skips it). The heatmaps draw the keeper icons and
  count which third the keeper went to and how often it was the side of the shot.

- Where they attack and defend (pitch zones) is **not** entered by hand. It's only planned through AI replay analysis.

## Pages (v1 draft)

- **Busca / Times**: search opponents by name; list of all opponents.
- **Time (team page)**, `/times/[id]` (built 2026-12-11): record, shootouts, GK type count, tag counts, 6 goal
  heatmaps (our shots, their shots, our penalties and their penalties, and where the keeper went on each side's penalties), EA stats (humans per
  game, human GK, shots, pass and tackle accuracy, reds, quits, GK save types, their most frequent players),
  general team notes (`teams.notes`), all matches with tags/notes. Actions: rename, merge (`merge_teams()`;
  refused for two different EA clubs). The teams list search also matches old names.
- **Registrar partida / match page**, `/partidas/[id]`: opened mid-match. Top: "O que já sabemos do <time>" (the
  team page summary, team notes and the 4 heatmaps from earlier matches, this one excluded). Then the form, with
  +1/− score buttons that save at once, and the goal/penalty tabs.
- **Geral (overview)**, `/geral` (built 2026-12-11): overall record, points percentage, goal difference, last 10
  results, matches still without EA data, most-played opponents, "Pedras no sapato" (worst wins-minus-losses,
  2+ games) and "Fregueses" (best). Reads only `team_records` and `matches`.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend + backend | **Next.js 16 (TypeScript)** on **Vercel** | The backend is Next.js server code (server actions / route handlers) running as Vercel serverless functions. Cache Components is on, so anything that reads the session must render behind `<Suspense>`. `src/proxy.ts` (formerly "middleware") refreshes the session and redirects logged-out users. |
| DB + Auth + Storage | **Supabase** (Postgres) | E-mail/password auth, RLS, storage for screenshots. Most rules live in the DB (RLS + SQL functions such as name normalization and merge). |
| Repo | Git, GitHub (private) | Vercel deploys automatically from GitHub. |
| Scheduled / heavy jobs | **GitHub Actions** | Daily Supabase keep-alive now; AI replay worker later. **No notebook, no Render.** |

- No separate backend service is needed. Vercel functions are short-lived (seconds to a few
  minutes, small request bodies), which is fine for everything except video. Video goes to GitHub Actions.
- Supabase free tier: 50k monthly active users, 500 MB DB, 1 GB storage. **Free projects pause after
  about 7 days without activity**. Fixed by the daily keep-alive (`.github/workflows/keepalive.yml`,
  see [SETUP.md](SETUP.md)).

## Later / ideas (not v1)

### AI replay analysis (phase 2, right after v1)

**Update (2026-12-15):** the video stays on the member's PC and is processed there. Recordings are 4 to 8 GB, and
the model must be free and local (Ollama). Step one is the goal timeline in [tools/replay](tools/replay/README.md).
The Drive + GitHub Actions flow below is the earlier plan.

Goal: have AI read the game from a full-match recording (passing, midfield, build-up, pressing) and
produce a **rough heatmap** of where the opponent plays. The video is **not kept**.

Proposed flow, with no server of our own:

1. A member records the match on PC (OBS / NVIDIA / AMD capture, 720p is enough) and drops
   the file into a shared **Google Drive** folder.
2. On the match page: **"Analisar replay"**, then pick or paste the Drive file. The site starts a
   GitHub Actions workflow (`workflow_dispatch`) through the GitHub API.
3. The runner downloads the file from Drive (service account with access to that folder), shrinks it
   with ffmpeg, and sends it to the AI model.
4. The AI returns structured JSON: written analysis, plus play/possession share per pitch zone
   (for example a 6×4 grid, which becomes the heatmap). It is saved on the match in Supabase.
5. The runner deletes the video from Drive and from the AI provider.

- Model: still open. Gemini takes video natively. Claude would need frames extracted with ffmpeg
  (it doesn't take video files directly). We'll compare the cost and quality of both on a real match.
- Limits: the AI heatmap is approximate (zones, not exact positions). Exact pass counts aren't reliable.
- Constraints: GitHub Actions free quota for private repos (enough for several matches a week;
  check usage), and a 6-hour max per job.

### Match-facts screenshot
Optional image attachment of the post-match stats screen; later, AI could read the numbers.

## EA match import (built, 2026-12-10)

The authenticated Next.js backend fetches recent matches from EA only when a member clicks **Atualizar partidas do EA** in the match-linking window. There is no scheduled EA polling or GitHub token dependency in this button flow. The database function `import_ea_matches()` then:

- skips matches already imported (by EA `matchId`) and matches that don't involve our club;
- finds the opponent by **EA club ID** first (follows in-game renames, and the old name becomes an alias), then by
  name/alias, and otherwise creates the team;
- stores score, date and type, plus the **whole raw EA match** in `matches.ea_data`.

What the data contains and what it lacks: [EA_DATA.md](EA_DATA.md). It only returns the last 5 matches
per type with the current request. Our club ID (Armelin FC = **622407**) is the env var `NEXT_PUBLIC_EA_CLUB_ID`.

### Notes during the game + EA data afterwards (drafts and merging): built 2026-12-11

The problem: EA creates nothing when a game starts. There's no per-game URL or ID. A match only appears in EA's
list **after it ends** (`matchId` and `timestamp`). So notes taken during the game always exist before EA's record, and
the two have to be merged afterwards. Every manually requested run uses the same merge rules.

Assumption: **only one person logs a given game**, so there's no handling for two people editing the same game.

1. **During the game, a draft is created.** "Registrar partida" asks for the opponent, with autocomplete over existing
   teams so people pick the existing name instead of typing a variant. A **draft** match is saved straight away with the
   opponent and `started_at` (when the form was opened). Tags, notes and placements are added during the game.
   The score is optional.
2. **After the game, the EA import fills in the draft.** For each EA match, look for an open draft with
   - the **same opponent** (EA club ID, current name or alias), and
   - `started_at` inside a **time window around EA's timestamp**, which is the **kickoff** (confirmed 2026-12-10).
     The draft is opened around kickoff, a bit before or during the game, so the window starts at about 10 min
     before kickoff and ends at about 25 min after (a Pro Clubs match lasts about 15–20 min). Tune it with real games.

   | Found | Action |
   |---|---|
   | 1 matching draft | Fill it in: EA score, `ea_match_id`, `ea_data`; status becomes complete |
   | No draft | Create a new match from EA data (current behaviour) |
   | Several (same opponent twice in a row) | Pair them **in time order**: 1st draft ↔ 1st EA match, and so on |
   | A draft in the time window with a **different** opponent name | Don't merge automatically; the import result asks "'Bodao' parece ser 'Bodao EC', juntar?" |

   **EA's score wins.** If the draft had a typed score that differs, keep EA's and show the difference in the import result.
3. **Manual fixes** for what auto-matching misses:
   - **"Vincular à partida do EA"** on a draft: pick one of that opponent's EA matches that isn't linked to notes yet.
   - **"Juntar partidas"**: merge two records of the same game. Notes, tags and placements come from the
     manual one, score and stats from the EA one.

Implemented in `supabase/migrations/20261211000000_match_drafts.sql` (`start_match()`, `merge_matches()`, the
new `import_ea_matches()`), pages `/partidas/nova` and `/partidas/[id]`, and the import page's merge suggestions.
The manual-match row is matched when its `ea_match_id` is null (draft or with a typed score).
A typed score (form or the +1/− buttons) doesn't complete a match: it stays a draft ("Rascunho") until EA data is
linked by the import or "Vincular à partida do EA". Its score still counts in the record meanwhile.
