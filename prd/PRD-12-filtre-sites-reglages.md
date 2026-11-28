# PRD-12 : Réglages du filtre de sites

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | S | écriture | PRD-01 |

## Problème

La page **Filtre de sites** affiche l'état du filtre (actif ou non, liste noire ou blanche) sans
permettre de le changer. Pour suspendre le filtre un moment, il faut passer par l'interface
officielle.

## Objectif (une seule responsabilité)

Activer ou désactiver le filtre de sites, et choisir entre liste noire et liste blanche.

## Hors périmètre

- La liste des adresses (déjà faite).
- Le filtre MAC du pare-feu, qui partage la même page de la box : **ne jamais y toucher**.

## Ce qu'on sait déjà

Vue `filterCriteria`, point `firewall_filterglobal_lua.lua`, objet `OBJ_FWBASE_ID` :

```
_InstID=IGD  MacFilterEnable=0  MacFilterTarget=Permit  UrlFilterEnable=1  UrlFilterTarget=0
```

`UrlFilterTarget` : `0` = liste noire, `1` = liste blanche.

## Découverte

- Lire le formulaire du bloc « filtre global » dans la page `filterCriteria`. Repérer les champs
  envoyés : radios `UrlFilterEnable`, select `UrlFilterTarget`, et probablement `MacFilterEnable`,
  `MacFilterTarget`.
- Vérifier qu'un **envoi partiel**
  `IF_ACTION=Apply&_InstID=IGD&UrlFilterEnable=1&UrlFilterTarget=0` (valeurs actuelles, donc sans
  effet) est accepté (`SUCC`) et **ne change pas** `MacFilterEnable` / `MacFilterTarget`.

## Exigences fonctionnelles

- **EF-1** : action `urlFilterSet { enabled, mode: 'black'|'white' }` :
  - envoi **partiel** : uniquement `_InstID`, `UrlFilterEnable`, `UrlFilterTarget` ;
  - vérification par relecture ;
  - annulation vers l'état précédent.
- **EF-2** : page **Filtre de sites** :
  - interrupteur « Filtre actif » ;
  - choix du mode : « Interdire ces sites (liste noire) » ou « N'autoriser que ces sites (liste
    blanche) ».
- **EF-3** : confirmations :
  - désactivation : « Les N sites de la liste redeviennent accessibles à tous les appareils. » ;
  - **passage en liste blanche** : bouton rouge, et ce texte : « Tous les sites qui ne sont pas
    dans la liste (N adresses) seront bloqués pour tous les appareils de la maison, y compris les
    mises à jour et les applications. » ;
  - liste blanche avec une liste de moins de 3 adresses : refuser, avec le message « Ajoutez
    d'abord les sites à autoriser ».
- **EF-4** : diagnostic : « Filtre de sites désactivé alors que la liste contient N adresses »
  (Conseil), avec un bouton pour le réactiver.

## Garde-fous

- Le corps envoyé ne doit **jamais** contenir `MacFilterEnable` ni `MacFilterTarget`. Ajouter un
  test qui l'impose.

## Plan de test

1. Unitaire : champs envoyés (absence des champs MAC), annulation, refus de la liste blanche
   vide.
2. Réel sans effet : envoi des valeurs actuelles, `SUCC`, état identique (y compris
   `MacFilterEnable=0`).
3. Effet réel (désactiver puis réactiver) **seulement avec l'accord de l'utilisateur**.

## Critères d'acceptation

- [ ] Activer et désactiver le filtre fonctionnent, avec annulation.
- [ ] Le filtre MAC n'est jamais modifié (test et relecture).
- [ ] `docs/modifications.md` et `docs/fonctionnalites.md` mis à jour.
