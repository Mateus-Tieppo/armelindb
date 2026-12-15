# Open questions

Answered items move into [CONTEXT.md](CONTEXT.md).

## Open

1. **Replay AI model**: back on (2026-12-15). Order: EA stats on the pages (done), goal timeline read from the
   recording (`tools/replay`, no AI), then a draft report written by code
   (`tools/replay/report.mjs`). Open: is a local vision model good enough to describe the goals? Free/local options
   first (e.g. a vision model run locally with Ollama on frames from ffmpeg), paid APIs only if the team agrees.

## Blocked on setup (you)

Follow [SETUP.md](SETUP.md): create the Supabase project, enable the sign-up hook, and add the first member,
add the keep-alive secrets, and import the repo in Vercel.

## Resolved (2026-12-11, with the squad)

- Tags: the squad's own 9 (`src/lib/tags.ts`); TAGS.md stays as an idea list.
- Minimum match form: keep as is (only the opponent is required; EA fills the score).
- Windows XP look: keep it.
- "Armelin" review: per match, "O que funcionou" / "O que deu errado"; the opponent page lists them in
  "Armelin contra eles".
- Automatic EA retrieval: still not built. EA's CDN blocks non-browser requests, and a scraper would have to get
  around that. A browser-side helper (bookmarklet run on the EA page by a member) is allowed if someone builds it.

## Resolved (2026-12-10)

- Platform: we play on PC. It doesn't matter for the site (crossplay), so there's no platform field.
- Q19's "point for later": AI replay analysis, now planned as phase 2.
- Where they attack/defend: only through AI; it isn't entered by hand.
- EA endpoints: the scheduled workflow imports recent matches (see EA_DATA.md).
- Hosting: no notebook, no Render. Vercel + Supabase + GitHub Actions.
- Automatic EA retrieval: not built yet (see CONTEXT.md, "Plan: automatic EA retrieval").
- Login: Supabase e-mail + password, not Discord.
- EA match `timestamp` = end of the match (corrected 2026-12-15; it was taken for the kickoff). Draft ↔ EA time
  window: 35 min before to 5 min after it.
- Only one person logs a given game, so there's no handling for two people editing the same game.
