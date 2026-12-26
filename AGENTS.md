# Kongo Nova Trans — Guide & état du projet

> **Ce fichier est lu automatiquement par OpenCode** au démarrage de la session.
> Il sert de « miroir » du projet : ce qui est fait, comment le lancer, où sont les
> choses, et ce qui reste à faire. Il est versionné dans le dépôt Git, donc il te
> suit sur n'importe quel ordinateur.
>
> ⚠️ Dépôt **public** : ne jamais y mettre de mot de passe, code d'accès,
> token dépositaire ni clé `service_role`. La clé `anon` (publique) peut y être.

---

## 1. En bref

- **Application** : PWA multi-tenant **Kongo Nova Trans** de gestion de dépôts et de véhicules.
- **Utilisateurs** :
  - **Patron** : compte email + mot de passe → gère garage, dépositaires, véhicules, dépôts, sorties.
  - **Dépositaire** : pas de compte Auth → ouvre la **page de connexion dépositaire** `#/depositaire` (lien propre, analogue à `#/login` pour le patron), saisit son **adresse email** + **code à 4–6 chiffres** transmis par le patron, puis est dirigé vers son espace `#/join/<token>` (`depositor_login_email` vérifie email + code haché, anti-brute-force 8 essais / 5 min). Le patron reçoit un message prêt à envoyer contenant **lien + email + code** (code affiché une seule fois). La déconnexion ramène à `#/depositaire`. **Migration requise** : `supabase/upgrade-email-login/01…07`. Les anciens liens `#/join/<token>?c=…` + code restent compatibles.
  - ✅ **Page principale / APK / PWA (une seule application)** : la racine du site (`https://kongo-nova-trans.netlify.app/`) et `manifest.webmanifest` (`start_url: "./#/depositaire"`) affichent directement la **connexion dépositaire**. **Accès patron** : **Ctrl + Espace** (ou 5 clics rapides sur « Kongo Nova Trans ») → `#/login`. Depuis `#/login`, **Ctrl + Espace** ouvre la console superadmin `#/superadmin`. Toutes les déconnexions ramènent à la page principale `#/depositaire`. Pour changer la page de départ de l'APK, modifier `start_url` puis régénérer l'APK.
- **Devises** : **FC** et **USD**, totaux séparés (aucune conversion).
- **Temps réel** : les dépôts/sorties apparaissent en direct chez le patron (Supabase Realtime).
- **Interface & messages** : en français.
- **Dépôt GitHub** : https://github.com/Sha-703/kongo-nova-trans
- **Branche principale** : `main`

---

## 2. Démarrer sur un nouvel ordinateur

- **Dossier local (cet ordinateur)** : `C:\Users\Admin\Documents\Default Project\Kongo Nova Trans`
  (tout le projet est dans ce seul dossier, y compris `.git`).

```powershell
git clone https://github.com/Sha-703/kongo-nova-trans.git
cd kongo-nova-trans
powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 5173
```

Puis ouvrir **http://localhost:5173** dans le navigateur.

- Aucun `npm install`, aucun build : le projet est 100 % statique.
- Les fichiers Supabase sont déjà présents dans `vendor/supabase.js`.
- La configuration Supabase est déjà renseignée dans `js/config.js` (`DEFAULT_CONFIG`), donc
  l'écran de configuration ne s'affiche pas.
- Ouvrir le dossier dans OpenCode : ce `AGENTS.md` est chargé automatiquement.

---

## 3. Stack technique & contraintes

- HTML/CSS/JS **sans build** (modules ES natifs, `<script type="module">`).
- Supabase = base PostgreSQL + auth + Realtime + Storage (hébergé).
- Client Supabase : **UMD vendorisée** dans `vendor/supabase.js` → `window.supabase.createClient`.
- Routage par **hash** : `#/dashboard`, `#/depositors`, `#/vehicles`, `#/history`,
  `#/settings`, `#/login`, `#/signup`, `#/depositaire`, `#/join/<token>`, `#/setup`, `#/superadmin`.
  → **Aucune règle de réécriture serveur** n'est nécessaire.
