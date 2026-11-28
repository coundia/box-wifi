# PRD-16 : Réseau invité

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | L | écriture, découverte | PRD-01 |

## Problème

Les invités reçoivent le mot de passe du réseau principal. Ils voient alors tous les appareils
de la maison, et il faut changer le mot de passe pour leur retirer l'accès. La box a déjà un
réseau **isolé** : CND1 a l'isolation des clients activée (`VapIsolationEnable=1`), mais rien
ne permet de le gérer comme un réseau invité.

## Objectif (une seule responsabilité)

Gérer **un** réseau invité : l'activer ou le désactiver, vérifier son isolation, et changer son
mot de passe.

## Hors périmètre

- Portail captif.
- Limitation de débit des invités.
- Code QR, à prévoir dans un PRD séparé plus tard.

## Contrainte majeure : mots de passe

Les réglages des SSID (dont `VapIsolationEnable`) se trouvent **uniquement** dans
`wlan_wlansssidconf_lua.lua`. Ce point renvoie aussi les mots de passe WiFi **en clair**. Ce PRD
doit donc d'abord créer une **lecture nettoyée**.

## Exigences fonctionnelles

### Partie A : lecture nettoyée (prérequis, réutilisable par PRD-21)

- **EF-A1** : `router.get(vue, point, { ttl, sanitize: true })` supprime les champs dont le nom
  correspond à `/KeyPassphrase|WEPKey|PreSharedKey|Secret|Password/i` **avant** la mise en cache
  et avant tout retour.
  - Chaque mot de passe est remplacé par une **empreinte** :
    `KeyPassphrase_fp = sha256(valeur).slice(0, 8)`. On peut ainsi savoir si deux réseaux ont le
    même mot de passe sans jamais le connaître.
  - Le corps brut n'est **jamais** journalisé ni stocké.
- **EF-A2** : test unitaire qui vérifie qu'aucune valeur de mot de passe ne survit dans l'objet
  mis en cache.

### Partie B : gestion du réseau invité

- **EF-B1** : `readBox` ajoute `guest` :
  - le réseau désigné comme invité : par défaut le premier SSID **actif et isolé**, ici CND1 ;
    sinon un choix enregistré dans `data/reglages.json` ;
  - avec `{ id, name, enabled, isolated, band, security, clients }`.
- **EF-B2** : actions :
  - `guestToggle { enabled }` : réutiliser `ssidEnable`, avec le même garde-fou « pas le réseau
    de ce Mac » ;
  - `guestIsolation { isolated }` : envoi partiel de `VapIsolationEnable` + `_InstID`. À
    confirmer en découverte.
- **EF-B3** : action `guestPassword { password }` : nouveau mot de passe de 8 à 63 caractères
  ASCII. Il faut **chiffrer** le champ comme l'interface officielle (champ `encode="1"`) :
  - générer `key` et `iv` : 16 caractères aléatoires chacun (`randomNum(16)` de la page) ;
  - `valeurChiffrée = AES-CBC(ZeroPadding)`, avec la clé `SHA256(key)` (32 octets) et l'IV des
    16 premiers octets de `SHA256(iv)`. C'est le comportement de CryptoJS quand on lui passe un
    `WordArray` de 32 octets comme IV. **À vérifier**, voir ci-dessous ;
  - ajouter au corps `encode=<encodeURIComponent(RSA_PKCS1(clé publique, key + "+" + iv))>` ;
  - **validation obligatoire avant tout envoi** : exécuter `jquery/crypto-js.min.js` (servi par la
    box) dans `node:vm`, chiffrer la même valeur avec les mêmes `key`/`iv` via
    `encodeParaValue` (code de la page d'accueil, fonction recopiée) et comparer octet par octet
    avec l'implémentation Node. Écrire ce test dans `test/`, avec la fonction recopiée.
- **EF-B4** : page **WiFi**, carte « Réseau invité » :
  - nom, état, isolation (« les invités ne voient pas vos appareils ») ;
  - appareils connectés dessus ;
  - boutons : Activer/Désactiver, Changer le mot de passe (saisie masquée, jamais réaffichée).

## Découverte

1. Formulaire SSID de `wlanBasic` : nom exact du champ d'isolation, et comportement d'un envoi
   partiel `VapIsolationEnable` + `_InstID`.
2. Chiffrement : relire `InitialPostData`, `encodeParaValue`, `encodeKey` et `randomNum` dans la
   page d'accueil, et confirmer la taille de l'IV.
3. Tester le changement de mot de passe **uniquement sur un SSID désactivé et sans usage**
   (`ssid3`, AP3). On ne peut pas remettre l'ancien mot de passe, puisqu'on ne le connaît pas :
   prévenir l'utilisateur avant. **Aucun test sur CND1, CND2 ou CND5 sans son accord.**

## Garde-fous

- Le nouveau mot de passe n'apparaît ni dans l'historique, ni dans les journaux, ni dans
  `/api/state`. L'historique note seulement « mot de passe du réseau invité changé », **sans**
  annulation possible.
- Refuser de désigner comme invité le réseau auquel ce Mac est connecté.

## Critères d'acceptation

- [ ] Lecture nettoyée : test prouvant l'absence de mot de passe dans le cache.
- [ ] Chiffrement identique à CryptoJS, prouvé par un test.
- [ ] Activer/désactiver et isolation : cycle sans effet sur `ssid3` (désactivé), état final
      identique.
- [ ] `docs/securite.md` (lecture nettoyée, chiffrement) et `docs/protocole-box.md` (champs
      `encode`) mis à jour.
