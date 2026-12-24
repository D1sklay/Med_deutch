import { newCardState, reviewCard } from './srs.js';
import { entryId, slug } from './data/helpers.js';

const KEY = 'deutsch_klinik_state_v1';
const VERSION = 1;

const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function defaults() {
  return {
    version: VERSION,
    srs: {},                 // id -> состояние SRS
    mistakes: {},            // id -> { count, last, modes: [] }
    doneLessons: [],
    doneDialogues: [],
    doneTexts: [],
    custom: [],              // карточки пользователя
    settings: {
      rate: 0.85,            // чуть медленнее для <A1
      voiceURI: '',
      theme: 'dark',
      newPerSession: 12,     // мягкий ориентир, не жёсткий лимит
      reviewPerSession: 30,
      showHints: true,
      autoSpeak: true,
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

let state = load();

function deepMerge(base, saved) {
  const out = { ...base, ...saved };
  out.settings = { ...base.settings, ...(saved.settings || {}) };
  out.stats = { ...base.stats, ...(saved.stats || {}) };
  out.stats.days = { ...(saved.stats?.days || {}) };
  return out;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw);
    if (parsed.version !== VERSION) return deepMerge(defaults(), parsed);
    return deepMerge(defaults(), parsed);
  } catch (e) {
    console.warn('Не удалось прочитать прогресс:', e);
    return defaults();
  }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Не удалось сохранить прогресс:', e);
  }
}

export const getState = () => state;
export const getSettings = () => state.settings;

export function setSetting(key, value) {
  state.settings[key] = value;
  save();
}

export function getCardState(id) {
  return state.srs[id] || null;
}

export function schedule(id, rating) {
  const prev = state.srs[id] || newCardState();
  const { state: next, label } = reviewCard(prev, rating);
  state.srs[id] = next;
  save();
  return { next, label };
}

export function gradeManually(id, status) {
  // Для текстов/уроков: пометить слово как выученное на 4 дня без принудительного рейтинга
  if (!state.srs[id]) {
    const s = newCardState();
    s.state = 'review';
    s.interval = status === 'known' ? 21 : 4;
    s.ease = 2.5;
    s.due = Date.now() + s.interval * 86400000;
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
    state.stats.streak = state.stats.lastDay === todayKey(y)
      ? (state.stats.streak || 0) + 1
      : 1;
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

export function markDone(list, id) {
  if (!state[list].includes(id)) {
    state[list].push(id);
    save();
  }
}

export function isDone(list, id) {
  return state[list].includes(id);
}

export function addCustomCard({ de, ru, article = '', plural = '', type, track, level, topic, tip = '', ex = null }) {
  const cleanDe = article && type === 'noun' ? `${article} ${de.trim()}` : de.trim();
  const entry = {
    id: `user_${topic}__${slug(cleanDe)}_${Date.now().toString(36).slice(-4)}`,
    de: cleanDe,
    ru: ru.trim(),
    type: type || (article ? 'noun' : 'phrase'),
    article: article || null,
    stem: article ? de.trim() : null,
    plural: plural || null,
    track: track || 'klinik',
    level: level || 'A1',
    topic: topic || 'klinik_dokumentation',
    tip: tip || '',
    ex,
    custom: true,
  };
  state.custom.push(entry);
  save();
  return entry;
}

export function deleteCustomCard(id) {
  state.custom = state.custom.filter((e) => e.id !== id);
  delete state.srs[id];
  delete state.mistakes[id];
  save();
}

export function exportData() {
  return JSON.stringify(state, null, 2);
}

export function importData(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.srs) throw new Error('Не похоже на файл прогресса Deutsch Klinik');
  state = deepMerge(defaults(), parsed);
  save();
  return state;
}

export function resetAll() {
  state = defaults();
  save();
}

// Утилита для загрузки прогресса на страницу для экспорта
export { todayKey };
