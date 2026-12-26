# Kongo Nova Trans

**Dépôts, sorties & véhicules** — application web (PWA) multi-garage pour suivre les dépôts et les sorties des dépositaires et gérer un parc de véhicules, en **FC** et en **USD**.

- **Patron** : compte email / mot de passe, tableau de bord en temps réel, dépositaires, véhicules, sorties, historique, export CSV.
- **Dépositaire** : aucun compte email. Il ouvre un **lien personnel**, saisit un **code à 4–6 chiffres**, puis enregistre ses dépôts **et ses sorties**.
- **Multi-tenant** : chaque garage est isolé par les règles de sécurité (RLS) de Supabase.
- **Sans build** : HTML / CSS / JavaScript statiques. Aucun Node.js ni Python requis.

---

## 1. Ce dont tu as besoin

| Élément | Rôle | Coût |
| --- | --- | --- |
| **Supabase** | Base de données, authentification, temps réel | Gratuit au départ |
| **Hébergement statique** | Sert les fichiers de l'application (HTTPS) | Gratuit (Netlify, Vercel, Cloudflare Pages, GitHub Pages) |

> **Les données sont stockées chez Supabase, pas dans le navigateur.** Une fois hébergée, l'application reste consultable depuis n'importe quel appareil, à tout moment, tant que le site est en ligne et le projet Supabase actif.

---

## 2. Créer le projet Supabase

