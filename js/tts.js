// кросс-устройственная немецкая озвучка.
//
// Web Speech API хорош там, где в системе есть немецкий голос, но на Android
// он может быть пустым, не отвечать или вовсе отсутствовать в WebView. Поэтому
// используется независимый HTMLAudio/MP3 канал. Оба канала работают через один
// запрос с токеном: старый ответ не может запустить озвучку после перехода.
//
// Важно: не вызываем speechSynthesis.pause()/resume() и не ставим «тихую»
// utterance на Android — там это ломает речь. iOS получает отдельную
// platform-specific разблокировку; для мобильного HTMLAudio синхронно в жесте
// воспроизводится крошечный WAV.

const win = () => (typeof window !== 'undefined' ? window : null);
const synth = () => {
  const w = win();
  return w && w.speechSynthesis ? w.speechSynthesis : null;
};
const ua = () => win()?.navigator?.userAgent || '';
const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(ua());
const isAndroid = () => /Android/i.test(ua());
const isIOS = () => /iPhone|iPad|iPod/i.test(ua());

const DEFAULT_RATE = 0.85;
const NATIVE_START_TIMEOUT = 2500;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

// Не официальный API: это запасной канал для браузеров без системного TTS.
// Его доступность проверяется воспроизведением, а не fetch(), поэтому CORS
// и отсутствие Access-Control-Allow-Origin не мешают <audio>.
export const ONLINE_ENDPOINTS = Object.freeze([
  Object.freeze({ host: 'translate.google.com', client: 'tw-ob' }),
  Object.freeze({ host: 'translate.googleapis.com', client: 'gtx' }),
]);

let voicesCache = [];
let audioElement = null;
let audioUnlocked = false;
let unlockInProgress = false;
let unlockGeneration = 0;
let unlockCleanup = null;
let nativePrimed = false;
let iosPrimeUtterance = null;
let hasGesture = false;
let speechToken = 0;
let activeRequest = null;
let pendingAuto = null;
let currentStatus = { state: 'idle', engine: '', message: '' };

// Android Chrome может завершить utterance из-за сборки мусора, если на неё
// нет постоянной ссылки. Держим небольшой модульный пул последних объектов.
const retainedUtterances = new Set();
const preferredEndpoints = new Map();

export function normalizeLang(lang = 'de-DE') {
  return String(lang || 'de-DE').replace(/_/g, '-');
}

function utteranceCtor() {
  const w = win();
  if (w && typeof w.SpeechSynthesisUtterance === 'function') return w.SpeechSynthesisUtterance;
  return typeof SpeechSynthesisUtterance === 'function' ? SpeechSynthesisUtterance : null;
}

function nativeAvailable() {
  return !!(synth() && utteranceCtor());
}

export function onlineTtsAvailable() {
  return !!audioConstructor();
}

function onlineNetworkAllowed() {
  return win()?.navigator?.onLine !== false;
}

function loadVoices() {
  const s = synth();
  if (!s || typeof s.getVoices !== 'function') return voicesCache;
  try {
    // Не оставляем чужой voiceURI с другого устройства: пустой список сейчас —
    // нормальное состояние Android до события voiceschanged.
    const list = s.getVoices();
    voicesCache = list ? Array.from(list) : [];
  } catch (_) { /* некоторых WebView getVoices бросает исключение */ }
  return voicesCache;
}

function isGermanVoice(voice) {
  return /^de(?:$|[-_])/i.test(String(voice?.lang || ''));
}

/** Немецкие голоса: de-DE, затем de и региональные варианты, локальные предпочтительнее. */
export function germanVoices() {
  const all = loadVoices();
  const score = (v) => {
    const lang = normalizeLang(v.lang).toLowerCase();
    return (lang === 'de-de' ? 4 : lang === 'de' ? 2 : 1)
      + (v.localService ? 1 : 0);
  };
  return all.filter(isGermanVoice).sort((a, b) => score(b) - score(a));
}

/** В селекторе показываем только голоса, на которых текст будет произнесён по-немецки. */
export function allVoicesForUI() {
  return germanVoices();
}

/**
 * Есть ли хотя бы один потенциально рабочий канал. Пустой список голосов не
 * означает отсутствие TTS: Android может загрузить его позже или озвучить по
 * utterance.lang, а HTMLAudio не зависит от списка системных голосов.
 */
