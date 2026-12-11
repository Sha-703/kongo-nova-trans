-- 14 : le détail d'un garage renvoie la voiture de chaque dépositaire.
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
        'id', d.id,
        'name', d.name,
        'phone', d.phone,
        'active', d.active,
        'vehicle_id', d.vehicle_id,
        'vehicle_plate', dv.plate,
        'created_at', d.created_at
      ) order by d.name)
      from public.depositors d
      left join public.vehicles dv on dv.id = d.vehicle_id
      where d.tenant_id = t.id
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id,
        'plate', v.plate,
        'model', v.model,
        'status', v.status,
        'daily_rate', v.daily_rate,
        'depositor_id', dd.id,
        'depositor_name', dd.name
      ) order by v.plate)
      from public.vehicles v
      left join public.depositors dd on dd.vehicle_id = v.id and dd.tenant_id = v.tenant_id
      where v.tenant_id = t.id
    ), '[]'::jsonb),
    'movements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'type', type, 'amount', amount, 'currency', currency, 'at', at, 'label', label
      ) order by at desc)
      from (
        select id, 'deposit' as type, amount, currency, created_at as at, coalesce(note, '') as label
        from public.deposits where tenant_id = t.id
        union all
        select id, 'withdrawal', amount, currency, created_at, description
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
