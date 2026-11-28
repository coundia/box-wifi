# PRD-09 : Débit de l'abonnement

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | S | — | PRD-05 |

## Problème

Le test de débit a mesuré 13 Mbit/s, mais on ne sait pas si c'est la **limite de l'abonnement**
ou celle du **WiFi**. Le tableau de bord ne connaît pas le débit souscrit.

## Objectif (une seule responsabilité)

Comparer chaque test de débit au débit souscrit et dire clairement d'où vient la limite.

## Hors périmètre

- Lancer des tests automatiques en continu.
- Récupérer l'offre auprès d'Orange.

## Exigences fonctionnelles

- **EF-1** : page **Mesures**, carte « Votre abonnement » avec débit descendant et débit montant
  (Mbit/s), modifiables. Enregistrés dans `data/reglages.json`
  (`{ "abonnement": { "descendant": 50, "montant": 20 } }`).
- **EF-2** : chaque test affiche le **pourcentage** de l'abonnement (« 13 Mbit/s, 26 % de votre
  abonnement »).
- **EF-3** : nouvelle règle dans `lib/diagnose.mjs`, qui utilise le dernier test de moins de 24 h
  et son **contexte** (PRD-05 : bande du Mac au moment du test) :

| Situation | Niveau | Message |
|---|---|---|
| Test en 2,4 GHz sous 60 % de l'abonnement | Conseil | « Refaire le test en 5 GHz ou en câble pour savoir si la ligne est en cause » |
| Test en 5 GHz ou câble sous 60 % | À corriger | « Débit bien inférieur à l'abonnement », avec étapes : refaire le test en câble sur LAN2, redémarrer la box, appeler Orange avec les mesures |
| Test en 5 GHz ou câble au-dessus de 85 % | OK | « La ligne fournit le débit de l'abonnement » |

- **EF-4** : sans abonnement saisi, aucune de ces règles ne s'applique, et la carte invite à le
  renseigner.

## Conception technique

- Créer `lib/reglages.mjs` : lecture et écriture atomique de `data/reglages.json`, avec des
  valeurs par défaut.
- `POST /api/reglages { abonnement: { descendant, montant } }` : nombres de 1 à 10 000, ou `null`
  pour effacer.
- `diagnose()` reçoit `reglages` et `dernierTest` (avec son contexte) en plus de ses paramètres
  actuels.

## Plan de test

1. Unitaire : les 3 situations et leurs bornes (59 %, 60 %, 85 %), plus l'absence d'abonnement
   et un test de plus de 24 h.
2. Réel : saisir un abonnement, lancer un test, vérifier le pourcentage et le constat.

## Critères d'acceptation

- [ ] Le pourcentage s'affiche pour chaque test.
- [ ] Le constat change selon la bande du test.
- [ ] `docs/diagnostic.md` contient la nouvelle règle.
