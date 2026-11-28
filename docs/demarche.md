# Démarche : du « routeur lent » au tableau de bord

Journal de ce qui a été fait le 28/11/2026, dans l'ordre, avec les mesures qui ont guidé
chaque étape.

## 1. Le problème de départ

« Mon routeur est lent » : l'interface officielle (https://192.168.1.1) est pénible à utiliser,
et la connexion paraît lente.

## 2. Premières mesures

| Mesure | Résultat | Normal |
|---|---|---|
| Ping de la box depuis le Mac | 4 à 120 ms, très irrégulier | moins de 5 ms |
| Connexion HTTPS à la box | 0,33 s rien que pour la poignée de main TLS | moins de 0,05 s |
| Page d'accueil de la box | 156 Ko (connexion), 192 Ko une fois connecté | |
| Débit internet depuis le Mac | **13 Mbit/s** en réception, 16 en envoi | dépend de l'abonnement |
| Lien WiFi du Mac | 2,4 GHz, canal 4, 52 Mbit/s, signal −55 à −71 dBm, **bruit −75 dBm** | bruit vers −90 dBm |

Conclusion : la box elle-même allait bien (processeur entre 11 et 43 %, mémoire à 70 %, fibre
connectée). La lenteur venait **du WiFi** et, pour l'interface, d'un processeur faible qui sert
des pages lourdes.

## 3. Comprendre l'interface de la box

- Lecture du JavaScript de la page de connexion : mot de passe haché `SHA-256(mot de passe +
  jeton)`, jeton de session.
- Connexion réussie en script. Découverte de l'arbre des menus (`menuTreeJSON`) et des pages de
  données (`*_lua.lua`).
- Premier blocage : les données répondaient `SessionTimeout`. Après essais, la règle est apparue :
  **une donnée n'est lisible que si sa page est la dernière ouverte**.
- Tout est décrit dans [protocole-box.md](protocole-box.md).

## 4. Diagnostic détaillé

Les données de la box ont montré :
- **11 appareils WiFi sur 12 en 2,4 GHz**, alors que le 5 GHz (CND5) était presque vide. Les
  deux bandes ont des noms différents et le band steering est désactivé.
- Canal 2,4 GHz **4**, choisi automatiquement par la box. Il chevauche les voisins des canaux 1, 6 et 7.
- CND2 en **WPA/WPA2 mixte avec TKIP**.
- CND1 diffusé mais presque inutilisé (0,4 % du trafic).
- Plusieurs appareils à −80 / −91 dBm derrière le répéteur.
- Répéteur ZTE H3601P relié **en câble à 1 Gbit/s**, ce qui est le bon montage.

## 5. Construire le tableau de bord

1. **Lecture seule d'abord** : serveur Node sans dépendance, session unique, file d'attente,
   cache, lecture en arrière-plan. La page s'affiche immédiatement au lieu d'attendre la box.
2. **Diagnostic** : règles chiffrées avec explications et étapes de correction
   ([diagnostic.md](diagnostic.md)).
3. **Mesures locales** : ping continu, scan WiFi macOS (carte des canaux), test de débit.
4. **Interface** : page en français, thèmes clair et sombre, installable comme application.

## 6. Corrections en un clic

- Analyse de la fonction d'envoi de l'interface officielle (`dataPost`). Elle exige un jeton par
  page et une **signature RSA** du contenu (en-tête `Check`), avec une clé publique présente dans
  la page.
- Validation sur la vraie box par une requête **sans effet** : désactiver un réseau déjà
  désactivé. Une requête mal signée est refusée : la box vérifie bien la signature.
- Boutons :
  - canal 2,4 GHz ;
  - WPA2-AES ;
  - désactivation d'un réseau ;
  - redémarrage.
- Chaque bouton passe par une confirmation, une vérification par relecture, l'historique et
  l'annulation ([modifications.md](modifications.md)).

## 7. Blocage d'appareils

- La box a déjà des filtres : liste blanche MAC du pare-feu (désactivée), filtre MAC du WiFi
  (désactivé), filtre de sites (actif, TikTok) et **contrôle parental** (8 fiches, dont une
  active). Les deux filtres MAC risquaient de couper tout le monde : ils n'ont pas été touchés.
- Le blocage s'appuie donc sur le contrôle parental (« Ban Internet Access » toute la journée),
  que vous utilisiez déjà.
- Validé avec une adresse MAC fictive (bloquer → débloquer → rebloquer → supprimer, état
  identique à la fin). Utilisé ensuite pour de vrai sur un téléphone de la maison.

## 8. Mise sur GitHub

- Dépôt **privé** `coundia/box-wifi`. `.env` et `historique.json` sont exclus, et aucun mot de
  passe n'a été trouvé dans les fichiers envoyés.
- L'envoi SSH était refusé (aucune clé chargée). Le premier envoi est donc passé en HTTPS par
  `gh`, sans modifier la configuration git globale.

## 9. Barre latérale et nouvelles pages

- Réorganisation en 9 pages accessibles par une barre latérale avec compteurs.
- Nouvelles pages : **Filtre de sites** (ajouter et retirer des adresses) et **Mesures**
  (historique des débits, graphiques des temps de réponse).
- Découverte en route : la box rejette, **sans message**, les noms de plus de **10 caractères**
  dans le filtre de sites, en répondant `SessionTimeout`. Corrigé par une coupe automatique et
  un message clair.

## 10. Résultat

| | Avant | Après |
|---|---|---|
| Mac | 2,4 GHz, canal 4, 13 Mbit/s mesurés | **5 GHz** (CND5) |
| Diagnostic | 7 points | 4 points |
| Interface | pages de 150 à 190 Ko, plusieurs secondes par page | réponse en ~1 ms, données relues toutes les 10 s |

Ce qui reste à faire : [reste-a-faire.md](reste-a-faire.md).
