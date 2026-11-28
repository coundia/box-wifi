const $ = (s, root = document) => root.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d }));
const fmtDur = (s) => {
  if (s == null) return '—';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} j ${h} h`;
  if (h) return `${h} h ${String(m).padStart(2, '0')}`;
  if (m) return `${m} min`;
  return `${Math.max(0, Math.round(s))} s`;
};
const ago = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 5) return "à l'instant";
  if (s < 60) return `il y a ${s} s`;
  return `il y a ${fmtDur(s)}`;
};
const bandLabel = (b) => (b === '2.4' ? '2,4 GHz' : b === '5' ? '5 GHz' : 'Câble');
const bandClass = (b) => (b === '2.4' ? 'b24' : b === '5' ? 'b5' : 'cable');
const LEVEL = { bad: 'Critique', warn: 'À corriger', info: 'Conseil', ok: 'OK' };

let state = null;
let filter = 'all';
let loading = false;
let chanChoice = null; // canal choisi dans le sélecteur mais pas encore appliqué

// --- Navigation (barre latérale) : une page par adresse #/…
const PAGES = {
  overview: ['Vue d\'ensemble', 'État de la box, de la fibre et du WiFi en un coup d\'œil.'],
  diagnostic: ['Diagnostic', 'Ce qui ralentit votre réseau, du plus grave au moins grave, avec la façon de corriger.'],
  wifi: ['WiFi', 'Radios 2,4 et 5 GHz, réseaux diffusés et canaux voisins.'],
  appareils: ['Appareils', 'Tout ce qui est connecté à la box et au répéteur.'],
  box: ['Box et répéteur', 'Réseau maillé, ports Ethernet et informations de la box.'],
  blocages: ['Blocages', 'Couper internet à un appareil, et retrouver les blocages enregistrés.'],
  sites: ['Filtre de sites', 'Sites interdits (ou autorisés) pour tout le réseau.'],
  mesures: ['Mesures', 'Débit internet et temps de réponse mesurés depuis ce Mac.'],
  historique: ['Historique', 'Modifications faites depuis ce tableau de bord, avec annulation.'],
};
const pageFromHash = () => {
  const p = location.hash.replace(/^#\/?/, '').split('?')[0];
  return PAGES[p] ? p : 'overview';
};
function showPage() {
  const page = pageFromHash();
  document.querySelectorAll('.page').forEach((el) => (el.hidden = el.dataset.page !== page));
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
  $('#pageTitle').textContent = PAGES[page][0];
  $('#pageSub').textContent = PAGES[page][1];
  document.title = `${PAGES[page][0]} · Box WiFi`;
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showPage);
showPage();

async function load(force = false) {
  if (loading) return;
  loading = true;
  setLive('busy', 'lecture…');
  try {
    const r = await fetch(`/api/state${force ? '?force=1' : ''}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    state = await r.json();
    render();
  } catch (e) {
    showBanner(`Le tableau de bord ne répond pas (${e.message}). Le serveur local est-il lancé ?`);
    setLive('err', 'hors ligne');
  } finally {
    loading = false;
  }
}

function setLive(kind, text) {
  const el = $('#live');
  el.className = `live ${kind}`;
  $('#updated').textContent = text;
}

function showBanner(msg) {
  const b = $('#banner');
  b.hidden = !msg;
  b.textContent = msg || '';
}

function render() {
  const s = state;
  const box = s.box;
  showBanner(s.router.error ? `Lecture de la box impossible : ${s.router.error}` : '');
  setLive(s.router.error ? 'err' : 'ok', `Mis à jour ${ago(s.at)}`);
  $('#officialLink').href = `https://${s.router.host}/`;
  if (box?.device) $('#model').textContent = `${box.device.model.replace(/^ZTEG/, 'ZTE ')} · ${s.router.host}`;
  renderVerdict(s);
  renderKpis(s);
  renderFindings(s.findings);
  renderTopFindings(s.findings);
  renderHistory(s.history);
  renderMeasures(s);
  renderNavBadges(s);
  if (box) {
    renderRadios(box);
    renderChanMap(s);
    renderMesh(box);
    renderClients(s);
    renderBlockPicker(s);
    renderSites(box);
  }
  $('#footer').textContent =
    `Box ${s.router.host} lue en ${nf(s.tookMs / 1000, 1)} s · ${s.router.requests} requêtes envoyées à la box depuis le lancement. ` +
    'Le mot de passe reste dans le fichier .env de cet ordinateur ; seul le test de débit contacte un serveur extérieur (Cloudflare).';
}

function renderVerdict(s) {
  const el = $('#verdict');
  el.classList.remove('skeleton', 'bad', 'warn', 'ok');
  const issues = s.findings.filter((f) => f.level === 'bad' || f.level === 'warn');
  if (!s.box) {
    $('#verdictTitle').textContent = 'Box injoignable';
    $('#verdictText').textContent = s.router.error || 'Aucune donnée lue pour le moment.';
    el.classList.add('bad');
    return;
  }
  if (!issues.length) {
    el.classList.add('ok');
    $('#verdictTitle').textContent = 'Votre réseau est en bonne forme';
    $('#verdictText').textContent = 'Aucun problème détecté sur la box, le WiFi ou la fibre.';
    return;
  }
  el.classList.add(issues.some((f) => f.level === 'bad') ? 'bad' : 'warn');
  const n = issues.length;
  $('#verdictTitle').textContent = `${n} point${n > 1 ? 's' : ''} ralenti${n > 1 ? 'ssent' : 't'} votre réseau`;
  $('#verdictText').innerHTML = `Le plus important : <strong>${esc(issues[0].title)}</strong>. Les corrections sont détaillées dans le <a class="textlink" href="#/diagnostic">diagnostic</a>.`;
}

