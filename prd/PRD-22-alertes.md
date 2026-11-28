# PRD-22 : Alertes macOS

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 4 (diagnostic) | M | — | PRD-04, PRD-23 |

## Problème

Il faut ouvrir le tableau de bord pour voir qu'il y a un problème. Une coupure de la fibre, ou un
appareil inconnu qui se connecte au WiFi, passent inaperçus.

## Objectif (une seule responsabilité)

Envoyer une **notification macOS** quand un événement important se produit, même si la page est
fermée.

## Hors périmètre

- Notifications sur téléphone, par e-mail ou SMS.
- Alertes sur le débit (PRD-09).

## Événements

| Événement | Condition | Message |
|---|---|---|
| Fibre coupée | `internet.connected` passe à faux (2 lectures de suite) | « Internet coupé (fibre) depuis 16:42 » |
| Fibre revenue | retour à vrai après une coupure | « Internet revenu après 12 min de coupure » |
| Nouvel appareil | MAC jamais vue (hors adresses privées déjà vues sous un autre nom) | « Nouvel appareil sur le WiFi : Galaxy-A06 (192.168.1.10) » |
| Nouveau problème critique | un constat de niveau Critique apparaît (transitions de PRD-23) | titre du constat |
| Box saturée | processeur ≥ 85 % ou mémoire ≥ 85 % pendant 10 min | « Box saturée depuis 10 min » |

## Exigences fonctionnelles

- **EF-1, mode veille** : quand aucune page n'est ouverte, le serveur relit quand même la box
  **toutes les 60 s**. La lecture est **légère** : seulement `statusMgr`, `mmTopology` et WAN, sans
  changer de vue inutilement. Aujourd'hui, `refresh()` ne tourne que si une page a été vue dans la
  dernière minute.
- **EF-2** : appareils connus enregistrés dans `data/appareils-connus.json`
  (`{ mac: { premiereFois, nom } }`). Au **premier lancement**, tous les appareils présents sont
  enregistrés comme connus, sans notification.
- **EF-3** : envoi par `osascript -e 'display notification "<texte>" with title "Box WiFi"'`, via
  `execFile` et des arguments séparés. **Échapper** les guillemets et les barres obliques
  inverses du texte (les noms d'appareils viennent de la box).
- **EF-4** : anti-répétition : la même alerte (même type + même objet) au plus une fois toutes les
  30 min.
- **EF-5** : réglages dans `data/reglages.json`, avec un interrupteur par type d'alerte. Nouvelle
  page **Alertes** (groupe Outils) :
  - interrupteurs ;
  - 50 dernières alertes envoyées (date, texte) ;
  - bouton « Envoyer une alerte de test ».
- **EF-6** : rien ne part si la session est en pause (PRD-02), sauf « Fibre coupée », qui se
  déduit du ping vers 1.1.1.1.

## Conception technique

- Créer `lib/alertes.mjs` :
  - classe `Alertes` qui reçoit chaque lecture (`box`, `ping`, `findings`) et compare à l'état
    précédent ;
  - fonctions pures `detecter(avant, apres, connus) → [evenements]`, testables ;
  - envoi par une fonction injectable (pour les tests).
- `server.mjs` : brancher la veille et `alertes.traiter(...)` après chaque `refresh()`.

## Plan de test

1. Unitaire :
   - chaque événement ;
   - le premier lancement sans notification ;
   - l'anti-répétition ;
   - l'échappement d'un nom contenant `"` et `\`.
2. Réel :
   - alerte de test ;
   - débrancher la fibre **seulement si l'utilisateur le propose**. Sinon simuler en remplaçant
     l'état WAN dans un test ;
   - connecter un appareil jamais vu (téléphone d'un invité) → notification.

## Critères d'acceptation

- [ ] Les notifications arrivent page fermée, avec le serveur en démarrage automatique (PRD-04).
- [ ] Pas de rafale au premier lancement ni lors d'une coupure WiFi passagère.

## Pièges connus

- macOS attribue les notifications d'`osascript` à « Éditeur de script ». La première fois, il
  faut les autoriser dans *Réglages Système › Notifications*. L'indiquer dans la page Alertes.
- Les téléphones à adresse MAC **tournante** apparaîtront comme « nouveaux » à chaque
  changement. Regrouper par nom d'hôte identique pour limiter les fausses alertes, et le dire
  dans la page.
