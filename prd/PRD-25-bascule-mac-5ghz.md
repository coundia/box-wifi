# PRD-25 : Basculer ce Mac en 5 GHz

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 4 (diagnostic) | S | — | PRD-01 |

## Problème

Le constat le plus fréquent du diagnostic est « Ce Mac est connecté en 2,4 GHz », et la
correction se fait à la main dans le menu WiFi de macOS. Un bouton suffirait, si le Mac connaît
déjà le réseau 5 GHz.

## Objectif (une seule responsabilité)

Faire rejoindre à ce Mac le réseau 5 GHz de la box, en un clic, et pouvoir revenir en arrière.

## Hors périmètre

- Les autres appareils.
- Saisir ou lire le mot de passe WiFi : le Mac doit **déjà** connaître le réseau.

## Exigences fonctionnelles

- **EF-1** : détecter l'interface WiFi : `networksetup -listallhardwareports`, bloc
  « Wi-Fi » → `Device` (souvent `en0`).
- **EF-2** : vérifier que le réseau 5 GHz est connu du Mac :
  `networksetup -listpreferredwirelessnetworks <if>` contient le nom du SSID 5 GHz actif de la
  box (`box.ssids`, bande 5, actif, non isolé). Sinon, le bouton n'apparaît pas, et le constat
  garde ses étapes manuelles.
- **EF-3** : action locale `macJoin { ssid }` (route `POST /api/mac/wifi`, **hors**
  `BoxActions`, car elle ne touche pas la box) :
  - noter le réseau actuel, d'après la box : le SSID du client « ce Mac » ;
  - lancer `networksetup -setairportnetwork <if> <ssid>`, **sans** mot de passe : macOS utilise
    le trousseau ;
  - **vérifier par la box** : attendre jusqu'à 30 s que « ce Mac » apparaisse en `link: '5'`
    sur ce SSID ;
  - noter l'opération dans l'historique, avec l'annulation « revenir sur <ancien SSID> », si
    l'ancien réseau est lui aussi connu du Mac.
- **EF-4** : le constat « Ce Mac est connecté en 2,4 GHz » reçoit le bouton « Passer ce Mac sur
  CND5 ». La confirmation dit : « Le WiFi du Mac coupera quelques secondes. Le tableau de bord
  reste ouvert et se reconnectera seul. »

## Garde-fous

- Ne jamais transmettre de mot de passe en argument (pas de 3e argument à `-setairportnetwork`).
- Valider le SSID : il doit être exactement un SSID 5 GHz actif lu sur la box, et il est passé à
  `execFile` comme argument séparé, jamais dans une chaîne de shell.
- Si la bascule échoue (Mac toujours en 2,4 GHz après 30 s), le dire clairement. macOS se
  reconnecte en général tout seul au réseau précédent.

## Plan de test

1. Unitaire :
   - analyse des sorties de `networksetup` (enregistrées dans `test/fixtures/`) ;
   - choix du SSID 5 GHz ;
   - refus d'un SSID non lu sur la box.
2. Réel, avec l'accord de l'utilisateur :
   - le Mac est aujourd'hui **déjà** sur CND5. Tester l'aller-retour CND5 → CND2 → CND5 seulement
     s'il le souhaite ;
   - sinon, se limiter à la détection (EF-1, EF-2) et à l'affichage du bouton dans un scénario
     simulé.

## Critères d'acceptation

- [ ] Le bouton n'apparaît que si le réseau 5 GHz est connu du Mac.
- [ ] La bascule est vérifiée par ce que voit la box, pas par macOS.

## Pièges connus

- Depuis macOS 14 ou 15, les noms de réseaux sont masqués aux applications sans autorisation de
  **localisation** (`networksetup -getairportnetwork` et `system_profiler` peuvent ne plus donner
  le SSID). C'est pourquoi la vérification passe par la box, qui voit sur quel SSID est le Mac.
- `-listpreferredwirelessnetworks` peut lui aussi être limité selon la version de macOS : le
  vérifier, et prévoir le cas « inconnu » (bouton affiché avec un avertissement, ou masqué).
