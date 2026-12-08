-- ÉTAPE 4/10 — Donner les droits d'accès à la table pour le patron connecté.
grant select, insert, update, delete on public.withdrawals to authenticated;
