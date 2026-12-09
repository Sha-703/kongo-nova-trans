-- Superadmin - 15 : supprimer un véhicule (les mouvements restent, sans lien).
create or replace function public.platform_delete_vehicle(p_vehicle uuid)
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

  delete from public.vehicles where id = p_vehicle returning id into v_id;

  if v_id is null then
    raise exception 'Véhicule introuvable.' using errcode = 'P0001';
  end if;
end;
$$;
