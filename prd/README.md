# PRD : fonctionnalités à faire

Un fichier par fonctionnalité, selon le principe de **responsabilité unique** : chaque PRD
décrit un seul besoin, avec son périmètre et ses critères d'acceptation. Il est écrit pour
guider l'IA qui l'implémente.

**À lire avant tout PRD : [regles-communes.md](regles-communes.md)**. On y trouve les contraintes,
la manière de découvrir une page de la box, les tests sans effet et la définition de
« terminé ».

## Légende

- **Taille** : S (moins d'une demi-journée), M (environ une journée), L (plusieurs jours ou exploration incertaine).
- **Box** :
  - lecture : lit de nouvelles données ;
  - écriture : modifie la box ;
  - découverte : la page de la box n'a pas encore été étudiée.

## 1. Fondations (à faire en premier)

| ☐ | PRD | Taille | Box | Dépend de |
|---|---|---|---|---|
| ☐ | [PRD-01 Tests automatisés dans le dépôt](PRD-01-tests-automatises.md) | M | — | — |
| ☐ | [PRD-02 Libérer la session de la box](PRD-02-liberer-session.md) | S | — | — |
| ☐ | [PRD-03 Durcir l'API locale](PRD-03-api-locale-durcie.md) | S | — | — |

## 2. Confort

| ☐ | PRD | Taille | Box | Dépend de |
|---|---|---|---|---|
| ☐ | [PRD-04 Démarrage automatique au login](PRD-04-demarrage-automatique.md) | S | — | 03 |
| ☐ | [PRD-05 Historique des mesures](PRD-05-historique-mesures.md) | M | — | 01 |
| ☐ | [PRD-06 Mot de passe dans le trousseau macOS](PRD-06-mot-de-passe-trousseau.md) | S | — | — |
| ☐ | [PRD-07 Noms des fabricants](PRD-07-noms-fabricants.md) | S | — | 01 |
| ☐ | [PRD-08 Renommer un appareil](PRD-08-renommer-appareil.md) | S | — | 01 |
| ☐ | [PRD-09 Débit de l'abonnement](PRD-09-debit-abonnement.md) | S | — | 05 |

## 3. Fonctions de la box

| ☐ | PRD | Taille | Box | Dépend de |
|---|---|---|---|---|
| ☐ | [PRD-10 Heure de la box](PRD-10-heure-box.md) | S | lecture, découverte | 01 |
| ☐ | [PRD-11 Blocage à horaires](PRD-11-blocage-horaires.md) | M | écriture | 01, 10 |
| ☐ | [PRD-12 Réglages du filtre de sites](PRD-12-filtre-sites-reglages.md) | S | écriture | 01 |
| ☐ | [PRD-13 Canal 5 GHz](PRD-13-canal-5ghz.md) | M | écriture | 01 |
| ☐ | [PRD-14 IP réservées (baux DHCP fixes)](PRD-14-ip-reservees.md) | M | écriture, découverte | 01 |
| ☐ | [PRD-15 Redirection de ports](PRD-15-redirection-ports.md) | M | écriture, découverte | 01, 14 |
| ☐ | [PRD-16 Réseau invité](PRD-16-reseau-invite.md) | L | écriture, découverte | 01 |
| ☐ | [PRD-17 WPS](PRD-17-wps.md) | S | écriture, découverte | 01 |
| ☐ | [PRD-18 DDNS](PRD-18-ddns.md) | S | écriture, découverte | 01, 15 (16 si mot de passe chiffré) |
| ☐ | [PRD-19 État du téléphone (VoIP)](PRD-19-telephone-voip.md) | S | lecture, découverte | — |
| ☐ | [PRD-20 Tests réseau depuis la box](PRD-20-tests-depuis-box.md) | M | écriture, découverte | 01 |
| ☐ | [PRD-21 Band steering](PRD-21-band-steering.md) | L | écriture, découverte | 01, 16 |

## 4. Diagnostic

| ☐ | PRD | Taille | Box | Dépend de |
|---|---|---|---|---|
| ☐ | [PRD-22 Alertes macOS](PRD-22-alertes.md) | M | — | 04, 23 |
| ☐ | [PRD-23 Historique des constats](PRD-23-historique-constats.md) | M | — | 01 |
| ☐ | [PRD-24 Diagnostic du répéteur](PRD-24-diagnostic-repeteur.md) | L | lecture, découverte | — |
| ☐ | [PRD-25 Basculer ce Mac en 5 GHz](PRD-25-bascule-mac-5ghz.md) | S | — | 01 |

## Ordre conseillé

1. **01, 02, 03** : les tests protègent tout le reste ; la session et l'API sont des irritants
   ou des risques actuels.
2. **05, 23** : la mémoire des mesures et des constats sert à 09, 22 et au suivi des corrections.
3. **11, 12, 14** : demandes probables (contrôle des enfants, sites, IP fixes).
4. Le reste selon les besoins.

## Hors périmètre volontaire

Ces fonctions de la box ne doivent **pas** être exposées, faute de besoin et à cause du risque :
- réinitialisation usine (`db_resetmgr`) ;
- changement du mot de passe administrateur (`accountMgr`) ;
- liste blanche MAC du pare-feu et filtre MAC du WiFi : activés, ils coupent tous les appareils
  absents de la liste ;
- réglages IPv6, FTP, DLNA et USB.
