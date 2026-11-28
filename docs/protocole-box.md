# Comment le tableau de bord parle à la box

La box n'a pas d'API documentée. Tout ce qui suit a été retrouvé en lisant le JavaScript de son
interface web (scripts de la page d'accueil et des pages de chaque menu), puis vérifié par des
requêtes sur la vraie box.

Modèle testé : **ZTEGF680**, matériel `ZTEGF680V60`, logiciel `ZTEGF680610SN`
(daté du 2024-08-26), démarrage `V6.0.20P10N3`, compte `user`.

## 1. Connexion

```
GET  /                                         → cookie _TESTCOOKIESUPPORT_HTTPS_
GET  /?_type=loginData&_tag=login_entry        → {"sess_token":"…","lockingTime":0,"loginErrMsg":"","promptMsg":""}
GET  /?_type=loginData&_tag=login_token        → <ajax_response_xml_root>75305006</ajax_response_xml_root>
POST /?_type=loginData&_tag=login_entry
     action=login
     &Password=sha256_hex(motdepasse + jeton)
     &Username=user
     &_sessionTOKEN=<sess_token>               → {"sess_token":"…","login_need_refresh":true}
                                                  + cookie SID_HTTPS_
```

- Le mot de passe ne circule jamais en clair : seul `SHA-256(mot de passe + jeton)` est envoyé.
- `lockingTime > 0` signifie que la box bloque la connexion après trop d'essais. Le client
  attend alors 1 minute avant de réessayer.
- **Piège** : la box peut répondre `login_need_refresh: true` sans ouvrir de vraie session,
  par exemple après plusieurs connexions rapprochées. Le client vérifie donc que la page d'accueil
  connectée contient le menu complet (`menuTreeJSON` avec des `"children"`). Sinon il considère
  la connexion comme ratée.
- Déconnexion : `POST /?_type=loginData&_tag=logout_entry` avec `IF_LogOff=1&_sessionTOKEN=…`.
  Le serveur la fait à l'arrêt (Ctrl+C).
- **Une seule session d'administration à la fois** : si le tableau de bord et l'interface
  officielle sont connectés en même temps, l'un déconnecte l'autre. Le client se reconnecte
  tout seul.

## 2. Lecture : vues et données

Chaque menu de l'interface est une **vue** (page HTML), qui charge ensuite ses **données** (XML) :

```
GET /?_type=menuView&_tag=<vue>&Menu3Location=0     → page HTML (15 à 75 Ko)
GET /?_type=menuData&_tag=<point>.lua               → données XML (ou JSON pour topo_lua.lua)
```

**Règle essentielle** : un point de données n'est lisible que si **sa vue est la dernière
ouverte** dans la session. Sinon la box répond `<IF_ERRORSTR>SessionTimeout</IF_ERRORSTR>`. Le
client ouvre donc la vue avant les données, et enchaîne les lectures d'une même vue.

### Format XML

```xml
<ajax_response_xml_root>
  <IF_ERRORSTR>SUCC</IF_ERRORSTR> …
  <OBJ_WLANAP_ID>
    <Instance>
      <ParaName>_InstID</ParaName><ParaValue>DEV.WIFI.AP1</ParaValue>
      <ParaName>ESSID</ParaName><ParaValue>CND1</ParaValue>
      …
    </Instance>
  </OBJ_WLANAP_ID>
</ajax_response_xml_root>
```

`parseZteXml()` le transforme en `{ OBJ_WLANAP_ID: [ { _InstID: 'DEV.WIFI.AP1', ESSID: 'CND1', … } ] }`.
Les valeurs contiennent des entités HTML (`&#32;` pour une espace), qui sont décodées.
Le WAN utilise un objet `ID_WAN_COMFIG` (sans `OBJ_`). Le filtre de sites préfixe ses champs
(`OBJ_FWURL_ID.Url`).

### Points de données utilisés

| Vue | Point de données | Contenu utile |
|---|---|---|
| `statusMgr` | `devmgr_statusmgr_lua.lua` | modèle, versions, `CpuUsage1..4`, `MemUsage`, `PowerOnTime` |
| `mmTopology` | `topo_lua.lua` (JSON) | box, répéteurs (`slave`), tous les clients avec `parent`, `AccessType`, `Rssi`, `SNR`, `TxPhyRate` |
| `localNetStatus` | `wlan_wlanstatus_lua.lua` | SSID, sécurité, canal et largeur **utilisés**, octets échangés |
| `localNetStatus` | `wlan_client_stat_lua.lua` | clients WiFi de la box : bruit, débits, SSID, durée |
| `localNetStatus` | `status_lan_info_lua.lua` | ports Ethernet |
| `localNetStatus` | `accessdev_landevs_lua.lua` | appareils et noms |
| `ethWanStatus` | `wan_internetstatus_lua.lua&TypeUplink=2&pageType=1` | connexions WAN (sans ces paramètres : 404) |
| `wlanBasic` | `wlan_wlanbasicadconf_lua.lua` | réglages radio (canal auto/fixe, largeur, norme, puissance, pays) |
| `wifibandsteer` | `wlan_BandSteering_lua.lua` | band steering |
| `lanMgrIpv4` | `Localnet_LanMgrIpv4_DHCPHostInfo_lua.lua` | baux DHCP, noms d'hôtes |
| `parentCtrl` | `firewall_parentctrl_lua.lua` | fiches du contrôle parental |
| `filterCriteria` | `firewall_filterglobal_lua.lua` | filtres MAC/URL activés, mode |
| `filterCriteria` | `firewall_urlfilter_m.lua` | liste du filtre de sites |
| `portBinding` | `portbinding_lua.lua` | association ports ↔ connexions (`OBJ_PORT_BINDING_ID`) et noms des ports (`OBJ_WANLAN_ID`) |

**Jamais lu** : `wlan_wlansssidconf_lua.lua` en GET. Cette page renvoie les **mots de passe
WiFi en clair** (`KeyPassphrase`, `WEPKey`). Les SSID et leur sécurité sont pris ailleurs.

### Valeurs à connaître

| Champ | Valeurs |
|---|---|
| `topo.ad[].AccessType` | `0` câble, `1` 2,4 GHz, `2` 5 GHz |
| Port `Status` | `0` branché, `1` non branché |
| `AutoChannelEnabled` / `Channel` | canal auto = `1` / `NULL` ; fixe = `0` / numéro |
| `BeaconType` | `None` ouvert, `Basic` WEP, `WPA`, `11i` (WPA2), `WPAand11i` (mixte) |
| `11iEncryptType` | `AESEncryption`, `TKIPEncryption`, `TKIPandAESEncryption` |
| Contrôle parental `FilterMode` | `NotAllowed` (internet coupé), `BlackList`, `WhiteList` (sites) |
| Contrôle parental `Week` | masque de 7 bits, dimanche → samedi ; `127` = tous les jours |
| `UrlFilterTarget` | `0` liste noire, `1` liste blanche |
| `CpuUsage3/4` | toujours 0 : la box n'a que 2 cœurs |
| Association des ports | une fiche par connexion : `WANViewName` (ex. `DEV.BRIDGING.BR1.BRPORT15` = « TVO ») et `LANViewName`, la liste des ports rattachés, séparés par des virgules (`DEV.BRIDGING.BR1.BRPORT2` = LAN1, `…BRPORT5` = LAN4, `…BRPORT6..12` = SSID1..7). Un port absent de toutes les fiches suit la connexion internet par défaut |

### Connexions WAN de cette box

| Nom | Type | VLAN | Rôle |
|---|---|---|---|
| `Orange-internet_IPv4` | routée, NAT | 35 | internet (+ gestion à distance TR-069) |
| `VoIP` | routée | 51 | téléphone |
| `TVO` | **pont** | 44 | TV d'Orange : réservée au décodeur. À l'origine, LAN1 et LAN4 y étaient rattachés, et tout autre appareil branché sur ces ports n'avait pas internet |
| `Orange-internet_IPv6` | routée | | désactivée |

Les noms d'appareils de la topologie sont parfois des adresses MAC. Le client complète alors avec
la liste DHCP et la liste LAN.

## 3. Écriture : modifications signées

Le bouton « Apply » de l'interface officielle fait ceci (`dataPost()` dans la page d'accueil) :

