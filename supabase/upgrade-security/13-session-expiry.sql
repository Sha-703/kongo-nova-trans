-- Sécurité — 13 : sessions dépositaire limitées à 7 jours (au lieu de 30).
alter table public.depositor_sessions
  alter column expires_at set default (now() + interval '7 days');