export function ttsAvailable(engine = 'auto') {
  // Явно выбранный канал нельзя подменять другим: иначе UI обещает
  // интернет-MP3 там, где Audio отсутствует, хотя системный голос есть.
  if (engine === 'online') return onlineTtsAvailable() && onlineNetworkAllowed();
  if (engine === 'auto' && onlineTtsAvailable() && onlineNetworkAllowed()) return true;
  if (!nativeAvailable()) return false;
  const all = loadVoices();
  return all.length === 0 || germanVoices().length > 0;
}

function nativeCanAttempt() {
  if (!nativeAvailable()) return false;
  const all = loadVoices();
  // Если список уже содержит только чужие языки, не рискуем прочитать
  // немецкий текст русским/английским голосом. Пустой список ещё пробуем.
  return germanVoices().length > 0 || all.length === 0;
}

function statusDetail() {
  return { ...currentStatus };
}

export function getTTSStatus() {
  return statusDetail();
}

function setStatus(state, engine = '', message = '') {
  const next = { state, engine, message };
  if (currentStatus.state === state && currentStatus.engine === engine && currentStatus.message === message) return;
  currentStatus = next;
  const w = win();
  if (!w || typeof w.dispatchEvent !== 'function') return;
  try {
    const Ctor = w.CustomEvent || (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
    if (Ctor) w.dispatchEvent(new Ctor('dk:tts-status', { detail: statusDetail() }));
  } catch (_) { /* статус — необязательное UI-событие */ }
}

function audioConstructor() {
  const w = win();
  if (typeof w?.Audio === 'function') return w.Audio;
  return typeof globalThis.Audio === 'function' ? globalThis.Audio : null;
}

function ensureAudioElement() {
  if (audioElement) return audioElement;
  const Ctor = audioConstructor();
  if (!Ctor) return null;
  try { audioElement = new Ctor(); } catch (_) { return null; }
  // Не роняем весь fallback из-за необязательных свойств старого WebView.
  try { audioElement.preload = 'auto'; } catch (_) { /* noop */ }
  // Google TTS отвечает 404, если браузер отправляет Referer. Метatag в
  // index.html дополнительно защищает все остальные ресурсы страницы.
  try { audioElement.referrerPolicy = 'no-referrer'; } catch (_) { /* noop */ }
  try { audioElement.setAttribute?.('referrerpolicy', 'no-referrer'); } catch (_) { /* noop */ }
  // Некоторые Android WebView лучше воспроизводят media element, который
  // находится в документе, а не только объект, созданный через new Audio().
  // Элемент без controls не занимает место на экране.
  const w = win();
  try {
    if (w?.document?.body && !audioElement.parentNode
      && typeof w.document.body.appendChild === 'function') {
      audioElement.setAttribute?.('aria-hidden', 'true');
      w.document.body.appendChild(audioElement);
    }
  } catch (_) { /* DOM необязателен для HTMLAudio */ }
  return audioElement;
}

function resumeAudioContext() {
  const w = win();
  const AC = w?.AudioContext || w?.webkitAudioContext;
  if (!AC) return;
  try {
    if (!w.__dkAudioCtx || w.__dkAudioCtx.state === 'closed') w.__dkAudioCtx = new AC();
    const ctx = w.__dkAudioCtx;
    if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
  } catch (_) { /* Web Audio необязателен для HTMLAudio */ }
}

/** Синхронный вызов из pointerdown/touchstart: разблокирует тот же element, который дальше играет MP3. */
function unlockAudio() {
  // HTMLAudio разблокируется собственным play(); не создаём AudioContext
  // без необходимости — лишняя audio-сессия на iOS может мешать Web Speech.
  if (win()?.__dkAudioCtx) resumeAudioContext();
  const a = ensureAudioElement();
  if (!a || typeof a.play !== 'function') return false;
  if (audioUnlocked || unlockInProgress) return true;

  const generation = ++unlockGeneration;
  let settled = false;
  let silentSrc = '';
  let cleanup = () => {};
  const isCurrentUnlock = () => generation === unlockGeneration && a.src === silentSrc;
  const finishFailed = () => {
    if (settled || !isCurrentUnlock()) return;
    settled = true;
    unlockInProgress = false;
    audioUnlocked = false;
    cleanup();
    if (unlockCleanup === cleanup) unlockCleanup = null;
  };
  const markUnlocked = () => {
    // Promise play() и событие playing подтверждают запуск только если
    // навигация/переключение src не отменили этот silent-запрос.
    if (settled || !isCurrentUnlock() || a.paused === true) return;
    settled = true;
    unlockInProgress = false;
    audioUnlocked = true;
    cleanup();
    if (unlockCleanup === cleanup) unlockCleanup = null;
  };
  const onPlaying = () => markUnlocked();
  const onError = () => finishFailed();
  const onPlayRejected = () => finishFailed();

  try {
    a.pause?.();
    a.src = SILENT_WAV;
    silentSrc = a.src;
    try { a.load?.(); } catch (_) { /* старый WebView */ }
    try { a.playbackRate = 1; } catch (_) { /* старый WebView */ }
    if (typeof a.addEventListener === 'function') {
      a.addEventListener('playing', onPlaying);
      a.addEventListener('error', onError);
      cleanup = () => {
        a.removeEventListener?.('playing', onPlaying);
        a.removeEventListener?.('error', onError);
      };
    } else {
      const previousPlaying = a.onplaying;
      const previousError = a.onerror;
      a.onplaying = onPlaying;
      a.onerror = onError;
      cleanup = () => {
        if (a.onplaying === onPlaying) a.onplaying = previousPlaying;
        if (a.onerror === onError) a.onerror = previousError;
      };
    }
    unlockCleanup = cleanup;
    unlockInProgress = true;
    const result = a.play();
    // Не помечаем разблокировку успешной до playing/Promise. Иначе canceled
    // или NotAllowedError на Mi Browser навсегда отключает повторную попытку.
    if (result && typeof result.then === 'function') {
      result.then(() => {
        if (isCurrentUnlock() && a.paused !== true) markUnlocked();
      }, onPlayRejected);
    }
    return true;
  } catch (_) {
    unlockInProgress = false;
    audioUnlocked = false;
    cleanup();
    if (unlockCleanup === cleanup) unlockCleanup = null;
    return false;
  }
}

function invalidateAudioUnlock() {
  unlockGeneration++;
  unlockInProgress = false;
  const cleanup = unlockCleanup;
  unlockCleanup = null;
  try { cleanup?.(); } catch (_) { /* noop */ }
}

function flushPendingAuto(immediate = false) {
  const req = pendingAuto;
  if (!req || !hasGesture) return;
  pendingAuto = null;
  const start = () => {
    if (pendingAuto || activeRequest !== req || req.cancelled) return;
    startRequest(req);
  };
  if (immediate) {
    // На строгих Android-браузерах отложенный play() после таймера запрещён.
    // Обычное касание вне кнопки озвучки запускает отложенную фразу сразу.
    start();
    return;
  }
  // Кнопка озвучки сама вызовет explicit speak() и отменит pendingAuto.
  setTimeout(start, 80);
}

function primeNativeIOS() {
  // iOS Safari требует отдельного speak() в жесте даже для последующего
  // асинхронного запроса. На Android этого не делаем: там тихая utterance
  // обрывает реальную речь. Объект остаётся в module pool до завершения.
  if (nativePrimed || !isIOS()) return;
  const s = synth();
  const Ctor = utteranceCtor();
  if (!s || !Ctor) return;
  try {
    const utterance = new Ctor(' ');
    utterance.volume = 0;
    utterance.rate = 1;
    utterance.lang = 'de-DE';
    iosPrimeUtterance = utterance;
    utterance.onend = () => {
      if (iosPrimeUtterance === utterance) iosPrimeUtterance = null;
    };
    utterance.onerror = () => {
      if (iosPrimeUtterance === utterance) {
        iosPrimeUtterance = null;
        nativePrimed = false;
      }
    };
    retainedUtterances.add(utterance);
    nativePrimed = true;
    s.speak(utterance);
  } catch (_) {
    nativePrimed = false;
    iosPrimeUtterance = null;
  }
}

/** Вызывается на первом касании/клавише: загрузка голосов и разблокировка аудио. */
export function primeSpeech(event) {
  loadVoices();
  const type = event?.type || '';
  const gesture = !event || type !== 'visibilitychange';
  if (gesture) {
    const first = !hasGesture;
    hasGesture = true;
    // primeNativeIOS сам проверяет nativePrimed: после cancel() следующий
    // жест должен повторить разблокировку, а не пропустить её навсегда.
    primeNativeIOS();
    unlockAudio();
    if (first) {
      const target = event?.target;
      const explicitSpeech = target?.closest?.('[data-speak], #speechStatus');
      flushPendingAuto(!explicitSpeech);
    }
  } else if (win()?.__dkAudioCtx) {
    resumeAudioContext();
  }
  return ttsAvailable();
}

function bindVoices() {
  const s = synth();
  if (!s) return;
  loadVoices();
  if (typeof s.addEventListener === 'function') s.addEventListener('voiceschanged', loadVoices);
  else s.onvoiceschanged = loadVoices;
}

bindVoices();

function normalizeRate(rate, slow = false) {
  const value = Number.isFinite(Number(rate)) ? Number(rate) : DEFAULT_RATE;
  const adjusted = slow ? value - 0.2 : value;
  return Math.max(0.55, Math.min(1.25, adjusted));
}

/** Разбивает текст по словам, не превышая ограничение URL/эндпоинта. */
export function chunksOf(text, max = 180) {
  const limit = Math.max(20, Number(max) || 180);
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const out = [];
  let current = '';
  for (const word of words) {
    if (word.length > limit) {
      if (current) { out.push(current); current = ''; }
      for (let i = 0; i < word.length; i += limit) out.push(word.slice(i, i + limit));
      continue;
    }
    if (current && current.length + 1 + word.length > limit) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out.length ? out : [String(text ?? '')];
}

export function onlineTtsUrl(text, endpoint = ONLINE_ENDPOINTS[0]) {
  const point = typeof endpoint === 'string' ? ONLINE_ENDPOINTS.find((e) => e.host === endpoint) || ONLINE_ENDPOINTS[0] : endpoint;
  return `https://${point.host}/translate_tts?ie=UTF-8&client=${encodeURIComponent(point.client)}&tl=de&q=${encodeURIComponent(String(text ?? ''))}`;
}

function isCurrent(req) {
  return activeRequest === req && req.token === speechToken && !req.cancelled;
}

function resolveRequest(req, value) {
  const resolve = req?.resolve;
  if (!resolve) return;
  req.resolve = null;
  resolve(value);
}

function cancelRequest(req) {
  if (!req || req.cancelled) return;
  req.cancelled = true;
  try { req.cleanup?.(); } catch (_) { /* уже остановлено браузером */ }
  if (activeRequest === req) activeRequest = null;
  if (pendingAuto === req) pendingAuto = null;
  // Отменённый speakAsync также должен завершиться, иначе await в вызывающем
  // коде зависнет навсегда (особенно для отложенной mobile-автоозвучки).
  resolveRequest(req, false);
}

function cancelActiveRequests() {
  const requests = new Set([activeRequest, pendingAuto].filter(Boolean));
  for (const req of requests) cancelRequest(req);
}

function startRequest(req) {
  if (req.completion) return req.completion;
  req.completion = runRequestSafely(req).then((ok) => {
    resolveRequest(req, ok);
    return ok;
  });
  return req.completion;
}

function settleRequest(req, ok, message = '') {
  if (!isCurrent(req)) return false;
  activeRequest = null;
  req.settled = true;
  req.cleanup = null;
  setStatus(ok ? 'ready' : 'error', ok ? req.engine : '', ok ? '' : message);
  try { req.onEnd?.(); } catch (_) { /* callback не должен ломать озвучку */ }
  if (!ok) {
    try {
      req.onError?.(message, {
        auto: req.auto,
        engine: req.engine,
        playbackError: req.playbackError ? { ...req.playbackError } : null,
      });
    } catch (_) { /* noop */ }
  }
  return ok;
}

function chosenVoice(voiceURI) {
  const de = germanVoices();
  // voiceURI уникален только внутри текущей системы. Если сохранённое имя
  // не найдено, берём текущий немецкий голос вместо чужого/неработающего.
  return de.find((v) => v.voiceURI === voiceURI)
    || de.find((v) => normalizeLang(v.lang).toLowerCase() === 'de-de')
    || de[0]
    || null;
}

function cancelNativeUtterance(req, s, utterance) {
  // Событие старой utterance может прийти уже после запуска следующей
  // фразы. Не даём ему отменить новый запрос через общий speechSynthesis.
  if (!utterance || req.utterance !== utterance) return;
  const ownsQueue = activeRequest === req;
  try {
    utterance.onstart = null;
    utterance.onboundary = null;
    utterance.onend = null;
    utterance.onerror = null;
  } catch (_) { /* noop */ }
  if (ownsQueue) {
    // cancel допустим только для активной utterance, а не «когда движок простаивает».
    try { s.cancel?.(); } catch (_) { /* noop */ }
  }
  req.utterance = null;
}

function speakNativeChunk(req, text, chosen) {
  const s = synth();
  const Ctor = utteranceCtor();
  if (!s || !Ctor) return Promise.resolve(false);

  return new Promise((resolve) => {
    let utterance;
    try { utterance = new Ctor(text); } catch (_) { resolve(false); return; }
    let settled = false;
    let started = false;
    let startupTimer = null;
    let totalTimer = null;

    const clearTimers = () => {
      if (startupTimer) clearTimeout(startupTimer);
      if (totalTimer) clearTimeout(totalTimer);
      startupTimer = null;
      totalTimer = null;
    };

    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimers();
      try {
        utterance.onstart = null;
        utterance.onboundary = null;
        utterance.onend = null;
        utterance.onerror = null;
      } catch (_) { /* noop */ }
      if (req.utterance === utterance) req.utterance = null;
      if (req.cleanup === requestCleanup) req.cleanup = null;
      resolve(ok);
    };

    const fail = () => {
      if (settled) return;
      if (!isCurrent(req)) { done(false); return; }
      // Watchdog сработал именно для этой активной utterance, поэтому cancel
      // здесь уместен; обычный новый запрос не отменяется заранее.
      cancelNativeUtterance(req, s, utterance);
      done(false);
    };

    const requestCleanup = () => {
      clearTimers();
      cancelNativeUtterance(req, s, utterance);
      done(false);
    };
    const startTotalTimer = () => {
      if (totalTimer || settled) return;
      // Общий лимит начинается только после фактического onstart. Иначе на
      // iOS короткий общий таймер обрезает предназначенные 10 секунд запуска.
      totalTimer = setTimeout(() => {
        if (!settled) fail();
      }, Math.min(45000, Math.max(8000, 5000 + (text.length * 180) / req.rate)));
    };

    utterance.lang = normalizeLang(chosen?.lang || 'de-DE');
    if (utterance.lang.toLowerCase() === 'de') utterance.lang = 'de-DE';
    if (chosen) utterance.voice = chosen;
    utterance.rate = req.rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.onstart = () => {
      if (settled || !isCurrent(req) || req.utterance !== utterance) return;
      const firstStart = !started;
      started = true;
      req.nativeStarted = true;
      if (startupTimer) clearTimeout(startupTimer);
      startupTimer = null;
      if (firstStart) startTotalTimer();
      setStatus('playing', 'system', 'Системный голос');
    };
    utterance.onboundary = () => {
      if (!started && isCurrent(req) && req.utterance === utterance) utterance.onstart?.();
    };
    utterance.onend = () => {
      if (isCurrent(req) && req.utterance === utterance) done(true);
      else done(false);
    };
    utterance.onerror = () => {
      // Ошибка браузера может оставить utterance в Speaking; останавливаем
      // именно её, чтобы системный и MP3 каналы не говорили одновременно.
      // cancelNativeUtterance сам отсекает позднее событие старого запроса.
      cancelNativeUtterance(req, s, utterance);
      done(false);
    };

    req.utterance = utterance;
    req.cleanup = requestCleanup;
    req.nativeStarted = true;
    retainedUtterances.add(utterance);
    if (retainedUtterances.size > 16) {
      const oldest = retainedUtterances.values().next().value;
      if (oldest !== utterance) retainedUtterances.delete(oldest);
    }

    startupTimer = setTimeout(() => {
      if (!started && !settled) fail();
    }, isIOS() ? 10000 : NATIVE_START_TIMEOUT);
    try {
      // Нет resume(), pause() и cancel() перед speak(): на Android Chrome это
      // обрывает только что поставленную в очередь реплику.
      s.speak(utterance);
    } catch (_) {
      if (isCurrent(req)) cancelNativeUtterance(req, s, utterance);
      done(false);
    }
  });
}

async function speakNative(req) {
  const s = synth();
  if (!s || !nativeCanAttempt()) return false;
  const chosen = chosenVoice(req.voiceURI);
  const chunks = chunksOf(req.text, 180);
  for (const chunk of chunks) {
    if (!isCurrent(req)) return false;
    const ok = await speakNativeChunk(req, chunk, chosen);
    if (!ok) return false;
  }
  return true;
}

function ensureAudioForRequest(req) {
  const a = ensureAudioElement();
  if (!a) return null;
  // Explicit speak() вызывается из жеста; auto-speech после него использует
  // уже разблокированный элемент. Не создаём новый Audio после await.
  if (!audioUnlocked && (!req.auto || hasGesture)) unlockAudio();
  return a;
}

function playAudioUrl(req, url, text) {
  if (!isCurrent(req)) return Promise.resolve(false);
  const a = ensureAudioForRequest(req);
  if (!a || typeof a.play !== 'function') return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    let startupTimer = null;
    let totalTimer = null;
    let playing = false;
    const sourceIsCurrent = () => String(a.src || '') === String(url);
    const onEnded = () => {
      if (sourceIsCurrent()) done(true);
    };
    const onError = () => {
      if (!sourceIsCurrent()) return;
      req.playbackError = { name: 'MediaError', code: a.error?.code || null };
      done(false);
    };
    const onPlaying = () => {
      if (settled || !isCurrent(req) || !sourceIsCurrent()) return;
      playing = true;
      audioUnlocked = true;
      unlockInProgress = false;
      req.playbackError = null;
      if (startupTimer) clearTimeout(startupTimer);
      startupTimer = null;
      setStatus('playing', 'online', 'Интернет-MP3');
    };
    const clear = () => {
      if (startupTimer) clearTimeout(startupTimer);
      if (totalTimer) clearTimeout(totalTimer);
      startupTimer = null;
      totalTimer = null;
      a.removeEventListener?.('ended', onEnded);
      a.removeEventListener?.('error', onError);
      a.removeEventListener?.('playing', onPlaying);
      if (a.onended === onEnded) a.onended = null;
      if (a.onerror === onError) a.onerror = null;
      if (a.onplaying === onPlaying) a.onplaying = null;
    };
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clear();
      if (!ok && activeRequest === req && sourceIsCurrent()) {
        // Поздняя ошибка старого src не должна остановить новую фразу,
        // которая уже использует тот же HTMLAudio-элемент.
        try { a.pause?.(); } catch (_) { /* noop */ }
      }
      if (req.cleanup === requestCleanup) req.cleanup = null;
      resolve(ok);
    };
    const requestCleanup = () => done(false);
    const onPlayRejected = (error) => {
      if (settled) return;
      if (!isCurrent(req) || !sourceIsCurrent()) { done(false); return; }
      req.playbackError = {
        name: error?.name || 'PlayError',
        message: String(error?.message || ''),
      };
      if (activeRequest === req) audioUnlocked = false;
      done(false);
    };

    req.cleanup = requestCleanup;
    req.playbackError = null;
    const listen = () => {
      if (typeof a.addEventListener === 'function') {
        a.addEventListener('ended', onEnded);
        a.addEventListener('error', onError);
        a.addEventListener('playing', onPlaying);
      } else {
        a.onended = onEnded;
        a.onerror = onError;
        a.onplaying = onPlaying;
      }
    };
    // Отдельный короткий таймаут не даёт offline-запросу блокировать fallback;
    // общий таймаут учитывает длину и скорость уже играющей фразы.
    startupTimer = setTimeout(() => {
      if (!playing && !settled) {
        req.playbackError = { name: 'TimeoutError' };
        done(false);
      }
    }, 8000);
    const timeout = Math.min(45000, Math.max(12000, 5000 + (String(text || '').length * 150) / req.rate));
    totalTimer = setTimeout(() => {
      if (!settled) req.playbackError = { name: 'TimeoutError' };
      done(false);
    }, timeout);

    try {
      a.pause?.();
      if (settled) return;
      // pause() относится к прежнему src; слушаем события уже после него.
      listen();
      if (unlockInProgress) invalidateAudioUnlock();
      a.src = url;
      // Mi Browser и старые WebView надёжнее перезагружают ресурс после
      // замены silent WAV на сетевой MP3, чем полагаются только на src setter.
      try { a.load?.(); } catch (_) { /* src assignment уже достаточно */ }
      if (settled) return;
      a.volume = 1;
      try { a.muted = false; } catch (_) { /* noop */ }
      try { a.playbackRate = req.rate; } catch (_) { try { a.playbackRate = 1; } catch (_) { /* noop */ } }
      const result = a.play();
      // Promise play() resolve означает, что браузер начал воспроизведение;
      // события playing/ended остаются важны для старых WebView.
      if (result && typeof result.then === 'function') {
        result.then(() => { if (!settled) onPlaying(); }, onPlayRejected);
      }
    } catch (error) {
      if (sourceIsCurrent()) {
        req.playbackError = { name: error?.name || 'PlayError', message: String(error?.message || '') };
      }
      done(false);
    }
  });
}

