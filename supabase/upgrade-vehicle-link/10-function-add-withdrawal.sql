-- 10 : la sortie du dépositaire est automatiquement liée à sa voiture attribuée.
create or replace function public.depositor_add_withdrawal(
  p_session     uuid,
  p_amount      numeric,
  p_currency    text,
  p_description text,
  p_vehicle     uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.depositors;
  v_amount numeric;
  v_description text;
  v_vehicle uuid;
  v_row public.withdrawals;
begin
  d := public.depositor_from_session(p_session);

  v_amount := round(coalesce(p_amount, 0)::numeric, 2);
  if v_amount <= 0 or v_amount > 1000000000000 then
    raise exception 'Montant invalide.' using errcode = 'P0001';
  end if;

  if p_currency not in ('USD', 'FC') then
    raise exception 'Devise invalide.' using errcode = 'P0001';
  end if;

  v_description := nullif(btrim(coalesce(p_description, '')), '');
  if v_description is null then
    raise exception 'La description de la sortie est obligatoire.' using errcode = 'P0001';
  end if;

  v_vehicle := coalesce(d.vehicle_id, p_vehicle);

  if v_vehicle is not null and not exists (
    select 1 from public.vehicles
    where id = v_vehicle and tenant_id = d.tenant_id
  ) then
    raise exception 'Véhicule inconnu.' using errcode = 'P0001';
  end if;

  insert into public.withdrawals (tenant_id, depositor_id, vehicle_id, amount, currency, description)
  values (
    d.tenant_id,
    d.id,
    v_vehicle,
    v_amount,
    p_currency,
    v_description
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'kind', 'withdrawal',
    'amount', v_row.amount,
    'currency', v_row.currency,
    'description', v_row.description,
    'vehicle_id', v_row.vehicle_id,
    'created_at', v_row.created_at
  );
end;
$$;