- **Console superadmin** : `#/superadmin` ou raccourci **Ctrl + Espace** depuis `#/login`
  (depuis la page principale / `#/depositaire`, **Ctrl + Espace** ouvre `#/login`).
  Le compte doit figurer dans `public.platform_admins`.
- Pas de Node.js ni Python requis.

---

## 4. Architecture des fichiers

```
index.html                 Point d'entrée, importe les modules, charge vendor/supabase.js
manifest.webmanifest       Manifeste PWA (start_url "./#/depositaire", nom, icônes, thème)
styles.css                 Tous les styles (responsive mobile/desktop)
sw.js                      Service worker (réseau d'abord, VERSION à incrémenter)
netlify.toml               Config Netlify : publish "." + aucune commande de build
.well-known/assetlinks.json  Digital Asset Links (modèle à compléter après PWABuilder)
PWABUILDER.md              Guide pas à pas APK/AAB Android (PWABuilder)
serve.ps1                  Petit serveur statique local PowerShell
js/app.js                  Bootstrap, routage hash, écran de configuration Supabase
js/auth.js                 Connexion / inscription du patron (email + mot de passe)
js/config.js               DEFAULT_CONFIG + persistance localStorage
js/db.js                   Client Supabase (singleton) + reset + config courante
js/depositor.js            Page de connexion dépositaire + espace dépositaire (dépôts, sorties, mouvements)
js/owner.js                Espace patron (dashboard, dépositaires, véhicules,
                           historique, export CSV, réglages, modales)
js/superadmin.js           Console plateforme : tous les garages, totaux, détail
                           (dépositaires, véhicules, mouvements), recherche
js/ui.js                   Helpers UI : icônes, formatage FR, esc, toast, CSV,
                           joinUrl (avec ?c=), encodage config dans le lien
vendor/supabase.js         Librairie Supabase UMD (ne pas éditer)
icons/                     Icônes PWA (192, 512, maskable, apple-touch, svg)
tools/make-icons.ps1       Génération des icônes
supabase/schema.sql        Source de vérité : tables, index, RLS, RPC, Realtime
supabase/upgrade-sorties.sql        Migration « sorties » complète (référence)
supabase/upgrade/01..10-*.sql       Même migration en 10 fichiers d'UNE instruction
supabase/superadmin/01..21-*.sql    Console plateforme, scripts d'UNE instruction
supabase/superadmin/README.md       Guide d'installation de la console superadmin
supabase/upgrade-security/01..23-*.sql  Durcissement sécurité, scripts d'UNE instruction
supabase/upgrade-email-login/01..07-*.sql  Connexion dépositaire par email + code (scripts unitaires)
supabase/upgrade-security/README.md     Guide d'installation du durcissement
README.md                  Guide utilisateur complet (Supabase, déploiement, PWA…)
deploy/                    Copie prête à déployer (ignorée par Git)
```

---

## 5. Base de données Supabase

- **Projet** : `hitmuvxsfltegeyacjnc` → `https://hitmuvxsfltegeyacjnc.supabase.co`
- URL + clé `anon` : dans `js/config.js` (`DEFAULT_CONFIG`).
- **Tables** : `tenants`, `vehicles`, `depositors`, `deposits`, `withdrawals`,
  `depositor_sessions`, `platform_admins`, `audit_log`.
- **Sécurité** : RLS activée partout, helper `public.owns_tenant(tenant_id)`.
  Le dépositaire n'accède aux données **que via des RPC** `security definer`.
  Les codes d'accès sont **hachés (bcrypt)** via `pgcrypto` ; session dépositaire **7 jours**.
  Journal d'audit automatique (`audit_log`, triggers) : jamais de code ni de jeton.
