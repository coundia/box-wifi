# Fonctionnalités implémentées

Tableau de bord local (http://localhost:8686) pour la box **ZTE F680** fournie par Orange
(« Livebox Fibre »). Tout tourne sur le Mac : un petit serveur Node lit la box, et une page web
l'affiche. L'interface est en français et suit le thème clair ou sombre du système.

La navigation se fait par une barre latérale. Chaque page a sa propre adresse (`#/nom`).

## Réseau

### Vue d'ensemble (`#/`)
- Synthèse : « N points ralentissent votre réseau » et le plus important d'entre eux.
- Six chiffres clés :
  - **Internet** : connecté ou coupé, IP publique, durée de connexion ;
  - **Débit internet** : bouton de test ;
  - **Réponse de la box** et **réponse d'internet** : en millisecondes, avec mini-graphique ;
  - **Box** : processeur et mémoire en barres, durée depuis l'allumage ;
  - **Appareils** : répartition 2,4 GHz / 5 GHz / câble, nombre de bloqués.
- **À corriger en priorité** : les 4 premiers problèmes, avec leur bouton de correction.

### Diagnostic (`#/diagnostic`)
- Tous les constats, du plus grave au moins grave. Les niveaux sont *Critique*, *À corriger*, *Conseil* et *OK*.
- Pour chacun : explication chiffrée, étapes pour corriger, chemin dans l'interface officielle
  et, quand c'est possible, un bouton qui applique la correction.
- Les points en ordre sont regroupés dans « ✓ N points en ordre ».
- Règles et seuils : voir [diagnostic.md](diagnostic.md).

### WiFi (`#/wifi`)
- Une carte par radio (2,4 et 5 GHz) :
  - canal utilisé et largeur ;
  - réglage automatique ou fixe ;
  - norme (WiFi 4/5) et puissance ;
  - nombre d'appareils ;
  - réseaux diffusés avec leur sécurité, en orange si elle est faible.
- Choix manuel du canal 2,4 GHz (automatique ou 1 à 13 ; ★ marque 1, 6 et 11).
- **Carte des canaux 2,4 GHz** : une arche par réseau vu par le Mac, la hauteur suit la force du signal.
  Votre box est en violet, les voisins en gris, le canal conseillé en pointillés verts.

### Appareils (`#/appareils`)
- Tous les appareils de la box et du répéteur :
  - nom, adresse MAC, IP ;
  - bande (2,4 GHz, 5 GHz ou câble) et réseau WiFi ;
  - point d'accès (box ou répéteur) ;
  - signal en barres (dBm + qualité), vitesse du lien, durée de connexion ;
  - accès internet.
- Ce Mac est mis en évidence (« ce Mac »). Les appareils bloqués sont barrés en rouge.
- Filtres : Tous, 2,4 GHz, 5 GHz, Câble, Bloqués.
- Les adresses MAC privées (téléphones) sont reconnues et signalées.

### Box et répéteur (`#/box`)
- Réseau maillé : box → liaison (câble 1 Gbit/s ou WiFi + signal) → répéteur, avec le nombre
  d'appareils de chaque côté.
- Ports Ethernet LAN1 à LAN4 :
  - branché ou non, vitesse, appareil branché ;
  - interrupteur **Internet | TV** sur chaque port. Le côté actif est en couleur (vert : internet ; orange : réservé au décodeur TV d'Orange, connexion « TVO »). Un clic sur l'autre côté ouvre la confirmation ;
  - le côté **TV** est bloqué sur le port du répéteur (LAN3), qui doit garder internet ;
  - la confirmation prévient si un appareil branché va perdre internet.
- Fiche de la box : modèle, logiciel, matériel, date du logiciel, IP publique, passerelle, DNS.
- Bouton **Redémarrer la box** (avec confirmation).

## Contrôle

### Blocages (`#/blocages`)
- **Bloquer un appareil connecté** : liste déroulante et bouton.
- **Blocages enregistrés dans la box** : toutes les fiches du contrôle parental, connectées ou
  non. Pour chacune : actif ou inactif, horaire, bouton Bloquer ou Débloquer.
- Bouton Bloquer/Débloquer aussi sur chaque ligne de la page Appareils.
- Un appareil bloqué reste connecté au WiFi et au réseau local, mais n'a plus internet.
- Détails : voir [modifications.md](modifications.md#blocage-dappareils).

### Filtre de sites (`#/sites`)
- État du filtre de la box (actif ou non, liste noire ou blanche).
- Liste des adresses, avec un bouton **Retirer**.
- Formulaire **Ajouter un site** (adresse + nom facultatif de 10 caractères au plus).

## Outils

### Mesures (`#/mesures`)
- **Test de débit** depuis le Mac : réception et envoi, vers les serveurs Cloudflare, environ 15 s.
  Les 10 derniers résultats sont gardés tant que le serveur tourne.
- **Temps de réponse** de la box (192.168.1.1) et d'internet (1.1.1.1) : graphique des
  2 dernières minutes, moyenne, min/max, 90e centile, variation, pertes.

### Historique (`#/historique`)
- Chaque modification faite depuis le tableau de bord : date, description, état (*vérifiée*,
  *non confirmée*, *annulée*) et bouton **Annuler**.

## Corrections en un clic

| Bouton | Où | Effet sur la box |
|---|---|---|
| Passer en canal N | Diagnostic, Vue d'ensemble | 2,4 GHz en canal fixe N, 20 MHz |
| Canal + Appliquer | WiFi | canal 2,4 GHz au choix ou automatique |
| Passer en WPA2-AES | Diagnostic | sécurité WPA2 + AES, même nom et mot de passe |
| Désactiver « réseau » | Diagnostic | coupe un réseau WiFi peu utilisé |
| Bloquer / Débloquer | Appareils, Blocages | contrôle parental « Ban Internet Access » |
| Ajouter / Retirer | Filtre de sites | liste d'adresses du filtre |
| Rendre internet à LANx | Diagnostic | retire le port de la connexion TV d'Orange : il a internet comme LAN2/LAN3 |
| Interrupteur Internet / TV | Box et répéteur (chaque port) | bascule le port entre internet et la connexion TV d'Orange (« TVO ») |
| Redémarrer la box | Box et répéteur | redémarrage (3 à 5 min sans internet) |

Chaque bouton passe par une confirmation qui dit qui sera coupé et combien de temps. Le
changement est ensuite vérifié par relecture de la box et noté dans l'historique.

## Lancer et installer

- `npm start` ou double-clic sur `Box WiFi.command`, qui ouvre le navigateur (le serveur reste au
  premier plan).
- **Scripts de `scripts/`** pour le faire tourner en arrière-plan : `start.sh`, `stop.sh`,
  `restart.sh`, `status.sh`, `logs.sh`, `open.sh` (aussi `npm run start:bg`, `npm stop`,
  `npm restart`, `npm run status`, `npm run logs`). Détails dans le [README](../README.md#scripts--lancer-arrêter-surveiller).
- Installable comme application dans Brave ou Chrome (manifeste + service worker) : elle
  s'ouvre alors dans sa propre fenêtre. Le serveur doit tourner.
- Aucune dépendance : Node.js 21 ou plus récent suffit.