function endpointsFor(chunk) {
  const preferred = preferredEndpoints.get(chunk);
  if (preferred === undefined) return [...ONLINE_ENDPOINTS];
  return [ONLINE_ENDPOINTS[preferred], ...ONLINE_ENDPOINTS.filter((_, i) => i !== preferred)].filter(Boolean);
}

function rememberEndpoint(chunk, endpoint) {
  const index = ONLINE_ENDPOINTS.indexOf(endpoint);
  if (index < 0) return;
  preferredEndpoints.set(chunk, index);
  if (preferredEndpoints.size > 80) preferredEndpoints.delete(preferredEndpoints.keys().next().value);
}

async function speakOnline(req) {
  if (!onlineTtsAvailable()) return false;
  const chunks = chunksOf(req.text, 180);
  for (const chunk of chunks) {
    let played = false;
    for (const endpoint of endpointsFor(chunk)) {
      if (!isCurrent(req)) return false;
      setStatus('loading', 'online', 'Загрузка интернет-озвучки…');
      const ok = await playAudioUrl(req, onlineTtsUrl(chunk, endpoint), chunk);
      if (!isCurrent(req)) return false;
      if (ok) {
        rememberEndpoint(chunk, endpoint);
        played = true;
        break;
      }
    }
    if (!played) return false;
  }
  return true;
}

