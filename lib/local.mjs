// Mesures faites depuis cet ordinateur : ping, scan WiFi (macOS), test de débit.
import { execFile } from 'node:child_process';
import os from 'node:os';

const run = (cmd, args, timeout) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : stdout));
  });

// ---------- Ping continu ----------
export class Pinger {
  constructor(targets, { every = 3000, keep = 100 } = {}) {
    this.targets = targets;
    this.samples = Object.fromEntries(Object.keys(targets).map((k) => [k, []]));
    this.every = every;
    this.keep = keep;
  }
  start() {
    const tick = () => Object.entries(this.targets).forEach(([k, host]) => this._one(k, host));
    tick();
    this.timer = setInterval(tick, this.every);
    this.timer.unref();
  }
  stop() {
    clearInterval(this.timer);
  }
  async _one(key, host) {
    const args = process.platform === 'darwin' ? ['-c', '1', '-t', '2', host] : ['-c', '1', '-W', '2', host];
    const out = await run('ping', args, 4000);
    const m = out && out.match(/time[=<]([\d.]+)\s*ms/);
    const list = this.samples[key];
    list.push({ t: Date.now(), ms: m ? Number(m[1]) : null });
    if (list.length > this.keep) list.shift();
  }
  summary() {
    const out = {};
    for (const [k, list] of Object.entries(this.samples)) {
      const ok = list.filter((s) => s.ms !== null).map((s) => s.ms);
      const sorted = [...ok].sort((a, b) => a - b);
      const avg = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
      let jitter = null;
      if (ok.length > 1) {
        let d = 0;
        for (let i = 1; i < ok.length; i++) d += Math.abs(ok[i] - ok[i - 1]);
        jitter = d / (ok.length - 1);
      }
      out[k] = {
        host: this.targets[k],
        count: list.length,
        loss: list.length ? (list.length - ok.length) / list.length : 0,
        avg,
        min: sorted[0] ?? null,
        max: sorted.at(-1) ?? null,
        p90: sorted.length ? sorted[Math.floor(sorted.length * 0.9)] : null,
        jitter,
        last: list.at(-1)?.ms ?? null,
        series: list.slice(-40).map((s) => s.ms),
      };
    }
    return out;
  }
}

// ---------- Adresses IP de cet ordinateur ----------
export function localIPv4s() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

// ---------- Scan WiFi (macOS uniquement) ----------
let scanCache = { at: 0, value: null, pending: null };
const parseChannel = (s) => {
  const m = String(s || '').match(/(\d+)\s*\((\d+)GHz,\s*(\d+)MHz\)/);
  return m ? { channel: +m[1], band: m[2] === '2' ? '2.4' : m[2], width: +m[3] } : null;
};
const parseSignal = (s) => {
  const m = String(s || '').match(/(-?\d+)\s*dBm\s*\/\s*(-?\d+)\s*dBm/);
  return m ? { signal: +m[1], noise: +m[2] } : {};
};

export function wifiScan() {
  if (process.platform !== 'darwin') return Promise.resolve(null);
  if (Date.now() - scanCache.at < 60_000) return Promise.resolve(scanCache.value);
  if (scanCache.pending) return scanCache.pending;
  scanCache.pending = (async () => {
    const out = await run('system_profiler', ['SPAirPortDataType', '-json'], 30_000);
    let value = null;
    try {
      const ifaces = JSON.parse(out).SPAirPortDataType[0].spairport_airport_interfaces;
      const wifi = ifaces.find((i) => i.spairport_current_network_information?.spairport_network_channel) || ifaces[0];
      const cur = wifi.spairport_current_network_information || {};
      const chan = parseChannel(cur.spairport_network_channel);
      value = {
        current: chan && {
          ...chan,
          ...parseSignal(cur.spairport_signal_noise),
          phymode: cur.spairport_network_phymode,
          rate: cur.spairport_network_rate,
          mcs: cur.spairport_network_mcs,
          security: String(cur.spairport_security_mode || '').replace(/^s?pairport_security_mode_/, ''),
        },
        others: (wifi.spairport_airport_other_local_wireless_networks || [])
          .map((n) => ({ ...parseChannel(n.spairport_network_channel), ...parseSignal(n.spairport_signal_noise) }))
          .filter((n) => n.channel),
      };
    } catch {
      value = null;
    }
    scanCache = { at: Date.now(), value, pending: null };
    return value;
  })();
  return scanCache.pending;
}

// ---------- Test de débit (serveurs Cloudflare) ----------
let speedRunning = null;
export function speedTest() {
  if (speedRunning) return speedRunning;
  speedRunning = (async () => {
    const result = { at: Date.now() };
    try {
      // Téléchargement : on lit un flux pendant ~8 s maximum
      const t0 = performance.now();
      const res = await fetch('https://speed.cloudflare.com/__down?bytes=50000000', { signal: AbortSignal.timeout(30_000) });
      const reader = res.body.getReader();
      let bytes = 0;
      let tStart = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (tStart === null) tStart = performance.now();
        bytes += value.length;
        if (performance.now() - tStart > 8000) {
          await reader.cancel();
          break;
        }
      }
      const secs = (performance.now() - (tStart ?? t0)) / 1000;
      result.downloadMbps = (bytes * 8) / secs / 1e6;
      result.downloadBytes = bytes;
    } catch (e) {
      result.error = `Téléchargement : ${e.message}`;
    }
    try {
      const size = 8_000_000;
      const body = new Uint8Array(size);
      const t0 = performance.now();
      await fetch('https://speed.cloudflare.com/__up', { method: 'POST', body, signal: AbortSignal.timeout(40_000) }).then((r) => r.arrayBuffer());
      result.uploadMbps = (size * 8) / ((performance.now() - t0) / 1000) / 1e6;
    } catch (e) {
      result.error = [result.error, `Envoi : ${e.message}`].filter(Boolean).join(' · ');
    }
    return result;
  })().finally(() => {
    setTimeout(() => (speedRunning = null), 0);
  });
  return speedRunning;
}
