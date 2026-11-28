# PRD-04 : Démarrage automatique au login

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | S | — | PRD-03 |

## Problème

L'application installée (fenêtre « Box WiFi ») n'affiche rien si le serveur n'a pas été lancé à
la main (`npm start` ou `Box WiFi.command`).

## Objectif (une seule responsabilité)

Lancer le serveur automatiquement à l'ouverture de session macOS, et pouvoir le désactiver.

## Hors périmètre

- Une vraie application macOS (`.app` empaquetée, icône dans le Dock).
- Le démarrage sur Windows ou Linux.

## Exigences fonctionnelles

- **EF-1** : `npm run auto:on` installe et charge un LaunchAgent utilisateur.
  `npm run auto:off` le décharge et le supprime. `npm run auto:etat` affiche « actif » ou
  « inactif ».
- **EF-2** : le LaunchAgent `~/Library/LaunchAgents/com.boxwifi.serveur.plist` :
  - `ProgramArguments` = [chemin absolu de `node`, chemin absolu de `server.mjs`] ;
  - `WorkingDirectory` = dossier du projet ;
  - `RunAtLoad` = true ;
  - `KeepAlive` = `{ SuccessfulExit: false }` (relance après un plantage, pas après un arrêt
    normal) ;
  - `StandardOutPath` / `StandardErrorPath` = `~/Library/Logs/BoxWiFi/serveur.log`.
- **EF-3** : `Box WiFi.command` continue de marcher. Si le serveur tourne déjà, il ouvre
  seulement le navigateur (déjà le cas).
- **EF-4** : la page **Box et répéteur** affiche une ligne « Démarrage automatique : actif /
  inactif », en lecture seule. Le serveur vérifie la présence du fichier `.plist`.

## Conception technique

- Scripts `scripts/auto-on.sh`, `scripts/auto-off.sh`, `scripts/auto-etat.sh`, qui **réutilisent
  `scripts/_common.sh`** (déjà en place avec `start.sh`, `stop.sh`, etc.) :
  - trouver `node` avec `trouver_node` (déjà écrit : PATH puis `/opt/homebrew/bin`, `/usr/local/bin`),
    avec arrêt et message clair s'il est absent ;
  - générer le `.plist` (heredoc) avec les chemins **absolus** ; échapper les espaces du chemin
    du projet ;
  - charger : `launchctl bootstrap gui/$(id -u) <plist>` (et `bootout` pour décharger). Ignorer
    l'erreur « déjà chargé » ;
  - vérifier : `launchctl print gui/$(id -u)/com.boxwifi.serveur`.
- `package.json` : scripts `auto:on`, `auto:off`, `auto:etat`.
- `server.mjs` : renvoyer `autostart: true/false` dans `/api/state` (présence du fichier).

## Garde-fous

- Ne **jamais** lancer `auto:on` sans la demande explicite de l'utilisateur : cela modifie son
  système.
- Le serveur doit tolérer une box injoignable au démarrage (WiFi pas encore connecté). C'est
  déjà le cas : `refresh()` capture l'erreur et réessaie. À vérifier.

## Plan de test

1. `npm run auto:on`, puis `npm run auto:etat` → actif ; `curl -s localhost:8686/` → 200.
2. Fermer la session macOS puis la rouvrir : le serveur répond sans action manuelle.
3. `kill` du processus : il redémarre (KeepAlive). `npm run auto:off` : il ne redémarre plus.
4. `serveur.log` reçoit bien les messages.

## Critères d'acceptation

- [ ] Les 4 étapes passent.
- [ ] README et `docs/fonctionnalites.md` expliquent l'activation, la désactivation et
      l'emplacement du journal.

## Pièges connus

- **Autorisation « Réseau local » de macOS** : un processus lancé par launchd peut se voir
  refuser l'accès au réseau local (erreur `EHOSTUNREACH` vers 192.168.1.1) tant que
  l'autorisation n'est pas donnée. Documenter : *Réglages Système › Confidentialité et sécurité ›
  Réseau local*, autoriser `node`. Le diagnostic doit afficher un message clair si toutes les
  lectures échouent avec `EHOSTUNREACH` alors que le ping fonctionne.
- Le `.env` est lu depuis le dossier du projet (`WorkingDirectory`). Si PRD-06 est fait, le
  trousseau est accessible au LaunchAgent dans la session de l'utilisateur.
