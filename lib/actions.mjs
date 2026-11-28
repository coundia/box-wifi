// Modifications de la box : chaque action est validée, appliquée, vérifiée par relecture,
// puis notée dans l'historique avec de quoi l'annuler.
import fs from 'node:fs';
import { urlEntry, describeBinding } from './box.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Champs de sécurité WiFi par mode (repris de l'interface officielle).
export const SECURITY_MODES = {
  'WPA2-PSK-AES': {
    BeaconType: '11i', WPAAuthMode: 'PSKAuthentication', '11iAuthMode': 'PSKAuthentication',
    WPAEncryptType: 'AESEncryption', '11iEncryptType': 'AESEncryption',
  },
  'WPA/WPA2-PSK-TKIP/AES': {
    BeaconType: 'WPAand11i', WPAAuthMode: 'PSKAuthentication', '11iAuthMode': 'PSKAuthentication',
    WPAEncryptType: 'TKIPandAESEncryption', '11iEncryptType': 'TKIPandAESEncryption',
  },
};
const SECURITY_FIELDS = ['BeaconType', 'WPAAuthMode', '11iAuthMode', 'WPAEncryptType', '11iEncryptType'];
const modeLabel = (f) =>
  Object.entries(SECURITY_MODES).find(([, v]) => v.BeaconType === f.BeaconType && v['11iEncryptType'] === f['11iEncryptType'])?.[0] ||
  `${f.BeaconType}/${f['11iEncryptType']}`;

export class BoxActions {
  constructor(router, { historyFile, getBox, getMyIPs }) {
    this.router = router;
    this.historyFile = historyFile;
    this.getBox = getBox;
    this.getMyIPs = getMyIPs;
    this.busy = null;
    try {
      this.history = JSON.parse(fs.readFileSync(historyFile, 'utf8'));
    } catch {
      this.history = [];
    }
  }

  _save() {
    fs.writeFileSync(this.historyFile, JSON.stringify(this.history.slice(-50), null, 2));
  }

  async _radio(id) {
    const d = await this.router.get('wlanBasic', 'wlan_wlanbasicadconf_lua.lua', { ttl: 0 });
    const r = (d.OBJ_WLANSETTING_ID || []).find((x) => x._InstID === id);
    if (!r) throw new Error(`Radio inconnue : ${id}`);
    return r;
  }

  async _ap(id) {
    const d = await this.router.get('localNetStatus', 'wlan_wlanstatus_lua.lua', { ttl: 0 });
    const ap = (d.OBJ_WLANAP_ID || []).find((x) => x._InstID === id);
    if (!ap) throw new Error(`Réseau WiFi inconnu : ${id}`);
    return ap;
  }

  // Relit la box jusqu'à ce que `check` soit vrai (le WiFi peut couper le temps que la box l'applique).
  async _verify(check, { tries = 15, every = 3000 } = {}) {
    for (let i = 0; i < tries; i++) {
      await sleep(i === 0 ? 1500 : every);
      try {
        if (await check()) return true;
      } catch {
        // box momentanément injoignable : on réessaie
      }
    }
    return false;
  }

