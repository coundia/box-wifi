# PRD-02 : Libérer la session de la box

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 1 (fondation) | S | — | — |

## Problème

La box n'accepte **qu'une session d'administration**. Tant qu'une page du tableau de bord est
ouverte, le serveur relit la box toutes les 10 s, et se reconnecte s'il a été déconnecté.
Résultat : l'utilisateur qui ouvre l'interface officielle (https://192.168.1.1) est déconnecté
en quelques secondes. Il ne peut pas l'utiliser sans arrêter le serveur.

## Objectif (une seule responsabilité)

Permettre de **mettre en pause** la connexion du tableau de bord à la box pendant une durée
donnée, puis de la reprendre.

## Hors périmètre

- Faire cohabiter deux sessions (impossible côté box).
- Détecter automatiquement que l'interface officielle est ouverte.

## Parcours utilisateur

1. Dans la barre latérale, sous « Interface officielle ↗ », un bouton **« Libérer la box »**.
2. Au clic : le serveur se déconnecte. Un bandeau apparaît en haut de chaque page :
   « Box libérée jusqu'à 16:45 : vous pouvez utiliser l'interface officielle. [Reprendre] ».
3. Le lien « Interface officielle ↗ » propose : « Libérer la box pendant 15 min et ouvrir
   l'interface officielle ? ». Oui : pause puis ouverture dans un nouvel onglet.
4. À l'échéance, ou sur « Reprendre », le serveur se reconnecte et relit la box.

## Exigences fonctionnelles

- **EF-1** : `POST /api/session/pause { minutes }` (de 1 à 120, 15 par défaut) :
  - appelle `router.logout()` ;
  - arrête les lectures en arrière-plan ;
  - répond `{ pausedUntil }`.
- **EF-2** : `POST /api/session/resume` lève la pause et lance `refresh()`.
- **EF-3** : pendant la pause :
  - `GET /api/state` renvoie la **dernière lecture** avec `paused: { until }` et ne se connecte
    jamais à la box, même avec `?force=1` ;
  - le ping, le scan WiFi et le test de débit continuent (ils ne touchent pas la box) ;
  - `POST /api/action` et `/api/undo` répondent **409** : « Box libérée : reprenez la connexion
    pour modifier ».
- **EF-4** : la pause se lève seule à l'échéance (minuterie côté serveur).
- **EF-5** : interface :
  - bouton dans `.side-foot` ;
  - bandeau (réutiliser `#banner` avec un style « info ») ;
  - boutons d'action grisés pendant la pause (classe `body.paused [data-act] { pointer-events: none; opacity: .5 }`) ;
  - la pastille d'état (`#live`) affiche « en pause ».

## Conception technique

- Créer `lib/session.mjs` avec une classe testable `SessionPause` :
  - méthodes `pause(minutes, now)`, `resume()`, `isPaused(now)` et propriété `until` ;
  - un rappel `onResume`.
- `server.mjs` :
  - `refresh()` ne fait rien si `pause.isPaused()` ;
  - la minuterie de 10 s le vérifie aussi ;
  - nouvelles routes avant le `404 /api/`. Même contrôle d'origine et de JSON que `/api/action`.
- `lib/router.mjs` : s'assurer que `logout()` remet `loggedIn = false`, vide `cookies` et
  `currentView`, et ne lève pas d'erreur si la box ne répond pas.
- `public/app.js` : afficher le bandeau à partir de `state.paused`. Interroger `/api/state` toutes
  les 5 s comme aujourd'hui (pas de réseau vers la box).

## Garde-fous

- Ne jamais se reconnecter pendant la pause, même si une requête `force=1` arrive.
- La pause ne survit pas au redémarrage du serveur (au démarrage, connexion normale).

## Plan de test

1. Unitaire : `SessionPause` (bornes, échéance, reprise anticipée).
2. Réel (serveur lancé) :
   - pause de 2 min ;
   - se connecter à l'interface officielle et y rester connecté 1 min sans être éjecté ;
   - reprendre ;
   - le tableau de bord relit la box (pastille « Mis à jour à l'instant »).
3. `POST /api/action` pendant la pause : 409.

## Critères d'acceptation

- [ ] L'interface officielle reste utilisable pendant toute la pause.
- [ ] Aucune requête vers 192.168.1.1 ne part du serveur pendant la pause. Le vérifier avec un
      compteur `router.stats.requests` qui n'augmente pas.
- [ ] Reprise automatique à l'échéance.
- [ ] `docs/fonctionnalites.md`, `docs/architecture.md` (API) et `docs/protocole-box.md` (section
      session unique) mis à jour.

## Pièges connus

- Après une déconnexion, la box peut refuser une reconnexion trop rapide : elle répond « OK »
  sans ouvrir de vraie session. `_login()` le détecte déjà et attend 1 min. Afficher ce cas
  clairement après une reprise.
