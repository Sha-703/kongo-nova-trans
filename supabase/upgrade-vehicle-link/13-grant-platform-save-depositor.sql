-- 13 : autorise l'appel de la nouvelle signature superadmin.
grant execute on function public.platform_save_depositor(uuid, uuid, text, text, text, boolean, uuid) to authenticated;
