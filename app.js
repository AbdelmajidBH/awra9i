'use strict';

/* ---------- Configuration ---------- */

// Types de documents et délai d'alerte conseillé (en mois avant expiration).
const DOC_TYPES = [
  { id: 'titre_sejour', label: 'Titre de séjour', lead: 4 },
  { id: 'passeport', label: 'Passeport', lead: 6 },
  { id: 'cni', label: "Carte d'identité", lead: 4 },
  { id: 'recepisse', label: 'Récépissé', lead: 1 },
  { id: 'visa', label: 'Visa', lead: 2 },
  { id: 'permis', label: 'Permis de conduire', lead: 3 },
  { id: 'vitale', label: 'Carte Vitale / mutuelle', lead: 1 },
  { id: 'autre', label: 'Autre…', lead: 3 },
];
// Zone « Bientôt » : nombre de mois en plus du délai d'alerte.
const WARNING_EXTRA_MONTHS = 3;
const STORAGE_KEY = 'awra9i.v1.docs';

const STATUS = {
  expired: { label: 'Expiré', order: 0 },
  danger: { label: 'À renouveler', order: 1 },
  warning: { label: 'Bientôt', order: 2 },
  ok: { label: 'Valide', order: 3 },
};

/* ---------- Stockage local ---------- */

function loadDocs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function saveDocs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
  } catch {
    alert("Impossible d'enregistrer dans ce navigateur (mode privé ?). Pensez à faire une sauvegarde JSON.");
  }
}

let docs = loadDocs();
let filterStatus = '';
let filterMember = '';

/* ---------- Dates ---------- */

function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function today() {
  const t = new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
}
function addMonths(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth() + n, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(date.getDate(), last));
  return d;
}
function daysBetween(a, b) {
  return Math.round((b - a) / 86400000);
}
const fmtDate = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function statusOf(doc) {
  const exp = parseDate(doc.expiry);
  const t = today();
  if (exp < t) return 'expired';
  if (addMonths(exp, -doc.lead) <= t) return 'danger';
  if (addMonths(exp, -(doc.lead + WARNING_EXTRA_MONTHS)) <= t) return 'warning';
  return 'ok';
}

function remainingText(doc) {
  const n = daysBetween(today(), parseDate(doc.expiry));
  if (n < 0) return `expiré depuis ${humanDuration(-n)}`;
  if (n === 0) return "expire aujourd'hui";
  return `dans ${humanDuration(n)}`;
}
function humanDuration(days) {
  if (days < 60) return `${days} jour${days > 1 ? 's' : ''}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} mois`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} an${years > 1 ? 's' : ''}${rest ? ` et ${rest} mois` : ''}`;
}

/* ---------- Utilitaires ---------- */

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function typeLabel(doc) {
  if (doc.type === 'autre') return doc.custom || 'Autre document';
  return DOC_TYPES.find((t) => t.id === doc.type)?.label || doc.type;
}
function docTitle(doc) {
  return `${typeLabel(doc)} – ${doc.member}`;
}
function members() {
  return [...new Set(docs.map((d) => d.member))].sort((a, b) => a.localeCompare(b, 'fr'));
}

/* ---------- Affichage ---------- */

function render() {
  const counts = { expired: 0, danger: 0, warning: 0, ok: 0 };
  const scoped = docs.filter((d) => !filterMember || d.member === filterMember);
  scoped.forEach((d) => counts[statusOf(d)]++);
  for (const k in counts) $(`#c-${k}`).textContent = counts[k];

  document.querySelectorAll('.stat').forEach((b) => b.classList.toggle('active', b.dataset.filter === filterStatus));
  $('#btn-clear-filter').hidden = !filterStatus && !filterMember;

  // Filtre membre
  const sel = $('#f-member');
  const ms = members();
  if (filterMember && !ms.includes(filterMember)) filterMember = '';
  sel.innerHTML = '<option value="">Toute la famille</option>' +
    ms.map((m) => `<option ${m === filterMember ? 'selected' : ''}>${esc(m)}</option>`).join('');
  $('#members').innerHTML = ms.map((m) => `<option value="${esc(m)}">`).join('');

  const visible = scoped
    .filter((d) => !filterStatus || statusOf(d) === filterStatus)
    .sort((a, b) => STATUS[statusOf(a)].order - STATUS[statusOf(b)].order || a.expiry.localeCompare(b.expiry));

  $('#empty').hidden = docs.length > 0;
  const list = $('#list');
  if (docs.length && !visible.length) {
    list.innerHTML = '<p class="hint">Aucun document ne correspond à ce filtre.</p>';
    return;
  }

  let html = '';
  let lastStatus = null;
  for (const d of visible) {
    const s = statusOf(d);
    if (s !== lastStatus) {
      html += `<h3 class="group-title">${STATUS[s].label}</h3>`;
      lastStatus = s;
    }
    html += `
      <button class="doc s-${s}" data-id="${esc(d.id)}">
        <span class="bar"></span>
        <span class="body">
          <span class="title">${esc(typeLabel(d))}</span>
          <div class="meta">${esc(d.member)} · expire le ${fmtDate(parseDate(d.expiry))}</div>
          ${d.note ? `<div class="note">${esc(d.note)}</div>` : ''}
        </span>
        <span class="right">
          <span class="badge">${STATUS[s].label}</span>
          <span class="days">${remainingText(d)}</span>
        </span>
      </button>`;
  }
  list.innerHTML = html;
}

