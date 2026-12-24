// Озвучка (Web Speech Synthesis), распознавание речи (Web Speech API), сравнение произношения.
import { norm, levenshtein } from './answer.js';

let voicesCache = [];
let currentUtterance = null;

function loadVoices() {
  if (!('speechSynthesis' in window)) return [];
  voicesCache = window.speechSynthesis.getVoices();
  return voicesCache;
}

if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function germanVoices() {
  const all = voicesCache.length ? voicesCache : loadVoices();
  return all.filter((v) => /^de(-|_)/i.test(v.lang));
}

export function allVoicesForUI() {
  const all = voicesCache.length ? voicesCache : loadVoices();
  const de = all.filter((v) => /^de(-|_)/i.test(v.lang));
  return de.length ? de : all.slice(0, 20);
}

export function ttsAvailable() {
  return 'speechSynthesis' in window && germanVoices().length > 0;
}

export function speak(text, { rate, voiceURI, slow = false, onEnd } = {}) {
  if (!('speechSynthesis' in window) || !text) {
    onEnd?.();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = germanVoices();
    const chosen = voices.find((v) => v.voiceURI === voiceURI) || voices[0];
    if (chosen) u.voice = chosen;
    u.lang = chosen?.lang || 'de-DE';
    u.rate = slow ? Math.max(0.55, (rate || 0.85) - 0.2) : (rate || 0.85);
    u.pitch = 1;
    if (onEnd) u.onend = onEnd;
    u.onerror = () => onEnd?.();
    currentUtterance = u;
    window.speechSynthesis.speak(u);
    return true;
  } catch (e) {
    console.warn('Озвучка недоступна:', e);
    onEnd?.();
    return false;
  }
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  currentUtterance = null;
}

export function speechRecognitionAvailable() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function recognize({ onResult, onEnd, onError, lang = 'de-DE' } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.('Браузер не поддерживает распознавание речи. Можно оценить произношение самостоятельно.');
    return null;
  }
  const rec = new SR();
  rec.lang = lang;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => onResult?.(e.results[0][0].transcript);
  rec.onerror = (e) => onError?.(e.error === 'not-allowed'
    ? 'Доступ к микрофону запрещён — разрешите его в настройках браузера.'
    : 'Микрофон не ответил. Попробуйте ещё раз или оцените себя вручную.');
  rec.onend = () => onEnd?.();
  try { rec.start(); } catch (e) { onError?.('Не удалось включить микрофон.'); }
  return rec;
}

export function compareSpoken(target, heard) {
  const clean = (s) => norm(s).split(' ').filter(Boolean);
  const a = clean(target), b = clean(heard);
  if (!a.length) return { score: 0, words: [] };
  const bUsed = new Set();
  const words = a.map((w) => {
    let bestIdx = -1, bestDist = 99;
    b.forEach((h, i) => {
      if (bUsed.has(i)) return;
      const d = levenshtein(w, h);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    });
    const pass = bestDist <= Math.max(1, Math.floor(w.length / 5));
    if (bestIdx >= 0) bUsed.add(bestIdx);
    return { word: w, ok: pass };
  });
  const matched = words.filter((x) => x.ok).length;
  return { score: Math.round((matched / words.length) * 100), words };
}

// Короткий ненавязчивый звук подтверждения / ошибки (Web Audio, без файлов)
export function beep(type = 'ok') {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new (window.__dkAudioCtx || AC)();
    window.__dkAudioCtx = AC;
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
