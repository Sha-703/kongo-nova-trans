# Générer l'APK Android avec PWABuilder

Guide pas à pas pour transformer **Kongo Nova Trans** en application Android (APK/AAB)
avec [PWABuilder](https://www.pwabuilder.com). Le projet est déjà préparé ; il reste à
respecter l'ordre des étapes.

---

## 1. Prérequis (déjà remplis dans le projet)

- ✅ Application **PWA** : manifeste, icônes 192/512 + maskable, service worker.
- ✅ `manifest.webmanifest` complet : `name`, `short_name`, `start_url: "./#/depositaire"`,
  `scope: "./"`, `display: standalone`, couleurs, `prefer_related_applications: false`.
- ✅ Service worker à la racine (`sw.js`) avec gestion hors-ligne.
- ✅ `netlify.toml` : site statique sans build, en-têtes `manifest` et `assetlinks.json`.
- ✅ Dossier `.well-known/` prêt pour le fichier `assetlinks.json`.

## 2. Le site doit être en ligne en HTTPS

PWABuilder analyse une **URL publique**, pas un dossier local.

1. Déploie sur Netlify (connexion au dépôt GitHub, `netlify.toml` déjà présent).
2. Vérifie que `https://TON-SITE.netlify.app` affiche bien la page de connexion.
3. Vérifie que `https://TON-SITE.netlify.app/manifest.webmanifest` s'ouvre (JSON).
4. Vérifie que `https://TON-SITE.netlify.app/sw.js` s'ouvre (code JS).

> Sans HTTPS public et fonctionnel, PWABuilder ne peut pas générer l'APK.

## 3. Analyser l'app sur PWABuilder

1. Va sur **https://www.pwabuilder.com**.
2. Colle l'URL **racine** du site (ex. `https://kongo-nova-trans.netlify.app`), sans `#/...`.
3. Clique sur **Start**.
4. Contrôle le rapport :
   - **Manifest** : OK, avec `start_url` = `./#/depositaire`
   - **Service Worker** : OK
   - **HTTPS** : OK
   - **Icons** : 192 et 512 présents
5. Clique sur **Package for stores** → **Android**.

## 4. Réglages du package Android

Dans l'assistant PWABuilder :

| Champ | Valeur conseillée |
| --- | --- |
| **Package ID** | `app.netlify.kongo_nova_trans.twa` (tel que généré par PWABuilder ; unique sur Play) |
| **App name** | Kongo Nova Trans |
| **Version name** | `1.0.0` |
| **Version code** | `1` |
| **Signing key** | **Create new** (génère une clé) |

> ⚠️ **Conserve précieusement la clé de signature** (fichier `.keystore`) et ses mots de
> passe. Sans elle, tu ne pourras plus publier de mise à jour sur Google Play. Sauvegarde-la
> dans un gestionnaire de mots de passe / un stockage sécurisé.

Télécharge ensuite :
- **APK** → pour installer directement sur un téléphone (test / distribution directe) ;
- **AAB** → pour Google Play ;
- **`assetlinks.json`** → fourni par PWABuilder avec l'empreinte SHA-256 de ta clé.

## 5. Héberger `assetlinks.json` (indispensable)

Sans ce fichier, l'APK s'ouvre **avec la barre d'adresse** du navigateur (mauvaise expérience).
Avec le bon fichier, l'app s'ouvre en plein écran comme une vraie app native (TWA).

1. Ouvre le `.well-known/assetlinks.json` du projet.
2. Remplace son contenu par **celui fourni par PWABuilder**, ou mets à jour :
   - `package_name` → le Package ID de l'APK (`app.netlify.kongo_nova_trans.twa`) ;
   - `sha256_cert_fingerprints` → l'empreinte SHA-256 de ta clé (fournie par PWABuilder).
3. Commit + push → Netlify redéploie.
4. Vérifie dans le navigateur :
   `https://TON-SITE.netlify.app/.well-known/assetlinks.json`
   → doit renvoyer le JSON (HTTP 200), pas une page 404.

Le fichier du projet est un **modèle** : tant que l'empreinte n'est pas remplacée,
la barre d'adresse restera visible.

## 6. Installer / tester l'APK

- **Sur le téléphone** : transfère l'APK, autorise « Installer des applications inconnues »
  pour le gestionnaire de fichiers, puis installe.
- **Via USB (débogage)** : `adb install kongo-nova-trans.apk`.
- Ouvre l'app : elle doit démarrer en plein écran, **directement sur « Connexion dépositaire »** (`#/depositaire`), sans barre d'adresse.
- Le dépositaire saisit son adresse email et son code (les données viennent de Supabase, comme sur le web).

## 6.1 Page de départ et accès à l'espace patron

Une **seule APK / un seul manifeste** (`manifest.webmanifest`) :

- **Départ** : `"start_url": "./#/depositaire"` → l'APK s'ouvre sur la connexion dépositaire.
- Pour changer la page de départ plus tard, il suffit de modifier `start_url` dans `manifest.webmanifest` (ex. `"./"` pour `#/login`, ou `"./#/dashboard"`), puis **régénérer l'APK** : ce champ est figé dans l'APK à la génération.
- **Accès discret au patron** : sur la page `#/depositaire` (ou la racine du site), **Ctrl + Espace** ou **5 clics rapides sur « Kongo Nova Trans »** (en moins de 2,5 s entre deux clics) → ouverture de `#/login` (email + mot de passe). Aucun lien visible ne révèle cet accès aux dépositaires. Depuis `#/login`, **Ctrl + Espace** ouvre la console superadmin.
- Le lien web envoyé aux dépositaires reste `https://kongo-nova-trans.netlify.app/#/depositaire` + email + code.

## 7. Publier sur Google Play (optionnel)

1. Crée un compte développeur Google Play (frais unique).
2. Crée une app, téléverse le **AAB**.
3. Renseigne : fiche Play (nom, description, **captures d'écran**), politique de
   confidentialité, classification du contenu, sécurité des données.
4. Google vérifie et publie.

> Les captures d'écran et la politique de confidentialité ne servent **pas** à générer
> l'APK : seulement à la fiche Play.

---

## Dépannage

| Problème | Cause / solution |
| --- | --- |
| La barre d'adresse reste visible | `assetlinks.json` absent/incorrect, mauvais `package_name`, empreinte qui ne correspond pas, ou fichier non déployé. |
| `/.well-known/assetlinks.json` renvoie 404 | Le fichier n'est pas déployé (vérifier le dossier `.well-known` dans le dépôt) ou Netlify n'a pas redéployé. |
| PWABuilder : « Manifest not found » | URL saisie avec `#/...` ou site non déployé ; utiliser l'URL racine `https://kongo-nova-trans.netlify.app`. |
| L'APK s'ouvre sur `#/login` au lieu de `#/depositaire` | Ancien manifeste en cache ou APK généré avant la modification : vérifier `manifest.webmanifest` (`start_url: "./#/depositaire"`) puis régénérer l'APK. |
| Comment accéder à l'espace patron depuis l'APK ? | Cliquer **5 fois de suite** sur « Kongo Nova Trans » sur la page `#/depositaire` → `#/login`. |
| PWABuilder : « Icons missing » | Vérifier `icons/icon-192.png` et `icons/icon-512.png` accessibles en HTTPS. |
| PWABuilder : « Failed. Status code 500 — Couldn't find a suitable base image » | **Bug côté PWABuilder** (service de génération d'images / DNS) depuis le 3/12/2026, même avec des icônes 512×512 et 1024×1024 valides. Ne pas modifier le manifeste. Réessayer plus tard, ou choisir la cible **Android** pour un APK. |
| « App not installed » | Désinstaller l'ancienne version, vérifier la signature, ou réinstaller l'APK. |
| Page blanche dans l'app | Vérifier que le site HTTPS fonctionne dans Chrome sur le même téléphone. |
| Mise à jour refusée sur Play | La clé de signature a changé : réutiliser la **même** clé `.keystore`. |

## À retenir

- **APK** = installation directe ; **AAB** = Play Store.
- La clé de signature est **le** secret à ne jamais perdre.
- `assetlinks.json` = plein écran sans barre d'adresse.
- Les données restent dans **Supabase** ; l'APK n'est qu'une coquille autour du site.
