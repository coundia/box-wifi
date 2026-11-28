# Box WiFi

Tableau de bord local pour la box **ZTE F680 (Livebox Fibre Orange)** : état de la fibre,
du WiFi, des appareils et du répéteur, avec un **diagnostic** qui explique ce qui ralentit
le réseau et comment le corriger.

Il remplace la lecture de l'interface officielle (lente) : le serveur garde une seule session
ouverte avec la box, relit les données en arrière-plan et la page s'affiche immédiatement.

## Documentation

Tout est détaillé dans [`docs/`](docs/README.md) : fonctionnalités, démarche, architecture,
protocole de la box, diagnostic, modifications, sécurité, tests et ce qui reste à faire.
Les fonctionnalités à venir sont décrites une par une dans [`prd/`](prd/README.md).

## Lancer

Double-cliquer sur **`Box WiFi.command`**, ou dans un terminal :

```bash
npm start
```

Puis ouvrir <http://localhost:8686>. Node.js 21 ou plus récent est nécessaire, sans autre dépendance.

### Scripts : lancer, arrêter, surveiller

`npm start` garde le serveur au premier plan : fermer le terminal l'arrête. Pour le laisser
tourner **en arrière-plan** et le piloter, utiliser les scripts de [`scripts/`](scripts) :

| Script | Commande npm | Effet |
|---|---|---|
| `scripts/start.sh [--open] [--fg]` | `npm run start:bg` | lance le serveur en arrière-plan (`--open` ouvre le navigateur, `--fg` reste au premier plan) |
| `scripts/stop.sh` | `npm stop` | arrête le serveur et **libère la session de la box** (interface officielle utilisable) |
| `scripts/restart.sh [--open]` | `npm restart` | arrêt puis démarrage |
| `scripts/status.sh` | `npm run status` | en marche ou arrêté, PID, adresse, durée (code de sortie 3 si arrêté) |
| `scripts/logs.sh [-n N] [-f]` | `npm run logs -- -f` | affiche ou suit le journal `data/serveur.log` |
| `scripts/open.sh` | `npm run open` | ouvre le tableau de bord, en lançant le serveur au besoin |

- Chaque script a une aide : `scripts/start.sh --help`.
- Ils reconnaissent aussi un serveur lancé à la main (`npm start`, `Box WiFi.command`).
- Ils ne touchent **jamais** à un autre programme qui utiliserait le même port.
- Le PID et le journal sont dans `data/` (ignoré par git). Le journal est tourné au-delà de 1 Mo.