/* ---------- Formulaire ---------- */

const dlg = $('#dlg');
const form = $('#form');
form.type.innerHTML = DOC_TYPES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');

// doc = document existant (modification) ; prefill = valeurs proposées (scan).
function openForm(doc, prefill, notice) {
  form.reset();
  const n = $('#scan-notice');
  n.hidden = !notice;
  if (notice) { n.className = `scan-notice ${notice.kind}`; n.innerHTML = notice.html; }
  if (!doc && prefill) doc = null;
  const v = doc || prefill;
  $('#dlg-title').textContent = doc ? 'Modifier le document' : 'Ajouter un document';
  $('#btn-delete').hidden = !doc;
  form.id.value = doc?.id || '';
  form.member.value = v?.member || filterMember || '';
  form.type.value = v?.type || 'titre_sejour';
  form.custom.value = v?.custom || '';
  form.expiry.value = v?.expiry || '';
  form.lead.value = v?.lead ?? DOC_TYPES.find((t) => t.id === form.type.value).lead;
  form.note.value = v?.note || '';
  syncCustom();
  dlg.showModal();
}
function syncCustom() {
  const isOther = form.type.value === 'autre';
  $('#lbl-custom').hidden = !isOther;
  form.custom.required = isOther;
}
form.type.addEventListener('change', () => {
  form.lead.value = DOC_TYPES.find((t) => t.id === form.type.value).lead;
  syncCustom();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const doc = {
    id: form.id.value || uid(),
    member: form.member.value.trim(),
    type: form.type.value,
    custom: form.type.value === 'autre' ? form.custom.value.trim() : '',
    expiry: form.expiry.value,
    lead: Math.max(0, parseInt(form.lead.value, 10) || 0),
    note: form.note.value.trim(),
  };
  if (!doc.member || !doc.expiry) return;
  const i = docs.findIndex((d) => d.id === doc.id);
  if (i >= 0) docs[i] = doc; else docs.push(doc);
  saveDocs();
  dlg.close();
  render();
});

$('#btn-cancel').addEventListener('click', () => dlg.close());
$('#btn-delete').addEventListener('click', () => {
  const id = form.id.value;
  const d = docs.find((x) => x.id === id);
  if (d && confirm(`Supprimer « ${docTitle(d)} » ?`)) {
    docs = docs.filter((x) => x.id !== id);
    saveDocs();
    dlg.close();
    render();
  }
});

/* ---------- Interactions liste & filtres ---------- */

$('#btn-add').addEventListener('click', () => openForm());
$('#btn-add-empty').addEventListener('click', () => openForm());

/* ---------- Scan d'un document (voir scan.js) ---------- */

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

// Distance d'édition (nombre de lettres différentes) : tolère les erreurs de lecture.
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// Retrouve le membre de la famille d'après le nom lu. Si rien ne correspond,
// on laisse le champ vide plutôt que d'y mettre un nom mal lu.
function guessMember(r) {
  const words = `${r.given || ''} ${r.surname || ''}`.split(/\s+/).filter((w) => w.length >= 3).map(norm);
  let best = '', bestD = Infinity;
  for (const m of members()) {
    for (const part of norm(m).split(/\s+/)) {
      for (const w of words) {
        const dist = editDistance(part, w);
        const tol = part.length >= 6 ? 2 : 1;
        if (dist <= tol && dist < bestD) { best = m; bestD = dist; }
      }
    }
  }
  return best;
}

