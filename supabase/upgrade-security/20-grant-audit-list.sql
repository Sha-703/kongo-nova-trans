-- Sécurité — 20 : autoriser la lecture du journal pour un patron connecté.
grant execute on function public.tenant_audit_log(uuid, integer) to authenticated;
