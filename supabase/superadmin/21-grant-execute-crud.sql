-- Superadmin - 21 : verrouiller puis autoriser les fonctions CRUD.
-- Un seul bloc DO = une seule instruction pour l'éditeur SQL Supabase.
do $$
begin
  execute 'revoke all on function public.platform_save_tenant(uuid, text, text, text) from public';
  execute 'revoke all on function public.platform_delete_tenant(uuid) from public';
  execute 'revoke all on function public.platform_save_depositor(uuid, uuid, text, text, text, boolean, uuid) from public';
  execute 'revoke all on function public.platform_delete_depositor(uuid) from public';
  execute 'revoke all on function public.platform_save_vehicle(uuid, uuid, text, text, text, numeric) from public';
  execute 'revoke all on function public.platform_delete_vehicle(uuid) from public';
  execute 'revoke all on function public.platform_delete_movement(text, uuid) from public';
  execute 'revoke all on function public.platform_users() from public';
  execute 'revoke all on function public.platform_admin_list() from public';
  execute 'revoke all on function public.platform_add_admin(text) from public';
  execute 'revoke all on function public.platform_remove_admin(uuid) from public';

  execute 'grant execute on function public.platform_save_tenant(uuid, text, text, text) to authenticated';
  execute 'grant execute on function public.platform_delete_tenant(uuid) to authenticated';
  execute 'grant execute on function public.platform_save_depositor(uuid, uuid, text, text, text, boolean, uuid) to authenticated';
  execute 'grant execute on function public.platform_delete_depositor(uuid) to authenticated';
  execute 'grant execute on function public.platform_save_vehicle(uuid, uuid, text, text, text, numeric) to authenticated';
  execute 'grant execute on function public.platform_delete_vehicle(uuid) to authenticated';
  execute 'grant execute on function public.platform_delete_movement(text, uuid) to authenticated';
  execute 'grant execute on function public.platform_users() to authenticated';
  execute 'grant execute on function public.platform_admin_list() to authenticated';
  execute 'grant execute on function public.platform_add_admin(text) to authenticated';
  execute 'grant execute on function public.platform_remove_admin(uuid) to authenticated';
end $$;
