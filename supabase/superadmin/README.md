# Console superadmin — installation

La console est accessible depuis `#/login` avec **Ctrl + Espace**, ou
directement par l’adresse `#/superadmin`. (Depuis la page principale / `#/depositaire`,
**Ctrl + Espace** ouvre `#/login`.)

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
| 10 | `10-function-save-tenant.sql` | créer / modifier un garage |
| 11 | `11-function-delete-tenant.sql` | supprimer un garage |
| 12 | `12-function-save-depositor.sql` | créer / modifier un dépositaire |
| 13 | `13-function-delete-depositor.sql` | supprimer un dépositaire |
| 14 | `14-function-save-vehicle.sql` | créer / modifier un véhicule |
| 15 | `15-function-delete-vehicle.sql` | supprimer un véhicule |
| 16 | `16-function-delete-movement.sql` | supprimer un dépôt ou une sortie |
| 17 | `17-function-list-users.sql` | lister les comptes patron |
| 18 | `18-function-admin-list.sql` | lister les superadmins |
| 19 | `19-function-admin-add.sql` | ajouter un superadmin |
| 20 | `20-function-admin-remove.sql` | retirer un superadmin |
| 21 | `21-grant-execute-crud.sql` | verrouille / autorise les RPC CRUD |

> Si la console était déjà installée avant l’ajout du CRUD, exécute simplement les
> fichiers **06** (nouvelle version, pour les identifiants de mouvements) puis
> **10 à 21**. Les autres n’ont pas besoin d’être relancés.
>
> Après le fichier **21**, réexécute **`09-reload-cache.sql`** pour que l’API voie
> immédiatement toutes les nouvelles fonctions.
>
> **Lien voiture ↔ dépositaire** : le fichier `12-function-save-depositor.sql` accepte
> maintenant `p_vehicle`. Pour l’activer sur une base existante, exécute aussi les
> scripts `11` à `15` de [`../upgrade-vehicle-link/`](../upgrade-vehicle-link/) puis
> `09-reload-cache.sql`.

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

1. Va sur `#/login` (depuis la page principale, **Ctrl + Espace** ou 5 clics sur « Kongo Nova Trans »).
2. Appuie sur **Ctrl + Espace** (ou ouvre `#/superadmin`).
3. Connecte-toi avec l’email autorisé.
4. La console affiche tous les garages, les totaux de la plateforme et le détail de
   chaque garage.
5. **Tout est modifiable** : créer / modifier / supprimer un garage, ajouter / modifier /
   supprimer un dépositaire ou un véhicule, supprimer un dépôt ou une sortie, et gérer
   la liste des superadmins (bouton **Admins**).

> La création d’un garage exige un **compte patron déjà inscrit** (le propriétaire).
> Le mot de passe reste géré par Supabase : la console ne le voit ni ne le modifie.

## Dépannage

| Message | Cause |
| --- | --- |
| `Could not find the function public.platform_is_admin` | Les scripts 04 à 07 n’ont pas été exécutés. |
| `Accès refusé` | Le compte connecté n’est pas dans `platform_admins` (script 08). |
| `Accès réservé au super-administrateur` | Même cause : compte non autorisé. |
| Ctrl + Espace n'ouvre pas la console | Être sur `#/login` ou `#/signup` (depuis `/` ou `#/depositaire`, il ouvre `#/login`), ou ouvrir `#/superadmin`. |
