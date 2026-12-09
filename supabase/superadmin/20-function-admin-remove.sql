-- Superadmin - 20 : retirer les droits d'un administrateur (pas soi-même).
create or replace function public.platform_remove_admin(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if p_user = auth.uid() then
    raise exception 'Vous ne pouvez pas retirer vos propres droits.' using errcode = 'P0001';
  end if;

  delete from public.platform_admins where user_id = p_user;
end;
$$;
