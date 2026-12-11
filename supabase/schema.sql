-- ============================================================================
--  Kongo Nova Trans — Schéma de base de données (Supabase / PostgreSQL)
--
--  Comment l'installer :
--    1. Créez un projet sur https://supabase.com
--    2. Ouvrez « SQL Editor » → « New query »
--    3. Collez TOUT ce fichier, puis cliquez sur « Run »
--
--  Le script est ré-exécutable sans danger (il ne supprime aucune donnée).
-- ============================================================================

-- Hachage des codes d'accès (extension fournie par Supabase).
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------------

-- Une entreprise (tenant). Chaque patron est propriétaire de ses données.
create table if not exists public.tenants (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users (id) on delete cascade,
  name             text not null,
  default_currency text not null default 'USD' check (default_currency in ('USD', 'FC')),
  created_at       timestamptz not null default now()
);

-- Les véhicules du parc.
create table if not exists public.vehicles (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  plate      text not null,
  model      text,
  status     text not null default 'available'
             check (status in ('available', 'rented', 'maintenance')),
  daily_rate numeric(14, 2) not null default 0 check (daily_rate >= 0),
  created_at timestamptz not null default now()
);

-- Les dépositaires : ils se connectent avec un lien + un code, sans e-mail.
create table if not exists public.depositors (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants (id) on delete cascade,
  name            text not null,
  phone           text,
  token           uuid not null unique default gen_random_uuid(),
  access_code     text not null,
  active          boolean not null default true,
  vehicle_id      uuid references public.vehicles (id) on delete set null,
  failed_attempts integer not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

-- Les dépôts (entrées d'argent).
create table if not exists public.deposits (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  depositor_id uuid references public.depositors (id) on delete set null,
  vehicle_id   uuid references public.vehicles (id) on delete set null,
  amount       numeric(14, 2) not null check (amount > 0),
  currency     text not null check (currency in ('USD', 'FC')),
  note         text,
  created_at   timestamptz not null default now()
);

-- Les sorties (dépenses) : carburant, réparations, salaires…
create table if not exists public.withdrawals (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  depositor_id uuid references public.depositors (id) on delete set null,
  vehicle_id   uuid references public.vehicles (id) on delete set null,
  amount       numeric(14, 2) not null check (amount > 0),
  currency     text not null check (currency in ('USD', 'FC')),
  description  text not null,
  created_at   timestamptz not null default now()
);

-- Sessions des dépositaires (jetons générés après saisie du bon code).
create table if not exists public.depositor_sessions (
  token        uuid primary key default gen_random_uuid(),
  depositor_id uuid not null references public.depositors (id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days'
);

-- Journal d'audit : qui a fait quoi, dans quel garage (jamais de code ni de jeton).
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  tenant_id  uuid references public.tenants (id) on delete set null,
  actor      text not null default 'system',
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  summary    text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. INDEX
-- ---------------------------------------------------------------------------

create index if not exists tenants_owner_idx            on public.tenants (owner_id);
create index if not exists vehicles_tenant_idx           on public.vehicles (tenant_id);
create index if not exists depositors_tenant_idx         on public.depositors (tenant_id);
create unique index if not exists depositors_vehicle_unique
  on public.depositors (tenant_id, vehicle_id) where vehicle_id is not null;
create index if not exists depositor_sessions_dep_idx    on public.depositor_sessions (depositor_id);
create index if not exists deposits_tenant_created_idx   on public.deposits (tenant_id, created_at desc);
create index if not exists deposits_depositor_idx        on public.deposits (depositor_id);
create index if not exists deposits_tenant_currency_idx  on public.deposits (tenant_id, currency);
create index if not exists withdrawals_tenant_created_idx  on public.withdrawals (tenant_id, created_at desc);
create index if not exists withdrawals_depositor_idx       on public.withdrawals (depositor_id);
create index if not exists withdrawals_tenant_currency_idx on public.withdrawals (tenant_id, currency);
create index if not exists audit_log_tenant_created_idx     on public.audit_log (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. FONCTIONS UTILITAIRES
-- ---------------------------------------------------------------------------

-- Vrai si l'utilisateur connecté (auth.uid) possède bien ce tenant.
create or replace function public.owns_tenant(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tenants
    where id = p_tenant and owner_id = auth.uid()
  );
$$;

-- Résout une session dépositaire valide (usage interne uniquement).
create or replace function public.depositor_from_session(p_session uuid)
returns public.depositors
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
begin
  select dep.* into d
  from public.depositor_sessions s
  join public.depositors dep on dep.id = s.depositor_id
  where s.token = p_session
    and s.expires_at > now();

  if d.id is null then
    raise exception 'Session expirée. Reconnectez-vous avec votre code.' using errcode = 'P0001';
  end if;

  if not d.active then
    raise exception 'Ce compte dépositaire est désactivé.' using errcode = 'P0001';
  end if;

  return d;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. SÉCURITÉ (RLS)
-- ---------------------------------------------------------------------------

alter table public.tenants            enable row level security;
alter table public.vehicles           enable row level security;
alter table public.depositors         enable row level security;
alter table public.deposits           enable row level security;
alter table public.withdrawals        enable row level security;
alter table public.depositor_sessions enable row level security;
alter table public.audit_log          enable row level security;

-- Tenants : seul le propriétaire.
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists tenants_insert on public.tenants;
create policy tenants_insert on public.tenants
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists tenants_update on public.tenants;
create policy tenants_update on public.tenants
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists tenants_delete on public.tenants;
create policy tenants_delete on public.tenants
  for delete to authenticated using (owner_id = auth.uid());

-- Véhicules : propriétaire du tenant.
drop policy if exists vehicles_all on public.vehicles;
create policy vehicles_all on public.vehicles
  for all to authenticated
  using (public.owns_tenant(tenant_id))
  with check (public.owns_tenant(tenant_id));

-- Dépositaires : lecture par le propriétaire (création/modif via fonctions).
drop policy if exists depositors_select on public.depositors;
create policy depositors_select on public.depositors
  for select to authenticated using (public.owns_tenant(tenant_id));

-- Dépôts : le propriétaire gère tout. Les dépositaires passent par les RPC.
drop policy if exists deposits_all on public.deposits;
create policy deposits_all on public.deposits
  for all to authenticated
  using (public.owns_tenant(tenant_id))
  with check (public.owns_tenant(tenant_id));

-- Sorties : même règle que les dépôts (le dépositaire passe par les RPC).
drop policy if exists withdrawals_all on public.withdrawals;
create policy withdrawals_all on public.withdrawals
  for all to authenticated
  using (public.owns_tenant(tenant_id))
  with check (public.owns_tenant(tenant_id));

-- Sessions : aucune politique → accès direct interdit à tous.

-- ---------------------------------------------------------------------------
-- 5. DROITS
-- ---------------------------------------------------------------------------

revoke all on public.depositor_sessions from anon, authenticated;
revoke all on public.audit_log from anon, authenticated;
revoke insert, update, delete on public.depositors from anon, authenticated;
grant select on public.depositors to authenticated;

grant select, insert, update, delete on public.tenants  to authenticated;
grant select, insert, update, delete on public.vehicles to authenticated;
grant select, insert, update, delete on public.deposits to authenticated;
grant select, insert, update, delete on public.withdrawals to authenticated;

revoke execute on function public.depositor_from_session(uuid) from public;
grant  execute on function public.owns_tenant(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC — ESPACE DÉPOSITAIRE (accessibles sans compte)
-- ---------------------------------------------------------------------------

-- Connexion avec le lien (token) + code d'accès (code haché).
create or replace function public.depositor_login(p_token uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.depositors;
  v_session uuid;
  t public.tenants;
  v_code text;
  v_ok boolean;
begin
  select * into d from public.depositors where token = p_token;

  if d.id is null then
    raise exception 'Lien invalide. Demandez un nouveau lien au propriétaire.' using errcode = 'P0001';
  end if;

  if not d.active then
    raise exception 'Ce compte est désactivé. Contactez le propriétaire.' using errcode = 'P0001';
  end if;

  if d.locked_until is not null and d.locked_until > now() then
    raise exception 'Trop de tentatives. Réessayez dans quelques minutes.' using errcode = 'P0001';
  end if;

  v_code := btrim(coalesce(p_code, ''));
  if d.access_code ~ '^\$2[aby]\$' then
    v_ok := coalesce(d.access_code = crypt(v_code, d.access_code), false);
  else
    v_ok := d.access_code = v_code;
  end if;

  if not v_ok then
    if d.failed_attempts + 1 >= 8 then
      update public.depositors
         set failed_attempts = 0,
             locked_until = now() + interval '5 minutes'
       where id = d.id;
    else
      update public.depositors
         set failed_attempts = failed_attempts + 1
       where id = d.id;
    end if;
    raise exception 'Code incorrect.' using errcode = 'P0001';
  end if;

  update public.depositors
     set failed_attempts = 0, locked_until = null
   where id = d.id;

  insert into public.depositor_sessions (depositor_id)
  values (d.id)
  returning token into v_session;

  select * into t from public.tenants where id = d.tenant_id;

  return jsonb_build_object(
    'session', v_session,
    'depositor', jsonb_build_object('id', d.id, 'name', d.name),
    'tenant', jsonb_build_object('name', t.name, 'default_currency', t.default_currency)
  );
end;
$$;

-- Données de l'espace dépositaire.
create or replace function public.depositor_home(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  t public.tenants;
  v_vehicle jsonb;
  v_vehicles jsonb;
  v_recent jsonb;
  v_recent_out jsonb;
  v_total_usd numeric;
  v_total_fc numeric;
  v_count integer;
  v_out_usd numeric;
  v_out_fc numeric;
  v_out_count integer;
begin
  d := public.depositor_from_session(p_session);
  select * into t from public.tenants where id = d.tenant_id;

  select jsonb_build_object('id', veh.id, 'plate', veh.plate, 'model', veh.model)
    into v_vehicle
  from public.vehicles veh
  where veh.id = d.vehicle_id;

  select coalesce(jsonb_agg(x order by x->>'plate'), '[]'::jsonb) into v_vehicles
  from (
    select jsonb_build_object('id', id, 'plate', plate, 'model', model, 'status', status) as x
    from public.vehicles
    where tenant_id = d.tenant_id
  ) v;

  select coalesce(jsonb_agg(r order by created_at desc), '[]'::jsonb) into v_recent
  from (
    select jsonb_build_object(
             'id', dep.id,
             'amount', dep.amount,
             'currency', dep.currency,
             'note', dep.note,
             'vehicle_id', dep.vehicle_id,
             'vehicle_plate', veh.plate,
             'created_at', dep.created_at
           ) as r,
           dep.created_at
    from public.deposits dep
    left join public.vehicles veh on veh.id = dep.vehicle_id
    where dep.depositor_id = d.id
    order by dep.created_at desc
    limit 30
  ) q;

  select coalesce(jsonb_agg(o order by created_at desc), '[]'::jsonb) into v_recent_out
  from (
    select jsonb_build_object(
             'id', w.id,
             'amount', w.amount,
             'currency', w.currency,
             'description', w.description,
             'vehicle_id', w.vehicle_id,
             'vehicle_plate', veh.plate,
             'created_at', w.created_at
           ) as o,
           w.created_at
    from public.withdrawals w
    left join public.vehicles veh on veh.id = w.vehicle_id
    where w.depositor_id = d.id
    order by w.created_at desc
    limit 30
  ) q2;

  select coalesce(sum(amount) filter (where currency = 'USD'), 0) into v_total_usd
  from public.deposits where depositor_id = d.id;
  select coalesce(sum(amount) filter (where currency = 'FC'), 0) into v_total_fc
  from public.deposits where depositor_id = d.id;
  select count(*) into v_count
  from public.deposits where depositor_id = d.id;

  select coalesce(sum(amount) filter (where currency = 'USD'), 0) into v_out_usd
  from public.withdrawals where depositor_id = d.id;
  select coalesce(sum(amount) filter (where currency = 'FC'), 0) into v_out_fc
  from public.withdrawals where depositor_id = d.id;
  select count(*) into v_out_count
  from public.withdrawals where depositor_id = d.id;

  return jsonb_build_object(
    'depositor', jsonb_build_object('id', d.id, 'name', d.name),
    'tenant', jsonb_build_object('name', t.name, 'default_currency', t.default_currency),
    'vehicle', v_vehicle,
    'vehicles', v_vehicles,
    'totals', jsonb_build_object('USD', v_total_usd, 'FC', v_total_fc),
    'count', v_count,
    'recent', v_recent,
    'withdrawal_totals', jsonb_build_object('USD', v_out_usd, 'FC', v_out_fc),
    'withdrawal_count', v_out_count,
    'recent_withdrawals', v_recent_out
  );
end;
$$;

-- Enregistrement d'un dépôt par le dépositaire.
create or replace function public.depositor_add_deposit(
  p_session  uuid,
  p_amount   numeric,
  p_currency text,
  p_vehicle  uuid default null,
  p_note     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_amount numeric;
  v_vehicle uuid;
  v_row public.deposits;
begin
  d := public.depositor_from_session(p_session);

  v_amount := round(coalesce(p_amount, 0)::numeric, 2);
  if v_amount <= 0 or v_amount > 1000000000000 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;

  if p_currency not in ('USD', 'FC') then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;

  v_vehicle := coalesce(d.vehicle_id, p_vehicle);

  if v_vehicle is not null and not exists (
    select 1 from public.vehicles
    where id = v_vehicle and tenant_id = d.tenant_id
  ) then
    raise exception 'Véhicule inconnu.' using errcode = 'P0001';
  end if;

  insert into public.deposits (tenant_id, depositor_id, vehicle_id, amount, currency, note)
  values (
    d.tenant_id,
    d.id,
    v_vehicle,
    v_amount,
    p_currency,
    nullif(btrim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'amount', v_row.amount,
    'currency', v_row.currency,
    'note', v_row.note,
    'vehicle_id', v_row.vehicle_id,
    'created_at', v_row.created_at
  );
end;
$$;

-- Enregistrement d'une sortie (dépense) par le dépositaire.
create or replace function public.depositor_add_withdrawal(
  p_session     uuid,
  p_amount      numeric,
  p_currency    text,
  p_description text,
  p_vehicle     uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_amount numeric;
  v_description text;
  v_vehicle uuid;
  v_row public.withdrawals;
begin
  d := public.depositor_from_session(p_session);

  v_amount := round(coalesce(p_amount, 0)::numeric, 2);
  if v_amount <= 0 or v_amount > 1000000000000 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;

  if p_currency not in ('USD', 'FC') then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;

  v_description := nullif(btrim(coalesce(p_description, '')), '');
  if v_description is null then
    raise exception 'La description de la sortie est obligatoire.' using errcode = 'P0001';
  end if;

  v_vehicle := coalesce(d.vehicle_id, p_vehicle);

  if v_vehicle is not null and not exists (
    select 1 from public.vehicles
    where id = v_vehicle and tenant_id = d.tenant_id
  ) then
    raise exception 'Véhicule inconnu.' using errcode = 'P0001';
  end if;

  insert into public.withdrawals (tenant_id, depositor_id, vehicle_id, amount, currency, description)
  values (
    d.tenant_id,
    d.id,
    v_vehicle,
    v_amount,
    p_currency,
    v_description
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'kind', 'withdrawal',
    'amount', v_row.amount,
    'currency', v_row.currency,
    'description', v_row.description,
    'created_at', v_row.created_at
  );
end;
$$;

-- Déconnexion du dépositaire.
create or replace function public.depositor_logout(p_session uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.depositor_sessions where token = p_session;
$$;

-- Ferme toutes les sessions du dépositaire (tous ses appareils).
create or replace function public.depositor_logout_all(p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
begin
  d := public.depositor_from_session(p_session);
  delete from public.depositor_sessions where depositor_id = d.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. RPC — ESPACE PROPRIÉTAIRE
-- ---------------------------------------------------------------------------

-- Crée un dépositaire et renvoie son lien (token) + son code.
create or replace function public.create_depositor(
  p_tenant  uuid,
  p_name    text,
  p_phone   text default null,
  p_code    text default null,
  p_vehicle uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_row  public.depositors;
begin
  if not public.owns_tenant(p_tenant) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Le nom du dépositaire est obligatoire.' using errcode = 'P0001';
  end if;

  if p_vehicle is not null then
    if not exists (
      select 1 from public.vehicles
      where id = p_vehicle and tenant_id = p_tenant
    ) then
      raise exception 'Véhicule inconnu pour ce garage.' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.depositors
      where tenant_id = p_tenant and vehicle_id = p_vehicle
    ) then
      raise exception 'Ce véhicule est déjà attribué à un autre dépositaire.' using errcode = 'P0001';
    end if;
  end if;

  v_code := nullif(btrim(coalesce(p_code, '')), '');
  if v_code is null then
    v_code := lpad((floor(random() * 100000))::int::text, 5, '0');
  end if;

  if v_code !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
  end if;

  insert into public.depositors (tenant_id, name, phone, access_code, vehicle_id)
  values (
    p_tenant,
    btrim(p_name),
    nullif(btrim(coalesce(p_phone, '')), ''),
    crypt(v_code, gen_salt('bf')),
    p_vehicle
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'phone', v_row.phone,
    'token', v_row.token,
    'access_code', v_code,
    'active', v_row.active,
    'vehicle_id', v_row.vehicle_id,
    'created_at', v_row.created_at
  );
end;
$$;

-- Modifie un dépositaire (nom, téléphone, code, actif/inactif).
create or replace function public.update_depositor(
  p_depositor uuid,
  p_name      text,
  p_phone     text,
  p_code      text,
  p_active    boolean,
  p_vehicle   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.depositors;
  v_new text;
begin
  select * into d from public.depositors where id = p_depositor;
  if d.id is null or not public.owns_tenant(d.tenant_id) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Le nom du dépositaire est obligatoire.' using errcode = 'P0001';
  end if;

  if p_vehicle is not null then
    if not exists (
      select 1 from public.vehicles
      where id = p_vehicle and tenant_id = d.tenant_id
    ) then
      raise exception 'Véhicule inconnu pour ce garage.' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.depositors
      where id <> d.id and tenant_id = d.tenant_id and vehicle_id = p_vehicle
    ) then
      raise exception 'Ce véhicule est déjà attribué à un autre dépositaire.' using errcode = 'P0001';
    end if;
  end if;

  v_new := nullif(btrim(coalesce(p_code, '')), '');

  -- Un ancien client peut renvoyer le code haché : on l'ignore (on garde l'existant).
  if v_new is not null and v_new ~ '^\$2[aby]\$' then
    v_new := null;
  end if;

  if v_new is not null and v_new !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
  end if;

  update public.depositors
     set name        = btrim(p_name),
         phone       = nullif(btrim(coalesce(p_phone, '')), ''),
         access_code = case when v_new is null then access_code
                            else crypt(v_new, gen_salt('bf')) end,
         active      = coalesce(p_active, active),
         vehicle_id  = p_vehicle,
         failed_attempts = 0,
         locked_until = null
   where id = d.id
   returning * into d;

  -- Nouveau code ou compte désactivé : on coupe toutes les sessions.
  if v_new is not null or d.active = false then
    delete from public.depositor_sessions where depositor_id = d.id;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'phone', d.phone,
    'token', d.token,
    'access_code', v_new,
    'active', d.active,
    'vehicle_id', d.vehicle_id,
    'created_at', d.created_at
  );
end;
$$;

-- Supprime un dépositaire (ses dépôts restent dans l'historique, sans lien).
create or replace function public.delete_depositor(p_depositor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
begin
  select * into d from public.depositors where id = p_depositor;
  if d.id is null or not public.owns_tenant(d.tenant_id) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  delete from public.depositors where id = d.id;
end;
$$;

-- Statistiques consolidées du tableau de bord.
create or replace function public.tenant_stats(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.owns_tenant(p_tenant) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'totals', jsonb_build_object(
      'USD', coalesce((select sum(amount) from public.deposits where tenant_id = p_tenant and currency = 'USD'), 0),
      'FC',  coalesce((select sum(amount) from public.deposits where tenant_id = p_tenant and currency = 'FC'), 0)
    ),
    'today', jsonb_build_object(
      'USD', coalesce((select sum(amount) from public.deposits
                        where tenant_id = p_tenant and currency = 'USD'
                          and created_at >= date_trunc('day', now())), 0),
      'FC',  coalesce((select sum(amount) from public.deposits
                        where tenant_id = p_tenant and currency = 'FC'
                          and created_at >= date_trunc('day', now())), 0)
    ),
    'count', (select count(*) from public.deposits where tenant_id = p_tenant),
    'today_count', (select count(*) from public.deposits
                     where tenant_id = p_tenant and created_at >= date_trunc('day', now())),
    'withdrawal_totals', jsonb_build_object(
      'USD', coalesce((select sum(amount) from public.withdrawals where tenant_id = p_tenant and currency = 'USD'), 0),
      'FC',  coalesce((select sum(amount) from public.withdrawals where tenant_id = p_tenant and currency = 'FC'), 0)
    ),
    'withdrawal_today', jsonb_build_object(
      'USD', coalesce((select sum(amount) from public.withdrawals
                        where tenant_id = p_tenant and currency = 'USD'
                          and created_at >= date_trunc('day', now())), 0),
      'FC',  coalesce((select sum(amount) from public.withdrawals
                        where tenant_id = p_tenant and currency = 'FC'
                          and created_at >= date_trunc('day', now())), 0)
    ),
    'withdrawal_count', (select count(*) from public.withdrawals where tenant_id = p_tenant),
    'withdrawal_today_count', (select count(*) from public.withdrawals
                     where tenant_id = p_tenant and created_at >= date_trunc('day', now())),
    'depositors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', did,
               'USD', usd,
               'FC', fc,
               'count', cnt,
               'outUSD', out_usd,
               'outFC', out_fc,
               'outCount', out_cnt))
      from (
        select did,
               coalesce(sum(amount) filter (where kind = 'in'  and currency = 'USD'), 0) as usd,
               coalesce(sum(amount) filter (where kind = 'in'  and currency = 'FC'), 0)  as fc,
               coalesce(sum(amount) filter (where kind = 'out' and currency = 'USD'), 0) as out_usd,
               coalesce(sum(amount) filter (where kind = 'out' and currency = 'FC'), 0)  as out_fc,
               count(*) filter (where kind = 'in')  as cnt,
               count(*) filter (where kind = 'out') as out_cnt
        from (
          select depositor_id as did, amount, currency, 'in' as kind
          from public.deposits
          where tenant_id = p_tenant and depositor_id is not null
          union all
          select depositor_id, amount, currency, 'out'
          from public.withdrawals
          where tenant_id = p_tenant and depositor_id is not null
        ) m
        group by did
      ) s
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. DROITS SUR LES FONCTIONS
-- ---------------------------------------------------------------------------

grant execute on function public.depositor_login(uuid, text)                 to anon, authenticated;
grant execute on function public.depositor_home(uuid)                         to anon, authenticated;
grant execute on function public.depositor_add_deposit(uuid, numeric, text, uuid, text) to anon, authenticated;
grant execute on function public.depositor_add_withdrawal(uuid, numeric, text, text, uuid) to anon, authenticated;
grant execute on function public.depositor_logout(uuid)                       to anon, authenticated;
grant execute on function public.depositor_logout_all(uuid)                   to anon, authenticated;

grant execute on function public.create_depositor(uuid, text, text, text, uuid)     to authenticated;
grant execute on function public.update_depositor(uuid, text, text, text, boolean, uuid) to authenticated;
grant execute on function public.delete_depositor(uuid)                       to authenticated;
grant execute on function public.tenant_stats(uuid)                           to authenticated;

-- ---------------------------------------------------------------------------
-- 9. TEMPS RÉEL (le tableau de bord se met à jour tout seul)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'deposits'
  ) then
    alter publication supabase_realtime add table public.deposits;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'withdrawals'
  ) then
    alter publication supabase_realtime add table public.withdrawals;
  end if;
end $$;

-- ============================================================================
-- 10. SUPERADMIN PLATEFORME (gestion de tous les garages)
--     Table sans politique + RPC SECURITY DEFINER réservées aux admins.
-- ============================================================================

create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.platform_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_admins where user_id = auth.uid()
  );
$$;

create or replace function public.platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'admin_email', (select email from auth.users where id = auth.uid()),
    'totals', jsonb_build_object(
      'tenants', (select count(*) from public.tenants),
      'depositors', (select count(*) from public.depositors),
      'vehicles', (select count(*) from public.vehicles),
      'deposits_count', (select count(*) from public.deposits),
      'withdrawals_count', (select count(*) from public.withdrawals),
      'deposits_usd', coalesce((select sum(amount) from public.deposits where currency = 'USD'), 0),
      'deposits_fc',  coalesce((select sum(amount) from public.deposits where currency = 'FC'), 0),
      'withdrawals_usd', coalesce((select sum(amount) from public.withdrawals where currency = 'USD'), 0),
      'withdrawals_fc',  coalesce((select sum(amount) from public.withdrawals where currency = 'FC'), 0)
    ),
    'tenants', coalesce((
      select jsonb_agg(obj order by created_at desc)
      from (
        select
          jsonb_build_object(
            'id', t.id,
            'name', t.name,
            'default_currency', t.default_currency,
            'created_at', t.created_at,
            'owner_email', u.email,
            'depositors', (select count(*) from public.depositors d where d.tenant_id = t.id),
            'vehicles', (select count(*) from public.vehicles v where v.tenant_id = t.id),
            'deposits_count', (select count(*) from public.deposits dp where dp.tenant_id = t.id),
            'withdrawals_count', (select count(*) from public.withdrawals w where w.tenant_id = t.id),
            'deposits_usd', coalesce((select sum(amount) from public.deposits dp where dp.tenant_id = t.id and dp.currency = 'USD'), 0),
            'deposits_fc',  coalesce((select sum(amount) from public.deposits dp where dp.tenant_id = t.id and dp.currency = 'FC'), 0),
            'withdrawals_usd', coalesce((select sum(amount) from public.withdrawals w where w.tenant_id = t.id and w.currency = 'USD'), 0),
            'withdrawals_fc',  coalesce((select sum(amount) from public.withdrawals w where w.tenant_id = t.id and w.currency = 'FC'), 0),
            'last_activity', greatest(
              coalesce((select max(created_at) from public.deposits dp where dp.tenant_id = t.id), t.created_at),
              coalesce((select max(created_at) from public.withdrawals w where w.tenant_id = t.id), t.created_at)
            )
          ) as obj,
          t.created_at
        from public.tenants t
        left join auth.users u on u.id = t.owner_id
      ) s
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$$;

create or replace function public.platform_tenant_detail(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'tenant', jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'default_currency', t.default_currency,
      'created_at', t.created_at,
      'owner_email', u.email
    ),
    'totals', jsonb_build_object(
      'deposits_usd', coalesce((select sum(amount) from public.deposits where tenant_id = t.id and currency = 'USD'), 0),
      'deposits_fc',  coalesce((select sum(amount) from public.deposits where tenant_id = t.id and currency = 'FC'), 0),
      'withdrawals_usd', coalesce((select sum(amount) from public.withdrawals where tenant_id = t.id and currency = 'USD'), 0),
      'withdrawals_fc',  coalesce((select sum(amount) from public.withdrawals where tenant_id = t.id and currency = 'FC'), 0)
    ),
    'depositors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'name', d.name, 'phone', d.phone, 'active', d.active,
        'vehicle_id', d.vehicle_id, 'vehicle_plate', dv.plate, 'created_at', d.created_at
      ) order by d.name)
      from public.depositors d
      left join public.vehicles dv on dv.id = d.vehicle_id
      where d.tenant_id = t.id
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'plate', v.plate, 'model', v.model, 'status', v.status, 'daily_rate', v.daily_rate,
        'depositor_id', dd.id, 'depositor_name', dd.name
      ) order by v.plate)
      from public.vehicles v
      left join public.depositors dd on dd.vehicle_id = v.id and dd.tenant_id = v.tenant_id
      where v.tenant_id = t.id
    ), '[]'::jsonb),
    'movements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', type, 'amount', amount, 'currency', currency, 'at', at, 'label', label
      ) order by at desc)
      from (
        select 'deposit' as type, amount, currency, created_at as at, coalesce(note, '') as label
        from public.deposits where tenant_id = t.id
        union all
        select 'withdrawal', amount, currency, created_at, description
        from public.withdrawals where tenant_id = t.id
        order by at desc
        limit 30
      ) m
    ), '[]'::jsonb)
  ) into v
  from public.tenants t
  left join auth.users u on u.id = t.owner_id
  where t.id = p_tenant;

  if v is null then
    raise exception 'Garage introuvable.' using errcode = 'P0001';
  end if;

  return v;
