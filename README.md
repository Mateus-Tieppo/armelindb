# Armelin FC — Scout

Private opponent-scouting database for Armelin FC (EA FC 27 Pro Clubs).

- [CONTEXT.md](CONTEXT.md): what we're building and the decisions so far
- [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md): what's still undecided
- [TAGS.md](TAGS.md): draft tag catalog
- [EA_DATA.md](EA_DATA.md): what the EA Pro Clubs match data contains
- [SETUP.md](SETUP.md): Supabase, login and members, keep-alive, deploy

Stack: Next.js 16 (App Router, Cache Components, `src/proxy.ts`) · Supabase (Postgres + RLS, e-mail/password auth) ·
Vercel · GitHub Actions. UI: Windows XP look via a vendored, patched [XP.css](src/styles/xp/README.md).

```powershell
npm install
```

```powershell
npm run dev
```

Database tests (migrations + RLS + EA import, in PGlite; no Supabase needed):

```powershell
npm run test:db
```
