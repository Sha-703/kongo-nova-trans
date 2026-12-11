-- 11 : supprime l'ancienne signature superadmin avant de la remplacer.
drop function if exists public.platform_save_depositor(uuid, uuid, text, text, text, boolean);
