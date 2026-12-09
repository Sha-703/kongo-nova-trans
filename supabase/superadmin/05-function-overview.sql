-- Superadmin — 05 : vue d'ensemble de la plateforme (tous les garages).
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
