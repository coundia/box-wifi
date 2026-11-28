# Modifications de la box

Code : `lib/actions.mjs` (classe `BoxActions`), envoi signé dans `lib/router.mjs` (`post()`).
Le format des requêtes est décrit dans [protocole-box.md](protocole-box.md#3-écriture--modifications-signées).

## Déroulement d'une modification

1. La page ouvre une **fenêtre de confirmation** qui dit ce qui va changer et qui sera coupé.
2. Après « Appliquer », la page envoie `POST /api/action { type, params }`.
3. Le serveur **valide** les paramètres et les **garde-fous** (refus avant tout envoi).
4. Il relit l'état actuel sur la box et le garde comme « avant », pour pouvoir annuler.
5. Il **envoie** la modification signée. Pour les réglages WiFi, une réponse perdue est tolérée,
   car le WiFi du Mac peut couper pendant que la box applique.
6. Il **vérifie** en relisant la box jusqu'à voir le nouvel état : toutes les 3 s jusqu'à 15 fois
   pour le WiFi, toutes les 1,5 s jusqu'à 6 fois pour les filtres. Il marque *vérifiée* ou
   *non confirmée*.
7. Il **note** l'opération dans `historique.json` (50 dernières), avec l'action inverse.
8. Une seule modification à la fois (`busy`). Une seconde est refusée avec un message.

## Actions disponibles

| `type` | Page de la box (vue → point) | Champs envoyés | Vérification | Annulation |
|---|---|---|---|---|
| `channel` | `wlanBasic` → `wlan_wlanbasicadconf_lua.lua` | tous les champs de la radio (`_InstID`, débits, `11nMode`, `GreenField`, `Band`, `SideBand`, `Standard`, `CountryCode`) avec `AutoChannelEnabled`, `Channel`, `BandWidth` modifiés | canal et largeur relus | `channel` vers l'ancien canal et l'ancienne largeur |
| `security` | `wlanBasic` → `wlan_wlansssidconf_lua.lua` | `_InstID`, `BeaconType`, `WPAAuthMode`, `11iAuthMode`, `WPAEncryptType`, `11iEncryptType` | `BeaconType` + `11iEncryptType` relus | `security` vers les anciens champs |
| `ssidEnable` | `wlanBasic` → `wlan_wlansssidconf_lua.lua` | `Enable`, `_InstID` | `Enable` relu | état inverse |
| `block` | `parentCtrl` → `firewall_parentctrl_lua.lua` | fiche complète (voir plus bas) | fiche active, coupure toute la journée | `pcRestore` (fiche existante) ou `pcDelete` (fiche créée) |
| `unblock` | idem | fiche complète avec `Enable=0` | fiche inactive | `pcRestore` (réactive) |
| `pcRestore` | idem | fiche complète remise à l'état d'avant | `Enable` relu | `pcRestore` inverse |
| `pcDelete` | idem | `IF_ACTION=Delete` + fiche complète | fiche absente | `block` |
| `urlAdd` | `filterCriteria` → `firewall_urlfilter_m.lua` | `OBJ_FWURL_ID._OBJ_InstID=-1`, `.Name`, `.Url` | adresse présente | `urlDelete` |
| `urlDelete` | idem | `IF_ACTION=Delete` + les 3 champs | adresse absente | `urlAdd` |
| `portBind` | `portBinding` → `portbinding_lua.lua` | `WANViewName`, `LANViewName` (liste complète des ports de la connexion) | liste relue identique | `portBind` vers l'ancienne liste |
| `reboot` | `rebootAndReset` → `devmgr_restartmgr_lua.lua` | `IF_ACTION=Restart&Btn_restart=` | aucune (la box redémarre) | impossible |

## Garde-fous

| Action | Refusé si… |
|---|---|
| `channel` | radio autre que 2,4 GHz ; canal hors 1–13 et différent de `auto` ; largeur hors 20/40/Auto |
| `security` | réseau ouvert ou WEP (à régler dans l'interface officielle) ; mode autre que `WPA2-PSK-AES` / `WPA/WPA2-PSK-TKIP/AES` ; restauration vers un mode sans mot de passe |
| `ssidEnable` | on veut désactiver le réseau auquel **ce Mac** est connecté (le tableau de bord serait coupé) |
| `block` | adresse MAC invalide ; c'est **ce Mac** ; c'est **le répéteur** ; appareil déjà bloqué |
| `pcRestore` | la fiche n'existe plus ou vise une autre adresse MAC ; valeurs hors liste |
| `pcDelete` | la fiche n'a **pas été créée par le tableau de bord** (ses fiches à vous ne sont jamais supprimées) ; adresse MAC différente |
| `urlAdd` | adresse vide, avec espaces ou sans point ; plus de 128 caractères ; déjà dans la liste |
| `urlDelete` | adresse introuvable ou changée entre-temps |
| `portBind` | connexion ou port inconnu ; rattachement à une connexion **sans internet** du port du **répéteur** (LAN3) ou du réseau de **ce Mac** : ils perdraient internet |

Aucune action n'envoie de mot de passe WiFi. `security` et `ssidEnable` n'envoient que les
champs modifiés : la box garde le mot de passe en place.

## Blocage d'appareils

Le blocage reprend le mécanisme que la box propose déjà : son **contrôle parental**, en mode
« Ban Internet Access ».

Fiche envoyée (même ordre que le formulaire officiel) :

```
IF_ACTION=Apply & Enable=1 & _InstID=<id ou -1> & ChildId=<mac> & Week=127 & Name=<nom>
& sub_ChildId0..5=<octets de la MAC> & StartHour=0 & StartMin=0 & EndHour=23 & EndMin=59
& FilterMode=NotAllowed & URLCnt=0 & URL0..URL9=
```

- Si la box a **déjà une fiche** pour cette adresse MAC, elle est réactivée et réglée sur toute
  la journée. Sinon une fiche est **créée** (`_InstID=-1`). Son nom est le nom de l'appareil,
  sans accents, 32 caractères au plus.
- **Débloquer** met `Enable=0` sans supprimer la fiche, comme le fait déjà votre interface
  officielle (fiches « a51 », « ordi », « sam »…).
- La liste « Blocages enregistrés » signale les doublons (« déjà bloqué par « localhost » ») et
  les fiches à horaires ou à filtre d'adresses (« règle personnalisée », sans bouton).
- Effet : l'appareil reste connecté au WiFi et au réseau local, mais n'a plus internet.
- Limite : un téléphone qui change d'adresse MAC privée échappe au blocage. La confirmation
  le signale pour les adresses privées.

## Filtre de sites

- L'ajout crée une entrée `OBJ_FWURL_ID` (`_OBJ_InstID=-1`). La box répond avec l'identifiant
  créé (`INSTIDENTITY`, par exemple `DEV.FW.CHAIN1.URLF34`).
- **Nom limité à 10 caractères** par la box : au-delà, elle rejette la requête sans message
  d'erreur. Le nom est donc coupé à 10. Sans nom, c'est le domaine (sans `www.`) qui sert de nom.
- Le filtre global (actif ou non, liste noire ou blanche) est affiché mais pas modifiable ici.

## Ports réservés à la TV d'Orange

La box rattachait **LAN1 et LAN4** à la connexion « TVO » (pont, VLAN 44), prévue pour le
décodeur TV d'Orange. Un autre appareil branché sur ces ports obtenait une IP locale mais
**pas internet**. C'est ce qui est arrivé à une TV Samsung branchée sur LAN4 le 28/11/2026.

- Correction : `portBind { wan: 'DEV.BRIDGING.BR1.BRPORT15', lans: [] }` retire tous les ports de
  « TVO ». Ils suivent alors la connexion internet, comme LAN2 et LAN3.
- **Appliquée le 28/11/2026** (vérifiée par relecture) : LAN1 à LAN4 ont tous internet.
  Annulable depuis l'Historique.
- Si un décodeur TV d'Orange est branché un jour, il faudra lui rendre un port : cliquer **TV**
  sur l'interrupteur de ce port (page Box et répéteur).
- L'interrupteur **Internet | TV** de chaque port envoie la liste complète des ports de « TVO »
  avec ce port ajouté ou retiré (`portBind`). Le côté TV est désactivé sur le port du répéteur,
  et le serveur le refuse aussi.
- Orange peut modifier la configuration à distance (TR-069) : si LAN1/LAN4 perdent de nouveau
  internet, le diagnostic le signalera avec le bouton **Rendre internet**.

## Historique (`historique.json`)

```json
{
  "id": "mx0abc12def3",
  "at": 1795878760201,
  "type": "block",
  "params": { "mac": "02:00:00:00:00:01", "name": "Tablette-salon" },
  "label": "Appareil bloqué : Tablette-salon (02:00:00:00:00:01)",
  "verified": true,
  "noAnswer": false,
  "createdId": "DEV.PCUser20",
  "undo": { "type": "pcDelete", "params": { "id": "DEV.PCUser20", "mac": "02:00:00:00:00:01" } },
  "undoOf": null,
  "undone": false
}
```

- `createdId` est l'identifiant d'une fiche créée par le tableau de bord. C'est la seule
  condition qui autorise `pcDelete`.
- `undoOf` relie une annulation à l'opération annulée. `undone` empêche d'annuler deux fois.
- Le fichier est ignoré par git (données locales).

## Ajouter une action

1. Écrire `async _monAction(params)` dans `BoxActions`. Elle doit :
   - valider les paramètres ;
   - lire l'état « avant » ;
   - appeler `this.router.post(vue, point, champs)` ;
   - vérifier avec `this._verify(...)` ;
   - renvoyer `{ label, sent, verified, undo }`.
2. L'ajouter à la table de `run()`.
3. Côté page : un bouton avec `data-act='{"type":"monAction","params":{…},"label":"…","confirm":"…"}'`.
   Le gestionnaire commun s'occupe de la confirmation et de l'appel.
4. La tester d'abord sur une fausse box, puis sur la vraie avec une valeur sans effet
   (voir [tests.md](tests.md)).