  // ---------- Définition des actions ----------
  async _channel({ radio, channel, bandwidth }) {
    const r = await this._radio(radio);
    if (r.Band !== '2.4GHz') throw new Error('Seul le canal 2,4 GHz peut être changé ici');
    const auto = channel === 'auto';
    const ch = auto ? null : Number(channel);
    if (!auto && !(Number.isInteger(ch) && ch >= 1 && ch <= 13)) throw new Error('Canal invalide (1 à 13 ou auto)');
    const bw = bandwidth || (auto ? r.BandWidth : '20MHz');
    if (!['20MHz', '40MHz', 'Auto'].includes(bw)) throw new Error('Largeur invalide');
    const before = { channel: r.AutoChannelEnabled === '1' ? 'auto' : Number(r.Channel), bandwidth: r.BandWidth };
    const fields = [
      ['IF_ACTION', 'Apply'], ['_InstID', r._InstID], ['BasicDataRates', r.BasicDataRates], ['OpDataRates', r.OpDataRates],
      ['11nMode', r['11nMode']], ['GreenField', r.GreenField], ['AutoChannelEnabled', auto ? '1' : '0'], ['Band', r.Band],
      ['Channel', auto ? 'NULL' : String(ch)], ['SideBand', r.SideBand], ['Standard', r.Standard], ['BandWidth', bw],
      ['CountryCode', r.CountryCode],
    ];
    const sent = await this.router.post('wlanBasic', 'wlan_wlanbasicadconf_lua.lua', fields, { tolerateNoAnswer: true });
    const verified = await this._verify(async () => {
      const n = await this._radio(radio);
      return (auto ? n.AutoChannelEnabled === '1' : n.AutoChannelEnabled === '0' && Number(n.Channel) === ch) && n.BandWidth === bw;
    });
    const fmt = (c, b) => `${c === 'auto' ? 'automatique' : `canal ${c}`} (${b})`;
    return {
      label: `WiFi 2,4 GHz : ${fmt(before.channel, before.bandwidth)} → ${fmt(auto ? 'auto' : ch, bw)}`,
      sent, verified,
      undo: { type: 'channel', params: { radio, channel: before.channel, bandwidth: before.bandwidth } },
    };
  }

  async _security({ ap, mode, fields: rawFields }) {
    const a = await this._ap(ap);
    if (a.BeaconType === 'None' || a.BeaconType === 'Basic') throw new Error('Ce réseau n\'utilise pas WPA : à régler dans l\'interface officielle');
    let target;
    if (mode) {
      target = SECURITY_MODES[mode];
      if (!target) throw new Error('Mode de sécurité non pris en charge');
    } else {
      // Retour à des réglages précédents (annulation) : uniquement des modes WPA avec mot de passe.
      target = Object.fromEntries(SECURITY_FIELDS.map((k) => [k, String(rawFields?.[k] ?? '')]));
      if (!['11i', 'WPAand11i', 'WPA'].includes(target.BeaconType) || target['11iAuthMode'] !== 'PSKAuthentication') {
        throw new Error('Réglages de sécurité à restaurer invalides');
      }
    }
    const before = Object.fromEntries(SECURITY_FIELDS.map((k) => [k, a[k]]));
    const fields = [['IF_ACTION', 'Apply'], ['_InstID', a._InstID], ...SECURITY_FIELDS.map((k) => [k, target[k]])];
    const sent = await this.router.post('wlanBasic', 'wlan_wlansssidconf_lua.lua', fields, { tolerateNoAnswer: true });
    const verified = await this._verify(async () => {
      const n = await this._ap(ap);
      return n.BeaconType === target.BeaconType && n['11iEncryptType'] === target['11iEncryptType'];
    });
    return {
      label: `Sécurité de « ${a.ESSID} » : ${modeLabel(before)} → ${modeLabel(target)}`,
      sent, verified,
      undo: { type: 'security', params: { ap, fields: before } },
    };
  }

  async _ssidEnable({ ap, enabled }) {
    const a = await this._ap(ap);
    const on = enabled === true || enabled === 1 || enabled === '1';
    if (!on) {
      const box = this.getBox();
      const me = box?.clients.find((c) => c.ip && this.getMyIPs().includes(c.ip));
      if (me?.ssid && me.ssid === a.ESSID) {
        throw new Error(`Ce Mac est connecté à « ${a.ESSID} » : le désactiver couperait le tableau de bord. Connectez-vous d'abord à un autre réseau.`);
      }
    }
    const sent = await this.router.post('wlanBasic', 'wlan_wlansssidconf_lua.lua',
      [['IF_ACTION', 'Apply'], ['Enable', on ? '1' : '0'], ['_InstID', a._InstID]], { tolerateNoAnswer: true });
    const verified = await this._verify(async () => (await this._ap(ap)).Enable === (on ? '1' : '0'));
    return {
      label: `Réseau « ${a.ESSID} » ${on ? 'activé' : 'désactivé'}`,
      sent, verified,
      undo: { type: 'ssidEnable', params: { ap, enabled: a.Enable === '1' } },
    };
  }

