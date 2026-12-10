-- Where goals and penalties went in the goal, for both sides, to build heatmaps per opponent.
-- Also removes formation and squad from matches (decided 2026-12-11: not tracked).
--
-- Coordinates are normalized to the goal frame, seen from behind the shooter (as the game camera shows it):
--   x: 0 = left post, 1 = right post      (a little outside allowed, for penalties that miss wide)
--   y: 0 = ground,    1 = crossbar        (above 1 allowed, for penalties over the bar)
-- side: 'for' = Armelin shooting (their goalkeeper), 'against' = they shoot at us.

alter table public.matches drop column formation, drop column squad;

create table public.goal_events (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches (id) on delete cascade,
  kind        text not null check (kind in ('goal', 'penalty')),
  side        text not null check (side in ('for', 'against')),
  x           real not null check (x between -0.2 and 1.2),
  y           real not null check (y between 0 and 1.4),
  outcome     text check (outcome in ('goal', 'saved', 'missed')),   -- penalties only
  gk_dive     text check (gk_dive in ('left', 'center', 'right')),   -- their GK on our penalties, from the shooter's view
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  constraint goal_has_no_penalty_fields check (kind = 'penalty' or (outcome is null and gk_dive is null)),
  constraint penalty_has_outcome check (kind = 'goal' or outcome is not null),
  constraint dive_only_their_gk check (gk_dive is null or (kind = 'penalty' and side = 'for'))
);
create index goal_events_match_idx on public.goal_events (match_id);

alter table public.goal_events enable row level security;
create policy goal_events_all on public.goal_events
  for all to authenticated using (public.is_member()) with check (public.is_member());
revoke all on public.goal_events from anon;

-- merge_matches: same as before, without formation/squad, and the removed row's goal events move to the kept one.
create or replace function public.merge_matches(p_into uuid, p_from uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a public.matches%rowtype;
  b public.matches%rowtype;
  keep public.matches%rowtype;
  gone public.matches%rowtype;
  gone_team public.teams%rowtype;
begin
  if p_into = p_from then
    raise exception 'Escolha duas partidas diferentes' using errcode = 'invalid_parameter_value';
  end if;
  select * into a from public.matches where id = p_into for update;
  select * into b from public.matches where id = p_from for update;
  if a.id is null or b.id is null then
    raise exception 'Partida não encontrada' using errcode = 'no_data_found';
  end if;
  if a.ea_match_id is not null and b.ea_match_id is not null then
    raise exception 'As duas partidas já vieram do EA; não dá para juntar' using errcode = 'invalid_parameter_value';
  end if;

  if b.ea_match_id is not null then keep := b; gone := a; else keep := a; gone := b; end if;

  update public.matches set
    status            = case when keep.goals_for is not null or gone.goals_for is not null then 'complete' else keep.status end,
    goals_for         = coalesce(keep.goals_for, gone.goals_for),
    goals_against     = coalesce(keep.goals_against, gone.goals_against),
    penalties_for     = coalesce(keep.penalties_for, gone.penalties_for),
    penalties_against = coalesce(keep.penalties_against, gone.penalties_against),
    started_at        = least(keep.started_at, gone.started_at),
    notes             = btrim(concat_ws(E'\n\n', nullif(keep.notes, ''), nullif(gone.notes, ''))),
    tags              = array(select distinct unnest(keep.tags || gone.tags) order by 1),
    gk_type           = coalesce(keep.gk_type, gone.gk_type)
  where id = keep.id;

  update public.goal_events set match_id = keep.id where match_id = gone.id;
  delete from public.matches where id = gone.id;

  if gone.team_id <> keep.team_id then
    select * into gone_team from public.teams where id = gone.team_id;
    if gone_team.ea_club_id is null
       and not exists (select 1 from public.matches m where m.team_id = gone.team_id) then
      update public.team_aliases set team_id = keep.team_id where team_id = gone.team_id;
      delete from public.teams where id = gone.team_id;
      insert into public.team_aliases (name_key, team_id, name)
      values (gone_team.name_key, keep.team_id, gone_team.name)
      on conflict (name_key) do nothing;
    end if;
  end if;

  return keep.id;
end;
$$;
