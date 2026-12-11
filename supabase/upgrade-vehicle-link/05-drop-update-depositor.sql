-- 05 : supprime l'ancienne signature de update_depositor avant de la remplacer.
drop function if exists public.update_depositor(uuid, text, text, text, boolean);
