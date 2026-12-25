// Планировщик интервального повторения (SM-2 / Anki-подобный).
// Чистая логика: никакого доступа к DOM или localStorage.

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

export function newCardState(now = Date.now()) {
  return {
    state: 'new',      // new | learning | review | relearning
    step: 0,           // 0 = 1 мин, 1 = 10 мин
    interval: 0,       // дней (для review/relearning)
    ease: 2.5,
    due: now,
    reps: 0,
    lapses: 0,
    last: null,
  };
}

export function pluralDays(n) {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} дня`;
  return `${n} дней`;
}

export function formatSpan(ms) {
  if (ms < DAY) {
    const mins = Math.max(1, Math.round(ms / MIN));
    if (mins < 60) return `${mins} мин`;
    return `${Math.round(mins / 60)} ч`;
  }
  const days = Math.round(ms / DAY);
  if (days < 30) return pluralDays(days);
  if (days < 365) return `${Math.round(days / 30)} мес.`;
  return `${(days / 365).toFixed(1).replace('.', ',')} года`;
}

export const RATINGS = ['again', 'hard', 'good', 'easy'];

/**
 * Возвращает новое состояние карточки и подпись интервала для кнопки.
 * rng инъектируется, чтобы превью интервала на кнопке совпадало с применённым schedule().
 */
export function reviewCard(state, rating, now = Date.now(), rng = Math.random) {
  if (!RATINGS.includes(rating)) throw new TypeError(`Неизвестная оценка SRS: ${rating}`);
  const prev = state || newCardState(now);
  const s = { ...prev, last: now, reps: (prev.reps || 0) + 1 };
  const jitter = () => 0.95 + rng() * 0.1;

  if (s.state === 'new' || s.state === 'learning') {
    const wasNew = s.state === 'new';
    if (rating === 'again') {
      s.state = 'learning'; s.step = 0; s.due = now + 1 * MIN;
      return { state: s, label: '1 мин' };
    }
    if (rating === 'hard') {
      s.state = 'learning';
      s.step = wasNew ? 0 : (s.step || 0);
      s.due = now + (s.step === 0 ? 1 : 6) * MIN;
      return { state: s, label: s.step === 0 ? '1 мин' : '6 мин' };
    }
    if (rating === 'good') {
      if ((s.step || 0) === 0) {
        s.state = 'learning'; s.step = 1; s.due = now + 10 * MIN;
        return { state: s, label: '10 мин' };
      }
      s.state = 'review'; s.interval = 1; s.ease = Math.max(1.3, s.ease || 2.5);
      s.due = now + DAY;
      return { state: s, label: pluralDays(1) };
    }
    // easy
    s.state = 'review'; s.interval = 4; s.ease = Math.min(3.0, Math.max(1.3, (s.ease || 2.5) + 0.15));
    s.due = now + 4 * DAY;
    return { state: s, label: pluralDays(4) };
  }

  if (s.state === 'relearning') {
    if (rating === 'again') {
      s.state = 'relearning'; s.step = 0; s.due = now + 1 * MIN;
      return { state: s, label: '1 мин' };
    }
    if (rating === 'hard') {
      s.state = 'relearning'; s.due = now + 10 * MIN;
      return { state: s, label: '10 мин' };
    }
    s.state = 'review';
    s.interval = Math.max(1, Math.round(s.interval || 1));
    s.due = now + s.interval * DAY;
    return { state: s, label: pluralDays(s.interval) };
  }

  // state === 'review'
  if (rating === 'again') {
    s.ease = Math.max(1.3, (s.ease || 2.5) - 0.2);
    s.lapses = (s.lapses || 0) + 1;
    s.state = 'relearning';
    s.interval = Math.max(1, Math.round((s.interval || 1) / 2));
    s.due = now + 10 * MIN;
    return { state: s, label: '10 мин · переучение' };
  }
  if (rating === 'hard') {
    s.ease = Math.max(1.3, (s.ease || 2.5) - 0.15);
    const cur = Math.max(1, s.interval || 1);
    s.interval = Math.max(cur + 1, Math.ceil(cur * 1.2 * jitter()));
    s.due = now + s.interval * DAY;
    return { state: s, label: pluralDays(s.interval) };
  }
  if (rating === 'good') {
    const cur = Math.max(1, s.interval || 1);
    const ease = Math.max(1.3, s.ease || 2.5);
    s.interval = Math.max(cur + 1, Math.round(cur * ease * jitter()));
    s.due = now + s.interval * DAY;
    return { state: s, label: pluralDays(s.interval) };
  }
  // easy
  s.ease = Math.min(3.0, Math.max(1.3, (s.ease || 2.5) + 0.15));
  const cur = Math.max(1, s.interval || 1);
  s.interval = Math.max(cur + 2, Math.round(cur * s.ease * 1.3 * jitter()));
  s.due = now + s.interval * DAY;
  return { state: s, label: pluralDays(s.interval) };
}

export const isNewCard = (state) => !state || state.state === 'new';
export const isDue = (state, now = Date.now()) => !isNewCard(state) && state.due <= now;
export const isAnchored = (state) => !!state && state.state === 'review' && state.interval >= 21;

export function cardStatus(state, now = Date.now()) {
  if (isNewCard(state)) return 'new';
  if (state.due <= now) return 'due';
  return state.state === 'review' ? 'waiting' : 'learning';
}

export function summarize(srs, entries, now = Date.now()) {
  let due = 0, fresh = 0, learning = 0, anchored = 0, known = 0;
  for (const e of entries) {
    const s = srs[e.id];
    if (isNewCard(s)) { fresh++; continue; }
    if (isAnchored(s)) anchored++;
    if (s.state === 'review') known++;
    if (s.due <= now) due++;
    else if (s.state !== 'review') learning++;
  }
  return { total: entries.length, due, fresh, learning, anchored, known };
}
