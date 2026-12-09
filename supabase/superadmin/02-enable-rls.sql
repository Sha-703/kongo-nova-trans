-- Superadmin — 02 : activer la RLS (aucune politique = aucun accès direct).
alter table public.platform_admins enable row level security;
