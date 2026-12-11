# Durcissement sécurité — installation

Ces scripts renforcent la sécurité de l'application. Ils s'exécutent **une seule
fois**, dans l'ordre, dans **Supabase → SQL Editor**. Chaque fichier ne contient
qu'**une seule instruction** : place le curseur dans le fichier, puis **Run**.

## Ce que ça change

| Fichier | Effet |
| --- | --- |
| `01` | active `pgcrypto` (hachage des codes) |
| `02`–`05` | crée la table `audit_log` (journal d'audit), RLS, accès direct interdit |
| `06`–`12` | triggers : chaque dépôt, sortie, connexion, dépositaire, véhicule et garage est journalisé |
| `13` | sessions dépositaire : **7 jours** au lieu de 30 |
| `14` | connexion avec **code haché** (l'ancien code en clair reste accepté) |
| `15`–`16` | création / modification de dépositaire avec code haché |
| `17`–`18` | RPC `depositor_logout_all` : « déconnecter tous les appareils » |
| `19`–`20` | RPC `tenant_audit_log` : lecture du journal par le patron |
| `21` | hache les codes déjà enregistrés en clair |
| `22` | met à jour `platform_save_depositor` (si la console superadmin est installée) |
| `23` | recharge le cache PostgREST |

> **Ordre important :** exécute `14` à `16` **avant** `21`. Entre-temps, la
> connexion accepte encore les anciens codes en clair : il n'y a pas de coupure.

## Après l'installation

- Ouvre l'application et recharge **deux fois** (service worker).
- Le code d'accès d'un dépositaire n'est **plus réaffichable** : il est affiché
  une seule fois à la création ou lors d'un **nouveau code**. En cas d'oubli,
  utilise le bouton **Nouveau code** de sa carte (les sessions en cours sont fermées).
- Le journal d'activité apparaît dans **Réglages → Journal d'activité**.

## Notes

- Le journal ne stocke **jamais** les codes d'accès ni les jetons de session.
- Un trigger ne peut pas bloquer une écriture métier : en cas d'erreur, le
  journal est simplement ignoré.
- Si tu supprimes un garage, ses lignes de journal perdent seulement leur
  référence (`on delete set null`) : elles ne sont plus affichées dans l'app.
