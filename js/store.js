import { newCardState, reviewCard } from './srs.js';
import { slug, TOPICS, TRACKS, LEVELS, canonicalEntryId } from './data/helpers.js';
import { DEFAULT_THEME, resolveTheme } from './ui/themes.js';
import { sanitizeSession } from './session.js';

const KEY = 'deutsch_klinik_state_v1';
// Две резервные копии вместо одной: свежая (перед последним импортом/сбросом)
// и предыдущая. Если свежая тоже окажется битой, восстановление дойдёт до второй.
const BACKUP_KEY = KEY + '_backup';
const BACKUP_KEY_OLD = KEY + '_backup_prev';
const FILTERS_KEY = 'deutsch_klinik_filters_v1';
const VERSION = 1;
const VALID_SRS_STATES = new Set(['new', 'learning', 'review', 'relearning']);
const VALID_ARTICLES = new Set(['der', 'die', 'das']);
const SAFE_ID_RE = /^[a-zA-Z0-9_:-]+$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

let customSeq = 0;
let lastSaveError = null;

function emit(type, detail) {
  try {
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(type, { detail }));
    }
  } catch (_) { /* событие необязательно */ }
}

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isDateKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

function defaults() {
  return {
    version: VERSION,
    srs: {},                 // id -> состояние SRS
    mistakes: {},            // id -> { count, last, modes: [] }
    grammarMistakes: {},     // ruleId -> { count, last, title, items: [вопросы для повторного разбора] }
    favorites: [],           // id -> избранные слова; не связаны с удалением из SRS
    activeSessions: {},      // незавершённые тренировки, можно продолжить после навигации
    doneLessons: [],
    doneDialogues: [],
    doneTexts: [],
    custom: [],              // карточки пользователя
    customTexts: [],         // свои тексты чтения (только на этом устройстве)
    settings: {
      rate: 0.85,            // чуть медленнее для <A1
      voiceURI: '',
      ttsEngine: 'auto',     // auto: системный голос + интернет-MP3 fallback
      theme: DEFAULT_THEME,
      newPerSession: 12,
      reviewPerSession: 30,
      showHints: true,
      autoSpeak: true,
      beep: true,
      sentenceLevel: 'normal',
      sentenceStreak: 0,
      sentenceTrack: 'alltag',
      tenseTrack: 'alltag',
      tenseFocus: 'mixed',
      navCollapsed: [],
      bottomNav: null,
      quickAccess: null,
      dailyGoal: 0,          // дневная цель: завершённых раундов упражнений (0 — выключено)
    },
    stats: {
      days: {},              // 'YYYY-MM-DD' -> { answers, correct, sessions }
      streak: 0,
      lastDay: null,
      sprintBest: 0,
      totalAnswers: 0,
      totalCorrect: 0,
    },
  };
}

function sanitizeSrsEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const stateName = VALID_SRS_STATES.has(raw.state) ? raw.state : 'new';
  const ease = isFiniteNum(raw.ease) ? Math.max(1.3, Math.min(3.0, raw.ease)) : 2.5;
  const interval = isFiniteNum(raw.interval) ? Math.max(0, Math.round(raw.interval)) : 0;
  const due = isFiniteNum(raw.due) && raw.due >= 0 ? raw.due : Date.now();
  const step = isFiniteNum(raw.step) ? Math.max(0, Math.round(raw.step)) : 0;
  const reps = isFiniteNum(raw.reps) ? Math.max(0, Math.round(raw.reps)) : 0;
  const lapses = isFiniteNum(raw.lapses) ? Math.max(0, Math.round(raw.lapses)) : 0;
  const last = isFiniteNum(raw.last) && raw.last >= 0 ? raw.last : null;
  return { state: stateName, step, interval, ease, due, reps, lapses, last };
}

function srsRank(s) {
  if (!s) return -1;
  const w = s.state === 'review' ? 3 : s.state === 'relearning' ? 2 : s.state === 'learning' ? 1 : 0;
  return w * 1_000_000 + s.interval * 100 + s.reps;
}

function sanitizeMistakeEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const count = isFiniteNum(raw.count) && raw.count > 0 ? Math.round(raw.count) : 1;
  const last = isFiniteNum(raw.last) && raw.last >= 0 ? raw.last : 0;
  const modes = Array.isArray(raw.modes) ? raw.modes.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()) : [];
  return { count, last, modes: [...new Set(modes)] };
}

const GRAMMAR_MAX_ITEMS = 5;
// Типы грамматических заданий, которые журнал умеет проигрывать повторно.
const GRAMMAR_KINDS = new Set(['plural']);
const clipStr = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * Вопрос грамматики для журнала ошибок: храним ровно то, что нужно, чтобы
 * задать его повторно (без служебных полей и без ссылок на корпус).
 */
function sanitizeGrammarQuestion(raw) {
  if (!isPlainObject(raw)) return null;
  const prompt = clipStr(raw.prompt, 300).trim();
  if (!prompt) return null;
  const options = Array.isArray(raw.options)
    ? raw.options.filter((o) => typeof o === 'string' && o.trim()).slice(0, 6).map((o) => o.slice(0, 120))
    : [];
  const entryId = clipStr(raw.entryId, 160).trim();
  // kind нужен, чтобы повтор из журнала знал тип задания: у вопроса о
  // множественном числе нет вариантов, ответ вводят в поле, и без kind
  // он превращался в «choice без вариантов» — пустой экран.
  const kind = GRAMMAR_KINDS.has(raw.kind) ? raw.kind : null;
  return {
    kind,
    prompt,
    sub: clipStr(raw.sub, 300),
    answer: clipStr(raw.answer, 120),
    options,
    speak: clipStr(raw.speak, 300),
    explanation: clipStr(raw.explanation, 600),
    entryId: entryId && !FORBIDDEN_KEYS.has(entryId) ? entryId : null,
  };
}

