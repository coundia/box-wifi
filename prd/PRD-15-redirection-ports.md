# PRD-15 : Redirection de ports

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | M | écriture, découverte | PRD-01, PRD-14 |

## Problème

Certains usages demandent d'ouvrir un port vers un appareil de la maison : console de jeu,
caméra, serveur personnel. La box le permet (« Port Forwarding »), seulement depuis
l'interface officielle, et sans garde-fou.

## Objectif (une seule responsabilité)

Lister, ajouter, activer/désactiver et supprimer des redirections de ports, avec des
garde-fous de sécurité.

## Hors périmètre

- UPnP.
- DMZ (exposer un appareil entier).
- IPv6.

## Ce qu'on sait déjà

- Menu `portForwarding` (Internet › Security › Port Forwarding), zone
  `firewall_portforwarding_t.lp`. Point de données probable : `firewall_portforwarding_lua.lua`.
  **À confirmer.**
- Connexion internet : `Orange-internet_IPv4` (`DEV.IP.IF3`), IP publique de type 154.124.x.x
  (pas de CGNAT à première vue). Vérifier que l'IP WAN est bien publique avant de promettre un
  accès depuis l'extérieur.

## Découverte

1. Champs d'une règle : nom, protocole (valeurs exactes : `TCP`, `UDP`, `TCP AND UDP` ?),
   connexion WAN, ports externes (début et fin), IP interne, ports internes, activation.
2. Création, suppression et activation (interrupteur `Enable` via `InstSwitch`, comme pour les
   SSID).
3. Ports utilisés par la box elle-même : lire la vue `localServiceCtrl`
   (`firewall_ipv4service_t.lp`), qui contient les ports d'administration à distance, et
   TR-069 (7547).

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `forwards: [{ id, name, enabled, protocol, extStart, extEnd, ip, intStart, intEnd }]`.
- **EF-2** : actions `forwardAdd`, `forwardToggle`, `forwardDelete` (vérification et annulation).
- **EF-3** : validation :
  - ports de 1 à 65535, début ≤ fin ;
  - pas de chevauchement avec une règle existante sur le même protocole ;
  - IP interne dans `192.168.1.2–254`, différente de la box.
- **EF-4** : garde-fous de sécurité :
  - refuser les ports externes utilisés par la box : 80, 443, 7547, et ceux trouvés dans
    `localServiceCtrl` ;
  - **avertissement rouge** pour 22, 23, 3389, 445, 139, 5900 (prise de contrôle à distance) ;
  - si l'appareil cible n'a pas d'IP réservée (PRD-14) : proposer de la réserver d'abord, sinon
    la règle se cassera quand l'IP changera.
- **EF-5** : interface : page **Redirections** (groupe Contrôle de la barre latérale), avec la
  liste des règles et un formulaire. Le choix de l'appareil se fait dans une liste qui préremplit
  l'IP.
- **EF-6** : diagnostic : règle active vers une IP qui n'existe plus → Conseil « Redirection
  orpheline ».

## Plan de test

1. Unitaire : validation, chevauchements, ports interdits, champs envoyés, annulations.
2. Réel sans effet : règle `TCP 54321 → 192.168.1.250:54321` (IP libre vérifiée). Faire l'ajout,
   la désactivation et la suppression, puis vérifier que la liste est identique à l'origine.

## Critères d'acceptation

- [ ] Cycle complet sans effet réussi.
- [ ] Ports de la box refusés, ports sensibles signalés.
- [ ] `docs/securite.md` explique les risques d'une redirection.