- **RPC principales** :
  - `create_depositor(p_tenant, p_name, p_phone, p_code, p_vehicle, p_email)` — email unique + code haché (renvoyé en clair une fois)
  - `update_depositor(p_depositor, p_name, p_phone, p_code, p_active, p_vehicle, p_email)` — `p_code` / `p_email` vides = conserver
  - `delete_depositor(p_depositor)`
  - `depositor_login_email(p_email, p_code)` → session + `token` (email + code haché, anti-brute-force)
  - `depositor_login(p_token, p_code)` → session (ancien flux `#/join/<TOKEN>`, conservé)
  - `depositor_home(p_session)` → `{ depositor, tenant, vehicle, vehicles[], totals:{USD,FC}, count, recent[],
    withdrawal_totals, withdrawal_count, recent_withdrawals[] }`
  - `depositor_add_deposit(...)`, `depositor_add_withdrawal(...)` : la voiture attribuée
    au dépositaire est appliquée automatiquement.
  - `depositor_logout(p_session)`, `depositor_logout_all(p_session)` (tous les appareils)
  - `tenant_stats(p_tenant)` → `{ totals, today, count, today_count, withdrawal_*, depositors[] }`
  - `tenant_audit_log(p_tenant, p_limit)` → journal d'activité du garage (patron uniquement)
  - **Superadmin** : `platform_is_admin()` → bool ; `platform_overview()` → tous les
    garages + totaux plateforme ; `platform_tenant_detail(p_tenant)` → détail d'un garage.
    CRUD : `platform_save_tenant`, `platform_delete_tenant`, `platform_save_depositor`,
    `platform_delete_depositor`, `platform_save_vehicle`, `platform_delete_vehicle`,
    `platform_delete_movement`, `platform_users`, `platform_admin_list`,
    `platform_add_admin`, `platform_remove_admin`.
    Table `platform_admins` sans politique RLS + accès direct révoqué.
- Les erreurs RPC `P0001` doivent être affichées telles quelles.
- Realtime : `postgres_changes` INSERT sur `public.deposits` **et** `public.withdrawals`,
  filtre `tenant_id=eq.<id>`. Les deux tables doivent être dans la publication `supabase_realtime`.

### ⚠️ Éditeur SQL Supabase
L'éditeur de l'utilisateur **n'exécute qu'une seule instruction** (celle au curseur) et
découpe les gros scripts. → Toujours fournir des scripts **d'une seule instruction**.
C'est pourquoi `supabase/upgrade/` contient 10 fichiers séparés.

---

## 6. Conventions de développement

- Rester cohérent avec le style existant (modules ES, noms en camelCase, UI en français).
- **Toute modification d'un fichier client** → incrémenter `VERSION` dans `sw.js`
  (actuellement `kongo-nova-trans-v28`), sinon une ancienne version peut rester en cache.
- Ne jamais exposer la clé `service_role` côté client.
- Les montants : toujours séparer FC et USD, jamais de conversion.
- Tester sur mobile (responsive) et vérifier la console (aucune erreur).
- `deploy/` est une copie générée : ne pas l'éditer, la régénérer.

---

## 7. État actuel (fait / vérifié)

### Fait et testé
- Inscription / connexion patron, onboarding garage (nom + devise par défaut).
- Dépositaires : création (lien + code), partage WhatsApp, régénération de code,
  désactivation / réactivation, édition, suppression ; anti-brute-force (8 essais → blocage 5 min).
- Dépôts : saisie dépositaire (USD/FC, véhicule facultatif, note) et encaissement manuel patron.
- Sorties : montant, devise, **description obligatoire**, véhicule facultatif ;
  saisissables par le dépositaire **et** le patron ; affichage « Sorties » + « Solde » par devise.
- **Voiture ↔ dépositaire** : une voiture peut être attribuée à un seul dépositaire
  (`depositors.vehicle_id`, facultatif). Sélection à la création/modification du dépositaire ;
  voiture préselectionnée dans les formulaires de dépôt/sortie ; mention sur les cartes
  dépositaire/véhicule et dans la console superadmin. Migration : `supabase/upgrade-vehicle-link/01…15`.
- **Mobile-first** : barre de navigation **fixe en bas** à toutes les tailles, contenu centré
  (max 760 px), barre latérale désactivée, déconnexion aussi dans la barre du haut.
