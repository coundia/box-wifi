// Règles de diagnostic : transforment les mesures en constats + corrections.
const ORDER = { bad: 0, warn: 1, info: 2, ok: 3 };
const WLAN_BASIC = 'Interface officielle › Local Network › WLAN › WLAN Basic';

const fmtDuration = (s) => {
  if (s == null) return '?';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} j ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
};
const label = (c) => c.name || (c.privateMac ? `Appareil ${c.ip || c.mac}` : c.mac);
const ms = (v) => (v == null ? '?' : `${Math.round(v)} ms`);

// Choisit parmi 1, 6 et 11 le canal le moins chargé d'après le scan du Mac.
// Les réseaux vus sur le canal actuel de la box sont ignorés (ce sont en général les siens : box + répéteur).
export function bestChannel24(scan, currentChannel) {
  const others = (scan?.others || []).filter((n) => n.band === '2.4' && n.channel !== currentChannel);
  if (!scan) return { channel: null, scores: null };
  const scores = {};
  for (const c of [1, 6, 11]) {
    scores[c] = others.reduce((sum, n) => {
      const overlap = Math.max(0, 1 - Math.abs(c - n.channel) / 5);
      const strength = Math.max(0.1, ((n.signal ?? -90) + 100) / 50);
      return sum + overlap * strength;
    }, 0);
  }
  const channel = +Object.entries(scores).sort((a, b) => a[1] - b[1])[0][0];
  return { channel, scores, neighbours: others };
}

