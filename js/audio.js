// Распознавание речи, сравнение произношения и короткие сигналы.
// Озвучка вынесена в js/tts.js: там живут системный TTS и независимый MP3 fallback.
import { norm, levenshtein } from './answer.js';

export {
  ONLINE_ENDPOINTS,
  allVoicesForUI,
  chunksOf,
  germanVoices,
  getTTSStatus,
  normalizeLang,
  onlineTtsAvailable,
  onlineTtsUrl,
  primeSpeech,
  speak,
  speakAsync,
  stopSpeaking,
  ttsAvailable,
} from './tts.js';

const win = () => (typeof window !== 'undefined' ? window : null);

/**
 * Наличие конструктора — только возможность попытаться запустить API.
 * Разрешение, устройство и сервис распознавания проверяются событиями
 * recognition, а не этим предикатом.
 */
export function speechRecognitionAvailable() {
  const w = win();
  return !!(w && (w.SpeechRecognition || w.webkitSpeechRecognition));
}

/** Микрофон нельзя использовать на незащищённом HTTP-странице (кроме localhost). */
export function speechRecognitionContextError() {
  const w = win();
  if (!w) return 'Микрофон доступен только на HTTPS или localhost.';
  const location = w.location || (typeof globalThis.location !== 'undefined' ? globalThis.location : null);
  const hostname = String(location?.hostname || '').toLowerCase();
  const local = !hostname || ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
  if (w.isSecureContext === false || (location?.protocol === 'http:' && !local)) {
    return 'Для микрофона откройте сайт по HTTPS (или localhost) и разрешите доступ в браузере.';
  }
  return '';
}

const RECOGNITION_TIMEOUT = 12000;

const recognitionErrorMessage = (code) => {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Доступ к микрофону или распознаванию речи запрещён. Разрешите микрофон для сайта в настройках браузера; если запрет остаётся, оцените себя вручную.';
    case 'audio-capture':
      return 'Микрофон не найден или занят другим приложением. Проверьте устройство ввода и закройте программы, которые используют микрофон.';
    case 'network':
      return 'Сервис распознавания речи не ответил. Проверьте интернет или оцените произношение вручную.';
    case 'language-not-supported':
      return 'Этот браузер не поддерживает распознавание немецкого языка. Можно оценить произношение вручную.';
    case 'no-speech':
      return 'Речь не распознана. Говорите чётче и ближе к микрофону, либо выберите оценку вручную.';
    case 'timeout':
      return 'Браузер не вернул распознавание. Проверьте микрофон и разрешения или оцените себя вручную.';
    case 'no-start':
      return 'Браузер не запустил микрофон. Проверьте разрешения и устройство ввода, либо оцените себя вручную.';
    default:
      return 'Микрофон не запустился. Попробуйте ещё раз или оцените себя вручную.';
  }
};

let activeRecognition = null;

export function cancelRecognition() {
  const session = activeRecognition;
  if (!session) return;
  activeRecognition = null;
  session.cancelled = true;
  if (session.timer) clearTimeout(session.timer);
  const rec = session.rec;
  try {
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onspeechstart = null;
    rec.onnomatch = null;
    rec.abort?.();
  } catch (_) {}
}

