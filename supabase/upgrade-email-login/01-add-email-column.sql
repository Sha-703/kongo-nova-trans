-- Connexion par email — 01 : colonne email sur les dépositaires (facultative pour compatibilité).
alter table public.depositors add column if not exists email text;