function errorMessage(engine, attempted) {
  if (engine === 'system') {
    return 'Системный немецкий голос не отвечает. Установите German (Germany / de-DE) в настройках синтеза речи Android или выберите другой источник озвучки.';
  }
  if (engine === 'online') {
    return 'Интернет-озвучка недоступна. Проверьте подключение к интернету или включите системный немецкий голос de-DE.';
  }
  if (!attempted) {
    return 'Немецкий голос не найден и интернет-MP3 недоступен. Установите de-DE в системе или включите интернет-озвучку.';
  }
  return isAndroid()
    ? 'Озвучка не запустилась. Проверьте интернет и немецкий голос de-DE в настройках Android; можно повторить нажатие.'
    : 'Не удалось озвучить фразу. Проверьте звук, немецкий голос de-DE и подключение к интернету.';
}

function requestErrorMessage(req, engine, attempted) {
  if (req.playbackError?.name === 'NotAllowedError') {
    return 'Браузер заблокировал звук без касания. Нажмите на кнопку озвучки ещё раз — это прямое касание разрешит воспроизведение.';
  }
  if (req.playbackError?.name === 'MediaError') {
    return 'Не удалось загрузить интернет-MP3. Проверьте интернет и повторите нажатие; можно выбрать системный немецкий голос.';
  }
  return errorMessage(engine, attempted);
}

