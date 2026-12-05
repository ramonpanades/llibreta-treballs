-- =====================================================================
--  LLIBRETA DE TREBALLS — Esquema de base de dades per a Supabase
-- ---------------------------------------------------------------------
--  Com s'utilitza:
--    1. Obre el teu projecte a https://supabase.com/dashboard
--    2. Menú lateral  ->  SQL Editor  ->  New query
--    3. Enganxa TOT aquest fitxer i prem «Run».
--  Es pot tornar a executar sense perdre dades (és idempotent).
--
--  Seguretat:
--    * Row Level Security (RLS) activat a TOTES les taules.
--    * Cada fila pertany a un usuari (user_id) i només aquest usuari
--      la pot llegir, crear, modificar o esborrar.
--    * El rol «anon» (visitants sense sessió) no té cap permís.
--    * Les relacions entre taules obliguen que el client, el treball i
--      la intervenció siguin del mateix usuari (claus foranes compostes).
--    * Bloqueig extra: només pot existir UN usuari a l'aplicació
--      (vegeu el final del fitxer).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Funció comuna: actualitza updated_at automàticament
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Configuració general (una fila per usuari)
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  user_id              uuid primary key default auth.uid()
                         references auth.users(id) on delete cascade,
  business_name        text check (char_length(business_name) <= 150),
  owner_name           text check (char_length(owner_name) <= 150),
  phone                text check (char_length(phone) <= 40),
  email                text check (char_length(email) <= 150),
  address              text check (char_length(address) <= 300),
  nif                  text check (char_length(nif) <= 20),
  default_hourly_rate  numeric(10,2) not null default 40
                         check (default_hourly_rate >= 0 and default_hourly_rate <= 1000),
  vat_enabled          boolean not null default true,
  vat_pct              numeric(5,2) not null default 21
                         check (vat_pct >= 0 and vat_pct <= 100),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Clients
-- ---------------------------------------------------------------------
create table if not exists public.clients (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid()
                 references auth.users(id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 150),
  phone        text check (char_length(phone) <= 40),
  address      text check (char_length(address) <= 300),
  nif          text check (char_length(nif) <= 20),
  notes        text check (char_length(notes) <= 4000),
  hourly_rate  numeric(10,2) check (hourly_rate >= 0 and hourly_rate <= 1000), -- null = preu general
  archived     boolean not null default false,
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint clients_id_user_unique unique (id, user_id)
);
create index if not exists clients_user_idx on public.clients(user_id);

-- ---------------------------------------------------------------------
-- 3. Treballs / encàrrecs (un client en pot tenir molts)
-- ---------------------------------------------------------------------
create table if not exists public.jobs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid()
                       references auth.users(id) on delete cascade,
  client_id          uuid not null,
  title              text not null check (char_length(btrim(title)) between 1 and 200),
  status             text not null default 'en_curs'
                       check (status in ('en_curs', 'pendent', 'facturat', 'cobrat')),
  vat_pct            numeric(5,2) not null default 0 check (vat_pct >= 0 and vat_pct <= 100),
  notes              text check (char_length(notes) <= 4000),
  archived           boolean not null default false,
  is_demo            boolean not null default false,
  status_changed_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint jobs_id_user_unique unique (id, user_id),
  constraint jobs_client_fk foreign key (client_id, user_id)
    references public.clients(id, user_id) on delete cascade
);
create index if not exists jobs_user_idx   on public.jobs(user_id);
create index if not exists jobs_client_idx on public.jobs(client_id);

-- ---------------------------------------------------------------------
-- 4. Intervencions (visites; un treball en pot tenir moltes)
--    hourly_rate es guarda a cada intervenció: canviar la tarifa
--    general o la del client NO modifica les intervencions antigues.
-- ---------------------------------------------------------------------
create table if not exists public.visits (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid()
                    references auth.users(id) on delete cascade,
  job_id          uuid not null,
  date            date not null check (date between date '2000-01-01' and date '2100-12-31'),
  minutes         integer not null default 0 check (minutes between 0 and 1440),
  hourly_rate     numeric(10,2) not null default 0 check (hourly_rate >= 0 and hourly_rate <= 1000),
  expenses        numeric(10,2) not null default 0 check (expenses >= 0 and expenses <= 100000),
  expenses_label  text check (char_length(expenses_label) <= 200),
  notes           text check (char_length(notes) <= 4000),
  archived        boolean not null default false,
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint visits_id_user_unique unique (id, user_id),
  constraint visits_job_fk foreign key (job_id, user_id)
    references public.jobs(id, user_id) on delete cascade
);
create index if not exists visits_user_idx on public.visits(user_id);
create index if not exists visits_job_idx  on public.visits(job_id);
create index if not exists visits_date_idx on public.visits(user_id, date);

