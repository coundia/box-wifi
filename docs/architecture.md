# Architecture

## Vue générale

```
 Navigateur (page web)                Serveur local (Node, 127.0.0.1:8686)            Box ZTE F680
 ─────────────────────               ─────────────────────────────────────           ──────────────
 public/index.html  ──GET /api/state──▶ server.mjs ──▶ lib/box.mjs ──▶ lib/router.mjs ──HTTPS──▶ 192.168.1.1
 public/app.js      ◀──── JSON ───────   │              (lecture)       (session, file,
 public/style.css                        │                               cache, signature)
                    ──POST /api/action─▶ │ ──▶ lib/actions.mjs ─────────┘
                                         │
                                         ├──▶ lib/diagnose.mjs  (règles → constats)
                                         └──▶ lib/local.mjs     (ping, scan WiFi, test de débit)
```

La page ne parle jamais directement à la box. Seul le serveur a le mot de passe (dans `.env`).

## Fichiers

| Fichier | Lignes | Rôle |
|---|---|---|
| `server.mjs` | ~200 | Serveur HTTP : fichiers statiques, API, lecture en arrière-plan, arrêt propre (déconnexion de la box) |
| `lib/router.mjs` | ~260 | Client de la box : connexion, session unique, file d'attente, cache, lecture XML, écriture signée |
| `lib/box.mjs` | ~240 | Lit les points de données de la box et les met en forme (appareil, WAN, radios, SSID, appareils, répéteur, ports, blocages, filtre de sites) |
| `lib/diagnose.mjs` | ~250 | Règles de diagnostic, choix du meilleur canal 2,4 GHz |
| `lib/actions.mjs` | ~350 | Modifications : validation, envoi, vérification, historique, annulation |
| `lib/local.mjs` | ~160 | Ping continu, scan WiFi macOS (`system_profiler`), test de débit Cloudflare, IP locales |
| `public/index.html` | ~280 | Squelette : barre latérale, 9 pages, fenêtre de confirmation |
| `public/app.js` | ~700 | Navigation, affichage, boutons, appels à l'API |
| `public/style.css` | ~370 | Mise en page, thèmes clair et sombre, version mobile |
| `public/manifest.webmanifest`, `sw.js`, icônes | | Installation comme application |
| `scripts/*.sh` | ~450 | Lancer, arrêter, relancer, surveiller le serveur (`_common.sh` : recherche de Node, du port et du processus, avec vérification que le processus est bien `node server.mjs` de ce dossier) |

Pas de framework ni de dépendance npm : uniquement les modules intégrés de Node
(`https`, `http`, `crypto`, `child_process`, `fs`, `os`) et du JavaScript standard côté page.

## Cycle de lecture

1. Au démarrage, le serveur lit la box une première fois (environ 6 à 9 s : connexion + ~20 requêtes).
2. Tant qu'une page est ouverte (requête depuis moins de 1 minute), il relit la box **toutes
   les 10 s en arrière-plan**.
3. `GET /api/state` renvoie **tout de suite** la dernière lecture (environ 1 ms), plus le ping,
   le scan WiFi et le diagnostic recalculé.
4. La page appelle `/api/state` toutes les 5 s quand elle est visible. Le bouton *Actualiser*
   envoie `?force=1`, qui vide le cache et attend une lecture fraîche.

### File d'attente et « vue courante »

La box n'autorise la lecture des données que pour la **dernière page (vue) ouverte**
(détails dans [protocole-box.md](protocole-box.md)). `ZteClient` envoie donc les requêtes
**une par une**, via une file d'attente faite d'une chaîne de promesses. Il retient la vue
courante, et `readBox()` regroupe les lectures par vue pour limiter les changements de vue :
chaque changement coûte une page HTML de 15 à 75 Ko à la box.

### Cache

Chaque point de données a une durée de vie adaptée à sa fréquence de changement :

| Point de données (vue) | Durée |
|---|---|
| état, topologie (`statusMgr`, `mmTopology`) | 10 s |
| clients WiFi (`localNetStatus`) | 15 s |
| ports, WAN | 30 s |
| SSID, liste LAN, contrôle parental, filtres | 60 s |
| DHCP | 120 s |
| réglages radio, band steering | 300 s |

Toute modification vide le cache.

### Connexion TLS gardée ouverte

La box met environ 0,3 s à établir une connexion HTTPS. Un `https.Agent` avec `keepAlive`
et `maxSockets: 1` réutilise la même connexion. Le certificat est auto-signé : il est accepté
(`rejectUnauthorized: false`), uniquement pour 192.168.1.1.

## API locale

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/state` (`?force=1`) | Dernière lecture : `box`, `ping`, `scan`, `findings`, `advice`, `speed`, `speedHistory`, `history`, `router` |
| GET | `/api/ping` | Statistiques de ping seules |
| POST | `/api/speedtest` | Lance un test de débit (un seul à la fois) |
| POST | `/api/action` | `{ type, params }` : applique une modification |
| POST | `/api/undo` | `{ id }` : annule une modification de l'historique |

Les POST de modification exigent `Content-Type: application/json`. Toute requête venant d'une
autre origine que `localhost` / `127.0.0.1` est refusée (403).

## Mesures locales (`lib/local.mjs`)

- **Ping** : `ping -c 1` toutes les 3 s vers la box et 1.1.1.1. Garde les 100 derniers
  résultats et calcule moyenne, min, max, 90e centile, variation et pertes.
- **Scan WiFi** : `system_profiler SPAirPortDataType -json`, toutes les 60 s, en arrière-plan.
  Il donne le canal, le signal, le bruit et le débit du lien du Mac, plus les canaux et signaux
  des réseaux voisins. macOS masque les noms des réseaux sans autorisation de localisation, ce qui ne gêne pas
  ici.
- **Test de débit** : téléchargement depuis `speed.cloudflare.com/__down` pendant 8 s
  au plus, puis envoi de 8 Mo vers `__up`.
- **IP de ce Mac** : `os.networkInterfaces()`, pour reconnaître « ce Mac » dans la liste des
  appareils.

## Interface (`public/`)

- **Navigation** : d'après `location.hash`. `PAGES` dans `app.js` associe chaque page à son titre
  et à son sous-titre. Les `<section class="page" data-page>` sont affichées ou masquées.
- Les fonctions `render*()` remplissent toutes les pages à chaque lecture, même les pages masquées. C'est peu coûteux et le changement
  de page est instantané.
- **Sécurité de l'affichage** : tout texte venant de la box (noms d'appareils, SSID…) passe par
  `esc()` avant d'être inséré en HTML.
- **Boutons d'action** : chaque bouton porte sa description en JSON (`data-act`). Un seul
  gestionnaire ouvre la fenêtre de confirmation, appelle `/api/action`, affiche le résultat
  et relit la box.
- **Ajouter une page** : un lien `data-page` dans `<nav>`, une `<section class="page" data-page>`,
  une entrée dans `PAGES`, et une fonction `render…()` appelée depuis `render()`.
