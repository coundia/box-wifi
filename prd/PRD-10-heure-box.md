# PRD-10 : Heure de la box

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | S | lecture, découverte | PRD-01 |

## Problème

Les blocages à horaires (PRD-11) s'appuient sur **l'horloge de la box**. Si elle est fausse
(mauvais fuseau, serveur de temps injoignable), un blocage « 22:00–07:00 » s'applique au
mauvais moment, sans que personne ne comprenne pourquoi.

## Objectif (une seule responsabilité)

Lire l'heure et le fuseau de la box, les comparer à l'heure du Mac et signaler un écart.

## Hors périmètre

- Modifier le fuseau ou le serveur de temps. Le noter dans `docs/reste-a-faire.md` si l'écart
  est fréquent.

## Découverte (à faire en premier)

- Vue `sntp` (menu « SNTP », zone `sntp_t.lp`). Point de données probable : `sntp_lua.lua`.
  **À confirmer** avec la procédure de `regles-communes.md` §4.
- La page d'accueil de la box appelle aussi `/?_type=hiddenData&_tag=sntp_data`. Tester si ce
  point donne l'heure courante **sans** ouvrir de vue (il pourrait éviter un changement de vue).
- Noter : format de l'heure (chaîne locale ? secondes ?), champ du fuseau (ex. `TimeZone`),
  serveurs NTP, état de synchronisation.

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `clock: { boxTime, timezone, ntpServers, synced, ecartSecondes }`.
  `ecartSecondes` = heure de la box − heure du Mac, au moment de la lecture. Durée de cache :
  300 s, mais l'écart est recalculé à chaque lecture.
- **EF-2** : page **Box et répéteur**, fiche « La box » : ligne « Heure de la box : 16:42
  (GMT+0), synchronisée ».
- **EF-3** : règle de diagnostic :

| Condition | Niveau | Message |
|---|---|---|
| \|écart\| > 120 s ou non synchronisée | À corriger | « L'horloge de la box a N min d'écart : les blocages à horaires seront décalés », avec le chemin dans l'interface officielle (Internet › SNTP) |
| sinon | OK | « Horloge de la box à l'heure » |

## Conception technique

- `lib/box.mjs` : nouveau `safe(…)` pour la lecture.
- Comparer à `Date.now()`. Attention au fuseau : le Sénégal est en GMT+0 sans heure d'été, mais
  ne pas le supposer. Utiliser le fuseau renvoyé par la box pour convertir.

## Plan de test

1. Unitaire : analyse du format découvert, calcul de l'écart, règle (119 s / 121 s).
2. Réel : l'heure affichée correspond à celle de l'interface officielle (Internet › SNTP).

## Critères d'acceptation

- [ ] L'heure de la box est affichée, et l'écart est signalé au-delà de 2 min.
- [ ] `docs/protocole-box.md` (point de données et format) et `docs/diagnostic.md` mis à jour.
