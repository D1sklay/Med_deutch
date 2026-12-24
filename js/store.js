import { newCardState, reviewCard } from './srs.js';
import { entryId, slug } from './data/helpers.js';

const KEY = 'deutsch_klinik_state_v1';
const BACKUP_KEY = KEY + '_backup';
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

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const toNum = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const nonNegInt = (v, d = 0) => Math.max(0, Math.floor(toNum(v, d)));

function sanitizeCustomEntry(e, i) {
  if (!isObj(e) || typeof e.de !== 'string' || typeof e.ru !== 'string' || !e.de.trim() || !e.ru.trim()) return null;
  const article = ['der', 'die', 'das'].includes(e.article) ? e.article : null;
  return {
    id: typeof e.id === 'string' && e.id.trim() ? e.id.trim() : `user_imported_${i}__${slug(e.de) || 'card'}`,
    de: e.de,
    ru: e.ru,
    type: typeof e.type === 'string' && e.type ? e.type : 'word',
    track: ['basis', 'alltag', 'klinik'].includes(e.track) ? e.track : 'klinik',
    level: ['A0', 'A1', 'A2'].includes(e.level) ? e.level : 'A1',
    topic: typeof e.topic === 'string' && e.topic ? e.topic : 'klinik_dokumentation',
    article,
    stem: article ? (typeof e.stem === 'string' && e.stem.trim() ? e.stem : e.de.replace(/^(der|die|das)\s+/i, '')) : null,
    plural: typeof e.plural === 'string' && e.plural ? e.plural : null,
    ex: isObj(e.ex) && typeof e.ex.de === 'string' && typeof e.ex.ru === 'string' ? { de: e.ex.de, ru: e.ex.ru } : null,
    tip: typeof e.tip === 'string' ? e.tip : '',
    custom: true,
  };
}

/**
 * Приводит произвольный (импортированный/устаревший/битый) объект состояния
 * к валидной форме: поля неверного типа заменяются дефолтами по отдельности,
 * а не роняют приложение при следующем запуске.
 */
function sanitizeState(saved) {
  const out = defaults();
  if (!isObj(saved)) return out;

  const st = isObj(saved.settings) ? saved.settings : {};
  if (st.rate !== undefined && Number.isFinite(Number(st.rate))) {
    out.settings.rate = Math.min(1.25, Math.max(0.55, Number(st.rate)));
  }
  if (typeof st.voiceURI === 'string') out.settings.voiceURI = st.voiceURI;
  if (typeof st.theme === 'string') out.settings.theme = st.theme;
  if (st.newPerSession !== undefined && Number.isFinite(Number(st.newPerSession))) {
    out.settings.newPerSession = Math.min(60, Math.max(1, Math.round(Number(st.newPerSession))));
  }
  if (st.reviewPerSession !== undefined && Number.isFinite(Number(st.reviewPerSession))) {
    out.settings.reviewPerSession = Math.min(500, Math.max(1, Math.round(Number(st.reviewPerSession))));
  }
  if (typeof st.showHints === 'boolean') out.settings.showHints = st.showHints;
  if (typeof st.autoSpeak === 'boolean') out.settings.autoSpeak = st.autoSpeak;

  const stats = isObj(saved.stats) ? saved.stats : {};
  out.stats.streak = nonNegInt(stats.streak);
  out.stats.sprintBest = nonNegInt(stats.sprintBest);
  out.stats.totalAnswers = nonNegInt(stats.totalAnswers);
  out.stats.totalCorrect = nonNegInt(stats.totalCorrect);
  out.stats.lastDay = typeof stats.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(stats.lastDay) ? stats.lastDay : null;
  if (isObj(stats.days)) {
    for (const [day, d] of Object.entries(stats.days)) {
      if (!isObj(d)) continue;
      out.stats.days[day] = {
        answers: nonNegInt(d.answers),
        correct: nonNegInt(d.correct),
        sessions: nonNegInt(d.sessions),
      };
    }
  }

  if (isObj(saved.srs)) {
    for (const [id, v] of Object.entries(saved.srs)) {
      if (!isObj(v)) continue;
      const c = newCardState();
      out.srs[id] = {
        state: ['new', 'learning', 'review', 'relearning'].includes(v.state) ? v.state : c.state,
        step: nonNegInt(v.step),
        interval: Math.max(0, toNum(v.interval)),
        ease: Number.isFinite(Number(v.ease)) ? Math.max(1.3, Number(v.ease)) : c.ease,
        due: Number.isFinite(Number(v.due)) ? Number(v.due) : Date.now(),
        reps: nonNegInt(v.reps),
        lapses: nonNegInt(v.lapses),
        last: Number.isFinite(Number(v.last)) ? Number(v.last) : null,
      };
    }
  }

  if (isObj(saved.mistakes)) {
    for (const [id, v] of Object.entries(saved.mistakes)) {
      if (!isObj(v)) continue;
      out.mistakes[id] = {
        count: Math.max(1, nonNegInt(v.count, 1)),
        last: Math.max(0, toNum(v.last)),
        modes: Array.isArray(v.modes) ? [...new Set(v.modes.filter((m) => typeof m === 'string'))] : [],
      };
    }
  }

  for (const key of ['doneLessons', 'doneDialogues', 'doneTexts']) {
    out[key] = Array.isArray(saved[key]) ? [...new Set(saved[key].filter((x) => typeof x === 'string'))] : [];
  }

  if (Array.isArray(saved.custom)) {
    const seen = new Set();
    saved.custom.forEach((e, i) => {
      const clean = sanitizeCustomEntry(e, i);
      if (clean && !seen.has(clean.id)) { seen.add(clean.id); out.custom.push(clean); }
    });
  }

  out.version = VERSION;
  return out;
}

