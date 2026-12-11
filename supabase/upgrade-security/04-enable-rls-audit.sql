-- Sécurité — 04 : activer la RLS sur le journal (aucune politique = aucun accès direct).
alter table public.audit_log enable row level security;