export function diagnose({ box, ping, scan, myIPs }) {
  const F = [];
  const add = (level, title, detail, fix = [], where = null, action = null) => F.push({ level, title, detail, fix, where, action });

  const wifi = box.clients.filter((c) => c.link !== 'cable');
  const on24 = wifi.filter((c) => c.link === '2.4');
  const on5 = wifi.filter((c) => c.link === '5');
  const r24 = box.radios.find((r) => r.band === '2.4');
  const r5 = box.radios.find((r) => r.band === '5');
  const ssid24 = box.ssids.filter((s) => s.enabled && s.band === '2.4');
  const ssid5 = box.ssids.filter((s) => s.enabled && s.band === '5');
  const name5 = ssid5[0]?.name;
  const me = box.clients.find((c) => c.ip && myIPs.includes(c.ip));

  // 1. Fibre / internet
  if (box.internet) {
    if (!box.internet.connected) {
      add('bad', "La connexion fibre n'est pas établie",
        `État de la connexion « ${box.internet.name} » : ${box.internet.status}${box.internet.error && box.internet.error !== 'ERROR_NONE' ? ` (${box.internet.error})` : ''}.`,
        ['Vérifier que le câble fibre (vert) est bien enclenché et pas plié', 'Voyant LOS rouge sur la box : appeler le service client Orange']);
    } else {
      add('ok', 'Fibre connectée',
        `IP publique ${box.internet.ip}, connexion établie depuis ${fmtDuration(box.internet.uptime)}.`);
    }
  }

  // 2. Cet ordinateur
  if (me && me.link === '2.4') {
    add('bad', 'Ce Mac est connecté en 2,4 GHz, la bande la plus lente',
      `Lien radio à ${me.phyRate ?? '?'} Mbit/s, signal ${me.rssi} dBm, sur le canal ${r24?.channel} (${r24?.bandwidth}). ` +
      (name5 ? `Le réseau 5 GHz « ${name5} » (canal ${r5?.channel}, ${r5?.bandwidth}) peut aller 3 à 6 fois plus vite et il est presque vide.` : ''),
      name5 ? [
        `Cliquer sur l'icône WiFi du Mac et choisir « ${name5} » (même mot de passe en général)`,
        `Réglages système › Wi-Fi › Détails… du réseau 2,4 GHz : décocher « Rejoindre automatiquement » pour que le Mac reste sur le 5 GHz`,
      ] : []);
  } else if (me && me.link === '5') {
    add('ok', 'Ce Mac utilise le 5 GHz', `Lien radio à ${me.phyRate ?? '?'} Mbit/s, signal ${me.rssi} dBm.`);
  } else if (me && me.link === 'cable') {
    add('ok', 'Ce Mac est branché en câble', 'Meilleure connexion possible.');
  }

  // 3. Encombrement du 2,4 GHz
  if (wifi.length >= 4 && on24.length / wifi.length >= 0.7) {
    add('warn', `${on24.length} appareils WiFi sur ${wifi.length} sont sur le 2,4 GHz`,
      `Sur le 2,4 GHz (${r24?.bandwidth || '20MHz'}), tous ces appareils se partagent le même temps d'antenne. ` +
      `Le 5 GHz${r5 ? ` (canal ${r5.channel}, ${r5.bandwidth})` : ''} ${on5.length === 0 ? "n'en a aucun" : on5.length === 1 ? "n'en a qu'un seul" : `n'en a que ${on5.length}`}. ` +
      (box.steering && !box.steering.enabled ? "L'orientation automatique entre les bandes (band steering) est désactivée, et les deux bandes portent des noms différents, donc les appareils restent là où ils se sont connectés la première fois." : ''),
      [
        name5 ? `Connecter les téléphones, ordinateurs et TV récents au réseau « ${name5} »` : 'Connecter les appareils récents au réseau 5 GHz',
        `Garder ${ssid24.map((s) => `« ${s.name} »`).join(' / ') || 'le 2,4 GHz'} pour les objets connectés et les appareils éloignés`,
        "Option : activer « WLAN Band Steering » dans l'interface officielle pour que la box répartisse elle-même les appareils",
      ]);
  }

  // 4. Canal 2,4 GHz
  if (r24 && r24.channel && ![1, 6, 11].includes(r24.channel)) {
    const best = bestChannel24(scan, r24.channel);
    const target = best.channel ?? 1;
    const action = {
      type: 'channel',
      params: { radio: r24.id, channel: target },
      label: `Passer en canal ${target}`,
      confirm: `La box va régler le WiFi 2,4 GHz sur le canal ${target}, largeur 20 MHz (au lieu du choix automatique). ` +
        `Les ${on24.length} appareils en 2,4 GHz${me?.link === '2.4' ? ', dont ce Mac,' : ''} perdront le WiFi 10 à 30 secondes puis se reconnecteront seuls. ` +
        'Le répéteur devrait suivre la box automatiquement. Vous pourrez annuler.',
    };
    const neigh = (best.neighbours || []).map((n) => n.channel).sort((a, b) => a - b);
    add('warn', `Canal 2,4 GHz n° ${r24.channel} : il chevauche ses voisins`,
      `Seuls les canaux 1, 6 et 11 ne se chevauchent pas. Sur le canal ${r24.channel}, votre WiFi reçoit le bruit des réseaux des canaux ${Math.max(1, r24.channel - 4)} à ${r24.channel + 4}. ` +
      `La box est en canal ${r24.channelConfigured === 'auto' ? 'automatique' : 'fixe'}. ` +
      (neigh.length ? `Réseaux voisins vus par ce Mac sur les canaux : ${neigh.join(', ')}.` : ''),
      [
        `Passer le 2,4 GHz en canal fixe ${best.channel ?? '1, 6 ou 11'}${best.channel ? ' (le moins encombré d\'après le scan)' : ''}, largeur 20MHz`,
        'Appliquer, attendre 1 minute, puis vérifier ici que la box et le répéteur utilisent le nouveau canal',
      ], `${WLAN_BASIC} › 2.4G › Channel`, action);
  }

  // 5. Bruit radio
  const noises = [
    ...on24.map((c) => c.noise).filter((n) => n != null && n < 0),
    ...(scan?.current?.band === '2.4' && scan.current.noise ? [scan.current.noise] : []),
  ];
  const worstNoise = noises.length ? Math.max(...noises) : null;
  if (worstNoise != null && worstNoise > -85) {
    add('warn', `Bruit radio élevé sur le 2,4 GHz (${worstNoise} dBm)`,
      `Un bruit normal se situe vers -90 dBm. À ${worstNoise} dBm, l'écart entre le signal et le bruit se réduit et le débit baisse. ` +
      'Causes fréquentes : micro-ondes, Bluetooth, babyphones, réseaux voisins sur un canal proche.',
      ['Changer de canal (voir le point sur le canal)', 'Éloigner la box et le répéteur des micro-ondes, enceintes et écrans', 'Utiliser le 5 GHz, bien moins perturbé']);
  }

  // 6. Appareils au signal faible
  const weak = wifi.filter((c) => c.rssi != null && c.rssi !== 0 && c.rssi <= -78).sort((a, b) => a.rssi - b.rssi);
  if (weak.length) {
    add('warn', `${weak.length} appareil${weak.length > 1 ? 's' : ''} avec un signal très faible`,
      weak.map((c) => `${label(c)} : ${c.rssi} dBm (${c.link === '5' ? '5 GHz' : '2,4 GHz'}, via ${c.viaName})`).join(' · ') +
      '. Un appareil mal capté émet lentement et occupe l\'antenne plus longtemps, ce qui ralentit aussi les autres.',
      ['Rapprocher ces appareils de la box ou du répéteur', 'Couper le WiFi des appareils qui ne servent pas', 'Si une pièce est mal couverte : un second répéteur relié en câble']);
  }

  // 7. Chiffrement TKIP / WPA mixte
  for (const s of box.ssids.filter((x) => x.enabled && (x.security.tkip || x.security.weak || x.security.open))) {
    if (s.security.open) {
      add('bad', `Le réseau « ${s.name} » est ouvert`, "N'importe qui à portée peut s'y connecter et consommer votre débit.",
        [`Mettre une sécurité WPA2-PSK / AES sur « ${s.name} »`], `${WLAN_BASIC} › SSID Settings`);
      continue;
    }
    const users = box.clients.filter((c) => c.ssid === s.name);
    add('warn', `Le réseau « ${s.name} » utilise un chiffrement ancien (${s.security.label})`,
      'TKIP est obsolète et peu sûr. En mode mixte WPA/WPA2, un appareil qui choisit TKIP est limité à 54 Mbit/s.',
      [`Pour « ${s.name} » : Authentication = WPA2-PSK, Encryption = AES`, 'Le mot de passe ne change pas ; seuls de très vieux appareils (avant 2010) pourraient ne plus se connecter'],
      `${WLAN_BASIC} › SSID Settings`,
      s.security.weak ? null : {
        type: 'security',
        params: { ap: s.id, mode: 'WPA2-PSK-AES' },
        label: 'Passer en WPA2-AES',
        confirm: `« ${s.name} » passera en WPA2 avec chiffrement AES. Le nom et le mot de passe ne changent pas. ` +
          `Les appareils connectés à ce réseau${users.length ? ` (au moins ${users.length}${users.some((c) => c.ip && myIPs.includes(c.ip)) ? ', dont ce Mac' : ''})` : ''} seront déconnectés quelques secondes puis se reconnecteront seuls. ` +
          "Si un très vieil appareil n'arrive plus à se connecter, il suffira d'annuler.",
      });
  }

  // 8. SSID diffusé mais quasi inutilisé
  for (const band of ['2.4', '5']) {
    const list = box.ssids.filter((s) => s.enabled && s.band === band);
    if (list.length < 2) continue;
    const total = list.reduce((a, s) => a + (s.bytesSent || 0) + (s.bytesReceived || 0), 0);
    for (const s of list) {
      const share = total ? ((s.bytesSent || 0) + (s.bytesReceived || 0)) / total : 0;
      if (total > 50e6 && share < 0.01) {
        const users = box.clients.filter((c) => c.ssid === s.name);
        const names = users.map(label).join(', ');
        const mine = users.some((c) => c.ip && myIPs.includes(c.ip));
        add('info', `Le réseau « ${s.name} » est diffusé mais presque pas utilisé`,
          `Il représente ${(share * 100).toFixed(1).replace('.', ',')} % du trafic ${band === '2.4' ? '2,4' : '5'} GHz depuis le dernier redémarrage de la box. ` +
          (users.length ? `Appareil${users.length > 1 ? 's' : ''} connecté${users.length > 1 ? 's' : ''} dessus en ce moment : ${names}. ` : '') +
          "Chaque réseau supplémentaire envoie ses propres balises sur la même antenne et grignote un peu de temps d'antenne.",
          [`Désactiver « ${s.name} » s'il ne sert pas (par exemple un ancien réseau invité)`, users.length ? `Avant, reconnecter ${names} à un autre réseau` : null].filter(Boolean),
          `${WLAN_BASIC} › SSID Settings`,
          mine ? null : {
            type: 'ssidEnable',
            params: { ap: s.id, enabled: false },
            label: `Désactiver « ${s.name} »`,
            confirm: `Le réseau « ${s.name} » ne sera plus diffusé. ` +
              (users.length ? `${names} ${users.length > 1 ? 'perdront' : 'perdra'} le WiFi jusqu'à ce qu'on ${users.length > 1 ? 'les' : 'le'} connecte à un autre réseau. ` : '') +
              "Les appareils connectés via le répéteur n'apparaissent pas toujours ici. Vous pourrez réactiver le réseau d'un clic.",
          });
      }
    }
  }

  // 9. Charge de la box
  const d = box.device;
  if (d) {
    const peak = d.cpuCores.length ? Math.max(...d.cpuCores) : d.cpu;
    const reboot = {
      type: 'reboot', params: {}, label: 'Redémarrer la box',
      confirm: 'La box va redémarrer : internet, WiFi et téléphone seront coupés pendant 3 à 5 minutes pour toute la maison.',
    };
    if (peak != null && peak >= 85) {
      add('warn', `Processeur de la box très chargé (${peak} %)`, 'Une box saturée répond lentement, y compris son interface web.',
        ['Redémarrer la box si cela dure plus de quelques minutes', 'Fermer les onglets de l\'interface officielle ouverts ailleurs'], null, reboot);
    }
    if (d.mem != null && d.mem >= 85) {
      add('warn', `Mémoire de la box presque pleine (${d.mem} %)`, 'La box risque de ralentir ou de redémarrer seule.', ['Redémarrer la box'], null, reboot);
    }
    if ((peak == null || peak < 85) && (d.mem == null || d.mem < 85)) {
      add('ok', 'Box en bonne santé', `Processeur ${d.cpu ?? '?'} % (cœurs : ${d.cpuCores.join(' / ')} %), mémoire ${d.mem ?? '?'} %, allumée depuis ${fmtDuration(d.uptime)}.`);
    }
  }

  // 10. Latence vers la box
  const pb = ping?.box;
  if (pb && pb.count >= 5) {
    if (pb.loss > 0.05) {
      add('bad', `Pertes de paquets vers la box (${Math.round(pb.loss * 100)} %)`,
        'Des paquets se perdent entre ce Mac et la box : connexion WiFi instable.',
        ['Passer en 5 GHz ou se rapprocher de la box / du répéteur']);
    } else if ((pb.avg ?? 0) > 15 || (pb.p90 ?? 0) > 30) {
      add('warn', `Latence WiFi instable vers la box : ${ms(pb.avg)} en moyenne, jusqu'à ${ms(pb.max)}`,
        "Avec un bon WiFi, la box répond en moins de 5 ms. Ces pics viennent des interférences et de l'encombrement de la bande utilisée.",
        ['Passer en 5 GHz ou en câble', 'Changer le canal 2,4 GHz']);
    } else {
      add('ok', 'Latence vers la box correcte', `${ms(pb.avg)} en moyenne (max ${ms(pb.max)}).`);
    }
  }

  // 11. Émetteur beaucoup plus proche sur le même canal
  const cur = scan?.current;
  if (cur?.signal) {
    const near = (scan.others || []).filter((o) => o.channel === cur.channel && o.signal - cur.signal >= 12).sort((a, b) => b.signal - a.signal)[0];
    if (near) {
      const rep = box.mesh.agents[0];
      add('info', 'Un émetteur bien plus proche que la box est sur le même canal',
        `Le Mac capte ${cur.signal} dBm de son point d'accès actuel, mais un autre émetteur sur le canal ${cur.channel} arrive à ${near.signal} dBm. ` +
        (rep ? `C'est probablement votre répéteur ${rep.model} : le Mac reste accroché à un point d'accès plus lointain. ` : '') +
        "Sinon, c'est un réseau voisin très proche qui brouille le vôtre.",
        ["Couper puis réactiver le WiFi du Mac pour qu'il se reconnecte à l'émetteur le plus proche"]);
    }
  }

  // 12. Répéteurs
  for (const a of box.mesh.agents) {
    if (a.backhaul === 'cable') {
      add('ok', `${a.name} relié en câble`, `Liaison ${a.linkSpeed ? `${a.linkSpeed} Mbit/s` : 'Ethernet'} avec la box : c'est le meilleur montage possible.`);
    } else if (a.backhaulRssi && a.backhaulRssi < -70) {
      add('warn', `${a.name} trop loin de la box (${a.backhaulRssi} dBm)`, 'La liaison WiFi entre la box et le répéteur est faible : tout ce qui passe par le répéteur est ralenti.',
        ['Rapprocher le répéteur de la box (à mi-chemin de la zone à couvrir)', 'Ou le relier à la box par un câble Ethernet']);
    }
  }

  // 14. Ports rattachés à une connexion sans internet (ex. « TVO », la TV d'Orange) :
  // tout appareil branché dessus est envoyé vers le réseau TV, pas vers internet.
  for (const b of box.portBinding || []) {
    if (b.internet || !b.lans.length) continue;
    const tv = /tv/i.test(b.name) ? `la TV d'Orange (« ${b.name} »${b.vlan ? `, VLAN ${b.vlan}` : ''})` : `la connexion « ${b.name} »`;
    const plugged = box.clients.filter((c) => c.port && b.lans.includes(c.port) && c.via !== 'repeater');
    const names = plugged.map((c) => `${label(c)} (${c.port})`).join(', ');
    const lansTxt = b.lans.join(' et ');
    const action = {
      type: 'portBind',
      params: { wan: b.wan, lans: [] },
      label: `Rendre internet à ${lansTxt}`,
      confirm: `${lansTxt} ${b.lans.length > 1 ? 'seront retirés' : 'sera retiré'} de ${tv} et ${b.lans.length > 1 ? 'fonctionneront' : 'fonctionnera'} comme LAN2 et LAN3, avec internet. ` +
        (plugged.length ? `${names} : si internet ne revient pas tout de suite, débrancher et rebrancher le câble. ` : '') +
        "Un décodeur TV d'Orange ne marcherait plus sur ces ports. Vous pourrez annuler.",
    };
    if (plugged.length) {
      add('bad', `${names} n'${plugged.length > 1 ? 'ont' : 'a'} pas internet : ${lansTxt} ${b.lans.length > 1 ? 'sont réservés' : 'est réservé'} à ${tv}`,
        `La box rattache ${lansTxt} à ${tv}, une connexion en mode pont destinée au décodeur TV. Un autre appareil branché sur ${b.lans.length > 1 ? 'ces ports' : 'ce port'} est sur le réseau local mais son trafic internet part vers le réseau TV d'Orange, qui ne mène pas à internet. S'il s'agit du décodeur TV d'Orange, c'est normal et rien n'est à faire.`,
        [`Brancher l'appareil sur LAN2 ou LAN3`, `Ou retirer ${lansTxt} de « ${b.name} » (bouton ci-dessous)`],
        'Interface officielle › Internet › Port Binding', action);
    } else {
      add('info', `${lansTxt} ${b.lans.length > 1 ? 'sont réservés' : 'est réservé'} à ${tv}`,
        `Un ordinateur, une console ou une TV branché sur ${b.lans.length > 1 ? 'ces ports' : 'ce port'} n'aurait pas internet. Seul le décodeur TV d'Orange y fonctionne.`,
        [`Pour brancher autre chose, retirer ${lansTxt} de « ${b.name} »`], 'Interface officielle › Internet › Port Binding', action);
    }
  }

  // 13. Canal 5 GHz
  if (r5?.channel && scan) {
    const lo = r5.channel, hi = r5.channel + (parseInt(r5.bandwidth) >= 80 ? 12 : parseInt(r5.bandwidth) >= 40 ? 4 : 0);
    const clash = (scan.others || []).filter((o) => o.band === '5' && o.channel >= lo && o.channel <= hi && o.signal > -80);
    if (!clash.length) {
      add('ok', `5 GHz dégagé (canal ${r5.channel}, ${r5.bandwidth})`, 'Aucun réseau voisin notable détecté sur ces canaux.');
    }
  }

  F.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  return F;
}
