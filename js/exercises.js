import { norm, shuffle } from './answer.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const uniq = (arr) => [...new Set(arr)];
const cleanPromptWord = (s) => s.replace(/[.?!,;:„“"]+$/, '');
const hasPlural = (e) => !!e.plural && e.plural !== '-';

function distractors(entry, pool, getAnswer, n = 3) {
  const target = norm(getAnswer(entry));
  const sameTopic = pool.filter((e) => e.id !== entry.id && e.topic === entry.topic && e.type === entry.type);
  const sameType = pool.filter((e) => e.id !== entry.id && e.type === entry.type);
  const source = shuffle(sameTopic.length >= n ? sameTopic : sameType.length >= n ? sameType : pool)
    .filter((e) => e.id !== entry.id);
  const out = [];
  for (const e of source) {
    const val = getAnswer(e);
    if (val && norm(val) !== target && !out.includes(val)) out.push(val);
    if (out.length >= n) break;
  }
  return out;
}

export function entryText(entry) {
  return entry.de;
}

export function makeChoice(entry, format, pool) {
  let answer, prompt, sub = '', explain, speak = entry.de;
  const getters = {
    de_ru: (e) => e.ru,
    ru_de: (e) => e.de,
    article: (e) => e.article,
    plural: (e) => (e.plural && e.plural !== '-' ? `die ${e.plural}` : null),
    listen: (e) => e.ru,
  };
  const getAns = getters[format] || getters.ru_de;
  const distractPool = format === 'article'
    ? pool.filter((e) => e.type === 'noun')
    : format === 'plural'
      ? pool.filter((e) => e.type === 'noun' && e.plural && e.plural !== '-')
      : pool;
  answer = getAns(entry);
  if (!answer) return null;

  const opts = shuffle([answer, ...distractors(entry, distractPool, getAns, 3)]);
  if (opts.length < 2) return null;

  switch (format) {
    case 'de_ru':
      prompt = `Что значит: ${entry.de}`;
      sub = entry.tip ? '' : '';
      explain = `${entry.de} — ${entry.ru}${entry.ex ? ` · ${entry.ex.de}` : ''}`;
      break;
    case 'ru_de':
      prompt = `Как по-немецки: ${entry.ru}`;
      explain = `${entry.ru} → ${entry.de}${hasPlural(entry) ? ` (мн. die ${entry.plural})` : ''}`;
      break;
    case 'article':
      prompt = `Артикль: ${entry.stem || entry.de}`;
      sub = entry.ru;
      explain = `${entry.article} ${entry.stem} (${entry.ru})${hasPlural(entry) ? `, мн. die ${entry.plural}` : ''}`;
      break;
    case 'plural':
      prompt = `Множественное число: ${entry.article} ${entry.stem}`;
      sub = entry.ru;
      explain = `${entry.article} ${entry.stem} → die ${entry.plural}`;
      break;
    case 'listen':
      prompt = 'Слушайте и выберите перевод';
      sub = 'Нажмите на динамик, если нужно повторить';
      explain = `${entry.de} — ${entry.ru}`;
      break;
    default:
      prompt = entry.ru;
      explain = `${entry.ru} → ${entry.de}`;
  }
  return {
    kind: 'choice', format, prompt, sub, options: opts, answer,
    explain, speak: (format === 'listen' || format === 'de_ru') ? entry.de : null,
    entryId: entry.id, entry,
  };
}

export function makeTyping(entry, { direction = 'ru_de', withHint = false } = {}) {
  const source = direction === 'de_ru' ? entry.de : entry.ru;
  const answer = direction === 'de_ru' ? entry.ru : entry.de;
  return {
    kind: 'type',
    prompt: direction === 'de_ru' ? `Переведите на русский: ${source}` : `Напишите по-немецки: ${source}`,
    sub: entry.tip || '',
    answer,
    explain: `${entry.de} — ${entry.ru}`,
    speak: direction === 'ru_de' && entry.type === 'phrase' ? null : entry.de,
    entryId: entry.id,
    hintWord: withHint ? answer.split(' ')[0] : null,
    entry,
  };
}

export function makeDictation(entry) {
  const text = (entry.ex?.de && entry.ex.de.split(' ').length <= 10 && Math.random() < 0.45)
    ? entry.ex.de : entry.de;
  return {
    kind: 'type',
    prompt: 'Диктант: слушайте и запишите фразу по-немецки',
    sub: 'Опечатки и раскладка ae/ä, oe/ö, ue/ü, ss/ß прощаются',
    answer: text,
    explain: `${text} — ${entry.ru}`,
    speak: text,
    entryId: entry.id,
    dictation: true,
    entry,
  };
}

function buildText(entry) {
  return (entry.ex?.de && entry.ex.de.split(' ').length >= 4) ? entry.ex.de : entry.de;
}

const isBuildable = (entry) => buildText(entry).split(/\s+/).filter(Boolean).length >= 3;

export function makeBuild(entry) {
  const text = buildText(entry);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 3) return makeTyping(entry);
  return {
    kind: 'build',
    prompt: 'Соберите немецкую фразу из слов',
    sub: entry.ex?.de === text ? entry.ex.ru : entry.ru,
    tokens: shuffle(words),
    answer: text,
    explain: `${text}${entry.ex?.de === text ? ` — ${entry.ex.ru}` : ` — ${entry.ru}`}`,
    speak: text,
    entryId: entry.id,
    entry,
  };
}

// ── Числа, время, даты, дозировки ──────────────────────────────────────────

const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
const ORD = ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte', 'elfte', 'zwölfte', 'dreizehnte', 'vierzehnte', 'fünfzehnte', 'sechzehnte', 'siebzehnte', 'achtzehnte', 'neunzehnte', 'zwanzigste', 'einundzwanzigste', 'zweiundzwanzigste', 'dreiundzwanzigste', 'vierundzwanzigste', 'fünfundzwanzigste', 'sechsundzwanzigste', 'siebenundzwanzigste', 'achtundzwanzigste', 'neunundzwanzigste', 'dreißigste', 'einunddreißigste'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function numberToGerman(n) {
  if (n < 20) return ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10), o = n % 10;
    return o ? `${o === 1 ? 'ein' : ONES[o]}und${TENS[t]}` : TENS[t];
  }
  if (n === 100) return 'hundert';
  if (n < 1000) {
    const h = Math.floor(n / 100), rest = n % 100;
    return `${h === 1 ? 'ein' : ONES[h]}hundert${rest ? numberToGerman(rest) : ''}`;
  }
  return String(n);
}

