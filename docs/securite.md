# Sécurité et données personnelles

## Mot de passe de la box

- Il est stocké **uniquement** dans `.env`, à la racine du projet. Les droits du fichier sont
  `600` (lisible par votre seul compte macOS), et le fichier est exclu de git par `.gitignore`.
  Vérifié sur GitHub : il n'y est pas.
- Il ne quitte jamais le serveur : la page web ne le reçoit pas.
- Vers la box, il part haché (`SHA-256(mot de passe + jeton)`), comme avec l'interface officielle.
- Pour le changer : modifier `ROUTER_PASS` dans `.env` puis relancer le serveur.

## Mots de passe WiFi

- La page de la box qui les contient (`wlan_wlansssidconf_lua.lua` en lecture) n'est **jamais
  lue**.
- Les modifications de sécurité ou d'activation d'un réseau envoient seulement les champs
  modifiés : aucun mot de passe WiFi n'est envoyé.
- Le serveur ne garde que le code de retour des réponses de la box à une modification. Ces
  réponses peuvent contenir des données sensibles : elles ne sont ni enregistrées ni transmises
  à la page.

## Accès au tableau de bord

- Le serveur écoute sur **`127.0.0.1` seulement**. Les autres appareils du réseau (téléphones,
  invités) ne peuvent pas l'ouvrir.
- Toute requête portant une origine autre que `localhost` ou `127.0.0.1` est refusée (403). Un
  site web ouvert dans le navigateur ne peut donc pas piloter la box à travers le tableau de
  bord.
- Les modifications exigent `Content-Type: application/json`, qu'un simple formulaire web ne
  peut pas envoyer d'un autre site.
- Les fichiers servis sont limités au dossier `public/` (les chemins avec `..` sont rejetés).
  `.env` n'est pas accessible par le serveur web : vérifié.
- Limite : un **programme** qui tourne sur le Mac peut appeler l'API sans restriction. Voir
  [reste-a-faire.md](reste-a-faire.md).

## Ce qui sort du réseau local

| Donnée | Destination | Quand |
|---|---|---|
| Test de débit (données aléatoires, aucune information personnelle) | `speed.cloudflare.com` | seulement sur clic « Lancer un test » |
| Ping (paquets ICMP) | `1.1.1.1` (Cloudflare) | toutes les 3 s tant que le serveur tourne |

Rien d'autre : pas de télémétrie, pas de police de caractères ni de script externe, pas de CDN.

## Modifications de la box

- Elles se font seulement sur un clic confirmé dans la page, jamais automatiquement.
- Chacune est validée, vérifiée, notée et annulable (voir [modifications.md](modifications.md)).
- Le tableau de bord refuse :
  - de couper le réseau ou l'accès internet de **ce Mac** ;
  - de bloquer **le répéteur** ;
  - de supprimer une fiche de contrôle parental **qu'il n'a pas créée**.
- Les filtres existants qui pourraient tout couper ne sont **jamais touchés** :
  - liste blanche MAC du pare-feu (désactivée) ;
  - filtre MAC du WiFi (désactivé).

## Données locales

| Fichier | Contenu | Dans git |
|---|---|---|
| `.env` | adresse, identifiant et mot de passe de la box | non |
| `historique.json` | modifications faites (adresses MAC et noms d'appareils) | non |
| `data/serveur.pid`, `data/serveur.log` | PID et journal du serveur lancé par `scripts/start.sh` (messages de démarrage et erreurs, jamais de mot de passe) | non |

L'historique des débits et des pings reste en mémoire et disparaît à l'arrêt du serveur.
