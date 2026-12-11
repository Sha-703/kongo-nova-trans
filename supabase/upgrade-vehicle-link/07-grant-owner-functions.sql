-- 07 : autorise le patron à appeler les nouvelles signatures.
grant execute on function public.create_depositor(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.update_depositor(uuid, text, text, text, boolean, uuid) to authenticated;