- Tableau de bord patron : total encaissé, sorties, solde, mouvements du jour,
  derniers mouvements mixtes, compteurs, top collecteurs, temps réel.
- Vue dépositaire : bascule Dépôt/Sortie, solde par devise, « Mes mouvements ».
- Historique patron : filtres (type, devise, période), badges Dépôts/Sorties/Solde,
  export CSV (`Date;Type;Dépositaire;Montant;Devise;Véhicule;Description`, BOM UTF-8).
- Véhicules : **création, édition, suppression testées** (statut, modèle, tarif journalier).
- Réglages : devise par défaut.
- PWA : manifeste, icônes, service worker, installable.
- Déploiement : dépôt GitHub + `netlify.toml` (site statique sans build, publish `.`).
- **Console superadmin** : connexion dédiée, vue de tous les garages, totaux plateforme,
  recherche, détail par garage (dépositaires, véhicules, mouvements). Accès par
  `#/superadmin` ou **Ctrl + Espace** depuis le login ; droits vérifiés par RPC.
  **CRUD complet** : créer/modifier/supprimer un garage, gérer dépositaires, véhicules et
  mouvements, gérer la liste des superadmins. SQL : `supabase/superadmin/01…21`
  (à exécuter une fois dans Supabase).
- Lien « Configuration Supabase » **retiré** de la page de connexion. La configuration
  (URL + clé publique, schéma SQL, guide sécurité) est **regroupée dans la console
  superadmin** (bouton **Système**) ; l'écran `#/setup` n'est plus accessible qu'au
  superadmin une fois l'application configurée (il reste le secours au premier lancement).
- **Durcissement sécurité** (voir §12) : codes d'accès **hachés**, sessions **7 jours**,
  bouton **« Déconnecter tous les appareils »**, **journal d'activité** dans Réglages,
  en-têtes **CSP + HSTS**. SQL : `supabase/upgrade-security/01…23`.

### Dernières actions (26/12/2026, email + code)
- **Connexion dépositaire par email + code** (plus d'UUID à recopier) : colonne `depositors.email` unique, RPC `depositor_login_email`, `create_depositor`/`update_depositor` avec `p_email` ; migration en 7 scripts unitaires dans `supabase/upgrade-email-login/` (**à exécuter avant d'utiliser la nouvelle version**). Interface : champ email à la création/modification, partage **lien + email + code**, page `#/depositaire` en email + code. Anciens liens `#/join/<TOKEN>` compatibles. `sw.js` → `kongo-nova-trans-v28`.

### Dernières actions (26/12/2026, suite)
- **Page principale = connexion dépositaire** : la racine `/` affiche `renderDepositorLogin` (sans session). **Ctrl + Espace** depuis `/` ou `#/depositaire` → `#/login` (patron) ; depuis `#/login` / `#/signup` → `#/superadmin` (comportement conservé). Les 5 clics sur « Kongo Nova Trans » restent actifs. Toutes les déconnexions (patron, dépositaire, superadmin, onboarding, erreur de démarrage) ramènent à `#/depositaire`. `sw.js` → `kongo-nova-trans-v27`.

### Dernières actions (26/12/2026)
- **Une seule APK, départ `#/depositaire`** : `manifest.webmanifest` → `start_url: "./#/depositaire"`, raccourcis retirés. L'entrée dédiée (`depositaire.html`, `manifest-depositaire.webmanifest`) a été supprimée ; `.well-known/assetlinks.json` revient à une seule entrée. **Accès patron discret** : 5 clics rapides sur « Kongo Nova Trans » sur `#/depositaire` → `#/login` (plus de lien visible). `sw.js` → `kongo-nova-trans-v26`. Guide : `PWABUILDER.md`.

