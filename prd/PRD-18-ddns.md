# PRD-18 : DDNS (nom d'accès fixe depuis l'extérieur)

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 3 (fonction box) | S | écriture, découverte | PRD-01, PRD-15 ; PRD-16 si un mot de passe doit être chiffré |

## Problème

L'IP publique de la box change parfois. Pour joindre un appareil de la maison depuis l'extérieur
(avec une redirection de ports, PRD-15), il faut un nom fixe (ex. `maison.ddns.net`) mis à jour
automatiquement. La box sait le faire (DDNS).

## Objectif (une seule responsabilité)

Afficher l'état du DDNS et le configurer avec un fournisseur pris en charge par la box.

## Hors périmètre

- Créer le compte chez le fournisseur.
- Un DDNS logiciel tournant sur le Mac.

## Découverte

- Menu `ddns` (zone `ddns_t.lp`), point de données probable `ddns_lua.lua`. **À confirmer.**
- Champs : activation, fournisseur (liste des valeurs du `<select>`), nom d'hôte, identifiant,
  mot de passe. Le mot de passe a-t-il `encode="1"` ? Si oui, réutiliser le chiffrement de
  PRD-16.
- État : dernière mise à jour, IP publiée. Existe-t-il un champ d'état ?

## Exigences fonctionnelles

- **EF-1** : `readBox` ajoute `ddns: { enabled, provider, hostname, username, status }`. Le mot de
  passe n'est **jamais** lu, utiliser la lecture nettoyée de PRD-16 si besoin.
- **EF-2** : action `ddnsSet { enabled, provider, hostname, username, password? }` :
  - mot de passe facultatif : s'il est absent, la box garde l'actuel (envoi partiel) ;
  - annulation possible pour tous les champs **sauf** le mot de passe.
- **EF-3** : page **Box et répéteur**, carte « Accès depuis l'extérieur » :
  - état DDNS ;
  - comparaison automatique entre l'IP publiée (résolution DNS du nom d'hôte, faite par le
    serveur avec `dns.promises.resolve4`) et l'IP publique actuelle de la box ;
  - formulaire de configuration.
- **EF-4** : diagnostic : DDNS actif mais nom d'hôte qui pointe vers une autre IP que l'IP
  publique → **À corriger**.

## Garde-fous

- La résolution DNS du nom d'hôte est la seule requête extérieure. La documenter dans
  `docs/securite.md`.

## Plan de test

1. Unitaire : format découvert, champs envoyés (sans mot de passe quand il n'est pas fourni),
   règle de diagnostic.
2. Réel sans effet : si le DDNS est désactivé, renvoyer l'état actuel (désactivé) et vérifier
   `SUCC` et l'état identique. Configuration réelle seulement avec un compte fourni par
   l'utilisateur.

## Critères d'acceptation

- [ ] État affiché, configuration possible, mot de passe jamais exposé.
