-- Proves automàtiques de seguretat i restriccions de l'esquema.
-- S'executen sobre un PostgreSQL local amb 00_simula_supabase.sql + supabase/schema.sql.
-- Cada prova mostra «OK ...». Si alguna falla, l'script s'atura amb «FALLA ...».
\set ON_ERROR_STOP on
set client_min_messages = notice;
\o /dev/null

-- Funció auxiliar: executa SQL com un rol/usuari i comprova si falla o no.
create or replace function pg_temp.prova(nom text, sql text, rol text, usuari uuid, ha_de_fallar boolean)
returns void language plpgsql as $$
declare ok boolean := true; msg text := '';
begin
  begin
    execute format('set local role %I', rol);
    perform set_config('request.jwt.claim.sub', coalesce(usuari::text, ''), true);
    execute sql;
  exception when others then ok := false; msg := sqlerrm;
  end;
  reset role;
  if ha_de_fallar and ok then raise exception 'FALLA: % (s''esperava un error i no n''hi ha hagut)', nom; end if;
  if not ha_de_fallar and not ok then raise exception 'FALLA: % (error inesperat: %)', nom, msg; end if;
  raise notice 'OK  %', nom || case when msg <> '' then '  -> ' || msg else '' end;
end $$;

-- Funció auxiliar: compta files visibles per a un usuari.
create or replace function pg_temp.compta(sql text, rol text, usuari uuid) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('set local role %I', rol);
  perform set_config('request.jwt.claim.sub', coalesce(usuari::text, ''), true);
  execute sql into n;
  reset role;
  return n;
end $$;

begin;
-- Usuari propietari (A). El primer usuari s'ha de poder crear.
insert into auth.users(id, email) values ('aaaaaaaa-0000-0000-0000-000000000001', 'autonom@exemple.cat');
do $$ begin raise notice 'OK  es pot crear el primer (i únic) usuari'; end $$;

-- Un segon usuari ha de ser rebutjat pel trigger only_one_user.
do $$ begin
  begin
    insert into auth.users(id, email) values ('bbbbbbbb-0000-0000-0000-000000000002', 'intrus@exemple.cat');
    raise exception 'FALLA: s''ha pogut crear un segon usuari';
  exception when raise_exception then
    if sqlerrm like 'FALLA%' then raise; end if;
    raise notice 'OK  el segon usuari és rebutjat -> %', sqlerrm;
  end;
end $$;

-- Per provar l'aïllament entre usuaris, desactivem el trigger temporalment.
alter table auth.users disable trigger only_one_user;
insert into auth.users(id, email) values ('bbbbbbbb-0000-0000-0000-000000000002', 'intrus@exemple.cat');
alter table auth.users enable trigger only_one_user;

