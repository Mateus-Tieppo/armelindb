-- Squad allowlist. Anyone can log in with Discord, but only accounts whose Discord user ID is listed
-- here can see or change any data. Every data table's RLS policies call public.is_member().
-- There are no roles: any member can add or remove members.

create table if not exists public.members (
  discord_id   text primary key,           -- Discord user ID (Discord: Settings → Advanced → Developer Mode, then right-click → Copy User ID)
  display_name text not null,
  added_at     timestamptz not null default now(),
  added_by     uuid references auth.users (id) on delete set null default auth.uid()
);

-- The Discord ID is read from auth.identities, which only Supabase Auth writes (from Discord's OAuth response).
-- Don't use auth.jwt() -> 'user_metadata' here: users can edit their own user_metadata, so it can be forged.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.identities i
    join public.members m on m.discord_id = i.provider_id
    where i.user_id = auth.uid()
      and i.provider = 'discord'
  );
$$;

revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

alter table public.members enable row level security;

create policy members_select on public.members
  for select to authenticated using (public.is_member());
create policy members_insert on public.members
  for insert to authenticated with check (public.is_member());
create policy members_update on public.members
  for update to authenticated using (public.is_member()) with check (public.is_member());
create policy members_delete on public.members
  for delete to authenticated using (public.is_member());

-- Bootstrap: the first member has to be added in the SQL Editor (which bypasses RLS), e.g.
--   insert into public.members (discord_id, display_name) values ('123456789012345678', 'Seu nome');