function sanitizeGrammarEntry(raw) {
  if (!isPlainObject(raw)) return null;
  const items = Array.isArray(raw.items)
    ? raw.items.map(sanitizeGrammarQuestion).filter(Boolean).slice(0, GRAMMAR_MAX_ITEMS)
    : [];
  const count = isFiniteNum(raw.count) && raw.count > 0 ? Math.round(raw.count) : items.length;
  if (!count && !items.length) return null;
  return {
    count: Math.max(count, 1),
    last: isFiniteNum(raw.last) && raw.last > 0 ? raw.last : 0,
    title: clipStr(raw.title, 120),
    items,
  };
}

function sanitizeStringArray(arr) {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))];
}

function sanitizeCustomId(rawId, de, index) {
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (trimmed && !FORBIDDEN_KEYS.has(trimmed) && SAFE_ID_RE.test(trimmed)) {
      return trimmed;
    }
    const cleaned = trimmed.replace(/[^a-zA-Z0-9_:-]+/g, '_').replace(/^_+|_+$/g, '');
    if (cleaned && !FORBIDDEN_KEYS.has(cleaned)) return cleaned;
  }
  return `user_imported_${index}__${slug(de) || 'card'}`;
}

const MAX_CUSTOM_TEXT_BODY = 30000;
const MAX_CUSTOM_TEXT_TITLE = 120;
const MAX_CUSTOM_TEXTS = 100;

function cleanCustomTextInput(input) {
  const src = isPlainObject(input) ? input : {};
  const body = typeof src.body === 'string' ? src.body.trim() : '';
  if (!body) throw new Error('Вставьте немецкий текст');
  if (body.length > MAX_CUSTOM_TEXT_BODY) {
    throw new Error(`Текст слишком длинный: максимум ${MAX_CUSTOM_TEXT_BODY} символов`);
  }
  let title = typeof src.title === 'string' ? src.title.replace(/\s+/g, ' ').trim().slice(0, MAX_CUSTOM_TEXT_TITLE) : '';
  if (!title) {
    const words = body.split(/\s+/).filter(Boolean);
    title = words.slice(0, 6).join(' ') + (words.length > 6 ? '…' : '');
  }
  return { title, body };
}

function sanitizeCustomText(raw) {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^mytext_[a-z0-9_]+$/i.test(id) || id.length > 60) return null;
  let clean;
  try { clean = cleanCustomTextInput(raw); } catch (_) { return null; }
  return { id, title: clean.title, body: clean.body, createdAt: isFiniteNum(raw.createdAt) ? raw.createdAt : 0 };
}

function sanitizeCustomCard(raw, index = 0) {
  if (!isPlainObject(raw)) return null;
  const deRaw = typeof raw.de === 'string' ? raw.de.trim() : '';
  const ru = typeof raw.ru === 'string' && raw.ru.trim() ? raw.ru.trim() : '';
  if (!deRaw || !ru) return null;
  const article = VALID_ARTICLES.has(raw.article) ? raw.article : null;
  const stemFromDe = deRaw.replace(/^(der|die|das)\s+/i, '').trim();
  const de = article ? `${article} ${stemFromDe}` : deRaw;
  const id = sanitizeCustomId(raw.id, de, index);
  const type = ['noun', 'verb', 'adj', 'adv', 'word', 'phrase'].includes(raw.type)
    ? raw.type
    : (article ? 'noun' : 'phrase');
  const pluralRaw = typeof raw.plural === 'string' ? raw.plural.trim().replace(/^die\s+/i, '').trim() : '';
  const plural = pluralRaw || (article ? '-' : null);
  const track = TRACKS[raw.track] ? raw.track : 'klinik';
  const level = LEVELS.includes(raw.level) ? raw.level : 'A1';
  const topic = TOPICS[raw.topic] ? raw.topic : 'klinik_dokumentation';
  const tip = typeof raw.tip === 'string' ? raw.tip.trim() : '';
  let ex = null;
  if (isPlainObject(raw.ex) && typeof raw.ex.de === 'string' && typeof raw.ex.ru === 'string' && raw.ex.de.trim() && raw.ex.ru.trim()) {
    ex = { de: raw.ex.de.trim(), ru: raw.ex.ru.trim() };
  }
  return {
    id,
    de,
    ru,
    type,
    article,
    stem: article ? (typeof raw.stem === 'string' && raw.stem.trim() ? raw.stem.replace(/^(der|die|das)\s+/i, '').trim() : stemFromDe) : null,
    plural,
    track,
    level,
    topic,
    tip,
    ex,
    custom: true,
  };
}

