# PRD-06 : Mot de passe de la box dans le trousseau macOS

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | S | — | — |

## Problème

Le mot de passe d'administration de la box est en clair dans `.env`. Les droits du fichier
(`600`) le protègent des autres comptes, mais pas d'une sauvegarde ou d'un partage accidentel du
dossier.

## Objectif (une seule responsabilité)

Lire le mot de passe dans le **trousseau macOS**, et garder `.env` comme solution de repli.

## Hors périmètre

- Chiffrer d'autres fichiers.
- Gérer plusieurs box.

## Exigences fonctionnelles

- **EF-1** : ordre de lecture du mot de passe au démarrage :
  1. variable `ROUTER_PASS` si elle est définie (compatibilité) ;
  2. sinon le trousseau : service `box-wifi`, compte `<ROUTER_USER>@<ROUTER_HOST>` ;
  3. sinon, arrêt avec le message « Mot de passe introuvable : lancez `npm run mot-de-passe` ».
- **EF-2** : `npm run mot-de-passe` enregistre ou remplace le mot de passe dans le trousseau. La
  saisie est **masquée** et ne passe jamais par les arguments d'une commande, qui seraient
  visibles dans la liste des processus.
- **EF-3** : au démarrage, le serveur indique la source (« mot de passe : trousseau » ou
  « mot de passe : .env »), jamais la valeur.
- **EF-4** : si le mot de passe vient de `.env` et que le trousseau est disponible, le serveur
  suggère la migration dans son message de démarrage. Il ne la fait jamais tout seul.

## Conception technique

- Créer `lib/secret.mjs` :
  - `lireMotDePasse({ user, host, env })` ;
  - lecture : `execFile('security', ['find-generic-password', '-s', 'box-wifi', '-a', compte, '-w'])` ;
  - code de sortie 44 = absent.
- `scripts/mot-de-passe.mjs` :
  - lancer `security add-generic-password -U -s box-wifi -a <compte> -w` **sans valeur**, avec
    `stdio: 'inherit'`. `security` demande alors le mot de passe lui-même, en masqué ;
  - à la fin, proposer à l'utilisateur de retirer `ROUTER_PASS` de `.env`. Ne pas le faire sans
    son accord.
- `server.mjs` : remplacer la lecture directe de `process.env.ROUTER_PASS` par `lireMotDePasse`.
- Hors macOS : uniquement `.env` (pas de `security`).

## Garde-fous

- Le mot de passe ne doit apparaître dans aucun journal, aucune réponse de l'API, aucun message
  d'erreur.
- Ne jamais modifier `.env` automatiquement.

## Plan de test

1. Unitaire : `lireMotDePasse` avec un `execFile` simulé (présent, absent avec code 44, erreur),
   et la priorité de `ROUTER_PASS`.
2. Réel :
   - `npm run mot-de-passe` ;
   - retirer `ROUTER_PASS` de `.env` (avec l'accord de l'utilisateur) ;
   - relancer : connexion OK, message « trousseau » ;
   - remettre l'état d'origine si l'utilisateur le souhaite.
3. `ps aux | grep security` pendant la saisie : le mot de passe ne doit pas apparaître.

## Critères d'acceptation

- [ ] Le serveur fonctionne avec un `.env` sans `ROUTER_PASS`.
- [ ] `.env.example`, README et `docs/securite.md` décrivent les deux méthodes.

## Pièges connus

- La première lecture depuis un LaunchAgent (PRD-04) peut afficher une demande d'accès au
  trousseau : l'utilisateur doit cliquer « Toujours autoriser ».
