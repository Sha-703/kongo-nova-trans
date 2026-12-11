-- Sécurité — 01 : activer pgcrypto (hachage des codes d'accès).
create extension if not exists pgcrypto with schema extensions;