  // ---------- Blocage d'appareils (contrôle parental « Ban Internet Access ») ----------
  async _pcList() {
    const d = await this.router.get('parentCtrl', 'firewall_parentctrl_lua.lua', { ttl: 0 });
    return d.OBJ_PARENT_CONTROL_ID || [];
  }

  // Tous les champs du formulaire officiel, dans le même ordre.
  static _pcFields(e, action = 'Apply') {
    const parts = String(e.ChildId).toLowerCase().split(':');
    return [
      ['IF_ACTION', action], ['Enable', e.Enable], ['_InstID', e._InstID], ['ChildId', String(e.ChildId).toLowerCase()],
      ['Week', String(e.Week)], ['Name', e.Name],
      ...parts.map((p, i) => [`sub_ChildId${i}`, p]),
      ['StartHour', String(e.StartHour)], ['StartMin', String(e.StartMin)], ['EndHour', String(e.EndHour)], ['EndMin', String(e.EndMin)],
      ['FilterMode', e.FilterMode], ['URLCnt', String(e.URLCnt ?? '0')],
      ...Array.from({ length: 10 }, (_, i) => [`URL${i}`, e[`URL${i}`] ?? '']),
    ];
  }

  _checkBlockable(mac) {
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new Error('Adresse MAC invalide');
    const box = this.getBox();
    const me = box?.clients.find((c) => c.ip && this.getMyIPs().includes(c.ip));
    if (me && me.mac === mac) throw new Error('Impossible de bloquer ce Mac depuis lui-même.');
    if (box?.mesh.agents.some((a) => a.mac?.toLowerCase() === mac)) throw new Error('Impossible de bloquer le répéteur : utilisez le bouton de chaque appareil.');
  }