-- ---------- Dades de l'usuari A ----------
select pg_temp.prova('A crea la seva configuració',
  $q$insert into public.settings(business_name, default_hourly_rate) values ('Instal·lacions Pere', 38)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A crea un client',
  $q$insert into public.clients(id, name) values ('c0000000-0000-0000-0000-000000000001', 'Maria Puig')$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A crea un treball',
  $q$insert into public.jobs(id, client_id, title) values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Reforma del bany')$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A crea una intervenció',
  $q$insert into public.visits(id, job_id, date, minutes, hourly_rate) values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2026-11-20', 90, 38)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A afegeix un material sense preu (pendent de valorar)',
  $q$insert into public.materials(visit_id, description, quantity, unit, unit_price) values ('e0000000-0000-0000-0000-000000000001', 'Aixeta monocomandament', 1, 'u.', null)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A desa un material a la memòria de materials',
  $q$insert into public.material_catalog(key, description, unit, last_price) values ('cable electric', 'Cable elèctric', 'm', 1.20)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.prova('A pot fer «upsert» (inserir o actualitzar) d''un client existent',
  $q$insert into public.clients(id, name) values ('c0000000-0000-0000-0000-000000000001', 'Maria Puig i Soler')
     on conflict (id) do update set name = excluded.name$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);

-- ---------- Visitant sense sessió (anon) ----------
select pg_temp.prova('Un visitant sense sessió NO pot llegir clients',
  'select count(*) from public.clients', 'anon', null, true);
select pg_temp.prova('Un visitant sense sessió NO pot llegir intervencions',
  'select count(*) from public.visits', 'anon', null, true);
select pg_temp.prova('Un visitant sense sessió NO pot inserir clients',
  $q$insert into public.clients(name, user_id) values ('Hacker', 'aaaaaaaa-0000-0000-0000-000000000001')$q$, 'anon', null, true);

-- ---------- Un altre usuari (B) no veu ni toca res de A ----------
do $$
declare t text; n bigint;
begin
  foreach t in array array['settings','clients','jobs','visits','materials','material_catalog'] loop
    n := pg_temp.compta(format('select count(*) from public.%I', t), 'authenticated', 'bbbbbbbb-0000-0000-0000-000000000002');
    if n <> 0 then raise exception 'FALLA: l''usuari B veu % files de %', n, t; end if;
    raise notice 'OK  l''usuari B veu 0 files de la taula %', t;
  end loop;
end $$;

do $$
declare n bigint;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
  update public.clients set name = 'modificat per B' where id = 'c0000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: B ha modificat % clients de A', n; end if;
  delete from public.visits where id = 'e0000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: B ha esborrat % intervencions de A', n; end if;
  reset role;
  raise notice 'OK  l''usuari B no pot modificar ni esborrar dades de A';
end $$;

select pg_temp.prova('B no pot crear files a nom de A',
  $q$insert into public.clients(name, user_id) values ('Fals', 'aaaaaaaa-0000-0000-0000-000000000001')$q$,
  'authenticated', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select pg_temp.prova('B no pot penjar un treball seu en un client de A (clau forana composta)',
  $q$insert into public.jobs(client_id, title) values ('c0000000-0000-0000-0000-000000000001', 'Intrusió')$q$,
  'authenticated', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select pg_temp.prova('B no pot sobreescriure un client de A amb un upsert',
  $q$insert into public.clients(id, name) values ('c0000000-0000-0000-0000-000000000001', 'Robat')
     on conflict (id) do update set name = excluded.name$q$,
  'authenticated', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select pg_temp.prova('A no pot regalar les seves dades a B (canviar user_id)',
  $q$update public.clients set user_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = 'c0000000-0000-0000-0000-000000000001'$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);

-- ---------- Validacions de dades ----------
select pg_temp.prova('Rebutja un client sense nom',
  $q$insert into public.clients(name) values ('   ')$q$, 'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja minuts negatius',
  $q$insert into public.visits(job_id, date, minutes) values ('d0000000-0000-0000-0000-000000000001', '2026-11-21', -30)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja més de 24 hores en una intervenció',
  $q$insert into public.visits(job_id, date, minutes) values ('d0000000-0000-0000-0000-000000000001', '2026-11-21', 1500)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja un estat de treball inventat',
  $q$update public.jobs set status = 'perdut' where id = 'd0000000-0000-0000-0000-000000000001'$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja un preu de material negatiu',
  $q$insert into public.materials(visit_id, description, unit_price) values ('e0000000-0000-0000-0000-000000000001', 'Tub', -2)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja una quantitat zero',
  $q$insert into public.materials(visit_id, description, quantity) values ('e0000000-0000-0000-0000-000000000001', 'Tub', 0)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja un IVA superior al 100 %',
  $q$update public.jobs set vat_pct = 150 where id = 'd0000000-0000-0000-0000-000000000001'$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Rebutja una intervenció d''un treball inexistent',
  $q$insert into public.visits(job_id, date) values ('d0000000-0000-0000-0000-00000000ffff', '2026-11-21')$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.prova('Accepta un preu de material 0 € (material gratuït)',
  $q$insert into public.materials(visit_id, description, unit_price) values ('e0000000-0000-0000-0000-000000000001', 'Brida (regal)', 0)$q$,
  'authenticated', 'aaaaaaaa-0000-0000-0000-000000000001', false);

-- ---------- Esborrat en cascada ----------
do $$
declare n bigint;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
  delete from public.clients where id = 'c0000000-0000-0000-0000-000000000001';
  select count(*) into n from public.materials;
  reset role;
  if n <> 0 then raise exception 'FALLA: queden % materials després d''esborrar el client', n; end if;
  raise notice 'OK  esborrar un client esborra els seus treballs, intervencions i materials';
end $$;

rollback;
\echo ''
\echo 'TOTES LES PROVES DE SEGURETAT DE LA BASE DE DADES HAN PASSAT'
