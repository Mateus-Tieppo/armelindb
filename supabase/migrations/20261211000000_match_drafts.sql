-- Manual match logging with drafts, and merging notes with EA data (CONTEXT.md, "drafts and merging").
--
-- A match row can be:
--   draft     opened during/around the game: opponent known, score maybe not yet
--   complete  score known (typed by hand, or filled in from EA)
-- A row is "linked to EA" when ea_match_id is set. Rows without it are candidates to receive EA data.

-- ---------------------------------------------------------------- matches: new columns
alter table public.matches
  add column status     text not null default 'complete' check (status in ('draft', 'complete')),
  add column started_at timestamptz,            -- when the form was opened; used to pair with EA's kickoff time
  add column notes      text not null default '' check (char_length(notes) <= 5000),
  add column tags       text[] not null default '{}',   -- 'category.key', catalog in src/lib/tags.ts
  add column formation  text check (char_length(formation) <= 20),
  add column gk_type    text check (gk_type in ('human', 'ai')),
  add column squad      text check (squad in ('full', 'mixed', 'mostly_ai'));

-- Drafts may not have a score yet.
alter table public.matches alter column goals_for drop not null;
alter table public.matches alter column goals_against drop not null;
alter table public.matches add constraint complete_has_score
  check (status = 'draft' or (goals_for is not null and goals_against is not null));

-- result must be null while there is no score; recreate the generated column (and the view using it).
drop view public.team_records;
alter table public.matches drop column result;
alter table public.matches add column result char(1) generated always as (
  case when goals_for is null or goals_against is null then null
       when goals_for > goals_against then 'W'
       when goals_for < goals_against then 'L'
       else 'D' end
) stored;

create index matches_unlinked_idx on public.matches (team_id, started_at) where ea_match_id is null;

-- Record per team: only matches with a score count.
create view public.team_records
with (security_invoker = true)
as
select
  t.id,
  t.name,
  t.ea_club_id,
  count(m.result)::int                               as games,
  count(m.id) filter (where m.result = 'W')::int     as wins,
  count(m.id) filter (where m.result = 'D')::int     as draws,
  count(m.id) filter (where m.result = 'L')::int     as losses,
  coalesce(sum(m.goals_for), 0)::int                 as goals_for,
  coalesce(sum(m.goals_against), 0)::int             as goals_against,
  max(m.played_at)                                   as last_played_at
from public.teams t
left join public.matches m on m.team_id = t.id
group by t.id;

revoke all on public.team_records from anon;

