// Eerst het netwerk, zodat iedereen de nieuwste versie heeft. Zonder verbinding de bewaarde versie.
const C = 'dertig-4', FILES = ['./', 'index.html', 'app.css', 'app.js', 'logic.js', 'config.js', 'store-demo.js', 'firebase-store.js', 'manifest.webmanifest', 'icons/192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'Dertig Hard', { body: m.body || 'Log your day before midnight.', icon: 'icons/192.png', tag: 'dertig', renotify: true }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => w.length ? w[0].focus() : self.clients.openWindow('./')));
});
