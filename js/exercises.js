import { norm, shuffle, shuffleDifferent } from './answer.js';
import { pluralHintFor } from './plural.js';
import { esc, deHTML } from './ui/common.js';
import { isFavorite } from './store.js';
import { splitBuildText } from './build.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const uniq = (arr) => [...new Set(arr)];
const cleanPromptWord = (s) => s.replace(/[.?!,;:„“"]+$/, '');
const ruParts = (s) => String(s || '').split(/\s+\/\s+/).map((x) => norm(x)).filter(Boolean);

function distractors(entry, pool, getAnswer, n = 3, { avoidOverlap = false } = {}) {
  const target = norm(getAnswer(entry));
  const targetParts = avoidOverlap ? new Set(ruParts(getAnswer(entry))) : null;
  const sameTopic = pool.filter((e) => e.id !== entry.id && e.topic === entry.topic && e.type === entry.type);
  const sameType = pool.filter((e) => e.id !== entry.id && e.type === entry.type);
  const source = shuffle(sameTopic.length >= n ? sameTopic : sameType.length >= n ? sameType : pool)
    .filter((e) => e.id !== entry.id);
  const out = [];
  const outNorms = new Set();
  for (const e of source) {
    const val = getAnswer(e);
    const nv = norm(val);
    if (!val || !nv || nv === target || outNorms.has(nv)) continue;
    if (targetParts && ruParts(val).some((p) => targetParts.has(p))) continue;
    out.push(val);
    outNorms.add(nv);
    if (out.length >= n) break;
  }
  return out;
}

export function entryText(entry) {
  return entry.de;
}

export function canAskArticle(e) {
  return Boolean(e && e.type === 'noun' && !e.pluralOnly && ['der', 'die', 'das'].includes(e.article));
}

export function canAskPlural(e) {
  return Boolean(e && e.type === 'noun' && !e.pluralOnly && e.plural && e.plural !== '-');
}

export function makeChoice(entry, format, pool) {
  let answer, prompt, sub = '', explain, speak = entry.de, opts;
  const getters = {
    de_ru: (e) => e.ru,
    ru_de: (e) => e.de,
    article: (e) => e.article,
    plural: (e) => canAskPlural(e) ? `die ${e.plural}` : null,
    listen: (e) => e.ru,
  };
  const getAns = getters[format] || getters.ru_de;
  answer = getAns(entry);
  if (!answer) return null;

  if (format === 'article') {
    if (!canAskArticle(entry)) return null;
    opts = shuffle(['der', 'die', 'das']);
  } else {
    const distractPool = format === 'plural'
      ? pool.filter(canAskPlural)
      : pool;
    opts = shuffle([
      answer,
      ...distractors(entry, distractPool, getAns, 3, { avoidOverlap: format === 'de_ru' || format === 'listen' }),
    ]);
    if (opts.length < 2) return null;
  }

  const pluralNote = canAskPlural(entry) ? `, мн. die ${entry.plural}` : '';
  switch (format) {
    case 'de_ru':
      prompt = `Что значит: ${entry.de}`;
      explain = `${entry.de} — ${entry.ru}${entry.ex ? ` · ${entry.ex.de}` : ''}`;
      break;
    case 'ru_de':
      prompt = `Как по-немецки: ${entry.ru}`;
      explain = `${entry.ru} → ${entry.de}${pluralNote}`;
      break;
    case 'article':
      prompt = `Артикль: ${entry.stem || entry.de}`;
      sub = entry.ru;
      explain = `${entry.article} ${entry.stem} (${entry.ru})${pluralNote}`;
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
  const dir = direction === 'de_ru' ? 'de_ru' : 'ru_de';
  const source = dir === 'de_ru' ? entry.de : entry.ru;
  const answer = dir === 'de_ru' ? entry.ru : entry.de;
  return {
    kind: 'type',
    lang: dir === 'de_ru' ? 'ru' : 'de',
    prompt: dir === 'de_ru' ? `Переведите на русский: ${source}` : `Напишите по-немецки: ${source}`,
    sub: entry.tip || '',
    answer,
    explain: `${entry.de} — ${entry.ru}`,
    speak: dir === 'ru_de' && entry.type === 'phrase' ? null : entry.de,
    entryId: entry.id,
    hintWord: withHint ? answer.split(' ')[0] : null,
    entry,
  };
}

export function makePluralTyping(entry) {
  if (!canAskPlural(entry)) return null;
  const ruleHint = pluralHintFor(entry);
  return {
    kind: 'plural',
    lang: 'de',
    prompt: `Множественное число: ${entry.article} ${entry.stem}`,
    promptHTML: `Множественное число: ${deHTML(entry)}`,
    sub: `${entry.ru} · можно вводить с «die» или без`,
    answer: `die ${entry.plural}`,
    speak: entry.de,
    speakAnswer: `die ${entry.plural}`,
    explain: `${entry.article} ${entry.stem} → die ${entry.plural} · ${ruleHint.title}`,
    exDe: entry.ex?.de || '',
    exRu: entry.ex?.ru || '',
    entryId: entry.id,
    mistakeLabel: `${entry.article} ${entry.stem} → die ${entry.plural}`,
    ruleHint,
    entry,
  };
}

export function makeDictation(entry) {
  const useEx = Boolean(entry.ex?.de && entry.ex.de.split(' ').length <= 10 && Math.random() < 0.45);
  const text = useEx ? entry.ex.de : entry.de;
  const translation = useEx ? entry.ex.ru : entry.ru;
  return {
    kind: 'type',
    prompt: 'Диктант: слушайте и запишите фразу по-немецки',
    sub: translation,
    answer: text,
    explain: `${text} — ${translation}`,
    speak: text,
    entryId: entry.id,
    dictation: true,
    entry,
  };
}

export function buildTextFor(entry) {
  return (entry.ex?.de && entry.ex.de.split(' ').length >= 4) ? entry.ex.de : entry.de;
}

export function canAskBuild(entry) {
  return Boolean(entry && buildTextFor(entry).split(/\s+/).filter(Boolean).length >= 3);
}

const SUBJECT_PRONOUNS = new Set(['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr']);
const MODAL_FORMS = new Set([
  'kann', 'kannst', 'können', 'könnt', 'muss', 'musst', 'müssen', 'müsst',
  'darf', 'darfst', 'dürfen', 'dürft', 'soll', 'sollst', 'sollen', 'sollt',
  'will', 'willst', 'wollen', 'wollt', 'möchte', 'möchtest', 'möchten',
]);
const QUESTION_WORDS = new Set([
  'wer', 'was', 'wo', 'woher', 'wann', 'warum', 'wie', 'welcher', 'welche',
  'welches', 'welchen', 'wessen', 'wie viel',
]);
// Союз распознаём только в начале реплики или после знака препинания.
// Иначе «als Arzt», «während des Einstichs» и «noch nicht da» будут
// ошибочно приняты за придаточные предложения.
const SUBORDINATE_CONJUNCTION = /(?:^|[,;])\s*(weil|dass|ob|wenn|obwohl|so dass|damit|indem|falls|bevor|nachdem|sobald|da)\b/i;
const cleanToken = (word) => word.replace(/[.?!,;:„“"…]+$/g, '');
const hintFormula = (words) => words.map(cleanToken).filter(Boolean).join(' → ');

const grammarHint = (title, formula, rule, tokens = null, verbIndex = -1) => {
  const hint = { title, formula, rule };
  if (tokens && verbIndex >= 0 && tokens[verbIndex]) {
    hint.verb = tokens[verbIndex];
    hint.verbIndex = verbIndex;
  }
  return hint;
};

/**
 * Контекстная подсказка для "Сборки фразы". Не пытаемся угадать все немецкие
 * конструкции: для известных паттернов даём конкретный разбор, а для остальных
 * оставляем осторожное правило главного предложения.
 */
export function grammarHintFor(text, entry = null) {
  const raw = String(text ?? '').trim();
  const words = raw.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const tokens = words.map(cleanToken).filter(Boolean);
  const lower = tokens.map((word) => word.toLowerCase());
  const formula = hintFormula(words);
  const isQuestion = /\?\s*$/.test(raw);

  if (isQuestion) {
    const questionPhrase = lower[0] === 'wie' && lower[1] === 'viel';
    const startsWithQuestionWord = QUESTION_WORDS.has(lower[0]) || questionPhrase;
    const modalFirst = MODAL_FORMS.has(lower[0]);
    let rule;
    if (startsWithQuestionWord) {
      rule = 'Вопросительное слово или фраза стоит на 1-м месте, спрягаемый глагол — на 2-м месте, а подлежащее следует после глагола.';
    } else if (modalFirst) {
      rule = `Модальный глагол «${tokens[0]}» стоит на 1-м месте в вопросе, подлежащее — на 2-м. Основной глагол в инфинитиве, если он есть, уходит в конец.`;
    } else {
      rule = 'В вопросе без вопросительного слова спрягаемый глагол стоит на 1-м месте, а подлежащее — на 2-м. Сверьте также конец фразы: инфинитив основного глагола может стоять там.';
    }
    return { title: 'Порядок слов в вопросе', formula, rule };
  }

  const conjunction = raw.match(SUBORDINATE_CONJUNCTION);
  if (conjunction) {
    return {
      title: 'Порядок слов в придаточном предложении',
      formula,
      rule: `После союза «${conjunction[1]}» спрягаемый глагол уходит в конец придаточного предложения. Сверьте, какая группа слов стоит перед ним.`,
    };
  }

  // Простое утверждение с местоименным подлежащим: Ich verstehe nicht,
  // Ich lerne Deutsch, Ich habe keinen Termin и аналогичные фразы.
  if (SUBJECT_PRONOUNS.has(lower[0]) && tokens.length >= 3) {
    const subject = tokens[0];
    const verb = tokens[1];
    const rest = tokens.slice(2);
    let rule = `${subject} — подлежащее (1-е место), ${verb} — спрягаемый глагол (2-е место).`;
    if (MODAL_FORMS.has(lower[1])) {
      rule += ' Модальный глагол остаётся на 2-м месте; инфинитив основного глагола, если он есть, уходит в конец.';
    }
    const nichtIndex = rest.findIndex((word) => word.toLowerCase() === 'nicht');
    if (nichtIndex === rest.length - 1 && nichtIndex >= 0) {
      const before = rest.slice(0, nichtIndex);
      rule += before.length
        ? ` «nicht» отрицает действие глагола и стоит после ${before.join(' ')}.`
        : ' «nicht» отрицает глагол и стоит сразу после него.';
    } else if (rest.some((word) => /^kein(e|en|em|er|es)?$/i.test(word))) {
      rule += ' Форма «kein/keine/keinen» стоит перед существительным; не путайте её с «nicht».';
    } else {
      rule += ' Остальные члены предложения следуют после глагола; сверьте их порядок с правильным ответом.';
    }
    return grammarHint('Порядок слов в утверждении', formula, rule, tokens, 1);
  }

  // Для существительного из карточки можно безопасно определить подлежащее
  // и глагол, даже если подлежащее состоит из двух слов (der Arzt, die Apotheke).
  if (entry?.article && entry?.stem) {
    const subjectWords = `${entry.article} ${entry.stem}`.split(/\s+/);
    if (subjectWords.length === 2 && lower[0] === subjectWords[0].toLowerCase()
      && lower[1] === subjectWords[1].toLowerCase() && tokens.length >= 4) {
      const verb = tokens[2];
      let rule = `${subjectWords.join(' ')} — подлежащее; ${verb} — спрягаемый глагол на 2-м месте (вторая синтаксическая позиция).`;
      if (MODAL_FORMS.has(lower[2])) {
        rule += ' Модальный глагол стоит на 2-м месте; инфинитив основного глагола уходит в конец.';
      } else {
        rule += ' Далее следуют дополнения и другие члены предложения.';
      }
      return grammarHint('Порядок слов в утверждении', formula, rule, tokens, 2);
    }
  }

  // Не выдумываем разбор для сложных конструкций: даём безопасную памятьную
  // подсказку и явно отмечаем, когда правило главного предложения не подходит.
  return {
    title: 'Как разобрать порядок слов',
    formula,
    rule: 'Разберите фразу по группам: подлежащее, спрягаемый глагол и остальные члены. В главном утверждении глагол стоит на 2-м месте; в вопросе и придаточном предложении порядок может быть другим.',
  };
}

export function makeBuild(entry) {
  const text = buildTextFor(entry);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 3) return null;
  const parts = splitBuildText(text);
  if (!parts.words.length) return null;
  return {
    kind: 'build',
    prompt: 'Соберите немецкую фразу из слов',
    sub: entry.ex?.de === text ? entry.ex.ru : entry.ru,
    // Конечный знак не перемешивается вместе со словами: он уже показан
    // отдельно в поле ответа и не подсказывает, какое слово будет последним.
    tokens: shuffleDifferent(parts.words),
    answer: text,
    explain: `${text}${entry.ex?.de === text ? ` — ${entry.ex.ru}` : ` — ${entry.ru}`}`,
    speak: text,
    entryId: entry.id,
    grammarHint: grammarHintFor(text, entry),
    entry,
  };
}

// ── Числа, время, даты, дозировки ──────────────────────────────────────────

const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
const ORD = ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte', 'elfte', 'zwölfte', 'dreizehnte', 'vierzehnte', 'fünfzehnte', 'sechzehnte', 'siebzehnte', 'achtzehnte', 'neunzehnte', 'zwanzigste', 'einundzwanzigste', 'zweiundzwanzigste', 'dreiundzwanzigste', 'vierundzwanzigste', 'fünfundzwanzigste', 'sechsundzwanzigste', 'siebenundzwanzigste', 'achtundzwanzigste', 'neunundzwanzigste', 'dreißigste', 'einunddreißigste'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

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

function randomValidDate() {
  const month = Math.floor(Math.random() * 12);
  const day = 1 + Math.floor(Math.random() * DAYS_IN_MONTH[month]);
  return { day, month, text: `Der ${day}. ${MONTHS[month]}` };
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
    const { day, month, text: ans } = randomValidDate();
    const wrong = new Set();
    while (wrong.size < 3) {
      const cand = randomValidDate().text;
      if (cand !== ans) wrong.add(cand);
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
 * Избранные получают до половины мест в подборке, остальные места заполняются
 * обычными словами. Так приоритет заметен, но тренировка не превращается в
 * повторение только одной маленькой группы.
 */
export function selectPrioritizedEntries(entries, count, favoriteIds = null) {
  const source = [...entries];
  const favorite = (entry) => favoriteIds
    ? favoriteIds.has(entry.id)
    : isFavorite(entry.id);
  const favorites = shuffle(source.filter(favorite));
  const others = shuffle(source.filter((entry) => !favorite(entry)));
  if (!favorites.length || count >= source.length) return shuffle(source).slice(0, count);
  const favoriteSlots = Math.min(favorites.length, Math.max(1, Math.ceil(count / 2)));
  const chosen = [
    ...favorites.slice(0, favoriteSlots),
    ...others.slice(0, Math.max(0, count - favoriteSlots)),
  ];
  // Если обычных слов мало, недостающие места заполняем оставшимися избранными.
  if (chosen.length < count) {
    const used = new Set(chosen.map((entry) => entry.id));
    chosen.push(...favorites.filter((entry) => !used.has(entry.id)).slice(0, count - chosen.length));
  }
  return shuffle(chosen).slice(0, count);
}

/** Собирает список вопросов для тренировочной сессии */
export function buildQuestions(mode, entries, count = 12, opts = {}) {
  const pool = (opts.pool || entries).filter(Boolean);
  if (!pool.length) return [];

  let eligible = pool;
  if (mode === 'article') {
    eligible = pool.filter(canAskArticle);
  } else if (mode === 'plural') {
    eligible = pool.filter(canAskPlural);
  } else if (mode === 'build') {
    eligible = pool.filter(canAskBuild);
  } else if (mode === 'quiz' && opts.formats?.length) {
    if (opts.formats.every((f) => f === 'article')) eligible = pool.filter(canAskArticle);
    else if (opts.formats.every((f) => f === 'plural')) eligible = pool.filter(canAskPlural);
  }
  if (!eligible.length) return [];

  const favoriteIds = Array.isArray(opts.favoriteIds) ? new Set(opts.favoriteIds) : null;
  const chosen = selectPrioritizedEntries(eligible, count, favoriteIds);
  const qs = [];
  for (const e of chosen) {
    let q = null;
    if (mode === 'quiz') {
      const nounFormats = ['ru_de', 'de_ru'];
      if (canAskArticle(e)) nounFormats.push('article');
      if (canAskPlural(e)) nounFormats.push('plural');
      const formats = opts.formats?.length
        ? opts.formats
        : (e.type === 'noun' ? nounFormats : ['ru_de', 'de_ru']);
      const fmt = pick(formats);
      q = fmt === 'plural' ? makePluralTyping(e) : makeChoice(e, fmt, pool);
    } else if (mode === 'typing') q = makeTyping(e, { direction: opts.direction || 'ru_de', withHint: opts.showHints });
    else if (mode === 'dictation') q = makeDictation(e);
    else if (mode === 'build') q = makeBuild(e);
    else if (mode === 'article') q = canAskArticle(e) ? makeChoice(e, 'article', pool) : null;
    else if (mode === 'plural') q = makePluralTyping(e);
    else if (mode === 'sprint') q = makeChoice(e, pick(['ru_de', 'de_ru']), pool);
    if (q) qs.push(q);
  }
  return qs;
}

export { cleanPromptWord, uniq };
