# Setup

## Local development

Requires Node.js LTS (`winget install --id OpenJS.NodeJS.LTS`).

```powershell
npm install
```

```powershell
npm run dev
```

The app runs at http://localhost:3000. If `.env.local` isn't set, the pages still render in dev mode with a
"Configuração pendente" notice, so the layout can be worked on before Supabase exists.

## 1. Supabase project

1. Create a project at supabase.com (free tier). Pick a region near you (e.g. São Paulo).
2. **SQL Editor**: run every file in `supabase/migrations/`, oldest first.
3. **Project Settings → API**: copy the **Project URL** and the **publishable** key (`sb_publishable_...`;
   the legacy `anon` key also works). **Never** use the secret / `service_role` key in this app.
4. Create `.env.local` from `.env.example` and fill in both values.

## 2. Login (Supabase e-mail + password)

1. Supabase → **Authentication → Sign In / Providers → Email**: leave it enabled.
2. Supabase → **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
   Accounts are only created by hand, so nobody can register themselves with the public key.

## 3. Members (account + allowlist)

Two things per player. The e-mail must be in `public.members`, or the account sees nothing (enforced by RLS,
as a second safeguard in case sign-ups are ever turned back on).

1. Supabase → **Authentication → Users → Add user → Create new user**: e-mail plus a starting password, with
   **Auto Confirm User** checked. No e-mail is sent (Supabase's built-in mailer only delivers to the project's
   own team, so invitations and magic links aren't used). Give the player their password yourself.
2. Supabase → **SQL Editor**:
   ```sql
   insert into public.members (email, display_name) values ('jogador@exemplo.com', 'Apelido');
   ```
   E-mails are stored lowercase.

A members page in the site (add/remove players, change password) is planned.

## 3b. EA club ID (for "Importar do EA")

1. In your browser, open
   `https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?platform=common-gen5&clubName=Armelin`
   and copy the `"clubId"` next to the club name.
2. Set `NEXT_PUBLIC_EA_CLUB_ID=<that number>` in `.env.local` and in Vercel's environment variables.

## 4. Keep-alive (stops the free project from pausing)

Free Supabase projects pause after ~7 days without activity. `.github/workflows/keepalive.yml` runs once a day
and calls `public.keepalive()`, which writes one timestamp row.

1. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_URL`: e.g. `https://abcd1234.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY`: the publishable (or anon) key
2. **Actions → Supabase keep-alive → Run workflow** once. It should print a timestamp.
3. Check: `select * from public.keepalive;`

Cost: about 1 Actions minute a day. Until the secrets exist, the daily run fails (and GitHub may email you).

## 5. Deploy (Vercel)

1. vercel.com → **Add New → Project** → import `GabrielHoppe/armelindb` (Next.js is detected automatically).
2. Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_EA_CLUB_ID`.
3. Deploy, then add the Vercel URL to Supabase's Site URL and Redirect URLs (step 2.4).
