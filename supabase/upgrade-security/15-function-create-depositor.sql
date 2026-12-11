-- Sécurité — 15 : création d'un dépositaire avec code haché (le code en clair est renvoyé une seule fois).
create or replace function public.create_depositor(
  p_tenant  uuid,
  p_name    text,
  p_phone   text default null,
  p_code    text default null,
  p_vehicle uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_row  public.depositors;
begin
  if not public.owns_tenant(p_tenant) then
    raise exception 'Accès refusé.' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Le nom du dépositaire est obligatoire.' using errcode = 'P0001';
  end if;

  if p_vehicle is not null then
    if not exists (
      select 1 from public.vehicles
      where id = p_vehicle and tenant_id = p_tenant
    ) then
      raise exception 'Véhicule inconnu pour ce garage.' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.depositors
      where tenant_id = p_tenant and vehicle_id = p_vehicle
    ) then
      raise exception 'Ce véhicule est déjà attribué à un autre dépositaire.' using errcode = 'P0001';
    end if;
  end if;

  v_code := nullif(btrim(coalesce(p_code, '')), '');
  if v_code is null then
    v_code := lpad((floor(random() * 100000))::int::text, 5, '0');
  end if;

  if v_code !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
  end if;

  insert into public.depositors (tenant_id, name, phone, access_code, vehicle_id)
  values (
    p_tenant,
    btrim(p_name),
    nullif(btrim(coalesce(p_phone, '')), ''),
    crypt(v_code, gen_salt('bf')),
    p_vehicle
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'phone', v_row.phone,
    'token', v_row.token,
    'access_code', v_code,
    'active', v_row.active,
    'vehicle_id', v_row.vehicle_id,
    'created_at', v_row.created_at
  );
end;
$$;