end;
$$;

revoke all on function public.platform_is_admin() from public;
revoke all on function public.platform_overview() from public;
revoke all on function public.platform_tenant_detail(uuid) from public;
grant execute on function public.platform_is_admin(), public.platform_overview(), public.platform_tenant_detail(uuid) to authenticated;

-- Pour désigner un superadmin, exécutez (en remplaçant l'email) :
--   insert into public.platform_admins (user_id, email)
--   select id, email from auth.users where email = 'votre@email.com'
--   on conflict (user_id) do nothing;

-- ============================================================================
-- 11. JOURNAL D'AUDIT (automatique, jamais de code ni de jeton)
-- ============================================================================

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant    uuid;
  v_entity    text;
  v_action    text := lower(tg_op);
  v_entity_id uuid;
  v_summary   text;
  v_actor     text := 'system';
begin
  v_entity := tg_table_name;

  if auth.uid() is not null then
    v_actor := 'owner';
    begin
      if exists (select 1 from public.platform_admins where user_id = auth.uid()) then
        v_actor := 'admin';
      end if;
    exception when others then
      null;
    end;
  end if;

  if tg_table_name = 'depositor_sessions' then
    v_entity := 'session';
    if tg_op = 'DELETE' then
      v_entity_id := old.depositor_id;
    else
      v_entity_id := new.depositor_id;
    end if;
    v_actor  := 'depositor';
    v_action := case when tg_op = 'INSERT' then 'login' else 'logout' end;
    select tenant_id into v_tenant from public.depositors where id = v_entity_id;
  elsif tg_table_name = 'tenants' then
    v_entity := 'tenant';
    if tg_op = 'DELETE' then
      -- Garage supprimé : plus de référence possible (la ligne n'existe plus).
      v_tenant    := null;
      v_entity_id := old.id;
      v_summary   := old.name;
    else
      v_tenant    := new.id;
      v_entity_id := new.id;
      v_summary   := new.name;
    end if;
  else
    if tg_op = 'DELETE' then
      v_tenant    := old.tenant_id;
      v_entity_id := old.id;
    else
      v_tenant    := new.tenant_id;
      v_entity_id := new.id;
    end if;

    if v_tenant is null then
      return null;
    end if;

    if tg_table_name = 'depositors' then
      v_summary := case when tg_op = 'DELETE' then old.name else new.name end;
      if tg_op = 'UPDATE' and new.active is distinct from old.active then
        v_summary := v_summary || case when new.active then ' (réactivé)' else ' (désactivé)' end;
      end if;
    elsif tg_table_name = 'vehicles' then
      v_summary := case when tg_op = 'DELETE' then old.plate else new.plate end;
    elsif tg_table_name = 'deposits' then
      v_summary := new.amount::text || ' ' || new.currency
                   || coalesce(' · ' || nullif(btrim(new.note), ''), '');
      if v_actor = 'system' and new.depositor_id is not null then
        v_actor := 'depositor';
      end if;
    elsif tg_table_name = 'withdrawals' then
      v_summary := new.amount::text || ' ' || new.currency
                   || coalesce(' · ' || nullif(btrim(new.description), ''), '');
      if v_actor = 'system' and new.depositor_id is not null then
        v_actor := 'depositor';
      end if;
    end if;
  end if;

  insert into public.audit_log (tenant_id, actor, actor_id, action, entity, entity_id, summary)
  values (v_tenant, v_actor, auth.uid(), v_action, v_entity, v_entity_id, v_summary);

  return null;
exception when others then
  -- Le journal ne doit jamais bloquer une écriture métier.
  return null;
end;
$$;

create or replace trigger tenants_audit
  after insert or update or delete on public.tenants
  for each row execute function public.audit_row_change();

create or replace trigger depositors_audit
  after insert or update or delete on public.depositors
  for each row execute function public.audit_row_change();

create or replace trigger vehicles_audit
  after insert or update or delete on public.vehicles
  for each row execute function public.audit_row_change();

create or replace trigger deposits_audit
  after insert on public.deposits
  for each row execute function public.audit_row_change();

create or replace trigger withdrawals_audit
  after insert on public.withdrawals
  for each row execute function public.audit_row_change();

create or replace trigger depositor_sessions_audit
  after insert or delete on public.depositor_sessions
  for each row execute function public.audit_row_change();

-- Lecture du journal par le propriétaire du garage.
create or replace function public.tenant_audit_log(p_tenant uuid, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
  v_limit integer;
begin
  if not public.owns_tenant(p_tenant) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  v_limit := greatest(1, least(coalesce(p_limit, 50), 200));

  select coalesce(jsonb_agg(x order by created_at desc), '[]'::jsonb) into v
  from (
    select jsonb_build_object(
             'id', a.id,
             'actor', a.actor,
             'action', a.action,
             'entity', a.entity,
             'entity_id', a.entity_id,
             'summary', a.summary,
             'created_at', a.created_at
           ) as x,
           a.created_at
    from public.audit_log a
    where a.tenant_id = p_tenant
    order by a.created_at desc
    limit v_limit
  ) q;

  return v;
end;
$$;

grant execute on function public.tenant_audit_log(uuid, integer) to authenticated;

-- ============================================================================
--  Terminé. Pensez à créer votre compte dans l'app, puis votre garage.
-- ============================================================================