function sanitizeState(parsed) {
  const base = defaults();
  if (!isPlainObject(parsed)) return base;

  // srs — мигрируем старые id дублей на канонические, сохраняем более продвинутое состояние
  if (isPlainObject(parsed.srs)) {
    for (const [rawId, val] of Object.entries(parsed.srs)) {
      if (typeof rawId !== 'string' || !rawId.trim() || FORBIDDEN_KEYS.has(rawId)) continue;
      const id = canonicalEntryId(rawId);
      if (FORBIDDEN_KEYS.has(id)) continue;
      const clean = sanitizeSrsEntry(val);
      if (!clean) continue;
      if (!base.srs[id] || srsRank(clean) > srsRank(base.srs[id])) {
        base.srs[id] = clean;
      }
    }
  }

  // mistakes — мигрируем старые id дублей и объединяем счётчики
  if (isPlainObject(parsed.mistakes)) {
    for (const [rawId, val] of Object.entries(parsed.mistakes)) {
      if (typeof rawId !== 'string' || !rawId.trim() || FORBIDDEN_KEYS.has(rawId)) continue;
      const id = canonicalEntryId(rawId);
      if (FORBIDDEN_KEYS.has(id)) continue;
      const clean = sanitizeMistakeEntry(val);
      if (!clean) continue;
      if (!base.mistakes[id]) {
        base.mistakes[id] = clean;
      } else {
        const prev = base.mistakes[id];
        base.mistakes[id] = {
          count: prev.count + clean.count,
          last: Math.max(prev.last, clean.last),
          modes: [...new Set([...prev.modes, ...clean.modes])],
        };
      }
    }
  }

  // grammarMistakes — отдельный журнал правил: промах по грамматике не должен
  // попадать в очередь слов, у него нет карточки в корпусе.
  if (isPlainObject(parsed.grammarMistakes)) {
    for (const [rawId, val] of Object.entries(parsed.grammarMistakes)) {
      if (typeof rawId !== 'string' || !rawId.trim() || FORBIDDEN_KEYS.has(rawId)) continue;
      const clean = sanitizeGrammarEntry(val);
      if (!clean) continue;
      const prev = base.grammarMistakes[rawId];
      base.grammarMistakes[rawId] = prev
        ? {
            count: prev.count + clean.count,
            last: Math.max(prev.last, clean.last),
            title: prev.title || clean.title,
            items: [...prev.items, ...clean.items]
              .filter((q, i, arr) => arr.findIndex((x) => x.prompt === q.prompt) === i)
              .slice(0, GRAMMAR_MAX_ITEMS),
          }
        : clean;
    }
  }

  // lists
  // Избранное независимо от SRS: после закрепления метка сохраняется.
  // Старые id дублей приводим к каноническим, чтобы не потерять метку.
  const rawFavorites = parsed.favorites ?? parsed.favourites;
  if (Array.isArray(rawFavorites)) {
    base.favorites = [...new Set(rawFavorites
      .filter((id) => typeof id === 'string' && id.trim() && !FORBIDDEN_KEYS.has(id))
      .map(canonicalEntryId)
      .filter((id) => !FORBIDDEN_KEYS.has(id)))];
  }
  if (isPlainObject(parsed.activeSessions)) {
    for (const [rawKey, rawSession] of Object.entries(parsed.activeSessions)) {
      if (!rawKey || rawKey.length > 200 || FORBIDDEN_KEYS.has(rawKey)) continue;
      const clean = sanitizeSession(rawSession);
      if (clean) base.activeSessions[rawKey] = clean;
    }
  }
  if (Array.isArray(parsed.doneLessons)) base.doneLessons = sanitizeStringArray(parsed.doneLessons);
  if (Array.isArray(parsed.doneDialogues)) base.doneDialogues = sanitizeStringArray(parsed.doneDialogues);
  if (Array.isArray(parsed.doneTexts)) base.doneTexts = sanitizeStringArray(parsed.doneTexts);

  // custom cards
  if (Array.isArray(parsed.custom)) {
    const seenIds = new Set();
    parsed.custom.forEach((item, idx) => {
      const card = sanitizeCustomCard(item, idx);
      if (card && !seenIds.has(card.id)) {
        seenIds.add(card.id);
        base.custom.push(card);
      }
    });
  }

  // custom texts
  if (Array.isArray(parsed.customTexts)) {
    const seenTextIds = new Set();
    parsed.customTexts.forEach((item) => {
      const text = sanitizeCustomText(item);
      if (text && !seenTextIds.has(text.id) && base.customTexts.length < MAX_CUSTOM_TEXTS) {
        seenTextIds.add(text.id);
        base.customTexts.push(text);
      }
    });
  }

  // settings
  if (isPlainObject(parsed.settings)) {
    const ps = parsed.settings;
    if (isFiniteNum(ps.rate)) base.settings.rate = Math.max(0.55, Math.min(1.25, ps.rate));
    if (typeof ps.voiceURI === 'string') base.settings.voiceURI = ps.voiceURI;
    if (['auto', 'system', 'online'].includes(ps.ttsEngine)) base.settings.ttsEngine = ps.ttsEngine;
    if (typeof ps.theme === 'string') base.settings.theme = resolveTheme(ps.theme).id;
    if (isFiniteNum(ps.newPerSession)) base.settings.newPerSession = Math.max(1, Math.min(60, Math.round(ps.newPerSession)));
    if (isFiniteNum(ps.reviewPerSession)) base.settings.reviewPerSession = Math.max(1, Math.min(100, Math.round(ps.reviewPerSession)));
    if (typeof ps.showHints === 'boolean') base.settings.showHints = ps.showHints;
    if (typeof ps.autoSpeak === 'boolean') base.settings.autoSpeak = ps.autoSpeak;
    if (typeof ps.beep === 'boolean') base.settings.beep = ps.beep;
    if (['easy', 'normal', 'hard'].includes(ps.sentenceLevel)) base.settings.sentenceLevel = ps.sentenceLevel;
    if (isFiniteNum(ps.sentenceStreak)) base.settings.sentenceStreak = Math.max(0, Math.min(5, Math.round(ps.sentenceStreak)));
    if (['alltag', 'klinik', 'all'].includes(ps.sentenceTrack)) base.settings.sentenceTrack = ps.sentenceTrack;
    if (['alltag', 'klinik', 'all'].includes(ps.tenseTrack)) base.settings.tenseTrack = ps.tenseTrack;
    if (['mixed', 'präsens', 'präteritum', 'perfekt', 'plusquamperfekt'].includes(ps.tenseFocus)) base.settings.tenseFocus = ps.tenseFocus;
    if (isFiniteNum(ps.dailyGoal)) base.settings.dailyGoal = Math.max(0, Math.min(20, Math.round(ps.dailyGoal)));
    if (Array.isArray(ps.navCollapsed)) {
      base.settings.navCollapsed = sanitizeStringArray(ps.navCollapsed)
        .filter((v) => v.length <= 40).slice(0, 8);
    }
    if (ps.bottomNav === null) base.settings.bottomNav = null;
    else if (Array.isArray(ps.bottomNav)) {
      base.settings.bottomNav = sanitizeStringArray(ps.bottomNav)
        .filter((v) => v.length <= 40).slice(0, 7);
    }
    if (ps.quickAccess === null) base.settings.quickAccess = null;
    else if (Array.isArray(ps.quickAccess)) {
      base.settings.quickAccess = sanitizeStringArray(ps.quickAccess)
        .filter((v) => v.length <= 40).slice(0, 12);
    }
  }

  // stats
  if (isPlainObject(parsed.stats)) {
    const pst = parsed.stats;
    if (isPlainObject(pst.days)) {
      for (const [k, v] of Object.entries(pst.days)) {
        if (!isDateKey(k) || !isPlainObject(v)) continue;
        base.stats.days[k] = {
          answers: isFiniteNum(v.answers) ? Math.max(0, Math.round(v.answers)) : 0,
          correct: isFiniteNum(v.correct) ? Math.max(0, Math.round(v.correct)) : 0,
          sessions: isFiniteNum(v.sessions) ? Math.max(0, Math.round(v.sessions)) : 0,
          rounds: isFiniteNum(v.rounds) ? Math.max(0, Math.round(v.rounds)) : 0,
        };
      }
    }
    base.stats.streak = isFiniteNum(pst.streak) ? Math.max(0, Math.round(pst.streak)) : 0;
    base.stats.lastDay = isDateKey(pst.lastDay) ? pst.lastDay : null;
    base.stats.sprintBest = isFiniteNum(pst.sprintBest) ? Math.max(0, Math.round(pst.sprintBest)) : 0;
    base.stats.totalAnswers = isFiniteNum(pst.totalAnswers) ? Math.max(0, Math.round(pst.totalAnswers)) : 0;
    base.stats.totalCorrect = isFiniteNum(pst.totalCorrect) ? Math.max(0, Math.round(pst.totalCorrect)) : 0;
    if (base.stats.totalCorrect > base.stats.totalAnswers) {
      base.stats.totalCorrect = base.stats.totalAnswers;
    }
    if (getStreak(base.stats) === 0) base.stats.streak = 0;
  }

  return base;
}

