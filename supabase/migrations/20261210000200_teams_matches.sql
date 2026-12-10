-- Opponent teams and matches.
--
-- Identity rule (CONTEXT.md): a team is its name, compared normalized (lowercase, trimmed, internal spaces
-- collapsed, accents stripped). Old names live on as aliases after a rename. When EA data is imported,
-- the EA club ID is an even stronger key: it follows a club through renames.

create extension if not exists unaccent with schema extensions;

-- 'Réal  Madird FC ' -> 'real madird fc'
create or replace function public.normalize_team_name(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(
    extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_name, '')),
    '\s+', ' ', 'g'
  )));
$$;

-- ---------------------------------------------------------------- teams
create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  name_key    text not null unique,
  ea_club_id  text unique,                    -- EA Pro Clubs clubId, when known
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users (id) on delete set null
);

-- Old or alternative names that resolve to a team. name_key is unique across teams *and* aliases
-- (enforced by the triggers below).
create table public.team_aliases (
  name_key    text primary key,
  team_id     uuid not null references public.teams (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now()
);
create index team_aliases_team_id_idx on public.team_aliases (team_id);

create or replace function public.teams_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.name_key := public.normalize_team_name(new.name);

  if exists (select 1 from public.team_aliases a where a.name_key = new.name_key and a.team_id <> new.id) then
    raise exception 'Já existe um time com o nome "%" (nome antigo de outro time)', new.name
      using errcode = 'unique_violation';
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger teams_before_write
  before insert or update on public.teams
  for each row execute function public.teams_before_write();

-- Rename: the old name becomes an alias. Renaming back to an old name drops that alias.
create or replace function public.teams_after_rename()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name_key <> old.name_key then
    insert into public.team_aliases (name_key, team_id, name)
    values (old.name_key, new.id, old.name)
    on conflict (name_key) do nothing;

    delete from public.team_aliases where name_key = new.name_key and team_id = new.id;
  end if;
  return null;
end;
$$;

create trigger teams_after_rename
  after update of name on public.teams
  for each row execute function public.teams_after_rename();

create or replace function public.team_aliases_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.name_key := public.normalize_team_name(new.name);
  if exists (select 1 from public.teams t where t.name_key = new.name_key and t.id <> new.team_id) then
    raise exception 'Já existe um time chamado "%"', new.name using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;

create trigger team_aliases_before_write
  before insert or update on public.team_aliases
  for each row execute function public.team_aliases_before_write();

-- ---------------------------------------------------------------- matches
create table public.matches (
  id                 uuid primary key default gen_random_uuid(),
  team_id            uuid not null references public.teams (id) on delete cascade,  -- the opponent
  played_at          timestamptz not null default now(),
  goals_for          smallint not null check (goals_for >= 0),
  goals_against      smallint not null check (goals_against >= 0),
  result             char(1) generated always as (
                       case when goals_for > goals_against then 'W'
                            when goals_for < goals_against then 'L'
                            else 'D' end
                     ) stored,
  -- Shootout score; both null when there was no shootout.
  penalties_for      smallint check (penalties_for >= 0),
  penalties_against  smallint check (penalties_against >= 0),
  source             text not null default 'manual' check (source in ('manual', 'ea')),
  ea_match_id        text unique,
  ea_match_type      text,      -- EA clubs.matchType code: '1' league, '3' playoff
  ea_data            jsonb,     -- the raw EA match (both clubs, all human players' stats), kept for analysis
  created_at         timestamptz not null default now(),
  created_by         uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at         timestamptz not null default now(),
  updated_by         uuid default auth.uid() references auth.users (id) on delete set null,
  constraint penalties_both_or_none check ((penalties_for is null) = (penalties_against is null)),
  constraint ea_fields check (source <> 'ea' or (ea_match_id is not null and ea_data is not null))
);
create index matches_team_played_idx on public.matches (team_id, played_at desc);
create index matches_played_idx on public.matches (played_at desc);

create or replace function public.touch_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger matches_touch_updated
  before update on public.matches
  for each row execute function public.touch_updated();

-- ---------------------------------------------------------------- record per team
create view public.team_records
with (security_invoker = true)   -- runs with the caller's rights, so RLS applies
as
select
  t.id,
  t.name,
  t.ea_club_id,
  count(m.id)::int                                   as games,
  count(m.id) filter (where m.result = 'W')::int     as wins,
  count(m.id) filter (where m.result = 'D')::int     as draws,
  count(m.id) filter (where m.result = 'L')::int     as losses,
  coalesce(sum(m.goals_for), 0)::int                 as goals_for,
  coalesce(sum(m.goals_against), 0)::int             as goals_against,
  max(m.played_at)                                   as last_played_at
from public.teams t
left join public.matches m on m.team_id = t.id
group by t.id;

-- ---------------------------------------------------------------- RLS: members only, no roles
alter table public.teams        enable row level security;
alter table public.team_aliases enable row level security;
alter table public.matches      enable row level security;

create policy teams_all on public.teams
  for all to authenticated using (public.is_member()) with check (public.is_member());
create policy team_aliases_all on public.team_aliases
  for all to authenticated using (public.is_member()) with check (public.is_member());
create policy matches_all on public.matches
  for all to authenticated using (public.is_member()) with check (public.is_member());

revoke all on public.teams, public.team_aliases, public.matches, public.team_records from anon;