function kpi(id, level) {
  const el = $(id);
  el.classList.remove('ok', 'warn', 'bad');
  if (level) el.classList.add(level);
  return el;
}

function spark(svg, series) {
  const vals = series.filter((v) => v != null);
  if (vals.length < 2) { svg.innerHTML = ''; return; }
  const max = Math.max(20, ...vals) * 1.1;
  const W = 200, H = 40, step = W / (series.length - 1);
  let d = '', area = '', started = false, firstX = 0, lastX = 0;
  series.forEach((v, i) => {
    if (v == null) return;
    const x = i * step, y = H - (v / max) * H;
    d += `${started ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    if (!started) firstX = x;
    lastX = x;
    started = true;
  });
  area = `${d}L${lastX.toFixed(1)},${H} L${firstX.toFixed(1)},${H} Z`;
  const ref = H - (5 / max) * H;
  svg.innerHTML = `<line class="ref" x1="0" x2="${W}" y1="${ref}" y2="${ref}"></line><path class="area" d="${area}"></path><path class="line" d="${d}"></path>`;
}

function renderKpis(s) {
  const box = s.box;
  // Internet
  const inet = box?.internet;
  const ki = kpi('#kInternet', inet ? (inet.connected ? 'ok' : 'bad') : null);
  $('.big', ki).textContent = inet ? (inet.connected ? 'Connecté' : 'Coupé') : '—';
  $('p', ki).textContent = inet ? `IP ${inet.ip} · depuis ${fmtDur(inet.uptime)}` : '';

  // Débit
  const sp = s.speed;
  const ks = kpi('#kSpeed', null);
  if (sp?.downloadMbps) {
    $('.big', ks).innerHTML = `${nf(sp.downloadMbps, 1)}<small>Mbit/s</small>`;
    $('p', ks).textContent = `Envoi ${nf(sp.uploadMbps, 1)} Mbit/s · ${ago(sp.at)}`;
  } else if (sp?.error) {
    $('p', ks).textContent = sp.error;
  } else {
    $('p', ks).textContent = 'Mesure le débit réel de ce Mac (≈ 15 s).';
  }

  // Latences
  const pb = s.ping.box, pn = s.ping.internet;
  const lb = !pb?.avg ? null : pb.loss > 0.05 ? 'bad' : pb.avg > 15 || pb.p90 > 30 ? 'warn' : 'ok';
  const kb = kpi('#kPingBox', lb);
  $('.big', kb).innerHTML = pb?.avg != null ? `${nf(pb.avg)}<small>ms</small>` : '—';
  $('p', kb).textContent = pb?.avg != null ? `max ${nf(pb.max)} ms · normal < 5 ms${pb.loss ? ` · pertes ${nf(pb.loss * 100)} %` : ''}` : 'mesure en cours…';
  spark($('svg', kb), pb?.series || []);

  const ln = !pn?.avg ? null : pn.loss > 0.05 ? 'bad' : pn.avg > 60 ? 'warn' : 'ok';
  const kn = kpi('#kPingNet', ln);
  $('.big', kn).innerHTML = pn?.avg != null ? `${nf(pn.avg)}<small>ms</small>` : '—';
  $('p', kn).textContent = pn?.avg != null ? `vers ${pn.host} · max ${nf(pn.max)} ms` : 'mesure en cours…';
  spark($('svg', kn), pn?.series || []);

  // Box
  const d = box?.device;
  const kbx = kpi('#kBox', null);
  if (d) {
    const meter = (label, v) => {
      const lvl = v >= 85 ? 'bad' : v >= 70 ? 'warn' : '';
      return `<div class="meter ${lvl}"><span>${label}</span><span class="bar"><i style="width:${Math.min(100, v ?? 0)}%"></i></span><b>${nf(v)} %</b></div>`;
    };
    $('.meters', kbx).innerHTML = meter('CPU', d.cpu) + meter('RAM', d.mem);
    $('p', kbx).textContent = `Allumée depuis ${fmtDur(d.uptime)}`;
  }

  // Appareils
  if (box) {
    const c = box.clients;
    const n24 = c.filter((x) => x.link === '2.4').length, n5 = c.filter((x) => x.link === '5').length, nc = c.filter((x) => x.link === 'cable').length;
    const kd = kpi('#kDevices', null);
    $('.big', kd).textContent = c.length;
    const pct = (n) => (c.length ? (n / c.length) * 100 : 0);
    $('.splitbar', kd).innerHTML =
      `<i style="width:${pct(n24)}%;background:var(--band24)" title="2,4 GHz"></i>` +
      `<i style="width:${pct(n5)}%;background:var(--band5)" title="5 GHz"></i>` +
      `<i style="width:${pct(nc)}%;background:var(--cable)" title="Câble"></i>`;
    const nb = c.filter((x) => x.blocked).length;
    $('p', kd).innerHTML = `<span style="color:var(--band24)">●</span> ${n24} en 2,4 GHz · <span style="color:var(--band5)">●</span> ${n5} en 5 GHz · <span style="color:var(--cable)">●</span> ${nc} câble` +
      (nb ? ` · <span style="color:var(--bad)">${nb} bloqué${nb > 1 ? 's' : ''}</span>` : '');
  }
}

function renderFindings(findings) {
  const issues = findings.filter((f) => f.level !== 'ok');
  const oks = findings.filter((f) => f.level === 'ok');
  $('#findings').innerHTML = issues.length
    ? issues.map((f) => `
      <li class="finding ${f.level}">
        <span class="tag">${LEVEL[f.level]}</span>
        <h4>${esc(f.title)}</h4>
        <p class="detail">${esc(f.detail)}</p>
        <div>
          ${f.fix?.length ? `<ol class="fix">${f.fix.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
          ${f.where ? `<p class="where">Où : <code>${esc(f.where)}</code></p>` : ''}
          ${f.action ? `<div class="act"><button class="btn small ${f.action.type === 'reboot' ? 'danger' : ''}" data-act="${esc(JSON.stringify({ ...f.action, title: f.title }))}">${esc(f.action.label)}</button><span class="muted small">la box applique, puis le tableau de bord vérifie</span></div>` : ''}
        </div>
      </li>`).join('')
    : '<li class="muted">Aucun problème détecté.</li>';
  const ok = $('#okFindings');
  ok.hidden = !oks.length;
  $('summary', ok).textContent = `✓ ${oks.length} point${oks.length > 1 ? 's' : ''} en ordre`;
  $('ul', ok).innerHTML = oks.map((f) => `<li><strong>${esc(f.title)}</strong> <span>— ${esc(f.detail)}</span></li>`).join('');
}

const STD = { 'b,g,n': 'WiFi 4 (b/g/n)', 'b,g,n,ax': 'WiFi 6 (b/g/n/ax)', 'a,n,ac': 'WiFi 5 (a/n/ac)', 'a,n,ac,ax': 'WiFi 6 (a/n/ac/ax)' };

function renderRadios(box) {
  $('#radios').innerHTML = box.radios.map((r) => {
    const ssids = box.ssids.filter((x) => x.band === r.band);
    const on = ssids.filter((x) => x.enabled);
    const off = ssids.length - on.length;
    const count = box.clients.filter((c) => c.link === r.band).length;
    return `
      <div class="radio ${bandClass(r.band)}">
        <header><strong>${bandLabel(r.band)}</strong><span class="pill">${r.enabled ? `Canal ${r.channel} · ${esc(r.bandwidth)}` : 'Éteint'}</span></header>
        <dl class="kv compact">
          <dt>Choix du canal</dt><dd>${r.channelConfigured === 'auto' ? 'Automatique' : `Fixe (${esc(r.channelConfigured)})`}</dd>
          <dt>Largeur réglée</dt><dd>${esc(r.bandwidthConfigured)}</dd>
          <dt>Norme</dt><dd>${esc(STD[r.standard] || r.standard)}</dd>
          <dt>Puissance</dt><dd>${esc(r.txPower)}</dd>
          <dt>Appareils</dt><dd>${count}</dd>
        </dl>
        <div>
          ${on.map((x) => `<div class="ssid ${x.security.tkip || x.security.open ? 'weak' : ''}"><span>${esc(x.name)}</span><span>${esc(x.security.label)}</span></div>`).join('')}
          ${off ? `<div class="ssid"><span class="muted">${off} réseau${off > 1 ? 'x' : ''} désactivé${off > 1 ? 's' : ''}</span><span></span></div>` : ''}
        </div>
        ${r.band === '2.4' ? `
        <div class="chan-ctl">
          <label for="chanSel">Canal</label>
          <select id="chanSel" data-radio="${esc(r.id)}">
            <option value="auto" ${String(chanChoice ?? r.channelConfigured) === 'auto' ? 'selected' : ''}>Automatique</option>
            ${Array.from({ length: 13 }, (_, i) => i + 1).map((c) => `<option value="${c}" ${String(chanChoice ?? r.channelConfigured) === String(c) ? 'selected' : ''}>${c}${[1, 6, 11].includes(c) ? ' ★' : ''}</option>`).join('')}
          </select>
          <button id="chanApply" class="btn small ghost" type="button">Appliquer</button>
        </div>` : ''}
      </div>`;
  }).join('');
}

// --- Pages ajoutées avec la barre latérale
function renderNavBadges(s) {
  const issues = s.findings.filter((f) => f.level === 'bad' || f.level === 'warn');
  const d = $('#navDiag');
  d.textContent = issues.length || '';
  d.className = `badge-nav ${issues.some((f) => f.level === 'bad') ? 'bad' : issues.length ? 'warn' : ''}`;
  $('#navDevices').textContent = s.box?.clients.length ?? '';
  const blocked = (s.box?.access || []).filter((r) => r.enabled).length;
  $('#navBlocked').textContent = blocked || '';
  $('#navSites').textContent = s.box?.urlFilter?.entries.length || '';
  $('#navHistory').textContent = s.history?.length || '';
}

function renderTopFindings(findings) {
  const top = findings.filter((f) => f.level !== 'ok').slice(0, 4);
  $('#topFindings').innerHTML = top.length
    ? top.map((f) => `<li class="${f.level}"><span class="tag">${LEVEL[f.level]}</span><strong>${esc(f.title)}</strong>${f.action ? `<button class="btn tiny ${f.action.type === 'reboot' ? 'danger' : ''}" ${actAttr({ ...f.action, title: f.title })}>${esc(f.action.label)}</button>` : ''}</li>`).join('')
    : '<li class="muted">Rien à corriger : tout va bien.</li>';
}

function renderBlockPicker(s) {
  const sel = $('#blockPick');
  if (document.activeElement === sel) return; // ne pas changer la liste pendant qu'on choisit
  const me = new Set(s.myIPs);
  const keep = sel.value;
  const list = s.box.clients.filter((c) => !c.blocked && !me.has(c.ip))
    .sort((a, b) => (a.name || 'zzz').localeCompare(b.name || 'zzz'));
  sel.innerHTML = list.length
    ? list.map((c) => `<option value="${esc(c.mac)}">${esc(c.name || (c.privateMac ? 'Appareil sans nom' : 'Inconnu'))} · ${esc(c.ip || c.mac)} · ${bandLabel(c.link)}</option>`).join('')
    : '<option value="">Aucun appareil à bloquer</option>';
  if (list.some((c) => c.mac === keep)) sel.value = keep;
  $('#blockPickBtn').disabled = !list.length;
}

function renderSites(box) {
  const f = box.urlFilter;
  if (!f) {
    $('#urlStatus').textContent = 'Filtre de sites illisible pour le moment.';
    return;
  }
  $('#urlStatus').innerHTML = `Filtre de la box : <strong style="color:var(${f.enabled ? '--ok' : '--muted'})">${f.enabled ? 'actif' : 'désactivé'}</strong>, mode <strong>${f.mode === 'white' ? 'liste blanche (seuls ces sites sont autorisés)' : 'liste noire (ces sites sont interdits)'}</strong>. S'applique à tous les appareils du réseau. Le nom est limité à 10 caractères par la box.`;
  $('#urlCount').textContent = `(${f.entries.length})`;
  $('#urlList').innerHTML = f.entries.length
    ? f.entries.map((e) => `<li><span><code>${esc(e.url)}</code><span class="muted">${esc(e.name)}</span></span>
        <button class="btn tiny ghost" ${actAttr({
          type: 'urlDelete', params: { id: e.id, url: e.url }, label: `Retirer ${e.url}`, okLabel: 'Retirer',
          confirm: `« ${e.url} » sera retiré de la liste de la box${f.mode === 'black' && f.enabled ? ' : les appareils pourront de nouveau ouvrir ce site' : ''}. Vous pourrez annuler depuis l'historique.`,
        })}>Retirer</button></li>`).join('')
    : '<li class="muted">La liste est vide.</li>';
}

function renderMeasures(s) {
  const sp = s.speed;
  if (!speedRunning) {
    $('#speedNow').innerHTML = sp?.downloadMbps
      ? `<div><b>${nf(sp.downloadMbps, 1)}<small>Mbit/s</small></b><span>réception</span></div>
         <div><b>${nf(sp.uploadMbps, 1)}<small>Mbit/s</small></b><span>envoi</span></div>
         <div><b style="font-size:18px;line-height:2.4">${ago(sp.at)}</b><span>dernier test</span></div>`
      : `<span class="muted">${sp?.error ? esc(sp.error) : 'Aucun test encore. Le test télécharge puis envoie des données pendant environ 15 s.'}</span>`;
  }
  const when = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const hist = (s.speedHistory || []).filter((x) => x.downloadMbps);
  $('#speedHistory').innerHTML = hist.length
    ? hist.map((x) => `<li><span class="muted">${when(x.at)}</span><span>↓ ${nf(x.downloadMbps, 1)} · ↑ ${nf(x.uploadMbps, 1)} Mbit/s</span></li>`).join('')
    : '<li class="muted">—</li>';
  for (const [id, p] of [['#latBox', s.ping.box], ['#latNet', s.ping.internet]]) {
    const el = $(id);
    spark($('svg', el), p?.series || []);
    $('dl', el).innerHTML = p?.avg != null
      ? [['Moyenne', `${nf(p.avg)} ms`], ['Min / max', `${nf(p.min)} / ${nf(p.max)} ms`], ['90 % des réponses sous', `${nf(p.p90)} ms`], ['Variation', `${nf(p.jitter)} ms`], ['Pertes', `${nf(p.loss * 100)} %`]]
          .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')
      : '<dt>mesure en cours…</dt><dd></dd>';
  }
}

function renderHistory(list) {
  $('#historyEmpty').hidden = !!list?.length;
  $('#history').innerHTML = '';
  if (!list?.length) return;
  const when = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('#history').innerHTML = list.map((e) => {
    const st = e.undone ? '<span class="state undone">annulée</span>'
      : e.verified === true ? '<span class="state ok">vérifiée</span>'
      : e.verified === false ? '<span class="state unk">non confirmée</span>' : '';
    return `<li class="${e.undone ? 'undone' : ''}">
      <span><span class="when">${when(e.at)}</span>${esc(e.label)}${e.undoOf ? ' <span class="muted small">(annulation)</span>' : ''}${st}</span>
      ${e.undo && !e.undone ? `<button class="btn small ghost" data-undo="${esc(e.id)}" data-label="${esc(e.label)}">Annuler</button>` : ''}
    </li>`;
  }).join('');
}

// --- Modifications de la box
const dlg = $('#confirmDlg');
let pending = null;
let running = false;
dlg.addEventListener('cancel', (e) => { if (running) e.preventDefault(); });
document.addEventListener('change', (e) => { if (e.target.id === 'chanSel') chanChoice = e.target.value; });

function openConfirm({ title, text, okLabel = 'Appliquer', danger = false, run }) {
  pending = run;
  $('#dlgTitle').textContent = title;
  $('#dlgText').textContent = text;
  const st = $('#dlgStatus');
  st.hidden = true;
  st.className = 'dlg-status';
  const ok = $('#dlgOk');
  ok.textContent = okLabel;
  ok.className = `btn ${danger ? 'danger' : ''}`;
  ok.disabled = false;
  ok.hidden = false;
  $('#dlgCancel').textContent = 'Annuler';
  $('#dlgCancel').disabled = false;
  dlg.showModal();
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 6000);
}

async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j.entry;
}

$('#dlgOk').addEventListener('click', async (e) => {
  e.preventDefault();
  if (!pending) return;
  const ok = $('#dlgOk'), cancel = $('#dlgCancel'), st = $('#dlgStatus');
  ok.disabled = true;
  cancel.disabled = true;
  running = true;
  st.hidden = false;
  st.className = 'dlg-status';
  st.innerHTML = '<span class="spinner"></span>Envoi à la box puis vérification (jusqu\'à 45 s ; pour un réglage WiFi, la connexion peut couper un instant)…';
  try {
    const entry = await pending();
    st.className = `dlg-status ${entry.verified === false ? '' : 'ok'}`;
    st.textContent = entry.type === 'reboot'
      ? 'La box redémarre. Le tableau de bord se reconnectera tout seul dans 3 à 5 minutes.'
      : entry.verified
        ? `C'est fait et vérifié : ${entry.label}.`
        : `Envoyé, mais la box n'a pas encore confirmé (${entry.label}). Vérifiez dans une minute ; vous pouvez annuler depuis l'historique.`;
    ok.hidden = true;
    cancel.disabled = false;
    cancel.textContent = 'Fermer';
    toast(entry.label);
    chanChoice = null;
    load(true);
  } catch (err) {
    st.className = 'dlg-status err';
    st.textContent = err.message;
    cancel.disabled = false;
    cancel.textContent = 'Fermer';
  } finally {
    pending = null;
    running = false;
  }
});

