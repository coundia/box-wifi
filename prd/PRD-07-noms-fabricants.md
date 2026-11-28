# PRD-07 : Noms des fabricants

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 2 (confort) | S | — | PRD-01 |

## Problème

Plusieurs appareils s'affichent « Inconnu » ou « Appareil sans nom » : la box ne connaît pas leur
nom d'hôte. Leur fabricant aiderait à les reconnaître (« Samsung », « Apple », « TP-Link »).

## Objectif (une seule responsabilité)

Déduire le fabricant de l'adresse MAC (les 3 premiers octets, ou « OUI ») et l'afficher.

## Hors périmètre

- Deviner le type d'appareil (téléphone, TV…).
- Renommer un appareil (PRD-08).

## Exigences fonctionnelles

- **EF-1** : `npm run maj-fabricants` télécharge la liste officielle de l'IEEE
  (`https://standards-oui.ieee.org/oui/oui.csv`) et la convertit en `data/oui.json`
  (`{ "04B9E3": "Samsung", … }`). C'est la **seule** connexion extérieure du PRD, et elle ne part
  que sur cette commande.
- **EF-2** : les noms sont raccourcis : retirer « Co., Ltd. », « Inc. », « Corporation »,
  « Technologies », « Electronics »… pour obtenir « Samsung », « Apple », « Xiaomi ».
- **EF-3** : `fabricant(mac)` renvoie `null` pour les **adresses privées** (bit « localement
  administrée » : 2e caractère hexadécimal dans `2 6 A E`). Ces adresses ne correspondent à aucun
  fabricant.
- **EF-4** : `readBox` ajoute `vendor` à chaque client.
- **EF-5** : interface (page Appareils, liste de blocage, Blocages) :
  - sans nom, afficher le fabricant à la place de « Inconnu » (ex. « Samsung ») ;
  - avec un nom, afficher le fabricant en petit, sous l'adresse MAC ;
  - adresse privée sans nom : garder « Appareil sans nom » avec la mention « adresse privée ».
- **EF-6** : si `data/oui.json` est absent, tout fonctionne comme aujourd'hui (aucune erreur).

## Conception technique

- `lib/oui.mjs` : chargement paresseux de `data/oui.json` (une fois), `fabricant(mac)` et
  `raccourcir(nom)`.
- `scripts/maj-fabricants.mjs` : `fetch` puis analyse CSV. Attention aux guillemets et aux
  virgules dans les noms : écrire un petit analyseur, sans bibliothèque. Écriture atomique
  (fichier temporaire puis renommage).
- Ordre de priorité du nom affiché : surnom (PRD-08, s'il existe) > nom donné par la box >
  fabricant > « Appareil sans nom ».
- Le diagnostic (`label()` dans `lib/diagnose.mjs`) utilise le même ordre.

## Garde-fous

- Aucun envoi de MAC vers l'extérieur. La recherche est **locale**.
- `data/oui.json` n'est pas versionné (environ 1 Mo).

## Plan de test

1. Unitaire :
   - `raccourcir` (10 noms réels de la liste IEEE) ;
   - `fabricant` (connu, inconnu, adresse privée, majuscules et minuscules, séparateurs `:` et `-`) ;
   - analyseur CSV (guillemets, virgules).
2. Réel :
   - `npm run maj-fabricants` ;
   - vérifier que les appareils câblés connus (ex. MAC `04:b9:e3…`) affichent un fabricant ;
   - vérifier que les adresses privées n'en ont pas.

## Critères d'acceptation

- [ ] Plus aucun appareil à adresse **publique** n'affiche « Inconnu » quand son fabricant est
      dans la liste.
- [ ] `docs/securite.md` mentionne le téléchargement de la liste IEEE, déclenché par
      l'utilisateur.
