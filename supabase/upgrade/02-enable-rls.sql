-- ÉTAPE 2/10 — Activer la sécurité (RLS) sur la table des sorties.
alter table public.withdrawals enable row level security;
