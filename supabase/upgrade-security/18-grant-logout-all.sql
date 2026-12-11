-- Sécurité — 18 : autoriser la déconnexion globale (dépositaire sans compte).
grant execute on function public.depositor_logout_all(uuid) to anon, authenticated;
