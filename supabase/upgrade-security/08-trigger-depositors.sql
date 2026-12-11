-- Sécurité — 08 : journaliser la création / modification / suppression d'un dépositaire.
create or replace trigger depositors_audit
  after insert or update or delete on public.depositors
  for each row execute function public.audit_row_change();
