# PRD-05 : Historique des mesures

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | M | — | PRD-01 |

## Problème

Les temps de réponse (box, internet) ne sont gardés que 2 minutes, et les tests de débit sont
perdus quand le serveur s'arrête. On ne peut pas savoir si le réseau est lent le soir, ni si une
correction (changement de canal) a vraiment amélioré les choses.

## Objectif (une seule responsabilité)

Enregistrer les mesures sur disque et les afficher sur 24 heures, 7 jours et 30 jours.

## Hors périmètre

- Mesurer de nouvelles choses (débit en continu, etc.).
- Les alertes (PRD-22).

## Exigences fonctionnelles

- **EF-1** : chaque minute, le serveur agrège les pings de la minute écoulée, pour la box et pour
  internet :
  - moyenne, maximum, pertes (%), nombre d'échantillons ;
  - sur une ligne JSON ajoutée à `data/mesures/AAAA-MM-JJ.jsonl` :
    `{"t":1795878760,"box":{"avg":4.2,"max":12,"loss":0,"n":20},"net":{…}}`.
- **EF-2** : chaque test de débit est ajouté à `data/debits.jsonl` avec son **contexte** :
  - bande et canal du Mac au moment du test (scan WiFi) ;
  - signal, vitesse du lien ;
  - ou « câble » si le Mac n'est pas en WiFi.

  L'historique de débit de `/api/state` vient de ce fichier (les 10 derniers), et plus seulement
  de la mémoire.
- **EF-3** : rétention de 30 jours. Les fichiers plus anciens sont supprimés au démarrage, puis
  une fois par jour.
- **EF-4** : `GET /api/mesures?periode=2min|24h|7j|30j` renvoie
  `{ box: [[t, avg, max, loss], …], net: […] }`, **réduit à 300 points au plus** :
  regroupement par tranche, moyenne des moyennes, maximum des maximums, moyenne des pertes.
- **EF-5** : page **Mesures** :
  - sélecteur de période (pastilles 2 min / 24 h / 7 j / 30 j) ;
  - un vrai graphique en SVG, sans bibliothèque, avec axe du temps (heures ou jours), axe des ms,
    courbe des moyennes et zone claire des maximums ;
  - les pertes en points rouges ;
  - sous chaque graphique, « Pire moment : jeudi 21:00, 85 ms en moyenne ».
- **EF-6** : la liste « Derniers tests » affiche aussi le contexte (« 5 GHz, −60 dBm » ou
  « 2,4 GHz canal 4 »).

## Conception technique

- Créer `lib/mesures.mjs`, avec des fonctions **pures** testables :
  - `agreger(echantillons) → {avg, max, loss, n}` ;
  - `reduire(points, max)` ;
  - `fichierDuJour(date)` ;
  - plus un petit gestionnaire d'écriture (`fs.appendFile`) et de purge.
- Le `Pinger` (`lib/local.mjs`) garde ses 100 échantillons pour l'affichage en direct. Ajouter
  un abonnement `onSample` ou un tampon que `mesures.mjs` vide chaque minute.
- Lecture : `readline` sur les fichiers de la période. Ne pas tout charger en mémoire pour 30
  jours : 43 200 lignes au plus, cela reste raisonnable, mais lire en flux.
- Le graphique : une fonction `graphique(svg, series, { periode })` dans `app.js`, distincte de
  `spark()`.
- `data/` est déjà ignoré par git (sinon l'ajouter).

## Garde-fous

- Écriture qui ne bloque pas : une erreur disque ne doit jamais faire tomber le serveur
  (capturer et journaliser une seule fois).
- Pas de donnée personnelle dans ces fichiers : uniquement des chiffres et la bande/canal du Mac.

## Plan de test

1. Unitaire : `agreger` (avec des pertes, sans échantillon), `reduire` (bornes, 1 point,
   10 000 points), purge (dossier temporaire avec des fichiers datés).
2. Réel :
   - laisser tourner 10 min ;
   - `periode=24h` renvoie environ 10 points ;
   - arrêter puis relancer le serveur : les points sont toujours là ;
   - un test de débit apparaît après redémarrage.
3. Captures en clair et en sombre de la page Mesures pour chaque période.

## Critères d'acceptation

- [ ] Les mesures survivent au redémarrage du serveur.
- [ ] Le graphique 24 h est lisible : axes, unités, pire moment.
- [ ] `/api/mesures` répond en moins de 300 ms sur 30 jours de données simulées.
- [ ] `docs/architecture.md` (données, API) et `docs/securite.md` (fichiers locaux) mis à jour.