export function recognize({
  onResult, onEnd, onError, onStatus, lang = 'de-DE', timeout = RECOGNITION_TIMEOUT,
} = {}) {
  const w = win();
  const contextError = speechRecognitionContextError();
  if (contextError) {
    onError?.(contextError, { code: 'insecure-context' });
    return null;
  }
  const constructors = w && [w.SpeechRecognition, w.webkitSpeechRecognition]
    .filter((Ctor, index, all) => typeof Ctor === 'function' && all.indexOf(Ctor) === index);
  if (!constructors?.length) {
    onError?.('Браузер не поддерживает распознавание речи. Можно оценить произношение самостоятельно.', { code: 'unsupported' });
    return null;
  }
  cancelRecognition();

  let rec = null;
  for (const Ctor of constructors) {
    try { rec = new Ctor(); break; } catch (_) { /* попробуем другой конструктор браузера */ }
  }
  if (!rec) {
    onError?.('Не удалось инициализировать микрофон. Оцените себя вручную.', { code: 'init-failed' });
    return null;
  }

  try {
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
  } catch (_) { /* некоторые старые WebView позволяют задать только lang */ }

  const session = {
    rec, timer: null, cancelled: false, errorReported: false,
    resultReceived: false, started: false, audioStarted: false,
  };
  activeRecognition = session;
  const isActive = () => activeRecognition === session && !session.cancelled;
  const clearTimer = () => {
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
  };
  const reportError = (code, message = recognitionErrorMessage(code)) => {
    if (!isActive() || session.errorReported || session.resultReceived) return;
    session.errorReported = true;
    clearTimer();
    try { onStatus?.({ state: 'error', code }); } catch (_) {}
    try { onError?.(message, { code }); } catch (_) {}
  };

  rec.onstart = () => {
    if (!isActive()) return;
    session.started = true;
    try { onStatus?.({ state: 'starting' }); } catch (_) {}
  };
  rec.onaudiostart = () => {
    if (!isActive()) return;
    session.audioStarted = true;
    try { onStatus?.({ state: 'listening' }); } catch (_) {}
  };
  rec.onspeechstart = () => {
    if (!isActive()) return;
    try { onStatus?.({ state: 'speaking' }); } catch (_) {}
  };
  rec.onresult = (event) => {
    if (!isActive()) return;
    const transcript = event?.results?.[0]?.[0]?.transcript?.trim();
    if (!transcript) return;
    session.resultReceived = true;
    clearTimer();
    try { onResult?.(transcript); } catch (_) {}
  };
  rec.onerror = (event) => {
    if (!isActive()) return;
    const code = event?.error || 'unknown';
    reportError(code);
  };
  rec.onnomatch = () => reportError('no-speech');
  rec.onend = () => {
    if (!isActive()) return;
    clearTimer();
    if (!session.errorReported && !session.resultReceived) {
      const code = session.started || session.audioStarted ? 'no-speech' : 'no-start';
      reportError(code);
    }
    activeRecognition = null;
    try { onEnd?.(); } catch (_) {}
  };

  // Некоторые Chromium-сборки вообще не отправляют start/error/end. Не оставляем
  // интерфейс в «Слушаю…» бесконечно: даём понятный fallback и останавливаем API.
  const wait = Number(timeout);
  session.timer = setTimeout(() => {
    if (!isActive() || session.errorReported || session.resultReceived) return;
    reportError('timeout', session.audioStarted
      ? 'Микрофон включился, но распознавание не вернуло текст. Проверьте интернет и службу речи браузера или оцените себя вручную.'
      : recognitionErrorMessage('no-start'));
    try { rec.abort?.(); } catch (_) {}
  }, Number.isFinite(wait) && wait > 0 ? Math.max(10, wait) : RECOGNITION_TIMEOUT);

  try { rec.start(); } catch (error) {
    const code = error?.name === 'InvalidStateError' ? 'already-started' : 'start-failed';
    reportError(code, code === 'already-started'
      ? 'Распознавание уже запускается. Дождитесь завершения или оцените себя вручную.'
      : 'Не удалось включить микрофон. Проверьте разрешения или оцените себя вручную.');
    activeRecognition = null;
  }
  return rec;
}

export function compareSpoken(target, heard) {
  const clean = (s) => norm(s).split(' ').filter(Boolean);
  const a = clean(target), b = clean(heard);
  if (!a.length) return { score: 0, words: [] };
  let cursor = 0;
  const words = a.map((w) => {
    const allow = w.length <= 3 ? 0 : Math.max(1, Math.floor(w.length / 5));
    let found = -1;
    // Ищем ближайшее совпадение в порядке произнесения (допускаем пропуск одного лишнего слова)
    for (let j = cursor; j < Math.min(b.length, cursor + 3); j++) {
      if (levenshtein(w, b[j]) <= allow) { found = j; break; }
    }
    if (found >= 0) {
      cursor = found + 1;
      return { word: w, ok: true };
    }
    // Слово пропущено или сказано не в том порядке — сдвигаем курсор, если слово встретилось дальше
    for (let j = cursor; j < b.length; j++) {
      if (levenshtein(w, b[j]) <= allow) { cursor = j + 1; break; }
    }
    return { word: w, ok: false };
  });
  const matched = words.filter((x) => x.ok).length;
  return { score: Math.round((matched / words.length) * 100), words };
}

// Короткий ненавязчивый звук подтверждения / ошибки (Web Audio, без файлов)
export function beep(type = 'ok', enabled = true) {
  if (!enabled) return;
  try {
    const w = win();
    if (!w) return;
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return;
    // Переиспользуем один контекст: мобильные Safari/Chrome ограничивают их число.
    if (!w.__dkAudioCtx || w.__dkAudioCtx.state === 'closed') w.__dkAudioCtx = new AC();
    const ctx = w.__dkAudioCtx;
    if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = type === 'ok' ? 660 : type === 'bad' ? 220 : 440;
    gain.gain.value = 0.035;
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.13);
  } catch (_) { /* звук необязателен */ }
}
