-- Sécurité — 17 : fermer toutes les sessions d'un dépositaire (tous ses appareils).
create or replace function public.depositor_logout_all(p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
begin
  d := public.depositor_from_session(p_session);
  delete from public.depositor_sessions where depositor_id = d.id;
end;
$$;
