-- Connexion par email — 06 : modification d'un dépositaire avec email (vide = on conserve).
create or replace function public.update_depositor(
  p_depositor uuid,
  p_name      text,
  p_phone     text,
  p_code      text,
  p_active    boolean,
  p_vehicle   uuid default null,
  p_email     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.depositors;
  v_new text;
  v_email text;
  v_old_email text;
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

  v_new := nullif(btrim(coalesce(p_code, '')), '');

  -- Un ancien client peut renvoyer le code haché : on l'ignore (on garde l'existant).
  if v_new is not null and v_new ~ '^\$2[aby]\$' then
    v_new := null;
  end if;

  if v_new is not null and v_new !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
  end if;

  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Adresse email invalide.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.depositors where id <> d.id and lower(btrim(email)) = v_email) then
      raise exception 'Cette adresse email est déjà utilisée par un autre dépositaire.' using errcode = 'P0001';
    end if;
  end if;

  v_old_email := d.email;

  update public.depositors
     set name        = btrim(p_name),
         phone       = nullif(btrim(coalesce(p_phone, '')), ''),
         email       = case when v_email is null then email else v_email end,
         access_code = case when v_new is null then access_code
                            else crypt(v_new, gen_salt('bf')) end,
         active      = coalesce(p_active, active),
         vehicle_id  = p_vehicle,
         failed_attempts = 0,
         locked_until = null
   where id = d.id
   returning * into d;

  -- Nouveau code, nouvel email ou compte désactivé : on coupe toutes les sessions.
  if v_new is not null or (v_email is not null and v_email <> v_old_email) or d.active = false then
    delete from public.depositor_sessions where depositor_id = d.id;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'phone', d.phone,
    'email', d.email,
    'token', d.token,
    'access_code', v_new,
    'active', d.active,
    'vehicle_id', d.vehicle_id,
    'created_at', d.created_at
  );
end;
$$;
