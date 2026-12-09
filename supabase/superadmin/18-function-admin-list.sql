-- Superadmin - 18 : liste des administrateurs de la plateforme.
create or replace function public.platform_admin_list()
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

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', a.user_id,
           'email', coalesce(u.email, a.email),
           'created_at', a.created_at,
           'is_me', a.user_id = auth.uid()
         ) order by a.created_at), '[]'::jsonb)
    into v
  from public.platform_admins a
  left join auth.users u on u.id = a.user_id;

  return v;
end;
$$;
