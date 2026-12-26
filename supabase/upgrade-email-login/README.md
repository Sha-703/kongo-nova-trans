# Connexion dépositaire par email + code (sans UUID à recopier)

À exécuter **une fois**, dans l'ordre, dans **Supabase → SQL Editor**.
Chaque fichier contient **une seule instruction** : placer le curseur dans le fichier puis **Run**.

## Ce que ça change
- Ajoute une colonne `email` sur `public.depositors` (unique, insensible à la casse).
- Nouvelle RPC `depositor_login_email(p_email text, p_code text)` : vérifie l'email **et** le code haché (bcrypt), anti-brute-force 8 essais → blocage 5 min, crée une session dépositaire 7 jours et renvoie `{ session, token, depositor, tenant }`.
- `create_depositor` et `update_depositor` acceptent `p_email` (paramètre optionnel en fin de signature → compatibilité avec les anciens appels).
- L'ancien flux `#/join/<TOKEN>` + code reste **fonctionnel** : aucune coupure pour les dépositaires existants.

## Ordre d'exécution

| Fichier | Effet |
| --- | --- |
| `01` | colonne `email` |
| `02` | index unique sur `lower(btrim(email))` |
| `03` | RPC `depositor_login_email` |
| `04` | droit d'exécution `anon, authenticated` |
| `05` | `create_depositor` avec `p_email` |
| `06` | `update_depositor` avec `p_email` |
| `07` | recharge du cache PostgREST |

## Après la migration
1. Dans l'application patron : **modifier** chaque dépositaire existant pour lui renseigner son adresse email (ou en créer un nouveau).
2. Lors de la création, le patron transmet **lien + email + code** ; le dépositaire saisit **son email et son code** sur `#/depositaire`.
3. La console superadmin conserve ses fonctions : elle ne modifie pas l'email d'un dépositaire existant.