### Dernières actions (25/12/2026, suite)
- **Lien dépositaire propre** : `depositorLoginUrl()` renvoie `https://kongo-nova-trans.netlify.app/#/depositaire` (sans `?c=` ni token). L'identifiant et le code sont transmis séparément dans le message WhatsApp.
- **Déconnexion corrigée** : bouton « Se déconnecter » (patron, dépositaire, superadmin) ramène systématiquement à la page de connexion, même si Supabase ne répond pas (`safeSignOut()` avec délai max 2,5 s ; déconnexion dépositaire → `#/depositaire`).
- **Retrait des 4 textes** du panneau de gauche de la page de connexion (`js/auth.js`). `sw.js` → `kongo-nova-trans-v24`.

### Dernières actions (25/12/2026)
- **Page de connexion dépositaire unique** (`#/depositaire`) : le dépositaire saisit son **identifiant** + **code à 4–6 chiffres** ; `depositor_login` vérifie réellement le code (anti-brute-force conservé), puis la session est enregistrée et l'espace s'ouvre sur `#/join/<TOKEN>`. Lien `#/depositaire?c=…` utilisable sur un appareil neuf (config Supabase embarquée). Les anciens liens `#/join/<TOKEN>` restent compatibles.
- **Partage côté patron** : la modale affiche et permet de copier **lien de connexion + identifiant + code**, et le message WhatsApp contient les trois. Bouton « Copier le lien » de la carte = lien vers `#/depositaire`. Textes d'aide mis à jour.
- Fichiers : `js/app.js`, `js/depositor.js`, `js/owner.js`, `js/ui.js`, `styles.css`, `sw.js` → `kongo-nova-trans-v22`.

### Actions (11/12/2026)
- **Sécurité (lots 5, 4, 3, 2)** : `pgcrypto` + codes bcrypt ; sessions dépositaire 7 jours ;
  RPC `depositor_logout_all` ; table `audit_log` + triggers (garages, dépositaires, véhicules,
  dépôts, sorties, sessions) ; RPC `tenant_audit_log` ; CSP + HSTS dans `netlify.toml`.
  Le code n'est **plus réaffichable** (affiché une seule fois à la création ou régénération).
