-- Open-play goals become shots (decided 2026-12-11): the match page marks every shot, with an outcome like
-- penalties (goal / saved / missed), so the heatmaps show where a team shoots, not only where it scores.
-- Existing open-play rows were goals: kind 'goal' becomes 'shot' with outcome 'goal'.
-- The keeper position stays penalties-only.

alter table public.goal_events
  drop constraint goal_has_no_penalty_fields,
  drop constraint penalty_has_outcome,
  drop constraint goal_events_kind_check;

update public.goal_events set kind = 'shot', outcome = 'goal' where kind = 'goal';

alter table public.goal_events
  alter column outcome set not null,
  add constraint goal_events_kind_check check (kind in ('shot', 'penalty')),
  add constraint keeper_only_on_penalties check (kind = 'penalty' or gk_x is null);

comment on column public.goal_events.outcome is 'goal, saved or missed (outside the frame), for shots and penalties';
