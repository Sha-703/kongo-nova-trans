-- Superadmin - 16 : supprimer un mouvement (dépôt ou sortie).
-- p_type : 'deposit' ou 'withdrawal'.
create or replace function public.platform_delete_movement(p_type text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_id   uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  if v_type = 'deposit' then
    delete from public.deposits where id = p_id returning id into v_id;
  elsif v_type = 'withdrawal' then
    delete from public.withdrawals where id = p_id returning id into v_id;
  else
    raise exception 'Type de mouvement invalide.' using errcode = 'P0001';
  end if;

  if v_id is null then
    raise exception 'Mouvement introuvable.' using errcode = 'P0001';
  end if;
end;
$$;
