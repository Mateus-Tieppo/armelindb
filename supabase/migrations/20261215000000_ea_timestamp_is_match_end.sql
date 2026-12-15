-- EA's match timestamp is when the match ENDED, not the kickoff (checked 2026-12-15: in 5 recordings, EA's time is
-- between 2 min before and a few seconds after the end of the file). Drafts are opened around kickoff, about 16 min
-- before that, so the old window (10 min before to 25 min after) missed them.
-- Same function as before; only the window changed: 35 min before to 5 min after the end. That covers a draft
-- opened during matchmaking, a match with extra time, and one logged right after the final whistle.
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
  v_ended_at   timestamptz;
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
    v_ended_at := case when jsonb_typeof(v_m -> 'timestamp') = 'number' then to_timestamp((v_m ->> 'timestamp')::bigint) end;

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
        v_ended_at := coalesce(v_ended_at, now());

        select * into v_target
        from public.matches m
        where m.team_id = v_team.team_id
          and m.ea_match_id is null
          and m.started_at between v_ended_at - interval '35 minutes' and v_ended_at + interval '5 minutes'
        order by m.started_at
        limit 1
        for update;

        if v_target.id is not null then
          if v_target.goals_for is not null and (v_target.goals_for <> v_gf or v_target.goals_against <> v_ga) then
            v_extra := jsonb_build_object('previous_score', v_target.goals_for || ' x ' || v_target.goals_against);
          end if;
          update public.matches set
            status = 'complete', goals_for = v_gf, goals_against = v_ga, played_at = v_ended_at,
            ea_match_id = v_match_id, ea_match_type = v_us ->> 'matchType', ea_data = v_m
          where id = v_target.id;
          v_row_id := v_target.id;
          v_status := 'merged';
        else
          insert into public.matches (team_id, played_at, goals_for, goals_against, source, ea_match_id, ea_match_type, ea_data)
          values (v_team.team_id, v_ended_at, v_gf, v_ga, 'ea', v_match_id, v_us ->> 'matchType', v_m)
          returning id into v_row_id;
          v_status := 'imported';

          select m.id, t.name into v_suggest
          from public.matches m join public.teams t on t.id = m.team_id
          where m.team_id <> v_team.team_id
            and m.ea_match_id is null
            and m.started_at between v_ended_at - interval '35 minutes' and v_ended_at + interval '5 minutes'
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
      'played_at', v_ended_at
    ) || v_extra);
  end loop;

  return v_counts || jsonb_build_object('items', v_items);
end;
$$;

revoke all on function public.import_ea_matches(jsonb, text) from public, anon;
grant execute on function public.import_ea_matches(jsonb, text) to authenticated;