document.addEventListener('click', (e) => {
  const actBtn = e.target.closest('[data-act]');
  if (actBtn) {
    const a = JSON.parse(actBtn.dataset.act);
    openConfirm({
      title: a.label,
      text: a.confirm,
      okLabel: a.okLabel || (a.type === 'reboot' ? 'Redémarrer' : 'Appliquer'),
      danger: a.danger ?? a.type === 'reboot',
      run: () => postJson('/api/action', { type: a.type, params: a.params }),
    });
    return;
  }
  const undoBtn = e.target.closest('[data-undo]');
  if (undoBtn) {
    openConfirm({
      title: 'Annuler cette modification ?',
      text: `La box reviendra à l'état d'avant : ${undoBtn.dataset.label}. Les appareils concernés peuvent perdre le WiFi quelques secondes.`,
      okLabel: 'Revenir en arrière',
      run: () => postJson('/api/undo', { id: undoBtn.dataset.undo }),
    });
    return;
  }
  if (e.target.id === 'chanApply') {
    const sel = $('#chanSel');
    const v = sel.value;
    const n = state?.box?.clients.filter((c) => c.link === '2.4').length ?? 0;
    openConfirm({
      title: v === 'auto' ? 'Remettre le canal 2,4 GHz en automatique' : `Passer le WiFi 2,4 GHz en canal ${v}`,
      text: `${v === 'auto' ? 'La box choisira elle-même son canal.' : `Canal fixe ${v}, largeur 20 MHz.`} Les ${n} appareils en 2,4 GHz perdront le WiFi 10 à 30 secondes puis se reconnecteront seuls. Vous pourrez annuler.`,
      run: () => postJson('/api/action', { type: 'channel', params: { radio: sel.dataset.radio, channel: v === 'auto' ? 'auto' : Number(v) } }),
    });
  }
});