1. **Ouvrir la vue** du réglage. Sa page contient un jeton, écrit en échappements hexadécimaux :
   `_sessionTmpToken = "\x52\x4b\x6e…";`
2. **Construire le corps** : `IF_ACTION=Apply&champ1=valeur1&…&_sessionTOKEN=<jeton>`.
   - Les valeurs passent par `encodeURIComponent`, les noms restent tels quels.
   - Les noms de champs perdent leur suffixe après `:` (`Name:ParentCtrl` → `Name`).
3. **Signer** (`commConf.IntegCheck = true`) : en-tête HTTP
   `Check: base64( RSA_PKCS1_v1_5( clé_publique_box, sha256_hex(corps) ) )`.
   La clé publique RSA 4096 bits est écrite en clair dans la page d'accueil (fonction
   `asyEncode`). Elle est recopiée dans `lib/router.mjs` (et vérifiée identique).
4. **Envoyer** : `POST /?_type=menuData&_tag=<point>.lua`. Réponse XML :
   `IF_ERRORSTR` = `SUCC` ou `FAIL`, `IF_ERRORID`, et `INSTIDENTITY` (identifiant d'une fiche créée).

Variantes :

| Opération | Corps |
|---|---|
| Modifier | `IF_ACTION=Apply&_InstID=<id>&…champs…` |
| Créer une fiche | `IF_ACTION=Apply&_InstID=-1&…` (ou `OBJ_X._OBJ_InstID=-1` pour les pages `_m.lua`) |
| Supprimer | `IF_ACTION=Delete&_InstID=<id>&…tous les champs de la fiche…` |
| Redémarrer | `IF_ACTION=Restart&Btn_restart=` |
| Ports d'une connexion | `IF_ACTION=Apply&WANViewName=<connexion>&LANViewName=<id1>,<id2>,` (vide = aucun port ; virgule finale comme l'interface officielle) |

