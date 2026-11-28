# PRD-11 : Blocage à horaires

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | M | écriture | PRD-01, PRD-10 |

## Problème

Le blocage actuel coupe internet à un appareil **toute la journée**. Les parents veulent plutôt
couper un téléphone **la nuit** (22:00–07:00) ou pendant les devoirs, sans y penser chaque jour.

## Objectif (une seule responsabilité)

Créer, modifier, activer, désactiver et supprimer des **plages horaires** de coupure d'internet
par appareil.

## Hors périmètre

- Le filtrage de sites par appareil (`FilterMode` `BlackList`/`WhiteList` du contrôle parental).
- Les quotas de temps (« 2 h par jour ») : la box ne les gère pas.

## Ce qu'on sait déjà (contrôle parental de la box)

Vue `parentCtrl`, point `firewall_parentctrl_lua.lua`, objet `OBJ_PARENT_CONTROL_ID`.

Champs d'une fiche :
- `Enable` ;
- `ChildId` (MAC), `Name` (32 caractères maximum annoncés) ;
- `Week` : masque de 7 bits, **dimanche → samedi**, bit de poids fort = dimanche. Exemples :
  127 = tous les jours, 62 = lundi–vendredi (`0111110`) ;
- `StartHour`, `StartMin`, `EndHour`, `EndMin` ;
- `FilterMode=NotAllowed` (= « Ban Internet Access » pendant la plage) ;
- `URLCnt`, `URL0..9`.

Création : `_InstID=-1`. Suppression : `IF_ACTION=Delete` + fiche complète. Le format exact est
déjà écrit dans `BoxActions._pcFields()`. Plusieurs fiches peuvent viser la même MAC : la box en
contient déjà deux pour l'appareil « LocalHost ».

## Découverte (à faire en premier)

Avec la MAC fictive `02:42:42:42:42:42` :
1. Créer une fiche **22:00–07:00** (fin < début). La box l'accepte-t-elle ? Comment la
   relit-elle ?
2. Si elle refuse, la plage de nuit doit être découpée en **deux fiches** : 22:00–23:59 les jours
   J, et 00:00–07:00 les jours J+1. Le décalage des jours se fait par rotation du masque.
3. Supprimer les fiches de test et vérifier que la liste est identique à l'origine.
4. L'effet réel d'une plage (coupure effective à l'heure dite) ne peut être vérifié qu'avec un
   vrai appareil. Le faire seulement avec l'accord de l'utilisateur, sur une plage de 5 minutes.

## Parcours utilisateur

1. Page **Blocages** : sur chaque appareil, bouton **« Horaires »**.
2. Fenêtre :
   - jours (cases dim. à sam.) ;
   - heure de début et heure de fin ;
   - préréglages : « Nuits 22:00–07:00 », « Soirées de semaine 20:00–22:00 », « Heures d'école
     08:00–13:00 lun.–ven. ».
3. Liste des plages de l'appareil, chacune avec un interrupteur actif/inactif, « Modifier » et
   « Supprimer ».
4. La liste « Blocages enregistrés » affiche « coupé maintenant » si une plage est en cours, d'après
   l'heure de la box (PRD-10).

## Exigences fonctionnelles

- **EF-1** : actions dans `lib/actions.mjs` :
  - `scheduleAdd { mac, name, days, start: "22:00", end: "07:00" }` : crée une ou deux fiches
    selon la découverte ;
  - `scheduleEdit { id, days, start, end }` ;
  - `scheduleToggle { id, enabled }` ;
  - `scheduleDelete { id }`.

  Chaque action a vérification et annulation.
- **EF-2** : `scheduleDelete` n'est permis que pour les fiches **créées par le tableau de bord**
  (comme `pcDelete`). Pour les fiches créées ailleurs, seuls `scheduleEdit` et `scheduleToggle`
  sont permis.
- **EF-3** : **cohérence avec le blocage permanent existant** :
  - `_block` ne doit réutiliser **que** les fiches « toute la journée » (`allDay`). Sinon il en
    crée une nouvelle. Aujourd'hui il réutilise n'importe quelle fiche `NotAllowed` et
    écraserait une plage horaire : **à corriger dans ce PRD** ;
  - `_unblock` ne désactive **que** les fiches « toute la journée ». Les plages horaires gardent
    leur propre interrupteur.
- **EF-4** : garde-fous : ce Mac et le répéteur refusés (comme `_block`) ; heures valides ;
  au moins un jour ; début ≠ fin.
- **EF-5** : `describeRule()` (`lib/box.mjs`) expose `days[]`, `start`, `end`, `actifMaintenant`
  (calculé avec l'heure de la box).

## Plan de test

1. Unitaire :
   - masque des jours (aller et retour), rotation J+1 pour le découpage de nuit ;
   - `_block` qui ne touche pas une plage horaire ;
   - `_unblock` qui ne désactive pas une plage horaire ;
   - suppression refusée pour une fiche non créée ici.
2. Réel sans effet : cycle complet (créer, modifier, désactiver, supprimer) avec
   `02:42:42:42:42:42`, puis état final identique.
3. Captures de la fenêtre « Horaires » en clair et en sombre.

## Critères d'acceptation

- [ ] Une plage de nuit se crée en un clic avec le préréglage, et apparaît correctement relue.
- [ ] Le blocage permanent et les plages horaires d'un même appareil n'interfèrent pas.
- [ ] `docs/modifications.md` (actions, découpage éventuel) et `docs/fonctionnalites.md` mis à jour.
