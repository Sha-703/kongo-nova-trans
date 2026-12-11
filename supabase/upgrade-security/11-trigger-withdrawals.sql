-- Sécurité — 11 : journaliser chaque sortie enregistrée.
create or replace trigger withdrawals_audit
  after insert on public.withdrawals
  for each row execute function public.audit_row_change();
