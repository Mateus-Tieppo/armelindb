-- Squad allowlist. Login is Supabase email + password, and public sign-ups are turned off in the dashboard,
-- so accounts are created by hand. As a second safeguard, only accounts whose e-mail is listed here can
-- see or change any data; every data table's RLS policies call public.is_member().
-- There are no roles: any member can add or remove members.

create table if not exists public.members (
  email        text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  added_at     timestamptz not null default now(),
  added_by     uuid references auth.users (id) on delete set null default auth.uid()
);

-- The e-mail is read from auth.users, which only Supabase Auth writes (a user can't change it without
-- confirming the new address). Don't use user_metadata here: users can edit it freely.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.members m on m.email = lower(u.email)
    where u.id = auth.uid()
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
--   insert into public.members (email, display_name) values ('voce@exemplo.com', 'Seu nome');
