# Open questions

Answered items move into [CONTEXT.md](CONTEXT.md).

## Open

1. **Tag catalog**: review [TAGS.md](TAGS.md) (cut, add, rename).
2. **Minimum match form**: to be decided once the app is usable.
3. **Windows XP look**: a trial. Keep it or drop it after seeing it.
4. **Replay AI model**: Gemini (native video) vs. Claude (frames). Compare on one real recorded match
   before building the phase-2 worker.

## Blocked on setup (you)

- Install **Node.js LTS** and the **GitHub CLI** and run `gh auth login`. See [SETUP.md](SETUP.md).
- Create the **Supabase** project and run the keep-alive migration, then add the GitHub secrets.

## Resolved (2026-12-10)

- Platform: we play on PC. It doesn't matter for the site (crossplay), so there's no platform field.
- Q19's "point for later": AI replay analysis, now planned as phase 2.
- Where they attack/defend: only through AI; it isn't entered by hand.
- EA endpoints: rejected (see CONTEXT.md).
- Hosting: no notebook, no Render. Vercel + Supabase + GitHub Actions.
