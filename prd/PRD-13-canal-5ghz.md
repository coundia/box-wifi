# PRD-13 : Choix du canal 5 GHz

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | M | écriture | PRD-01 |

## Problème

Le 5 GHz est en canal automatique et la box a choisi le **canal 100**, un canal « DFS » (radar).
Sur ces canaux, la box doit écouter 60 s avant d'émettre, et changer de canal si elle détecte un
radar : le 5 GHz peut alors couper sans prévenir. Le tableau de bord ne permet de régler que le
2,4 GHz.

## Objectif (une seule responsabilité)

Choisir le canal 5 GHz, en privilégiant les canaux sans radar, ou revenir en automatique.

## Hors périmètre

- La largeur de canal 160 MHz.
- La puissance d'émission.

## Ce qu'on sait déjà

- Vue `wlanBasic`, point `wlan_wlanbasicadconf_lua.lua`, radio `DEV.WIFI.RD2` :

  ```
  Standard=a,n,ac  Channel=36  AutoChannelEnabled=1  BandWidth=Auto  CountryCode=SN  TxPower=100%
  ```

  Canal utilisé : 100, largeur 80 MHz (`wlan_wlanstatus_lua.lua` → `ChannelInUsed`).
- `OBJ_CHANNEL_ID` (même point) liste les canaux autorisés par pays, bande et largeur
  (`Band`, `CountryCode`, `BandWidth`, `ChannelList`). Les codes pays de cette liste ont un format
  différent (`CNI`, `AUI`…) de celui de la radio (`SN`).
- L'action `_channel` existe déjà pour le 2,4 GHz (mêmes champs : `AutoChannelEnabled`, `Channel`,
  `BandWidth`, `SideBand`…). Elle refuse aujourd'hui toute radio autre que 2,4 GHz.

## Découverte

1. Trouver dans `OBJ_CHANNEL_ID` les entrées qui correspondent au Sénégal : code `SN…` ? Sinon,
   comment la page officielle choisit la liste (lire `g_fulfilBandWidthOption` et le remplissage
   de `UI_Channel` dans la page `wlanBasic`).
2. Relever la liste des canaux 5 GHz autorisés en 80 MHz et repérer les canaux DFS (52–144).
3. Vérifier comment la page calcule `SideBand` en 5 GHz (souvent ignoré).

## Exigences fonctionnelles

- **EF-1** : généraliser `_channel` à la radio 5 GHz :
  - canal dans la liste autorisée (découverte), ou `auto` ;
  - largeur `20MHz`, `40MHz`, `80MHz` ou `Auto` ;
  - les garde-fous du 2,4 GHz restent inchangés.
- **EF-2** : canal 5 GHz conseillé : parmi les canaux **non DFS** autorisés (36–48, et 149–165
  si autorisés), le moins chargé d'après le scan du Mac (même logique que `bestChannel24`, avec
  des blocs de 4 canaux en 80 MHz).
- **EF-3** : règle de diagnostic : canal 5 GHz utilisé dans 52–144 → **Conseil** « Canal 5 GHz
  à radar (N) : la box peut couper le 5 GHz une minute pour changer de canal », avec le bouton
  « Passer en canal X ».
- **EF-4** : page **WiFi** : sélecteur de canal 5 GHz, comme pour le 2,4 GHz. Les canaux DFS
  sont marqués « radar ».
- **EF-5** : confirmation : « Les N appareils en 5 GHz, dont ce Mac le cas échéant, perdront le
  WiFi 10 à 30 secondes (jusqu'à 60 s sur un canal radar). »

## Plan de test

1. Unitaire : liste autorisée, choix du canal conseillé, champs envoyés pour RD2, refus d'un canal
   hors liste.
2. Réel : **avec l'accord de l'utilisateur** (le 5 GHz coupe). Passer en canal 36 ou 44, vérifier
   la relecture et le scan, puis proposer d'annuler ou de garder.

## Critères d'acceptation

- [ ] Le canal 5 GHz se règle depuis le Diagnostic et la page WiFi, avec annulation.
- [ ] Les canaux DFS sont signalés.
- [ ] `docs/diagnostic.md`, `docs/modifications.md` et `docs/protocole-box.md` (liste des
      canaux) mis à jour.

## Pièges connus

- Ce Mac est en 5 GHz (CND5) : le tableau de bord perd la box pendant le changement. Utiliser
  `tolerateNoAnswer`, puis vérifier par relecture (déjà le cas pour `_channel`).
