import { VOCAB_ALLTAG } from './vocab_alltag.js';
import { VOCAB_KLINIK } from './vocab_klinik.js';
import { VOCAB_HEALTH_SYSTEM } from './vocab_health_system.js';
import { TOPICS, TRACKS, LEVELS } from './helpers.js';

export { TOPICS, TRACKS, LEVELS };

const BASE = [...VOCAB_ALLTAG, ...VOCAB_KLINIK, ...VOCAB_HEALTH_SYSTEM];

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

export const getEntry = (id, custom = []) => BY_ID[id] || custom.find((e) => e.id === id) || null;

export const allEntries = (custom = []) => [...custom, ...VOCAB];

export function filterEntries(entries, { track = 'all', level = 'all', topic = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  // topic может быть одной темой или списком через запятую (мультивыбор)
  const topics = topic && topic !== 'all' ? new Set(String(topic).split(',').filter(Boolean)) : null;
  return entries.filter((e) => {
    if (track !== 'all' && e.track !== track) return false;
    if (level !== 'all' && e.level !== level) return false;
    if (topics && !topics.has(e.topic)) return false;
    if (q && !(`${e.de} ${e.ru} ${e.plural || ''} ${e.tip || ''}`.toLowerCase().includes(q))) return false;
    return true;
  });
}

export function topicLabel(topic) {
  return TOPICS[topic]?.label || topic;
}

export function trackLabel(track) {
  return TRACKS[track] || track;
}
