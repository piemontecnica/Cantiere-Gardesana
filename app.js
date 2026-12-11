/* Gestione operativa del cantiere 26_071 Gardesana — webapp statica (Leaflet + IndexedDB + Service Worker).
 * Tutto resta nel telefono: le registrazioni si riuniscono inviando e importando file.
 * La sezione "Progetto definitivo" riprende la webapp del sopralluogo (stessi dati, simboli e tavole PDF). */
'use strict';

const D = window.CANTIERE;
const CONF = window.CONFIG || {};
const PRJ = window.PROGETTO || {};
const CFG = {
  commessa: '26_071',
  center: [45.5419, 10.7199],
  zoom: 14,
  tavoleBounds: [[45.5150, 10.7070], [45.5690, 10.7330]],
  generaleBounds: [[45.5398, 10.7015], [45.5708, 10.7329]],
  lat0: 45.54,
  maxDistTratta: 60, // oltre questa distanza dall'asse il punto è "fuori tratta"
};
const TILE_CACHE = 'cant-tiles-v1';

/* ---------------- utilità ---------------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n, l = 2) => String(n).padStart(l, '0');
const fmtM = m => m >= 1000 ? (m / 1000).toFixed(2).replace('.', ',') + ' km' : Math.round(m) + ' m';
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}
function lineLength(latlngs) {
  let d = 0;
  for (let i = 1; i < latlngs.length; i++) d += L.latLng(latlngs[i - 1]).distanceTo(latlngs[i]);
  return d;
}
/* localStorage con prefisso: la webapp del sopralluogo può stare sullo stesso sito (github.io) senza mescolare le impostazioni */
const LSP = 'cant26071_';
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(LSP + k); if (v === null) localStorage.removeItem(LSP + k); else localStorage.setItem(LSP + k, v); } catch (e) { return null; } }
function lsJson(k, v) { if (v === undefined) { try { return JSON.parse(ls(k) || 'null'); } catch (e) { return null; } } ls(k, JSON.stringify(v)); }
const uid = p => p + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
function isoDay(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const today = () => isoDay();
function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoDay(new Date(y, m - 1, d + n)); }
const GG = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
function fmtDay(iso, long = true) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d);
  return (long ? GG[dt.getDay()] + ' ' : '') + `${pad(d)}/${pad(m)}/${y}`;
}
const fmtTime = ts => ts ? new Date(ts).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '';
function fmtPk(m) {
  if (m === null || m === undefined || m === '' || isNaN(m)) return '';
  m = Math.round(+m); const km = Math.floor(m / 1000), r = m - km * 1000;
  return `${km}+${pad(r, 3)}`;
}
const num = v => (v === '' || v === null || v === undefined || isNaN(+String(v).replace(',', '.'))) ? null : +String(v).replace(',', '.');
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const device = ls('disp') || (ls('disp', uid('D')), ls('disp'));

/* ---------------- geometria: tratte e progressive ---------------- */
const PHI0 = CFG.lat0 * Math.PI / 180;
const MY = 111132.954 - 559.822 * Math.cos(2 * PHI0) + 1.175 * Math.cos(4 * PHI0);
const MX = 111412.84 * Math.cos(PHI0) - 93.5 * Math.cos(3 * PHI0);
const xy = (lat, lng) => [(lng - 10.72) * MX, (lat - CFG.lat0) * MY];
const TR = D.tratte.map(t => {
  const P = t.coords.map(c => xy(c[0], c[1])); const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = cum[cum.length - 1];
  return Object.assign({}, t, { P, cum, k: t.L / len }); // k riporta le lunghezze a quelle del GIS (UTM 32N)
});
const trById = Object.fromEntries(TR.map(t => [t.id, t]));
function projOn(t, lat, lng) {
  const [x, y] = xy(lat, lng); let best = { d: Infinity, s: 0 };
  for (let i = 1; i < t.P.length; i++) {
    const [ax, ay] = t.P[i - 1], [bx, by] = t.P[i]; const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    let u = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
    const px = ax + u * dx, py = ay + u * dy, d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { d, s: (t.cum[i - 1] + u * Math.sqrt(L2)) * t.k };
  }
  return best;
}
function nearestTratta(lat, lng) {
  let best = null;
  for (const t of TR) { const p = projOn(t, lat, lng); if (!best || p.d < best.d) best = { t, d: p.d, s: p.s }; }
  return best;
}
/* punto alla progressiva s (m) lungo la tratta */
function pointAt(t, s) {
  const sl = Math.max(0, Math.min(s / t.k, t.cum[t.cum.length - 1]));
  for (let i = 1; i < t.cum.length; i++) if (t.cum[i] >= sl) {
    const u = (sl - t.cum[i - 1]) / ((t.cum[i] - t.cum[i - 1]) || 1), a = t.coords[i - 1], b = t.coords[i];
    return [+(a[0] + u * (b[0] - a[0])).toFixed(7), +(a[1] + u * (b[1] - a[1])).toFixed(7)];
  }
  return t.coords[t.coords.length - 1];
}

const siteById = Object.fromEntries(D.siti.map(s => [s.id, s]));
const LAVOR = D.lavorazioni.slice();
const lavById = () => Object.fromEntries(LAVOR.map(l => [l.id, l]));

/* ---------------- IndexedDB ---------------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('cantiere_' + CFG.commessa, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('reg', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(mode, fn) {
    return new Promise((res, rej) => {
      if (!this.db) return res(null);
      const t = this.db.transaction('reg', mode); const s = t.objectStore('reg'); const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error);
    });
  },
  all() { return this.tx('readonly', s => s.getAll()); },
  put(v) { return this.tx('readwrite', s => s.put(v)); },
  putMany(arr) { return this.tx('readwrite', s => arr.forEach(v => s.put(v))); },
  delMany(ids) { return this.tx('readwrite', s => ids.forEach(id => s.delete(id))); },
  clear() { return this.tx('readwrite', s => s.clear()); },
};
const REC = new Map();
const recs = () => [...REC.values()].filter(r => !r.eliminato);
const recsOfDay = day => recs().filter(r => r.data === day);
const daInviare = () => { const t = +ls('lastExport') || 0; return [...REC.values()].filter(r => !r.esempio && (r.agg || 0) > t).length; };

/* ---------------- anagrafica (data/anagrafica.js + aggiunte e disattivazioni fatte sul telefono) ---------------- */
const ANAG_BASE = window.ANAGRAFICA || { personale: [], mezzi: [] };
let ANAG_NEW = lsJson('anagNew') || { personale: [], mezzi: [] };
let ANAG_OFF = lsJson('anagOff') || {}; // id -> 'SI' | 'NO' (attivo)
function anagAll(k) {
  const ids = new Set(ANAG_BASE[k].map(a => a.id));
  return ANAG_BASE[k].concat(ANAG_NEW[k].filter(a => !ids.has(a.id))).map(a => ANAG_OFF[a.id] ? Object.assign({}, a, { attivo: ANAG_OFF[a.id] }) : a);
}
const isActive = a => !/^(no|n|0|false)$/i.test(String(a.attivo ?? 'SI').trim());
function saveAnag() { lsJson('anagNew', ANAG_NEW); lsJson('anagOff', ANAG_OFF); }
function persLabel(p) { return p.nome || '(senza nome)'; }
function persSub(p) { return [p.qualifica, p.impresa].filter(Boolean).join(' · '); }
function mezLabel(m) { return m.descr || m.cat || '(mezzo)'; }
function mezSub(m) { return [m.cat !== m.descr ? m.cat : '', m.targa, m.impresa].filter(Boolean).join(' · '); }
function refreshPrepostiList() {
  const names = [...new Set(anagAll('personale').filter(isActive).sort((a, b) => (/prepost|capo/i.test(b.qualifica) - /prepost|capo/i.test(a.qualifica)) || persLabel(a).localeCompare(persLabel(b))).map(persLabel))];
  $('#dlPreposti').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
}

/* ---------------- mappa ---------------- */
const map = L.map('map', { zoomControl: true, maxZoom: 22, attributionControl: true,
  rotate: true, touchRotate: true, bearing: 0, rotateControl: { closeOnZeroBearing: false, position: 'topleft' } }).setView(CFG.center, CFG.zoom);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
const rp = map.getPane('rotatePane') || undefined;
map.createPane('tavole', rp).style.zIndex = 250;
map.createPane('vett', rp).style.zIndex = 420;
map.createPane('siti', rp).style.zIndex = 425;
map.createPane('tratte', rp).style.zIndex = 430;

const basi = {
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 22, maxNativeZoom: 19, attribution: 'Ortofoto &copy; Esri, Maxar, Earthstar Geographics' }),
  osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 22, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap contributors' }),
};
let baseCur = null;
function setBase(k) {
  if (baseCur) map.removeLayer(baseCur);
  baseCur = basi[k] || null; if (baseCur) baseCur.addTo(map);
  document.querySelectorAll('#baseSeg button').forEach(b => b.classList.toggle('on', b.dataset.base === k));
  ls('base', k);
}
setBase(ls('base') || 'sat');
document.querySelectorAll('#baseSeg button').forEach(b => (b.onclick = () => setBase(b.dataset.base)));

