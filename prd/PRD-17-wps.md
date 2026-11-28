# PRD-17 : Contrôle du WPS

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | S | écriture, découverte | PRD-01 |

## Problème

Le WPS permet de connecter un appareil sans mot de passe, en appuyant sur un bouton ou avec un
code PIN. Le **mode PIN** est une faiblesse connue : son code peut être deviné en quelques
heures. On ne sait pas aujourd'hui si le WPS de la box est actif.

## Objectif (une seule responsabilité)

Afficher l'état du WPS, le désactiver ou le réactiver, et signaler le mode PIN.

## Hors périmètre

- Lancer un appairage WPS depuis le tableau de bord. À noter comme idée dans
  `docs/reste-a-faire.md`.

## Découverte

- Menu `wps` (zone `wlan_wps_t.lp`), point de données probable `wlan_wps_lua.lua`. **À
  confirmer.**
- Champs : activation (par radio ou par SSID ?), mode (bouton / PIN), PIN de la box (**ne pas
  l'afficher**).
- Envoi partiel possible pour l'activation ?

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `wps: { enabled, modes: ['bouton', 'pin'], par: [...] }`. **Ne
  jamais** remonter le PIN.
- **EF-2** : action `wpsSet { enabled }`, avec vérification et annulation.
- **EF-3** : diagnostic :
  - WPS PIN actif → **À corriger** : « Le WPS par code PIN est une faiblesse connue », avec un
    bouton « Désactiver le WPS » ;
  - WPS par bouton seul → **Conseil** : « Désactivez-le si personne ne s'en sert ».
- **EF-4** : page **WiFi**, ligne « WPS : actif (bouton) / inactif ».

## Plan de test

1. Unitaire : analyse du format découvert, règle de diagnostic, absence du PIN dans l'état.
2. Réel : renvoyer l'état actuel (sans effet), `SUCC`, état identique. La désactivation réelle
   se fait avec l'accord de l'utilisateur. Elle ne coupe pas le WiFi d'habitude, mais le
   vérifier en découverte.

## Critères d'acceptation

- [ ] État du WPS affiché, PIN jamais exposé.
- [ ] Désactivation possible avec annulation.
- [ ] `docs/diagnostic.md` mis à jour.
