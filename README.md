# Box WiFi

Tableau de bord local pour la box **ZTE F680 (Livebox Fibre Orange)** : état de la fibre,
du WiFi, des appareils et du répéteur, avec un **diagnostic** qui explique ce qui ralentit
le réseau et comment le corriger.

Il remplace la lecture de l'interface officielle (lente) : le serveur garde une seule session
ouverte avec la box, relit les données en arrière-plan et la page s'affiche immédiatement.

## Lancer

Double-cliquer sur **`Box WiFi.command`**, ou dans un terminal :

```bash
npm start
```

Puis ouvrir <http://localhost:8686>. Node.js 21 ou plus récent est nécessaire, sans autre dépendance.

**En faire une app de bureau** : dans Brave ou Chrome, ouvrir <http://localhost:8686>, puis
menu ⋮ › *Caster, enregistrer et partager* › *Installer la page en tant qu'application*
(ou l'icône d'installation dans la barre d'adresse). L'app s'ouvre alors dans sa propre fenêtre
et apparaît dans le Launchpad. Le serveur doit tourner pour qu'elle affiche des données.

## Configuration

Les identifiants de la box sont dans `.env` (lisible par votre seul compte), modèle dans `.env.example` :

```
ROUTER_HOST=192.168.1.1
ROUTER_USER=user
ROUTER_PASS=...
PORT=8686
```

## Corrections en un clic

Quand le diagnostic trouve un problème qui se règle sur la box, il propose un bouton :

| Bouton | Ce que la box fait |
|---|---|
| **Passer en canal N** | 2,4 GHz en canal fixe N, largeur 20 MHz (aussi réglable à la main dans la carte WiFi) |
| **Passer en WPA2-AES** | sécurité du réseau en WPA2 + AES, même nom et même mot de passe |
| **Désactiver « réseau »** | coupe un réseau WiFi peu utilisé (refusé pour celui de ce Mac) |
| **Redémarrer la box** | dans la carte « Réseau maillé » ou si la box est saturée |

## Bloquer un appareil

Dans la liste des appareils, la colonne **Accès internet** a un bouton **Bloquer / Débloquer**.
Le blocage utilise le contrôle parental de la box (« Ban Internet Access », tous les jours,
00:00–23:59) : l'appareil reste connecté au WiFi et au réseau local mais n'a plus internet.

- Si la box a déjà une fiche pour cet appareil, elle est réactivée ; sinon une fiche est créée.
- Débloquer désactive la fiche sans la supprimer (comme dans l'interface officielle).
- La section « Blocages enregistrés dans la box » liste toutes les fiches, y compris celles
  des appareils absents, pour les rebloquer d'un clic.
- Impossible de bloquer ce Mac ou le répéteur depuis le tableau de bord.
- Limite : un téléphone qui change d'adresse MAC privée échappe au blocage.

Chaque modification demande une confirmation qui explique l'impact. Le tableau de bord relit
ensuite la box pour vérifier qu'elle a bien appliqué le changement. Tout est noté dans
`historique.json` et chaque modification (sauf le redémarrage) a un bouton **Annuler**.

Les modifications passent par le même chemin que le bouton « Apply » de l'interface officielle :
seuls les champs modifiés sont envoyés (jamais les mots de passe WiFi), avec le jeton de la page
et la signature RSA que la box exige.

## Ce que fait l'outil (et ne fait pas)

- Il ne modifie la box que sur un clic confirmé dans la page.
- Il ne lit jamais la page qui contient les mots de passe WiFi.
- Le serveur n'écoute que sur `127.0.0.1` : les autres appareils du réseau n'y ont pas accès.
- Le ping, le scan WiFi et le test de débit sont faits depuis ce Mac. Seul le test de débit
  contacte un serveur extérieur (Cloudflare).
- La box n'accepte en général qu'une session d'administration à la fois : si l'interface
  officielle vous déconnecte, c'est normal ; fermez le tableau de bord pendant que vous l'utilisez.

## Organisation

| Fichier | Rôle |
|---|---|
| `lib/router.mjs` | Connexion à la box (SHA-256 + jeton), session, file d'attente, cache |
| `lib/box.mjs` | Lecture et mise en forme : fibre, radios, SSID, appareils, répéteur, ports |
| `lib/local.mjs` | Ping continu, scan WiFi macOS, test de débit |
| `lib/diagnose.mjs` | Règles de diagnostic et corrections proposées |
| `lib/actions.mjs` | Modifications (canal, sécurité, réseau, blocage, redémarrage), vérification, historique, annulation |
| `server.mjs` | Serveur HTTP local + API `/api/state` |
| `public/` | Interface web (installable comme application) |