1. Va sur [supabase.com](https://supabase.com) → **New project**.
2. Choisis un nom (ex. `kongo-nova-trans`), un mot de passe de base de données, et une région proche (ex. `Europe`).
3. Ouvre **SQL Editor → New query**.
4. Copie **tout** le contenu de [`supabase/schema.sql`](supabase/schema.sql), colle-le, puis clique sur **Run**.
   - Le script crée les tables, les index, les règles RLS, les fonctions (RPC) et active le temps réel.
   - Il peut être relancé sans danger : il ne supprime aucune donnée.
   - **Base déjà installée avant l'ajout des sorties ?** Exécute une seule fois [`supabase/upgrade-sorties.sql`](supabase/upgrade-sorties.sql) : il ajoute la table `withdrawals` et met à jour les fonctions concernées.
   - **Base déjà installée avant le lien voiture ↔ dépositaire ?** Exécute dans l'ordre les scripts de [`supabase/upgrade-vehicle-link/`](supabase/upgrade-vehicle-link/) (`01` à `15`, **une instruction par fichier**).
   - **Base déjà installée avant le durcissement sécurité ?** Exécute dans l'ordre les scripts de [`supabase/upgrade-security/`](supabase/upgrade-security/) (`01` à `23`, **une instruction par fichier**). Ils activent le hachage des codes, le journal d'activité et les sessions de 7 jours.
   - **Connexion dépositaire par email + code ?** Exécute dans l'ordre les scripts de [`supabase/upgrade-email-login/`](supabase/upgrade-email-login/) (`01` à `07`, **une instruction par fichier** ; guide dans son `README.md`). Ils ajoutent l'email unique et la RPC `depositor_login_email`.
5. Va dans **Project Settings → API** et copie :
   - **Project URL** (ex. `https://abcdefgh.supabase.co`)
   - **anon public** key

> ⚠️ N'utilise **jamais** la clé `service_role` dans l'application. La clé `anon public` est faite pour être publique : ce sont les règles RLS qui protègent les données.

### Authentification par email

- **Pour tester tout de suite** : désactive la confirmation d'email dans **Authentication → Sign In / Providers → Email → Confirm email**.
- **Pour garder la confirmation** : renseigne **Authentication → URL Configuration** :
  - **Site URL** : l'adresse finale de ton site (ex. `https://kongo-nova-trans.netlify.app/`)
  - **Redirect URLs** : la même adresse, et `http://localhost:5173/` pour les tests locaux.

---

## 3. Configurer l'application

### Option A — recommandée : configurer une fois pour toutes

Ouvre [`js/config.js`](js/config.js) et remplis :

```js
export const DEFAULT_CONFIG = {
  url: 'https://TON-PROJET.supabase.co',
  anonKey: 'COLLE_ICI_LA_CLE_ANON_PUBLIC'
};
```

Ainsi, **tous les appareils** (patron comme dépositaires) fonctionnent sans écran de configuration.

> ✅ **Le projet est déjà configuré** dans ce dépôt : `DEFAULT_CONFIG` contient l'URL et la clé `anon` du projet Supabase. Il n'y a rien à remplir pour l'utiliser.
>
> ⚠️ Si tu changes de projet Supabase, recopie **exactement** le *Project URL*. Une seule lettre de différence dans la référence (par exemple `…flteygey…` au lieu de `…fltegey…`) pointe vers un domaine inexistant et l'application affiche **« Load failed »**. Les anciennes URL fautives enregistrées dans un navigateur sont ignorées automatiquement (`RETIRED_URLS` dans `js/config.js`).

### Option B — laisser vide

L'application affiche un écran **Configuration Supabase** au premier lancement. La configuration est enregistrée dans le navigateur de l'appareil.

Une fois l'application configurée, cet écran n'est plus accessible qu'au **superadmin** (bouton **Système** de la console). Les autres utilisateurs ne voient aucune option Supabase dans **Réglages**.

Le lien de connexion dépositaire est propre : `https://kongo-nova-trans.netlify.app/#/depositaire` (sans token). L'email et le code sont transmis séparément par le patron et saisis par le dépositaire sur cette page.

> Dans les deux cas, la clé `anon` est publique par conception. Ne mets jamais la clé `service_role` ici.

---

## 4. Tester en local (Windows, sans installation)

Le dossier contient un petit serveur PowerShell :

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Puis ouvre **http://localhost:5173**.

- Ne double-clique **pas** sur `index.html` : le service worker et les modules JavaScript ont besoin d'un vrai serveur (`file://` ne fonctionne pas).
- Le service worker et l'installation PWA fonctionnent sur `localhost`.

### Scénario de test complet

1. Crée un compte patron, puis un garage (nom + devise).
2. Ajoute un dépositaire (nom, **email**, code) → récupère **lien + email + code** (modale « Identifiants du dépositaire »).
3. Ouvre le lien dans une fenêtre de navigation privée (ou sur un téléphone) → saisis l'email puis le code.
4. Enregistre un dépôt : il doit apparaître **immédiatement** sur le tableau de bord du patron.
5. Enregistre une **sortie** avec description : elle doit apparaître immédiatement, et le **solde** diminuer.
6. Depuis le patron, crée aussi un dépôt et une sortie (avec ou sans dépositaire).
7. Ajoute un véhicule, associe-le à un mouvement, puis exporte l'historique en CSV.

---

## 5. Héberger l'application (obligatoire pour un usage réel)

Oui : l'application doit être **en ligne** pour que les liens des dépositaires fonctionnent à tout moment. L'hébergement ne stocke pas les données ; il sert seulement les fichiers. Les données restent dans Supabase.

### Netlify Drop (le plus simple)

1. Va sur [app.netlify.com/drop](https://app.netlify.com/drop).
2. Glisse-dépose **le dossier complet** du projet (avec `index.html` à la racine).
3. Netlify fournit immédiatement une adresse HTTPS du type `https://xxxx.netlify.app`.
4. Crée un compte gratuit pour conserver le site et pouvoir le mettre à jour.
5. Dans Supabase → **Authentication → URL Configuration**, mets cette adresse en **Site URL** et ajoute-la aux **Redirect URLs**.

### Netlify connecté à GitHub (méthode utilisée)

Ce dépôt est relié à Netlify : chaque `git push` sur `main` redéploie le site automatiquement.

- **Build command** : vide
- **Publish directory** : `.`
- **Base directory** : vide

Ces réglages sont déjà imposés par [`netlify.toml`](netlify.toml). En cas de doute, vérifie-les dans **Site configuration → Build & deploy**.

Les fichiers sensibles au cache (`sw.js`, `index.html`, manifeste) sont servis en `no-cache` : après un déploiement, recharge deux fois la page pour récupérer la nouvelle version.

### Autres hébergeurs gratuits

- **Vercel** : import du dossier / dépôt, aucune configuration spéciale.
- **Cloudflare Pages** : upload direct ou dépôt Git.
- **GitHub Pages** : pousser les fichiers dans un dépôt, activer Pages. HTTPS inclus.

Le routage utilise le `#` (`#/dashboard`, `#/depositaire`, `#/join/…`) : **aucune règle de réécriture** n'est nécessaire.

### Mettre à jour le site

Après une modification, renvoie simplement le dossier sur Netlify (drag & drop) ou pousse sur Git. Le service worker charge la nouvelle version en priorité (réseau d'abord).

---

## 6. Installer l'application (PWA)

- **Android / Chrome** : menu ⋮ → **Installer l'application** (ou « Ajouter à l'écran d'accueil »).
- **iPhone / Safari** : bouton **Partager** → **Sur l'écran d'accueil**.
- **Ordinateur (Chrome / Edge)** : icône d'installation dans la barre d'adresse.

L'application s'ouvre alors en plein écran, comme une application native. Le mode hors-ligne affiche l'interface, mais les nouvelles données nécessitent Internet.

---

## 7. Utilisation

### Patron

1. **Créer un compte** (email + mot de passe).
2. **Créer le garage** : nom + devise par défaut (USD ou FC).
3. **Dépositaires** : « Nouveau dépositaire » → nom, **email**, téléphone, code → partage du **lien + email + code** via WhatsApp.
4. **Véhicules** : plaque, modèle, statut, tarif journalier.
5. **Tableau de bord** : dépôts, sorties, solde et mouvements du jour, derniers mouvements, top collecteurs.
6. **Historique** : recherche, filtres (type, devise, période), export CSV.
7. **Nouveau dépôt** : encaissement manuel possible, avec ou sans dépositaire.
8. **Nouvelle sortie** : dépense (carburant, réparation, salaire…), description obligatoire, avec ou sans dépositaire.

### Dépositaire

1. Ouvre le lien de connexion reçu (`#/depositaire`).
2. Saisit son **adresse email** puis son **code d'accès** à 4–6 chiffres → il est dirigé vers son espace personnel.
3. Choisit **Dépôt** ou **Sortie** :
   - dépôt : montant, devise (USD ou FC), véhicule et note facultatifs ;
   - sortie : montant, devise, **description obligatoire**, véhicule facultatif.
4. Enregistre : le mouvement apparaît aussitôt chez le patron.
5. Consulte son solde (dépôts − sorties) et ses derniers mouvements, puis peut se déconnecter.

> **Page principale** : la racine du site (`https://kongo-nova-trans.netlify.app/`) affiche directement la connexion dépositaire. **Accès patron** : **Ctrl + Espace** (ou 5 clics rapides sur « Kongo Nova Trans ») → `#/login`. Toutes les déconnexions ramènent à la page principale.

### Super-administrateur (plateforme)

Réservé au propriétaire de l'application (pas au patron d'un garage).

1. Depuis `#/login`, appuie sur **Ctrl + Espace** (ou ouvre `#/superadmin`).
2. Connecte-toi avec un compte dont l'email figure dans la table `public.platform_admins`.
3. La console affiche **tous les garages**, les totaux de la plateforme (FC et USD séparés),
   une recherche, et le détail de chaque garage (dépositaires, véhicules, derniers mouvements).
4. **Tout est modifiable** depuis la console : créer / modifier / supprimer un garage, ajouter /
   modifier / supprimer un dépositaire ou un véhicule, supprimer un dépôt ou une sortie, et
   gérer la liste des superadmins (bouton **Admins**).
5. Le bouton **Système** regroupe la configuration Supabase (URL, clé publique, schéma SQL,
   guide de sécurité) — c'est le **seul** endroit où elle est accessible.

L'installation se fait une seule fois avec les scripts de [`supabase/superadmin/`](supabase/superadmin/)
(voir le guide `README.md` de ce dossier). Tant qu'ils ne sont pas exécutés, `#/superadmin`
affiche « Installation requise ».

Pour créer un garage, le compte patron doit déjà exister (inscription normale). Le mot de
passe reste géré par Supabase : la console ne le voit ni ne le modifie.

---

## 8. Sécurité et limites

- **Isolation des garages** : toutes les tables sont protégées par RLS via `owns_tenant()`. Un patron ne voit que ses données.
- **Dépositaires sans compte** : ils accèdent uniquement via des fonctions `SECURITY DEFINER` (RPC), jamais directement aux tables.
- **Code d'accès** : stocké **haché** (bcrypt) et affiché **une seule fois** à la création ou lors d'un nouveau code. Il n'est plus réaffichable ensuite : en cas d'oubli, utilise « Nouveau code » sur la carte du dépositaire. Après **8 essais erronés**, le compte est bloqué **5 minutes**.
- **Sessions dépositaire** : valables **7 jours**. Changer le code ou désactiver le dépositaire coupe les sessions ; le dépositaire peut aussi utiliser **« Déconnecter tous les appareils »**.
- **Journal d'activité** : dépôts, sorties, connexions et modifications sont enregistrés automatiquement (table `audit_log`) et visibles par le patron dans **Réglages → Journal d'activité**. Aucun code ni jeton n'y est stocké.
- **En-têtes de sécurité** : `netlify.toml` applique une **Content-Security-Policy** stricte et **HSTS** sur le site déployé.
- **Montants** : `numeric(14,2)`, totaux **séparés par devise** (pas de conversion automatique).
- **Historique** : l'interface charge les **500 dépôts et 500 sorties les plus récents** ; les statistiques globales (`tenant_stats`) portent sur tout l'historique.
- **Solde** : calculé séparément par devise (dépôts − sorties), sans conversion automatique.
- **Supabase Free** : un projet **inactif 7 jours** peut être mis en pause (les données sont conservées, réactivation possible pendant 1 an). Pour une disponibilité permanente sans surprise, passe au plan Pro ou génère une activité régulière. Voir [la documentation Supabase](https://supabase.com/docs/guides/platform/project-pausing).
- **Service worker** : stratégie « réseau d'abord », cache en secours hors-ligne. En cas de mise à jour, incrémente `VERSION` dans [`sw.js`](sw.js).

---

## 9. Structure du projet

```
index.html                Coque de l'application (boot, modales, toasts)
styles.css                Design system complet (clair/sombre, responsive)
manifest.webmanifest      Manifest PWA (icônes, raccourcis, thème)
sw.js                     Service worker (cache hors-ligne)
serve.ps1                 Serveur local Windows (PowerShell)

js/
  app.js                  Amorçage, routage par hash, écran de configuration
  config.js               URL + clé Supabase (localStorage ou DEFAULT_CONFIG)
  db.js                   Client Supabase (singleton)
  auth.js                 Connexion / inscription du patron
  owner.js                Espace patron (dashboard, dépositaires, véhicules…)
  depositor.js            Espace dépositaire (code, dépôts, sorties)
  superadmin.js           Console plateforme (tous les garages, détail, recherche)
  ui.js                   Formatage FR, toasts, modales, icônes, export CSV

netlify.toml              Hébergement Netlify (publish ".", sans build)
.well-known/assetlinks.json  Vérification de l'APK Android (PWABuilder)
PWABUILDER.md             Guide pas à pas APK/AAB Android

supabase/schema.sql       Schéma complet : tables, RLS, RPC, temps réel
supabase/upgrade-sorties.sql  Mise à niveau : ajoute les sorties à une base existante
supabase/upgrade/         La même migration en 10 scripts d'une seule instruction
supabase/upgrade-vehicle-link/  Voiture attribuée au dépositaire (15 scripts unitaires)
supabase/upgrade-security/  Hachage des codes, audit, sessions 7 jours (23 scripts unitaires)
supabase/superadmin/      Console plateforme : SQL + guide d'installation
vendor/supabase.js        Librairie Supabase (UMD, chargée localement)
icons/                    Icônes PWA (192, 512, maskable, Apple)
tools/make-icons.ps1      Regénère les icônes PNG (PowerShell / GDI+)
```

---

## 10. Dépannage

| Problème | Cause probable / solution |
| --- | --- |
| « Impossible de charger vos données » | Le script SQL n'a pas été exécuté, ou l'URL / la clé `anon` est incorrecte. |
| **« Load failed »** à l'inscription ou à la connexion | L'URL Supabase est erronée ou le projet n'existe plus : vérifie le *Project URL* dans `js/config.js` (une seule lettre de différence suffit) et l'état du projet dans Supabase. |
| « Email ou mot de passe incorrect » | La confirmation d'email est activée : confirme l'adresse, ou désactive-la dans Supabase. |
| Connexion OK mais écran de configuration du garage | Le script SQL n'a pas créé les tables, ou le compte n'a pas encore de garage. |
| Les dépôts n'arrivent pas en direct | Vérifie que `deposits` est dans la publication `supabase_realtime`, puis recharge la page. |
| Les sorties n'arrivent pas en direct | Vérifie que `withdrawals` est dans la publication `supabase_realtime` (le script `upgrade-sorties.sql` s'en charge). |
| « Could not find the table 'public.withdrawals' » | La mise à niveau des sorties n'a pas été exécutée : lance `supabase/upgrade-sorties.sql` dans le SQL Editor. |
| Le lien dépositaire ouvre l'écran de configuration | Lien généré avant la mise à jour : régénère-le, ou remplis `DEFAULT_CONFIG` dans `js/config.js`. |
| L'installation PWA n'est pas proposée | Le site doit être en **HTTPS** (ou `localhost`). Sur iPhone, passer par Safari → Partager. |
| Une ancienne version s'affiche | Recharge deux fois, ou vide le cache du site. Incrémente `VERSION` dans `sw.js` après une mise à jour. |

---

## 11. État du projet

L'application est complète et fonctionnelle sur un projet Supabase réel : dépôts, sorties, solde, véhicules, dépositaires, temps réel, export CSV et console superadmin.

Le site est hébergé sur Netlify et se redéploie à chaque `git push` sur `main`. L'URL et la clé `anon` du projet Supabase sont déjà renseignées dans `js/config.js`.

Prochaines étapes possibles :

- tester le parcours complet patron + dépositaire sur un téléphone réel ;
- générer l'APK/AAB avec **PWABuilder** (voir `PWABUILDER.md`) ;
- exécuter les scripts `supabase/superadmin/01…21` si la console plateforme n'est pas encore active (ou `06` puis `10…21` si elle existe déjà) ;
- ajouter les prochains lots de la feuille de route (remises de caisse, catégories de sorties, échéances véhicules…).
