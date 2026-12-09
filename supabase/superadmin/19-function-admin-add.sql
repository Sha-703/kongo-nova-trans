-- Superadmin - 19 : ajouter un administrateur de la plateforme par email.
-- Le compte doit déjà exister (inscription normale dans l'application).
create or replace function public.platform_add_admin(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if v_email = '' then
    raise exception 'L''email est obligatoire.' using errcode = 'P0001';
  end if;

  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is null then
    raise exception 'Aucun compte ne correspond à cet email.' using errcode = 'P0001';
  end if;

  insert into public.platform_admins (user_id, email)
  values (v_user, v_email)
  on conflict (user_id) do update set email = excluded.email;

  return jsonb_build_object('user_id', v_user, 'email', v_email);
end;
$$;
