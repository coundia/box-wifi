// Box WiFi : tableau de bord local pour box ZTE F680 (Livebox Fibre).
// Lancement : npm start   (puis ouvrir http://localhost:8686)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { ZteClient } from './lib/router.mjs';
import { readBox } from './lib/box.mjs';
import { Pinger, localIPv4s, wifiScan, speedTest } from './lib/local.mjs';
import { diagnose, bestChannel24 } from './lib/diagnose.mjs';
import { BoxActions } from './lib/actions.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const HOST = process.env.ROUTER_HOST || '192.168.1.1';
const USER = process.env.ROUTER_USER || 'user';
const PASS = process.env.ROUTER_PASS;
const PORT = Number(process.env.PORT || 8686);

if (!PASS) {
  console.error('ROUTER_PASS manquant. Copiez .env.example en .env et mettez-y le mot de passe de la box.');
  process.exit(1);
}

const router = new ZteClient({ host: HOST, user: USER, pass: PASS });
const pinger = new Pinger({ box: HOST, internet: '1.1.1.1' });
pinger.start();

let lastScan = null;
const refreshScan = () => wifiScan().then((s) => { if (s) lastScan = s; }).catch(() => {});
refreshScan();
setInterval(refreshScan, 60_000).unref();

let lastSpeed = null;
const speedHistory = []; // derniers tests (en mémoire, 10 au plus)

// Lecture de la box en arrière-plan : la page reçoit toujours la dernière lecture
// tout de suite, au lieu d'attendre le routeur (lent) à chaque fois.
let latest = null;
let refreshing = null;
let lastViewerAt = 0;

function refresh() {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const t0 = Date.now();
    let box = null;
    let error = null;
    try {
      box = await readBox(router);
      if (box.errors.length && !box.device && !box.clients.length) error = box.errors[0];
    } catch (e) {
      error = e.message;
    }
    const usable = box && (box.device || box.clients.length);
    latest = { at: Date.now(), tookMs: Date.now() - t0, box: usable ? box : (latest?.box ?? null), error };
  })().finally(() => (refreshing = null));
  return refreshing;
}

const actions = new BoxActions(router, {
  historyFile: path.join(ROOT, 'historique.json'),
  getBox: () => latest?.box,
  getMyIPs: localIPv4s,
});

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) return reject(new Error('JSON attendu'));
    let d = '';
    req.on('data', (c) => {
      d += c;
      if (d.length > 10_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(d || '{}'));
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
  });
}

// Tant qu'une page est ouverte (dernière visite < 1 min), on relit la box toutes les 10 s.
setInterval(() => {
  if (Date.now() - lastViewerAt < 60_000) refresh();
}, 10_000).unref();
refresh();

async function state(force = false) {
  lastViewerAt = Date.now();
  if (!latest || force) await refresh();
  else if (Date.now() - latest.at > 10_000) refresh();
  const ping = pinger.summary();
  const myIPs = localIPv4s();
  const box = latest.box;
  const findings = box ? diagnose({ box, ping, scan: lastScan, myIPs }) : [];
  const r24 = box?.radios.find((r) => r.band === '2.4');
  const advice = { channel24: r24 ? bestChannel24(lastScan, r24.channel).channel : null };
  return {
    advice,
    at: latest.at,
    tookMs: latest.tookMs,
    refreshing: !!refreshing,
    router: { host: HOST, error: latest.error || router.lastLoginError, requests: router.stats.requests, logins: router.stats.logins },
    box,
    ping,
    scan: lastScan,
    myIPs,
    findings,
    speed: lastSpeed,
    speedHistory,
    history: actions.recent(),
    busy: actions.busy,
  };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(ROOT, 'public', rel);
  if (!file.startsWith(path.join(ROOT, 'public') + path.sep)) return sendJson(res, 403, { error: 'interdit' });
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'introuvable' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    // Le serveur n'écoute que sur 127.0.0.1 ; on refuse aussi les requêtes venues d'autres sites.
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return sendJson(res, 403, { error: 'origine refusée' });

    if (req.url.startsWith('/api/state')) {
      const force = new URL(req.url, 'http://x').searchParams.has('force');
      if (force) router.cache.clear();
      return sendJson(res, 200, await state(force));
    }
    if (req.url.startsWith('/api/ping')) return sendJson(res, 200, pinger.summary());
    if ((req.url === '/api/action' || req.url === '/api/undo') && req.method === 'POST') {
      try {
        const body = await readJson(req);
        const entry = req.url === '/api/undo' ? await actions.undo(String(body.id || '')) : await actions.run(String(body.type || ''), body.params || {});
        refresh();
        return sendJson(res, 200, { ok: true, entry });
      } catch (e) {
        return sendJson(res, 400, { ok: false, error: e.message });
      }
    }
    if (req.url.startsWith('/api/speedtest') && req.method === 'POST') {
      lastSpeed = await speedTest();
      speedHistory.unshift(lastSpeed);
      speedHistory.length = Math.min(speedHistory.length, 10);
      return sendJson(res, 200, lastSpeed);
    }
    if (req.url.startsWith('/api/')) return sendJson(res, 404, { error: 'inconnu' });
    return serveStatic(req, res);
  } catch (e) {
    return sendJson(res, 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Box WiFi : ${url}  (box ${HOST}, utilisateur ${USER})`);
  if (process.argv.includes('--open') && process.platform === 'darwin') execFile('open', [url]);
});

async function shutdown() {
  pinger.stop();
  await router.logout();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
