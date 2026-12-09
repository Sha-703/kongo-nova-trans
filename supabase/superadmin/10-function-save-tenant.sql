-- Superadmin - 10 : créer ou modifier un garage.
-- p_id = null  -> création (l'email du propriétaire doit correspondre à un compte existant).
-- p_id fourni -> modification du nom, de la devise et éventuellement du propriétaire.
create or replace function public.platform_save_tenant(
  p_id uuid default null,
  p_name text default null,
  p_currency text default 'USD',
  p_owner_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_cur   text := upper(btrim(coalesce(p_currency, 'USD')));
  v_email text := lower(btrim(coalesce(p_owner_email, '')));
  v_owner uuid;
  v_id    uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if v_name = '' then
    raise exception 'Le nom du garage est obligatoire.' using errcode = 'P0001';
  end if;

  if v_cur not in ('USD', 'FC') then
    raise exception 'Devise invalide (USD ou FC).' using errcode = 'P0001';
  end if;

  if p_id is null then
    if v_email = '' then
      raise exception 'L''email du propriétaire est obligatoire.' using errcode = 'P0001';
    end if;

    select id into v_owner from auth.users where lower(email) = v_email;
    if v_owner is null then
      raise exception 'Aucun compte ne correspond à cet email. Créez d''abord le compte du patron.' using errcode = 'P0001';
    end if;

    if exists (select 1 from public.tenants where owner_id = v_owner) then
      raise exception 'Ce compte patron possède déjà un garage.' using errcode = 'P0001';
    end if;

    insert into public.tenants (owner_id, name, default_currency)
    values (v_owner, v_name, v_cur)
    returning id into v_id;
  else
    update public.tenants
       set name = v_name,
           default_currency = v_cur
     where id = p_id
     returning id into v_id;

    if v_id is null then
      raise exception 'Garage introuvable.' using errcode = 'P0001';
    end if;

    if v_email <> '' then
      select id into v_owner from auth.users where lower(email) = v_email;
      if v_owner is null then
        raise exception 'Aucun compte ne correspond à cet email.' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.tenants where owner_id = v_owner and id <> v_id) then
        raise exception 'Ce compte patron possède déjà un autre garage.' using errcode = 'P0001';
      end if;
      update public.tenants set owner_id = v_owner where id = v_id;
    end if;
  end if;

  return v_id;
end;
$$;
