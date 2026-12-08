-- ÉTAPE 1/10 — Créer la table des sorties.
-- Colle UNIQUEMENT ce fichier dans une nouvelle requête, puis Run.
create table if not exists public.withdrawals (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  depositor_id uuid references public.depositors (id) on delete set null,
  vehicle_id   uuid references public.vehicles (id) on delete set null,
  amount       numeric(14, 2) not null check (amount > 0),
  currency     text not null check (currency in ('USD', 'FC')),
  description  text not null,
  created_at   timestamptz not null default now()
);
