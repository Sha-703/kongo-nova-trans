-- 03 : supprime l'ancienne signature de create_depositor avant de la remplacer.
drop function if exists public.create_depositor(uuid, text, text, text);
