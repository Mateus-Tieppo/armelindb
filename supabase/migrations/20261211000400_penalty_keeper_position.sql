-- Penalties: store where the goalkeeper went as a point on the goal (clicked on the match page, shown as a keeper
-- icon on the heatmaps) instead of a left/center/right choice. Decided 2026-12-11. Allowed for both sides; a saved
-- penalty usually has no keeper point (the keeper was where the ball was).
-- Same coordinates as the shot: seen from behind the shooter, x 0..1 post to post, y 0..1 ground to crossbar.

alter table public.goal_events
  add column gk_x real,
  add column gk_y real;

-- Carry over any left/center/right already recorded.
update public.goal_events
set gk_x = case gk_dive when 'left' then 0.2 when 'center' then 0.5 when 'right' then 0.8 end,
    gk_y = 0.3
where gk_dive is not null;

alter table public.goal_events
  drop constraint dive_only_their_gk,
  drop constraint goal_has_no_penalty_fields,
  drop column gk_dive;

alter table public.goal_events
  add constraint gk_both_or_none check ((gk_x is null) = (gk_y is null)),
  add constraint gk_in_range check (gk_x is null or (gk_x between -0.2 and 1.2 and gk_y between 0 and 1.4)),
  add constraint goal_has_no_penalty_fields check (kind = 'penalty' or (outcome is null and gk_x is null));