async function runRequest(req) {
  if (!isCurrent(req)) return false;
  setStatus('loading', req.engine === 'auto' ? '' : req.engine, req.auto && !hasGesture ? 'Нажмите на экран для включения звука' : 'Подготовка озвучки…');
  if (req.startDelay) {
    await new Promise((resolve) => setTimeout(resolve, req.startDelay));
    if (!isCurrent(req)) return false;
  }

  const engine = req.engine;
  const systemAllowed = engine !== 'online';
  const onlineAllowed = engine !== 'system' && onlineTtsAvailable() && onlineNetworkAllowed();
  let attempted = false;

  const trySystem = async () => {
    if (!systemAllowed || !nativeCanAttempt()) return false;
    attempted = true;
    req.engine = 'system';
    setStatus('loading', 'system', 'Системный голос');
    return speakNative(req);
  };
  const tryOnline = async () => {
    if (!onlineAllowed) return false;
    attempted = true;
    req.engine = 'online';
    setStatus('loading', 'online', 'Интернет-MP3');
    return speakOnline(req);
  };

  try {
    // Явный интернет-режим не должен проходить через await системного TTS:
    // Mi Browser требует play() синхронно внутри касания. Вызов tryOnline()
    // запускает speakOnline()/playAudioUrl() до первого await.
    if (engine === 'online') {
      if (!onlineAllowed) return settleRequest(req, false, errorMessage(engine, attempted));
      const ok = await tryOnline();
      if (!isCurrent(req)) return false;
      return settleRequest(req, ok, ok ? '' : requestErrorMessage(req, engine, attempted));
    }

    // На Android пустой getVoices() — типичная причина полной тишины. Не
    // тратим 2,5 с на зависший системный движок: сначала быстрый MP3, а если
    // сеть недоступна, всё равно пробуем системный de-DE по utterance.lang.
    const onlineFirst = engine === 'auto' && isAndroid() && germanVoices().length === 0 && onlineAllowed;
    if (onlineFirst) {
      const ok = await tryOnline();
      if (!isCurrent(req)) return false;
      if (ok) return settleRequest(req, true);
    }

    if (await trySystem()) {
      if (!isCurrent(req)) return false;
      return settleRequest(req, true);
    }
    if (!isCurrent(req)) return false;

    if (!onlineFirst && onlineAllowed) {
      const ok = await tryOnline();
      if (!isCurrent(req)) return false;
      if (ok) return settleRequest(req, true);
    }

    return settleRequest(req, false, requestErrorMessage(req, engine, attempted));
  } catch (error) {
    console.warn('TTS fallback:', error?.message || error);
    return settleRequest(req, false, requestErrorMessage(req, engine, attempted));
  }
}