/* ================= PROGETTO DEFINITIVO (dalla webapp del sopralluogo) ================= */
const tavole = L.tileLayer('tiles/tavole/{z}/{x}/{y}.webp', {
  pane: 'tavole', minZoom: 12, minNativeZoom: 13, maxNativeZoom: 20, maxZoom: 22, bounds: CFG.tavoleBounds,
  opacity: 0.85, attribution: 'Tavole di progetto B-14÷B-46', errorTileUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
const generale = L.tileLayer('tiles/generale/{z}/{x}/{y}.webp', {
  pane: 'tavole', minZoom: 11, minNativeZoom: 12, maxNativeZoom: 18, maxZoom: 22, bounds: CFG.generaleBounds,
  opacity: 0.9, errorTileUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
tavole.addTo(map);

/* layer vettoriali (simbologia dal progetto QGIS Gardesana.qgz) */
const POZZ_COL = {
  'Pozzetto di CALMA': '#30123b', 'Pozzetto di ISPEZIONE': '#4686fb', 'Pozzetto di MANOVRA CON SARACINESCA': '#1be5b5',
  'Pozzetto di SCARICO CON SARACINESCA': '#a4fc3c', 'Pozzetto di SCARICO SEMPLICE': '#fbb938',
  'Pozzetto di SFIATO CON SARACINESCA': '#e3440a', 'Pozzetto di SFIATO SEMPLICE': '#7a0403',
};
/* simboli impianti (come planimetria generale B-4: cerchio con triangolo) e vasche (quadrato blu) */
const IMP_STY = {
  nuovo: { label: 'Nuovo impianto di sollevamento', fill: '#e03131', stroke: '#7a0a0a' },
  adeguare: { label: 'Impianto esistente da adeguare', fill: '#d63cc8', stroke: '#6b1563', halo: '#8fe3ee' },
  esistente: { label: 'Impianto esistente', fill: '#d63cc8', stroke: '#6b1563' },
  vasca: { label: 'Vasca (calma, rompitratta)', fill: '#1c7ed6', stroke: '#0b3d73' },
};
function impClass(t = '') {
  if (/vasca/i.test(t)) return 'vasca';
  if (/nuov/i.test(t)) return 'nuovo';
  if (/potenz|adegu/i.test(t)) return 'adeguare';
  return 'esistente';
}
function impSvg(k, s = 28) {
  const st = IMP_STY[k];
  if (k === 'vasca') return `<svg width="${s}" height="${s}" viewBox="0 0 28 28"><rect x="3" y="3" width="22" height="22" rx="4" fill="${st.fill}" stroke="${st.stroke}" stroke-width="2"/><path d="M7 12c2-2 3-2 5 0s3 2 5 0 3-2 5 0M7 18c2-2 3-2 5 0s3 2 5 0 3-2 5 0" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `<svg width="${s}" height="${s}" viewBox="0 0 28 28">${st.halo ? `<circle cx="14" cy="14" r="13" fill="${st.halo}" stroke="#5aa9b5" stroke-width="1"/>` : ''}<circle cx="14" cy="14" r="${st.halo ? 9.5 : 11}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="2"/><path d="M14 ${st.halo ? 8 : 7}l${st.halo ? 5.5 : 6.5} ${st.halo ? 9.5 : 11}h-${st.halo ? 11 : 13}z" fill="#fff"/></svg>`;
}
function impIcon(k) { return L.divIcon({ className: 'imp-ico', html: impSvg(k), iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -12], tooltipAnchor: [12, 0] }); }
/* simboli camere e pozzetti (legenda tavola B-13); ispezione e calma non sono in legenda: simboli coerenti */
const PZ_R = '#e00000', PZ_D = '#8a0000';
const PZ_VALVE = x => `<path d="M${x} 7v10l5-5zM${x + 10} 7v10l-5-5z" fill="${PZ_R}" stroke="${PZ_D}" stroke-width="1" stroke-linejoin="round"/>`;
const PZ_SFIATO = `<path d="M8 6.5V3" stroke="${PZ_D}" stroke-width="1.2"/><path d="M5.6 3.6 8 0.8l2.4 2.8z" fill="#fff" stroke="${PZ_D}" stroke-width="1"/><circle cx="8" cy="12" r="5.5" fill="#fff" stroke="${PZ_D}" stroke-width="1.2"/><path d="M2.5 12a5.5 5.5 0 0 0 11 0z" fill="${PZ_R}" stroke="${PZ_D}" stroke-width="1.2"/>`;
const PZ_SCARICO = `<circle cx="8" cy="12" r="5.5" fill="${PZ_R}" stroke="${PZ_D}" stroke-width="1.2"/><path d="M8 17.5v2.3" stroke="${PZ_D}" stroke-width="1.2"/><path d="M5.6 19.8h4.8L8 23.2z" fill="${PZ_R}" stroke="${PZ_D}" stroke-width="1"/>`;
const POZZ_SYM = {
  'Pozzetto di MANOVRA CON SARACINESCA': { w: 12, ax: 6, g: PZ_VALVE(1) },
  'Pozzetto di SFIATO CON SARACINESCA': { w: 28, ax: 8, g: PZ_SFIATO + PZ_VALVE(16) },
  'Pozzetto di SFIATO SEMPLICE': { w: 16, ax: 8, g: PZ_SFIATO },
  'Pozzetto di SCARICO CON SARACINESCA': { w: 28, ax: 8, g: PZ_SCARICO + PZ_VALVE(16) },
  'Pozzetto di SCARICO SEMPLICE': { w: 16, ax: 8, g: PZ_SCARICO },
  'Pozzetto di ISPEZIONE': { w: 16, ax: 8, g: `<circle cx="8" cy="12" r="6" fill="#fff" stroke="${PZ_R}" stroke-width="2"/><circle cx="8" cy="12" r="2.2" fill="${PZ_R}"/>` },
  'Pozzetto di CALMA': { w: 16, ax: 8, g: `<rect x="1.5" y="5.5" width="13" height="13" rx="2" fill="#fff" stroke="${PZ_R}" stroke-width="2"/><path d="M4 12.5c1.3-1.4 2.2-1.4 3.5 0s2.2 1.4 3.5 0" fill="none" stroke="${PZ_R}" stroke-width="1.6" stroke-linecap="round"/>` },
};
const PZ_K = 1.25; // scala dei simboli sulla mappa
function pozzSvg(cls, k = PZ_K) {
  const s = POZZ_SYM[cls] || POZZ_SYM['Pozzetto di ISPEZIONE'];
  return `<svg width="${s.w * k}" height="${24 * k}" viewBox="0 0 ${s.w} 24">${s.g}</svg>`;
}
function pozzIcon(cls) {
  const s = POZZ_SYM[cls] || POZZ_SYM['Pozzetto di ISPEZIONE'];
  return L.divIcon({ className: 'pz-ico', html: pozzSvg(cls), iconSize: [s.w * PZ_K, 24 * PZ_K], iconAnchor: [s.ax * PZ_K, 12 * PZ_K], popupAnchor: [0, -10] });
}
const CHIUS_COL = { 'chiusura completa strada comunale': '#ff0003' }; // altri: arancio
const VEC = [
  { id: 'tub_ghisa', file: 'tub_ghisa', label: 'Condotta in progetto – Ghisa DN600', type: 'line',
    styles: [{ color: '#000', weight: 6 }, { color: '#ff0000', weight: 3.5 }] },
  { id: 'tub_prfv', file: 'tub_prfv', label: 'Condotta in progetto – PRFV', type: 'line', styles: [{ color: '#1ce400', weight: 5 }] },
  { id: 'tub_pead', file: 'tub_pead', label: 'Condotta in progetto – PEAD', type: 'line', styles: [{ color: '#0043d1', weight: 5 }] },
  { id: 'tub_esistenti', file: 'tub_esistenti', label: 'Tubazioni esistenti', type: 'line', styles: [{ color: '#ff00e9', weight: 4.5 }] },
  { id: 'chiusure', file: 'chiusure', label: 'Chiusure e deviazioni', type: 'line', cat: 'Stato',
    styleFn: p => [{ color: CHIUS_COL[p.Stato] || '#ff9000', weight: 5 }],
    legend: [['chiusura completa strada comunale', '#ff0003'], ['senso unico / alternato', '#ff9000']] },
  { id: 'viab_alt', file: 'viab_alt', label: 'Viabilità alternativa', type: 'line',
    styles: [{ color: '#b2df8a', weight: 6 }, { color: '#0e9c43', weight: 2, dashArray: '8 4 2 4' }] },
  { id: 'pozzetti', file: 'pozzetti', label: 'Camere e pozzetti', type: 'point', cat: 'classificazione',
    legendSvg: Object.keys(POZZ_SYM).map(k => [k.replace('Pozzetto di ', ''), pozzSvg(k, 0.9)]) },
  { id: 'impianti', file: 'impianti', label: 'Impianti e vasche', type: 'point',
    legendSvg: Object.keys(IMP_STY).map(k => [IMP_STY[k].label, impSvg(k, 18)]) },
];

const vecLayers = {};
const vecData = {};

function popupHtml(title, props, extra = '', after = '') {
  const rows = Object.entries(props).filter(([k, v]) => v !== null && v !== '' && k !== 'Lunghezza')
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('');
  return `<h4>${esc(title)}</h4><table>${rows}${extra}</table>${after}`;
}

/* tavole PDF collegate agli elementi (data/documenti.json, file in docs/) */
const DOCS_CACHE = 'cant-docs-v1';
let DOCS = { tavole: {}, collegamenti: {} };
async function loadDocs() {
  if (PRJ.documenti) DOCS = PRJ.documenti;
  const all = Object.values(DOCS.tavole);
  const n = all.length, mb = all.reduce((s, d) => s + d.mb, 0);
  const info = $('#docsInfo'); if (info) info.textContent = `${n} tavole PDF di impianti, vasche e pozzetti (~${Math.round(mb)} MB).`;
  refreshDocsState();
}
function docsHtml(group, key, ll) {
  let codes = (DOCS.collegamenti[group] || {})[key] || [];
  if (ll && DOCS.per_posizione) for (const r of DOCS.per_posizione) {
    if (r.gruppo === group && L.latLng(r.lat, r.lon).distanceTo(ll) <= (r.raggio_m || 10)) codes = [...r.tavole, ...codes];
  }
  codes = [...new Set(codes)];
  if (!codes.length) return '';
  const items = codes.map(c => DOCS.tavole[c]).filter(Boolean).map(d => {
    const code = d.file.replace(/^docs\//, '').split('_')[0];
    return `<li><a href="${esc(d.file)}" target="_blank" rel="noopener" data-doc="${esc(d.file)}"><b>${esc(code)}</b> ${esc(d.titolo)}</a><span class="dmeta">${String(d.mb).replace('.', ',')} MB<i class="dok" title="Disponibile offline"></i></span></li>`;
  }).join('');
  return `<div class="docs"><div class="docs-h">Tavole di riferimento</div><ul>${items}</ul></div>`;
}
async function markCached(root) {
  if (!('caches' in window)) return;
  const c = await caches.open(DOCS_CACHE);
  for (const a of root.querySelectorAll('a[data-doc]')) {
    const hit = await c.match(a.dataset.doc);
    a.parentElement.classList.toggle('cached', !!hit);
  }
}
async function refreshDocsState() {
  if (!('caches' in window)) return;
  const c = await caches.open(DOCS_CACHE);
  const files = Object.values(DOCS.tavole).map(d => d.file);
  let n = 0; for (const f of files) if (await c.match(f)) n++;
  const st = $('#docsState'); if (st) st.textContent = files.length ? `Offline: ${n} / ${files.length} tavole sul dispositivo` : '';
}


async function loadVectors() {
  for (const v of VEC) {
    try {
      const gj = PRJ[v.file]; if (!gj) throw new Error('dati mancanti');
      vecData[v.id] = gj;
      let lyr;
      if (v.type === 'line') {
        const groups = [];
        const sfn = v.styleFn || (() => v.styles);
        const nPass = Math.max(...gj.features.map(f => sfn(f.properties).length));
        for (let i = 0; i < nPass; i++) {
          groups.push(L.geoJSON(gj, {
            pane: 'vett',
            style: f => Object.assign({ lineCap: 'round', lineJoin: 'round', opacity: 1 }, sfn(f.properties)[i] || { opacity: 0, weight: 0 }),
            onEachFeature: (f, l) => {
              const len = lineLength(l.getLatLngs().flat(2));
              l.bindPopup(popupHtml(v.label, f.properties, `<tr><td>Lunghezza</td><td><b>${fmtM(len)}</b></td></tr>`));
            },
          }));
        }
        lyr = L.layerGroup(groups);
      } else if (v.id === 'pozzetti') {
        lyr = L.geoJSON(gj, {
          pane: 'vett',
          pointToLayer: (f, ll) => L.marker(ll, { icon: pozzIcon(f.properties.classificazione) }),
          onEachFeature: (f, l) => l.bindPopup(popupHtml(f.properties.classificazione || 'Pozzetto', { Tipologia: f.properties.Tipologia, Note: f.properties.Note }, '', docsHtml('pozzetti', f.properties.classificazione, L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]))), { maxWidth: 320, maxHeight: 380, autoPanPaddingTopLeft: [10, 120], autoPanPaddingBottomRight: [70, 40] }),
        });
      } else {
        lyr = L.geoJSON(gj, {
          pane: 'vett',
          pointToLayer: (f, ll) => L.marker(ll, { icon: impIcon(impClass(f.properties.Tipologia)) })
            .bindTooltip(f.properties.Tipologia || '', { permanent: true, direction: 'right', offset: [4, 0], className: 'foglio-lbl' }),
          onEachFeature: (f, l) => l.bindPopup(popupHtml(f.properties.Tipologia || 'Impianto', { Note: f.properties.Note }, '', docsHtml('impianti', f.properties.Tipologia, L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]))), { maxWidth: 320, maxHeight: 380, autoPanPaddingTopLeft: [10, 120], autoPanPaddingBottomRight: [70, 40] }),
        });
      }
      vecLayers[v.id] = lyr;
      if (ls('vis_' + v.id) !== '0') lyr.addTo(map);
    } catch (e) { console.warn('Layer non caricato', v.id, e); }
  }
  buildLegend();
}

