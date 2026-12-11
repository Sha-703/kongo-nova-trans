-- Sécurité — 05 : interdire l'accès direct au journal via l'API (lecture par RPC uniquement).
revoke all on public.audit_log from anon, authenticated;
