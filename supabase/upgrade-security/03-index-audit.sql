-- Sécurité — 03 : index du journal (lecture par garage, du plus récent au plus ancien).
create index if not exists audit_log_tenant_created_idx
  on public.audit_log (tenant_id, created_at desc);