function symSvg(v) {
  if (v.id === 'pozzetti') return `<svg width="34" height="18" viewBox="-9 0 34 24">${POZZ_SYM['Pozzetto di SCARICO CON SARACINESCA'].g}</svg>`;
  if (v.id === 'impianti') return `<span style="display:inline-grid;width:34px;place-items:center">${impSvg('nuovo', 18)}</span>`;
  if (v.type === 'point') {
    const c = '#4686fb';
    return `<svg width="34" height="16"><circle cx="17" cy="8" r="6" fill="${c}" stroke="${v.id === 'impianti' ? '#232323' : '#801119'}" stroke-width="1.5"/></svg>`;
  }
  const st = v.styles || v.styleFn({});
  return `<svg width="34" height="16">${st.map(s => `<line x1="2" y1="8" x2="32" y2="8" stroke="${s.color}" stroke-width="${Math.min(s.weight, 7)}" stroke-linecap="round" ${s.dashArray ? `stroke-dasharray="${s.dashArray}"` : ''}/>`).join('')}</svg>`;
}
function buildLegend() {
  const box = $('#legendVec'); box.innerHTML = '';
  for (const v of VEC) {
    if (!vecLayers[v.id]) continue;
    const on = map.hasLayer(vecLayers[v.id]);
    const row = document.createElement('label'); row.className = 'row';
    row.innerHTML = `<input type="checkbox" ${on ? 'checked' : ''}><span class="sym">${symSvg(v)}</span><span>${esc(v.label)}</span>`;
    row.querySelector('input').onchange = e => {
      e.target.checked ? vecLayers[v.id].addTo(map) : map.removeLayer(vecLayers[v.id]);
      ls('vis_' + v.id, e.target.checked ? '1' : '0');
    };
    box.appendChild(row);
    if (v.legendSvg) {
      const sub = document.createElement('div'); sub.className = 'sub';
      sub.innerHTML = v.legendSvg.map(([l, svg]) => `<div class="row"><span class="sym" style="width:34px;display:inline-grid;place-items:center">${svg}</span>${esc(l)}</div>`).join('');
      box.appendChild(sub);
    }
    if (v.legend) {
      const sub = document.createElement('div'); sub.className = 'sub';
      sub.innerHTML = v.legend.map(([l, c]) => `<div class="row"><span class="sym">${v.type === 'point'
        ? `<svg width="34" height="16"><circle cx="17" cy="8" r="5" fill="${c}" stroke="#801119" stroke-width="1.2"/></svg>`
        : `<svg width="34" height="16"><line x1="2" y1="8" x2="32" y2="8" stroke="${c}" stroke-width="5"/></svg>`}</span>${esc(l)}</div>`).join('');
      box.appendChild(sub);
    }
  }
}


/* fogli (quadro d'unione) */
let fogliGJ = null, fogliLyr = null;
async function loadFogli() {
  fogliGJ = PRJ.fogli; if (!fogliGJ) return;
  fogliGJ.features.sort((a, b) => a.properties.tavola.localeCompare(b.properties.tavola, 'it', { numeric: true }));
  fogliLyr = L.geoJSON(fogliGJ, {
    pane: 'vett', interactive: false,
    style: { color: '#fff', weight: 2, dashArray: '6 4', fill: false },
    onEachFeature: (f, l) => l.bindTooltip(f.properties.tavola, { permanent: true, direction: 'center', className: 'foglio-lbl' }),
  });
  const sel = $('#gotoFoglio');
  fogliGJ.features.forEach((f, i) => { const o = document.createElement('option'); o.value = i; o.textContent = 'Tavola ' + f.properties.tavola; sel.appendChild(o); });
  sel.onchange = () => {
    if (sel.value === '') return;
    const f = fogliGJ.features[+sel.value];
    map.fitBounds(L.geoJSON(f).getBounds(), { padding: [20, 20] });
    if (!map.hasLayer(tavole)) { tavole.addTo(map); $('#lyTavole').checked = true; }
    closePanels(); sel.value = '';
  };
  if (ls('vis_fogli') === '1') { fogliLyr.addTo(map); $('#lyFogli').checked = true; }
  updateCoordbar();
}
function pointInRing(pt, ring) {
  let x = pt[0], y = pt[1], inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function foglioAt(lat, lng) {
  if (!fogliGJ) return '';
  return fogliGJ.features.filter(f => {
    const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polys.some(p => pointInRing([lng, lat], p[0]));
  }).map(f => f.properties.tavola).join(' / ');
}
function bindToggle(chk, lyr, key) {
  $(chk).onchange = e => { const l = lyr(); if (!l) return; e.target.checked ? l.addTo(map) : map.removeLayer(l); ls('vis_' + key, e.target.checked ? '1' : '0'); };
}
bindToggle('#lyTavole', () => tavole, 'tavole');
bindToggle('#lyGenerale', () => generale, 'generale');
bindToggle('#lyFogli', () => fogliLyr, 'fogli');
if (ls('vis_tavole') === '0') { map.removeLayer(tavole); $('#lyTavole').checked = false; }
if (ls('vis_generale') === '1') { generale.addTo(map); $('#lyGenerale').checked = true; }
function bindOpacity(inp, out, lyr, key) {
  const v0 = +(ls('op_' + key) || $(inp).value);
  $(inp).value = v0; $(out).textContent = v0 + '%'; lyr.setOpacity(v0 / 100);
  $(inp).oninput = e => { const v = +e.target.value; lyr.setOpacity(v / 100); $(out).textContent = v + '%'; ls('op_' + key, v); };
}
bindOpacity('#opTavole', '#opTavoleV', tavole, 'tavole');
bindOpacity('#opGenerale', '#opGeneraleV', generale, 'generale');

/* scarico per uso offline di planimetrie e tavole PDF */
$('#btnOffline').onclick = async () => {
  if (!('caches' in window)) return toast('Il browser non supporta la cache offline');
  const btn = $('#btnOffline'); btn.disabled = true;
  const prog = $('#offlineProg'); prog.hidden = false;
  try {
    const list = PRJ.tilesOffline || [];
    const urls = list.map(t => `tiles/tavole/${t}.webp`);
    const gen = [];
    for (let z = 12; z <= 17; z++) { // planimetria generale fino a z17
      const b = L.latLngBounds(CFG.generaleBounds);
      const p1 = map.project(b.getNorthWest(), z).divideBy(256).floor(), p2 = map.project(b.getSouthEast(), z).divideBy(256).floor();
      for (let x = p1.x; x <= p2.x; x++) for (let y = p1.y; y <= p2.y; y++) gen.push(`tiles/generale/${z}/${x}/${y}.webp`);
    }
    const all = urls.concat(gen);
    const cache = await caches.open(TILE_CACHE);
    let done = 0, i = 0;
    const upd = () => { prog.firstElementChild.style.width = (100 * done / all.length) + '%'; prog.lastElementChild.textContent = `${done} / ${all.length}`; };
    const worker = async () => {
      while (i < all.length) {
        const u = all[i++];
        try { if (!(await cache.match(u))) { const r = await fetch(u); if (r.ok) await cache.put(u, r); } } catch (e) { }
        done++; if (done % 25 === 0) upd();
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker)); upd();
    toast('Planimetrie disponibili offline'); ls('offlineDone', Date.now());
  } catch (e) { toast('Download interrotto: ' + e.message); }
  btn.disabled = false;
};
$('#btnDocsOffline').onclick = async () => {
  if (!('caches' in window)) return toast('Il browser non supporta la cache offline');
  const btn = $('#btnDocsOffline'); btn.disabled = true;
  const prog = $('#docsProg'); prog.hidden = false;
  const files = Object.values(DOCS.tavole).map(d => d.file);
  const cache = await caches.open(DOCS_CACHE);
  let done = 0, err = 0;
  const upd = () => { prog.firstElementChild.style.width = (100 * done / files.length) + '%'; prog.lastElementChild.textContent = `${done} / ${files.length}`; };
  upd();
  for (const f of files) {
    try { if (!(await cache.match(f))) { const r = await fetch(f); if (r.ok) await cache.put(f, r); else err++; } } catch (e) { err++; }
    done++; upd();
  }
  toast(err ? `Scaricate ${files.length - err} tavole, ${err} non riuscite: riprova con rete migliore` : 'Tavole disponibili offline', 4000);
  btn.disabled = false; refreshDocsState();
};
map.on('popupopen', e => { const el = e.popup.getElement(); if (el && el.querySelector('a[data-doc]')) markCached(el); });

/* ---------------- visualizzatore tavole PDF (pdf.js + Leaflet, zoom e pan con le dita) ---------------- */
let pdfjsP = null;
function loadPdfJs() {
  if (!pdfjsP) pdfjsP = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'lib/pdfjs/pdf.min.js';
    sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdfjs/pdf.worker.min.js'; res(window.pdfjsLib); };
    sc.onerror = () => { pdfjsP = null; rej(new Error('visualizzatore non disponibile')); };
    document.head.appendChild(sc);
  });
  return pdfjsP;
}
const PV = { map: null, doc: null, page: null, n: 1, layer: null, open: false, token: 0 };
function pvMsg(t) { const m = $('#pvMsg'); m.textContent = t || ''; m.hidden = !t; }
const PdfTiles = L.GridLayer.extend({
  createTile(coords, done) {
    const ts = this.getTileSize(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = document.createElement('canvas'); cv.width = ts.x * dpr; cv.height = ts.y * dpr;
    const page = this.options.page, scale = Math.pow(2, coords.z) * dpr;
    const job = () => {
      if (!cv.isConnected && cv._dropped) { done(null, cv); return Promise.resolve(); }
      const vp = page.getViewport({ scale });
      const ctx = cv.getContext('2d'), ox = -coords.x * ts.x * dpr, oy = -coords.y * ts.y * dpr;
      ctx.fillStyle = '#fff'; ctx.fillRect(ox, oy, vp.width, vp.height); // foglio bianco solo dentro la pagina
      const task = page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, ox, oy], background: 'rgba(0,0,0,0)' });
      cv._task = task;
      return task.promise.then(() => done(null, cv), () => done(null, cv));
    };
    pvQueue(job);
    return cv;
  },
});
PdfTiles.addInitHook(function () { this.on('tileunload', e => { e.tile._dropped = true; if (e.tile._task) e.tile._task.cancel(); }); });
let pvRunning = 0; const pvJobs = [];
function pvQueue(job) { pvJobs.push(job); pvPump(); }
function pvPump() {
  while (pvRunning < 2 && pvJobs.length) {
    const j = pvJobs.shift(); pvRunning++;
    j().finally(() => { pvRunning--; pvPump(); });
  }
}
async function pvShowPage(n) {
  const tk = PV.token;
  PV.n = n; $('#pvPageN').textContent = `${n} / ${PV.doc.numPages}`;
  if (PV.layer) { PV.map.removeLayer(PV.layer); PV.layer = null; } pvJobs.length = 0;
  const page = await PV.doc.getPage(n); if (tk !== PV.token) return;
  PV.page = page;
  const vp = page.getViewport({ scale: 1 });
  const b = L.latLngBounds([[-vp.height, 0], [0, vp.width]]);
  PV.layer = new PdfTiles({ page, bounds: b, noWrap: true, tileSize: 256, minZoom: -6, maxZoom: 6, maxNativeZoom: 3, minNativeZoom: -6, keepBuffer: 1, updateWhenZooming: false }).addTo(PV.map);
  PV.map.setMaxBounds(b.pad(0.5));
  PV.map.fitBounds(b, { animate: false });
  PV.map.setMinZoom(PV.map.getZoom() - 1);
  pvMsg('');
}
async function openPdf(file, title) {
  const view = $('#pdfview'); view.hidden = false; PV.open = true; const tk = ++PV.token;
  history.pushState({ pdfview: 1 }, '');
  $('#pvTitle').textContent = title; $('#pvPages').hidden = true; pvMsg('Apertura tavola…');
  if (!PV.map) {
    PV.map = L.map('pvMap', { crs: L.CRS.Simple, minZoom: -6, maxZoom: 6, zoomSnap: 0.25, zoomDelta: 0.5, attributionControl: false, bounceAtZoomLimits: false, maxBoundsViscosity: 0.8 });
  }
  PV.map.invalidateSize();
  try {
    const lib = await loadPdfJs();
    const buf = await fetch(file).then(r => { if (!r.ok) throw new Error(r.status === 504 ? 'tavola non scaricata per l\'uso offline' : 'errore ' + r.status); return r.arrayBuffer(); });
    if (tk !== PV.token) return;
    if (PV.doc) { PV.doc.destroy(); PV.doc = null; }
    PV.doc = await lib.getDocument({ data: buf, isEvalSupported: false }).promise;
    if (tk !== PV.token) return;
    $('#pvPages').hidden = PV.doc.numPages < 2;
    await pvShowPage(1);
  } catch (e) { if (tk === PV.token) pvMsg('Impossibile aprire la tavola: ' + e.message); }
}
function closePdf(fromPop) {
  if (!PV.open) return;
  PV.open = false; PV.token++; pvJobs.length = 0;
  $('#pdfview').hidden = true; pvMsg('');
  if (PV.layer) { PV.map.removeLayer(PV.layer); PV.layer = null; }
  if (PV.doc) { PV.doc.destroy(); PV.doc = null; }
  if (!fromPop && history.state && history.state.pdfview) history.back();
}
$('#pvClose').onclick = () => closePdf(false);
$('#pvPrev').onclick = () => { if (PV.doc && PV.n > 1) pvShowPage(PV.n - 1); };
$('#pvNext').onclick = () => { if (PV.doc && PV.n < PV.doc.numPages) pvShowPage(PV.n + 1); };
addEventListener('popstate', () => { if (PV.open) closePdf(true); });
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-doc]'); if (!a) return;
  if (location.protocol === 'file:') return; // app aperta con doppio clic: il PDF si apre nel visualizzatore del browser
  e.preventDefault();
  openPdf(a.dataset.doc, a.textContent.trim());
});


