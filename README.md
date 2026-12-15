# Armelin FC — Scout

Private opponent-scouting database for **Armelin FC** (EA FC 27 Pro Clubs). When we face a team we've
played before, the site shows our record against them and what we learned about how they play. Every
match adds more data.

> **Status:** early development. Login, the members allowlist, the EA match import, the opponents list, the
> manual match form (drafts merged with EA data, goal placement) and the opponent page (heatmaps, EA stats,
> rename/merge) and the members page (self sign-up for listed e-mails) are built and tested locally. The Supabase project isn't created yet and nothing is deployed.

## Docs

| File | What's in it |
|---|---|
| [CONTEXT.md](CONTEXT.md) | **Start here.** Goals, domain rules, decisions, stack, plans |
| [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) | What's still undecided |
| [EA_DATA.md](EA_DATA.md) | What the EA Pro Clubs match data contains and how we import it |
| [TAGS.md](TAGS.md) | Draft tag catalog (scouting tags) |
| [SETUP.md](SETUP.md) | Supabase, accounts/members, keep-alive, Vercel deploy |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents (also worth reading as a human) |

## Quick start

Requires **Node.js 20.9+** (current LTS recommended).

```powershell
npm install
```

```powershell
npm run dev
```

The app runs at http://localhost:3000. **No Supabase needed to work on the UI**: without `.env.local`, dev mode
renders every page with a "Configuração pendente" notice. To use real data, copy `.env.example` to `.env.local`
and fill it in (ask the team for the values; see [SETUP.md](SETUP.md)).

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next's route types, then runs `tsc` |
| `npm run test:db` | Runs every migration in **PGlite** (Postgres in WASM) with Supabase stubs, then tests RLS, name matching, aliases and the EA import. No Supabase or Docker needed |
| `npm run test:ea` | Tests the EA response parsers and the match event decoder |

CI runs lint, typecheck, build, DB and EA parser tests on every push and PR (`.github/workflows/ci.yml`).

## Stack

- **Next.js 16** (App Router) on **Vercel**. This version differs from older Next.js: middleware is now
  `src/proxy.ts`, and **Cache Components** is on. Read `node_modules/next/dist/docs/` before using an API you
  haven't used in this version.
- **Supabase**: Postgres, Row Level Security, e-mail/password auth (self sign-up only for e-mails on the members list, via an auth hook).
- **GitHub Actions**: CI, and a daily keep-alive so the free Supabase project doesn't pause.
- **UI**: Windows XP look via a vendored, patched copy of [XP.css](src/styles/xp/README.md). Interface text is in
  **Portuguese (pt-BR)**; code, comments and docs are in English.

## Project layout

```
src/
  proxy.ts                 session refresh + redirect to /login (optimistic check only)
  app/
    layout.tsx             <html>, XP.css, desktop background
    login/                 e-mail/password sign-in; login/criar-conta: sign-up for listed e-mails
    auth/signout/          POST → sign out
    (app)/                 everything behind login
      layout.tsx           member gate (behind <Suspense>) + taskbar
      page.tsx             Times: opponents with W/D/L, search
      partidas/nova/       start a match (draft) + list of matches without EA data
      partidas/[id]/       match editor: score, shootout, GK type, tags, notes, goal placement; link to EA; delete
      partidas/actions.ts  server actions: start, save, delete, merge, goal events
      times/[id]/          opponent page: record, heatmaps, EA stats, notes, matches, rename/merge
      membros/             members list, add/remove, own nickname and password
      geral/               overview (placeholder)
  components/              Window (XP window), Taskbar, Clock, SetupNotice, LoadingWindow, GoalHeatmap
  lib/
    auth.ts                getSession(): anonymous / not_member / member
    ea.ts                  EA endpoint URLs and constants
    eaClient.ts            the only code that calls EA live: throttle, cache, back-off
    eaDatasets.ts          live EA datasets served by /api/pro-clubs/clubs (add new stats here)
    eaParse.ts, eaEvents.ts  validate/normalize EA responses; decode match event counters
    tags.ts                GK type and the short tag list
    goal.ts                goal-frame coordinates shared by placement and heatmaps
    eaStats.ts             opponent stats computed from the stored raw EA matches
    format.ts              pt-BR date/score formatting
    supabase/              browser + server clients, env
  styles/xp/               vendored XP.css + fonts
supabase/
  migrations/              SQL, applied in filename order
  tests/                   PGlite test runner + Supabase stubs
```

## How it works (the important bits)

- **The database is the security boundary.** Every table has RLS that allows access only when `public.is_member()`
  is true: the caller's e-mail (from `auth.users`) must be in `public.members`. The app's own checks
  (`proxy.ts`, the `(app)` layout) are for UX only. The publishable key is public by design.
- **Business rules live in SQL.** Team identity (normalized name + aliases + EA club ID),
  `find_or_create_team()` and `import_ea_matches()` are Postgres functions, so they're atomic and covered by
  `npm run test:db`.
- **Cache Components:** anything that reads cookies or the session must render inside `<Suspense>`, or the build fails.
  The `(app)` layout already wraps every page in a member gate behind `<Suspense>`.
- **EA data:** the authenticated Next.js backend imports matches only when a member manually starts the update from the match page;
  there is no scheduled EA polling. The full raw match is stored in `matches.ea_data`, so new stats can be
  extracted later without re-importing. Live club data (search, stats, members, recent matches) is served to
  members by `/api/pro-clubs/clubs/...`. See [EA_DATA.md](EA_DATA.md).

## Working on it

- **Branches + PRs** into `main`; CI must be green. Vercel will deploy `main` once it's set up.
- **Migrations:** add a new file `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql`. Once a migration has been applied
  to the real project, **never edit it**; write a new one. Every new table gets RLS with `public.is_member()`
  policies, and every change should come with a test in `supabase/tests/run.mjs`.
- **Never** use the Supabase secret / `service_role` key in the app, and never commit `.env.local`.

## Roadmap

Next up (details in [CONTEXT.md](CONTEXT.md)):

1. ~~Manual match form with drafts merged with EA data~~ (done)
2. ~~Goal placement on the match page~~ (done: goals and penalties, both sides)
3. ~~Opponent page: record, matches, notes, tags, EA stats, goal/penalty heatmaps, rename/merge~~ (done)
4. ~~Members page: add/remove players, change password~~ (done)
5. ~~Overview (Geral): our overall record, recent form, most-played, hardest and easiest opponents~~ (done)
6. Phase 2: **AI replay analysis** (GitHub Actions worker, video deleted after analysis)
