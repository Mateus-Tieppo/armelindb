-- Shared application-level request limits and refusal backoff for EA Pro Clubs API calls.

create table public.ea_api_quota_state (
  id smallint primary key default 1 check (id = 1),
  utc_day date not null,
  daily_count integer not null default 0 check (daily_count between 0 and 50000),
  refusal_count integer not null default 0 check (refusal_count >= 0),
  blocked_until timestamptz
);

insert into public.ea_api_quota_state (id, utc_day)
values (1, (pg_catalog.clock_timestamp() at time zone 'UTC')::date);

create table public.ea_api_requests (
  request_id uuid primary key,
  started_at timestamptz not null,
  lease_expires_at timestamptz not null,
  released_at timestamptz,
  check (lease_expires_at > started_at)
);

create index ea_api_requests_started_at_idx on public.ea_api_requests (started_at);
create index ea_api_requests_active_lease_idx on public.ea_api_requests (lease_expires_at)
  where released_at is null;

alter table public.ea_api_quota_state enable row level security;
alter table public.ea_api_requests enable row level security;

create policy ea_api_quota_state_member on public.ea_api_quota_state
  for all to authenticated using (public.is_member()) with check (public.is_member());
create policy ea_api_requests_member on public.ea_api_requests
  for all to authenticated using (public.is_member()) with check (public.is_member());

revoke all on table public.ea_api_quota_state, public.ea_api_requests from public, anon, authenticated;

