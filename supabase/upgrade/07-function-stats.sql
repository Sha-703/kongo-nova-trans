-- ÉTAPE 7/10 — Mettre à jour les statistiques du tableau de bord patron.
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
