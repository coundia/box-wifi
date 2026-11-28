# Règles communes pour l'IA qui implémente un PRD

Ce fichier s'applique à **tous** les PRD du dossier. Lis-le en entier avant de commencer.
Chaque PRD décrit **une seule** fonctionnalité. N'implémente que celle-là : si tu vois autre
chose à améliorer, note-le dans `docs/reste-a-faire.md`, sans le faire.

## 1. Avant d'écrire du code

1. Lis `docs/README.md`, puis au minimum :
   - `docs/architecture.md` : organisation, cycle de lecture, API locale ;
   - `docs/protocole-box.md` : comment parler à la box ;
   - `docs/modifications.md` : si le PRD modifie la box.
2. Lis les fichiers que le PRD cite, **en entier**. Ne suppose pas leur contenu.
3. Vérifie les dépendances du PRD (champ « Dépend de ») : elles doivent être faites.
4. Si le PRD contient une étape **« Découverte »**, fais-la et note ce que tu trouves (vue,
   point de données, champs, valeurs) **avant** de coder.

## 2. Contraintes du projet (non négociables)

| Règle | Détail |
|---|---|
| Aucune dépendance npm | uniquement les modules intégrés de Node (≥ 21) et du JavaScript standard dans la page |
| Interface en français | textes clairs, sans jargon inutile, unités françaises (`12,8 Mbit/s`, `22 ms`) |
| Thèmes clair et sombre | utiliser les variables CSS existantes (`--ok`, `--warn`, `--bad`, `--accent`, `--panel`…) |
| Tout texte venant de la box passe par `esc()` | noms d'appareils, SSID, etc. avant insertion en HTML |
| Le serveur n'écoute que sur `127.0.0.1` | ne jamais changer ça |
| Une seule session avec la box | la box n'accepte qu'une session d'administration : toute lecture ou écriture passe par l'instance unique de `ZteClient` du serveur |
| Lectures par vue | une donnée n'est lisible que si sa vue est la dernière ouverte : utiliser `router.get(vue, point, { ttl })`, jamais `_raw` directement dans le code final |
| Écritures signées | toujours `router.post(vue, point, champs)`, qui ouvre la vue, ajoute le jeton et la signature `Check` |
| **Mots de passe WiFi** | ne jamais lire `wlan_wlansssidconf_lua.lua` en GET. Si un PRD l'exige, passer par une lecture « nettoyée » qui supprime `KeyPassphrase`, `WEPKey*`, `*Secret*`, `*Password*` **avant** le cache (voir PRD-16) |
| Pas d'envoi de mot de passe | les modifications partielles suffisent (seuls les champs envoyés changent) |
| Données locales hors git | tout nouveau fichier de données va dans `data/` (déjà ignoré par git), jamais dans `public/` |
| Pas de réseau extérieur nouveau | sauf si le PRD le prévoit explicitement (et le dire dans `docs/securite.md`) |

## 3. Modifier la box : le schéma obligatoire

Toute écriture sur la box passe par une **action** de `lib/actions.mjs` (classe `BoxActions`) :

```js
async _monAction(params) {
  // 1. valider les paramètres (types, bornes, valeurs autorisées) → throw new Error('message en français')
  // 2. garde-fous métier (ne jamais couper ce Mac, le répéteur, etc.)
  // 3. relire l'état « avant » sur la box (router.get(..., { ttl: 0 }))
  // 4. envoyer : await this.router.post(vue, point, [['IF_ACTION', 'Apply'], ...champs])
  // 5. vérifier : const verified = await this._verify(async () => /* relire et comparer */, { tries, every })
  // 6. return { label, sent: { ok: true }, verified, undo: { type, params } }  // undo = action inverse
}
```

Puis :
- l'ajouter à la table de `run()` ;
- côté page, un bouton avec `data-act='{"type":…,"params":…,"label":…,"confirm":…}'` (fonction
  `actAttr()`). Le gestionnaire commun gère la confirmation, l'appel et la relecture ;
- le texte `confirm` dit **ce qui change, qui sera coupé et combien de temps**, et rappelle qu'on
  peut annuler.

## 4. Découvrir une page de la box

Quand un PRD dit « Découverte », procède ainsi, **serveur arrêté** (une seule session) :

```bash
# arrêter le serveur du tableau de bord (libère aussi la session de la box)
scripts/stop.sh
```

Script jetable (dans un dossier temporaire, pas dans le dépôt) :

