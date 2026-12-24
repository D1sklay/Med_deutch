const CACHE = 'deutsch-klinik-v2';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/srs.js', './js/store.js', './js/answer.js', './js/audio.js', './js/exercises.js',
  './js/data/helpers.js', './js/data/index.js', './js/data/vocab_alltag.js', './js/data/vocab_klinik.js', './js/data/vocab_health_system.js',
  './js/data/lessons.js', './js/data/dialogues.js', './js/data/texts.js', './js/data/grammar.js',
  './js/ui/common.js',
  './js/modes/drill.js', './js/modes/dashboard.js', './js/modes/lessons.js', './js/modes/cards.js',
  './js/modes/drills.js', './js/modes/shadow.js', './js/modes/dialogues.js', './js/modes/grammar.js',
  './js/modes/reading.js', './js/modes/dictionary.js', './js/modes/settings.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new URL(f, self.registration.scope))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
