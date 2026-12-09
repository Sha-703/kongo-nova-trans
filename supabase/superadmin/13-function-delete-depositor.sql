-- Superadmin - 13 : supprimer un dépositaire (ses mouvements restent, sans lien).
create or replace function public.platform_delete_depositor(p_depositor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.platform_is_admin() then
    raise exception 'Accès réservé au super-administrateur.' using errcode = 'P0001';
  end if;

  delete from public.depositors where id = p_depositor returning id into v_id;

  if v_id is null then
    raise exception 'Dépositaire introuvable.' using errcode = 'P0001';
  end if;
end;
$$;