/* ================= CANTIERI ================= */

/* etichette solo a zoom alto */
function lblZoom() { const z = map.getZoom(), c = map.getContainer().classList; c.toggle('lbl-low', z < 15); c.toggle('lbl-vlow', z < 14); }
map.on('zoomend', lblZoom); lblZoom();

/* macro-tratte del cronoprogramma (con codice) */
const tratteLyr = L.layerGroup();
for (const t of TR) {
  L.polyline(t.coords, { pane: 'tratte', color: '#fff', weight: 2, opacity: .9, dashArray: '2 7', interactive: false }).addTo(tratteLyr);
  if (t.comp === 'PEAD' && TR.some(o => o.codice === t.codice && o.comp !== 'PEAD')) continue; // un'etichetta per tratta
  const mid = t.coords[Math.floor(t.coords.length / 2)];
  L.tooltip({ permanent: true, direction: 'right', offset: [6, 0], className: 'tr-lbl' }).setLatLng(mid).setContent(t.codice).addTo(tratteLyr);
}
if (ls('vis_tratte') !== '0') tratteLyr.addTo(map);

/* cantieri fissi */
const SITE_STY = {
  campo: { color: '#1971c2', label: 'Campo base' },
  supporto: { color: '#0c8599', label: 'Aree di supporto' },
  puntuale: { color: '#e8590c', label: 'Cantieri operativi (impianti, pozzi, vasca, spingitubo)' },
};
const sitiLyr = L.layerGroup().addTo(map);
const sitePoly = {};
for (const s of D.siti) {
  const st = SITE_STY[s.tipo];
  const p = L.polygon(s.poly, { pane: 'siti', color: st.color, weight: 3, fillColor: st.color, fillOpacity: .22 })
    .on('click', () => openSite(s.id)).addTo(sitiLyr);
  p.bindTooltip(esc(s.breve), { permanent: true, direction: 'left', offset: [-12, 0], className: 'site-lbl', interactive: false });
  sitePoly[s.id] = p;
}
const siteMk = {};
const siteIcon = (s, done) => L.divIcon({ className: `site-ico st-${s.tipo}${done ? ' done' : ''}`, iconSize: [22, 22], iconAnchor: [11, 11], html: '<i></i>' });
const siteMkLyr = L.layerGroup();
for (const s of D.siti) {
  const c = L.polygon(s.poly).getBounds().getCenter();
  siteMk[s.id] = L.marker(c, { zIndexOffset: 500, icon: siteIcon(s, false) })
    .on('click', () => { map.setView(c, 17); openSite(s.id); }).bindTooltip(esc(s.breve), { direction: 'top', offset: [0, -10] }).addTo(siteMkLyr);
}
function siteMkZoom() { map.getZoom() < 16 ? siteMkLyr.addTo(map) : map.removeLayer(siteMkLyr); }
map.on('zoomend', siteMkZoom); siteMkZoom();
function drawSites() {
  const day = recsOfDay(DAY).filter(r => r.tipo === 'fisso');
  for (const s of D.siti) {
    const rr = day.filter(r => r.sito === s.id); const p = sitePoly[s.id]; const st = SITE_STY[s.tipo];
    const n = new Set(rr.flatMap(r => (r.personale || []).map(x => x.id || x.nome))).size;
    const m = new Set(rr.flatMap(r => (r.mezzi || []).map(x => x.id || x.descr))).size;
    p.setStyle(rr.length ? { color: '#2b8a3e', fillColor: '#2b8a3e', fillOpacity: .32, weight: 4 } : { color: st.color, fillColor: st.color, fillOpacity: .22, weight: 3 });
    p.setTooltipContent(esc(s.breve) + (rr.length ? ` · ${n} pers. · ${m} mezzi` : ''));
    const el = p.getTooltip() && p.getTooltip().getElement(); if (el) el.classList.toggle('done', rr.length > 0);
    siteMk[s.id].setIcon(siteIcon(s, rr.length > 0));
  }
}

/* cantieri mobili del giorno */
const mobLyr = L.layerGroup().addTo(map);
function drawMobile() {
  mobLyr.clearLayers();
  for (const r of recsOfDay(DAY).filter(r => r.tipo === 'mobile' && r.lat)) {
    const n = (r.personale || []).length;
    const icon = L.divIcon({ className: 'mob-ico', iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30],
      html: `<div class="mob-mk"><span>${n}</span></div>` });
    if (r.lat2) L.polyline([[r.lat, r.lng], [r.lat2, r.lng2]], { color: '#d6336c', weight: 7, opacity: .85, lineCap: 'round' }).addTo(mobLyr);
    const t = trById[r.tratta];
    const mk = L.marker([r.lat, r.lng], { icon, zIndexOffset: 1000 }).addTo(mobLyr);
    mk.bindTooltip(esc(t ? `${t.codice} ${fmtPk(r.pk_da)}${r.pk_a !== null && r.pk_a !== undefined ? '–' + fmtPk(r.pk_a) : ''}` : 'fuori tratta'), { permanent: true, direction: 'right', offset: [12, -18], className: 'site-lbl' });
    mk.on('click', () => openForm(REC.get(r.id)));
  }
}
function redraw() {
  drawSites(); drawMobile(); renderDay(); updPill();
  if (!$('#panelGiornale').hidden) renderGiornale();
  if (!$('#panelSite').hidden && curSite) openSite(curSite, true);
  if (!$('#panelSettings').hidden) renderSettings();
}

/* legenda dei cantieri */
function buildLegendCantieri() {
  const lc = $('#legendCantieri');
  lc.innerHTML = Object.values(SITE_STY).map(st => `<div class="row"><span class="sym"><svg width="30" height="16"><rect x="3" y="2" width="24" height="12" rx="2" fill="${st.color}" fill-opacity=".3" stroke="${st.color}" stroke-width="2.5"/></svg></span>${esc(st.label)}</div>`).join('')
    + `<div class="row"><span class="sym"><svg width="30" height="16"><rect x="3" y="2" width="24" height="12" rx="2" fill="#2b8a3e" fill-opacity=".35" stroke="#2b8a3e" stroke-width="3"/></svg></span>Con presenze registrate nel giorno</div>`
    + `<div class="row"><span class="sym"><svg width="30" height="22" viewBox="0 0 30 22"><path d="M15 21 7 11a8 8 0 1 1 16 0Z" fill="#d6336c" stroke="#fff" stroke-width="1.5"/></svg></span>Cantiere lungo la tratta (numero = persone)</div>`;
  const row = document.createElement('label'); row.className = 'row';
  row.innerHTML = `<input type="checkbox" ${map.hasLayer(tratteLyr) ? 'checked' : ''}><span class="sym"><svg width="30" height="16"><line x1="2" y1="8" x2="28" y2="8" stroke="#555" stroke-width="2" stroke-dasharray="2 5"/></svg></span>Macro-tratte del cronoprogramma (codici)`;
  row.querySelector('input').onchange = e => { e.target.checked ? tratteLyr.addTo(map) : map.removeLayer(tratteLyr); ls('vis_tratte', e.target.checked ? '1' : '0'); };
  lc.appendChild(row);
}
buildLegendCantieri();

/* ---------------- pannelli ---------------- */
let curSite = null;
function openPanel(id) { closePanels(); $(id).hidden = false; }
function closePanels() { document.querySelectorAll('.panel').forEach(p => (p.hidden = true)); curSite = null; }
document.querySelectorAll('[data-close]').forEach(b => (b.onclick = closePanels));
$('#btnLayers').onclick = () => { openPanel('#panelLayers'); $('#panelLayers .panel-body').scrollTop = 0; };
$('#btnProgetto').onclick = () => { openPanel('#panelLayers'); $('#secProgetto').scrollIntoView({ block: 'start' }); };
$('#btnGiornale').onclick = () => { renderGiornale(true); openPanel('#panelGiornale'); };
$('#btnSettings').onclick = () => { renderSettings(); openPanel('#panelSettings'); };
$('#modePill').onclick = () => { renderSettings(); openPanel('#panelSettings'); };

/* ---------------- giorno visualizzato ---------------- */
let DAY = today();
function renderDay() {
  $('#dayTxt').textContent = fmtDay(DAY); $('#dayInp').value = DAY;
  $('#dayLbl').classList.toggle('today', DAY === today());
}
function setDay(d) { if (!d) return; DAY = d; redraw(); }
$('#dayPrev').onclick = () => setDay(addDays(DAY, -1));
$('#dayNext').onclick = () => setDay(addDays(DAY, 1));
$('#dayInp').onchange = e => setDay(e.target.value);

