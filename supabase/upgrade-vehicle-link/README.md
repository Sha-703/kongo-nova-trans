# Lien voiture ↔ dépositaire

À exécuter **une fois**, dans l'ordre, dans l'éditeur SQL de Supabase.
Chaque fichier contient **une seule instruction** (l'éditeur n'exécute que le texte sélectionné / au curseur).

| Fichier | Rôle |
| --- | --- |
| `01-add-column.sql` | ajoute `depositors.vehicle_id` |
| `02-unique-index.sql` | un véhicule = un seul dépositaire par garage |
| `03-drop-create-depositor.sql` | retire l'ancienne fonction |
| `04-function-create-depositor.sql` | nouvelle fonction de création |
| `05-drop-update-depositor.sql` | retire l'ancienne fonction |
| `06-function-update-depositor.sql` | nouvelle fonction de modification |
| `07-grant-owner-functions.sql` | droits du patron |
| `08-function-depositor-home.sql` | l'espace dépositaire reçoit sa voiture |
| `09-function-add-deposit.sql` | dépôt lié automatiquement à la voiture |
| `10-function-add-withdrawal.sql` | sortie liée automatiquement à la voiture |
| `11-drop-platform-save-depositor.sql` | retire l'ancienne fonction superadmin |
| `12-function-platform-save-depositor.sql` | nouvelle fonction superadmin |
| `13-grant-platform-save-depositor.sql` | droits superadmin |
| `14-function-platform-detail.sql` | détail garage avec voitures attribuées |
| `15-reload-cache.sql` | recharge le cache PostgREST |

Après exécution : incrémenter / recharger l'application (2 fois) pour vider le cache du service worker.
