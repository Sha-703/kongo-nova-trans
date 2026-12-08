-- ============================================================================
--  Kongo Nova Trans — Mise à niveau : les SORTIES (dépenses)
--
--  À exécuter UNE SEULE FOIS dans Supabase :
--    1. Ouvrez votre projet → « SQL Editor » → « New query »
--    2. Collez TOUT ce fichier, puis cliquez sur « Run »
--
--  Le script est ré-exécutable sans danger (aucune donnée supprimée).
--  Il ajoute la table « withdrawals » et met à jour les fonctions utilisées
--  par l'application (espace dépositaire et tableau de bord du patron).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLE DES SORTIES
-- ---------------------------------------------------------------------------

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

create index if not exists withdrawals_tenant_created_idx  on public.withdrawals (tenant_id, created_at desc);
create index if not exists withdrawals_depositor_idx       on public.withdrawals (depositor_id);
create index if not exists withdrawals_tenant_currency_idx on public.withdrawals (tenant_id, currency);

-- ---------------------------------------------------------------------------
-- 2. SÉCURITÉ (RLS) ET DROITS
-- ---------------------------------------------------------------------------

alter table public.withdrawals enable row level security;

-- Sorties : même règle que les dépôts (le dépositaire passe par les RPC).
drop policy if exists withdrawals_all on public.withdrawals;
create policy withdrawals_all on public.withdrawals
  for all to authenticated
  using (public.owns_tenant(tenant_id))
  with check (public.owns_tenant(tenant_id));

grant select, insert, update, delete on public.withdrawals to authenticated;

-- ---------------------------------------------------------------------------
-- 3. FONCTIONS (espace dépositaire)
-- ---------------------------------------------------------------------------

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

  if p_vehicle is not null and not exists (
    select 1 from public.vehicles
    where id = p_vehicle and tenant_id = d.tenant_id
  ) then
    raise exception 'Véhicule inconnu.' using errcode = 'P0001';
  end if;

  insert into public.withdrawals (tenant_id, depositor_id, vehicle_id, amount, currency, description)
  values (
    d.tenant_id,
    d.id,
    p_vehicle,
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

-- ---------------------------------------------------------------------------
-- 4. FONCTION (tableau de bord du patron)
-- ---------------------------------------------------------------------------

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
-- 5. DROITS SUR LES NOUVELLES FONCTIONS
-- ---------------------------------------------------------------------------

grant execute on function public.depositor_add_withdrawal(uuid, numeric, text, text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. TEMPS RÉEL (le tableau de bord se met à jour tout seul)
-- ---------------------------------------------------------------------------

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

-- Force le rechargement du cache de l'API PostgREST (sinon la table peut
-- rester introuvable quelques minutes après sa création).
notify pgrst, 'reload schema';