function timePhrase(h, m) {
  const hour = ((h % 12) + 12) % 12 || 12;
  const next = (hour % 12) + 1;
  if (m === 0) return `Es ist ${ONES[hour]} Uhr`;
  if (m === 30) return `Es ist halb ${ONES[next]}`;
  if (m === 15) return `Es ist Viertel nach ${ONES[hour]}`;
  if (m === 45) return `Es ist Viertel vor ${ONES[next]}`;
  return `Es ist ${ONES[m]} nach ${ONES[hour]}`;
}

export function makeNumberDrill(kind) {
  if (kind === 'number') {
    const n = pick([...Array(101).keys()].slice(1));
    const ans = numberToGerman(n);
    const wrong = new Set();
    while (wrong.size < 3) {
      const c = Math.max(1, Math.min(100, n + Math.floor(Math.random() * 21) - 10));
      if (c !== n) wrong.add(numberToGerman(c));
    }
    return {
      kind: 'choice', prompt: `Как по-немецки число ${n}?`, sub: 'Числа на конце: ...undzwanzig = 26',
      options: shuffle([ans, ...wrong]), answer: ans, explain: `${n} = ${ans}`, speak: ans,
    };
  }
  if (kind === 'time') {
    const h = 1 + Math.floor(Math.random() * 12);
    const m = pick([0, 0, 15, 30, 30, 45]);
    const ans = timePhrase(h, m);
    const wrong = new Set();
    while (wrong.size < 3) {
      const wh = 1 + Math.floor(Math.random() * 12), wm = pick([0, 15, 30, 45]);
      const cand = timePhrase(wh, wm);
      if (cand !== ans) wrong.add(cand);
    }
    return {
      kind: 'choice', prompt: `Как сказать по-немецки ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}?`,
      sub: 'Помните: halb acht = 7:30 (половина восьмого)',
      options: shuffle([ans, ...wrong]), answer: ans,
      explain: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} = ${ans}`, speak: ans,
    };
  }
  if (kind === 'date') {
    const day = 1 + Math.floor(Math.random() * 31);
    const month = Math.floor(Math.random() * 12);
    const ans = `Der ${day}. ${MONTHS[month]}`;
    const wrong = new Set();
    while (wrong.size < 3) {
      const d = 1 + Math.floor(Math.random() * 31), mo = Math.floor(Math.random() * 12);
      const c = `Der ${d}. ${MONTHS[mo]}`;
      if (c !== ans) wrong.add(c);
    }
    return {
      kind: 'choice', prompt: `Как по-немецки дата ${String(day).padStart(2, '0')}.${String(month + 1).padStart(2, '0')}?`,
      sub: `Порядковое число + месяц: der ${ORD[day - 1]}. ${MONTHS[month]}`,
      options: shuffle([ans, ...wrong]), answer: ans,
      explain: `${day}.${month + 1} = der ${ORD[day - 1]}. ${MONTHS[month]}`, speak: ans,
    };
  }
  // dosage
  const doses = [
    ['eine Tablette dreimal täglich', '1 таблетка 3 раза в день (1-1-1)'],
    ['eine Tablette zweimal täglich', '1 таблетка 2 раза в день (1-0-1)'],
    ['eine Tablette einmal täglich morgens', '1 таблетка 1 раз в день утром (1-0-0)'],
    ['zwei Tabletten bei Bedarf', '2 таблетки по необходимости'],
    ['fünf Tropfen dreimal täglich', '5 капель 3 раза в день'],
    ['500 Milligramm zweimal täglich', '500 мг 2 раза в день'],
    ['10 Milliliter dreimal täglich', '10 мл 3 раза в день'],
    ['eine Infusion über 30 Minuten', 'одна капельница за 30 минут'],
    ['nach dem Essen mit Wasser einnehmen', 'принимать после еды с водой'],
  ];
  const [ans, ru] = pick(doses);
  const others = shuffle(doses.filter((d) => d[0] !== ans)).slice(0, 3).map((d) => d[0]);
  return {
    kind: 'choice', prompt: `Как по-немецки: ${ru}?`, sub: 'Дозировка и кратность приёма',
    options: shuffle([ans, ...others]), answer: ans, explain: `${ru} → ${ans}`, speak: ans,
  };
}

export function makeNumberQuestion() {
  const k = pick(['number', 'number', 'time', 'time', 'date', 'dosage']);
  return { ...makeNumberDrill(k), drillKind: k };
}

/**
 * Собирает список вопросов для тренировочной сессии.
 * Кандидаты берутся из entries, pool используется только как источник
 * дистракторов. Идём по всему перемешанному списку и добираем до count,
 * пропуская карточки, для которых вопрос данного формата не строится, —
 * раньше slice(0, count) до фильтрации терял вопросы на раунд.
 */
export function buildQuestions(mode, entries, count = 12, opts = {}) {
  const pool = (opts.pool || entries).filter(Boolean);
  const source = (entries || []).filter(Boolean);
  if (!pool.length || !source.length) return [];
  const candidates = mode === 'build' ? source.filter(isBuildable) : source;
  const qs = [];
  for (const e of shuffle(candidates)) {
    if (qs.length >= count) break;
    let q = null;
    if (mode === 'quiz') {
      const formats = opts.formats?.length
        ? opts.formats
        : (e.type === 'noun'
            ? (hasPlural(e) ? ['ru_de', 'de_ru', 'article', 'plural'] : ['ru_de', 'de_ru', 'article'])
            : ['ru_de', 'de_ru']);
      q = makeChoice(e, pick(formats), pool);
    } else if (mode === 'typing') q = makeTyping(e, { withHint: opts.showHints, direction: opts.direction });
    else if (mode === 'dictation') q = makeDictation(e);
    else if (mode === 'build') q = makeBuild(e);
    else if (mode === 'article') q = e.type === 'noun' ? makeChoice(e, 'article', pool) : null;
    else if (mode === 'plural') q = e.type === 'noun' && hasPlural(e) ? makeChoice(e, 'plural', pool) : null;
    else if (mode === 'sprint') q = makeChoice(e, pick(['ru_de', 'de_ru']), pool);
    if (q) qs.push(q);
  }
  return qs;
}

export { cleanPromptWord, uniq };
