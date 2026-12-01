// Fonctionnement hors ligne : app + livre (book.json, extended.json) en cache.
// Changer VERSION à chaque mise à jour de l'app OU du livre (même numéro que version.js), sinon les téléphones gardent l'ancien cache.
const VERSION = '1.2.0';
const CACHE = 'classifications-' + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'app.css', 'fiche.css',
  'app.js', 'version.js', 'db.js', 'cards.js', 'match.js', 'fsrs.js', 'scheduler.js', 'holidays.js',
  'icon-192.png', 'icon-512.png', 'book.json', 'extended.json',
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
