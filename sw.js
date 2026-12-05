// =====================================================================
//  Service worker de la Llibreta de treballs
//  * Només guarda els fitxers de l'aplicació (HTML, CSS, JS, icones),
//    perquè s'obri sense connexió.
//  * MAI guarda respostes de Supabase ni cap altra petició amb dades
//    personals: les peticions a altres dominis no es toquen.
//  * Estratègia «primer la xarxa»: si hi ha connexió es fa servir sempre
//    la versió publicada més nova; si no n'hi ha (o va massa lenta), la
//    còpia guardada.
//  Quan publiquis canvis importants, augmenta VERSION.
// =====================================================================
const VERSION = 'v1.0.0';
const CACHE = 'llibreta-app-' + VERSION;
const NETWORK_TIMEOUT_MS = 4000;

const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/config.js',
  './js/main.js',
  './js/app.js',
  './js/supa.js',
  './js/ui.js',
  './js/icons.js',
  './js/core/format.js',
  './js/core/calc.js',
  './js/core/store.js',
  './js/core/queries.js',
  './js/core/backup-core.js',
  './js/views/home.js',
  './js/views/install.js',
  './js/views/visitForm.js',
  './js/views/clients.js',
  './js/views/job.js',
  './js/views/pending.js',
  './js/views/summary.js',
  './js/views/settings.js',
  './js/views/print.js',
  './js/views/backup.js',
  './js/vendor/supabase.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // «reload» evita fer servir còpies antigues de la memòria cau del navegador
    await cache.addAll(APP_FILES.map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('llibreta-app-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Només fitxers propis de l'aplicació. Supabase i altres dominis: no es toquen.
  if (url.origin !== self.location.origin) return;
  // Per seguretat, mai es guarda res que porti paràmetres d'autenticació
  if (/access_token|refresh_token/.test(url.search)) return;

  const isNavigation = req.mode === 'navigate';
  event.respondWith(networkFirst(req, isNavigation, event));
});

// Si la xarxa ha fallat fa poc (cobertura dolenta), durant uns segons es fa
// servir directament la còpia guardada perquè l'aplicació s'obri ràpid.
let badNetworkUntil = 0;

async function networkFirst(req, isNavigation, event) {
  const cache = await caches.open(CACHE);
  const cacheKey = isNavigation ? './index.html' : req;
  const cached = await cache.match(cacheKey, { ignoreSearch: true });
  const offline = self.navigator && self.navigator.onLine === false;
  const update = () => fetch(req).then(async res => {
    if (res && res.ok && res.type === 'basic') await cache.put(cacheKey, res.clone());
    return res;
  });
  if (cached && (offline || Date.now() < badNetworkUntil)) {
    if (!offline) event.waitUntil(update().catch(() => {}));
    return cached;
  }
  const fromNetwork = update();
  event.waitUntil(fromNetwork.catch(() => {}));
  try {
    const res = await Promise.race([
      fromNetwork,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), NETWORK_TIMEOUT_MS)),
    ]);
    if (res && res.ok) return res;
    return cached || res;
  } catch {
    badNetworkUntil = Date.now() + 30000;
    if (cached) return cached;
    try { return await fromNetwork; } catch {
      return new Response('Sense connexió', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  }
}