/** Возвращает актуальную серию дней: если пропущен больше одного дня подряд, возвращает 0. */
export function getStreak(stats = state.stats, now = new Date()) {
  if (!stats || !isDateKey(stats.lastDay) || !stats.streak) return 0;
  const today = todayKey(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const yesterday = todayKey(y);
  return (stats.lastDay === today || stats.lastDay === yesterday) ? stats.streak : 0;
}

// Наши сохранения всегда содержат хотя бы одно из этих полей. Пустой объект
// `{}` (или чужой JSON) не должен приниматься за прогресс: иначе он выглядел как
// «валидное состояние по умолчанию», и до резервной копии дело не доходило.
const STATE_KEYS = [
  'version', 'srs', 'mistakes', 'grammarMistakes', 'stats', 'doneLessons',
  'doneDialogues', 'doneTexts', 'custom', 'customTexts', 'favorites', 'settings', 'activeSessions',
];

export const isRecognizableState = (parsed) =>
  isPlainObject(parsed) && STATE_KEYS.some((key) => Object.prototype.hasOwnProperty.call(parsed, key));

function parseStoredKey(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!isRecognizableState(parsed)) return null;
  return sanitizeState(parsed);
}

let state = load();

export function load() {
  try {
    const main = parseStoredKey(KEY);
    if (main) return main;
  } catch (e) {
    console.warn('Не удалось прочитать прогресс:', e);
  }
  // Основного сохранения нет или оно не наше (пустой/битый JSON) — пробуем
  // резервные копии, а не молча отдаём пустое состояние по умолчанию.
  const bak = readBackup();
  if (bak) {
    console.warn(`Прогресс восстановлен из резервной копии (${bak.key})`);
    return bak.state;
  }
  return defaults();
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    lastSaveError = null;
    return true;
  } catch (e) {
    lastSaveError = e?.message || 'Не удалось сохранить данные в браузере';
    console.warn('Не удалось сохранить прогресс:', e);
    try {
      if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dk:save-error', { detail: { message: lastSaveError } }));
      }
    } catch (_) { /* событие необязательно */ }
    return false;
  }
}

/** Ротация резервных копий: текущая свежая копия сдвигается во вторую. */
function backupState() {
  try {
    const prev = localStorage.getItem(BACKUP_KEY);
    if (prev) localStorage.setItem(BACKUP_KEY_OLD, prev);
  } catch (_) { /* бэкап — best effort */ }
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(state)); } catch (_) { /* бэкап — best effort */ }
}

/** Пробует прочитать резервные копии по очереди: свежая, затем предыдущая. */
export function readBackup() {
  for (const key of [BACKUP_KEY, BACKUP_KEY_OLD]) {
    try {
      const bak = parseStoredKey(key);
      if (bak) return { state: bak, key };
    } catch (_) { /* битая копия — пробуем следующую */ }
  }
  return null;
}

export const getLastSaveError = () => lastSaveError;
export const getState = () => state;
export function isFavorite(id) {
  const key = canonicalEntryId(id);
  return Boolean(key) && (state.favorites || []).includes(key);
}

