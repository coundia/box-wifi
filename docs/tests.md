# Comment tout a été vérifié

Principe : ne jamais tester une modification sur la vraie box tant qu'elle n'a pas été validée
ailleurs, et la tester d'abord avec une valeur **sans effet** sur le réseau.

## 1. Lecture

- Chaque point de données a été lu en direct et comparé à ce qu'affiche l'interface officielle :
  canaux, SSID, clients, répéteur, ports, WAN, contrôle parental, filtres.
- Un scan de toutes les réponses de l'API a vérifié qu'**aucun mot de passe** n'y figure, ni
  celui de la box, ni `KeyPassphrase`.
- Le serveur lui-même a été testé :
  - premier appel en 6 à 9 s, puis environ 1 ms grâce à la lecture en arrière-plan ;
  - `.env` inaccessible par le web (`/../.env`, `/%2e%2e/.env`, `/..%2f.env`) ;
  - origine externe refusée (403) ;
  - JSON exigé pour les modifications.

## 2. Écriture sur la vraie box, sans effet

| Essai | Ce qui a été envoyé | Résultat |
|---|---|---|
| Signature fausse | désactivation du réseau `ssid3` (déjà désactivé) avec un en-tête `Check` invalide | **refusé** par la box : elle contrôle bien la signature |
| Modification sans effet | même requête correctement signée | `SUCC`, tous les réseaux identiques avant et après |
| Blocage d'un appareil fictif | MAC `02:42:42:42:42:42` (aucun appareil ne la porte) : bloquer → débloquer → rebloquer → supprimer | chaque étape vérifiée, les 8 fiches de contrôle parental identiques avant et après |
| Filtre de sites fictif | domaine `test-box-wifi.invalid` : ajouter → doublon → adresse invalide → retirer | ajout et retrait vérifiés, refus corrects, les 10 adresses identiques avant et après |
| Limite de longueur des noms | ajouts avec des noms de 5 à 12 caractères | refus à partir de 11 caractères ; toutes les entrées de test supprimées ensuite |

## 3. Logique des actions sur une fausse box

Des scripts ont remplacé le client de la box par un objet qui garde un état en mémoire et
enregistre les requêtes. Ils ont vérifié :

- **canal** : champs envoyés, passage en fixe à 20 MHz, annulation vers automatique ;
- **sécurité** : passage en WPA2-AES, aucun mot de passe envoyé, annulation vers le mode mixte ;
- **réseau WiFi** :
  - désactivation refusée pour le réseau de ce Mac, **sans aucun envoi** ;
  - désactivation d'un autre réseau, puis réactivation par annulation ;
- **blocage** :
  - réutilisation d'une fiche existante ou création d'une fiche ;
  - nom nettoyé (accents retirés) ;
  - double blocage refusé ;
  - déblocage, puis annulation ;
  - suppression limitée aux fiches créées ici ;
  - refus pour ce Mac et le répéteur ;
- **refus** : canal 99, radio inconnue, mode de sécurité inconnu, restauration vers un réseau
  ouvert, action inconnue, double annulation.

- **association des ports** :
  - retrait de LAN1 et LAN4 de « TVO », puis annulation ;
  - retrait de LAN4 seul ;
  - refus de rattacher LAN3 (répéteur) ou le réseau de ce Mac à « TVO », **sans aucun envoi** ;
  - refus pour une connexion inconnue, un port inconnu ou une liste absente.

Résultat : 36 vérifications, toutes réussies.

## 4. Utilisé pour de vrai

| Date | Action | Résultat |
|---|---|---|
| 28/11/2026 15:12 | Blocage d'un téléphone de la maison depuis la page | vérifié par la box |
| 28/11/2026 15:15 | Déblocage du même téléphone | vérifié par la box |
| 28/11/2026 | LAN1 et LAN4 retirés de « TVO » (TV branchée sur LAN4 sans internet) | vérifié par relecture : les 4 ports suivent la connexion internet ; la TV reste joignable (ping 4 ms) |
| 28/11/2026 | Test de l'interrupteur sur LAN1 (rien de branché) : LAN1 → TV, LAN3 → TV, puis annulation | LAN1 réservé puis rendu à internet, vérifié à chaque fois ; LAN3 refusé (répéteur) ; état final identique |

## 5. Interface

- Captures d'écran avec Chrome sans fenêtre (profil temporaire), à 1100, 1300 et 1440 px, en
  thème clair et sombre.
- Mobile vérifié dans un cadre de 400 px. Chrome impose une largeur minimale d'environ 500 px à ses fenêtres, ce qui faussait
  les premières captures.
- Contrôle automatique que chaque identifiant HTML utilisé par `app.js` existe dans
  `index.html` (52 identifiants).

## 6. Pas encore vérifié en conditions réelles

- **Changement de canal 2,4 GHz** : le format est repris du formulaire officiel et validé sur la
  fausse box, mais il n'a pas encore été appliqué. Cela couperait le WiFi 2,4 GHz de toute la
  maison pendant 10 à 30 s.
- **Passage de CND2 en WPA2-AES** : même situation.
- **Redémarrage de la box** : jamais déclenché.
- **Désactivation d'un réseau WiFi** : seulement le test sans effet (réseau déjà désactivé).

Ces boutons sont prêts. Le premier usage réel confirmera le format (en cas de refus, la box ne
change rien et la page affiche l'erreur).

## Refaire les tests

Les scripts de test ont été écrits dans un dossier temporaire, en dehors du dépôt.
Les intégrer au projet (`test/`, avec `node --test`) fait partie de
[reste-a-faire.md](reste-a-faire.md). En attendant, pour un test sans effet sur la vraie box :

1. arrêter le serveur (la box n'accepte qu'une session à la fois) ;
2. créer un `ZteClient` et un `BoxActions` avec un fichier d'historique temporaire ;
3. noter l'état, appliquer l'action sur une valeur fictive, l'annuler, puis comparer l'état
   d'avant et d'après.
