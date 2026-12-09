-- Superadmin — 03 : interdire l'accès direct à la table via l'API.
revoke all on public.platform_admins from anon, authenticated;
