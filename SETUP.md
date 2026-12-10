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

## 2. Login (Supabase e-mail + password, self sign-up for listed e-mails)

Players create their own account on the site ("crie sua conta" on the login page), but only if their e-mail
was added to the members list first. A database hook refuses every other sign-up.

1. Run the migrations first (step 1): the hook function `public.hook_before_user_created` must exist.
2. Supabase → **Authentication → Hooks** → **Before User Created** → add hook → type **Postgres**,
   schema `public`, function `hook_before_user_created`. Enable it.
   **Do this before step 3**, or anyone could register with the public key.
3. Supabase → **Authentication → Sign In / Providers → Email**: leave it enabled, and turn **off**
   "Confirm email" (Supabase's free mailer only delivers to the project's own team, so players would never
   get the confirmation).
4. Supabase → **Authentication → Sign In / Providers**: turn **on** "Allow new users to sign up".

Accepted risk: with confirmation off, until a listed player signs up, someone who knows that exact e-mail could
register it first. If a player says their e-mail is "already taken", remove and re-add it in Membros and delete
the stray account in Supabase → Authentication → Users. Accounts not on the list see nothing anyway (RLS).

## 3. First member

The list starts empty, so add yourself once in Supabase → **SQL Editor** (which bypasses RLS):

```sql
insert into public.members (email, display_name) values ('voce@exemplo.com', 'Seu apelido');
```

Then open the site, click **crie sua conta** and pick your password. Everyone else is added on the site's
**Membros** page, where each member can also change their own password and nickname. Nobody can remove
themselves, and the last member can't be removed.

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

### On-demand EA import

Set the server-only `EA_IMPORT_GITHUB_TOKEN` environment variable in Vercel and redeploy. Use a fine-grained token
for `Mateus-Tieppo/armelindb` with **Actions: Read and write**. The site starts and checks `.github/workflows/ea-import.yml`
on `main`; the existing workflow secrets continue to authenticate imports to Supabase. The regular schedule can
keep running independently of this token.