-- ---------------------------------------------------------------------
-- 5. Materials utilitzats en cada intervenció
--    unit_price NULL = «pendent de valorar» (no és el mateix que 0 €).
-- ---------------------------------------------------------------------
create table if not exists public.materials (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid()
                 references auth.users(id) on delete cascade,
  visit_id     uuid not null,
  description  text not null check (char_length(btrim(description)) between 1 and 200),
  quantity     numeric(12,3) not null default 1 check (quantity > 0 and quantity <= 100000),
  unit         text not null default 'u.' check (char_length(unit) between 1 and 20),
  unit_price   numeric(12,2) check (unit_price >= 0 and unit_price <= 100000),
  position     integer not null default 0 check (position >= 0),
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint materials_visit_fk foreign key (visit_id, user_id)
    references public.visits(id, user_id) on delete cascade
);
create index if not exists materials_user_idx  on public.materials(user_id);
create index if not exists materials_visit_idx on public.materials(visit_id);

-- ---------------------------------------------------------------------
-- 6. Memòria de materials (per recordar descripcions i últims preus)
--    No és un control d'estoc: només serveix per suggerir.
-- ---------------------------------------------------------------------
create table if not exists public.material_catalog (
  user_id      uuid not null default auth.uid()
                 references auth.users(id) on delete cascade,
  key          text not null check (char_length(key) between 1 and 200),
  description  text not null check (char_length(btrim(description)) between 1 and 200),
  unit         text not null default 'u.' check (char_length(unit) between 1 and 20),
  last_price   numeric(12,2) check (last_price >= 0 and last_price <= 100000),
  use_count    integer not null default 1 check (use_count >= 0),
  updated_at   timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------------------------------------------------------------------
-- 7. Triggers updated_at
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings','clients','jobs','visits','materials','material_catalog'] loop
    execute format('drop trigger if exists trg_%1$s_updated_at on public.%1$I', t);
    execute format(
      'create trigger trg_%1$s_updated_at before insert or update on public.%1$I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Permisos i Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings','clients','jobs','visits','materials','material_catalog'] loop
    -- RLS activat
    execute format('alter table public.%I enable row level security', t);

    -- Cap permís per als visitants sense sessió
    execute format('revoke all on table public.%I from anon', t);
    -- L'usuari amb sessió només pot fer aquestes 4 operacions (i RLS les filtra)
    execute format('revoke all on table public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);

    -- Polítiques: només les files pròpies
    execute format('drop policy if exists %1$s_select_own on public.%1$I', t);
    execute format('drop policy if exists %1$s_insert_own on public.%1$I', t);
    execute format('drop policy if exists %1$s_update_own on public.%1$I', t);
    execute format('drop policy if exists %1$s_delete_own on public.%1$I', t);

    execute format('create policy %1$s_select_own on public.%1$I for select to authenticated
                      using ((select auth.uid()) = user_id)', t);
    execute format('create policy %1$s_insert_own on public.%1$I for insert to authenticated
                      with check ((select auth.uid()) = user_id)', t);
    execute format('create policy %1$s_update_own on public.%1$I for update to authenticated
                      using ((select auth.uid()) = user_id)
                      with check ((select auth.uid()) = user_id)', t);
    execute format('create policy %1$s_delete_own on public.%1$I for delete to authenticated
                      using ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Bloqueig extra de registre: només pot existir UN usuari.
--    Encara que algú tornés a activar per error «Allow new users to
--    sign up», la base de dades rebutjaria qualsevol compte nou si ja
--    n'existeix un.
--    Si algun dia necessites crear un usuari nou (p. ex. canvi de
--    persona), primer esborra l'antic o executa:
--        drop trigger if exists only_one_user on auth.users;
-- ---------------------------------------------------------------------
create or replace function public.only_one_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'Aquesta aplicació només admet un usuari. Registre no permès.';
  end if;
  return new;
end;
$$;
revoke all on function public.only_one_user() from public, anon, authenticated;

drop trigger if exists only_one_user on auth.users;
create trigger only_one_user
  before insert on auth.users
  for each row execute function public.only_one_user();

-- ---------------------------------------------------------------------
-- 10. Comprovació ràpida (mostra si RLS està actiu a cada taula)
-- ---------------------------------------------------------------------
select c.relname as taula, c.relrowsecurity as rls_actiu
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relkind = 'r'
  and c.relname in ('settings','clients','jobs','visits','materials','material_catalog')
order by 1;