/* ---------------- GPS ---------------- */
let gpsWatch = null, gpsPos = null, gpsFollow = false, gpsMk = null, gpsCirc = null;
function startGps() {
  if (!('geolocation' in navigator)) { toast('GPS non disponibile su questo dispositivo'); return false; }
  if (gpsWatch !== null) return true;
  gpsWatch = navigator.geolocation.watchPosition(onGps, err => {
    toast('GPS: ' + (err.code === 1 ? 'permesso negato. Abilita la posizione per il browser.' : 'segnale non disponibile'), 4000);
    if (placing) updatePlaceBar();
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  return true;
}
function onGps(p) {
  const ll = [p.coords.latitude, p.coords.longitude]; const first = !gpsPos;
  gpsPos = { lat: ll[0], lng: ll[1], acc: p.coords.accuracy, ts: p.timestamp };
  if (!gpsMk) {
    gpsCirc = L.circle(ll, { radius: p.coords.accuracy, color: '#1c7ed6', weight: 1, fillOpacity: .12, interactive: false }).addTo(map);
    gpsMk = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1c7ed6', fillOpacity: 1, interactive: false }).addTo(map);
  } else { gpsMk.setLatLng(ll); gpsCirc.setLatLng(ll).setRadius(p.coords.accuracy); }
  if (placing && placeFollow) map.setView(ll, Math.max(map.getZoom(), 18), { animate: false });
  else if (gpsFollow || (first && !placing)) map.setView(ll, Math.max(map.getZoom(), 17));
  if (placing) updatePlaceBar();
  updateCoordbar();
}
$('#btnGps').onclick = () => {
  if (!startGps()) return;
  if (!gpsPos) { gpsFollow = true; $('#btnGps').classList.add('follow'); toast('Ricerca posizione GPS…'); return; }
  gpsFollow = !gpsFollow; $('#btnGps').classList.toggle('follow', gpsFollow);
  if (gpsFollow) map.setView([gpsPos.lat, gpsPos.lng], Math.max(map.getZoom(), 18));
};
map.on('dragstart', () => {
  if (gpsFollow) { gpsFollow = false; $('#btnGps').classList.remove('follow'); }
  if (placing) { placeFollow = false; updatePlaceBar(); }
});
function updateCoordbar() {
  const c = gpsPos && gpsFollow ? gpsPos : map.getCenter();
  const n = nearestTratta(c.lat, c.lng);
  $('#cbTratta').textContent = n && n.d <= CFG.maxDistTratta ? `${n.t.codice} pk ${fmtPk(n.s)}` : 'Tratta: –';
  $('#cbFoglio').textContent = 'Tavola: ' + (foglioAt(c.lat, c.lng) || '–');
  $('#cbAcc').textContent = gpsPos ? `GPS ± ${Math.round(gpsPos.acc)} m` : (gpsFollow ? '' : 'centro mappa');
}
map.on('moveend', updateCoordbar);

/* ---------------- cantiere mobile: posizione con GPS ---------------- */
let placing = false, placeFollow = true;
function startMobile() {
  startGps(); closePanels();
  placing = true; placeFollow = true; gpsFollow = false; $('#btnGps').classList.remove('follow');
  $('#crosshair').hidden = false; $('#placebar').hidden = false; $('#fab').hidden = true;
  if (gpsPos) map.setView([gpsPos.lat, gpsPos.lng], Math.max(map.getZoom(), 18));
  updatePlaceBar();
}
function endPlace() { placing = false; $('#crosshair').hidden = true; $('#placebar').hidden = true; $('#fab').hidden = false; }
function updatePlaceBar() {
  if (!placing) return;
  const c = map.getCenter();
  let msg;
  if (placeFollow && gpsPos) msg = `Posizione GPS <b>± ${Math.round(gpsPos.acc)} m</b>`;
  else if (placeFollow) msg = 'Ricerca posizione GPS…';
  else msg = 'Mirino spostato a mano';
  if (placeFollow && gpsPos && gpsPos.acc > 30) msg += ' · precisione bassa, attendi o sposta il mirino';
  $('#placeMsg').innerHTML = msg;
  const n = nearestTratta(c.lat, c.lng);
  $('#placeSub').innerHTML = n && n.d <= CFG.maxDistTratta
    ? `<b>${esc(n.t.codice)}</b> ${esc(n.t.dn)} · pk <b>${fmtPk(n.s)}</b> · a ${Math.round(n.d)} m dall'asse`
    : `Lontano dalle tratte${n ? ` (${Math.round(n.d)} m da ${esc(n.t.codice)})` : ''}`;
  $('#placeGps').disabled = !gpsPos;
}
map.on('move', () => { if (placing) updatePlaceBar(); });
$('#placeCancel').onclick = endPlace;
$('#placeGps').onclick = () => { if (gpsPos) { placeFollow = true; map.setView([gpsPos.lat, gpsPos.lng], Math.max(map.getZoom(), 18)); updatePlaceBar(); } };
$('#placeOk').onclick = () => {
  const c = map.getCenter(); const useGps = placeFollow && gpsPos; endPlace();
  const r = newRecord('mobile');
  Object.assign(r, { lat: +c.lat.toFixed(7), lng: +c.lng.toFixed(7), acc: useGps ? Math.round(gpsPos.acc) : null, src: useGps ? 'GPS' : 'mappa' });
  const n = nearestTratta(c.lat, c.lng);
  if (n && n.d <= CFG.maxDistTratta) Object.assign(r, { tratta: n.t.id, pk_da: Math.round(n.s), dist: Math.round(n.d) });
  r.tavola = foglioAt(c.lat, c.lng);
  openForm(r, true);
};
$('#fab').onclick = startMobile;

/* ---------------- registrazioni ---------------- */
function newRecord(tipo, sito) {
  return { id: uid('R'), tipo, data: tipo === 'mobile' ? today() : DAY, sito: sito || null, tratta: '', pk_da: null, pk_a: null, dist: null,
    lat: null, lng: null, acc: null, src: null, lat2: null, lng2: null, tavola: '',
    preposto: ls('preposto') || '', squadra: tipo === 'mobile' ? (ls('squadra') || '') : '', lavorazioni: [], metri: null, meteo: '', note: '',
    personale: [], mezzi: [], creato: Date.now(), agg: Date.now(), disp: device, eliminato: false };
}
function lastRecordFor(cur) {
  const all = recs().filter(r => r.id !== cur.id && r.data <= cur.data && (r.personale || []).length + (r.mezzi || []).length > 0);
  const same = cur.tipo === 'fisso' ? all.filter(r => r.tipo === 'fisso' && r.sito === cur.sito)
    : all.filter(r => r.tipo === 'mobile' && ((cur.preposto && r.preposto === cur.preposto) || r.disp === device));
  return same.sort((a, b) => (b.data + pad(b.agg, 15)).localeCompare(a.data + pad(a.agg, 15)))[0] || null;
}

let cur = null, curIsNew = false, delArmed = false;
function openForm(rec, isNew = false) {
  if (!rec) return;
  cur = JSON.parse(JSON.stringify(rec)); curIsNew = isNew; delArmed = false;
  PICK.pers.q = PICK.mez.q = ''; document.querySelectorAll('#panelForm .pick-add').forEach(b => (b.hidden = true));
  const site = cur.sito && siteById[cur.sito];
  $('#formTitle').textContent = cur.tipo === 'fisso' ? (site ? site.breve : 'Cantiere') : 'Cantiere lungo la tratta';
  $('#fData').value = cur.data; $('#fSquadra').value = cur.squadra || ''; $('#fPreposto').value = cur.preposto || '';
  $('#fNote').value = cur.note || ''; $('#fMetri').value = cur.metri ?? '';
  $('#fDelete').hidden = isNew; $('#fDelete').textContent = 'Elimina';
  $('#fPosBox').hidden = cur.tipo !== 'mobile';
  if (cur.tipo === 'mobile') {
    const sel = $('#fTratta');
    sel.innerHTML = `<option value="">Fuori dalle tratte del cronoprogramma</option>` + TR.map(t => `<option value="${esc(t.id)}">${esc(t.codice)} · ${esc(t.dn)} (${t.L} m)</option>`).join('');
    sel.value = cur.tratta || '';
    $('#fPkDa').value = cur.pk_da ?? ''; $('#fPkA').value = cur.pk_a ?? '';
  }
  renderMeta(); renderPos(); renderLav(); renderPicker('pers'); renderPicker('mez'); renderMeteo();
  $('#fWarn').hidden = true;
  openPanel('#panelForm'); $('#panelForm .panel-body').scrollTop = 0;
}
function renderMeta() {
  const site = cur.sito && siteById[cur.sito];
  const lines = [];
  if (cur.tipo === 'fisso' && site) {
    lines.push(`<b>${esc(site.nome)}</b>`);
    if (site.crono) lines.push(`Cronoprogramma: ${fmtDay(site.crono[0], false)} – ${fmtDay(site.crono[1], false)}`);
  } else {
    lines.push(cur.lat ? `Punto da <b>${esc(cur.src === 'GPS' ? 'GPS' : 'mappa')}</b>${cur.acc ? ` (± ${cur.acc} m)` : ''} · tavola <b>${esc(cur.tavola || 'fuori tavole')}</b>` : 'Posizione non rilevata');
  }
  lines.push(curIsNew ? 'Nuova registrazione' : `Registrata da ${esc(cur.preposto || '–')} · aggiornata ${fmtTime(cur.agg)}${cur.esempio ? ' · <span class="badge wait">esempio</span>' : ''}`);
  $('#fMeta').innerHTML = lines.join('<br>');
}
function renderPos() {
  if (cur.tipo !== 'mobile') return;
  const t = trById[cur.tratta];
  $('#fPkDaF').textContent = fmtPk(num($('#fPkDa').value));
  $('#fPkAF').textContent = fmtPk(num($('#fPkA').value));
  const h = [];
  if (t) {
    h.push(`${esc(t.descr)} · crono ${fmtDay(t.inizio, false)} – ${fmtDay(t.fine, false)}`);
    const a = num($('#fPkDa').value), b = num($('#fPkA').value);
    if (a !== null && b !== null) h.push(`Lunghezza del cantiere: <b>${Math.abs(Math.round(b - a))} m</b>`);
    if (cur.dist !== null && cur.dist !== undefined) h.push(`Punto a ${cur.dist} m dall'asse della tratta`);
  } else if (cur.lat) {
    const n = nearestTratta(cur.lat, cur.lng);
    h.push(`Il punto è a ${Math.round(n.d)} m dalla tratta più vicina (${esc(n.t.codice)}): scegli la tratta a mano se serve.`);
  }
  $('#fPosHint').innerHTML = h.join('<br>');
  $('#fPosHint').classList.toggle('bad', !t);
}
$('#fTratta').onchange = e => {
  cur.tratta = e.target.value; const t = trById[cur.tratta];
  if (t && cur.lat) { const p = projOn(t, cur.lat, cur.lng); cur.pk_da = Math.round(p.s); cur.dist = Math.round(p.d); $('#fPkDa').value = cur.pk_da; }
  if (t && cur.lat2) { const p = projOn(t, cur.lat2, cur.lng2); cur.pk_a = Math.round(p.s); $('#fPkA').value = cur.pk_a; }
  renderPos(); renderLav();
};
$('#fPkDa').oninput = renderPos; $('#fPkA').oninput = renderPos;
$('#fFineGps').onclick = () => {
  startGps();
  if (!gpsPos) return toast('Posizione GPS non ancora disponibile: riprova tra qualche secondo');
  cur.lat2 = +gpsPos.lat.toFixed(7); cur.lng2 = +gpsPos.lng.toFixed(7);
  const t = trById[cur.tratta];
  if (t) { const p = projOn(t, cur.lat2, cur.lng2); $('#fPkA').value = Math.round(p.s); toast(`Fine cantiere: pk ${fmtPk(p.s)} (± ${Math.round(gpsPos.acc)} m)`); }
  else toast('Posizione di fine salvata: scegli la tratta per avere la progressiva');
  renderPos();
};

/* lavorazioni */
const LAV_SITO = { 'MT-S': ['MT-SPINTA', 'MT-INFIL'], 'MT-A': ['MT-SPINTA', 'MT-INFIL'], 'ST': ['SPINGITUBO'] };
function lavPrincipale(l) {
  if (cur.tipo === 'mobile') return l.ctx === 'L' || l.ctx === '*';
  const s = siteById[cur.sito] || {};
  if (s.tipo === 'campo' || s.tipo === 'supporto') return l.gruppo === 'Logistica';
  if ((LAV_SITO[s.id] || []).includes(l.id)) return true;
  return (l.ctx === 'F' || l.ctx === '*') && l.gruppo !== 'Logistica' && l.gruppo !== 'Posa condotte' || l.id === 'ALTRO';
}
function renderLav() {
  const box = $('#fLav');
  const t = trById[cur.tratta]; const sugg = t ? (D.posaDaTratta[t.dn] || '') : '';
  const groups = {};
  for (const l of LAVOR) (groups[l.gruppo] = groups[l.gruppo] || []).push(l);
  const sel = new Set(cur.lavorazioni);
  let html = '';
  for (const [g, items] of Object.entries(groups)) {
    const main = items.filter(l => lavPrincipale(l) || sel.has(l.id));
    const other = items.filter(l => !main.includes(l));
    if (sugg) main.sort((a, b) => (b.id === sugg) - (a.id === sugg));
    const chip = l => `<button type="button" class="chip${sel.has(l.id) ? ' on' : ''}${l.id === sugg && !sel.has(l.id) ? ' sugg' : ''}" data-id="${esc(l.id)}">${esc(l.nome)}</button>`;
    if (main.length) html += `<div class="lavg"><div>${esc(g)}</div><div class="chips">${main.map(chip).join('')}</div></div>`;
    if (other.length) html += `<div class="lavg more"><div>${esc(g)} (altre)</div><div class="chips">${other.map(chip).join('')}</div></div>`;
  }
  html += `<button type="button" class="linkbtn" id="lavMore">${box.classList.contains('all') ? 'Mostra meno lavorazioni' : 'Mostra tutte le lavorazioni'}</button>`;
  box.innerHTML = html;
  box.querySelectorAll('.chip').forEach(b => (b.onclick = () => {
    const id = b.dataset.id; const i = cur.lavorazioni.indexOf(id);
    i >= 0 ? cur.lavorazioni.splice(i, 1) : cur.lavorazioni.push(id);
    renderLav();
  }));
  $('#lavMore').onclick = () => { box.classList.toggle('all'); renderLav(); };
  $('#fMetriBox').hidden = !cur.lavorazioni.some(id => /^POSA-/.test(id));
}

/* meteo */
function renderMeteo() {
  $('#fMeteo').innerHTML = D.meteo.map(m => `<button type="button" class="chip${cur.meteo === m ? ' on' : ''}" data-m="${esc(m)}">${esc(m)}</button>`).join('');
  $('#fMeteo').querySelectorAll('.chip').forEach(b => (b.onclick = () => { cur.meteo = cur.meteo === b.dataset.m ? '' : b.dataset.m; renderMeteo(); }));
}

/* scelta di personale e mezzi */
const PICK = {
  pers: { box: '#fPers', cnt: '#fPersN', field: 'personale', anag: 'personale', label: persLabel, sub: persSub, key: p => p.id || p.nome,
    snap: a => ({ id: a.id, nome: a.nome, qualifica: a.qualifica || '', impresa: a.impresa || '' }), q: '' },
  mez: { box: '#fMez', cnt: '#fMezN', field: 'mezzi', anag: 'mezzi', label: mezLabel, sub: mezSub, key: m => m.id || m.descr,
    snap: a => ({ id: a.id, descr: a.descr, cat: a.cat || '', targa: a.targa || '', impresa: a.impresa || '' }), q: '' },
};
function renderPicker(k, keepFocus) {
  const P = PICK[k]; const box = $(P.box);
  const chosen = cur[P.field]; const chosenKeys = new Set(chosen.map(P.key));
  const anag = anagAll(P.anag);
  const items = anag.filter(a => isActive(a) || chosenKeys.has(P.key(a)));
  for (const c of chosen) if (!items.some(a => P.key(a) === P.key(c))) items.push(c); // scelti ma non più in anagrafica
  const q = P.q.trim().toLowerCase();
  const shown = items.filter(a => !q || (P.label(a) + ' ' + P.sub(a)).toLowerCase().includes(q))
    .sort((a, b) => (chosenKeys.has(P.key(b)) - chosenKeys.has(P.key(a))) || P.label(a).localeCompare(P.label(b), 'it'));
  const last = lastRecordFor(cur);
  if (!box.querySelector('.pick-tools')) {
    box.innerHTML = `<div class="pick-tools"><input type="search" placeholder="Cerca ${k === 'pers' ? 'per nome, qualifica, impresa' : 'per tipo, targa, impresa'}">
      <button type="button" class="btn ghost" data-a="copy"></button><button type="button" class="btn ghost" data-a="add">+ Nuovo</button></div>
      <div class="pick-list"></div><div class="pick-add" hidden></div>`;
    const inp = box.querySelector('input'); inp.oninput = () => { P.q = inp.value; renderPicker(k, true); };
    box.querySelector('[data-a=add]').onclick = () => showAdd(box.querySelector('.pick-add'), k === 'pers' ? 'personale' : 'mezzi', a => { cur[P.field].push(P.snap(a)); renderPicker(k); });
    box.querySelector('[data-a=copy]').onclick = () => {
      const l = lastRecordFor(cur); if (!l) return;
      cur.personale = JSON.parse(JSON.stringify(l.personale || [])); cur.mezzi = JSON.parse(JSON.stringify(l.mezzi || []));
      if (!$('#fSquadra').value && l.squadra) $('#fSquadra').value = l.squadra;
      renderPicker('pers'); renderPicker('mez'); toast(`Copiati personale e mezzi del ${fmtDay(l.data, false)}`);
    };
  }
  if (!keepFocus) box.querySelector('input').value = P.q;
  const cb = box.querySelector('[data-a=copy]');
  cb.textContent = last ? `Copia dal ${fmtDay(last.data, false).slice(0, 5)}` : 'Copia';
  cb.disabled = !last; cb.title = last ? `Copia personale e mezzi dalla registrazione del ${fmtDay(last.data)}` : 'Nessuna registrazione precedente';
  const list = box.querySelector('.pick-list');
  list.innerHTML = shown.length ? shown.map(a => {
    const on = chosenKeys.has(P.key(a));
    return `<label class="pick-item${on ? ' on' : ''}"><input type="checkbox" data-k="${esc(P.key(a))}" ${on ? 'checked' : ''}><span class="t"><b>${esc(P.label(a))}</b><span>${esc(P.sub(a))}</span></span></label>`;
  }).join('') : `<div class="pick-empty">${anag.length ? 'Nessun risultato.' : 'Anagrafica vuota: aggiungi con “+ Nuovo”.'}</div>`;
  list.querySelectorAll('input').forEach(i => (i.onchange = () => {
    const key = i.dataset.k;
    if (i.checked) { const a = items.find(x => P.key(x) === key); if (a && !cur[P.field].some(c => P.key(c) === key)) cur[P.field].push(P.snap(a)); }
    else cur[P.field] = cur[P.field].filter(c => P.key(c) !== key);
    renderPicker(k, true);
  }));
  $(P.cnt).textContent = chosen.length ? (k === 'pers' ? plural(chosen.length, 'persona', 'persone') : plural(chosen.length, 'mezzo', 'mezzi')) : '';
}
function imprese() { return [...new Set(anagAll('personale').concat(anagAll('mezzi')).map(a => a.impresa).filter(Boolean))].sort(); }
/* modulo per aggiungere una persona o un mezzo all'anagrafica del telefono */
function showAdd(box, k, onAdded) {
  box.hidden = false;
  const impOpts = imprese().map(i => `<option value="${esc(i)}">`).join(''); const dl = uid('dl');
  box.innerHTML = k === 'personale'
    ? `<input data-f="nome" placeholder="Cognome e nome"><div class="row2"><select data-f="qualifica">${D.qualifiche.map(q => `<option>${esc(q)}</option>`).join('')}</select>
       <input data-f="impresa" list="${dl}" placeholder="Impresa"></div><datalist id="${dl}">${impOpts}</datalist>
       <div class="row2"><button type="button" class="btn ghost" data-a="x">Annulla</button><button type="button" class="btn primary" data-a="ok">Aggiungi</button></div>`
    : `<input data-f="descr" placeholder="Descrizione (es. Escavatore cingolato 21 t)"><div class="row2"><select data-f="cat">${D.categorieMezzi.map(q => `<option>${esc(q)}</option>`).join('')}</select>
       <input data-f="targa" placeholder="Targa / matricola"></div><input data-f="impresa" list="${dl}" placeholder="Impresa"><datalist id="${dl}">${impOpts}</datalist>
       <div class="row2"><button type="button" class="btn ghost" data-a="x">Annulla</button><button type="button" class="btn primary" data-a="ok">Aggiungi</button></div>`;
  box.querySelector('[data-a=x]').onclick = () => (box.hidden = true);
  box.querySelector('[data-a=ok]').onclick = () => {
    const v = f => (box.querySelector(`[data-f=${f}]`).value || '').trim();
    let a;
    if (k === 'personale') { if (!v('nome')) return toast('Scrivi il nome'); a = { id: uid('P'), nome: v('nome'), qualifica: v('qualifica'), impresa: v('impresa'), attivo: 'SI', nuovo: 1 }; }
    else { if (!v('descr') && !v('targa')) return toast('Scrivi descrizione o targa'); a = { id: uid('M'), descr: v('descr') || v('cat'), cat: v('cat'), targa: v('targa'), impresa: v('impresa'), attivo: 'SI', nuovo: 1 }; }
    a.aggiunto_da = (ls('preposto') || '').trim(); a.aggiunto_il = today();
    ANAG_NEW[k].push(a); saveAnag(); box.hidden = true; refreshPrepostiList();
    if (onAdded) onAdded(a);
    toast('Aggiunto all\'anagrafica del telefono');
  };
  box.querySelector('input').focus();
}

/* salvataggio */
$('#rform').onsubmit = async e => {
  e.preventDefault();
  cur.data = $('#fData').value || cur.data; cur.squadra = $('#fSquadra').value.trim(); cur.preposto = $('#fPreposto').value.trim();
  cur.note = $('#fNote').value.trim(); cur.metri = $('#fMetriBox').hidden ? null : num($('#fMetri').value);
  if (cur.tipo === 'mobile') { cur.pk_da = num($('#fPkDa').value); cur.pk_a = num($('#fPkA').value); }
  const warn = [];
  if (!cur.preposto) warn.push('scrivi il nome del preposto');
  if (!cur.lavorazioni.length) warn.push('scegli almeno una lavorazione');
  if (cur.tipo === 'mobile' && !cur.lat) warn.push('manca la posizione del cantiere');
  if (warn.length) { $('#fWarn').textContent = 'Prima di salvare: ' + warn.join(', ') + '.'; $('#fWarn').hidden = false; $('#fWarn').scrollIntoView({ block: 'center' }); return; }
  cur.agg = Date.now(); cur.disp = cur.disp || device;
  await store(cur);
  ls('preposto', cur.preposto); if (cur.squadra && cur.tipo === 'mobile') ls('squadra', cur.squadra);
  const n = cur.personale.length, m = cur.mezzi.length;
  closePanels();
  if (cur.data !== DAY) setDay(cur.data); else redraw();
  toast(`Salvata: ${plural(n, 'persona', 'persone')}, ${plural(m, 'mezzo', 'mezzi')}`);
};
$('#fDelete').onclick = async () => {
  if (!delArmed) { delArmed = true; $('#fDelete').textContent = 'Tocca di nuovo per eliminare'; return; }
  cur.eliminato = true; cur.agg = Date.now(); await store(cur);
  closePanels(); redraw(); toast('Registrazione eliminata');
};
async function store(r) { REC.set(r.id, r); try { await DB.put(r); } catch (e) { toast('Errore di salvataggio sul telefono: ' + e.message, 5000); } }

/* ---------------- scheda del cantiere fisso ---------------- */
function recLine(r) {
  const lv = lavById(); const lav = (r.lavorazioni || []).map(id => (lv[id] || { nome: id }).nome).join(', ');
  const t = trById[r.tratta];
  const where = r.tipo === 'fisso' ? (siteById[r.sito] || {}).breve : (t ? `${t.codice} pk ${fmtPk(r.pk_da)}${r.pk_a !== null && r.pk_a !== undefined ? ' – ' + fmtPk(r.pk_a) : ''}` : 'Fuori tratta');
  return `<div class="rec clk" data-id="${esc(r.id)}"><div class="rh"><b>${esc(where)}</b><span>${esc(r.preposto || '')}</span></div>
    <div class="rl"><span class="badge">${plural((r.personale || []).length, 'persona', 'persone')}</span><span class="badge">${plural((r.mezzi || []).length, 'mezzo', 'mezzi')}</span>${r.metri ? `<span class="badge">${String(r.metri).replace('.', ',')} m posati</span>` : ''}${r.squadra ? ` ${esc(r.squadra)}` : ''}</div>
    <div class="rn">${esc(lav)}${r.note ? ' — ' + esc(r.note) : ''}</div></div>`;
}
function bindRecClicks(root) { root.querySelectorAll('.rec.clk').forEach(el => (el.onclick = () => openForm(REC.get(el.dataset.id)))); }
function siteDocsHtml(s) {
  const items = (s.docs || []).map(c => DOCS.tavole[c]).filter(Boolean);
  if (!items.length) return '';
  return `<div class="site-docs"><h3>Tavole di progetto</h3><ul>${items.map(d => {
    const code = d.file.replace(/^docs\//, '').split('_')[0];
    return `<li><a href="${esc(d.file)}" target="_blank" rel="noopener" data-doc="${esc(d.file)}"><b>${esc(code)}</b> ${esc(d.titolo)}</a><span class="dmeta">${String(d.mb).replace('.', ',')} MB</span></li>`;
  }).join('')}</ul></div>`;
}
function openSite(id, refresh) {
  const s = siteById[id]; if (!s) return;
  const rr = recsOfDay(DAY).filter(r => r.tipo === 'fisso' && r.sito === id).sort((a, b) => a.agg - b.agg);
  const mine = rr.find(r => r.disp === device || (ls('preposto') && r.preposto === ls('preposto')));
  const hist = recs().filter(r => r.tipo === 'fisso' && r.sito === id && r.data < DAY).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8);
  $('#siteTitle').textContent = s.breve;
  $('#siteBody').innerHTML = `<div class="sitehead"><b>${esc(s.nome)}</b><br>${esc(s.luogo)}<br>${esc(s.note)}<br>
      Riferimento: ${esc(s.rif)}${s.crono ? `<br>Cronoprogramma: <b>${fmtDay(s.crono[0], false)} – ${fmtDay(s.crono[1], false)}</b>` : ''}</div>
    <button class="btn primary wide" id="siteReg">${mine ? 'Modifica la mia registrazione' : 'Registra le presenze'} – ${esc(fmtDay(DAY))}</button>
    <h3>Registrazioni del ${esc(fmtDay(DAY))}</h3>${rr.length ? rr.map(recLine).join('') : '<p class="muted small">Nessuna registrazione per questo giorno.</p>'}
    ${hist.length ? `<h3>Giorni precedenti</h3>${hist.map(r => `<div class="muted small" style="margin:-4px 0 0">${fmtDay(r.data)}</div>` + recLine(r)).join('')}` : ''}
    ${siteDocsHtml(s)}`;
  $('#siteReg').onclick = () => openForm(mine || newRecord('fisso', id), !mine);
  bindRecClicks($('#siteBody'));
  if (!refresh) { openPanel('#panelSite'); curSite = id; }
}

/* ---------------- giornale del giorno ---------------- */
function dayTotals(list) {
  const P = new Map(), M = new Map();
  for (const r of list) { for (const p of r.personale || []) P.set(p.id || p.nome, p); for (const m of r.mezzi || []) M.set(m.id || m.descr, m); }
  const byQ = {}, byC = {};
  for (const p of P.values()) byQ[p.qualifica || 'n.d.'] = (byQ[p.qualifica || 'n.d.'] || 0) + 1;
  for (const m of M.values()) byC[m.cat || 'n.d.'] = (byC[m.cat || 'n.d.'] || 0) + 1;
  return { P, M, byQ, byC };
}
function renderGiornale(resetExport) {
  const list = recsOfDay(DAY);
  $('#gTitle').textContent = 'Giornale – ' + fmtDay(DAY);
  const T = dayTotals(list);
  $('#gTot').innerHTML = `<div><b>${list.length}</b><span>cantieri registrati</span></div><div><b>${T.P.size}</b><span>persone</span></div><div><b>${T.M.size}</b><span>mezzi</span></div>`;
  const fx = list.filter(r => r.tipo === 'fisso').sort((a, b) => D.siti.findIndex(s => s.id === a.sito) - D.siti.findIndex(s => s.id === b.sito));
  const mb = list.filter(r => r.tipo === 'mobile').sort((a, b) => (a.tratta || 'zz').localeCompare(b.tratta || 'zz') || (a.pk_da || 0) - (b.pk_da || 0));
  const fmtObj = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${v}`).join(' · ');
  const missing = D.siti.filter(s => s.crono && s.crono[0] <= DAY && DAY <= s.crono[1] && !fx.some(r => r.sito === s.id));
  $('#gList').innerHTML = (T.P.size ? `<div class="totd"><b>Personale:</b> ${fmtObj(T.byQ)}</div>` : '') + (T.M.size ? `<div class="totd"><b>Mezzi:</b> ${fmtObj(T.byC)}</div>` : '')
    + `<h3>Cantieri fissi</h3>${fx.length ? fx.map(recLine).join('') : '<p class="muted small">Nessuna registrazione.</p>'}`
    + (missing.length ? `<p class="muted small">Previsti dal cronoprogramma in questo giorno e senza registrazione: ${missing.map(s => esc(s.breve)).join(', ')}.</p>` : '')
    + `<h3>Cantieri lungo la tratta</h3>${mb.length ? mb.map(recLine).join('') : '<p class="muted small">Nessuna registrazione.</p>'}`;
  bindRecClicks($('#gList'));
  if (resetExport || !$('#exDal').value) { $('#exDal').value = DAY; $('#exAl').value = DAY; }
  $('#exInfo').textContent = 'L\'esportazione usa le registrazioni presenti su questo telefono, comprese quelle importate dai file degli altri preposti.';
}

/* ---------------- esportazione CSV ---------------- */
const csvCell = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const dec = v => (v === null || v === undefined || v === '') ? '' : String(v).replace('.', ',');
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function downloadCsv(rows, name) {
  downloadBlob(new Blob(['﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name);
}
function exportRange() {
  let dal = $('#exDal').value || DAY, al = $('#exAl').value || DAY; if (al < dal) [dal, al] = [al, dal];
  return { dal, al, list: recs().filter(r => r.data >= dal && r.data <= al).sort((a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo)) };
}
function where(r) { return r.tipo === 'fisso' ? ((siteById[r.sito] || {}).nome || r.sito) : 'Lungo la tratta'; }
$('#btnExpReg').onclick = () => {
  const { dal, al, list } = exportRange(); const lv = lavById();
  const rows = [['data', 'tipo', 'cantiere', 'tratta', 'condotta', 'pk_inizio', 'pk_fine', 'lunghezza_m', 'preposto', 'squadra', 'lavorazioni', 'metri_posati', 'n_persone', 'n_mezzi', 'persone', 'mezzi', 'meteo', 'note', 'lat', 'lng', 'lat_fine', 'lng_fine', 'precisione_m', 'posizione_da', 'tavola', 'id']];
  for (const r of list) {
    const t = trById[r.tratta];
    rows.push([fmtDay(r.data, false), r.tipo === 'fisso' ? 'cantiere fisso' : 'cantiere mobile', where(r), t ? t.codice : '', t ? t.dn : '', fmtPk(r.pk_da), fmtPk(r.pk_a),
      r.pk_da !== null && r.pk_a !== null && r.pk_da !== undefined && r.pk_a !== undefined ? Math.abs(Math.round(r.pk_a - r.pk_da)) : '',
      r.preposto, r.squadra, (r.lavorazioni || []).map(id => (lv[id] || { nome: id }).nome).join(', '), dec(r.metri),
      (r.personale || []).length, (r.mezzi || []).length, (r.personale || []).map(p => p.nome).join(', '), (r.mezzi || []).map(m => [m.descr, m.targa].filter(Boolean).join(' ')).join(', '),
      r.meteo, r.note, dec(r.lat), dec(r.lng), dec(r.lat2), dec(r.lng2), r.acc ?? '', r.src || '', r.tavola, r.id]);
  }
  if (rows.length === 1) return toast('Nessuna registrazione nel periodo');
  downloadCsv(rows, `26_071_registrazioni_${dal}${al !== dal ? '_' + al : ''}.csv`);
};
$('#btnExpPres').onclick = () => {
  const { dal, al, list } = exportRange();
  const rows = [['data', 'risorsa', 'nominativo_o_mezzo', 'qualifica_o_categoria', 'targa', 'impresa', 'cantiere', 'tratta', 'pk_inizio', 'pk_fine', 'preposto', 'id_registrazione']];
  for (const r of list) {
    const t = trById[r.tratta]; const base = [where(r), t ? t.codice : '', fmtPk(r.pk_da), fmtPk(r.pk_a), r.preposto, r.id];
    for (const p of r.personale || []) rows.push([fmtDay(r.data, false), 'personale', p.nome, p.qualifica, '', p.impresa, ...base]);
    for (const m of r.mezzi || []) rows.push([fmtDay(r.data, false), 'mezzo', m.descr, m.cat, m.targa, m.impresa, ...base]);
  }
  if (rows.length === 1) return toast('Nessuna presenza nel periodo');
  downloadCsv(rows, `26_071_presenze_${dal}${al !== dal ? '_' + al : ''}.csv`);
};

/* ---------------- invio e importazione delle registrazioni (file) ---------------- */
const FILE_APP = 'cantiere-26071-gardesana';
$('#btnShare').onclick = async () => {
  const all = [...REC.values()].filter(r => !r.esempio);
  if (!all.length) return toast(CONF.demo ? 'Nessuna registrazione da inviare (le giornate di esempio non si inviano)' : 'Nessuna registrazione da inviare');
  const prep = (ls('preposto') || '').trim();
  const payload = { app: FILE_APP, versione: 2, esportato: new Date().toISOString(), dispositivo: device, preposto: prep,
    registrazioni: all, anagraficaAggiunte: ANAG_NEW };
  const name = `26_071_registrazioni_${slug(prep) || 'telefono'}_${today()}.json`;
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const done = () => { ls('lastExport', Date.now()); redraw(); };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Registrazioni cantiere 26_071', text: `Registrazioni di cantiere${prep ? ' di ' + prep : ''} (${all.filter(r => !r.eliminato).length})` }); done(); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  downloadBlob(blob, name); done();
  toast('File salvato nei download: mandalo all\'ufficio', 4000);
};
$('#btnImport').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  let nuove = 0, agg = 0, scart = 0, err = 0; const upd = [];
  for (const f of files) {
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== FILE_APP || !Array.isArray(j.registrazioni)) { err++; continue; }
      for (const r of j.registrazioni) {
        if (!r || !r.id || !r.tipo || !r.data) continue;
        const loc = REC.get(r.id);
        if (!loc) { nuove++; } else if ((r.agg || 0) > (loc.agg || 0)) { agg++; } else { scart++; continue; }
        delete r._pend; REC.set(r.id, r); upd.push(r);
      }
      for (const k of ['personale', 'mezzi']) {
        const have = new Set(anagAll(k).map(a => a.id));
        for (const a of ((j.anagraficaAggiunte || {})[k] || [])) if (a && a.id && !have.has(a.id)) { ANAG_NEW[k].push(a); have.add(a.id); }
      }
    } catch (x) { err++; }
  }
  await DB.putMany(upd); saveAnag(); refreshPrepostiList(); redraw();
  toast(`${plural(files.length - err, 'file importato', 'file importati')}: ${nuove} registrazioni nuove, ${agg} aggiornate${scart ? `, ${scart} già presenti` : ''}${err ? ` · ${err} file non riconosciuti` : ''}`, 5000);
};

/* ---------------- giornate di esempio (demo) ---------------- */
function lastWorkdays(n) {
  const out = []; let d = addDays(today(), -1);
  while (out.length < n) { const [y, m, dd] = d.split('-').map(Number); const w = new Date(y, m - 1, dd).getDay(); if (w !== 0 && w !== 6) out.unshift(d); d = addDays(d, -1); }
  return out;
}
function demoRecords() {
  const P = Object.fromEntries(anagAll('personale').map(p => [p.id, p])), M = Object.fromEntries(anagAll('mezzi').map(m => [m.id, m]));
  const pers = ids => ids.map(id => P[id]).filter(Boolean).map(PICK.pers.snap), mez = ids => ids.map(id => M[id]).filter(Boolean).map(PICK.mez.snap);
  const meteo = ['Sereno', 'Nuvoloso', 'Sereno'];
  const out = [];
  lastWorkdays(3).forEach((day, i) => {
    const base = (key, o) => out.push(Object.assign({ id: `EX-${day}-${key}`, data: day, sito: null, tratta: '', pk_da: null, pk_a: null, dist: 0, lat: null, lng: null, acc: null, src: null,
      lat2: null, lng2: null, tavola: '', squadra: '', metri: null, meteo: meteo[i], note: '', creato: Date.now(), agg: 1, disp: 'DEMO', eliminato: false, esempio: true }, o));
    base('CB', { tipo: 'fisso', sito: 'CB', preposto: 'Geom. Luca Marchetti', lavorazioni: i === 1 ? ['LOG', 'MANUT'] : ['LOG'],
      personale: pers(['P02', 'P15', 'P16', 'P14']), mezzi: mez(['M09', 'M04']), note: i === 0 ? 'Scarico tubi GH DN600 e PRFV DN1000' : '' });
    base('ISSS', { tipo: 'fisso', sito: 'IS-SS', preposto: 'Roberto Caruso', squadra: 'Squadra opere civili',
      lavorazioni: [['PALANC', 'OOPP'], ['OOPP', 'WELLP'], ['CA']][i], personale: pers(['P17', 'P18', 'P19', 'P20', 'P07']), mezzi: mez(['M10', 'M03'].concat(i === 2 ? ['M11'] : [])),
      note: ['Infissione palancole lato lago', 'Scavo interno al palancolato', 'Getto magrone e armatura platea'][i] });
    base('MTS', { tipo: 'fisso', sito: 'MT-S', preposto: 'Enrico Gentile', squadra: 'Squadra microtunnel', lavorazioni: ['MT-SPINTA'],
      personale: pers(['P21', 'P22', 'P23', 'P24']), mezzi: mez(['M13', 'M06']), note: `Avanzamento spinta: ${[18, 21, 20][i]} m` });
    const mob = (key, tid, pk, o) => { const t = trById[tid]; const a = pointAt(t, pk[0]), b = pointAt(t, pk[1]);
      base(key, Object.assign({ tipo: 'mobile', tratta: tid, pk_da: pk[0], pk_a: pk[1], lat: a[0], lng: a[1], lat2: b[0], lng2: b[1], acc: 5, src: 'GPS', tavola: foglioAt(a[0], a[1]) }, o)); };
    mob('GHA', 'GH-A/GH', [[120, 168], [168, 222], [222, 270]][i], { preposto: 'Andrea Rinaldi', squadra: 'Squadra GH 1', lavorazioni: ['SCAVO-BL', 'POSA-GH600', 'RINT'],
      metri: [48, 54, 48][i], personale: pers(['P03', 'P05', 'P06', 'P08', 'P12']), mezzi: mez(['M01', 'M05', 'M07']) });
    mob('PRFVA', 'PRFV-A/PRFV', [[60, 96], [96, 132], [132, 170]][i], { preposto: 'Stefano Galli', squadra: 'Squadra PRFV 1', lavorazioni: ['WELLP', 'SCAVO-BL', 'POSA-PRFV1000'],
      metri: [36, 36, 38][i], personale: pers(['P04', 'P10', 'P11', 'P09', 'P13']), mezzi: mez(['M02', 'M08', 'M06']) });
    if (i === 2) mob('RIPR', 'GH-A/GH', [0, 120], { preposto: 'Walter Serra', squadra: 'Squadra ripristini', lavorazioni: ['RIPR-P'],
      personale: pers(['P25', 'P26']), mezzi: mez(['M14', 'M15']), note: 'Ripristino provvisorio del tratto già posato' });
  });
  return out;
}
async function loadDemo() {
  await clearDemo(true);
  const rr = demoRecords(); rr.forEach(r => REC.set(r.id, r)); await DB.putMany(rr);
  ls('demoLoaded', '1'); redraw();
  return rr.length;
}
async function clearDemo(silent) {
  const ids = [...REC.values()].filter(r => r.esempio).map(r => r.id);
  ids.forEach(id => REC.delete(id)); await DB.delMany(ids);
  if (!silent) { ls('demoLoaded', 'tolto'); redraw(); toast('Giornate di esempio tolte'); }
}
$('#btnDemoReload').onclick = async () => { const n = await loadDemo(); toast(`Caricate ${n} registrazioni di esempio negli ultimi 3 giorni lavorativi`, 3500); };
$('#btnDemoClear').onclick = () => clearDemo(false);

/* ---------------- pannello preposto, dati e anagrafica ---------------- */
let anagTab = 'pers';
function updPill() {
  const p = $('#modePill'); const n = daInviare(); p.className = 'pill';
  if (CONF.demo) { p.classList.add('demo'); p.textContent = 'DEMO'; p.title = 'Versione dimostrativa: nomi e giornate di esempio inventati'; return; }
  p.classList.add(n ? 'loc' : 'ok'); p.textContent = n ? `${n} da inviare` : 'dati sul telefono';
}
function renderSettings() {
  $('#sPreposto').value = ls('preposto') || ''; $('#sSquadra').value = ls('squadra') || '';
  const all = recs(), ex = all.filter(r => r.esempio).length, mine = all.length - ex, n = daInviare(), last = +ls('lastExport') || 0;
  $('#sDataState').innerHTML = `<b>${plural(mine, 'registrazione', 'registrazioni')}</b> salvate sul telefono${ex ? ` (più ${ex} di esempio)` : ''}.<br>`
    + (mine ? (n ? `<b>${plural(n, 'registrazione nuova o modificata', 'registrazioni nuove o modificate')}</b> dall'ultimo invio.` : 'Tutto inviato.') + ` Ultimo invio: <b>${last ? fmtTime(last) : 'mai'}</b>.` : '');
  $('#demoBox').hidden = !CONF.demo;
  $('#demoInfo').textContent = ex ? `Sono caricate ${ex} registrazioni di esempio nei giorni ${[...new Set(all.filter(r => r.esempio).map(r => fmtDay(r.data, false)))].join(', ')}: nomi, imprese e targhe sono inventati.` : 'Le giornate di esempio non sono caricate.';
  const np = anagAll('personale').filter(isActive).length, nm = anagAll('mezzi').filter(isActive).length;
  $('#sAnagInfo').textContent = `${plural(np, 'persona attiva', 'persone attive')} e ${plural(nm, 'mezzo attivo', 'mezzi attivi')}${CONF.demo ? ' (nomi inventati per la dimostrazione)' : ''}. Togli la spunta per nascondere chi non è più in cantiere.`;
  renderAnag();
}
function renderAnag() {
  document.querySelectorAll('#anagSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === anagTab));
  const k = anagTab === 'pers' ? 'personale' : 'mezzi';
  const items = anagAll(k);
  const lab = anagTab === 'pers' ? persLabel : mezLabel, sub = anagTab === 'pers' ? persSub : mezSub;
  $('#anagList').innerHTML = `<button class="btn wide" id="anagAddBtn" style="margin-top:10px">+ Aggiungi ${anagTab === 'pers' ? 'una persona' : 'un mezzo'}</button><div class="anag-add" id="anagAdd" hidden></div>`
    + items.slice().sort((a, b) => lab(a).localeCompare(lab(b), 'it')).map(a => `<div class="anag-item${isActive(a) ? '' : ' off'}"><div>${esc(lab(a))}<br><span>${esc(sub(a))}</span>${a.nuovo ? ' <span class="new">aggiunto sul telefono</span>' : ''}</div><label><input type="checkbox" data-id="${esc(a.id)}" ${isActive(a) ? 'checked' : ''}> attivo</label></div>`).join('');
  $('#anagAddBtn').onclick = () => showAdd($('#anagAdd'), k, () => renderSettings());
  $('#anagList').querySelectorAll('input[data-id]').forEach(i => (i.onchange = () => { ANAG_OFF[i.dataset.id] = i.checked ? 'SI' : 'NO'; saveAnag(); refreshPrepostiList(); renderSettings(); }));
}
document.querySelectorAll('#anagSeg button').forEach(b => (b.onclick = () => { anagTab = b.dataset.k; renderAnag(); }));
$('#sPreposto').onchange = e => ls('preposto', e.target.value.trim());
$('#sSquadra').onchange = e => ls('squadra', e.target.value.trim());
let wipeArmed = false;
$('#btnWipe').onclick = async () => {
  const n = daInviare();
  if (!wipeArmed) { wipeArmed = true; $('#btnWipe').textContent = n ? `Ci sono ${n} registrazioni non ancora inviate: tocca di nuovo per cancellare comunque` : 'Tocca di nuovo per confermare'; return; }
  await DB.clear(); REC.clear(); ls('lastExport', null); ls('demoLoaded', 'tolto');
  wipeArmed = false; $('#btnWipe').textContent = 'Cancella tutte le registrazioni di questo telefono';
  redraw(); toast('Registrazioni cancellate');
};

/* ---------------- vista di tutta l'area dei lavori ---------------- */
function fitWorks(animate = true) {
  const b = L.latLngBounds(TR.flatMap(t => t.coords)); D.siti.forEach(s => b.extend(s.poly));
  if (map.setBearing && map.getBearing && map.getBearing()) map.setBearing(0);
  map.fitBounds(b, { paddingTopLeft: [20, 110], paddingBottomRight: [70, 70], animate });
}
$('#btnFit').onclick = () => fitWorks();

/* ---------------- guida rapida ---------------- */
document.querySelectorAll('#intro [data-ico]').forEach(el => { const src = document.getElementById(el.dataset.ico); if (src) el.innerHTML = src.innerHTML; });
if (CONF.demo) $('#introTip').innerHTML = '<b>Versione dimostrativa:</b> personale, imprese e mezzi sono inventati; negli ultimi tre giorni lavorativi ci sono già registrazioni di esempio (usa le frecce del giorno). Le registrazioni restano salvate sul telefono, anche senza rete.';
function showIntro() { $('#introHide').checked = ls('introHide') === '1'; $('#intro').hidden = false; }
$('#introOk').onclick = () => { ls('introHide', $('#introHide').checked ? '1' : '0'); $('#intro').hidden = true; };
$('#intro').addEventListener('click', e => { if (e.target.id === 'intro') $('#introOk').click(); });
$('#btnHelp').onclick = showIntro;
if (ls('introHide') !== '1') showIntro();

/* ---------------- offline ---------------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });

/* ---------------- avvio ---------------- */
(async function init() {
  if (CONF.demo && !ls('preposto')) ls('preposto', 'Andrea Rinaldi');
  refreshPrepostiList(); renderDay(); updPill();
  fitWorks(false);
  try { await DB.open(); for (const r of await DB.all()) REC.set(r.id, r); } catch (e) { toast('Memoria del telefono non disponibile: le registrazioni non verranno salvate', 6000); }
  await loadDocs();
  await Promise.all([loadVectors(), loadFogli()]);
  if (CONF.demo && !ls('demoLoaded')) await loadDemo();
  redraw();
})();
