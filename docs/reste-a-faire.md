# Ce qui reste à faire

Classé par priorité. Chaque point dit pourquoi, et où intervenir dans le code.

Chaque fonctionnalité est détaillée dans un PRD prêt à implémenter : voir
[`prd/README.md`](../prd/README.md) (un fichier par fonctionnalité, avec les règles communes pour
l'IA qui implémente).

## Priorité 1 : terminer et sécuriser l'existant

| Tâche | Pourquoi | Où |
|---|---|---|
| **Appliquer pour de vrai le canal 2,4 GHz conseillé** (bouton du diagnostic) | principale cause restante de lenteur en 2,4 GHz ; le bouton n'a jamais servi sur la vraie box | page Diagnostic ; vérifier ensuite que le répéteur suit la box |
| **Passer CND2 en WPA2-AES** (bouton du diagnostic) | TKIP est obsolète et peut brider des appareils ; jamais appliqué pour de vrai | page Diagnostic ; garder l'annulation sous la main si un vieil appareil ne se reconnecte plus |
| **Mettre les tests dans le dépôt** (`test/`, `node --test`) | les tests (fausse box, essais sans effet) sont restés dans un dossier temporaire | fausse box : objet `router` avec `get()`/`post()` en mémoire ; voir [tests.md](tests.md) |
| **Bouton « Libérer la session »** | la box n'accepte qu'une session : ouvrir l'interface officielle déconnecte le tableau de bord, et inversement | `ZteClient.logout()` + une pause de la lecture en arrière-plan dans `server.mjs` |

## Priorité 2 : confort

| Tâche | Détail |
|---|---|
| **Démarrage automatique** | un LaunchAgent macOS (`~/Library/LaunchAgents/…plist`) qui lance `node server.mjs` à l'ouverture de session. L'application installée fonctionnerait alors sans lancer le serveur à la main |
| **Garder l'historique des mesures** | débits et pings sont en mémoire (perdus au redémarrage, ping limité à 2 min). Les écrire dans un fichier (`mesures.json`) et tracer des courbes sur 24 h / 7 jours |
| **Mot de passe dans le trousseau macOS** | au lieu de `.env` en clair : `security add-generic-password` / `find-generic-password` |
| **Jeton pour l'API locale** | aujourd'hui, tout programme du Mac peut appeler `/api/action`. Un jeton aléatoire, créé au démarrage et transmis à la page, fermerait cette porte |
| **Noms des fabricants** | deviner « Samsung », « Apple »… à partir des 3 premiers octets de la MAC (table OUI), sauf pour les adresses privées |
| **Renommer un appareil** dans le tableau de bord | noms locaux (fichier JSON) pour remplacer « Inconnu » et « Appareil sans nom » |

## Priorité 3 : fonctions de la box pas encore exposées

Pour chacune, il faut d'abord lire la page de la box (vue + point de données), puis écrire et tester
l'action comme dans [modifications.md](modifications.md#ajouter-une-action).

| Fonction | Vue de la box | Remarque |
|---|---|---|
| **Blocage à horaires** (ex. coupure la nuit) | `parentCtrl` | les champs `Week`, `StartHour`… existent déjà ; il manque l'interface pour les régler |
| **Activer/désactiver le filtre de sites**, changer de mode | `filterCriteria` → `firewall_filterglobal_lua.lua` | attention : passer en **liste blanche** coupe tous les sites non listés |
| **Choix du canal 5 GHz** | `wlanBasic` | les canaux 52 à 144 sont « DFS » (radar) : la box peut en changer seule |
| **Band steering** (un seul nom pour 2,4 et 5 GHz) | `wifibandsteer` | demande en général le même nom et le même mot de passe sur les deux bandes. Renommer CND5 obligerait chaque appareil en 5 GHz à se reconnecter |
| **Redirection de ports** | `portForwarding` | |
| **Baux DHCP fixes** (IP réservées) | `lanMgrIpv4` | lecture déjà en place (noms d'hôtes) |
| **Réseau invité** | `wlanBasic` (CND1 isolé : `VapIsolationEnable=1`) | CND1 sert d'ailleurs à au moins un appareil (« icnd-11 ») |
| **WPS, DDNS, heure (SNTP)** | `wps`, `ddns`, `sntp` | |
| **Téléphonie (VoIP)** | `voipStatus` | état de la ligne |
| **Ping / traceroute depuis la box** | `networkDiag` | utile pour distinguer un problème WiFi d'un problème de ligne |

Ne pas toucher sans demande explicite : la **liste blanche MAC du pare-feu** et le **filtre MAC
du WiFi**. Activés, ils coupent tous les appareils absents de leur liste.

## Priorité 4 : diagnostic plus fin

| Idée | Détail |
|---|---|
| Canal et clients du **répéteur** | la topologie donne les clients du répéteur, mais pas son canal ni le réseau WiFi utilisé |
| **Débit de l'abonnement** | savoir si 13 Mbit/s est la limite de l'offre ou celle du WiFi. Comparer avec un test en 5 GHz ou en câble, et laisser l'utilisateur saisir son débit souscrit |
| **Alertes** | notification macOS si la fibre tombe, si un appareil inconnu se connecte ou si un appareil bloqué change d'adresse MAC |
| **Historique des constats** | savoir depuis quand un problème existe et s'il revient |
| **Bascule du Mac en 5 GHz** | `networksetup -setairportnetwork en0 CND5` si le mot de passe est déjà dans le trousseau |

## Limites connues

- Testé sur une seule box : **ZTEGF680, logiciel ZTEGF680610SN**. Un autre logiciel peut changer
  les noms de pages ou de champs.
- Le scan WiFi et la carte des canaux ne marchent que sur **macOS** (`system_profiler`).
- La carte des canaux ne voit que ce que capte le Mac, à l'endroit où il se trouve.
- Un téléphone qui change d'**adresse MAC privée** échappe au blocage.
- Le ping vise 1.1.1.1 et le test de débit Cloudflare : ces cibles sont écrites en dur.
- L'interface est en français uniquement.
