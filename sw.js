// Fonctionnement hors ligne : app + livre (data/) en cache.
// Changer VERSION à chaque mise à jour de l'app OU du livre (même numéro que js/version.js), sinon les téléphones gardent l'ancien cache.
const VERSION = '1.1.0';
const CACHE = 'classifications-' + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/fiche.css',
  'js/app.js', 'js/version.js', 'js/db.js', 'js/cards.js', 'js/match.js', 'js/fsrs.js', 'js/scheduler.js', 'js/holidays.js',
  'icons/icon-192.png', 'icons/icon-512.png',
  'data/book.json', 'data/extended.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