export function toggleFavorite(id) {
  const key = canonicalEntryId(id);
  if (!key) return state.favorites;
  state.favorites = isFavorite(key)
    ? (state.favorites || []).filter((item) => item !== key)
    : [...(state.favorites || []), key];
  save();
  emit('dk:favorite-changed', { id: key, favorite: isFavorite(key) });
  return state.favorites;
}

/** Сколько незавершённых тренировок держим одновременно (у каждого режима и урока свой ключ). */
const MAX_ACTIVE_SESSIONS = 12;

/** Убирает самые старые незавершённые тренировки, чтобы состояние не росло бесконечно. */
function pruneActiveSessions() {
  const sessions = state.activeSessions;
  if (!sessions) return;
  const keys = Object.keys(sessions);
  if (keys.length <= MAX_ACTIVE_SESSIONS) return;
  keys
    .sort((a, b) => (sessions[a]?.updatedAt || 0) - (sessions[b]?.updatedAt || 0))
    .slice(0, keys.length - MAX_ACTIVE_SESSIONS)
    .forEach((key) => { delete sessions[key]; });
}

export function saveActiveSession(key, session) {
  if (typeof key !== 'string' || !key || key.length > 200 || FORBIDDEN_KEYS.has(key)) return false;
  const clean = sanitizeSession({ ...(session || {}), updatedAt: Date.now() });
  if (!clean) return false;
  state.activeSessions ||= {};
  state.activeSessions[key] = clean;
  pruneActiveSessions();
  return save();
}

/**
 * Удаляет сохранённые тренировки, которые перестали соответствовать данным:
 * очищенная очередь ошибок или изменившийся список карточек.
 */
export function clearSessions(predicate) {
  if (!state.activeSessions || typeof predicate !== 'function') return false;
  let changed = false;
  for (const key of Object.keys(state.activeSessions)) {
    let drop = false;
    try { drop = predicate(key, state.activeSessions[key]); } catch (_) { drop = false; }
    if (drop) {
      delete state.activeSessions[key];
      changed = true;
    }
  }
  if (changed) save();
  return changed;
}

export function getActiveSession(key) {
  return state.activeSessions && Object.prototype.hasOwnProperty.call(state.activeSessions, key)
    ? state.activeSessions[key]
    : null;
}

export function clearActiveSession(key) {
  if (!state.activeSessions || !Object.prototype.hasOwnProperty.call(state.activeSessions, key)) return true;
  delete state.activeSessions[key];
  return save();
}

/**
 * Реестр незавершённых тренировок для дашборда («Продолжить занятие»):
 * сначала самые свежие. Возвращаются копии записей с ключом, чтобы
 * вызывающие не мутировали состояние хранилища напрямую.
 */
export function listActiveSessions() {
  if (!state.activeSessions) return [];
  return Object.entries(state.activeSessions)
    .filter(([, s]) => s && typeof s === 'object')
    .sort(([, a], [, b]) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map(([key, s]) => ({ key, ...s }));
}

/**
 * Фильтры режимов (дорожка/уровень/тема/избранное) живут отдельным ключом:
 * в экспорт прогресса они не попадают. Строка поиска намеренно не сохраняется —
 * после перезагрузки она чаще мешает, чем помогает.
 */
function sanitizeModeFilters(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [mode, f] of Object.entries(raw).slice(0, 32)) {
    if (!mode || mode.length > 40 || FORBIDDEN_KEYS.has(mode) || !isPlainObject(f)) continue;
    out[mode] = {
      track: typeof f.track === 'string' ? f.track.slice(0, 60) : 'all',
      level: typeof f.level === 'string' ? f.level.slice(0, 60) : 'all',
      topic: typeof f.topic === 'string' ? f.topic.slice(0, 1000) : 'all',
      favorite: f.favorite === 'favorites' ? 'favorites' : 'all',
    };
  }
  return out;
}

export function loadModeFilters() {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    return raw ? sanitizeModeFilters(JSON.parse(raw)) : {};
  } catch (_) { return {}; }
}

export function saveModeFilters(filtersByMode) {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(sanitizeModeFilters(filtersByMode)));
    return true;
  } catch (_) { return false; }
}

export const getSettings = () => state.settings;

export function setSetting(key, value) {
  state.settings[key] = value;
  return save();
}

export function getCardState(id) {
  return state.srs[id] || null;
}

export function schedule(id, rating, opts = {}) {
  const prev = state.srs[id] || newCardState();
  const now = typeof opts?.now === 'number' ? opts.now : Date.now();
  const rng = typeof opts === 'function' ? opts : (typeof opts?.rng === 'function' ? opts.rng : Math.random);
  const { state: next, label } = reviewCard(prev, rating, now, rng);
  state.srs[id] = next;
  save();
  return { next, label };
}

/** Добавляет слово в очередь повторения, не перезаписывая уже настроенные интервалы. */
export function enrollCard(id) {
  const now = Date.now();
  const existing = state.srs[id];
  if (!existing || existing.state === 'new') {
    const s = newCardState(now);
    s.state = 'learning';
    s.step = 0;
    s.due = now;
    state.srs[id] = s;
    save();
    return { status: 'enrolled', state: s };
  }
  if (existing.due <= now) {
    return { status: 'already_due', state: existing };
  }
  return { status: 'scheduled', state: existing };
}

export function gradeManually(id, status) {
  // Для текстов/уроков: пометить слово как выученное без принудительного рейтинга
  if (!state.srs[id]) {
    const s = newCardState();
    s.state = 'review';
    s.interval = status === 'known' ? 21 : 4;
    s.ease = 2.5;
    s.due = Date.now() + s.interval * 86400000;
    s.reps = 1;
    s.last = Date.now();
    state.srs[id] = s;
    save();
  }
}