**En faire une app de bureau** : dans Brave ou Chrome, ouvrir <http://localhost:8686>, puis
menu ⋮ › *Caster, enregistrer et partager* › *Installer la page en tant qu'application*
(ou l'icône d'installation dans la barre d'adresse). L'app s'ouvre alors dans sa propre fenêtre
et apparaît dans le Launchpad. Le serveur doit tourner pour qu'elle affiche des données.

## Pages

La barre latérale donne accès à chaque partie (adresse `#/nom` dans l'URL, pratique en favori) :

| Groupe | Page | Contenu |
|---|---|---|
| Réseau | **Vue d'ensemble** | état général, chiffres clés, problèmes à corriger en priorité |
| | **Diagnostic** | tous les constats avec explications et boutons de correction |
| | **WiFi** | radios 2,4 / 5 GHz, réseaux diffusés, choix du canal, carte des canaux voisins |
| | **Appareils** | tout ce qui est connecté (filtres : bande, câble, bloqués) |
| | **Box et répéteur** | réseau maillé, ports Ethernet, informations et redémarrage de la box |
| Contrôle | **Blocages** | bloquer un appareil, fiches de blocage enregistrées dans la box |
| | **Filtre de sites** | sites interdits (ou autorisés) pour tout le réseau |
| Outils | **Mesures** | test de débit et historique, temps de réponse de la box et d'internet |
| | **Historique** | modifications faites depuis le tableau de bord, avec annulation |

Les pastilles de la barre latérale indiquent le nombre de problèmes, d'appareils, de blocages
actifs et de sites filtrés. Sur un écran étroit, la barre latérale devient une barre en haut.

Pour ajouter une page : un lien `data-page` dans `<nav>`, une `<section class="page" data-page>`
dans `public/index.html`, et son titre dans `PAGES` (`public/app.js`).

## Configuration

Les identifiants de la box sont dans `.env` (lisible par votre seul compte), modèle dans `.env.example` :

```
ROUTER_HOST=192.168.1.1
ROUTER_USER=user
ROUTER_PASS=...
PORT=8686
```

## Corrections en un clic

Quand le diagnostic trouve un problème qui se règle sur la box, il propose un bouton :

| Bouton | Ce que la box fait |
|---|---|
| **Passer en canal N** | 2,4 GHz en canal fixe N, largeur 20 MHz (aussi réglable à la main dans la page WiFi) |
| **Passer en WPA2-AES** | sécurité du réseau en WPA2 + AES, même nom et même mot de passe |
| **Désactiver « réseau »** | coupe un réseau WiFi peu utilisé (refusé pour celui de ce Mac) |
| **Rendre internet à LANx** | retire un port de la connexion TV d'Orange (« TVO ») : il a internet comme LAN2/LAN3 |
| **Redémarrer la box** | dans la page « Box et répéteur » ou si la box est saturée |

## Bloquer un appareil

Dans la liste des appareils, la colonne **Accès internet** a un bouton **Bloquer / Débloquer**.
Le blocage utilise le contrôle parental de la box (« Ban Internet Access », tous les jours,
00:00–23:59) : l'appareil reste connecté au WiFi et au réseau local mais n'a plus internet.

- Si la box a déjà une fiche pour cet appareil, elle est réactivée ; sinon une fiche est créée.
- Débloquer désactive la fiche sans la supprimer (comme dans l'interface officielle).
- La section « Blocages enregistrés dans la box » liste toutes les fiches, y compris celles
  des appareils absents, pour les rebloquer d'un clic.
- Impossible de bloquer ce Mac ou le répéteur depuis le tableau de bord.
- Limite : un téléphone qui change d'adresse MAC privée échappe au blocage.

## Filtre de sites

La page **Filtre de sites** affiche la liste d'adresses de la box (mode liste noire ou blanche,
actif ou non) et permet d'ajouter ou de retirer une adresse. La box limite le nom de chaque
entrée à 10 caractères ; au-delà elle refuse l'ajout, d'où la coupe automatique.

Chaque modification demande une confirmation qui explique l'impact. Le tableau de bord relit
ensuite la box pour vérifier qu'elle a bien appliqué le changement. Tout est noté dans
`historique.json` et chaque modification (sauf le redémarrage) a un bouton **Annuler**.

Les modifications passent par le même chemin que le bouton « Apply » de l'interface officielle :
seuls les champs modifiés sont envoyés (jamais les mots de passe WiFi), avec le jeton de la page
et la signature RSA que la box exige.

## Ce que fait l'outil (et ne fait pas)

- Il ne modifie la box que sur un clic confirmé dans la page.
- Il ne lit jamais la page qui contient les mots de passe WiFi.
- Le serveur n'écoute que sur `127.0.0.1` : les autres appareils du réseau n'y ont pas accès.
- Le ping, le scan WiFi et le test de débit sont faits depuis ce Mac. Seul le test de débit
  contacte un serveur extérieur (Cloudflare).
- La box n'accepte en général qu'une session d'administration à la fois : si l'interface
  officielle vous déconnecte, c'est normal ; fermez le tableau de bord pendant que vous l'utilisez.

## Organisation

| Fichier | Rôle |
|---|---|
| `lib/router.mjs` | Connexion à la box (SHA-256 + jeton), session, file d'attente, cache |
| `lib/box.mjs` | Lecture et mise en forme : fibre, radios, SSID, appareils, répéteur, ports |
| `lib/local.mjs` | Ping continu, scan WiFi macOS, test de débit |
| `lib/diagnose.mjs` | Règles de diagnostic et corrections proposées |
| `lib/actions.mjs` | Modifications (canal, sécurité, réseau, blocage, filtre de sites, redémarrage), vérification, historique, annulation |
| `server.mjs` | Serveur HTTP local + API `/api/state` |
| `public/` | Interface web (installable comme application) |
