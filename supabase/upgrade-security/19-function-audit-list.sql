-- Sécurité — 19 : lecture du journal d'audit d'un garage (réservée à son propriétaire).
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