$('#rebootBtn').addEventListener('click', () => openConfirm({
  title: 'Redémarrer la box',
  text: 'Internet, WiFi et téléphone seront coupés pendant 3 à 5 minutes pour toute la maison. À ne faire que si la box est bloquée ou très lente.',
  okLabel: 'Redémarrer',
  danger: true,
  run: () => postJson('/api/action', { type: 'reboot', params: {} }),
}));

function renderChanMap(s) {
  const svg = $('#chanMap');
  const r24 = s.box.radios.find((r) => r.band === '2.4');
  const scan = s.scan;
  const X = (c) => (c + 1) * 35;
  const BASE = 122;
  const H = (sig) => Math.max(10, Math.min(1, ((sig ?? -70) + 100) / 70) * 100);
  const arch = (ch, width, sig, cls, opacity = 1) => {
    const span = width >= 40 ? 4 : 2;
    const x0 = X(ch - span), x1 = X(ch + span), w = x1 - x0, h = H(sig);
    return `<path class="${cls}" opacity="${opacity}" d="M${x0},${BASE} C${x0 + w * 0.18},${BASE - h * 1.33} ${x1 - w * 0.18},${BASE - h * 1.33} ${x1},${BASE}"></path>`;
  };
  let g = `<line class="axis" x1="${X(-1)}" x2="${X(15)}" y1="${BASE}" y2="${BASE}"></line>`;
  for (let c = 1; c <= 13; c++) {
    g += `<text x="${X(c)}" y="${BASE + 18}" text-anchor="middle" class="${[1, 6, 11].includes(c) ? 'ideal' : ''}">${c}</text>`;
  }
  if (!scan) {
    g += `<text x="280" y="60" text-anchor="middle">Scan WiFi disponible uniquement sur macOS</text>`;
  } else {
    const others = scan.others.filter((n) => n.band === '2.4');
    for (const n of others.filter((n) => n.channel !== r24?.channel)) g += arch(n.channel, n.width, n.signal, 'net');
    for (const n of others.filter((n) => n.channel === r24?.channel)) g += arch(n.channel, n.width, n.signal, 'own', 0.55);
  }
  if (r24) {
    const sig = scan?.current?.band === '2.4' ? scan.current.signal : -55;
    g += arch(r24.channel, parseInt(r24.bandwidth) || 20, sig, 'own');
    g += `<text x="${X(r24.channel)}" y="14" text-anchor="middle" style="fill:var(--band24);font-weight:650">votre box : canal ${r24.channel}</text>`;
  }
  const rec = s.advice?.channel24;
  if (rec && r24 && rec !== r24.channel) {
    g += arch(rec, 20, -48, 'rec');
    g += `<text x="${X(rec)}" y="${BASE - 82}" text-anchor="middle" style="fill:var(--ok);font-weight:650">conseillé</text>`;
  }
  svg.innerHTML = g;
  $('#chanLegend').innerHTML =
    `<span><i style="border-color:var(--band24)"></i>votre box (et votre répéteur, plus clair)</span>` +
    `<span><i style="border-color:var(--muted)"></i>réseaux voisins</span>` +
    (rec && r24 && rec !== r24.channel ? `<span><i style="border-color:var(--ok);border-top-style:dashed"></i>canal conseillé : ${rec}</span>` : '') +
    `<span>Canaux sans chevauchement : <b>1, 6, 11</b></span>`;
}