export function addMistake(id, mode = '') {
  const m = state.mistakes[id] || { count: 0, last: 0, modes: [] };
  m.count++;
  m.last = Date.now();
  if (mode && !m.modes.includes(mode)) m.modes.push(mode);
  state.mistakes[id] = m;
  save();
}

export function clearMistake(id) {
  if (state.mistakes[id]) {
    delete state.mistakes[id];
    save();
  }
}

/**
 * Журнал ошибок грамматики: правилу не соответствует карточка словаря, поэтому
 * промахи живут отдельно от очереди слов и хранят сам вопрос для повторного разбора.
 */
export function addGrammarMistake(ruleId, title, question) {
  if (typeof ruleId !== 'string' || !ruleId.trim() || FORBIDDEN_KEYS.has(ruleId)) return;
  const q = sanitizeGrammarQuestion(question);
  // Без вопроса повторять нечего — такой промах не записываем и счётчик не трогаем.
  if (!q) return;
  const rec = state.grammarMistakes[ruleId] || { count: 0, last: 0, title: '', items: [] };
  rec.count++;
  rec.last = Date.now();
  if (typeof title === 'string' && title.trim()) rec.title = title.slice(0, 120);
  rec.items = [q, ...(rec.items || []).filter((x) => x.prompt !== q.prompt)].slice(0, GRAMMAR_MAX_ITEMS);
  state.grammarMistakes[ruleId] = rec;
  save();
}

/** Верный ответ на тот же вопрос убирает его из журнала; пустое правило — целиком. */
export function clearGrammarMistake(ruleId, prompt) {
  const rec = state.grammarMistakes[ruleId];
  if (!rec) return;
  if (typeof prompt === 'string' && prompt) {
    const items = rec.items || [];
    // Верный ответ на «свежий» вопрос того же правила не должен списывать
    // промах, который записан на другой вопрос.
    if (!items.some((x) => x.prompt === prompt)) return;
    const rest = items.filter((x) => x.prompt !== prompt);
    if (rest.length) {
      rec.items = rest;
      rec.count = Math.max(1, rec.count - 1);
      save();
      return;
    }
  }
  delete state.grammarMistakes[ruleId];
  save();
}

export const getGrammarMistakes = () => state.grammarMistakes;

const MISTAKES_SESSION_KEY = 'drill:mistakes';
const GRAMMAR_SESSION_PREFIX = 'drill:grammar:';

/** Полная очистка очереди ошибок вместе с сохранённой тренировкой по ней. */
export function clearAllMistakes() {
  state.mistakes = {};
  save();
  clearSessions((key) => key === MISTAKES_SESSION_KEY);
}

/** Убрать одну карточку из очереди ошибок: сохранённая очередь уже другая. */
export function clearMistakeAndQueue(id) {
  clearMistake(id);
  clearSessions((key) => key === MISTAKES_SESSION_KEY);
}

export function clearGrammarJournal() {
  state.grammarMistakes = {};
  save();
  // Журнал правил — источник вопросов для «Разбора ошибок»: после очистки
  // сохранённые тренировки по правилам открывали бы уже удалённые вопросы.
  clearSessions((key) => key.startsWith(GRAMMAR_SESSION_PREFIX));
}

export function recordAnswer(ok) {
  const key = todayKey();
  const d = state.stats.days[key] || { answers: 0, correct: 0, sessions: 0 };
  d.answers++;
  if (ok) d.correct++;
  state.stats.days[key] = d;
  state.stats.totalAnswers++;
  if (ok) state.stats.totalCorrect++;

  // Серия дней: обновляем только при первом ответе за день
  if (state.stats.lastDay !== key) {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yesterday = todayKey(y);
    if (!state.stats.lastDay || state.stats.lastDay > key) {
      state.stats.streak = Math.max(1, state.stats.streak || 1);
    } else if (state.stats.lastDay === yesterday) {
      state.stats.streak = (state.stats.streak || 0) + 1;
    } else {
      state.stats.streak = 1;
    }
    state.stats.lastDay = key;
    d.sessions++;
  }
  save();
}

export function recordSprint(score) {
  if (score > (state.stats.sprintBest || 0)) {
    state.stats.sprintBest = score;
    save();
  }
}

/** Один завершённый раунд упражнений: счётчик дневной цели занятий. */
export function recordRound() {
  const key = todayKey();
  const d = state.stats.days[key] || { answers: 0, correct: 0, sessions: 0, rounds: 0 };
  d.rounds = (d.rounds || 0) + 1;
  state.stats.days[key] = d;
  save();
}

/** Сколько раундов завершено сегодня (для дневной цели на обзоре). */
export function getTodayRounds() {
  return state.stats.days[todayKey()]?.rounds || 0;
}

export function markDone(list, id) {
  if (!Array.isArray(state[list])) return;
  if (!state[list].includes(id)) {
    state[list].push(id);
    save();
  }
}

export function isDone(list, id) {
  return Array.isArray(state[list]) && state[list].includes(id);
}

