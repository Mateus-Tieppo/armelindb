-- Find an opponent by EA club ID or by name (incl. aliases), or create it.
-- Used by the EA import now and by the manual match form later (p_ea_club_id null).
create or replace function public.find_or_create_team(
  p_name text,
  p_ea_club_id text default null,
  out team_id uuid,
  out created boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_key text := public.normalize_team_name(p_name);
  v_team public.teams%rowtype;
begin
  if v_key = '' then
    raise exception 'Nome do time vazio' using errcode = 'check_violation';
  end if;
  created := false;

  -- 1. Same EA club. If it was renamed in the game, follow the rename (the old name becomes an alias),
  --    unless the new name already belongs to another team.
  if p_ea_club_id is not null then
    select * into v_team from public.teams t where t.ea_club_id = p_ea_club_id;
    if found then
      team_id := v_team.id;
      if v_team.name_key <> v_key
         and not exists (select 1 from public.teams t where t.name_key = v_key)
         and not exists (select 1 from public.team_aliases a where a.name_key = v_key and a.team_id <> v_team.id)
      then
        update public.teams set name = btrim(p_name) where id = v_team.id;
      end if;
      return;
    end if;
  end if;

  -- 2. Same name, current or old.
  select t.id into team_id from public.teams t where t.name_key = v_key;
  if team_id is null then
    select a.team_id into team_id from public.team_aliases a where a.name_key = v_key;
  end if;
  if team_id is not null then
    if p_ea_club_id is not null then
      update public.teams t set ea_club_id = p_ea_club_id where t.id = team_id and t.ea_club_id is null;
    end if;
    return;
  end if;

  -- 3. New team.
  insert into public.teams (name, ea_club_id) values (btrim(p_name), p_ea_club_id)
  returning id into team_id;
  created := true;
end;
$$;

revoke all on function public.find_or_create_team(text, text) from public, anon;
grant execute on function public.find_or_create_team(text, text) to authenticated;

-- Import the JSON array returned by
--   https://proclubs.ea.com/api/fc/clubs/matches?platform=common-gen5&clubIds=<our id>&matchType=<type>
-- (pasted by a member from their browser; EA blocks server-side requests).
-- Idempotent: matches already imported (same EA matchId) are skipped.
create or replace function public.import_ea_matches(p_payload jsonb, p_our_club_id text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_m        jsonb;
  v_match_id text;
  v_opp_id   text;
  v_us       jsonb;
  v_them     jsonb;
  v_name     text;
  v_team     record;
  v_gf       smallint;
  v_ga       smallint;
  v_status   text;
  v_counts   jsonb := jsonb_build_object('imported', 0, 'duplicate', 0, 'not_ours', 0, 'invalid', 0, 'teams_created', 0);
  v_items    jsonb := '[]'::jsonb;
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

  for v_m in select value from jsonb_array_elements(p_payload)
  loop
    v_match_id := v_m ->> 'matchId';
    v_name := null; v_gf := null; v_ga := null;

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
        insert into public.matches (team_id, played_at, goals_for, goals_against, source, ea_match_id, ea_match_type, ea_data)
        values (
          v_team.team_id,
          coalesce(to_timestamp((v_m ->> 'timestamp')::bigint), now()),
          v_gf, v_ga, 'ea', v_match_id, v_us ->> 'matchType', v_m
        );
        v_status := 'imported';
        if v_team.created then
          v_counts := jsonb_set(v_counts, '{teams_created}', to_jsonb((v_counts ->> 'teams_created')::int + 1));
        end if;
      end if;
    end if;

    v_counts := jsonb_set(v_counts, array[v_status], to_jsonb((v_counts ->> v_status)::int + 1));
    v_items := v_items || jsonb_build_object(
      'match_id', v_match_id,
      'status', v_status,
      'opponent', v_name,
      'goals_for', v_gf,
      'goals_against', v_ga,
      'played_at', case when v_m ? 'timestamp' then to_timestamp((v_m ->> 'timestamp')::bigint) end
    );
  end loop;

  return v_counts || jsonb_build_object('items', v_items);
end;
$$;

revoke all on function public.import_ea_matches(jsonb, text) from public, anon;
grant execute on function public.import_ea_matches(jsonb, text) to authenticated;
