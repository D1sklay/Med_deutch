// Проверка письменных ответов с лояльностью к опечаткам, раскладке ä/ö/ü/ß и русским синонимам.

const TRAIN = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[äöüß]/g, (c) => TRAIN[c])
    .replace(/ё/g, 'е')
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

function checkSingle(a, b, strict) {
  if (!a) return { ok: false, status: 'empty', diff: null };
  if (a === b) return { ok: true, status: 'exact', diff: null };
  if (strict) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };

  // Многословные фразы: допускаем опечатку в длинных словах, но не в коротких артиклях/предлогах
  const wa = a.split(' '), wb = b.split(' ');
  if (wb.length > 1) {
    if (wa.length !== wb.length) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
    let typos = 0;
    for (let i = 0; i < wb.length; i++) {
      if (wa[i] === wb[i]) continue;
      const allow = wb[i].length <= 3 ? 0 : wb[i].length <= 7 ? 1 : 2;
      if (levenshtein(wa[i], wb[i]) > allow) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
      typos++;
    }
    return { ok: true, status: typos ? 'typo' : 'exact', diff: null };
  }

  const allow = b.length <= 3 ? 0 : b.length <= 7 ? 1 : 2;
  if (levenshtein(a, b) <= allow) return { ok: true, status: 'typo', diff: null };
  return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
}

/** Разбирает строку ожидаемого ответа на допустимые варианты (через « / » и без скобок). */
export function expectedVariants(expected) {
  const raw = String(expected || '').trim();
  if (!raw) return [];
  const out = [raw];
  const noEllipsis = raw.replace(/\s*\.\.\.\s*$/, '').trim();
  if (noEllipsis && noEllipsis !== raw) out.push(noEllipsis);
  const noParens = raw.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (noParens && noParens !== raw) out.push(noParens);
  for (const part of raw.split(/\s+\/\s+/)) {
    const p = part.trim();
    if (!p) continue;
    out.push(p);
    const pNoPar = p.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (pNoPar && pNoPar !== p) out.push(pNoPar);
    const pNoEll = p.replace(/\s*\.\.\.\s*$/, '').trim();
    if (pNoEll && pNoEll !== p) out.push(pNoEll);
  }
  // Дедупликация по norm()
  const seen = new Set();
  const unique = [];
  for (const v of out) {
    const k = norm(v);
    if (k && !seen.has(k)) { seen.add(k); unique.push(v); }
  }
  return unique;
}

export function checkAnswer(typed, expected, { strict = false } = {}) {
  const a = norm(typed);
  if (!a) return { ok: false, status: 'empty', diff: null };
  const variants = expectedVariants(expected);
  let bestTypo = null;
  for (const v of variants) {
    const b = norm(v);
    if (!b) continue;
    if (a === b) return { ok: true, status: 'exact', diff: null };
    const res = checkSingle(a, b, strict);
    if (res.ok) {
      if (res.status === 'exact') return res;
      if (!bestTypo) bestTypo = res;
    }
  }
  if (bestTypo) return bestTypo;
  return { ok: false, status: 'wrong', diff: letterDiff(a, norm(expected)) };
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

/** Перемешивает массив так, чтобы порядок гарантированно отличался от исходного (если возможно) */
export function shuffleDifferent(arr) {
  if (arr.length < 2) return [...arr];
  const orig = arr.join('\u0000');
  for (let attempt = 0; attempt < 8; attempt++) {
    const cand = shuffle(arr);
    if (cand.join('\u0000') !== orig) return cand;
  }
  const cand = [...arr];
  const idx = cand.findIndex((x) => x !== cand[0]);
  const swapWith = idx > 0 ? idx : 1;
  [cand[0], cand[swapWith]] = [cand[swapWith], cand[0]];
  return cand;
}
