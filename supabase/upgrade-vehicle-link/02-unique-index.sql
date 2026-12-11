-- 02 : une voiture ne peut être attribuée qu'à un seul dépositaire par garage.
create unique index if not exists depositors_vehicle_unique
  on public.depositors (tenant_id, vehicle_id)
  where vehicle_id is not null;