function runRequestSafely(req) {
  return runRequest(req).catch((error) => {
    console.warn('TTS request:', error?.message || error);
    return isCurrent(req) ? settleRequest(req, false, requestErrorMessage(req, req.engine, true)) : false;
  });
}

/**
 * Асинхронный вариант для тестов и будущих сценариев. Возвращает true только
 * после фактического onend/ended; ошибка не выбрасывается наружу.
 */
export function speakAsync(text, options = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) return Promise.resolve(false);
  const auto = !!options.auto;
  const previous = activeRequest;
  const hadNative = !!previous?.utterance;
  let resolvePromise;
  const promise = new Promise((resolve) => { resolvePromise = resolve; });

  if (!auto) hasGesture = true;
  // Отменяем активную и отложенную автоозвучку до создания нового запроса.
  cancelActiveRequests();
  const requestedEngine = ['auto', 'system', 'online'].includes(options.engine) ? options.engine : 'auto';
  // На iOS прайминг делаем уже после cancel() старой речи, чтобы тихая
  // utterance не вставалась между старой и новой фразой. Для явного MP3 он
  // не нужен и может только заблокировать синхронный play() в касании.
  if (!auto && requestedEngine !== 'online') primeNativeIOS();

  const req = {
    token: ++speechToken,
    text: clean,
    rate: normalizeRate(options.rate, options.slow),
    voiceURI: typeof options.voiceURI === 'string' ? options.voiceURI : '',
    engine: requestedEngine,
    auto,
    onEnd: options.onEnd,
    onError: options.onError,
    cleanup: null,
    utterance: null,
    nativeStarted: false,
    cancelled: false,
    settled: false,
    playbackError: null,
    resolve: resolvePromise,
    completion: null,
    // После cancel() старой системной речи mobile browser часто теряет
    // следующую utterance, если speak() вызвать в том же тике. Явный MP3
    // не откладываем: это ломает user gesture на Mi Browser.
    startDelay: hadNative && isMobile() && requestedEngine !== 'online' ? 80 : 0,
  };
  activeRequest = req;

  if (!auto) unlockAudio();
  if (auto && isMobile() && !hasGesture) {
    pendingAuto = req;
    setStatus('waiting', 'auto', 'Нажмите на экран один раз, чтобы включить озвучку');
    return promise;
  }
  startRequest(req);
  return promise;
}