const dlgScan = $('#dlg-scan');
let scanCancelled = false;
$('#btn-scan-cancel').addEventListener('click', () => { scanCancelled = true; dlgScan.close(); });
dlgScan.addEventListener('cancel', () => { scanCancelled = true; });
function scanStatus(text, pct) {
  $('#scan-status').textContent = text;
  const bar = $('#scan-bar');
  bar.hidden = pct == null;
  if (pct != null) bar.value = pct;
}

const dlgSource = $('#dlg-source');
$('#btn-scan').addEventListener('click', () => dlgSource.showModal());
$('#btn-src-cancel').addEventListener('click', () => dlgSource.close());
$('#btn-src-camera').addEventListener('click', () => { dlgSource.close(); $('#file-camera').click(); });
$('#btn-src-gallery').addEventListener('click', () => { dlgSource.close(); $('#file-scan').click(); });
['#file-scan', '#file-camera'].forEach((sel) => $(sel).addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) scanFile(file);
}));

async function scanFile(file) {
  if (dlg.open) dlg.close();
  scanStatus('Préparation…', null);
  scanCancelled = false;
  dlgScan.showModal();
  const t0 = Date.now();
  let r = null;
  try {
    r = await Scanner.scan(file, (m) => {
      if (m.phase === 'load') {
        const first = m.status && /load|initializ/i.test(m.status);
        if (first) scanStatus('Chargement du moteur de lecture… (≈ 7 Mo la première fois)', m.progress != null ? m.progress : null);
      } else {
        const label = m.phase === 'zoom' ? 'Bande trouvée, lecture…' : 'Recherche de la bande <<<…';
        scanStatus(`${label} (${m.attempt}/${m.total})`, (m.attempt - 1) / m.total);
      }
    }, () => scanCancelled);
  } catch (err) {
    dlgScan.close();
    if (!scanCancelled) alert("Impossible de charger le moteur de lecture. Vérifiez la connexion pour le premier scan, puis réessayez.");
    return;
  }
  dlgScan.close();
  console.info(`Scan : ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  if (!r) {
    const found = Scanner.bandFound();
    openForm(null, null, {
      kind: 'warn',
      html: found
        ? "😕 <strong>Bande <code>&lt;&lt;&lt;</code> trouvée mais illisible.</strong> Reprenez la photo plus près, bien nette, sans reflet sur la bande. Vous pouvez aussi remplir à la main."
        : "😕 <strong>Aucune bande <code>&lt;&lt;&lt;</code> trouvée sur la photo.</strong><br>• Passeport : en bas de la page avec la photo.<br>• Titre de séjour / CNI : au <strong>verso</strong> (au dos) de la carte.<br>Cadrez le document en entier, à plat et bien éclairé. Vous pouvez aussi remplir à la main.",
    });
    return;
  }
  const type = MRZ.docType(r);
  const prefill = {
    member: guessMember(r),
    type,
    expiry: r.expiry || '',
    lead: DOC_TYPES.find((t) => t.id === type).lead,
  };
  const who = esc(titleCase(`${(r.given || '').split(' ')[0]} ${r.surname}`.trim()));
  const memberHint = prefill.member ? '' : ` Nom lu (peut contenir des erreurs) : <strong>${who}</strong>. Choisissez le membre de la famille.`;
  openForm(null, prefill, r.expiryValid
    ? { kind: 'ok', html: `✅ <strong>Document lu.</strong> Date vérifiée par le code de contrôle.${memberHint} Vérifiez puis enregistrez.` }
    : { kind: 'warn', html: `⚠️ <strong>Lecture incertaine</strong> : <strong>vérifiez bien la date</strong> avec le document.${memberHint}` });
}

$('#list').addEventListener('click', (e) => {
  const card = e.target.closest('.doc');
  if (card) openForm(docs.find((d) => d.id === card.dataset.id));
});
document.querySelectorAll('.stat').forEach((b) =>
  b.addEventListener('click', () => {
    filterStatus = filterStatus === b.dataset.filter ? '' : b.dataset.filter;
    render();
  })
);
$('#f-member').addEventListener('change', (e) => {
  filterMember = e.target.value;
  render();
});
$('#btn-clear-filter').addEventListener('click', () => {
  filterStatus = '';
  filterMember = '';
  render();
});

/* ---------- Export agenda (.ics) ---------- */

function icsDate(d) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function icsEvent(uidStr, date, summary, description, alarms) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uidStr}@awra9i`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${icsDate(date)}`,
    `DTEND;VALUE=DATE:${icsDate(next)}`,
    `SUMMARY:${icsEscape(summary)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    'TRANSP:TRANSPARENT',
  ];
  for (const trig of alarms) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, `TRIGGER:${trig}`, 'END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines.join('\r\n');
}

$('#btn-ics').addEventListener('click', () => {
  const t = today();
  const upcoming = docs.filter((d) => parseDate(d.expiry) >= t);
  if (!upcoming.length) {
    alert("Aucun document à venir à ajouter à l'agenda.");
    return;
  }
  const events = [];
  for (const d of upcoming) {
    const exp = parseDate(d.expiry);
    const start = addMonths(exp, -d.lead);
    const startDate = start < t ? t : start;
    const desc = `${docTitle(d)}\nExpire le ${fmtDate(exp)}.${d.note ? '\n' + d.note : ''}`;
    // Rappel de début de renouvellement (9h le jour J), puis 2 semaines plus tard.
    events.push(icsEvent(`${d.id}-renew`, startDate, `🔔 Renouveler : ${docTitle(d)}`, desc, ['PT9H', 'P14DT9H']));
    // Jour d'expiration, avec rappels 1 mois et 1 semaine avant.
    events.push(icsEvent(`${d.id}-expiry`, exp, `⛔ Expiration : ${docTitle(d)}`, desc, ['-P29DT15H', '-P6DT15H']));
  }
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Awraqi//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR'].join('\r\n');
  download(`awraqi-rappels-${icsDate(t)}.ics`, ics, 'text/calendar;charset=utf-8');
});

/* ---------- Sauvegarde / restauration ---------- */

function download(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#btn-export').addEventListener('click', () => {
  const payload = { app: 'awra9i', version: 1, exportedAt: new Date().toISOString(), docs };
  download(`awraqi-sauvegarde-${icsDate(today())}.json`, JSON.stringify(payload, null, 2), 'application/json');
});

