# PRD-19 : État du téléphone fixe (VoIP)

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | S | lecture, découverte | — |

## Problème

La box a une connexion `VoIP` (VLAN 51) pour le téléphone fixe. Quand le téléphone ne marche
pas, rien dans le tableau de bord ne dit si la ligne est enregistrée chez Orange ou si le combiné
est mal branché.

## Objectif (une seule responsabilité)

Afficher l'état de la ligne téléphonique et du combiné, et signaler une ligne hors service.

## Hors périmètre

- Configurer la ligne (identifiants SIP).
- Journal des appels.

## Ce qu'on sait déjà

- Connexion WAN `VoIP` : `DEV.IP.IF4`, VLAN 51, IP privée 11.x, `ConnStatus=Connected`.
- Menu `voipStatus`, zones `Voip_lineStatus_t.lp` et `Voip_phoneStatus_t.lp`. Points de données
  probables : `Voip_lineStatus_lua.lua` et `Voip_phoneStatus_lua.lua`. **À confirmer.**

## Découverte

- Champs : état d'enregistrement (`Registered` / `Error` / `Disabled`…), numéro, port (TEL1,
  TEL2), état du combiné (décroché, raccroché, non branché).
- La ligne est-elle configurée ? L'utilisateur a-t-il un abonnement téléphone ? Si aucune ligne
  n'est configurée, la fonction s'efface.

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `voip: { lines: [{ port, registered, status, number }], wan: { connected } }`.
  Cache de 60 s. Le numéro est **masqué** sauf les 2 derniers chiffres (`•• •• •• •• 45`).
- **EF-2** : page **Box et répéteur**, carte « Téléphone » : état de chaque ligne en langage
  clair :
  - « Ligne en service » ;
  - « Ligne non enregistrée chez Orange » ;
  - « Combiné non détecté sur TEL1 ».
- **EF-3** : diagnostic : ligne configurée mais non enregistrée depuis plus de 5 min → **À
  corriger**, avec ces étapes : vérifier la fibre, redémarrer la box, appeler Orange.
- **EF-4** : si aucune ligne n'est configurée, la carte est masquée et aucune règle ne s'applique.

## Plan de test

1. Unitaire : analyse du format découvert, masquage du numéro, règle (avec et sans ligne).
2. Réel : comparer avec l'interface officielle (VoIP › Status).

## Critères d'acceptation

- [ ] État affiché en clair, numéro masqué.
- [ ] `docs/protocole-box.md` et `docs/diagnostic.md` mis à jour.
