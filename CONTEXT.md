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
- Login with **Discord OAuth** (through Supabase Auth). Access is limited to an **allowlist**
  of Discord user IDs, enforced in the database with Postgres Row Level Security (RLS), not
  only in the UI. Any other Discord account that logs in sees nothing.
- Every record stores who created it and who last edited it (taken from the login).

## UI

- Language: **Portuguese (pt-BR)**. Code and docs are in English.
- **Web first** (desktop), still usable on a phone.
- **Old-school look**. The exact reference is still open.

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
- Optional: went to penalties? shootout result, formation/style tags, notes, penalty kicks,
  shot placements.
- No game mode field.
- Our own lineup and scorers are **not** tracked. The site is about the opponent.

### Notes and tags

- Both **quick tags** (tap to add) and **free text**.
- Notes exist **per match** and **per team** (general scouting notes). The team page
  shows the per-match notes aggregated alongside the general ones.
- Tag catalogs (GK weaknesses, playstyle, formation, ...) still have to be defined together. See
  [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

### Placement data and heatmaps

- **Free placement**: click anywhere on a drawn goal (and possibly on a pitch). We store
  normalized coordinates (`x`, `y` in 0..1, allowing slightly outside the frame for misses).
- Points from every match against the same team are combined into **heatmaps** on the
  team page (e.g. where their penalty takers shoot, where their GK concedes).
- Coordinate convention: seen from **behind the shooter** (as the game camera shows it).

## Pages (v1 draft)

- **Busca / Times**: search opponents by name; list of all opponents.
- **Time (team page)**: record across all games, goals for/against, list of all matches,
  most frequent tags, general notes plus per-match notes, heatmaps. Actions: rename, merge.
- **Registrar partida**: quick form; full details optional / collapsible.
- **Geral (overview)**: our overall record, most-played opponents, totals.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend + API | **Next.js (TypeScript)** on **Vercel** | Server actions / route handlers. No separate backend in v1. |
| DB + Auth + Storage | **Supabase** (Postgres) | Discord OAuth, RLS, storage for screenshots. |
| Repo | Git, GitHub (private) | Vercel deploys automatically from GitHub. |
| Later: heavy jobs | Old notebook (or Render) as a **worker** | Only if replay AI analysis is built; it polls a job table in Supabase, so it doesn't need to be exposed to the internet. |

Why not Render for DB/backend in v1: Render's free web services sleep when idle (slow cold
starts), and its free Postgres is time-limited. Supabase's free tier covers us (50k monthly
active users; the "15" is not a user limit). One caveat: **free Supabase projects pause after
about 1 week of no activity**. They can be resumed in the dashboard, or a scheduled ping can keep them awake.

## Later / ideas (not v1)

- **AI replay analysis**: upload a recording of a full match, and AI analyzes passing and the midfield
  game. See notes in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
- **Match-facts screenshot**: attach the post-match stats screen; possibly have AI read the numbers.
- **Auto-import from EA's Pro Clubs endpoints** (unofficial). Needs investigation.
