-- Sécurité — 07 : journaliser la création / modification / suppression d'un garage.
create or replace trigger tenants_audit
  after insert or update or delete on public.tenants
  for each row execute function public.audit_row_change();
