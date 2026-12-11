-- 06 : modifie un dépositaire, y compris sa voiture attribuée.
create or replace function public.update_depositor(
  p_depositor uuid,
  p_name      text,
  p_phone     text,
  p_code      text,
  p_active    boolean,
  p_vehicle   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_code text;
  v_old_code text;
begin
  select * into d from public.depositors where id = p_depositor;
  if d.id is null or not public.owns_tenant(d.tenant_id) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Le nom du dépositaire est obligatoire.' using errcode = 'P0001';
  end if;

  if p_vehicle is not null then
    if not exists (
      select 1 from public.vehicles
      where id = p_vehicle and tenant_id = d.tenant_id
    ) then
      raise exception 'Véhicule inconnu pour ce garage.' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.depositors
      where id <> d.id and tenant_id = d.tenant_id and vehicle_id = p_vehicle
    ) then
      raise exception 'Ce véhicule est déjà attribué à un autre dépositaire.' using errcode = 'P0001';
    end if;
  end if;

  v_code := nullif(btrim(coalesce(p_code, '')), '');
  if v_code is null then
    v_code := d.access_code;
  end if;
  if v_code !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
  end if;

  v_old_code := d.access_code;

  update public.depositors
     set name        = btrim(p_name),
         phone       = nullif(btrim(coalesce(p_phone, '')), ''),
         access_code = v_code,
         active      = coalesce(p_active, active),
         vehicle_id  = p_vehicle,
         failed_attempts = 0,
         locked_until = null
   where id = d.id
   returning * into d;

  -- Si le code change ou si le compte est désactivé, on coupe les sessions.
  if v_code is distinct from v_old_code or d.active = false then
    delete from public.depositor_sessions where depositor_id = d.id;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'phone', d.phone,
    'token', d.token,
    'access_code', d.access_code,
    'active', d.active,
    'vehicle_id', d.vehicle_id,
    'created_at', d.created_at
  );
end;
$$;
