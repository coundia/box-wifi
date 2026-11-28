// Lit l'état de la box et le met en forme.
// Volontairement, on ne lit jamais la page de configuration des SSID
// (wlan_wlansssidconf), car elle renvoie les mots de passe WiFi en clair.

const first = (d, key) => (d?.[key] || [])[0] || {};
const num = (v) => (v === undefined || v === '' ? null : Number(v));
const looksLikeMac = (s) => /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(s || '') || /^atadevice/i.test(s || '');

const ENCRYPTION = { AESEncryption: 'AES', TKIPandAESEncryption: 'TKIP+AES', TKIPEncryption: 'TKIP' };

function describeSecurity(ap) {
  const b = ap.BeaconType;
  if (b === 'None') return { label: 'Ouvert (sans mot de passe)', tkip: false, open: true };
  if (b === 'Basic') return { label: 'WEP (obsolète)', tkip: false, weak: true };
  if (b === '11i') {
    const enc = ENCRYPTION[ap['11iEncryptType']] || ap['11iEncryptType'];
    return { label: `WPA2 · ${enc}`, tkip: /TKIP/.test(enc) };
  }
  if (b === 'WPAand11i') {
    const enc = ENCRYPTION[ap['11iEncryptType']] || ap['11iEncryptType'];
    return { label: `WPA/WPA2 mixte · ${enc}`, tkip: true };
  }
  if (b === 'WPA') return { label: 'WPA (obsolète)', tkip: true };
  return { label: b || '?', tkip: false };
}

async function safe(errors, name, fn) {
  try {
    return await fn();
  } catch (e) {
    errors.push(`${name} : ${e.message}`);
    return null;
  }
}

