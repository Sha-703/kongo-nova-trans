-- Sécurité — 06 : fonction de trigger qui écrit une ligne de journal à chaque changement.
-- Ne journalise jamais les codes d'accès ni les jetons de session.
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
