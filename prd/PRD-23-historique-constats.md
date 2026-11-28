# PRD-23 : Historique des constats

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 4 (diagnostic) | M | — | PRD-01 |

## Problème

Le diagnostic montre l'état **actuel** seulement. On ne sait pas depuis quand un problème existe,
s'il revient chaque soir, ni si une correction l'a vraiment fait disparaître.

## Objectif (une seule responsabilité)

Mémoriser l'apparition et la disparition de chaque constat, et les afficher.

## Hors périmètre

- Les notifications (PRD-22, qui s'appuie sur ce PRD).
- Les mesures chiffrées (PRD-05).

## Exigences fonctionnelles

- **EF-1, identifiants stables** : chaque appel à `add()` dans `lib/diagnose.mjs` reçoit un `id`
  stable :
  - `fibre`, `mac-24ghz`, `encombrement-24ghz`, `canal-24ghz`, `bruit-24ghz`, `signal-faible`,
    `pertes`, `latence`, `emetteur-proche`, `5ghz-degage`, `box-sante`, `cpu`, `memoire` ;
  - avec un suffixe si plusieurs : `securite:<id SSID>`, `ssid-inutile:<id SSID>`,
    `repeteur:<id>`, `port-tv:<wan>`.
- **EF-2, anti-oscillation** : un constat n'est « apparu » qu'après **2 évaluations de suite**, et
  « disparu » qu'après **2 min d'absence**. La latence, en particulier, oscille.
- **EF-3** : transitions ajoutées à `data/constats.jsonl` :
  `{"t":…,"id":"canal-24ghz","niveau":"warn","titre":"…","evenement":"apparu|disparu|niveau"}`.
  Les constats actifs et leur date d'apparition sont gardés dans `data/constats-actifs.json`, pour
  survivre au redémarrage. Rétention : 90 jours.
- **EF-4** : `/api/state` ajoute à chaque constat `depuis` (horodatage) et `occurrences30j`
  (nombre d'apparitions sur 30 jours).
- **EF-5** : interface :
  - Diagnostic et Vue d'ensemble : « depuis 3 j » à côté du titre, et « revient souvent (8 fois
    en 30 j) » quand c'est le cas ;
  - page **Historique** : deux onglets, « Modifications » (existant) et « Constats » (frise : date,
    apparu ou disparu, titre, durée) ;
  - quand une modification de l'historique fait disparaître un constat dans les 10 min, afficher
    « a corrigé : <titre> » sous la modification.
- **EF-6** : `GET /api/constats?jours=30` renvoie la frise.

## Conception technique

- Créer `lib/constats.mjs` : classe `SuiviConstats`, avec la fonction pure
  `transitions(actifsAvant, constatsMaintenant, maintenant) → { actifsApres, evenements }`.
- `server.mjs` : appeler le suivi après chaque `refresh()`. Le diagnostic est aujourd'hui
  recalculé à chaque `/api/state`. Le recalculer **une fois** après `refresh()`, le garder dans
  `latest`, puis le servir.

## Plan de test

1. Unitaire : apparition après 2 évaluations, disparition après 2 min, changement de niveau,
   survie au redémarrage (fichier temporaire), rattachement « a corrigé ».
2. Réel : laisser tourner 1 h. La frise doit montrer l'apparition des constats existants et
   aucune oscillation de « latence ».

## Critères d'acceptation

- [ ] Chaque constat a un identifiant stable, couvert par un test qui échoue si un `add()` n'en a
      pas.
- [ ] « Depuis » et la frise sont justes après un redémarrage du serveur.
- [ ] `docs/diagnostic.md` liste les identifiants.