```js
import { ZteClient, parseZteXml } from '/chemin/vers/box_wifi/lib/router.mjs';
process.loadEnvFile('/chemin/vers/box_wifi/.env');
const c = new ZteClient({ host: process.env.ROUTER_HOST, user: process.env.ROUTER_USER, pass: process.env.ROUTER_PASS });
await c._enqueue(() => c._login());
const vue = 'portForwarding';                         // id du menu (voir docs/protocole-box.md)
const v = await c._enqueue(() => c._raw(`/?_type=menuView&_tag=${vue}&Menu3Location=0`));
c.currentView = vue;
// 1. points de données appelés par la page
console.log([...new Set(v.body.match(/_tag=[a-zA-Z0-9_]+\.lua[^"'<\s]*/g) || [])]);
// 2. champs des formulaires (id, name, type, PostIgnore, encode)
for (const m of v.body.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) console.log(m[0].replace(/\s+/g, ' ').slice(0, 200));
// 3. adresse d'envoi de chaque bloc
console.log([...v.body.matchAll(/<address[^>]*>\s*<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]));
// 4. lire un point de données (en masquant les secrets)
const d = await c._enqueue(() => c._raw(`/?_type=menuData&_tag=xxx_lua.lua`));
console.log(JSON.stringify(parseZteXml(d.body), (k, val) => (/pass|key|secret|psk/i.test(k) ? '***' : val), 1));
await c.logout();
```

À regarder dans le JavaScript de la page :
- les gestionnaires `hiddenValueChangeByCustom` et `PostDataChangeByCustom`, qui recalculent des
  champs cachés avant l'envoi ;
- les `<select>` et leurs `<option value>` (valeurs réelles envoyées) ;
- les champs `class="PostIgnore"` (non envoyés) et `encode="1"` (chiffrés, voir PRD-16) ;
- `applyPromptCheckJSON` : règles de validation (longueurs, formats). **Attention** : la box peut
  être plus stricte que ce qu'annonce l'interface (le filtre de sites limite les noms à 10
  caractères alors que la page annonce 32).

Rappels de format (détails dans `docs/protocole-box.md`) :
- les noms de champ perdent leur suffixe après `:` ;
- création d'une fiche : `_InstID=-1` (ou `OBJ_X._OBJ_InstID=-1` pour les pages `_m.lua`) ;
- suppression : `IF_ACTION=Delete` + tous les champs de la fiche ;
- un `SessionTimeout` en réponse à une écriture veut dire **contenu rejeté**, pas session expirée.

## 5. Tester

Ordre obligatoire :

1. **Fausse box** : un objet `router` avec `get()`/`post()` en mémoire (modèle dans PRD-01).
   Tester la validation, les garde-fous (« rien envoyé » quand c'est refusé), l'annulation.
2. **Lecture sur la vraie box** : vérifier que les données lues correspondent à l'interface
   officielle.
3. **Écriture sur la vraie box, sans effet** : uniquement avec des valeurs qui ne touchent
   personne :
   - adresse MAC fictive `02:42:42:42:42:42` ;
   - IP libre (vérifier qu'elle n'est pas attribuée, par ex. `192.168.1.250`) ;
   - domaine `test-box-wifi.invalid` ;
   - port non branché ;
   - réseau WiFi déjà désactivé.

   Relire l'état avant, appliquer, annuler, et vérifier que l'état d'après est **identique**.
   Utiliser un fichier d'historique temporaire, pas `historique.json`.
4. **Jamais** de changement avec un effet réel (coupure WiFi, appareil coupé, redémarrage) sans
   l'accord explicite de l'utilisateur dans la conversation.
5. **Interface** : capture avec Chrome sans fenêtre, en clair et en sombre :
   ```bash
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
     --user-data-dir=/tmp/profil-test --window-size=1440,900 --virtual-time-budget=9000 \
     --blink-settings=preferredColorScheme=1 --screenshot=/tmp/capture.png "http://localhost:8686/#/page"
   ```
   (`preferredColorScheme=0` et `--force-dark-mode` pour le sombre). Pour le mobile, mettre la
   page dans une `<iframe>` de 400 px : Chrome impose une largeur minimale d'environ 500 px.
6. Relancer le serveur à la fin : `scripts/start.sh` (ou `scripts/restart.sh` pour prendre en compte
   du code modifié). `scripts/status.sh` indique s'il tourne.

## 6. Définition de « terminé »

- [ ] Les exigences du PRD sont toutes couvertes, et rien de plus.
- [ ] Tests de la fausse box ajoutés dans `test/` (si PRD-01 est fait) et `npm test` passe.
- [ ] Essai sans effet sur la vraie box réussi (si le PRD touche la box), état final identique.
- [ ] Captures en clair et en sombre vérifiées (si le PRD touche l'interface).
- [ ] `node --check` passe sur chaque fichier modifié.
- [ ] Docs mises à jour : `docs/fonctionnalites.md`, et selon le cas `protocole-box.md`,
      `modifications.md`, `diagnostic.md`, `securite.md`, `tests.md`, `architecture.md`.
- [ ] Ligne retirée de `docs/reste-a-faire.md` et case cochée dans `prd/README.md`.
- [ ] Un commit par PRD, message en français : `PRD-XX : <titre>` + résumé.
- [ ] Pas de `push` sans demande de l'utilisateur.
