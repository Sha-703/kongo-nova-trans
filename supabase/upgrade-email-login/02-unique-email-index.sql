-- Connexion par email — 02 : un email ne peut identifier qu'un seul dépositaire.
create unique index if not exists depositors_email_unique
  on public.depositors (lower(btrim(email)))
  where email is not null;
