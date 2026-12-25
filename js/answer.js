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

function isAdjacentTransposition(a, b) {
  if (a.length !== b.length) return false;
  const diffs = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs.push(i);
  }
  if (diffs.length !== 2) return false;
  const [i, j] = diffs;
  return j === i + 1 && a[i] === b[j] && a[j] === b[i];
}

const COMMON_DE_WORDS = 'kein keine sein seine wann dann kann sind und oder aber mit von bei nach vor für auf aus ein eine einen einem einer nicht noch auch schon nur sehr gut alt neu rot kalt warm arm arzt darm hand haut blut gut mut tat rat tag tür uhr ohr ort rot tot bitten betten bett wort wert welt feld geld krank dank lang land band wand sand glut hut haus maus laus raum baum traum kraut laut leute heute häute kosten hoffen helfen halten stellen stehen liegen legen setzen sitzen sollen wollen müssen dürfen können möchten wissen machen geben nehmen kommen gehen sehen essen trinken schlafen arbeiten brauchen finden fragen sagen kaufen zeit zahl zahn zehn nein neun mehr sehr acht nacht nicht bitte danke bauch auch ob der die das den dem des kragen wasser wander laden leiden maler nabel raden tanken waffen';
const COMMON_RU_WORDS = 'да нет не ни на в и или но что кто как где когда там тут туда сюда это этот эта эти мой моя мои твой наш ваш их его ее он она оно они я ты вы мы быть бить пить мыть рыть жить шить есть сесть месть весть честь сон сок сук суд сад ряд рад лад час шаг шар жар пар дар дом том ком лом сом рок бок ток мак рак брак враг врач град клад вред крем кровь снос соль боль моль ноль роль семья семя время темя имя племя знамя пламя рама мама рана рано раны цена сена стена цены сны снова слово слава право утро уста ухо уха ухи носа носы ночь ночи дочь дочка точка бочка почка почта потом поток помощь мощь прочь грач ткач сила жила мыла пила била вила шила пела дела тела тело дело бело белка полка палка балка пальма помощник большой больной больно болит боли малыш малый малая папа сахар запад запах запас глаз глас голос голод город колос колод холод холодно золото болото работа радость радио радиус разрез размер раствор зрение мнение умение значение лечение учение вечер вечером ветер завтра вчера сегодня после перед через между около против вместо без для до от из у к с по за под над при про среди вокруг пока пять семь шесть девять десять двадцать тридцать двенадцать тринадцать отец мать брат стул стол окно пока маска масса каша каска';

const BASE_DE_WORDS = COMMON_DE_WORDS.split(/\s+/).map(norm).filter((w) => w.length >= 2);
const BASE_RU_WORDS = COMMON_RU_WORDS.split(/\s+/).map(norm).filter((w) => w.length >= 2);
const knownDE = new Set(BASE_DE_WORDS);
const knownRU = new Set(BASE_RU_WORDS);

function addWordsFromText(text, targetSet, stripArticle = false) {
  const clean = stripArticle ? String(text || '').replace(/^(der|die|das)\s+/i, '') : String(text || '');
  for (const part of clean.split(/[\s/,()]+/)) {
    const w = norm(part);
    if (w.length >= 2) targetSet.add(w);
  }
}

/**
 * Перестраивает наборы реальных слов корпуса и пользовательских карточек, чтобы
 * не принимать другие слова за опечатки. Наборы именно пересобираются: после
 * импорта, сброса или удаления своей карточки старые слова не должны оставаться.
 */
export function setKnownWords(entries = []) {
  knownDE.clear();
  knownRU.clear();
  for (const word of BASE_DE_WORDS) knownDE.add(word);
  for (const word of BASE_RU_WORDS) knownRU.add(word);
  for (const e of entries) {
    if (!e) continue;
    addWordsFromText(e.de, knownDE, true);
    if (e.stem) addWordsFromText(e.stem, knownDE, false);
    if (e.plural && e.plural !== '-') addWordsFromText(e.plural, knownDE, false);
    addWordsFromText(e.ru, knownRU, false);
    if (e.ex?.de) addWordsFromText(e.ex.de, knownDE, false);
    if (e.ex?.ru) addWordsFromText(e.ex.ru, knownRU, false);
  }
}

const isCyrillic = (s) => /[а-яё]/i.test(s);

function isPlausibleTypo(a, b, knownSet) {
  if (a === b) return true;
  if (!a || !b) return false;
  const len = b.length;
  // Короткие слова (до 4 букв включительно) проверяем строго: точное совпадение.
  if (len <= 4) return false;
  // Никогда не принимаем другое реальное слово за опечатку.
  if (knownSet && knownSet.has(a) && a !== b) return false;
  // Первая буква должна совпадать.
  if (a[0] !== b[0]) return false;
  const d = levenshtein(a, b);
  if (len <= 6) {
    // Для слов из 5–6 букв допускаем пропуск/удвоение или перестановку соседних букв,
    // но не подмену одной буквы, которая часто даёт другое слово.
    return (d === 1 && a.length !== b.length) || isAdjacentTransposition(a, b);
  }
  if (len <= 8) {
    return d === 1 || isAdjacentTransposition(a, b);
  }
  return d <= 2 && Math.abs(a.length - b.length) <= 2;
}

function checkSingle(a, b, strict) {
  if (!a) return { ok: false, status: 'empty', diff: null };
  if (a === b) return { ok: true, status: 'exact', diff: null };
  if (strict) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };

  const knownSet = isCyrillic(b) ? knownRU : knownDE;

  // Многословные фразы: допускаем максимум 1 опечатку в длинном слове, не в коротких артиклях/предлогах
  const wa = a.split(' '), wb = b.split(' ');
  if (wb.length > 1) {
    if (wa.length !== wb.length) return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
    let typos = 0;
    for (let i = 0; i < wb.length; i++) {
      if (wa[i] === wb[i]) continue;
      if (typos > 0 || !isPlausibleTypo(wa[i], wb[i], knownSet)) {
        return { ok: false, status: 'wrong', diff: letterDiff(a, b) };
      }
      typos++;
    }
    return { ok: true, status: typos ? 'typo' : 'exact', diff: null };
  }

  if (isPlausibleTypo(a, b, knownSet)) return { ok: true, status: 'typo', diff: null };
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