/** Собирает карточку своего слова, не трогая состояние: так батч-импорт делает один save(). */
function makeCustomEntry({ de, ru, article = '', plural = '', type, track, level, topic, tip = '', ex = null }) {
  const rawDe = typeof de === 'string' ? de.trim() : '';
  const rawRu = typeof ru === 'string' ? ru.trim() : '';
  if (!rawDe || !rawRu) throw new Error('Нужны немецкое слово и русский перевод');

  const cleanArticle = VALID_ARTICLES.has(article) ? article : '';
  // Срезаем любой ведущий артикль из ввода независимо от выбранного в форме:
  // «die» + введённое «der Mann» даёт «die Mann» и основу «Mann», а не «die der Mann».
  const nounStem = rawDe.replace(/^(der|die|das)\s+/i, '').trim();
  if (cleanArticle && !nounStem) throw new Error('Нужны немецкое слово и русский перевод');
  const cleanDe = cleanArticle && (type === 'noun' || !type) ? `${cleanArticle} ${nounStem}` : rawDe;
  const cleanTopic = TOPICS[topic] ? topic : 'klinik_dokumentation';
  const baseSlug = slug(cleanDe) || 'card';
  let id = '';
  do {
    customSeq++;
    const rand = Math.random().toString(36).slice(2, 6);
    id = `user_${cleanTopic}__${baseSlug}_${Date.now().toString(36)}_${customSeq}_${rand}`;
  } while (state.custom.some((e) => e.id === id));

  let cleanEx = null;
  if (isPlainObject(ex) && typeof ex.de === 'string' && typeof ex.ru === 'string' && ex.de.trim() && ex.ru.trim()) {
    cleanEx = { de: ex.de.trim(), ru: ex.ru.trim() };
  }
  return {
    id,
    de: cleanDe,
    ru: rawRu,
    type: type || (cleanArticle ? 'noun' : 'phrase'),
    article: cleanArticle || null,
    stem: (cleanArticle && (type === 'noun' || !type)) ? nounStem : null,
    plural: (typeof plural === 'string' && plural.trim().replace(/^die\s+/i, '').trim()) || (cleanArticle ? '-' : null),
    track: TRACKS[track] ? track : 'klinik',
    level: LEVELS.includes(level) ? level : 'A1',
    topic: cleanTopic,
    tip: (typeof tip === 'string' ? tip.trim() : ''),
    ex: cleanEx,
    custom: true,
  };
}

export function addCustomCard(input) {
  const entry = makeCustomEntry(input);
  state.custom.push(entry);
  save();
  return entry;
}

/**
 * Добавляет несколько своих карточек за один проход и одно сохранение.
 * `favorite: true` сразу помечает все добавленные карточки избранными —
 * это кнопка «импортировать в избранное» в словаре.
 */
export function addCustomCards(inputs, { favorite = false } = {}) {
  const added = [];
  const rejected = [];
  for (const input of Array.isArray(inputs) ? inputs : []) {
    try {
      const entry = makeCustomEntry(input || {});
      state.custom.push(entry);
      added.push(entry);
    } catch (e) {
      rejected.push({ input, reason: e && e.message ? e.message : 'не удалось добавить' });
    }
  }
  if (!added.length) return { added, rejected };
  if (favorite) {
    state.favorites = Array.isArray(state.favorites) ? state.favorites : [];
    for (const entry of added) {
      const key = canonicalEntryId(entry.id);
      if (key && !state.favorites.includes(key)) state.favorites.push(key);
    }
  }
  save();
  if (favorite) {
    for (const entry of added) emit('dk:favorite-changed', { id: entry.id, favorite: true });
  }
  return { added, rejected };
}

/**
 * Убирает карточку из незавершённых тренировок. Если удалённой карточкой был
 * текущий вопрос, сессию не восстановить — она удаляется целиком.
 */
function pruneCardFromSessions(id) {
  if (!state.activeSessions) return;
  let changed = false;
  for (const key of Object.keys(state.activeSessions)) {
    const session = state.activeSessions[key];
    if (!session || typeof session !== 'object') continue;

    if (session.kind === 'drill' && Array.isArray(session.questions)) {
      const list = session.questions;
      const at = Number.isInteger(session.idx) ? session.idx : 0;
      if (!list.some((q) => q?.entryId === id)) continue;
      const kept = list.filter((q) => q?.entryId !== id);
      const current = list[at]?.entryId === id;
      if (!kept.length || current) {
        delete state.activeSessions[key];
        changed = true;
        continue;
      }
      const removedBefore = list.slice(0, at).filter((q) => q?.entryId === id).length;
      session.questions = kept;
      session.idx = Math.max(0, Math.min(kept.length - 1, at - removedBefore));
      changed = true;
    } else if (session.kind === 'cards' && Array.isArray(session.queue)) {
      const at = Number.isInteger(session.i) ? session.i : 0;
      if (!session.queue.includes(id)) continue;
      const removedBefore = session.queue.slice(0, at).filter((queueId) => queueId === id).length;
      const kept = session.queue.filter((queueId) => queueId !== id);
      if (!kept.length) {
        delete state.activeSessions[key];
        changed = true;
        continue;
      }
      session.queue = kept;
      session.i = Math.max(0, Math.min(kept.length - 1, at - removedBefore));
      session.sessionMax = Math.max(kept.length, (session.sessionMax || 0) - 1);
      changed = true;
    } else if (session.kind === 'shadow' && Array.isArray(session.items)) {
      const kept = session.items.filter((item) => (item?.entryId || item?.entry?.id) !== id);
      if (kept.length === session.items.length) continue;
      if (!kept.length) {
        delete state.activeSessions[key];
        changed = true;
        continue;
      }
      const at = Number.isInteger(session.i) ? session.i : 0;
      // Удалённые элементы до текущей позиции сдвигают индекс: иначе после
      // «Продолжить» открывался следующий элемент, а текущий пропускался.
      const removedBefore = session.items.slice(0, at)
        .filter((item) => (item?.entryId || item?.entry?.id) === id).length;
      session.items = kept;
      session.i = Math.max(0, Math.min(kept.length - 1, at - removedBefore));
      changed = true;
    }
  }
  if (changed) save();
}

export function deleteCustomCard(id) {
  state.custom = state.custom.filter((e) => e.id !== id);
  state.favorites = (state.favorites || []).filter((favoriteId) => favoriteId !== id);
  delete state.srs[id];
  delete state.mistakes[id];
  // Иначе удалённое слово возвращалось через «Продолжить» и снова создавало
  // прогресс по несуществующей карточке.
  pruneCardFromSessions(id);
  return save();
}

