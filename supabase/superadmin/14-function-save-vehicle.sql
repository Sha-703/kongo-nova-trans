-- Superadmin - 14 : créer ou modifier un véhicule d'un garage.
create or replace function public.platform_save_vehicle(
  p_id         uuid default null,
  p_tenant     uuid default null,
  p_plate      text default null,
  p_model      text default null,
  p_status     text default 'available',
  p_daily_rate numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plate  text := upper(btrim(coalesce(p_plate, '')));
  v_status text := lower(btrim(coalesce(p_status, 'available')));
  v_id     uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if v_plate = '' then
    raise exception 'La plaque est obligatoire.' using errcode = 'P0001';
  end if;

  if v_status not in ('available', 'rented', 'maintenance') then
    raise exception 'Statut de véhicule invalide.' using errcode = 'P0001';
  end if;

  if coalesce(p_daily_rate, 0) < 0 then
    raise exception 'Le tarif ne peut pas être négatif.' using errcode = 'P0001';
  end if;

  if p_id is null then
    if p_tenant is null or not exists (select 1 from public.tenants where id = p_tenant) then
      raise exception 'Garage introuvable.' using errcode = 'P0001';
    end if;

    insert into public.vehicles (tenant_id, plate, model, status, daily_rate)
    values (
      p_tenant,
      v_plate,
      nullif(btrim(coalesce(p_model, '')), ''),
      v_status,
      coalesce(p_daily_rate, 0)
    )
    returning id into v_id;
  else
    update public.vehicles
       set plate      = v_plate,
           model      = nullif(btrim(coalesce(p_model, '')), ''),
           status     = v_status,
           daily_rate = coalesce(p_daily_rate, 0)
     where id = p_id
     returning id into v_id;

    if v_id is null then
      raise exception 'Véhicule introuvable.' using errcode = 'P0001';
    end if;
  end if;

  return v_id;
end;
$$;
