-- Superadmin — 08 : désigner le premier superadmin.
-- Remplace REMPLACER_PAR_VOTRE_EMAIL par l'adresse du compte patron à promouvoir.
-- Le compte doit déjà exister (inscription faite dans l'app).
insert into public.platform_admins (user_id, email)
select id, email
from auth.users
where email = 'REMPLACER_PAR_VOTRE_EMAIL'
on conflict (user_id) do nothing;
