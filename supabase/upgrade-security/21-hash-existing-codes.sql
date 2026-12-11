-- Sécurité — 21 : hacher les codes d'accès encore stockés en clair.
-- À exécuter APRÈS le fichier 14 (l'ancien format reste accepté entre-temps).
update public.depositors
   set access_code = extensions.crypt(access_code, extensions.gen_salt('bf'))
 where access_code !~ '^\$2[aby]\$';
