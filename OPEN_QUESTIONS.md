# Open questions

Answered items move into [CONTEXT.md](CONTEXT.md).

## Open

1. **Tags**: the form now has a short list of 7 (`src/lib/tags.ts`). Swap any for ideas from [TAGS.md](TAGS.md).
2. **Minimum match form**: to be decided once the app is usable.
3. **Windows XP look**: a trial. Keep it or drop it after seeing it.
4. **Replay AI model**: Gemini (native video) vs. Claude (frames). Compare on one real recorded match
   before building the phase-2 worker.

## Blocked on setup (you)

Follow [SETUP.md](SETUP.md): create the Supabase project, enable the sign-up hook, and add the first member,
add the keep-alive secrets, and import the repo in Vercel.

## Resolved (2026-12-10)

- Platform: we play on PC. It doesn't matter for the site (crossplay), so there's no platform field.
- Q19's "point for later": AI replay analysis, now planned as phase 2.
- Where they attack/defend: only through AI; it isn't entered by hand.
- EA endpoints: they work from a browser, so we import by paste (see EA_DATA.md).
- Hosting: no notebook, no Render. Vercel + Supabase + GitHub Actions.
- Automatic EA retrieval: parked until EA offers an official API (see CONTEXT.md, "Plan: automatic EA retrieval").
- Login: Supabase e-mail + password, not Discord.
- EA match `timestamp` = kickoff. Draft ↔ EA time window: about 10 min before to 25 min after kickoff.
- Only one person logs a given game, so there's no handling for two people editing the same game.
