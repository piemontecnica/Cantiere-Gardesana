/* Service worker della webapp cantiere: app offline + cache di tile e tavole PDF.
 * Cancella solo le proprie cache (prefisso "cant-"): la webapp del sopralluogo può stare sullo stesso sito. */
const SHELL = 'cant-shell-v3', TILES = 'cant-tiles-v1', DOCS = 'cant-docs-v1';
const SHELL_FILES = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'data/cantiere.js', 'data/anagrafica.js', 'data/progetto.js',
  'lib/leaflet.css', 'lib/leaflet.js', 'lib/leaflet-rotate.js', 'lib/pdfjs/pdf.min.js', 'lib/pdfjs/pdf.worker.min.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(SHELL_FILES.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cant-') && ![SHELL, TILES, DOCS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isTile = u => /\/tiles\/.+\.webp$/.test(u.pathname) || /arcgisonline\.com|tile\.openstreetmap\.org/.test(u.hostname);
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (isTile(u)) {
    // tile: prima la cache
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true }) || await c.match(u.pathname.replace(/^.*?\/tiles\//, 'tiles/'));
      if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }
      catch (err) { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (/\/docs\/.+\.pdf$/i.test(u.pathname)) {
    // tavole PDF: dalla cache se scaricate, altrimenti dalla rete
    e.respondWith(caches.open(DOCS).then(async c => {
      const hit = await c.match(u.pathname.replace(/^.*?\/docs\//, 'docs/')) || await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      try { return await fetch(e.request); }
      catch (err) { return new Response('Tavola non disponibile offline: scaricala dal pannello Progetto definitivo quando sei in rete.', { status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    }));
    return;
  }
  if (u.origin !== location.origin) return;
  // app e dati: prima la rete (aggiornamenti), poi la cache
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const cl = r.clone(); caches.open(SHELL).then(c => c.put(e.request, cl)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
