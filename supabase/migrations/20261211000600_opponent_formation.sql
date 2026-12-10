-- The opponent's formation per match is back (decided 2026-12-11, after being dropped in 20261211000100): optional,
-- picked on the match form; the team page shows how often each formation was used against us.
-- Format as the game writes it: "4-3-3", "4-2-3-1", and variants like "4-3-3 (2)".

alter table public.matches
  add column formation text check (formation ~ '^[1-5](-[1-5]){2,4}( \([1-9]\))?$');

-- merge_matches: same as 20261211000500, and the formation is kept (the EA row's if set, else the draft's).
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
    worked            = btrim(concat_ws(E'\n\n', nullif(keep.worked, ''), nullif(gone.worked, ''))),
    failed            = btrim(concat_ws(E'\n\n', nullif(keep.failed, ''), nullif(gone.failed, ''))),
    tags              = array(select distinct unnest(keep.tags || gone.tags) order by 1),
    gk_type           = coalesce(keep.gk_type, gone.gk_type),
    formation         = coalesce(keep.formation, gone.formation)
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