function renderMesh(box) {
  const atBox = box.clients.filter((c) => c.via === 'box').length;
  const d = box.device;
  let html = `<div class="node"><strong>Box ${esc((d?.model || '').replace(/^ZTEG/, 'ZTE '))}</strong><span class="muted">${atBox} appareil${atBox > 1 ? 's' : ''}</span></div>`;
  if (!box.mesh.agents.length) html += `<div class="link"></div><div class="node"><span class="muted">Aucun répéteur détecté</span></div>`;
  for (const a of box.mesh.agents) {
    const n = box.clients.filter((c) => c.viaName === a.name).length;
    const linkTxt = a.backhaul === 'cable' ? `câble ${a.linkSpeed >= 1000 ? `${a.linkSpeed / 1000} Gbit/s` : `${a.linkSpeed} Mbit/s`}` : `WiFi ${a.backhaulRssi ?? ''} dBm`;
    html += `<div class="link ${a.backhaul}">${esc(linkTxt)}</div>
      <div class="node"><strong>${esc(a.name)}</strong><span class="muted">${n} appareil${n > 1 ? 's' : ''} · ${esc(a.ip)}</span></div>`;
  }
  $('#mesh').innerHTML = html;
  // Connexion TV d'Orange (pont sans internet, ex. « TVO ») : chaque port peut basculer entre internet et TV.
  const tv = (box.portBinding || []).find((x) => x.mode === 'bridge' && !x.internet && /tv/i.test(x.name))
    || (box.portBinding || []).find((x) => x.mode === 'bridge' && !x.internet);
  $('#ports').innerHTML = box.ports.map((p) => {
    const onTv = !!(tv && tv.lans.includes(p.name));
    const who = box.clients.filter((c) => c.port === p.name && c.via !== 'repeater').map((c) => c.name || c.mac);
    const rep = box.mesh.agents.find((a) => a.port === p.name);
    const toInternet = tv && {
      type: 'portBind', params: { wan: tv.wan, lans: tv.lans.filter((n) => n !== p.name) },
      label: `Rendre internet à ${p.name}`, okLabel: 'Rendre internet',
      confirm: `${p.name} sera retiré de « ${tv.name} » (TV d'Orange) et fonctionnera comme LAN2 et LAN3, avec internet.` +
        (who.length ? ` ${who.join(', ')} : si internet ne revient pas tout de suite, débrancher et rebrancher le câble.` : '') +
        " Un décodeur TV d'Orange ne marcherait plus sur ce port. Vous pourrez annuler.",
    };
    const toTv = tv && {
      type: 'portBind', params: { wan: tv.wan, lans: [...tv.lans, p.name] },
      label: `Réserver ${p.name} à la TV d'Orange`, okLabel: 'Réserver à la TV', danger: who.length > 0,
      confirm: `${p.name} sera rattaché à « ${tv.name} » (TV d'Orange${tv.vlan ? `, VLAN ${tv.vlan}` : ''}) pour y brancher le décodeur TV. ` +
        (who.length ? `Attention : ${who.join(', ')} ${who.length > 1 ? 'perdront' : 'perdra'} internet tant ${who.length > 1 ? "qu'ils resteront branchés" : "qu'il restera branché"} sur ce port. `
          : 'Tout autre appareil branché sur ce port n\'aura plus internet. ') +
        'Vous pourrez annuler.',
    };
    // Interrupteur Internet | TV : le côté actif est surligné, l'autre ouvre la confirmation.
    let sw = '';
    if (tv) {
      const locked = rep ? 'Le répéteur est branché ici : ce port doit garder internet' : '';
      sw = `<div class="seg" role="group" aria-label="Usage de ${esc(p.name)}">
        <button type="button" class="${onTv ? '' : 'on'}" ${onTv ? actAttr(toInternet) : 'disabled'} title="${onTv ? 'Rendre internet à ce port' : 'Ce port a internet'}">Internet</button>
        <button type="button" class="${onTv ? 'on tv' : ''}" ${onTv ? 'disabled' : locked ? `disabled title="${esc(locked)}"` : `${actAttr(toTv)} title="Réserver ce port au décodeur TV d'Orange"`}>TV</button>
      </div>`;
    }
    return `<div class="port ${p.up ? 'up' : 'down'} ${onTv ? 'reserved' : ''}">
      <strong>${esc(p.name)}</strong>
      <span>${p.up ? `${p.speed >= 1000 ? `${p.speed / 1000} Gbit/s` : `${p.speed} Mbit/s`}` : 'non branché'}</span>
      ${rep ? '<span class="muted">répéteur</span>' : who.length ? `<span class="muted">${esc(who.join(', '))}</span>` : '<span class="muted">&nbsp;</span>'}
      ${sw || (onTv ? '<span class="port-tag">réservé TV</span>' : '<span class="port-tag ok">internet</span>')}
    </div>`;
  }).join('');
  $('#portsHelp').textContent = tv
    ? `Internet : le port fonctionne normalement. TV : le port est réservé au décodeur TV d'Orange (connexion « ${tv.name} »), tout autre appareil branché dessus n'a pas internet.`
    : '';
  const inet = box.internet;
  $('#devInfo').innerHTML = [
    ['Modèle', d?.model], ['Logiciel', d?.software], ['Matériel', d?.hardware], ['Date du logiciel', d?.firmwareDate],
    ['IP publique', inet?.ip], ['Passerelle', inet?.gateway], ['DNS', inet?.dns?.join(', ')],
  ].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
}

