-- Connexion par email — 04 : la connexion dépositaire est accessible sans compte.
grant execute on function public.depositor_login_email(text, text) to anon, authenticated;
