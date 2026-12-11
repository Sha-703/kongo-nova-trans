-- Sécurité — 10 : journaliser chaque dépôt enregistré.
create or replace trigger deposits_audit
  after insert on public.deposits
  for each row execute function public.audit_row_change();
