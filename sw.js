/* M.B Radar app shell. Live traffic is never cached. */
var CACHE = 'mbradar-v3';
var SHELL = [
  './', 'index.html', 'styles.css', 'app.js', 'feed.js', 'ui.js',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/images/marker-icon.png',
  'vendor/images/marker-icon-2x.png', 'vendor/images/marker-shadow.png',
  'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'data/points.json', 'data/airways.json'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  // network first so a new build shows up immediately; cache is the offline fallback
  e.respondWith(fetch(e.request).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () { return caches.match(e.request); }));
});
