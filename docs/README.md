# Documentation de Box WiFi

Tableau de bord local et diagnostic pour la box fibre **ZTE F680** (Orange). Il lit la box,
explique ce qui ralentit le réseau et applique les corrections en un clic, avec confirmation,
vérification et annulation.

| Document | Contenu |
|---|---|
| [fonctionnalites.md](fonctionnalites.md) | **Ce qui est implémenté**, page par page |
| [demarche.md](demarche.md) | **Comment ça a été fait** : du « routeur lent » au tableau de bord, avec les mesures |
| [architecture.md](architecture.md) | Organisation du code, cycle de lecture, cache, API locale |
| [protocole-box.md](protocole-box.md) | Comment parler à la box : connexion, lecture, écriture signée, pièges |
| [diagnostic.md](diagnostic.md) | Règles du diagnostic, seuils, choix du canal |
| [modifications.md](modifications.md) | Chaque action sur la box : champs envoyés, garde-fous, annulation |
| [securite.md](securite.md) | Mots de passe, accès, données qui sortent du réseau |
| [tests.md](tests.md) | Ce qui a été vérifié, comment, et ce qui ne l'est pas encore |
| [reste-a-faire.md](reste-a-faire.md) | **Ce qui reste** : priorités, fonctions de la box à exposer, limites connues |
| [../prd/README.md](../prd/README.md) | **PRD** des fonctionnalités à faire : un fichier par fonctionnalité, ordre conseillé, règles pour l'IA qui implémente |

## En bref

- **Lancer** : `npm start` (ou double-clic sur `Box WiFi.command`), puis http://localhost:8686.
- **Configurer** : `.env` (voir `.env.example`).
- **Pages** :
  - Réseau : Vue d'ensemble, Diagnostic, WiFi, Appareils, Box et répéteur ;
  - Contrôle : Blocages, Filtre de sites ;
  - Outils : Mesures, Historique.
- **Code** : `server.mjs` + 5 modules dans `lib/`, interface dans `public/`, environ 2 800 lignes,
  aucune dépendance.
