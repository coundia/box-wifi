# PRD-21 : Band steering (un seul réseau pour 2,4 et 5 GHz)

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | L | écriture, découverte | PRD-01, PRD-16 (lecture nettoyée) |

## Problème

Les appareils choisissent eux-mêmes entre CND2 (2,4 GHz) et CND5 (5 GHz), et restent souvent en
2,4 GHz, plus lent : 11 sur 12 au premier diagnostic. Le band steering laisse la box orienter
chaque appareil vers la meilleure bande, sous **un seul nom de réseau**.

## Objectif (une seule responsabilité)

Expliquer ce qu'impliquerait le band steering, puis l'activer ou le désactiver si l'utilisateur
le décide.

## Hors périmètre

- Renommer les réseaux ou changer leurs mots de passe automatiquement.
- Le pilotage du réseau maillé (`MeshBSEnable` reste tel quel).

## Ce qu'on sait déjà

- Vue `wifibandsteer`, point `wlan_BandSteering_lua.lua` :

  ```
  OBJ_WLAN_BANDSTEERING_ID : BsEnable=0
  OBJ_MULTIAP_BANDSTEER_ID : BsRssiLmt24G=-60  BsRssiLmt5G=-110  BsLoadEnable=0
                             BsBounceDwellTimeLmt=1200  BsTPLimit=9999999
  OBJ_NETSPHERE_MAP_ID     : MeshBSEnable=1
  ```

- Formulaire : `_InstID=DEV.MULTIAPCFG`, radios `BsEnable` (1/0), `BsRssiLmt24G`, `BsRssiLmt5G`,
  `BsBounceDwellTimeLmt`, `BsTPLimit`.
- `wlan_wlansssidconf_lua.lua` contient aussi `OBJ_MAP_MASTER_ID : EnBandSteer=0`.
- Réseaux actuels :
  - 2,4 GHz : CND1 (AP1, isolé, sert de réseau invité) et CND2 (AP2, principal) ;
  - 5 GHz : CND5 (AP5).

## Découverte (décisive)

1. **Quels SSID la box associe-t-elle ?** Souvent AP1 ↔ AP5 (premier SSID de chaque bande). Ici
   ce serait **CND1** (le réseau isolé) avec CND5, et non CND2. C'est un piège majeur. Chercher
   dans le JavaScript et l'aide de la page `wifibandsteer` (textes `extData`) et dans
   `EnBandSteer`.
2. **Conditions imposées par la box** : même nom et même mot de passe sur les deux SSID associés ?
   Utiliser les **empreintes** de mot de passe de la lecture nettoyée (PRD-16) pour comparer sans
   les connaître.
3. Que se passe-t-il à l'activation si les conditions ne sont pas remplies : refus, ou
   renommage automatique d'un SSID ? **Ne pas tester sur la vraie box sans l'accord de
   l'utilisateur.** Chercher la réponse dans le code de la page.

## Exigences fonctionnelles

- **EF-1** : page **WiFi**, carte « Un seul réseau pour les deux bandes » :
  - état (`BsEnable`) ;
  - SSID associés (découverte) ;
  - conditions remplies ou non (noms identiques ? empreintes identiques ?).
- **EF-2** : si les conditions ne sont **pas** remplies, la carte explique ce qu'il faudrait
  faire, par exemple « renommer CND5 en CND2 avec le même mot de passe : tous les appareils en
  5 GHz devront se reconnecter une fois ». Le bouton d'activation reste **désactivé**. Le
  tableau de bord ne renomme rien.
- **EF-3** : si les conditions sont remplies : action `bandSteeringSet { enabled }`, avec envoi
  partiel de `BsEnable` + `_InstID`, vérification et annulation. La confirmation dit que les
  appareils peuvent se reconnecter brièvement.
- **EF-4** : diagnostic : la règle « N appareils sur M en 2,4 GHz » renvoie vers cette carte
  quand le band steering est possible.

## Garde-fous

- Ne jamais activer si les SSID associés incluent le réseau isolé (invité) ou le réseau de ce
  Mac. Sinon, risque de mélanger invités et maison, ou de couper le tableau de bord.
- Aucun mot de passe lu ou affiché : seulement les empreintes.

## Critères d'acceptation

- [ ] Conclusions de la découverte écrites dans `docs/protocole-box.md` : association des SSID,
      conditions, comportement.
- [ ] La carte explique clairement la situation actuelle.
- [ ] Activation seulement si les conditions sont remplies, avec annulation.
