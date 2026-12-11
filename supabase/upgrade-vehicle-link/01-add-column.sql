-- 01 : ajoute la voiture attribuée au dépositaire (facultatif).
alter table public.depositors
  add column if not exists vehicle_id uuid references public.vehicles (id) on delete set null;
