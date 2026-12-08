-- ÉTAPE 8/10 — Autoriser l'appel de la fonction par le dépositaire.
grant execute on function public.depositor_add_withdrawal(uuid, numeric, text, text, uuid) to anon, authenticated;
