-- ÉTAPE 3/10 — Autoriser le patron à gérer ses propres sorties.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'withdrawals'
      and policyname = 'withdrawals_all'
  ) then
    create policy withdrawals_all on public.withdrawals
      for all to authenticated
      using (public.owns_tenant(tenant_id))
      with check (public.owns_tenant(tenant_id));
  end if;
end $$;
