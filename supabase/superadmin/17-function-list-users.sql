-- Superadmin - 17 : liste des comptes patron (auth.users) pour rattacher un garage.
-- Aucun mot de passe n'est exposé : uniquement id, email et date de création.
create or replace function public.platform_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(obj order by created_at desc), '[]'::jsonb)
    into v
  from (
    select
      jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'created_at', u.created_at,
        'tenants', (select count(*) from public.tenants t where t.owner_id = u.id)
      ) as obj,
      u.created_at
    from auth.users u
    where u.email is not null
    order by u.created_at desc
    limit 1000
  ) s;

  return v;
end;
$$;