- **Responsive** : modales ancrées en haut sur mobile (plus de saut à l'ouverture du clavier),
  page non décalée horizontalement, montants fluides ; `sw.js` → `kongo-nova-trans-v17`.
- **États de chargement** : barre de progression globale, spinner dans les boutons
  (`setBusy`), squelettes (journal d'activité), écrans de chargement dépositaire / patron /
  superadmin et spinner de démarrage ; `sw.js` → `kongo-nova-trans-v19`.
- **Navigation patron instantanée** : les pages internes s'affichent depuis le cache mémoire
  (plus d'attente Supabase à chaque clic), le garage est mémorisé entre les routes et les
  données se rafraîchissent en arrière-plan ; `sw.js` → `kongo-nova-trans-v20`.
- **Voiture liée au dépositaire** : `depositors.vehicle_id` (facultatif, une voiture =
  un dépositaire par garage). Création/modification du dépositaire avec sélection du
  véhicule ; préselection automatique dans les dépôts/sorties ; voiture affichée sur
  les cartes et dans la console superadmin. Migration à exécuter :
  `supabase/upgrade-vehicle-link/01…15` (une instruction par fichier).
- **Accès dépositaire depuis PWA** : avec la version v21, si le dépositaire ajoute
  l'application à l'écran d'accueil, il accède directement à son espace via le lien
  `#/join/TOKEN` sans voir l'écran de connexion principal. Voir fix dans `js/app.js`.
- **Mobile-first** : barre de navigation fixe en bas sur ordinateur et mobile,
  sidebar retirée, contenu centré (760 px max), déconnexion dans la barre du haut.

### Actions (09/12/2026)
- `DEFAULT_CONFIG` rempli (URL + clé anon) → plus d'écran de configuration.
- **URL Supabase corrigée** : `hitmuvxsflteygeyacjnc` (lettre en trop, DNS inexistant)
  → `hitmuvxsfltegeyacjnc`. C'était la cause du « Load failed » à l'inscription.
  Les anciennes URL enregistrées dans le navigateur sont ignorées (`RETIRED_URLS`).
- `sw.js` → `kongo-nova-trans-v14` (correctif URL Supabase + CRUD superadmin).
- `netlify.toml` ajouté (`command = ""`, `publish = "."`).
- Données de test **supprimées** : 3 dépôts + 2 sorties. Conservés : 1 dépositaire test + 1 véhicule.
- **Préparation PWABuilder / APK** : manifeste complété, en-têtes Netlify, `.well-known/assetlinks.json`
  (modèle) et guide `PWABUILDER.md`.
- **Superadmin** : table `platform_admins`, RPC `platform_*`, scripts SQL unitaires et
  console `js/superadmin.js` ajoutés ; lien de configuration retiré du login.
- **SQL superadmin** : les fonctions `platform_*` répondent sur le projet (accès anon refusé,
  c'est normal). S'il manque un accès, ajouter l'email admin via le fichier 08.
- **Superadmin CRUD** : scripts `10…21` (garages, dépositaires, véhicules, mouvements,
  admins) + boutons dans `js/superadmin.js`. `06-function-detail.sql` renvoie maintenant
  l'`id` des mouvements (à réexécuter). `sw.js` → `v14`.
- **PWABuilder** : l'erreur « Couldn't find a suitable base image » (Windows) est un bug
  côté PWABuilder (service DNS/image), pas le manifeste ; ne pas modifier les icônes.
  Pour un APK Android, choisir la cible **Android**, pas Windows.
- **Accès dépositaire depuis PWA** : correction du `boot()` pour détecter `#/join/TOKEN`
  juste après la config Supabase, permettant l'accès directement à l'espace dépositaire
  même après installation sur l'écran d'accueil. `js/app.js` → `sw.js` → `kongo-nova-trans-v21`.
- Dossier local unique : `C:\Users\Admin\Documents\Default Project\Kongo Nova Trans`.
- Dépôt GitHub suivi : `main` (dernier commit : voir `git log -1`).
- **Confirmation email Supabase : désactivée** (pour les tests ; à réactiver avant prod réelle).

### ⚠️ Informations sensibles NON stockées ici
Les identifiants de test (email/mot de passe patron, token/code dépositaire) et la clé
`service_role` ne doivent **pas** figurer dans ce fichier (dépôt public). Les conserver
dans un gestionnaire de mots de passe ou une note privée.

---

## 8. Déploiement (Netlify)

- Netlify est connecté au dépôt GitHub ; chaque `git push` sur `main` déclenche un déploiement.
- Réglages attendus : **Build command** vide, **Publish directory** `.`, **Base directory** vide.
- `netlify.toml` impose déjà ces valeurs et met `sw.js` / `index.html` / le manifeste en `no-cache`.
- Grâce au routage par `#`, aucune redirection SPA n'est nécessaire.

### Application Android (APK/AAB) — PWABuilder
Préparé pour PWABuilder (guide complet : `PWABUILDER.md`).
- Manifeste complet : icônes 192/512 + maskable, `display: standalone`,
  `prefer_related_applications: false`.
- `manifest.webmanifest` servi en `application/manifest+json` (Netlify).
- `.well-known/assetlinks.json` = **modèle** : y remplacer le `package_name` et l'empreinte
  **SHA-256** fournie par PWABuilder (sinon la barre d'adresse reste visible dans l'APK).
- Package ID conseillé : `com.kongonovatrans.app`.
- Toujours tester sur un site **HTTPS public** (Netlify), jamais en local.

---

## 9. Feuille de route (idées validées)

### Prochains lots (par ordre conseillé)
1. **Remises de caisse** — versement dépositaire → patron ; distinguer « cash détenu » et
   « déjà remis ». Comble le principal manque logique du solde actuel.
2. **Catégories de sorties** (carburant, réparation, salaire, péage, divers) + totaux/filtres.
3. **Échéances véhicules** (assurance, visite technique, vidange) + alertes.
4. **Justificatif photo** sur sortie (Supabase Storage).
5. **Validation des sorties** par le patron (en attente / approuvé / refusé).
6. **Contrats de location** véhicule + rentabilité par véhicule.
7. **Reçus PDF** + notifications push / résumé WhatsApp.
8. **Mode hors-ligne** avec file d'attente (IndexedDB → sync).
9. **Multi-utilisateurs patron** avec rôles + journal d'audit.

### Pour en faire un SaaS
- **Fondation** : plans + essai gratuit + limites par plan (appliquées côté RPC/RLS) +
  console super-admin + blocage si abonnement expiré.
- **Paiement** : Mobile Money (CinetPay / FlexPay / PayDunya) et/ou carte (Paddle).
  Table `subscriptions`, factures PDF, webhooks (Supabase Edge Function / Netlify Functions).
- **Acquisition** : site marketing, page tarifs, onboarding, analytics produit.
- **Échelle** : rôles multi-utilisateurs, white-label, intégrations WhatsApp Business.
- Contexte RDC : privilégier **Mobile Money**, prix en **USD**.

---

## 10. Dépannage / pièges connus

| Problème | Cause / solution |
| --- | --- |
| « Impossible de charger vos données » | SQL non exécuté ou URL/clé `anon` incorrecte. |
| « Email ou mot de passe incorrect » | Confirmation d'email activée : confirmer l'adresse ou la désactiver. |
| Les sorties n'arrivent pas en direct | `withdrawals` absente de la publication `supabase_realtime`. |
| « Could not find the table 'public.withdrawals' » | Exécuter la migration `supabase/upgrade/01…10`. |
| Une ancienne version s'affiche | Recharger 2×, vider le cache, ou incrémenter `VERSION` dans `sw.js`. |
| Netlify : « Build script returned non-zero » | Build command doit être **vide** (`netlify.toml` le force). |
| Netlify : « Page not found » | Publish directory doit être `.`. |
| APK avec barre d'adresse | `assetlinks.json` absent/incorrect, mauvais `package_name` ou empreinte SHA-256. Voir `PWABUILDER.md`. |
| Comment ouvrir l'espace patron depuis l'APK / `#/depositaire` ? | Cliquer **5 fois de suite** sur « Kongo Nova Trans » (moins de 2,5 s entre deux clics) → `#/login`. |
| L'APK s'ouvre sur `#/login` au lieu de `#/depositaire` | `start_url` de `manifest.webmanifest` à `"./#/depositaire"` puis **régénérer l'APK** (valeur figée à la génération). |
| « Could not find the column 'email' » / « Could not find the function `depositor_login_email` » | Exécuter `supabase/upgrade-email-login/01…07` dans l'ordre (une instruction par fichier), puis recharger 2× l'application. |
| « Cette adresse email est déjà utilisée » | L'email est unique dans toute la plateforme : utilisez une adresse différente pour chaque dépositaire. |
| Dépositaire existant sans email | Modifiez-le depuis la carte « Modifier » et renseignez son adresse email, puis partagez à nouveau. |
| Page dépositaire : « Email ou code incorrect » | Vérifier l'email et le code transmis par le patron ; après 8 essais erronés, blocage 5 min. |
| Page dépositaire : « Identifiant invalide » | Ancien lien `#/join/<TOKEN>` : utiliser le code à 4–6 chiffres (ou passer par `#/depositaire` avec email + code). |
| Le lien dépositaire ouvre la configuration | Lien ancien : utiliser le nouveau lien de connexion `#/depositaire?c=…` (envoyé depuis la modale « Identifiants du dépositaire »). |
| Après PWA install (écran d'accueil) | L'utilisateur voit l'écran de connexion au lieu de son espace dépositaire. | Le hash `#/join/TOKEN` est perdu lors de l'installation. | ✅ **Corrigé** : le `boot()` vérifie maintenant `#/join/TOKEN` juste après la config Supabase (modif `js/app.js` fin 12/2026). Regénérer le lien si nécessaire. |
| Supabase gratuit en pause | Rouvrir le tableau de bord Supabase (pause après ~7 j d'inactivité). |
| Ctrl + Espace n'ouvre pas le login patron | Être sur la page principale `/` ou `#/depositaire`. Depuis `#/login` / `#/signup`, Ctrl + Espace ouvre `#/superadmin` ; sinon ouvrir l'URL directement. |
| Superadmin : « Accès refusé » | Exécuter `supabase/superadmin/01…21` puis ajouter l'email dans `platform_admins` (fichier 08). |
| Superadmin : « Accès réservé au super-administrateur » | Le compte connecté n'est pas dans `platform_admins`. |
| « Could not find the column 'vehicle_id' » / erreur à la création d'un dépositaire | Exécuter `supabase/upgrade-vehicle-link/01…15` dans l'ordre (une instruction par fichier). |
| « Ce véhicule est déjà attribué à un autre dépositaire » | Normal : une voiture ne peut être liée qu'à un seul dépositaire. Libérez-la d'abord. |
| Superadmin : boutons Ajouter/Modifier absents ou erreur « Could not find the function » | Exécuter `supabase/superadmin/06` puis `10…21` (CRUD), puis `upgrade-vehicle-link/11…15` si le véhicule n'apparaît pas. |
| « Could not find the function `depositor_logout_all` / `tenant_audit_log` » | Exécuter `supabase/upgrade-security/01…23` dans l'ordre (une instruction par fichier). |
| « Journal indisponible » dans Réglages | La table `audit_log` ou la RPC `tenant_audit_log` n'existe pas : exécuter `upgrade-security/02…20`. |
| Un dépositaire ne peut plus se connecter après migration | Exécuter `upgrade-security/14` **avant** `21` ; sinon les codes hachés ne sont pas reconnus. |
| PWABuilder : « Couldn't find a suitable base image » | Bug PWABuilder (service d'images/DNS) depuis le 3/12/2026, pas le manifeste. Réessayer plus tard, ou choisir la cible **Android** pour un APK. |

### Comptes & données de test
- Un garage de test « Garage Test KNT » existe, avec 1 dépositaire et 1 véhicule.
- **Ne pas** écrire les identifiants dans ce fichier public (voir §7).

---

## 11. Reprise rapide (checklist)

- [ ] `git pull` pour récupérer la dernière version.
- [ ] Lire ce fichier (§7 pour l'état, §9 pour la suite).
- [ ] Lancer `serve.ps1` et vérifier la page de connexion.
- [ ] Vérifier `sw.js` (`VERSION`).
- [ ] Choisir le prochain lot dans §9 et le développer par étapes testables.

---

## 12. Durcissement sécurité (lots 5, 4, 3, 2)

À exécuter **une fois**, dans l'ordre, dans **Supabase → SQL Editor** (une instruction
par fichier : placer le curseur dans le fichier puis **Run**).
Dossier : `supabase/upgrade-security/` — guide détaillé dans son `README.md`.

| Fichier | Effet |
| --- | --- |
| `01` | active `pgcrypto` (hachage des codes) |
| `02`–`05` | table `audit_log` + index + RLS + accès direct interdit |
| `06`–`12` | triggers de journalisation (garages, dépositaires, véhicules, dépôts, sorties, sessions) |
| `13` | sessions dépositaire **7 jours** (au lieu de 30) |
| `14` | `depositor_login` avec **code haché** (ancien code en clair encore accepté) |
| `15`–`16` | `create_depositor` / `update_depositor` avec code haché (code vide = conserver) |
| `17`–`18` | `depositor_logout_all` : « déconnecter tous les appareils » |
| `19`–`20` | `tenant_audit_log` : journal d'activité du patron |
| `21` | hache les codes déjà stockés en clair |
| `22` | met à jour `platform_save_depositor` (si la console superadmin est installée) |
| `23` | recharge le cache PostgREST |

> **Ordre important :** `14` à `16` **avant** `21`. Entre-temps la connexion accepte
> encore les anciens codes en clair : pas de coupure de service.

### Confirmation d'email (lot 1 — à faire par le propriétaire)
Supabase → **Authentication → Providers → Email** → activer **Confirm email**.
Puis, avant la mise en production, vérifier **Authentication → URL Configuration**
(URL du site Netlify) pour que les liens de confirmation pointent au bon endroit.
