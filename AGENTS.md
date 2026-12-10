<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project rules (Armelin FC — Scout)

Read `README.md` and `CONTEXT.md` first; decisions and plans live in `CONTEXT.md`, open items in `OPEN_QUESTIONS.md`.

- **Security is RLS.** Every table in `public` must have RLS enabled with policies using `public.is_member()`.
  App-side checks are UX only. Never use or reference the Supabase secret / `service_role` key in app code.
- **Migrations**: add a new timestamped file in `supabase/migrations/`; never edit one that has been applied to the
  real project. Functions use `set search_path = ''` and fully qualified names. Add a test to
  `supabase/tests/run.mjs` for new SQL behaviour and run `npm run test:db`.
- **Cache Components is on**: anything reading cookies/session/searchParams renders inside `<Suspense>`
  (the `(app)` layout already wraps pages in a Suspense member gate). Middleware is `src/proxy.ts`.
- **Language**: UI text in Portuguese (pt-BR); code, comments, docs and commit messages in English.
- **UI**: Windows XP look from the vendored `src/styles/xp/XP.css` (see its README before updating it); reuse
  `components/Window.tsx` for windows.
- **Keep data entry minimal**: the squad logs matches right after playing; every required field costs time.
- **EA data**: EA blocks server-side requests; don't add code that fetches proclubs.ea.com from the server or tries
  to get around that block. Import is by paste (see `EA_DATA.md`).
- Before pushing: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:db`.
