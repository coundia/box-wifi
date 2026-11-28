# PRD-14 : IP réservées (baux DHCP fixes)

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | M | écriture, découverte | PRD-01 |

## Problème

Certains appareils doivent garder **toujours la même adresse IP** : imprimante, console pour la
redirection de ports (PRD-15), répéteur. La box sait le faire (baux DHCP fixes), mais seulement
depuis l'interface officielle.

## Objectif (une seule responsabilité)

Lister, ajouter, modifier et supprimer les IP réservées.

## Hors périmètre

- Changer la plage DHCP, le masque ou l'adresse de la box.
- Le DHCP IPv6.

## Ce qu'on sait déjà

Vue `lanMgrIpv4`, point `Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua`, objet `OBJ_DHCPBIND_ID`.
Il y a déjà 5 réservations :

```
_InstID=DEV.V4DHCP.Server.Pool1.Bind1  Name=m1-14-pouc  IPAddr=192.168.1.2   MACAddr=c6:cc:…
_InstID=…Bind2  Name=icnd-14     IPAddr=192.168.1.3
_InstID=…Bind3  Name=mac14-dd    IPAddr=192.168.1.13
_InstID=…Bind4  Name=REPETITEUR  IPAddr=192.168.1.4
_InstID=…Bind5  Name=samsung WF  IPAddr=192.168.1.7
```

- Tous les noms font **10 caractères au plus**. La box limite probablement à 10, comme pour le
  filtre de sites. À vérifier.
- La même vue contient `Localnet_LanMgrIpv4_DHCPBasicCfg_lua.lua` (plage DHCP). Ses adresses
  sont **chiffrées** (`MinAddress="JIjU…=="`, mécanisme `getEncode`). Ne pas en dépendre pour ce
  PRD.

## Découverte

1. Formulaire du bloc « règles statiques » de la page `lanMgrIpv4` : champs envoyés, champs
   découpés (`sub_IPAddr0..3`, `sub_MACAddr0..5` ?), `_InstID=-1` à la création.
2. Longueur maximale réelle de `Name`. Tester 10 puis 11 caractères avec la MAC fictive.
3. Message ou comportement de la box si l'IP est déjà réservée, ou hors du réseau.

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `reservations: [{ id, name, ip, mac }]` (cache de 120 s).
- **EF-2** : actions :
  - `reservationAdd { mac, ip, name }` ;
  - `reservationEdit { id, ip, name }` ;
  - `reservationDelete { id }`.

  Chacune avec vérification et annulation (l'annulation d'une suppression recrée la
  réservation).
- **EF-3** : validation :
  - IP dans `192.168.1.2`–`192.168.1.254`, sauf l'adresse de la box ;
  - IP non réservée par une **autre** MAC ;
  - MAC valide et non déjà réservée (sinon proposer de modifier) ;
  - nom ASCII, coupé à la longueur découverte.
- **EF-4** : garde-fous :
  - la suppression de la réservation du **répéteur** demande une confirmation renforcée ;
  - avertir si l'IP choisie est **actuellement utilisée** par un autre appareil (conflit jusqu'au
    renouvellement de son bail).
- **EF-5** : interface :
  - nouvelle section « IP réservées » dans la page **Appareils**, ou nouvelle page « Réseau
    local » ajoutée à la barre latérale (groupe Réseau) ;
  - liste, bouton « Réserver l'IP actuelle » sur chaque appareil connecté (IP et nom préremplis),
    modification, suppression ;
  - phrase d'aide : « La nouvelle IP s'applique au prochain renouvellement : débrancher et
    rebrancher l'appareil ou couper son WiFi. »

## Plan de test

1. Unitaire : validation (IP hors plage, IP de la box, doublons), champs envoyés, annulations.
2. Réel sans effet : MAC `02:42:42:42:42:42`, IP libre vérifiée (ex. `192.168.1.250` absente de
   la liste DHCP et ne répondant pas au ping). Faire l'ajout, la modification du nom et la
   suppression, puis vérifier que la liste est identique à l'origine.

## Critères d'acceptation

- [ ] Les 5 réservations existantes s'affichent correctement.
- [ ] Le cycle complet fonctionne avec annulation.
- [ ] `docs/protocole-box.md` (format, longueur du nom) et `docs/modifications.md` mis à jour.
