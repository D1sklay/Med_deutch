// Service Worker: офлайн-кэш с проверкой свежести при каждой выкладке.
// VERSION подставляется скриптом сборки (scripts/build.mjs) из хеша содержимого.
const VERSION = 'v13';
// Кэши других приложений на том же origin (например, другого проекта на
// GitHub Pages) не наши: удаляем только свои версии.
const CACHE_PREFIX = 'deutsch-klinik-';
const CACHE = CACHE_PREFIX + VERSION;
const FILES = [
  './', './index.html', './manifest.webmanifest', './manifest-paper.webmanifest', './css/app.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './js/app.js', './js/srs.js', './js/store.js', './js/session.js', './js/build.js', './js/answer.js', './js/audio.js', './js/tts.js', './js/exercises.js', './js/satzbau.js', './js/plural.js', './js/articleHint.js', './js/verb-forms.js', './js/verb-endings.js', './js/word-import.js',
  './js/data/helpers.js', './js/data/index.js', './js/data/verb-forms.js', './js/data/satzbau.js', './js/data/vocab_alltag.js', './js/data/vocab_klinik.js',
  './js/data/vocab_health_system.js',
  './js/data/lessons.js', './js/data/dialogues.js', './js/data/texts.js', './js/data/grammar.js',
  './js/ui/common.js', './js/ui/icons.js', './js/ui/themes.js', './js/ui/select.js', './js/ui/error-screen.js', './js/ui/deep-link.js', './js/ui/nav-model.js',
  './js/modes/drill.js', './js/modes/dashboard.js', './js/modes/lessons.js', './js/modes/cards.js',
  './js/modes/drills.js', './js/modes/satzbau.js', './js/modes/sentences.js', './js/modes/tenses.js', './js/modes/shadow.js', './js/modes/dialogues.js', './js/modes/grammar.js',
  './js/modes/reading.js', './js/modes/dictionary.js', './js/modes/settings.js',
];

self.addEventListener('install', (e) => {
  const urls = [...new Set(FILES.map((f) => new URL(f, self.registration.scope).href))];
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(urls))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const putInCache = (req, resClone) => caches.open(CACHE).then((c) => c.put(req, resClone));

// waitUntil бросает InvalidStateError, если событие уже завершилось: в
// staleWhileRevalidate ответ уходит из кэша раньше, чем придёт сеть, и без
// обёртки обновление кэша роняло бы промис ответа.
const keepAlive = (e, promise) => {
  try { e.waitUntil(promise); } catch (_) { /* событие завершено — не критично */ }
};

// Навигация, HTML и сам sw.js: сначала сеть (свежая версия сразу после деплоя),
// при отсутствии сети — закэшированная копия.
async function networkFirst(e) {
  try {
    const res = await fetch(e.request);
    if (res.ok) {
      keepAlive(e, putInCache(e.request, res.clone()).catch(() => {}));
    }
    return res;
  } catch (_) {
    const exact = await caches.match(e.request);
    if (exact) return exact;
    const clean = await caches.match(e.request, { ignoreSearch: true });
    if (clean) return clean;
    if (e.request.mode === 'navigate') {
      const indexUrl = new URL('./index.html', self.registration.scope).href;
      return (await caches.match(indexUrl)) || Response.error();
    }
    return Response.error();
  }
}

// Остальные ассеты: отдать из кэша мгновенно, но в фоне обновить копию.
async function staleWhileRevalidate(e) {
  const cached = (await caches.match(e.request)) || (await caches.match(e.request, { ignoreSearch: true }));
  const network = fetch(e.request).then((res) => {
    if (res.ok) {
      keepAlive(e, putInCache(e.request, res.clone()).catch(() => {}));
    }
    return res;
  }).catch(() => null);
  return cached || await network || Response.error();
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Не перехватываем cross-origin TTS MP3: у Google нет CORS, а opaque-cache
  // может навсегда сохранить 404. Пусть <audio> делает запрос с no-referrer
  // сам; same-origin ассеты по-прежнему кэшируются ниже.
  if (url.origin !== self.location.origin) return;
  const critical = e.request.mode === 'navigate'
    || url.pathname.endsWith('/sw.js')
    || url.pathname.endsWith('/index.html');
  e.respondWith(critical ? networkFirst(e) : staleWhileRevalidate(e));
});
