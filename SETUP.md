# Setup

## Tools (local machine)

```powershell
winget install --id OpenJS.NodeJS.LTS
```

```powershell
winget install --id GitHub.cli
```

```powershell
gh auth login
```

## Supabase project

1. Create a project at supabase.com (free tier). Pick a region near you (e.g. `South America (São Paulo)`).
2. **SQL Editor** → run every file in `supabase/migrations/`, oldest first.
   (Later we can switch to the Supabase CLI so migrations are applied automatically.)
3. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key.
   Never put the `service_role` / secret key in the repo or in GitHub secrets for the keep-alive.

## Keep-alive (stops the free project from pausing)

Free Supabase projects pause after about 7 days without activity. `.github/workflows/keepalive.yml` runs
once a day and calls `public.keepalive()`, which writes one timestamp row.

1. Push the repo to GitHub (private).
2. Repo **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_URL`: e.g. `https://abcd1234.supabase.co`
   - `SUPABASE_ANON_KEY`: the anon / publishable key
3. **Actions → Supabase keep-alive → Run workflow** once to test it. It should print a timestamp.
4. Check: `select * from public.keepalive;` in the SQL Editor.

Cost: about 1 Actions minute a day, well under the free private-repo quota.
