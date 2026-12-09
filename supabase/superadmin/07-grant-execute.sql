-- Superadmin — 07 : verrouiller puis autoriser l'appel des fonctions.
-- Un seul bloc DO = une seule instruction pour l'éditeur SQL Supabase.
do $$
begin
  execute 'revoke all on function public.platform_is_admin() from public';
  execute 'revoke all on function public.platform_overview() from public';
  execute 'revoke all on function public.platform_tenant_detail(uuid) from public';
  execute 'grant execute on function public.platform_is_admin(), public.platform_overview(), public.platform_tenant_detail(uuid) to authenticated';
end $$;