/** Совместимый с существующими вызовами API: запуск асинхронной озвучки и сразу true. */
export function speak(text, options = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) { options.onEnd?.(); return false; }
  const engine = options.engine || 'auto';
  if (!ttsAvailable(engine)) {
    const message = errorMessage(engine, false);
    setStatus('error', engine === 'auto' ? '' : engine, message);
    try { options.onEnd?.(); } catch (_) { /* callback не должен ломать UI */ }
    try { options.onError?.(message, { auto: !!options.auto, engine }); } catch (_) { /* noop */ }
    return false;
  }
  speakAsync(clean, options);
  return true;
}

export function stopSpeaking() {
  speechToken++;
  const s = synth();
  const stoppingPrime = !!(iosPrimeUtterance && s && (s.speaking || s.pending));
  if (stoppingPrime) {
    // После cancel() iOS нужно заново примировать движок в следующем жесте.
    nativePrimed = false;
    try {
      if (iosPrimeUtterance) {
        iosPrimeUtterance.onend = null;
        iosPrimeUtterance.onerror = null;
      }
    } catch (_) { /* noop */ }
    iosPrimeUtterance = null;
  }
  const hadTrackedRequest = !!(activeRequest || pendingAuto);
  const hadTrackedUtterance = !!(activeRequest?.utterance || pendingAuto?.utterance);
  cancelActiveRequests();
  // Остановка по навигации — явное действие пользователя/интерфейса. cancel
  // только при активной речи, а не без нужды перед каждым новым speak().
  // Если активный native-запрос уже остановлен cleanup, повторный cancel не
  // нужен. Но iOS-прайм может играть отдельно от pending/online запроса.
  if ((!hadTrackedRequest || !hadTrackedUtterance) && s && (s.speaking || s.pending)) {
    try { s.cancel(); } catch (_) { /* noop */ }
  }
  const audioSrc = String(audioElement?.src || '');
  if (unlockInProgress && (!audioSrc || audioSrc.startsWith('data:'))) {
    // Навигация может отменить silent play() до его Promise. Не сохраняем
    // фиктивный unlocked: следующее касание заново разблокирует элемент.
    audioUnlocked = false;
    invalidateAudioUnlock();
  }
  try { audioElement?.pause?.(); } catch (_) { /* noop */ }
  setStatus('idle', '', '');
}
