-- Sécurité — 09 : journaliser l'ajout / modification / suppression d'un véhicule.
create or replace trigger vehicles_audit
  after insert or update or delete on public.vehicles
  for each row execute function public.audit_row_change();
