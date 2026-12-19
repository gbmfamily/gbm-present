// Keeps the app itself on this computer so it opens without internet.
// Hymns and Bibles are saved separately (in the browser's database), not here.
const VERSION = 'gbm-present-1.2.1';
const FILES = [
  './', 'index.html', 'output.html', 'manifest.webmanifest',
  'css/app.css', 'css/output.css', 'fonts/fonts.css',
  'js/app.js', 'js/awake.js', 'js/bible.js', 'js/bus.js', 'js/calendar.js', 'js/db.js', 'js/dialogs.js', 'js/hymns.js', 'js/icons.js', 'js/items.js', 'js/output.js', 'js/render.js', 'js/settings.js', 'js/util.js',
  'icons/favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/logo.jpg',
  'bibles/index.json',
  'fonts/barlow-condensed-600-latin.woff2', 'fonts/barlow-condensed-600-latin-ext.woff2', 'fonts/barlow-condensed-600-vietnamese.woff2',
  'fonts/barlow-condensed-700-latin.woff2', 'fonts/barlow-condensed-700-latin-ext.woff2', 'fonts/barlow-condensed-700-vietnamese.woff2',
  'fonts/inter-400-800-latin.woff2', 'fonts/inter-400-800-latin-ext.woff2', 'fonts/inter-400-800-vietnamese.woff2',
  'fonts/literata-400-700-latin.woff2', 'fonts/literata-400-700-latin-ext.woff2', 'fonts/literata-400-700-vietnamese.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Bible packs are large and saved by the app itself: always go to the network for them.
  if (url.pathname.includes('/bibles/') && !url.pathname.endsWith('/index.json')) return;
  if (url.pathname.endsWith('/bibles/index.json')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
