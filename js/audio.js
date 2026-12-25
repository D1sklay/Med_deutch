// Озвучка (Web Speech Synthesis), распознавание речи (Web Speech API), сравнение произношения.
// Особенности мобильных браузеров:
//  • iOS Safari разрешает speak() только после пользовательского жеста и плохо переносит
//    cancel() + speak() в одном тике → первый жест «разблокирует» движок тихой репликой;
//  • Android Chrome обрезает длинные фразы и делает паузу ~15 с → текст режется на куски
//    и во время речи поддерживается pause()/resume();
//  • списки голосов на телефонах приходят асинхронно через voiceschanged.
import { norm, levenshtein } from './answer.js';

let voicesCache = [];
let keepAliveTimer = null;
let primed = false;
let speakToken = 0;

const win = () => (typeof window !== 'undefined' ? window : null);
const synth = () => (win() && 'speechSynthesis' in window ? window.speechSynthesis : null);
const ua = () => win()?.navigator?.userAgent || '';
const isIOS = () => /iPhone|iPad|iPod/i.test(ua());
const isAndroid = () => /Android/i.test(ua());

function loadVoices() {
  const s = synth();
  if (!s) return [];
  const list = s.getVoices() || [];
  if (list.length || !voicesCache.length) voicesCache = list;
  return voicesCache;
}

if (synth()) {
  loadVoices();
  if (synth().addEventListener) synth().addEventListener('voiceschanged', loadVoices);
  else synth().onvoiceschanged = loadVoices;
}

/** Немецкие голоса: сначала de-DE, затем de / de-AT / de-CH, локальные предпочтительнее. */
export function germanVoices() {
  const all = loadVoices();
  const score = (v) => (/^de[-_]DE$/i.test(v.lang) ? 3 : /^de$/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0);
  return all
    .filter((v) => /^de($|[-_])/i.test(v.lang))
    .sort((a, b) => score(b) - score(a));
}

export function allVoicesForUI() {
  const all = loadVoices();
  const de = germanVoices();
  return de.length ? de : all.slice(0, 20);
}

/** API синтеза речи есть и доступен немецкий голос (или голоса ещё загружаются асинхронно). */
export function ttsAvailable() {
  if (!synth() || (typeof SpeechSynthesisUtterance === 'undefined' && !(win() && 'SpeechSynthesisUtterance' in window))) {
    return false;
  }
  const all = loadVoices();
  if (all.length > 0) return germanVoices().length > 0;
  return true;
}

/** Вызывается на первом касании: разблокирует TTS в iOS и обновляет голоса. */
export function primeSpeech() {
  const s = synth();
  if (!s) return false;
  loadVoices();
  if (primed) return true;
  primed = true;
  try {
    s.resume?.();
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    u.rate = 1;
    u.lang = 'de-DE';
    s.speak(u);
  } catch (_) { /* браузер без Web Speech */ }
  return true;
}

function stopKeepAlive() {
  if (keepAliveTimer) { clearInterval(keepAliveTimer); keepAliveTimer = null; }
}

/** Android Chrome замолкает на длинных репликах — периодически будим движок. */
function startKeepAlive(token) {
  if (!isAndroid()) return;
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    if (token !== speakToken) return stopKeepAlive();
    const s = synth();
    if (!s || !s.speaking) return stopKeepAlive();
    try { s.pause(); s.resume(); } catch (_) {}
  }, 8000);
}

function chunksOf(text, max = 180) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (w.length > max) {
      if (cur) { out.push(cur); cur = ''; }
      for (let i = 0; i < w.length; i += max) out.push(w.slice(i, i + max));
      continue;
    }
    if (cur && (cur.length + 1 + w.length) > max) { out.push(cur); cur = w; }
    else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out.length ? out : [String(text)];
}

export function speak(text, { rate, voiceURI, slow = false, onEnd } = {}) {
  const s = synth();
  if (!s || !text) { onEnd?.(); return false; }
  primeSpeech();
  const de = germanVoices();
  const chosen = de.find((v) => v.voiceURI === voiceURI)
    || de.find((v) => /^de[-_]DE$/i.test(v.lang))
    || de[0];
  const chunks = chunksOf(text);
  let idx = 0;
  const myToken = ++speakToken;
  stopKeepAlive();

  try { if (s.speaking || s.pending) s.cancel(); } catch (_) {}

  const speakNext = () => {
    if (myToken !== speakToken) return;
    if (idx >= chunks.length) { stopKeepAlive(); onEnd?.(); return; }
    const u = new SpeechSynthesisUtterance(chunks[idx++]);
    if (chosen) u.voice = chosen;
    u.lang = chosen?.lang || 'de-DE';
    u.rate = slow ? Math.max(0.55, (rate || 0.85) - 0.2) : (rate || 0.85);
    u.pitch = 1;
    u.volume = 1;
    u.onend = () => { if (myToken === speakToken) speakNext(); };
    u.onerror = () => { if (myToken === speakToken) { stopKeepAlive(); onEnd?.(); } };
    try {
      s.resume?.();
      // На iOS cancel() и немедленный speak() в одном тике иногда теряют реплику.
      if (isIOS()) setTimeout(() => { if (myToken === speakToken) s.speak(u); }, 50);
      else s.speak(u);
      startKeepAlive(myToken);
    } catch (e) {
      console.warn('Озвучка недоступна:', e);
      stopKeepAlive();
      onEnd?.();
    }
  };

  speakNext();
  return true;
}

export function stopSpeaking() {
  speakToken++;
  stopKeepAlive();
  const s = synth();
  if (s) { try { s.cancel(); } catch (_) {} }
}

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
    if (ctx.state === 'suspended') ctx.resume?.().catch(() => {});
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
