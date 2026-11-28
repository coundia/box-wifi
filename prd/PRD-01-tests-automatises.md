# PRD-01 : Tests automatisés dans le dépôt

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 1 (fondation) | M | — | — |

## Problème

Toute la logique (lecture XML, mise en forme, diagnostic, actions et garde-fous) a été vérifiée
avec des scripts jetables, restés hors du dépôt. Une modification future peut casser un
garde-fou sans que personne ne le voie. Par exemple, « ne jamais couper ce Mac » ou « ne jamais
supprimer une fiche de contrôle parental qu'on n'a pas créée ».

## Objectif (une seule responsabilité)

Ajouter une suite de tests **sans réseau**, lancée par `npm test`, qui couvre la logique
existante. Ce PRD n'ajoute aucune fonctionnalité.

## Hors périmètre

- Tests de l'interface dans un navigateur.
- Tests qui touchent la vraie box. Un script séparé, optionnel, est décrit en EF-6.

## Exigences fonctionnelles

- **EF-1** : `npm test` lance `node --test test/`. Il passe en moins de 10 s, sans réseau ni box.
- **EF-2** : une **fausse box** réutilisable dans `test/helpers/fausse-box.mjs` :
  - `creerFausseBox(etatInitial)` renvoie `{ router, etat, envois }` ;
  - `router.get(vue, point, opts)` renvoie les données du point à partir de `etat`, au format
    produit par `parseZteXml` (ou en JSON pour `topo_lua.lua`) ;
  - `router.post(vue, point, champs)` applique les champs à `etat`, comme la vraie box
    (création si `_InstID=-1` ou `OBJ_X._OBJ_InstID=-1`, suppression si `IF_ACTION=Delete`,
    sinon mise à jour partielle), et enregistre l'envoi dans `envois` ;
  - option `refuser: (vue, point, champs) => bool` pour simuler un rejet.
- **EF-3** : des **jeux de données** dans `test/fixtures/` (XML et JSON). Ils sont construits à
  partir des formats de `docs/protocole-box.md`, **sans aucune donnée réelle** : adresses MAC
  en `02:…`, noms et IP fictifs.
- **EF-4** : couverture minimale :

| Fichier de test | Ce qu'il vérifie |
|---|---|
| `test/parse.test.mjs` | `parseZteXml` : objets `OBJ_*`, `ID_WAN_COMFIG`, clés préfixées `OBJ_FWURL_ID.Url`, entités `&#32;`, objet vide |
| `test/box.test.mjs` | `readBox` : fusion topologie + clients WiFi + DHCP pour les noms, ports `Status=0` = branché, `boundTo` des ports, `access` (contrôle parental), `urlFilter`, `portBinding` |
| `test/diagnose.test.mjs` | une ou deux situations par règle de `docs/diagnostic.md`, **seuils inclus** (ex. −78 dBm compte comme faible, −77 non) ; `bestChannel24` |
| `test/actions.test.mjs` | pour chaque type d'action : champs envoyés, vérification, annulation, historique ; pour chaque garde-fou, **aucun envoi** ; une seule action à la fois (`busy`) |
| `test/router.test.mjs` | corps des écritures (`k=encodeURIComponent(v)` séparés par `&`, `_sessionTOKEN` à la fin), en-tête `Check` en base64 de 512 octets, décodage du jeton `\xNN`, rejet `SessionTimeout` transformé en erreur lisible (remplacer `_raw` et `_openView` par des fonctions de test) |

- **EF-5** : les tests d'actions utilisent un fichier d'historique temporaire
  (`fs.mkdtempSync(os.tmpdir())`), jamais `historique.json`.
- **EF-6** (optionnel) : `scripts/test-sans-effet.mjs` est lancé à la main
  (`node scripts/test-sans-effet.mjs --box`). Il refuse de tourner si le port 8686 écoute
  (serveur lancé). Il reprend les essais sans effet de `docs/tests.md` :
  - désactivation d'un réseau déjà désactivé ;
  - cycle de blocage avec la MAC `02:42:42:42:42:42` ;
  - cycle du filtre de sites avec `test-box-wifi.invalid` ;
  - interrupteur Internet/TV sur LAN1 **seulement si LAN1 n'est pas branché**.

  Pour chaque essai, il compare l'état avant et après et s'arrête au premier écart.

## Conception technique

- `package.json` : `"test": "node --test test/"`.
- Pour tester les garde-fous, passer à `BoxActions` des `getBox` et `getMyIPs` de test.
- `_verify` attend 1,5 s au premier tour : ajouter une option (ex.
  `new BoxActions(router, { …, verifyDelay: 0 })`) pour que les tests soient rapides, sans changer
  le comportement par défaut.
- `ZteClient` : rendre la clé publique injectable
  (`new ZteClient({ host, user, pass, publicKey })`, `BOX_PUBLIC_KEY` par défaut).
  Note : Node interdit `privateDecrypt` avec le remplissage PKCS#1 v1.5. On ne vérifie donc que la
  forme de la signature (base64, taille), pas son contenu.
- Pas de bibliothèque d'assertions externe : `node:assert/strict`.

## Garde-fous

- Aucun test de `npm test` ne doit ouvrir de connexion réseau. Mettre en place un
  `globalThis.fetch` qui lève une erreur, et ne jamais instancier `ZteClient` avec un vrai hôte.
- Aucune donnée réelle (MAC, nom d'appareil, IP publique) dans `test/fixtures/`.

## Plan de test

`npm test` doit passer sur une copie propre du dépôt (`git clone` + `npm test`, sans `.env`).

## Critères d'acceptation

- [ ] `npm test` passe, en moins de 10 s, hors ligne.
- [ ] Chaque type d'action de `run()` a au moins un test « succès » et un test « refus sans envoi ».
- [ ] Chaque règle de `diagnose()` a au moins un test.
- [ ] Casser volontairement un garde-fou (ex. retirer le test « ce Mac » de `_ssidEnable`) fait
      échouer au moins un test.
- [ ] `docs/tests.md` explique comment lancer les tests et le script sans effet.

## Pièges connus

- `readBox` fait ses lectures en série, vue par vue. La fausse box doit répondre à chaque couple
  (vue, point) utilisé, y compris `wan_internetstatus_lua.lua` avec `extra`.
- `topo_lua.lua` est en JSON, pas en XML, et contient une clé `MGET_INST_NUM` à ignorer.
