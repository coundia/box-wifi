# PRD-20 : Tests réseau lancés depuis la box

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | M | écriture, découverte | PRD-01 |

## Problème

Quand internet est lent, on ne sait pas si c'est **le WiFi** (entre le Mac et la box) ou **la
ligne** (entre la box et internet). Les pings actuels partent du Mac et mesurent les deux à la
fois. La box peut faire ses propres pings et traceroutes (menu Diagnostic), qui mesurent la
ligne seule.

## Objectif (une seule responsabilité)

Lancer un ping ou un traceroute **depuis la box**, et comparer avec la même mesure faite depuis
le Mac pour isoler la part du WiFi.

## Hors périmètre

- Test de débit depuis la box. La configuration de la box (`commConf.diagnose.speedtest = 0`)
  indique qu'il n'est pas disponible.

## Ce qu'on sait déjà

- Menu `networkDiag`, zone `networkdiag_diagmgr_t.lp`. Points de données vus :
  `networkdiag_ping_lua.lua` et `networkdiag_traceroute_lua.lua`.
- La configuration de la page d'accueil contient `"diagnose":{"ping":0,"trace":0,"speedtest":0,"simulate":1}`.
  Cela pourrait signifier que certaines options sont masquées : **à comprendre** en découverte.

## Découverte

1. Formulaire du ping : hôte, nombre, taille, interface WAN (valeur pour `Orange-internet_IPv4`),
   délai.
2. Déroulé : l'envoi (`IF_ACTION=Apply` ou une action dédiée ?) **lance** le test. Ensuite, la
   page interroge le point de données jusqu'à un état « terminé ». Relever le champ d'état, les
   valeurs et le format du résultat (texte brut ? champs `Min/Avg/Max` ?).
3. Même chose pour le traceroute.
4. Vérifier que lancer un ping **ne modifie aucune configuration** (c'est une action, pas un
   réglage).

## Exigences fonctionnelles

- **EF-1** : action spéciale `boxPing { host, count }`, **sans annulation** (rien à annuler),
  **non notée** dans l'historique des modifications. Elle renvoie
  `{ min, avg, max, loss, raw }`. Hôte limité à un nom de domaine ou une IPv4 (validation
  stricte), nombre de 1 à 10.
- **EF-2** : action `boxTraceroute { host }` : liste des sauts `{ n, ip, ms }`.
- **EF-3** : page **Mesures**, carte « Où est la lenteur ? » avec un bouton « Comparer » qui lance
  en parallèle :
  - un ping de 10 paquets depuis la box vers 1.1.1.1 ;
  - 10 pings depuis le Mac vers la box et vers 1.1.1.1.

  Résultat en clair :
  - « Ligne : 8 ms · WiFi : 27 ms → c'est le WiFi qui ralentit » ;
  - ou « Ligne : 120 ms → la ligne fibre est en cause ».
- **EF-4** : le dernier résultat alimente une règle de diagnostic (à documenter) :
  - ligne > 80 ms ou pertes > 2 % → **À corriger** « Ligne fibre lente » ;
  - WiFi > 3 fois la ligne → renvoyer aux constats WiFi.

## Garde-fous

- Un seul test à la fois (réutiliser `busy` ou un verrou dédié).
- Délai total limité à 30 s.
- Hôte validé : pas d'espace, de `;` ou d'autres caractères spéciaux (le champ part vers la box).

## Plan de test

1. Unitaire : validation de l'hôte, analyse du résultat (avec des réponses enregistrées pendant
   la découverte), règle de diagnostic.
2. Réel : ping vers 1.1.1.1 depuis la box. Comparer avec l'interface officielle (Diagnostic ›
   Ping).

## Critères d'acceptation

- [ ] La carte « Où est la lenteur ? » donne une conclusion en moins de 20 s.
- [ ] Aucune configuration de la box n'est modifiée (relire avant et après).
- [ ] `docs/protocole-box.md` (déroulé du ping) et `docs/diagnostic.md` mis à jour.