function quality(rssi) {
  if (rssi == null) return null;
  if (rssi >= -55) return [4, 'Excellent'];
  if (rssi >= -65) return [3, 'Bon'];
  if (rssi >= -72) return [2, 'Moyen'];
  if (rssi >= -80) return [1, 'Faible'];
  return [0, 'Très faible'];
}

function renderClients(s) {
  const me = new Set(s.myIPs);
  const list = s.box.clients
    .filter((c) => filter === 'all' || (filter === 'blocked' ? c.blocked : c.link === filter))
    .sort((a, b) => (me.has(b.ip) - me.has(a.ip)) || ((a.link === 'cable') - (b.link === 'cable')) || ((b.rssi ?? -200) - (a.rssi ?? -200)));
  $('#clientCount').textContent = `(${s.box.clients.length})`;
  $('#clientRows').innerHTML = list.map((c) => {
    const q = quality(c.rssi);
    const isMe = me.has(c.ip);
    const name = c.name || (c.privateMac ? 'Appareil sans nom' : 'Inconnu');
    return `<tr class="${isMe ? 'me' : ''} ${c.blocked ? 'blocked' : ''}">
      <td class="name"><strong>${esc(name)}</strong>${isMe ? '<span class="badge">ce Mac</span>' : ''}<span class="muted">${esc(c.mac)}</span></td>
      <td class="num">${esc(c.ip || '—')}</td>
      <td><span class="band ${bandClass(c.link)}">${bandLabel(c.link)}</span>${c.ssid ? ` <span class="muted small">${esc(c.ssid)}</span>` : ''}</td>
      <td>${esc(c.viaName)}</td>
      <td>${q ? `<span class="sig q${q[0]}"><span class="bars"><i></i><i></i><i></i><i></i></span><span class="num">${c.rssi} dBm</span><span class="q">${q[1]}</span></span>` : '<span class="muted">—</span>'}</td>
      <td class="num">${c.phyRate ? `${nf(c.phyRate)} Mbit/s` : '<span class="muted">—</span>'}</td>
      <td class="num muted">${c.connectedSec != null ? fmtDur(c.connectedSec) : '—'}</td>
      <td>${accessCell(c, name, isMe)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" class="muted">Aucun appareil dans cette catégorie.</td></tr>';
  renderAccess(s.box);
}

function blockAction(mac, name, privateMac) {
  return {
    type: 'block', params: { mac, name }, label: `Bloquer ${name}`, okLabel: 'Bloquer', danger: true,
    confirm: `« ${name} » (${mac}) n'aura plus accès à internet, tous les jours et à toute heure. Il reste connecté au WiFi et au réseau local. ` +
      'La box applique le blocage avec son contrôle parental (« Ban Internet Access »), effectif en quelques secondes. Vous pourrez débloquer d\'un clic.' +
      (privateMac ? " Attention : cet appareil utilise une adresse MAC privée. S'il en change (option « adresse privée » des téléphones), il échappera au blocage." : ''),
  };
}
function unblockAction(mac, name) {
  return {
    type: 'unblock', params: { mac }, label: `Débloquer ${name}`, okLabel: 'Débloquer',
    confirm: `« ${name} » (${mac}) retrouvera l'accès à internet. La fiche reste dans la box (désactivée) pour pouvoir le rebloquer d'un clic.`,
  };
}
const actAttr = (a) => `data-act="${esc(JSON.stringify(a))}"`;

function accessCell(c, name, isMe) {
  if (isMe) return '<span class="muted small">ce Mac</span>';
  if (c.blocked) return `<span class="chip-blocked">Bloqué</span><button class="btn tiny ghost" ${actAttr(unblockAction(c.mac, name))}>Débloquer</button>`;
  return `${c.restricted ? '<span class="chip-sched" title="Règle avec horaires ou filtre d\'adresses">Limité</span>' : ''}<button class="btn tiny ghost" ${actAttr(blockAction(c.mac, name, c.privateMac))}>Bloquer</button>`;
}

const MODE = { ban: 'internet coupé', urlBlack: 'sites interdits', urlWhite: 'sites autorisés seulement' };

function renderAccess(box) {
  const list = [...(box.access || [])].sort((a, b) => (b.enabled - a.enabled) || (b.online - a.online) || a.name.localeCompare(b.name));
  if (!list.length) {
    $('#access').innerHTML = '<li class="muted">Aucun blocage enregistré dans la box.</li>';
    return;
  }
  const me = box.clients.find((c) => c.ip && state.myIPs.includes(c.ip));
  $('#access').innerHTML = list.map((r) => {
    const simple = r.mode === 'ban' && r.allDay;
    const twin = !r.enabled && list.find((o) => o.enabled && o.mac === r.mac);
    let btn = '';
    if (me && me.mac === r.mac) btn = '<span class="muted small">ce Mac</span>';
    else if (twin) btn = `<span class="muted small">déjà bloqué par « ${esc(twin.name)} »</span>`;
    else if (!r.enabled && box.mesh.agents.some((a) => a.mac?.toLowerCase() === r.mac)) btn = '<span class="muted small">répéteur</span>';
    else if (r.enabled) btn = `<button class="btn tiny ghost" ${actAttr(unblockAction(r.mac, r.name))}>Débloquer</button>`;
    else if (simple) btn = `<button class="btn tiny ghost" ${actAttr(blockAction(r.mac, r.name, /^.[26ae]/i.test(r.mac)))}>Bloquer</button>`;
    else btn = '<span class="muted small">règle personnalisée</span>';
    return `<li class="${r.enabled ? 'on' : ''}">
      <span>${r.enabled ? '<span class="chip-blocked">Bloqué</span>' : '<span class="chip-sched" style="background:var(--panel-2);color:var(--muted)">Inactif</span>'}<strong>${esc(r.name)}</strong><span class="mac">${esc(r.mac)}</span>
        <span class="meta"><span class="dot ${r.online ? 'online' : ''}"></span>${r.online ? 'connecté en ce moment' : 'pas connecté'} · ${r.enabled ? '' : 'si activée : '}${esc(MODE[r.mode])}, ${esc(r.schedule)}</span></span>
      ${btn}
    </li>`;
  }).join('');
}

// --- Interactions
$('#refreshBtn').addEventListener('click', () => load(true));
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('#filters .chip').forEach((x) => x.classList.toggle('on', x === b));
  if (state?.box) renderClients(state);
});
let speedRunning = false;
document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-speedtest]') || speedRunning) return;
  speedRunning = true;
  const btns = document.querySelectorAll('[data-speedtest]');
  btns.forEach((b) => { b.disabled = true; b.textContent = 'Test en cours…'; });
  $('#kSpeed p').textContent = 'Téléchargement puis envoi, environ 15 s.';
  $('#speedNow').innerHTML = '<span class="muted"><span class="spinner"></span>Téléchargement puis envoi, environ 15 s…</span>';
  try {
    const r = await fetch('/api/speedtest', { method: 'POST' });
    const res = await r.json();
    if (state) {
      state.speed = res;
      state.speedHistory = [res, ...(state.speedHistory || [])].slice(0, 10);
      renderKpis(state);
      renderMeasures(state);
    }
  } catch (err) {
    $('#kSpeed p').textContent = `Échec du test : ${err.message}`;
    $('#speedNow').textContent = `Échec du test : ${err.message}`;
  } finally {
    speedRunning = false;
    btns.forEach((b) => { b.disabled = false; b.textContent = 'Relancer le test'; });
  }
});

