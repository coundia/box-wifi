# Règles de diagnostic

Code : `lib/diagnose.mjs`. Le diagnostic est recalculé à chaque appel de `/api/state`, à partir
de la dernière lecture de la box, du ping et du scan WiFi du Mac. Les constats sont triés par
niveau : **Critique** (`bad`), **À corriger** (`warn`), **Conseil** (`info`), **OK** (`ok`).

## Règles

| # | Constat | Condition | Niveau | Bouton |
|---|---|---|---|---|
| 1 | Fibre non connectée | connexion WAN par défaut ≠ `Connected` | Critique | — |
| 1 | Fibre connectée | sinon | OK | — |
| 2 | Ce Mac est en 2,4 GHz | l'IP du Mac est un client 2,4 GHz | Critique | — (à faire sur le Mac) |
| 2 | Ce Mac utilise le 5 GHz / le câble | | OK | — |
| 3 | N appareils sur M sont en 2,4 GHz | au moins 4 clients WiFi et au moins 70 % d'entre eux en 2,4 GHz | À corriger | — |
| 4 | Canal 2,4 GHz qui chevauche ses voisins | canal utilisé ∉ {1, 6, 11} | À corriger | **Passer en canal N** |
| 5 | Bruit radio élevé | bruit le plus fort (clients 2,4 GHz ou Mac) > −85 dBm | À corriger | — |
| 6 | Appareils au signal très faible | RSSI ≤ −78 dBm | À corriger | — |
| 7 | Réseau ouvert | SSID actif sans mot de passe | Critique | — |
| 7 | Chiffrement ancien | SSID actif en WEP, WPA, WPA/WPA2 mixte ou TKIP | À corriger | **Passer en WPA2-AES** (pas pour le WEP) |
| 8 | Réseau diffusé mais presque inutilisé | sur une bande avec plusieurs SSID, plus de 50 Mo de trafic et ce SSID sous 1 % | Conseil | **Désactiver** (sauf si ce Mac y est) |
| 9 | Processeur de la box saturé | un cœur ≥ 85 % | À corriger | **Redémarrer la box** |
| 9 | Mémoire de la box presque pleine | mémoire ≥ 85 % | À corriger | **Redémarrer la box** |
| 9 | Box en bonne santé | sinon | OK | — |
| 10 | Pertes vers la box | plus de 5 % de pings perdus (5 mesures au moins) | Critique | — |
| 10 | Latence WiFi instable | moyenne > 15 ms ou 90e centile > 30 ms | À corriger | — |
| 10 | Latence correcte | sinon | OK | — |
| 11 | Émetteur bien plus proche sur le même canal | un réseau sur le canal du Mac capté au moins 12 dB plus fort que le point d'accès actuel | Conseil | — |
| 12 | Répéteur relié en câble | liaison Ethernet | OK | — |
| 12 | Répéteur trop loin | liaison WiFi et signal < −70 dBm | À corriger | — |
| 14 | Appareil sans internet sur un port réservé à la TV | un appareil (hors répéteur) branché sur un port rattaché à une connexion sans internet (ex. « TVO ») | Critique | **Rendre internet à LANx** |
| 14 | Ports réservés à la TV | ports rattachés à une connexion sans internet, rien de branché dessus | Conseil | **Rendre internet à LANx** |
| 13 | 5 GHz dégagé | aucun voisin plus fort que −80 dBm dans la plage du canal 5 GHz (canal + 12 en 80 MHz) | OK | — |

## Choix du canal 2,4 GHz conseillé

`bestChannel24(scan, canalActuel)` note les canaux 1, 6 et 11 d'après les réseaux voisins vus
par le Mac :

- **Chevauchement** : un voisin sur le canal `n` gêne le canal `c` de `max(0, 1 − |c − n| / 5)`
  (1 s'ils sont sur le même canal, 0 à partir de 5 canaux d'écart).
- **Force** : `(signal + 100) / 50`, au moins 0,1. Un voisin à −50 dBm compte pour 1, un voisin à −90 dBm pour 0,2.
- Les réseaux vus **sur le canal actuel de la box** sont ignorés : ce sont en général la box
  elle-même et son répéteur, qui changeront de canal avec elle.
- Le canal avec le plus petit total est conseillé.

Limite : le scan ne voit que ce que capte le Mac, à l'endroit où il se trouve.

## Exemple réel (28/11/2026)

**Au premier diagnostic** (Mac en 2,4 GHz) : 7 points.
- Mac en 2,4 GHz : 52 à 117 Mbit/s de lien, −55 à −71 dBm, **13 Mbit/s** mesurés.
- 11 appareils WiFi sur 12 en 2,4 GHz.
- Canal 4 en automatique.
- Bruit de −74 à −76 dBm.
- 2 à 4 appareils sous −78 dBm.
- CND2 en WPA/WPA2 TKIP+AES.
- Latence de 17 à 35 ms en moyenne, avec des pics à 126 ms.
- CND1 à 0,2–0,4 % du trafic.
- Un émetteur 15 dB plus fort sur le même canal (probablement le répéteur).

**Après passage du Mac sur CND5 (5 GHz)** : 4 points.
- Canal 2,4 GHz (le canal conseillé est devenu le 6).
- Signaux faibles.
- Chiffrement de CND2.
- Latence.

## Ajouter une règle

Dans `diagnose()`, appeler :

```js
add(niveau, titre, détail, [étapes], 'chemin dans l’interface officielle', action);
```

`action` est facultatif :
`{ type, params, label, confirm, okLabel?, danger? }`, où `type` est une action de
`lib/actions.mjs` (voir [modifications.md](modifications.md)). La page affiche le bouton toute
seule, dans le Diagnostic et dans la Vue d'ensemble.