export async function readBox(client) {
  const errors = [];
  // Appels groupés par vue : changer de vue coûte une page HTML de 15 à 75 Ko au routeur.
  const dev = await safe(errors, 'état', () => client.get('statusMgr', 'devmgr_statusmgr_lua.lua', { ttl: 10 }));
  const topo = await safe(errors, 'topologie', () => client.get('mmTopology', 'topo_lua.lua', { ttl: 10 }));
  const wlanStatus = await safe(errors, 'WiFi', () => client.get('localNetStatus', 'wlan_wlanstatus_lua.lua', { ttl: 60 }));
  const clientStat = await safe(errors, 'clients WiFi', () => client.get('localNetStatus', 'wlan_client_stat_lua.lua', { ttl: 15 }));
  const lanInfo = await safe(errors, 'ports', () => client.get('localNetStatus', 'status_lan_info_lua.lua', { ttl: 30 }));
  const lanDevs = await safe(errors, 'appareils', () => client.get('localNetStatus', 'accessdev_landevs_lua.lua', { ttl: 60 }));
  const wan = await safe(errors, 'internet', () =>
    client.get('ethWanStatus', 'wan_internetstatus_lua.lua', { ttl: 30, extra: '&TypeUplink=2&pageType=1' }));
  const radioConf = await safe(errors, 'radios', () => client.get('wlanBasic', 'wlan_wlanbasicadconf_lua.lua', { ttl: 300 }));
  const steer = await safe(errors, 'band steering', () => client.get('wifibandsteer', 'wlan_BandSteering_lua.lua', { ttl: 300 }));
  const dhcp = await safe(errors, 'DHCP', () => client.get('lanMgrIpv4', 'Localnet_LanMgrIpv4_DHCPHostInfo_lua.lua', { ttl: 120 }));
  const parental = await safe(errors, 'contrôle parental', () => client.get('parentCtrl', 'firewall_parentctrl_lua.lua', { ttl: 60 }));
  const binding = await safe(errors, 'association des ports', () => client.get('portBinding', 'portbinding_lua.lua', { ttl: 120 }));
  const fwBase = await safe(errors, 'filtres', () => client.get('filterCriteria', 'firewall_filterglobal_lua.lua', { ttl: 60 }));
  const urls = await safe(errors, 'filtre de sites', () => client.get('filterCriteria', 'firewall_urlfilter_m.lua', { ttl: 60 }));

  // Noms d'appareils : la topologie ne les donne pas toujours, on complète avec le DHCP et la liste LAN.
  const knownNames = {};
  for (const h of dhcp?.OBJ_DHCPHOSTINFO_ID || []) if (h.HostName && !looksLikeMac(h.HostName)) knownNames[h.MACAddr.toLowerCase()] = h.HostName;
  for (const h of lanDevs?.OBJ_ACCESSDEV_ID || []) if (h.HostName && !looksLikeMac(h.HostName)) knownNames[h.MACAddress.toLowerCase()] = h.HostName;
  // Port physique ou réseau WiFi par lequel la box voit chaque appareil (LAN1..4, SSID1..7).
  const portByMac = {};
  for (const h of dhcp?.OBJ_DHCPHOSTINFO_ID || []) if (h.PhyPortName) portByMac[h.MACAddr.toLowerCase()] = h.PhyPortName;
  for (const h of lanDevs?.OBJ_ACCESSDEV_ID || []) if (h.AliasName) portByMac[h.MACAddress.toLowerCase()] = h.AliasName;

  // --- Appareil
  const info = first(dev, 'OBJ_DEVINFO_ID');
  const cpu = first(dev, 'OBJ_CPUMEMUSAGE_ID');
  let cores = [1, 2, 3, 4].map((i) => num(cpu[`CpuUsage${i}`])).filter((v) => v !== null);
  if (cores.length === 4 && cores[2] === 0 && cores[3] === 0) cores = cores.slice(0, 2);
  const device = dev && {
    model: info.ModelName,
    software: info.SoftwareVer,
    hardware: info.HardwareVer,
    firmwareDate: info.VerDate,
    serial: info.SerialNumber,
    uptime: num(first(dev, 'OBJ_POWERONTIME_ID').PowerOnTime),
    cpuCores: cores,
    cpu: cores.length ? Math.round(cores.reduce((a, b) => a + b, 0) / cores.length) : null,
    mem: num(cpu.MemUsage),
  };

  // --- Internet (WAN)
  const wanList = (wan?.ID_WAN_COMFIG || []).map((w) => ({
    name: w.WANCName,
    status: w.ConnStatus,
    connected: w.ConnStatus === 'Connected',
    ip: w.IPAddress,
    gateway: w.GateWay,
    dns: [w.DNS1, w.DNS2].filter((d) => d && d !== '0.0.0.0'),
    uptime: num(w.UpTime),
    vlan: w.VLANID,
    services: w.StrServList,
    isDefault: w.IsDefGW === '1',
    error: w.ConnError,
  }));
  const internet = wanList.find((w) => w.isDefault) || wanList.find((w) => /INTERNET/.test(w.services)) || null;

  // --- Radios et SSID
  const drv = wlanStatus?.OBJ_WLANCONFIGDRV_ID || [];
  const radios = (radioConf?.OBJ_WLANSETTING_ID || []).map((r) => {
    const live = drv.find((d) => d.WLANViewName === r._InstID && d.ChannelInUsed);
    return {
      id: r._InstID,
      band: r.Band === '2.4GHz' ? '2.4' : '5',
      enabled: r.RadioStatus === '1',
      standard: r.Standard,
      channelConfigured: r.AutoChannelEnabled === '1' ? 'auto' : r.Channel,
      channel: num(live?.ChannelInUsed) ?? num(r.Channel),
      bandwidthConfigured: r.BandWidth,
      bandwidth: live?.BandWidthInUsed || r.BandWidth,
      txPower: r.TxPower,
      country: r.CountryCode,
    };
  });
  const ssids = (wlanStatus?.OBJ_WLANAP_ID || []).map((ap) => {
    const d = drv.find((x) => x._InstID === ap._InstID) || {};
    const radio = radios.find((r) => r.id === ap.WLANViewName);
    return {
      id: ap._InstID,
      name: ap.ESSID,
      enabled: ap.Enable === '1',
      band: radio?.band || (ap.WLANViewName === 'DEV.WIFI.RD1' ? '2.4' : '5'),
      security: describeSecurity(ap),
      bssid: d.Bssid,
      bytesSent: num(d.TotalBytesSent),
      bytesReceived: num(d.TotalBytesReceived),
    };
  });
  const apNames = Object.fromEntries((clientStat?.OBJ_WLANAP_ID || []).map((a) => [a._InstID, a.ESSID]));

  // --- Réseau maillé (box + répéteurs)
  const nodes = {};
  if (topo?.master) {
    nodes[topo.master.instID] = { kind: 'box', name: 'Box', ip: topo.master.IpAddr };
  }
  const agents = (topo?.slave || []).map((s, i) => {
    const n = {
      id: s.instID,
      name: `Répéteur ${(s.DeviceName || '').replace(/^ZTEG:/, 'ZTE ')}`.trim(),
      model: (s.DeviceName || '').replace(/^ZTEG:/, ''),
      ip: s.IpAddr,
      mac: s.MacAddr,
      software: s.SoftwareVer,
      backhaul: s.AccessType === 'ETH' ? 'cable' : 'wifi',
      linkSpeed: num(s.LinkSpeed),
      backhaulRssi: num(s.BhStaRssi),
      connectedSec: num(s.AssocTime),
      port: portByMac[(s.MacAddr || '').toLowerCase()] || null,
    };
    if (topo.slave.length > 1) n.name += ` ${i + 1}`;
    nodes[s.instID] = { kind: 'repeater', name: n.name, ip: s.IpAddr };
    return n;
  });
  const agentMacs = new Set(agents.map((a) => a.mac?.toLowerCase()));

  // --- Appareils connectés
  const statByMac = Object.fromEntries((clientStat?.OBJ_WLAN_AD_ID || []).map((c) => [c.MACAddress.toLowerCase(), c]));
  const clients = Object.values(topo?.ad || {})
    .filter((a) => a && typeof a === 'object' && a.MacAddr)
    .filter((a) => !agentMacs.has(a.MacAddr.toLowerCase()))
    .map((a) => {
      const mac = a.MacAddr.toLowerCase();
      const st = statByMac[mac] || {};
      const link = a.AccessType === '0' ? 'cable' : a.AccessType === '2' ? '5' : '2.4';
      const rawName = [st.HostName, a.HostName, knownNames[mac]].find((n) => n && !looksLikeMac(n)) || '';
      const node = nodes[a.parent] || { kind: 'box', name: 'Box' };
      const phy = num(a.TxPhyRate) || num(a.LinkSpeed) || (st.TxRate ? Math.round(num(st.TxRate) / 1000) : null);
      return {
        mac,
        ip: a.IpAddr && a.IpAddr !== '0.0.0.0' ? a.IpAddr : null,
        name: rawName,
        privateMac: /^.[26ae]/i.test(mac),
        link,
        via: node.kind,
        viaName: node.name,
        rssi: link === 'cable' ? null : num(a.Rssi) || num(st.RSSI),
        snr: link === 'cable' ? null : num(a.SNR),
        noise: num(st.NOISE),
        mode: a.WirelessMode || st.CurrentMode || '',
        width: st.BAND || '',
        phyRate: phy || null,
        rxRate: st.RxRate ? Math.round(num(st.RxRate) / 1000) : null,
        txRate: st.TxRate ? Math.round(num(st.TxRate) / 1000) : null,
        ssid: st.AliasName ? apNames[st.AliasName] : null,
        port: portByMac[mac] || null,
        connectedSec: num(st.LinkTime) ?? num(a.AssocTime),
      };
    });

  // --- Ports Ethernet
  const ports = (lanInfo?.OBJ_PON_PORT_BASIC_STATUS_ID || []).map((p) => {
    const n = p._InstID.match(/ETH(\d+)/)?.[1];
    return {
      name: `LAN${n}`,
      up: p.Status === '0',
      speed: num(p.Speed),
      duplex: p.Duplex,
      inBytes: num(p.InBytes),
      outBytes: num(p.OutBytes),
      errors: (num(p.InError) || 0) + (num(p.OutError) || 0),
    };
  });

  // --- Contrôle d'accès (contrôle parental de la box) : une fiche par appareil.
  const access = (parental?.OBJ_PARENT_CONTROL_ID || []).map((e) => describeRule(e));
  for (const c of clients) {
    const rules = access.filter((r) => r.mac === c.mac);
    c.blocked = rules.some((r) => r.enabled && r.mode === 'ban' && r.allDay);
    c.restricted = !c.blocked && rules.some((r) => r.enabled);
  }
  const online = new Set(clients.map((c) => c.mac));
  for (const r of access) r.online = online.has(r.mac);

  const steering = steer && {
    enabled: first(steer, 'OBJ_WLAN_BANDSTEERING_ID').BsEnable === '1',
    mesh: first(steer, 'OBJ_NETSPHERE_MAP_ID').MeshBSEnable === '1',
  };

  // --- Association des ports (port binding) : un port rattaché à une connexion « pont »
  // (ex. TVO = TV d'Orange) n'a pas internet.
  const portBinding = binding && describeBinding(binding, wan?.ID_WAN_COMFIG || []);
  for (const p of ports) {
    const b = portBinding?.find((x) => x.lans.includes(p.name));
    p.boundTo = b ? { wan: b.wan, name: b.name, internet: b.internet } : null;
  }

  // --- Filtre de sites (URL)
  const fw = first(fwBase, 'OBJ_FWBASE_ID');
  const urlFilter = fwBase && {
    enabled: fw.UrlFilterEnable === '1',
    mode: fw.UrlFilterTarget === '1' ? 'white' : 'black',
    entries: (urls?.OBJ_FWURL_ID || []).map(urlEntry),
  };

  return { device, internet, wan: wanList, radios, ssids, mesh: { agents }, clients, ports, steering, access, urlFilter, portBinding, errors };
}

