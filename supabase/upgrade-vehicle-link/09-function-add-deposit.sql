-- 09 : le dépôt du dépositaire est automatiquement lié à sa voiture attribuée.
create or replace function public.depositor_add_deposit(
  p_session  uuid,
  p_amount   numeric,
  p_currency text,
  p_vehicle  uuid default null,
  p_note     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_amount numeric;
  v_vehicle uuid;
  v_row public.deposits;
begin
  d := public.depositor_from_session(p_session);

  v_amount := round(coalesce(p_amount, 0)::numeric, 2);
  if v_amount <= 0 or v_amount > 1000000000000 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;

  if p_currency not in ('USD', 'FC') then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;

  v_vehicle := coalesce(d.vehicle_id, p_vehicle);

  if v_vehicle is not null and not exists (
    select 1 from public.vehicles
    where id = v_vehicle and tenant_id = d.tenant_id
  ) then
    raise exception 'Véhicule inconnu.' using errcode = 'P0001';
  end if;

  insert into public.deposits (tenant_id, depositor_id, vehicle_id, amount, currency, note)
  values (
    d.tenant_id,
    d.id,
    v_vehicle,
    v_amount,
    p_currency,
    nullif(btrim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'amount', v_row.amount,
    'currency', v_row.currency,
    'note', v_row.note,
    'vehicle_id', v_row.vehicle_id,
    'created_at', v_row.created_at
  );
end;
$$;
