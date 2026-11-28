# PRD-03 : Durcir l'API locale

| Priorité | Taille | Box | Dépend de |
|---|---|---|---|
| 1 (fondation) | S | — | — |

## Problème

Le serveur écoute sur `127.0.0.1` et refuse les requêtes portant une **origine** étrangère. Deux
failles restent ouvertes :

1. **DNS rebinding** : un site malveillant peut faire pointer son propre nom de domaine vers
   127.0.0.1. Ses requêtes deviennent alors « de même origine ». Sans en-tête `Origin`, un `GET
   /api/state` passerait et révélerait la liste des appareils, l'IP publique, etc.
2. Tout programme du Mac (et tout autre compte utilisateur du Mac) peut appeler
   `/api/action`.

## Objectif (une seule responsabilité)

N'accepter que les requêtes destinées au tableau de bord et venant de sa page.

## Hors périmètre

- Authentification par mot de passe.
- HTTPS local.

## Exigences fonctionnelles

- **EF-1, contrôle de l'en-tête Host** : refuser (**403**) toute requête, statique ou API, dont
  l'en-tête `Host` n'est pas exactement `localhost:<PORT>` ou `127.0.0.1:<PORT>`. Cela bloque le
  DNS rebinding.
- **EF-2, jeton de session** :
  - au démarrage, `crypto.randomBytes(32).toString('base64url')` ;
  - quand le serveur envoie `index.html`, il pose un cookie
    `bw=<jeton>; HttpOnly; SameSite=Strict; Path=/` ;
  - toutes les routes `/api/*` exigent ce cookie (sinon **401**, message « Rechargez la page »).
- **EF-3, scripts locaux** : le jeton est aussi écrit dans `data/jeton` (droits `600`). Un script
  local peut l'envoyer dans l'en-tête `X-Box-Token`.
- **EF-4, en-têtes de sécurité** sur toutes les réponses :
  - `X-Content-Type-Options: nosniff` ;
  - `Referrer-Policy: no-referrer` ;
  - `Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'`.

  `'unsafe-inline'` est nécessaire pour les attributs `style=""` générés par `app.js`. Aucun
  script en ligne n'est autorisé.
- **EF-5** : garder le contrôle `Origin` et l'exigence `Content-Type: application/json` existants.
- **EF-6** : la page gère le 401 en affichant le bandeau « Session du tableau de bord expirée :
  rechargez la page ». C'est le cas après un redémarrage du serveur, qui change le jeton.

## Conception technique

- `server.mjs` :
  - fonction `verifierRequete(req)` appelée en premier dans le gestionnaire HTTP ;
  - pose du cookie dans `serveStatic` pour `/` et `/index.html` ;
  - lecture du cookie via un petit analyseur de l'en-tête `cookie`.
- Créer `data/` s'il n'existe pas et l'ajouter au `.gitignore`.
- Le service worker (`public/sw.js`) ne met rien en cache : rien à changer.

## Garde-fous

- Comparer le jeton en temps constant (`crypto.timingSafeEqual` sur des `Buffer` de même taille).
- Ne jamais écrire le jeton dans les journaux.

## Plan de test

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H 'Host: evil.example:8686' http://127.0.0.1:8686/api/state   # 403
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8686/api/state                                 # 401
curl -s -c /tmp/c -o /dev/null http://localhost:8686/ && curl -s -b /tmp/c -o /dev/null -w "%{http_code}\n" http://localhost:8686/api/state   # 200
curl -s -o /dev/null -w "%{http_code}\n" -H "X-Box-Token: $(cat data/jeton)" http://localhost:8686/api/state   # 200
```

Puis vérifier dans Chrome que toutes les pages, les actions et le test de débit fonctionnent
encore, et qu'il n'y a pas d'erreur CSP dans la console.

## Critères d'acceptation

- [ ] Les 4 commandes ci-dessus donnent 403, 401, 200, 200.
- [ ] L'application installée (fenêtre dédiée) fonctionne après un rechargement.
- [ ] `docs/securite.md` décrit le DNS rebinding, le jeton et les en-têtes.

## Pièges connus

- `frame-ancestors 'self'` empêche la méthode de capture mobile dans une `<iframe>` ouverte en
  `file://`. Pour les captures mobiles, poser une page `<iframe>` **temporaire** dans `public/`,
  la servir par le serveur, puis la supprimer. Ne jamais la committer.
- PRD-04 (démarrage automatique) laisse le serveur tourner en permanence : ce PRD doit être fait
  avant.