// OBJ_PORT_BINDING_ID : une fiche par connexion (WANViewName) avec ses ports (LANViewName, ids séparés par des virgules).
// OBJ_WANLAN_ID : correspondance id de port ↔ nom (DEV.BRIDGING.BR1.BRPORT5 ↔ LAN4).
export function describeBinding(binding, wanConfs) {
  const lanNames = Object.fromEntries((binding.OBJ_WANLAN_ID || []).map((l) => [l._InstID_LAN, l.LAN_name]));
  return (binding.OBJ_PORT_BINDING_ID || []).map((b) => {
    const conf = wanConfs.find((w) => w._InstID === b.WANViewName) || {};
    const ids = String(b.LANViewName || '').split(',').filter(Boolean);
    return {
      wan: b.WANViewName,
      name: b.WAN_name,
      mode: conf.mode || (b.WANViewName.includes('BRIDGING') ? 'bridge' : 'route'),
      internet: /INTERNET/.test(conf.StrServList || '') || /internet/i.test(b.WAN_name || ''),
      vlan: conf.VLANID || null,
      lanIds: ids,
      lans: ids.map((id) => lanNames[id] || id),
      allLans: lanNames,
    };
  });
}

export const urlEntry = (u) => ({ id: u['OBJ_FWURL_ID._OBJ_InstID'], name: u['OBJ_FWURL_ID.Name'], url: u['OBJ_FWURL_ID.Url'] });

const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const pad = (n) => String(n).padStart(2, '0');

export function describeRule(e) {
  const week = Number(e.Week || 0);
  const bits = week.toString(2).padStart(7, '0'); // dim. → sam., comme l'interface officielle
  const days = bits === '1111111' ? 'tous les jours' : DAYS.filter((_, i) => bits[i] === '1').join(' ') || 'aucun jour';
  const allDay = week === 127 && +e.StartHour === 0 && +e.StartMin === 0 && +e.EndHour === 23 && +e.EndMin === 59;
  return {
    id: e._InstID,
    name: e.Name,
    mac: (e.ChildId || '').toLowerCase(),
    enabled: e.Enable === '1',
    mode: e.FilterMode === 'NotAllowed' ? 'ban' : e.FilterMode === 'BlackList' ? 'urlBlack' : 'urlWhite',
    allDay,
    schedule: `${days}, ${pad(e.StartHour)}:${pad(e.StartMin)}–${pad(e.EndHour)}:${pad(e.EndMin)}`,
  };
}
