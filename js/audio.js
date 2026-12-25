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

export function speechRecognitionAvailable() {
  const w = win();
  return !!(w && (w.SpeechRecognition || w.webkitSpeechRecognition));
}

let activeRecognition = null;

export function cancelRecognition() {
  if (!activeRecognition) return;
  const rec = activeRecognition;
  activeRecognition = null;
  try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.abort?.(); } catch (_) {}
}

export function recognize({ onResult, onEnd, onError, lang = 'de-DE' } = {}) {
  const w = win();
  const SR = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
  if (!SR) {
    onError?.('Браузер не поддерживает распознавание речи. Можно оценить произношение самостоятельно.');
    return null;
  }
  cancelRecognition();
  const rec = new SR();
  activeRecognition = rec;
  rec.lang = lang;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => { if (activeRecognition === rec) onResult?.(e.results[0][0].transcript); };
  rec.onerror = (e) => {
    if (activeRecognition !== rec) return;
    onError?.(e.error === 'not-allowed'
      ? 'Доступ к микрофону запрещён — разрешите его в настройках браузера.'
      : 'Микрофон не ответил. Попробуйте ещё раз или оцените себя вручную.');
  };
  rec.onend = () => {
    if (activeRecognition === rec) activeRecognition = null;
    onEnd?.();
  };
  try { rec.start(); } catch (e) { activeRecognition = null; onError?.('Не удалось включить микрофон.'); }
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
