# PRD-24 : Diagnostic du répéteur

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 4 (diagnostic) | L | lecture, découverte | — |

## Problème

Le répéteur ZTE H3601P (192.168.1.4, relié en câble sur LAN3) dessert la moitié des appareils.
Pourtant, on ne connaît ni **ses canaux**, ni le réseau WiFi utilisé par ses clients, ni s'il est
surchargé. Le diagnostic ne voit que la box.

## Objectif (une seule responsabilité)

Trouver ce qu'on peut savoir du répéteur et l'ajouter au diagnostic, **sans rien modifier** sur
lui.

## Hors périmètre

- Modifier les réglages du répéteur.
- Mettre à jour son logiciel.

## Ce qu'on sait déjà

- Topologie de la box (`topo_lua.lua`, `slave[]`) :
  - `DeviceName=ZTEG:H3601P`, `SoftwareVer=ZTEGH3601P01SN`, `AccessType=ETH`, `LinkSpeed=1000` ;
  - champs de liaison WiFi (`BhStaRssi`, `BhStaSnr`, `BhStaData*BpsRate`) vides en câble.
- Clients du répéteur : `ad[]` avec `parent=MESH.AGENT1`, `Rssi`, `SNR` et `AccessType`
  (1 = 2,4 GHz, 2 = 5 GHz), mais sans débit ni SSID.
- Un SSID de liaison maillée existe : `Netsphere_C094ADC48031E1` (AP8).
- Le scan du Mac voit un émetteur fort sur le même canal 2,4 GHz que la box, sans doute le
  répéteur.

## Découverte (étapes, dans l'ordre)

1. **Autres données de la box sur le maillage** : chercher dans les vues `mmTopology` et
   `wifibandsteer`, et dans la page d'accueil, d'autres points `*_lua.lua` liés au
   « Multi-AP » / « Netsphere » / « mesh » (canal de l'agent, charge).
2. **Interface du répéteur** : `curl -sk https://192.168.1.4/` et `http://192.168.1.4/`.
   Existe-t-elle ? Quel type de connexion ?
   - **Ne pas** essayer de mots de passe.
   - Si une connexion est nécessaire, demander à l'utilisateur s'il connaît les identifiants
     (souvent sur l'étiquette) et s'il accepte qu'on les utilise.
3. **Scan du Mac** : associer les BSSID du répéteur (adresses proches de sa MAC, lue dans la
   topologie : `slave[].MacAddr`) aux réseaux vus dans `system_profiler`. Les noms sont masqués, mais les
   BSSID et les canaux peuvent suffire. Vérifier si `system_profiler` donne les BSSID sans
   autorisation de localisation.
4. Écrire les conclusions dans `docs/protocole-box.md`, section « Répéteur » : ce qui est
   accessible, comment, et ce qui ne l'est pas.

## Exigences fonctionnelles (selon la découverte)

- **EF-1** : page **Box et répéteur**, carte du répéteur enrichie avec tout ce qui a été trouvé :
  - canaux 2,4 et 5 GHz ;
  - nombre de clients par bande ;
  - signal moyen de ses clients ;
  - charge, si elle est disponible.
- **EF-2** : diagnostic :
  - « Répéteur et box sur le même canal 2,4 GHz » → Conseil (ils se gênent, sauf si le maillage
    l'impose : à vérifier) ;
  - « Clients du répéteur en majorité en 2,4 GHz » ;
  - « Client du répéteur très mal capté » (déjà couvert en partie par « signal faible »).
- **EF-3** : si rien de plus n'est accessible, le dire dans la carte (« canaux non disponibles :
  le répéteur ne les communique pas à la box ») et clore ce PRD avec la documentation de la
  découverte.

## Garde-fous

- Lecture seule sur le répéteur.
- Aucune tentative de connexion avec des identifiants devinés.

## Critères d'acceptation

- [ ] Conclusions de la découverte documentées, même si elles sont négatives.
- [ ] Toute nouvelle donnée du répéteur affichée et testée (fausse box et vraie box).