export function listCustomTexts() {
  return state.customTexts || [];
}

export function getCustomText(id) {
  return (state.customTexts || []).find((t) => t.id === id) || null;
}

export function addCustomText(input) {
  const clean = cleanCustomTextInput(input || {});
  if ((state.customTexts || []).length >= MAX_CUSTOM_TEXTS) {
    throw new Error(`У вас уже ${MAX_CUSTOM_TEXTS} своих текстов — удалите лишний`);
  }
  let id = '';
  do {
    customSeq++;
    const rand = Math.random().toString(36).slice(2, 6);
    id = `mytext_${Date.now().toString(36)}_${customSeq}_${rand}`;
  } while (state.customTexts.some((t) => t.id === id));
  const entry = { id, title: clean.title, body: clean.body, createdAt: Date.now() };
  state.customTexts.push(entry);
  save();
  return entry;
}

export function deleteCustomText(id) {
  state.customTexts = (state.customTexts || []).filter((t) => t.id !== id);
  state.doneTexts = (state.doneTexts || []).filter((doneId) => doneId !== id);
  if (getActiveSession('reading')?.entityId === id) clearActiveSession('reading');
  return save();
}

export function hasProgress(st = state) {
  return (st.stats?.totalAnswers || 0) > 0
    || Object.keys(st.srs || {}).length > 0
    || Object.keys(st.mistakes || {}).length > 0
    || Object.keys(st.grammarMistakes || {}).length > 0
    || (st.favorites || []).length > 0
    || (st.custom || []).length > 0
    || (st.customTexts || []).length > 0
    || (st.doneLessons || []).length > 0
    || (st.doneDialogues || []).length > 0
    || (st.doneTexts || []).length > 0;
}

export function exportData() {
  // Незавершённые тренировки — временное состояние конкретного устройства:
  // в файл прогресса они не попадают, чтобы не раздувать экспорт и не
  // переносить на другое устройство чужую полупустую сессию.
  const { activeSessions, ...progress } = state;
  return JSON.stringify(progress, null, 2);
}

// Импорт защищён от двух реальных неприятностей: гигантского файла (парсинг
// такого JSON вешает вкладку и съедает память) и файла от более новой версии
// приложения (sanitizeState молча выбросил бы незнакомые поля и прогресс бы
// «похудел»). Проверки идут до backupState(), чтобы отклонённый файл не затёр
// резервную копию текущего прогресса.
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const MAX_IMPORT_SRS_KEYS = 20000;
const MAX_IMPORT_LIST = 4000;

const byteLength = (str) => {
  try {
    return new TextEncoder().encode(str).length;
  } catch (_) {
    return str.length * 2;
  }
};

export function importData(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Пустой файл — вставьте или выберите JSON с прогрессом');
  }
  const bytes = byteLength(text);
  if (bytes > MAX_IMPORT_BYTES) {
    const mb = (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
    throw new Error(`Файл слишком большой (${mb} МБ, предел ${MAX_IMPORT_BYTES / (1024 * 1024)} МБ) — похоже, это не файл прогресса Deutsch Klinik`);
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    throw new Error('Файл не является корректным JSON');
  }
  if (!isPlainObject(parsed) || !isPlainObject(parsed.srs)) {
    throw new Error('Не похоже на файл прогресса Deutsch Klinik (отсутствует блок srs)');
  }
  const fileVersion = Number.isFinite(parsed.version) ? parsed.version : null;
  if (fileVersion !== null && fileVersion > VERSION) {
    throw new Error(`Файл сохранён в версии ${fileVersion}, а приложение понимает до ${VERSION}. Обновите приложение и повторите импорт — иначе часть прогресса будет потеряна`);
  }
  const srsKeys = Object.keys(parsed.srs).length;
  if (srsKeys > MAX_IMPORT_SRS_KEYS) {
    throw new Error(`В файле ${srsKeys} записей повторения — это больше предела ${MAX_IMPORT_SRS_KEYS}`);
  }
  if (Array.isArray(parsed.custom) && parsed.custom.length > MAX_IMPORT_LIST) {
    throw new Error(`В файле ${parsed.custom.length} своих карточек — это больше предела ${MAX_IMPORT_LIST}`);
  }
  if (parsed.settings !== undefined && !isPlainObject(parsed.settings)) {
    throw new Error('Повреждённый блок settings в файле');
  }
  if (parsed.stats !== undefined && !isPlainObject(parsed.stats)) {
    throw new Error('Повреждённый блок stats в файле');
  }
  if (parsed.custom !== undefined && !Array.isArray(parsed.custom)) {
    throw new Error('Повреждённый список custom в файле');
  }
  if (Array.isArray(parsed.customTexts) && parsed.customTexts.length > MAX_CUSTOM_TEXTS) {
    throw new Error(`В файле ${parsed.customTexts.length} своих текстов — это больше предела ${MAX_CUSTOM_TEXTS}`);
  }
  if (parsed.customTexts !== undefined && !Array.isArray(parsed.customTexts)) {
    throw new Error('Повреждённый список customTexts в файле');
  }
  backupState();
  state = sanitizeState(parsed);
  save();
  // Настройки навигации могли поменяться импортом — оболочка перестроит меню.
  emit('dk:state-reset', {});
  return state;
}

export function resetAll() {
  // Снимок перед сбросом: случайный сброс можно откатить из резервной копии.
  if (hasProgress(state)) backupState();
  state = defaults();
  save();
  try { localStorage.removeItem(FILTERS_KEY); } catch (_) {}
  emit('dk:state-reset', {});
  return state;
}
