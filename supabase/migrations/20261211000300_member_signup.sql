-- Members page and self sign-up (decided 2026-12-11).
--
-- A member adds a player's e-mail to public.members on the site; the player then creates their own account
-- on /login. Sign-ups are turned ON in Supabase, and this "Before User Created" auth hook refuses any e-mail
-- that isn't on the list, so the public key can't be used to register anyone else. Setup: SETUP.md, step 2.
--
-- Accepted risk: e-mail confirmation is off (the free mailer can't deliver to players), so until a listed
-- player signs up, someone who knows that exact address could register it first. Remove and re-add the
-- e-mail if that happens: the impostor account then sees nothing, because RLS checks the list.

-- ---------------------------------------------------------------- sign-up hook
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.members m where m.email = lower(btrim(event -> 'user' ->> 'email'))
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'message', 'Esse e-mail não está na lista do time. Peça para alguém do time adicionar você em Membros.',
    'http_code', 403
  ));
end;
$$;

-- Only Supabase Auth calls the hook.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant select on public.members to supabase_auth_admin;
create policy members_auth_hook_select on public.members
  for select to supabase_auth_admin using (true);

-- ---------------------------------------------------------------- members list
-- Members with their account status. auth.users is not readable through the API, hence security definer;
-- returns nothing to non-members.
create or replace function public.member_accounts()
returns table (
  email           text,
  display_name    text,
  added_at        timestamptz,
  has_account     boolean,
  last_sign_in_at timestamptz,
  is_me           boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.email, m.display_name, m.added_at, u.id is not null, u.last_sign_in_at, u.id = auth.uid()
  from public.members m
  left join auth.users u on lower(u.email) = m.email
  where public.is_member()
  order by m.display_name;
$$;

revoke all on function public.member_accounts() from public, anon;
grant execute on function public.member_accounts() to authenticated;

-- ---------------------------------------------------------------- safeguards
-- Nobody removes themselves (no accidental lock-out), and the list can't become empty.
create or replace function public.members_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email = (select lower(u.email) from auth.users u where u.id = auth.uid()) then
    raise exception 'Você não pode remover a si mesmo' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.members) <= 1 then
    raise exception 'O time precisa de pelo menos um membro' using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

create trigger members_before_delete
  before delete on public.members
  for each row execute function public.members_before_delete();
