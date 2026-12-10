-- Opponent page: general notes per team, and merging two teams that are really the same opponent.

alter table public.teams
  add column notes text not null default '' check (char_length(notes) <= 10000);

-- Merge p_from into p_into: matches, aliases and notes move over, p_from's name becomes an alias of p_into,
-- and p_from is deleted. Refused when both teams have different EA club IDs (two different clubs in the game;
-- keeping only one ID would split future imports again).
create or replace function public.merge_teams(p_into uuid, p_from uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  keep public.teams%rowtype;
  gone public.teams%rowtype;
begin
  if p_into = p_from then
    raise exception 'Escolha dois times diferentes' using errcode = 'invalid_parameter_value';
  end if;
  select * into keep from public.teams where id = p_into for update;
  select * into gone from public.teams where id = p_from for update;
  if keep.id is null or gone.id is null then
    raise exception 'Time não encontrado' using errcode = 'no_data_found';
  end if;
  if keep.ea_club_id is not null and gone.ea_club_id is not null and keep.ea_club_id <> gone.ea_club_id then
    raise exception 'Os dois times são clubes diferentes no EA; não dá para juntar' using errcode = 'invalid_parameter_value';
  end if;

  update public.matches set team_id = keep.id where team_id = gone.id;
  update public.team_aliases set team_id = keep.id where team_id = gone.id;

  -- ea_club_id is unique: free it on the removed team before moving it.
  delete from public.teams where id = gone.id;
  update public.teams set
    ea_club_id = coalesce(keep.ea_club_id, gone.ea_club_id),
    notes      = btrim(concat_ws(E'\n\n', nullif(keep.notes, ''), nullif(gone.notes, '')))
  where id = keep.id;

  insert into public.team_aliases (name_key, team_id, name)
  values (gone.name_key, keep.id, gone.name)
  on conflict (name_key) do nothing;

  return keep.id;
end;
$$;
