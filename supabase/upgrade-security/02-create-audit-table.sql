-- Sécurité — 02 : table du journal d'audit.
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  tenant_id  uuid references public.tenants (id) on delete set null,
  actor      text not null default 'system',
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  summary    text,
  created_at timestamptz not null default now()
);
