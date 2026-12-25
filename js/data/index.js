import { VOCAB_ALLTAG } from './vocab_alltag.js';
import { VOCAB_KLINIK } from './vocab_klinik.js';
import { VOCAB_HEALTH_SYSTEM } from './vocab_health_system.js';
import { TOPICS, TRACKS, LEVELS, LEGACY_ID_MAP, ENTRY_TYPES, canonicalEntryId } from './helpers.js';
import { norm } from '../answer.js';

export { TOPICS, TRACKS, LEVELS, LEGACY_ID_MAP, ENTRY_TYPES, canonicalEntryId };

const BASE = [...VOCAB_ALLTAG, ...VOCAB_KLINIK, ...VOCAB_HEALTH_SYSTEM];

// Сырой корпус до дедупликации: валидатор и тесты сверяют его с VOCAB, иначе
// карточка, потерянная из-за случайно совпавшего id, исчезает молча.
export const RAW_VOCAB = BASE;

// Проверка на дубли id (на всякий случай при расширении корпуса вручную)
const seen = new Set();
export const VOCAB = BASE.filter((e) => {
  if (seen.has(e.id)) {
    console.warn('Дублирующийся id в словаре:', e.id, e.de);
    return false;
  }
  seen.add(e.id);
  return true;
});

export const BY_ID = Object.fromEntries(VOCAB.map((e) => [e.id, e]));

// Своя карточка считается пригодной, только если у неё есть id и обе стороны.
// Иначе одна повреждённая запись (старый экспорт, ручная правка localStorage)
// роняла отрисовку всех разделов сразу.
export const isUsableEntry = (e) => Boolean(e && typeof e === 'object'
  && typeof e.id === 'string' && e.id.trim()
  && typeof e.de === 'string' && e.de.trim()
  && typeof e.ru === 'string' && e.ru.trim());

const customList = (custom) => (Array.isArray(custom) ? custom : []);

export const getEntry = (id, custom = []) =>
  BY_ID[id] || BY_ID[canonicalEntryId(id)] || customList(custom).find((e) => isUsableEntry(e) && e.id === id) || null;

export const allEntries = (custom = []) => [...customList(custom).filter(isUsableEntry), ...VOCAB];

const deaccent = (s) => norm(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
const searchCache = new WeakMap();
function searchableText(e) {
  let cached = searchCache.get(e);
  if (!cached) {
    const raw = `${e.de} ${e.stem || ''} ${e.ru} ${e.plural || ''} ${e.tip || ''}`;
    cached = { norm: norm(raw), plain: deaccent(raw) };
    searchCache.set(e, cached);
  }
  return cached;
}

export function filterEntries(entries, { track = 'all', level = 'all', topic = 'all', query = '', favorite = false, favorites = null } = {}) {
  const favoriteOnly = favorite === true || favorite === 'favorites' || Array.isArray(favorite);
  const favoriteSource = Array.isArray(favorite) ? favorite : Array.isArray(favorites) ? favorites : [];
  const favoriteIds = new Set(favoriteSource.map(canonicalEntryId));
  const q = norm(query);
  const qPlain = deaccent(query);
  // topic может быть одной темой или списком через запятую (мультивыбор)
  const topics = topic && topic !== 'all' ? new Set(String(topic).split(',').filter(Boolean)) : null;
  return entries.filter((e) => {
    if (track !== 'all' && e.track !== track) return false;
    if (level !== 'all' && e.level !== level) return false;
    if (favoriteOnly && !favoriteIds.has(canonicalEntryId(e.id))) return false;
    if (topics && !topics.has(e.topic)) return false;
    if (q) {
      const st = searchableText(e);
      if (!st.norm.includes(q) && !st.plain.includes(qPlain)) return false;
    }
    return true;
  });
}

export function topicLabel(topic) {
  return TOPICS[topic]?.label || topic;
}

export function trackLabel(track) {
  return TRACKS[track] || track;
}
