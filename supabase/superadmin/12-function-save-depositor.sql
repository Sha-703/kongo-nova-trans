-- Superadmin - 12 : créer ou modifier un dépositaire dans n'importe quel garage.
-- p_id = null  -> création dans le garage p_tenant (code vide = généré).
-- p_id fourni -> modification ; code vide = on garde l'ancien (code haché).
create or replace function public.platform_save_depositor(
  p_id      uuid default null,
  p_tenant  uuid default null,
  p_name    text default null,
  p_phone   text default null,
  p_code    text default null,
  p_active  boolean default true,
  p_vehicle uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.depositors;
  v_code text;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Le nom du dépositaire est obligatoire.' using errcode = 'P0001';
  end if;

  if p_id is null then
    if p_tenant is null or not exists (select 1 from public.tenants where id = p_tenant) then
      raise exception 'Garage introuvable.' using errcode = 'P0001';
    end if;

    if p_vehicle is not null then
      if not exists (
        select 1 from public.vehicles where id = p_vehicle and tenant_id = p_tenant
      ) then
        raise exception 'Véhicule inconnu pour ce garage.' using errcode = 'P0001';
      end if;

      if exists (
        select 1 from public.depositors where tenant_id = p_tenant and vehicle_id = p_vehicle
      ) then
        raise exception 'Ce véhicule est déjà attribué à un autre dépositaire.' using errcode = 'P0001';
      end if;
    end if;

    v_code := nullif(btrim(coalesce(p_code, '')), '');
    if v_code is null then
      v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    end if;
    if v_code !~ '^[0-9]{4,6}$' then
      raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
    end if;

    insert into public.depositors (tenant_id, name, phone, access_code, active, vehicle_id)
    values (
      p_tenant,
      btrim(p_name),
      nullif(btrim(coalesce(p_phone, '')), ''),
      crypt(v_code, gen_salt('bf')),
      coalesce(p_active, true),
      p_vehicle
    )
    returning * into d;
  else
    select * into d from public.depositors where id = p_id;
    if d.id is null then
      raise exception 'Dépositaire introuvable.' using errcode = 'P0001';
    end if;

    if p_vehicle is not null then
      if not exists (
        select 1 from public.vehicles where id = p_vehicle and tenant_id = d.tenant_id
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
    -- Un ancien client peut renvoyer le code haché : on l'ignore.
    if v_code is not null and v_code ~ '^\$2[aby]\$' then
      v_code := null;
    end if;
    if v_code is not null and v_code !~ '^[0-9]{4,6}$' then
      raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
    end if;

    update public.depositors
       set name        = btrim(p_name),
           phone       = nullif(btrim(coalesce(p_phone, '')), ''),
           access_code = case when v_code is null then access_code
                              else crypt(v_code, gen_salt('bf')) end,
           active      = coalesce(p_active, active),
           vehicle_id  = p_vehicle,
           failed_attempts = 0,
           locked_until = null
     where id = d.id
     returning * into d;

    if v_code is not null or d.active = false then
      delete from public.depositor_sessions where depositor_id = d.id;
    end if;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'tenant_id', d.tenant_id,
    'name', d.name,
    'phone', d.phone,
    'token', d.token,
    'access_code', v_code,
    'active', d.active,
    'vehicle_id', d.vehicle_id,
    'created_at', d.created_at
  );
end;
$$;
