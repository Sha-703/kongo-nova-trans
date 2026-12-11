-- Sécurité — 14 : connexion dépositaire avec code haché.
-- L'ancien code en clair reste accepté tant que le fichier 21 n'a pas été exécuté.
create or replace function public.depositor_login(p_token uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  d public.depositors;
  v_session uuid;
  t public.tenants;
  v_code text;
  v_ok boolean;
begin
  select * into d from public.depositors where token = p_token;

  if d.id is null then
    raise exception 'Lien invalide. Demandez un nouveau lien au propriétaire.' using errcode = 'P0001';
  end if;

  if not d.active then
    raise exception 'Ce compte est désactivé. Contactez le propriétaire.' using errcode = 'P0001';
  end if;

  if d.locked_until is not null and d.locked_until > now() then
    raise exception 'Trop de tentatives. Réessayez dans quelques minutes.' using errcode = 'P0001';
  end if;

  v_code := btrim(coalesce(p_code, ''));
  if d.access_code ~ '^\$2[aby]\$' then
    v_ok := coalesce(d.access_code = crypt(v_code, d.access_code), false);
  else
    v_ok := d.access_code = v_code;
  end if;

  if not v_ok then
    if d.failed_attempts + 1 >= 8 then
      update public.depositors
         set failed_attempts = 0,
             locked_until = now() + interval '5 minutes'
       where id = d.id;
    else
      update public.depositors
         set failed_attempts = failed_attempts + 1
       where id = d.id;
    end if;
    raise exception 'Code incorrect.' using errcode = 'P0001';
  end if;

  update public.depositors
     set failed_attempts = 0, locked_until = null
   where id = d.id;

  insert into public.depositor_sessions (depositor_id)
  values (d.id)
  returning token into v_session;

  select * into t from public.tenants where id = d.tenant_id;

  return jsonb_build_object(
    'session', v_session,
    'depositor', jsonb_build_object('id', d.id, 'name', d.name),
    'tenant', jsonb_build_object('name', t.name, 'default_currency', t.default_currency)
  );
end;
$$;