create or replace function public.acquire_ea_api_request(p_request_id uuid)
returns table (acquired boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_utc_day date;
  v_daily_day date;
  v_daily_count integer;
  v_blocked_until timestamptz;
  v_burst_count bigint;
  v_burst_oldest timestamptz;
  v_minute_count bigint;
  v_minute_oldest timestamptz;
  v_active_count bigint;
  v_next_lease timestamptz;
  v_retry_seconds integer := 0;
  v_day_end timestamptz;
begin
  if not public.is_member() then
    raise exception 'Acesso negado' using errcode = 'insufficient_privilege';
  end if;
  if p_request_id is null then
    raise exception 'request id is required' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.ea_api_quota_state (id, utc_day)
  values (1, (pg_catalog.clock_timestamp() at time zone 'UTC')::date)
  on conflict (id) do nothing;

  select utc_day, daily_count, blocked_until
  into v_daily_day, v_daily_count, v_blocked_until
  from public.ea_api_quota_state
  where id = 1
  for update;

  v_now := pg_catalog.clock_timestamp();
  v_utc_day := (v_now at time zone 'UTC')::date;
  if v_daily_day <> v_utc_day then
    v_daily_count := 0;
    update public.ea_api_quota_state
    set utc_day = v_utc_day, daily_count = 0
    where id = 1;
  end if;

  delete from public.ea_api_requests
  where started_at <= v_now - interval '1 minute';

  if v_blocked_until > v_now then
    v_retry_seconds := greatest(
      1,
      pg_catalog.ceil(extract(epoch from v_blocked_until - v_now))::integer
    );
    return query select false, v_retry_seconds;
    return;
  end if;

  if v_daily_count >= 50000 then
    v_day_end := ((v_now at time zone 'UTC')::date + 1)::timestamp at time zone 'UTC';
    v_retry_seconds := greatest(
      1,
      pg_catalog.ceil(extract(epoch from v_day_end - v_now))::integer
    );
  end if;

  select
    count(*) filter (where started_at > v_now - interval '10 seconds'),
    min(started_at) filter (where started_at > v_now - interval '10 seconds'),
    count(*),
    min(started_at),
    count(*) filter (where released_at is null and lease_expires_at > v_now),
    min(lease_expires_at) filter (where released_at is null and lease_expires_at > v_now)
  into v_burst_count, v_burst_oldest, v_minute_count, v_minute_oldest, v_active_count, v_next_lease
  from public.ea_api_requests;

  if v_burst_count >= 30 then
    v_retry_seconds := greatest(
      v_retry_seconds,
      1,
      pg_catalog.ceil(extract(epoch from v_burst_oldest + interval '10 seconds' - v_now))::integer
    );
  end if;
  if v_minute_count >= 120 then
    v_retry_seconds := greatest(
      v_retry_seconds,
      1,
      pg_catalog.ceil(extract(epoch from v_minute_oldest + interval '1 minute' - v_now))::integer
    );
  end if;
  if v_active_count >= 10 then
    v_retry_seconds := greatest(
      v_retry_seconds,
      1,
      pg_catalog.ceil(extract(epoch from v_next_lease - v_now))::integer
    );
  end if;

  if v_retry_seconds > 0 then
    return query select false, v_retry_seconds;
    return;
  end if;

  insert into public.ea_api_requests (request_id, started_at, lease_expires_at)
  values (p_request_id, v_now, v_now + interval '30 seconds');
  update public.ea_api_quota_state set daily_count = daily_count + 1 where id = 1;

  return query select true, 0;
end;
$$;

create or replace function public.release_ea_api_request(p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_member() then
    raise exception 'Acesso negado' using errcode = 'insufficient_privilege';
  end if;

  update public.ea_api_requests
  set released_at = pg_catalog.clock_timestamp()
  where request_id = p_request_id and released_at is null;
  return found;
end;
$$;

create or replace function public.record_ea_api_refusal(p_retry_after_seconds bigint default 0)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_refusal_count integer;
  v_blocked_until timestamptz;
  v_backoff_seconds bigint;
  v_retry_seconds bigint;
  v_new_block timestamptz;
begin
  if not public.is_member() then
    raise exception 'Acesso negado' using errcode = 'insufficient_privilege';
  end if;
  if p_retry_after_seconds < 0 then
    raise exception 'retry-after must not be negative' using errcode = 'invalid_parameter_value';
  end if;

  select refusal_count, blocked_until
  into v_refusal_count, v_blocked_until
  from public.ea_api_quota_state
  where id = 1
  for update;

  v_now := pg_catalog.clock_timestamp();
  v_backoff_seconds := least(
    86400::bigint,
    60::bigint * pg_catalog.power(2::numeric, least(v_refusal_count, 11))::bigint
  );
  v_retry_seconds := greatest(v_backoff_seconds, coalesce(p_retry_after_seconds, 0), 1);
  v_new_block := greatest(
    coalesce(v_blocked_until, v_now),
    v_now + v_retry_seconds * interval '1 second'
  );

  update public.ea_api_quota_state
  set refusal_count = least(refusal_count + 1, 12),
      blocked_until = v_new_block
  where id = 1;

  return greatest(
    1,
    pg_catalog.ceil(extract(epoch from v_new_block - v_now))::integer
  );
end;
$$;

create or replace function public.clear_ea_api_refusal()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_blocked_until timestamptz;
begin
  if not public.is_member() then
    raise exception 'Acesso negado' using errcode = 'insufficient_privilege';
  end if;

  select blocked_until into v_blocked_until
  from public.ea_api_quota_state
  where id = 1
  for update;

  if v_blocked_until > pg_catalog.clock_timestamp() then
    return false;
  end if;

  update public.ea_api_quota_state
  set refusal_count = 0, blocked_until = null
  where id = 1;
  return true;
end;
$$;

revoke all on function public.acquire_ea_api_request(uuid) from public, anon;
revoke all on function public.release_ea_api_request(uuid) from public, anon;
revoke all on function public.record_ea_api_refusal(bigint) from public, anon;
revoke all on function public.clear_ea_api_refusal() from public, anon;

grant execute on function public.acquire_ea_api_request(uuid) to authenticated;
grant execute on function public.release_ea_api_request(uuid) to authenticated;
grant execute on function public.record_ea_api_refusal(bigint) to authenticated;
grant execute on function public.clear_ea_api_refusal() to authenticated;
