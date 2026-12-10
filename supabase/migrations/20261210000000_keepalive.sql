-- Keep-alive for the Supabase free tier, which pauses projects after ~7 days without activity.
-- A scheduled GitHub Actions workflow (.github/workflows/keepalive.yml) calls public.keepalive()
-- once a day through the REST API. Each call writes one row, so there is real database activity.

create table if not exists public.keepalive (
  id smallint primary key default 1 check (id = 1),
  pinged_at timestamptz not null default now()
);

-- RLS on with no policies: the table can't be read or written through the API directly.
alter table public.keepalive enable row level security;

-- The only way in. SECURITY DEFINER lets the anon role update the single timestamp row
-- without being granted anything on the table.
create or replace function public.keepalive()
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  insert into public.keepalive (id, pinged_at)
  values (1, now())
  on conflict (id) do update set pinged_at = excluded.pinged_at
  returning pinged_at;
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated, service_role;
