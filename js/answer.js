// Проверка письменных ответов с лояльностью к опечаткам и раскладке ä/ö/ü/ß.

const TRAIN = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[äöüß]/g, (c) => TRAIN[c])
    .replace(/[.,!?;:"'„“()\[\]\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}

export function checkAnswer(typed, expected, { strict = false } = {}) {
  const a = norm(typed), b = norm(expected);
  if (!a) return { ok: false, status: 'empty', diff: null };
  if (a === b) return { ok: true, status: 'exact', diff: null };

  // Многословные фразы: сравниваем по словам, допуская по 1 опечатке в слове
  const wa = a.split(' '), wb = b.split(' ');
  if (wb.length > 1) {
    if (wa.length !== wb.length) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
    let typos = 0;
    for (let i = 0; i < wb.length; i++) {
      if (wa[i] === wb[i]) continue;
      const allow = Math.max(1, Math.floor(wb[i].length / 6));
      if (levenshtein(wa[i], wb[i]) > allow) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
      typos++;
    }
    return { ok: true, status: typos ? 'typo' : 'exact', diff: null };
  }

  if (!strict) {
    const allow = b.length <= 3 ? 0 : b.length <= 7 ? 1 : 2;
    if (levenshtein(a, b) <= allow) return { ok: true, status: 'typo', diff: null };
  }
  return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
}

/** Показывает expected с подсветкой расхождений относительно typed */
export function letterDiff(typed, expected) {
  const a = norm(typed), b = norm(expected);
  return Array.from(b).map((ch, i) => {
    if (i < a.length && a[i] === ch) return { ch, ok: true };
    return { ch, ok: false };
  });
}

export function makeHint(expected, revealed = 2) {
  const s = String(expected || '');
  const words = s.split(' ');
  return words.map((word) => {
    if (word.length <= 2) return '_'.repeat(word.length);
    const keep = Math.min(Math.max(1, revealed), word.length - 1);
    return word.slice(0, keep) + '_'.repeat(word.length - keep);
  }).join(' ');
}

/** Подсказка по первой букве для диктанта/ввода */
export function firstLetter(expected) {
  const s = norm(expected);
  return s ? s[0] : '';
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