function parseStored(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return isObj(parsed) ? sanitizeState(parsed) : null;
}

export function load() {
  try {
    return parseStored(KEY) || defaults();
  } catch (e) {
    console.warn('Не удалось прочитать прогресс:', e);
    // Основная запись битая — пробуем резервную копию (её пишет importData перед заменой).
    try {
      const bak = parseStored(BACKUP_KEY);
      if (bak) { console.warn('Прогресс восстановлен из резервной копии'); return bak; }
    } catch (_) { /* резервной копии тоже нет */ }
    return defaults();
  }
}

/**
 * Возвращает true при успешной записи. При ошибке (переполнение localStorage)
 * не бросает, но честно сообщает через возврат и событие dk:save-error —
 * вызывающий код может показать пользователю предупреждение и предложить экспорт.
 */
export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    console.warn('Не удалось сохранить прогресс:', e);
    try {
      if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dk:save-error'));
      }
    } catch (_) { /* событие необязательно */ }
    return false;
  }
}

function backupState() {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(state)); } catch (_) { /* бэкап — best effort */ }
}

export const getState = () => state;
export const getSettings = () => state.settings;

export function setSetting(key, value) {
  state.settings[key] = value;
  return save();
}

export function getCardState(id) {
  return state.srs[id] || null;
}

export function schedule(id, rating, rng) {
  const prev = state.srs[id] || newCardState();
  const { state: next, label } = reviewCard(prev, rating, Date.now(), rng);
  state.srs[id] = next;
  save();
  return { next, label };
}

/**
 * Ставит карточку в повторение, только если её ещё нет в расписании.
 * Защищает от раздувания интервала повторными кликами «+ в повторение»
 * (обычный schedule('good') для review-карточки умножает интервал).
 * Возвращает true, если карточка действительно была добавлена.
 */
export function scheduleNew(id, rating = 'good') {
  if (state.srs[id]) return false;
  schedule(id, rating);
  return true;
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
  const rawDe = typeof de === 'string' ? de.trim() : '';
  const rawRu = typeof ru === 'string' ? ru.trim() : '';
  if (!rawDe || !rawRu) throw new Error('Нужны немецкое слово и русский перевод');

  const art = ['der', 'die', 'das'].includes(article) ? article : '';
  // Срезаем любой ведущий артикль из ввода независимо от выбранного в форме:
  // раньше «die» + набранное «der Mann» давали карточку «die der Mann» с битой основой.
  const nounStem = rawDe.replace(/^(der|die|das)\s+/i, '').trim();
  if (art && !nounStem) throw new Error('Нужны немецкое слово и русский перевод');
  const cleanDe = art ? `${art} ${nounStem}` : rawDe;

  const topicSafe = topic || 'klinik_dokumentation';
  const baseId = `user_${topicSafe}__${slug(cleanDe) || 'card'}_${Date.now().toString(36).slice(-4)}`;
  const taken = new Set(state.custom.map((e) => e.id));
  let id = baseId;
  for (let n = 2; taken.has(id); n++) id = `${baseId}_${n}`;

  const entry = {
    id,
    de: cleanDe,
    ru: rawRu,
    type: type || (art ? 'noun' : 'phrase'),
    article: art || null,
    stem: art ? nounStem : null,
    plural: typeof plural === 'string' && plural.trim() ? plural.trim() : null,
    track: ['basis', 'alltag', 'klinik'].includes(track) ? track : 'klinik',
    level: ['A0', 'A1', 'A2'].includes(level) ? level : 'A1',
    topic: topicSafe,
    tip: typeof tip === 'string' ? tip : '',
    ex: ex && typeof ex.de === 'string' && typeof ex.ru === 'string' ? ex : null,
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
  let parsed;
  try { parsed = JSON.parse(text); }
  catch (_) { throw new Error('Не удалось прочитать файл: нужен JSON, экспортированный из Настроек'); }
  if (!isObj(parsed) || !('srs' in parsed)) throw new Error('Не похоже на файл прогресса Deutsch Klinik');
  backupState(); // предыдущий прогресс можно будет восстановить вручную из localStorage
  state = sanitizeState(parsed);
  save();
  return state;
}

export function resetAll() {
  state = defaults();
  save();
}

// Утилита для загрузки прогресса на страницу для экспорта
export { todayKey };
