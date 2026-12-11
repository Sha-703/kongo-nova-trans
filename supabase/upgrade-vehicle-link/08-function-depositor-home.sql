-- 08 : l'espace dépositaire renvoie aussi la voiture attribuée.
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
