-- Sécurité — 12 : journaliser les connexions et déconnexions des dépositaires.
create or replace trigger depositor_sessions_audit
  after insert or delete on public.depositor_sessions
  for each row execute function public.audit_row_change();