$('#file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.docs;
    if (!Array.isArray(list)) throw new Error('format');
    const clean = list
      .filter((d) => d && typeof d.member === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.expiry))
      .map((d) => ({
        id: String(d.id || uid()),
        member: d.member.trim(),
        type: DOC_TYPES.some((t) => t.id === d.type) ? d.type : 'autre',
        custom: String(d.custom || (DOC_TYPES.some((t) => t.id === d.type) ? '' : d.type || '')),
        expiry: d.expiry,
        lead: Math.max(0, parseInt(d.lead, 10) || 0),
        note: String(d.note || ''),
      }));
    const replace = docs.length === 0 || confirm(
      `${clean.length} document(s) trouvé(s).\n\nOK = remplacer les données actuelles\nAnnuler = fusionner avec les données actuelles`
    );
    if (replace) {
      docs = clean;
    } else {
      const byId = new Map(docs.map((d) => [d.id, d]));
      clean.forEach((d) => byId.set(d.id, d));
      docs = [...byId.values()];
    }
    saveDocs();
    render();
  } catch {
    alert("Ce fichier n'est pas une sauvegarde Awraqi valide.");
  }
});

render();

/* ---------- Navigation : page « Rappels & sauvegarde » ---------- */

function route() {
  const onTools = location.hash === '#outils';
  $('#page-tools').hidden = !onTools;
  document.querySelector('main').hidden = onTools;
  $('.actionbar').hidden = onTools;
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
$('#btn-back').addEventListener('click', (e) => {
  e.preventDefault();
  if (history.length > 1 && location.hash === '#outils') history.back();
  else location.hash = '';
});
route();

/* ---------- PWA : installation & hors ligne ---------- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Demande au navigateur de ne pas effacer les données locales.
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvent = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  $('#btn-install').hidden = false;
});
$('#btn-install').addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  $('#btn-install').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });

// iPhone / iPad : pas de bouton d'installation, on affiche l'astuce.
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let iosTipClosed = false;
try { iosTipClosed = localStorage.getItem('awraqi.iosTipClosed') === '1'; } catch {}
if (isIOS && !isStandalone && !iosTipClosed) $('#ios-tip').hidden = false;
$('#btn-ios-close').addEventListener('click', () => {
  $('#ios-tip').hidden = true;
  try { localStorage.setItem('awraqi.iosTipClosed', '1'); } catch {}
});