- **Envoi partiel accepté** : seuls les champs envoyés changent. L'interface officielle le fait
  elle-même pour ses interrupteurs (`IF_ACTION=Apply&Enable=0&_InstID=…`). C'est ce qui permet de
  changer la sécurité d'un réseau **sans jamais envoyer ni connaître son mot de passe**.
- Les champs marqués `encode="1"` (mots de passe) sont chiffrés en AES avec une clé envoyée en
  RSA. Le tableau de bord n'en a pas besoin et ne l'implémente pas.

## 4. Pièges rencontrés

| Symptôme | Cause réelle |
|---|---|
| `SessionTimeout` en lisant des données | la vue de ces données n'est pas la dernière ouverte |
| `SessionTimeout` (HTTP 400 ou 200) en réponse à une modification | contenu **rejeté** : signature fausse, ou valeur refusée. Ce n'est pas une session expirée |
| Ajout au filtre de sites refusé sans message | **nom de plus de 10 caractères** (l'interface officielle annonce 32) |
| Toutes les vues renvoient une page « 404 Not Found » de 1,6 Ko | pas connecté (session fermée ou refusée) |
| Connexion « réussie » mais menu réduit | session non ouverte (connexions trop rapprochées ou autre session) |
| `EHOSTUNREACH` passager | coupure WiFi du Mac, fréquente sur le 2,4 GHz encombré |
| Appareil branché sur LAN1 ou LAN4 : réseau local OK, pas d'internet | ports rattachés à la connexion « TVO » (pont TV d'Orange). L'appareil obtient une IP locale et répond au ping, mais son trafic internet part vers le réseau TV |
| Lecture lente | poignée de main TLS de 0,3 s, pages lourdes, processeur faible : d'où la connexion gardée ouverte, le cache et la lecture en arrière-plan |
