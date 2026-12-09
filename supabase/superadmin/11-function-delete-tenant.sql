-- Superadmin - 11 : supprimer un garage et toutes ses données.
-- La suppression est en cascade : dépositaires, véhicules, dépôts, sorties, sessions.
create or replace function public.platform_delete_tenant(p_tenant uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  delete from public.tenants where id = p_tenant returning id into v_id;

  if v_id is null then
    raise exception 'Garage introuvable.' using errcode = 'P0001';
  end if;
end;
$$;
