-- Superadmin - 12 : créer ou modifier un dépositaire dans n'importe quel garage.
-- p_id = null  -> création dans le garage p_tenant (code vide = généré).
-- p_id fourni -> modification ; code vide = on garde l'ancien.
create or replace function public.platform_save_depositor(
  p_id     uuid default null,
  p_tenant uuid default null,
  p_name   text default null,
  p_phone  text default null,
  p_code   text default null,
  p_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_code text;
  v_old  text;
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

    v_code := nullif(btrim(coalesce(p_code, '')), '');
    if v_code is null then
      v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    end if;
    if v_code !~ '^[0-9]{4,6}$' then
      raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
    end if;

    insert into public.depositors (tenant_id, name, phone, access_code, active)
    values (
      p_tenant,
      btrim(p_name),
      nullif(btrim(coalesce(p_phone, '')), ''),
      v_code,
      coalesce(p_active, true)
    )
    returning * into d;
  else
    select * into d from public.depositors where id = p_id;
    if d.id is null then
      raise exception 'Dépositaire introuvable.' using errcode = 'P0001';
    end if;

    v_old := d.access_code;
    v_code := nullif(btrim(coalesce(p_code, '')), '');
    if v_code is null then
      v_code := d.access_code;
    end if;
    if v_code !~ '^[0-9]{4,6}$' then
      raise exception 'Le code doit contenir 4 à 6 chiffres.' using errcode = 'P0001';
    end if;

    update public.depositors
       set name        = btrim(p_name),
           phone       = nullif(btrim(coalesce(p_phone, '')), ''),
           access_code = v_code,
           active      = coalesce(p_active, active),
           failed_attempts = 0,
           locked_until = null
     where id = d.id
     returning * into d;

    if v_code is distinct from v_old or d.active = false then
      delete from public.depositor_sessions where depositor_id = d.id;
    end if;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'tenant_id', d.tenant_id,
    'name', d.name,
    'phone', d.phone,
    'token', d.token,
    'access_code', d.access_code,
    'active', d.active,
    'created_at', d.created_at
  );
end;
$$;