  async _block({ mac, name }) {
    mac = String(mac || '').toLowerCase();
    this._checkBlockable(mac);
    const list = await this._pcList();
    const ALLDAY = { Enable: '1', FilterMode: 'NotAllowed', StartHour: '0', StartMin: '0', EndHour: '23', EndMin: '59', Week: '127' };
    const existing = list.filter((e) => e.ChildId?.toLowerCase() === mac);
    const reuse = existing.find((e) => e.FilterMode === 'NotAllowed') || existing[0];
    const isOn = (e) => e && e.Enable === '1' && e.FilterMode === 'NotAllowed' && e.Week === '127' && +e.StartHour === 0 && +e.EndHour === 23 && +e.EndMin === 59;
    if (existing.some(isOn)) throw new Error('Cet appareil est déjà bloqué.');

    if (reuse) {
      const before = { ...reuse };
      await this.router.post('parentCtrl', 'firewall_parentctrl_lua.lua', BoxActions._pcFields({ ...reuse, ...ALLDAY }));
      const verified = await this._verify(async () => isOn((await this._pcList()).find((e) => e._InstID === reuse._InstID)), { tries: 6, every: 1500 });
      return {
        label: `Appareil bloqué : ${reuse.Name || mac} (${mac}), fiche existante réactivée`,
        sent: { ok: true }, verified,
        undo: { type: 'pcRestore', params: { id: reuse._InstID, fields: before } },
      };
    }

    // Nouvelle fiche : nom ASCII de 32 caractères maximum, comme l'interface officielle.
    const clean = String(name || '').normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 32) || `Bloque ${mac.slice(-5)}`;
    const fresh = { _InstID: '-1', ChildId: mac, Name: clean, URLCnt: '0', ...ALLDAY };
    await this.router.post('parentCtrl', 'firewall_parentctrl_lua.lua', BoxActions._pcFields(fresh));
    let createdId = null;
    const verified = await this._verify(async () => {
      const e = (await this._pcList()).find((x) => x.ChildId?.toLowerCase() === mac && isOn(x));
      createdId = e?._InstID || null;
      return !!e;
    }, { tries: 6, every: 1500 });
    return {
      label: `Appareil bloqué : ${clean} (${mac})`,
      sent: { ok: true }, verified, createdId,
      undo: createdId ? { type: 'pcDelete', params: { id: createdId, mac } } : null,
    };
  }

  async _unblock({ mac }) {
    mac = String(mac || '').toLowerCase();
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new Error('Adresse MAC invalide');
    const on = (await this._pcList()).filter((e) => e.ChildId?.toLowerCase() === mac && e.Enable === '1');
    if (!on.length) throw new Error("Aucune règle active pour cet appareil.");
    for (const e of on) {
      await this.router.post('parentCtrl', 'firewall_parentctrl_lua.lua', BoxActions._pcFields({ ...e, Enable: '0' }));
    }
    const ids = new Set(on.map((e) => e._InstID));
    const verified = await this._verify(async () => (await this._pcList()).filter((e) => ids.has(e._InstID)).every((e) => e.Enable === '0'), { tries: 6, every: 1500 });
    return {
      label: `Appareil débloqué : ${on[0].Name || mac} (${mac})`,
      sent: { ok: true }, verified,
      undo: { type: 'pcRestore', params: { id: on[0]._InstID, fields: { ...on[0] } } },
    };
  }

  // Annulation : remet une fiche dans l'état exact d'avant.
  async _pcRestore({ id, fields }) {
    const cur = (await this._pcList()).find((e) => e._InstID === id);
    if (!cur) throw new Error('Cette règle n\'existe plus sur la box.');
    if (String(fields?.ChildId).toLowerCase() !== cur.ChildId.toLowerCase()) throw new Error('La règle a changé entre-temps, annulation impossible.');
    const keep = ['Enable', 'Week', 'Name', 'StartHour', 'StartMin', 'EndHour', 'EndMin', 'FilterMode', 'URLCnt', ...Array.from({ length: 10 }, (_, i) => `URL${i}`)];
    const target = { ...cur, ...Object.fromEntries(keep.filter((k) => k in fields).map((k) => [k, String(fields[k])])) };
    if (!['0', '1'].includes(target.Enable) || !['NotAllowed', 'BlackList', 'WhiteList'].includes(target.FilterMode)) throw new Error('Règle à restaurer invalide');
    await this.router.post('parentCtrl', 'firewall_parentctrl_lua.lua', BoxActions._pcFields(target));
    const verified = await this._verify(async () => (await this._pcList()).find((e) => e._InstID === id)?.Enable === target.Enable, { tries: 6, every: 1500 });
    return {
      label: `Règle « ${cur.Name} » ${target.Enable === '1' ? 'réactivée' : 'désactivée'} (${cur.ChildId})`,
      sent: { ok: true }, verified,
      undo: { type: 'pcRestore', params: { id, fields: { ...cur } } },
    };
  }

  // Annulation d'un blocage créé ici : supprime la fiche, seulement si ce tableau de bord l'a créée.
  async _pcDelete({ id, mac }) {
    if (!this.history.some((h) => h.createdId === id)) throw new Error("Seules les règles créées par ce tableau de bord peuvent être supprimées ici.");
    const cur = (await this._pcList()).find((e) => e._InstID === id);
    if (!cur) return { label: 'Règle déjà supprimée', sent: { ok: true }, verified: true, undo: null };
    if (cur.ChildId.toLowerCase() !== String(mac).toLowerCase()) throw new Error('La règle a changé entre-temps, suppression annulée.');
    await this.router.post('parentCtrl', 'firewall_parentctrl_lua.lua', BoxActions._pcFields(cur, 'Delete'));
    const verified = await this._verify(async () => !(await this._pcList()).some((e) => e._InstID === id), { tries: 6, every: 1500 });
    return { label: `Blocage retiré : ${cur.Name} (${cur.ChildId})`, sent: { ok: true }, verified, undo: { type: 'block', params: { mac: cur.ChildId, name: cur.Name } } };
  }

  // ---------- Filtre de sites ----------
  async _urlList() {
    const d = await this.router.get('filterCriteria', 'firewall_urlfilter_m.lua', { ttl: 0 });
    return (d.OBJ_FWURL_ID || []).map(urlEntry);
  }

  async _urlAdd({ name, url }) {
    url = String(url || '').trim();
    if (!/^[^\s"'<>]{1,128}$/.test(url) || !/[a-z0-9-]\.[a-z0-9-]/i.test(url)) throw new Error('Adresse invalide (ex. tiktok.com)');
    // La box refuse les noms de plus de 10 caractères pour ce filtre (sans message d'erreur).
    name = (String(name || '').normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim()
      || url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/:].*$/, '')).slice(0, 10).trim();
    const list = await this._urlList();
    if (list.some((e) => e.url.toLowerCase() === url.toLowerCase())) throw new Error('Cette adresse est déjà dans la liste.');
    await this.router.post('filterCriteria', 'firewall_urlfilter_m.lua', [
      ['IF_ACTION', 'Apply'], ['OBJ_FWURL_ID._OBJ_InstID', '-1'], ['OBJ_FWURL_ID.Name', name], ['OBJ_FWURL_ID.Url', url],
    ]);
    let createdId = null;
    const verified = await this._verify(async () => {
      createdId = (await this._urlList()).find((e) => e.url === url)?.id || null;
      return !!createdId;
    }, { tries: 6, every: 1500 });
    return {
      label: `Site ajouté au filtre : ${url}`, sent: { ok: true }, verified, createdId,
      undo: createdId ? { type: 'urlDelete', params: { id: createdId, url } } : null,
    };
  }

  async _urlDelete({ id, url }) {
    const cur = (await this._urlList()).find((e) => e.id === id);
    if (!cur) throw new Error('Cette adresse n\'est plus dans la liste.');
    if (url && cur.url !== url) throw new Error('La liste a changé entre-temps, suppression annulée.');
    await this.router.post('filterCriteria', 'firewall_urlfilter_m.lua', [
      ['IF_ACTION', 'Delete'], ['OBJ_FWURL_ID._OBJ_InstID', cur.id], ['OBJ_FWURL_ID.Name', cur.name], ['OBJ_FWURL_ID.Url', cur.url],
    ]);
    const verified = await this._verify(async () => !(await this._urlList()).some((e) => e.id === id), { tries: 6, every: 1500 });
    return {
      label: `Site retiré du filtre : ${cur.url}`, sent: { ok: true }, verified,
      undo: { type: 'urlAdd', params: { name: cur.name, url: cur.url } },
    };
  }

  // ---------- Association des ports (port binding) ----------
  async _bindings() {
    const b = await this.router.get('portBinding', 'portbinding_lua.lua', { ttl: 0 });
    const w = await this.router.get('ethWanStatus', 'wan_internetstatus_lua.lua', { ttl: 0, extra: '&TypeUplink=2&pageType=1' });
    return describeBinding(b, w.ID_WAN_COMFIG || []);
  }

  // Fixe la liste des ports rattachés à une connexion. Ex. { wan: 'DEV.BRIDGING.BR1.BRPORT15', lans: [] }
  // retire tous les ports de la connexion TV : ils retrouvent internet comme LAN2 et LAN3.
  async _portBind({ wan, lans }) {
    if (!Array.isArray(lans)) throw new Error('Liste de ports attendue');
    const list = await this._bindings();
    const b = list.find((x) => x.wan === wan);
    if (!b) throw new Error('Connexion inconnue');
    const byName = Object.fromEntries(Object.entries(b.allLans).map(([id, n]) => [n, id]));
    const ids = lans.map((n) => byName[n] || (b.allLans[n] ? n : null));
    if (ids.some((x) => !x)) throw new Error('Port inconnu');
    const added = ids.filter((id) => !b.lanIds.includes(id)).map((id) => b.allLans[id]);
    // Ne jamais couper internet au répéteur ni à ce Mac en rattachant leur port à une connexion sans internet.
    if (added.length && !b.internet) {
      const box = this.getBox();
      const me = box?.clients.find((c) => c.ip && this.getMyIPs().includes(c.ip));
      const repPorts = new Set();
      // Le répéteur est vu par la box sur le port où il est branché (liste LAN).
      for (const c of box?.clients || []) if (c.via === 'repeater' && c.port) repPorts.add(c.port);
      for (const a of box?.mesh.agents || []) if (a.port) repPorts.add(a.port);
      const danger = added.filter((n) => repPorts.has(n) || (me?.port && me.port === n));
      if (danger.length) throw new Error(`Refusé : ${danger.join(', ')} relie le répéteur ou ce Mac, qui perdraient internet.`);
    }
    const before = [...b.lans];
    await this.router.post('portBinding', 'portbinding_lua.lua', [
      ['IF_ACTION', 'Apply'], ['WANViewName', b.wan], ['LANViewName', ids.map((id) => `${id},`).join('')],
    ]);
    const want = new Set(ids);
    const verified = await this._verify(async () => {
      const now = (await this._bindings()).find((x) => x.wan === wan);
      return now && now.lanIds.length === want.size && now.lanIds.every((id) => want.has(id));
    }, { tries: 10, every: 2000 });
    const removed = before.filter((n) => !lans.includes(n));
    const label = removed.length && !added.length
      ? `${removed.join(' et ')} ${removed.length > 1 ? 'retirés' : 'retiré'} de « ${b.name} » : internet comme LAN2/LAN3`
      : added.length && !removed.length
        ? `${added.join(' et ')} ${added.length > 1 ? 'réservés' : 'réservé'} à « ${b.name} »${b.internet ? '' : ' (pas d\'internet sur ce port)'}`
        : `Ports de « ${b.name} » : ${before.join(', ') || 'aucun'} → ${lans.join(', ') || 'aucun'}`;
    return { label, sent: { ok: true }, verified, undo: { type: 'portBind', params: { wan, lans: before } } };
  }

  async _reboot() {
    const sent = await this.router.post('rebootAndReset', 'devmgr_restartmgr_lua.lua',
      [['IF_ACTION', 'Restart'], ['Btn_restart', '']], { tolerateNoAnswer: true, timeout: 15_000 });
    this.router.loggedIn = false;
    return { label: 'Redémarrage de la box demandé', sent, verified: null, undo: null };
  }

  // ---------- Exécution ----------
  async run(type, params = {}, { undoOf = null } = {}) {
    const fn = {
      channel: this._channel, security: this._security, ssidEnable: this._ssidEnable, reboot: this._reboot,
      block: this._block, unblock: this._unblock, pcRestore: this._pcRestore, pcDelete: this._pcDelete,
      urlAdd: this._urlAdd, urlDelete: this._urlDelete, portBind: this._portBind,
    }[type];
    if (!fn) throw new Error(`Action inconnue : ${type}`);
    if (this.busy) throw new Error('Une autre modification est en cours, patientez.');
    this.busy = type;
    try {
      const res = await fn.call(this, params);
      const entry = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: Date.now(),
        type,
        params,
        label: res.label,
        verified: res.verified,
        noAnswer: !!res.sent?.noAnswer,
        createdId: res.createdId || null,
        undo: res.undo,
        undoOf,
        undone: false,
      };
      this.history.push(entry);
      this._save();
      return entry;
    } finally {
      this.busy = null;
    }
  }

  async undo(id) {
    const entry = this.history.find((e) => e.id === id);
    if (!entry) throw new Error('Modification introuvable');
    if (!entry.undo) throw new Error('Cette action ne peut pas être annulée');
    if (entry.undone) throw new Error('Déjà annulée');
    const res = await this.run(entry.undo.type, entry.undo.params, { undoOf: id });
    entry.undone = true;
    this._save();
    return res;
  }

  recent(n = 10) {
    return this.history.slice(-n).reverse();
  }
}
