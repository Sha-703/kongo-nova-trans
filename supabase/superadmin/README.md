# Console superadmin — installation

La console est accessible depuis la page de connexion avec **Ctrl + Espace**, ou
directement par l’adresse `#/superadmin`.

Elle est protégée par la table `public.platform_admins` : même si quelqu’un connaît
l’adresse, il ne verra rien sans un compte autorisé.

## 1. Exécuter les scripts dans l’ordre

Dans **Supabase → SQL Editor**, exécute **un fichier à la fois** (l’éditeur n’exécute
que l’instruction au curseur) :

| Ordre | Fichier | Rôle |
| --- | --- | --- |
| 1 | `01-create-table.sql` | crée `platform_admins` |
| 2 | `02-enable-rls.sql` | active la RLS |
| 3 | `03-revoke-direct.sql` | interdit l’accès direct via l’API |
| 4 | `04-function-is-admin.sql` | `platform_is_admin()` |
| 5 | `05-function-overview.sql` | `platform_overview()` |
| 6 | `06-function-detail.sql` | `platform_tenant_detail(uuid)` |
| 7 | `07-grant-execute.sql` | verrouille / autorise les RPC |
| 8 | `08-add-first-admin.sql` | ajoute **ton** compte comme superadmin |
| 9 | `09-reload-cache.sql` | recharge le cache PostgREST |

## 2. Désigner le superadmin

Avant d’exécuter `08-add-first-admin.sql`, remplace :

```sql
where email = 'REMPLACER_PAR_VOTRE_EMAIL'
```

par l’adresse email du compte **déjà inscrit** dans l’application. Le script insère
l’utilisateur correspondant dans `platform_admins`.

> Pour ajouter un autre superadmin plus tard, réexécute le même script avec une autre
> adresse email.

## 3. Se connecter

1. Va sur la page de connexion normale.
2. Appuie sur **Ctrl + Espace** (ou ouvre `#/superadmin`).
3. Connecte-toi avec l’email autorisé.
4. La console affiche tous les garages, les totaux de la plateforme et le détail de
   chaque garage.

## Dépannage

| Message | Cause |
| --- | --- |
| `Could not find the function public.platform_is_admin` | Les scripts 04 à 07 n’ont pas été exécutés. |
| `Accès refusé` | Le compte connecté n’est pas dans `platform_admins` (script 08). |
| `Accès réservé au super-administrateur` | Même cause : compte non autorisé. |
| Ctrl + Espace ne fait rien | Être sur `#/login` ou `#/signup`, ou ouvrir `#/superadmin`. |
