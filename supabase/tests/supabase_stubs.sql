-- Minimal stand-ins for what a real Supabase project provides, so migrations can run in PGlite.
-- Only for tests; never run this against Supabase.

create schema if not exists extensions;
create schema if not exists auth;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create table auth.users (id uuid primary key);
create table auth.identities (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id),
  provider    text not null,
  provider_id text not null
);

-- Supabase reads the caller from the request JWT; tests set request.jwt.claim.sub instead.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema public, extensions, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Supabase's default privileges: API roles get table rights in public; RLS decides the rest.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