// Sélecteur « Bloquer un appareil connecté »
$('#blockPickBtn').addEventListener('click', () => {
  const sel = $('#blockPick');
  const c = state?.box?.clients.find((x) => x.mac === sel.value);
  if (!c) return;
  const name = c.name || (c.privateMac ? 'Appareil sans nom' : 'Inconnu');
  const a = blockAction(c.mac, name, c.privateMac);
  openConfirm({ title: a.label, text: a.confirm, okLabel: 'Bloquer', danger: true, run: () => postJson('/api/action', { type: a.type, params: a.params }) });
});

// Filtre de sites : ajout
$('#urlForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = $('#urlInput').value.trim();
  const name = $('#urlName').value.trim();
  if (!url) return;
  const f = state?.box?.urlFilter;
  const effect = !f ? '' : !f.enabled
    ? " Attention : le filtre de sites est désactivé sur la box, l'ajout n'aura d'effet qu'une fois le filtre activé (interface officielle)."
    : f.mode === 'white'
      ? ' La box est en mode liste blanche : ce site fera partie des seuls sites autorisés.'
      : ' Plus aucun appareil du réseau ne pourra ouvrir ce site.';
  openConfirm({
    title: `Ajouter ${url} au filtre`,
    text: `L'adresse « ${url} » sera ajoutée à la liste de la box${name ? ` sous le nom « ${name} »` : ''}.${effect} Vous pourrez la retirer d'un clic.`,
    okLabel: 'Ajouter',
    run: async () => {
      const entry = await postJson('/api/action', { type: 'urlAdd', params: { url, name } });
      $('#urlInput').value = '';
      $('#urlName').value = '';
      return entry;
    },
  });
});

// Rafraîchissement : toutes les 5 s quand la fenêtre est visible.
setInterval(() => { if (!document.hidden) load(); }, 5000);
setInterval(() => { if (state && !loading) setLive(state.router.error ? 'err' : 'ok', `Mis à jour ${ago(state.at)}`); }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
load();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
