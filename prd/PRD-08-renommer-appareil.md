# PRD-08 : Renommer un appareil

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | S | — | PRD-01 |

## Problème

Les noms donnés par la box sont souvent absents ou peu parlants (« Inconnu », « LocalHost »,
« iPhone » en double). Impossible de savoir qui est qui, surtout pour bloquer le bon appareil.

## Objectif (une seule responsabilité)

Donner un **surnom local** à un appareil, mémorisé par le tableau de bord et affiché partout.

## Hors périmètre

- Renommer l'appareil sur la box ou sur l'appareil lui-même (le nom d'hôte vient de l'appareil).
- Grouper les appareils par personne.

## Parcours utilisateur

1. Page **Appareils** : un petit bouton crayon à côté du nom.
2. Clic : le nom devient un champ. Entrée enregistre, Échap annule, un champ vide efface le
   surnom.
3. Le surnom remplace le nom partout : Appareils, Blocages, liste « Bloquer un appareil »,
   Diagnostic, Historique (pour les nouvelles entrées).

## Exigences fonctionnelles

- **EF-1** : stockage dans `data/noms.json` : `{ "<mac>": { "nom": "TV salon", "maj": 1795… } }`.
- **EF-2** : `POST /api/nom { mac, nom }` :
  - `nom` est nettoyé : espaces retirés aux extrémités, caractères de contrôle supprimés, 40
    caractères au plus ;
  - un `nom` vide supprime l'entrée.
- **EF-3** : `/api/state` applique les surnoms **avant** le diagnostic : `client.alias` vaut le
  surnom, et le nom affiché le prend en priorité.
- **EF-4** : les fiches de blocage (`access`) de même MAC affichent aussi le surnom.
- **EF-5** : pour une adresse privée, l'interface prévient que le surnom sera perdu si l'appareil
  change d'adresse.

## Conception technique

- Créer `lib/noms.mjs` : `charger()`, `enregistrer(mac, nom)` (écriture atomique : fichier
  temporaire puis `rename`) et `appliquer(box)`.
- `server.mjs` : nouvelle route avec les mêmes contrôles que `/api/action` (origine, JSON,
  PRD-03 si fait). Appeler `appliquer()` dans `state()`.
- `public/app.js` :
  - `renderClients` : bouton crayon et édition en place ;
  - **ne pas** reconstruire la ligne en cours d'édition lors du rafraîchissement de 5 s. Garder un
    état `editionMac`, comme `chanChoice` pour le sélecteur de canal.
- `lib/diagnose.mjs` : `label(c)` utilise `c.alias || c.name || …`.

## Garde-fous

- Tout surnom passe par `esc()` à l'affichage.
- MAC validée (`/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/`).

## Plan de test

1. Unitaire : nettoyage, longueur, suppression, `appliquer` sur une fausse `box`.
2. Réel :
   - renommer un appareil ;
   - le nom apparaît dans les 4 pages concernées ;
   - il survit au redémarrage du serveur ;
   - l'effacer.
3. Capture de la page Appareils pendant l'édition.

## Critères d'acceptation

- [ ] Renommer, effacer et persister fonctionnent.
- [ ] L'édition n'est pas interrompue par le rafraîchissement automatique.
- [ ] `docs/fonctionnalites.md` mis à jour.
