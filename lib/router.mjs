// Client pour l'interface web des box ZTE F680 (Livebox Fibre Orange).
// - une seule session, réutilisée (évite de se reconnecter à chaque requête)
// - connexion TLS gardée ouverte (le routeur met ~0,3 s par poignée de main TLS)
// - requêtes envoyées une par une : le routeur n'autorise la lecture des données
//   que pour la dernière page ("vue") ouverte
// - cache par point de données pour ne pas surcharger le processeur du routeur
import https from 'node:https';
import crypto from 'node:crypto';

const LOGIN_BACKOFF_MS = 60_000;

// Clé publique de la box (publiée dans sa page d'accueil) servant à signer les modifications.
const BOX_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAwlo/vZBnSJ2MyJ0dbNcw
DvzPqBN+O/BPvLX93GIJVSZmquJHD9X6Xn6VYeM9mRKzjEbXPlv73Dj/gjjtNj9j
Tq2QVyW2Sd4ZkY9e3h1ALCCCfkbjnmSqedyrcvXriTeW+J65jhBje6lTJbafmC5q
bGiItjt0OeOkT+Vb4S7hYPSWIjeYYBh+7Y/fg25Rt2a+RgC8dahvJ3ttB1LHXADr
oCm6q7G+lpbRAlpC8jjc0rZdS0c6HcBoYgzW8vxjj2fTuFy3CZZTrpPyTv/C8K6B
hjTnjRe6ocgFVyQ0RIYfx2hxSJcuauR57OzfMzlgFQv3RAXguDZtuVUFLO2sAiwL
ELph3Acfy9Eh58SHcswZvsOSXY0JNb0XeRM9gxpntLRfM6TB7f9hYtYTDw5oKdyN
BY+nnEa/IpBUjndGDrSs3Z4BxRbYcJEwkKQZkvw/5TpQYbkD6sTRVSlZPaXSjeCl
0hsLCttqwJqRZcjbWXrINBYFw8PYE14Xr9BCyPgqocdQh7FgvasVgG6u5mLR1PBZ
o4EFF/LdY0yvMG5rl9egBk1XD/UMayhRtmSQEUzYt3eEWLBbqJB6MbVJ2ygcv5EL
ReDY0SWXw1PIEbHeP51A/MyB6kwSgZwdoQW3JiaPnGHMaE0NqfAYPNiGJLMsmvT/
rNUI/8iSCW+WvSzx9tByUxsCAwEAAQ==
-----END PUBLIC KEY-----`;

export class ZteClient {
  constructor({ host, user, pass }) {
    this.host = host;
    this.user = user;
    this.pass = pass;
    this.agent = new https.Agent({ keepAlive: true, maxSockets: 1, rejectUnauthorized: false });
    this.cookies = {};
    this.sessToken = '';
    this.loggedIn = false;
    this.currentView = null;
    this.queue = Promise.resolve();
    this.cache = new Map();
    this.lastLoginError = null;
    this.lastLoginAttempt = 0;
    this.stats = { requests: 0, logins: 0, lastMs: 0 };
  }

  _raw(path, { method = 'GET', body, timeout = 15_000, headers: extra = {} } = {}) {
    return new Promise((resolve, reject) => {
      const headers = {
        Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '),
        'X-Requested-With': 'XMLHttpRequest',
        Referer: `https://${this.host}/`,
        ...extra,
      };
      if (body) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        headers['Content-Length'] = Buffer.byteLength(body);
      }
      const t0 = Date.now();
      const r = https.request({ host: this.host, path, method, agent: this.agent, headers, timeout }, (res) => {
        for (const c of res.headers['set-cookie'] || []) {
          const [kv] = c.split(';');
          const i = kv.indexOf('=');
          this.cookies[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
        }
        let d = '';
        res.setEncoding('utf8');
        res.on('data', (x) => (d += x));
        res.on('end', () => {
          this.stats.requests++;
          this.stats.lastMs = Date.now() - t0;
          resolve({ status: res.statusCode, body: d });
        });
      });
      r.on('timeout', () => r.destroy(new Error('Le routeur ne répond pas (délai dépassé)')));
      r.on('error', reject);
      if (body) r.write(body);
      r.end();
    });
  }

  _enqueue(fn) {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  async _login() {
    const since = Date.now() - this.lastLoginAttempt;
    if (this.lastLoginError && since < LOGIN_BACKOFF_MS) {
      throw new Error(this.lastLoginError);
    }
    this.lastLoginAttempt = Date.now();
    this.cookies = {};
    this.currentView = null;
    this.loggedIn = false;
    await this._raw('/');
    const entry = JSON.parse((await this._raw('/?_type=loginData&_tag=login_entry')).body);
    if (entry.lockingTime > 0) {
      this.lastLoginError = `Connexion bloquée par le routeur pendant ${entry.lockingTime} s (trop d'essais)`;
      throw new Error(this.lastLoginError);
    }
    const tokRes = await this._raw('/?_type=loginData&_tag=login_token');
    const tok = tokRes.body.replace(/<[^>]+>/g, '').trim();
    const pw = crypto.createHash('sha256').update(this.pass + tok).digest('hex');
    const body = new URLSearchParams({
      action: 'login',
      Password: pw,
      Username: this.user,
      _sessionTOKEN: entry.sess_token,
    }).toString();
    const res = JSON.parse((await this._raw('/?_type=loginData&_tag=login_entry', { method: 'POST', body })).body);
    if (!res.login_need_refresh) {
      const msg = res.loginErrMsg || res.promptMsg || 'identifiants refusés';
      this.lastLoginError = `Connexion au routeur refusée : ${msg}`;
      throw new Error(this.lastLoginError);
    }
    this.sessToken = res.sess_token || '';
    // La box peut répondre « OK » sans ouvrir de vraie session (connexions trop rapprochées,
    // autre session active). La page d'accueil connectée contient le menu complet.
    const main = await this._raw('/');
    if (!/var menuTreeJSON = .*"children"/.test(main.body)) {
      this.lastLoginError = "La box n'a pas ouvert de session (une autre session est peut-être active). Nouvel essai dans 1 minute.";
      throw new Error(this.lastLoginError);
    }
    this.loggedIn = true;
    this.lastLoginError = null;
    this.stats.logins++;
  }

  static _sessionLost(body) {
    return body.includes('SessionTimeout') || body.includes('Frm_Username') || body.includes('login_token');
  }

  async _openView(view) {
    const r = await this._raw(`/?_type=menuView&_tag=${view}&Menu3Location=0&_=${Date.now()}`);
    if (ZteClient._sessionLost(r.body)) throw new SessionLost();
    this.currentView = view;
    // Chaque page contient le jeton à joindre aux modifications (écrit en \xNN).
    const m = r.body.match(/_sessionTmpToken\s*=\s*"([^"]*)"/);
    if (m) this.viewToken = m[1].replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }

  // Envoie une modification, comme le bouton « Apply » de l'interface officielle.
  // `fields` : liste ordonnée [nom, valeur] commençant par IF_ACTION.
  // Le corps est signé : en-tête Check = RSA(clé publique de la box, sha256 du corps).
  post(view, tag, fields, { timeout = 30_000, tolerateNoAnswer = false } = {}) {
    return this._enqueue(async () => {
      const attempt = async () => {
        if (!this.loggedIn) await this._login();
        await this._openView(view);
        if (!this.viewToken) throw new Error('Jeton de modification introuvable dans la page de la box');
        let body = fields.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
        body += `&_sessionTOKEN=${this.viewToken}`;
        const digest = crypto.createHash('sha256').update(body).digest('hex');
        const check = crypto.publicEncrypt({ key: BOX_PUBLIC_KEY, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(digest)).toString('base64');
        let r;
        try {
          r = await this._raw(`/?_type=menuData&_tag=${tag}`, { method: 'POST', body, timeout, headers: { Check: check } });
        } catch (e) {
          if (tolerateNoAnswer) return { noAnswer: true };
          throw e;
        }
        // La page vient de s'ouvrir avec cette session : un « SessionTimeout » ici veut dire que
        // la box a rejeté le contenu (valeur trop longue, format refusé), pas que la session a expiré.
        if (ZteClient._sessionLost(r.body)) {
          this.loggedIn = false;
          throw new Error('La box a rejeté la modification (valeur refusée : trop longue ou format non accepté)');
        }
        // On ne garde que le code de retour : la réponse peut contenir des mots de passe WiFi.
        const pick = (t) => r.body.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1];
        const status = pick('IF_ERRORSTR');
        if (status !== 'SUCC') {
          const detail = [status, pick('IF_ERRORPARAM'), pick('IF_ERRORTYPE')].filter((x) => x && x !== 'SUCC').join(' / ');
          throw new Error(`La box a refusé la modification${detail ? ` (${detail})` : ` (HTTP ${r.status})`}`);
        }
        return { ok: true };
      };
      let res;
      try {
        res = await attempt();
      } catch (e) {
        if (!(e instanceof SessionLost)) throw e;
        this.loggedIn = false;
        res = await attempt();
      }
      this.cache.clear();
      this.currentView = null;
      return res;
    });
  }

  async _fetch(view, tag, extra) {
    if (!this.loggedIn) await this._login();
    if (this.currentView !== view) await this._openView(view);
    const r = await this._raw(`/?_type=menuData&_tag=${tag}${extra}&_=${Date.now()}`);
    if (ZteClient._sessionLost(r.body)) throw new SessionLost();
    if (r.status !== 200 || r.body.startsWith('<html')) throw new Error(`Réponse inattendue du routeur pour ${tag} (HTTP ${r.status})`);
    return r.body;
  }

  // Lit un point de données du routeur (avec cache `ttl` en secondes).
  get(view, tag, { ttl = 15, extra = '' } = {}) {
    const key = tag + extra;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < ttl * 1000) return Promise.resolve(hit.value);
    return this._enqueue(async () => {
      const again = this.cache.get(key);
      if (again && Date.now() - again.at < ttl * 1000) return again.value;
      let body;
      try {
        body = await this._fetch(view, tag, extra);
      } catch (e) {
        if (!(e instanceof SessionLost)) throw e;
        this.loggedIn = false;
        body = await this._fetch(view, tag, extra);
      }
      const value = body.trimStart().startsWith('{') ? JSON.parse(body) : parseZteXml(body);
      this.cache.set(key, { at: Date.now(), value });
      return value;
    });
  }

  async logout() {
    if (!this.loggedIn) return;
    try {
      const body = new URLSearchParams({ IF_LogOff: '1', _sessionTOKEN: this.sessToken }).toString();
      await this._raw('/?_type=loginData&_tag=logout_entry', { method: 'POST', body, timeout: 3000 });
    } catch {}
    this.loggedIn = false;
  }
}

class SessionLost extends Error {
  constructor() {
    super('La box a refusé la session (déconnectée ou requête rejetée)');
  }
}

const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Transforme le XML ZTE (<OBJ_X><Instance><ParaName/><ParaValue/>...</Instance></OBJ_X>)
// en { OBJ_X: [ {nom: valeur, ...}, ... ] }
export function parseZteXml(xml) {
  const out = {};
  const objRe = /<([A-Z][A-Za-z0-9_]*)>(\s*<Instance>[\s\S]*?)<\/\1>/g;
  let m;
  while ((m = objRe.exec(xml))) {
    const list = [];
    const instRe = /<Instance>([\s\S]*?)<\/Instance>/g;
    let i;
    while ((i = instRe.exec(m[2]))) {
      const o = {};
      const pRe = /<ParaName>([\s\S]*?)<\/ParaName>\s*<ParaValue>([\s\S]*?)<\/ParaValue>/g;
      let p;
      while ((p = pRe.exec(i[1]))) o[p[1]] = decode(p[2]);
      list.push(o);
    }
    out[m[1]] = list;
  }
  return out;
}