-- ---------------------------------------------------------------- start a match during the game
-- Returns the new draft's id. The opponent is found by name/alias or created.
create or replace function public.start_match(p_team_name text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_team record;
  v_id uuid;
begin
  select * into v_team from public.find_or_create_team(p_team_name);
  insert into public.matches (team_id, status, started_at, played_at)
  values (v_team.team_id, 'draft', now(), now())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.start_match(text) from public, anon;
grant execute on function public.start_match(text) to authenticated;

-- ---------------------------------------------------------------- merge two records of the same game
-- Keeps the EA-linked row (or p_into if neither is linked) and moves the scouting data from the other row
-- into it: notes are concatenated, tags united, fields/penalties/start time filled where empty.
-- EA's score is kept. If the removed row's team ends up with no matches and isn't an EA club, that team
-- is deleted and its name becomes an alias of the kept team (it was a typo or variant).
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
    formation         = coalesce(keep.formation, gone.formation),
    gk_type           = coalesce(keep.gk_type, gone.gk_type),
    squad             = coalesce(keep.squad, gone.squad)
  where id = keep.id;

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

revoke all on function public.merge_matches(uuid, uuid) from public, anon;
grant execute on function public.merge_matches(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- EA import: fill drafts in
-- Same as before, plus: EA matches are processed in kickoff order, and each one first looks for an unlinked
-- match of the same opponent whose started_at is between 10 min before and 25 min after the kickoff.
-- Found: EA data is written into it ('merged'). Not found: a new match is created ('imported'); if an
-- unlinked match of ANOTHER opponent is in that window, it is reported as a merge suggestion.
create or replace function public.import_ea_matches(p_payload jsonb, p_our_club_id text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m          jsonb;
  v_match_id   text;
  v_opp_id     text;
  v_us         jsonb;
  v_them       jsonb;
  v_name       text;
  v_team       record;
  v_gf         smallint;
  v_ga         smallint;
  v_kickoff    timestamptz;
  v_target     public.matches%rowtype;
  v_suggest    record;
  v_row_id     uuid;
  v_status     text;
  v_extra      jsonb;
  v_counts     jsonb := jsonb_build_object('imported', 0, 'merged', 0, 'duplicate', 0, 'not_ours', 0, 'invalid', 0, 'teams_created', 0);
  v_items      jsonb := '[]'::jsonb;
begin
  if not public.is_member() then
    raise exception 'Acesso negado' using errcode = 'insufficient_privilege';
  end if;
  if p_our_club_id is null or btrim(p_our_club_id) = '' then
    raise exception 'ID do clube no EA não configurado' using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_typeof(p_payload) <> 'array' then
    raise exception 'Formato inválido: esperado a lista de partidas do EA' using errcode = 'invalid_parameter_value';
  end if;

  for v_m in
    select value from jsonb_array_elements(p_payload)
    order by case when jsonb_typeof(value -> 'timestamp') = 'number' then (value ->> 'timestamp')::bigint end nulls last
  loop
    v_match_id := v_m ->> 'matchId';
    v_name := null; v_gf := null; v_ga := null; v_row_id := null; v_extra := '{}'::jsonb;
    v_kickoff := case when jsonb_typeof(v_m -> 'timestamp') = 'number' then to_timestamp((v_m ->> 'timestamp')::bigint) end;

    if v_match_id is null or jsonb_typeof(v_m -> 'clubs') is distinct from 'object' then
      v_status := 'invalid';
    elsif not (v_m -> 'clubs' ? p_our_club_id) then
      v_status := 'not_ours';
    else
      select k into v_opp_id from jsonb_object_keys(v_m -> 'clubs') as k where k <> p_our_club_id limit 1;
      v_us   := v_m -> 'clubs' -> p_our_club_id;
      v_them := v_m -> 'clubs' -> v_opp_id;
      v_name := coalesce(nullif(btrim(v_them -> 'details' ->> 'name'), ''), 'Clube EA ' || v_opp_id);
      v_gf   := (v_us ->> 'goals')::smallint;
      v_ga   := (v_us ->> 'goalsAgainst')::smallint;

      if v_opp_id is null or v_gf is null or v_ga is null then
        v_status := 'invalid';
      elsif exists (select 1 from public.matches m where m.ea_match_id = v_match_id) then
        v_status := 'duplicate';
      else
        select * into v_team from public.find_or_create_team(v_name, v_opp_id);
        v_kickoff := coalesce(v_kickoff, now());

        select * into v_target
        from public.matches m
        where m.team_id = v_team.team_id
          and m.ea_match_id is null
          and m.started_at between v_kickoff - interval '10 minutes' and v_kickoff + interval '25 minutes'
        order by m.started_at
        limit 1
        for update;

        if v_target.id is not null then
          if v_target.goals_for is not null and (v_target.goals_for <> v_gf or v_target.goals_against <> v_ga) then
            v_extra := jsonb_build_object('previous_score', v_target.goals_for || ' x ' || v_target.goals_against);
          end if;
          update public.matches set
            status = 'complete', goals_for = v_gf, goals_against = v_ga, played_at = v_kickoff,
            ea_match_id = v_match_id, ea_match_type = v_us ->> 'matchType', ea_data = v_m
          where id = v_target.id;
          v_row_id := v_target.id;
          v_status := 'merged';
        else
          insert into public.matches (team_id, played_at, goals_for, goals_against, source, ea_match_id, ea_match_type, ea_data)
          values (v_team.team_id, v_kickoff, v_gf, v_ga, 'ea', v_match_id, v_us ->> 'matchType', v_m)
          returning id into v_row_id;
          v_status := 'imported';

          select m.id, t.name into v_suggest
          from public.matches m join public.teams t on t.id = m.team_id
          where m.team_id <> v_team.team_id
            and m.ea_match_id is null
            and m.started_at between v_kickoff - interval '10 minutes' and v_kickoff + interval '25 minutes'
          order by m.started_at
          limit 1;
          if v_suggest.id is not null then
            v_extra := jsonb_build_object('suggest_merge', jsonb_build_object('match_id', v_suggest.id, 'opponent', v_suggest.name));
          end if;
        end if;

        if v_team.created then
          v_counts := jsonb_set(v_counts, '{teams_created}', to_jsonb((v_counts ->> 'teams_created')::int + 1));
        end if;
      end if;
    end if;

    v_counts := jsonb_set(v_counts, array[v_status], to_jsonb((v_counts ->> v_status)::int + 1));
    v_items := v_items || (jsonb_build_object(
      'match_id', v_match_id,
      'row_id', v_row_id,
      'status', v_status,
      'opponent', v_name,
      'goals_for', v_gf,
      'goals_against', v_ga,
      'played_at', v_kickoff
    ) || v_extra);
  end loop;

  return v_counts || jsonb_build_object('items', v_items);
end;
$$;
