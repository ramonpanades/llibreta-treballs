-- Simulació mínima de l'entorn Supabase dins d'un PostgreSQL local,
-- NOMÉS per executar les proves de seguretat sense tocar el projecte real.
-- (A Supabase això ja existeix: NO executis aquest fitxer allà.)
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text unique);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- Supabase dona per defecte tots els permisos a anon i authenticated a les taules noves.
alter default privileges in schema public grant all on tables to anon, authenticated;
