import { norm, shuffle, shuffleDifferent } from './answer.js';
import { pluralHintFor } from './plural.js';
import { articleHintFor } from './articleHint.js';
import { esc, deHTML } from './ui/common.js';
import { isFavorite } from './store.js';
import { splitBuildText } from './build.js';
import { findVerbFormsInText, getVerbForms } from './data/verb-forms.js';
import { VOCAB } from './data/index.js';
import { isFiniteVerbForm } from './verb-endings.js';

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
    speakAnswer: format === 'plural' ? `die ${entry.plural}`
      : (format === 'de_ru' || format === 'listen' ? '' : entry.de),
    entryId: entry.id, entry,
    articleHint: format === 'article' ? articleHintFor(entry.stem, entry.article) : '',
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
    speak: dir === 'de_ru' ? entry.de : null,
    speakAnswer: dir === 'ru_de' ? entry.de : '',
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

// Падежная пометка в карточке («kommen aus +Dat») — не слово, из неё нельзя
// собрать предложение, поэтому такие выражения тренируются на примере.
const CASE_MARKER = /\s\+\s?(?:Dat|Akk|Gen|Nom)\b/;

export function buildTextFor(entry) {
  if (!entry) return '';
  const de = String(entry.de || '');
  if (CASE_MARKER.test(de)) return (entry.ex?.de && String(entry.ex.de).trim()) || de;
  // У фразы собственный текст — уже готовое предложение, поэтому пример нужен
  // только как иллюстрация на карточке. Иначе в упражнение попадал пример с
  // репликами через тире («…? – Etwa zwei Wochen.»), и его нельзя собрать.
  if (entry.type === 'phrase') return entry.de;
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
const QUESTION_WORDS = new Set(['wer', 'was', 'wo', 'woher', 'wann', 'warum', 'wie']);
// Второе слово расширяет начальную вопросительную фразу. Если форма глагола
// не подтверждена, разбор останется осторожным, а не угаданным по суффиксу.
const QUESTION_PHRASE_SECOND_WORDS = new Set([
  'viel', 'viele', 'lange', 'genau', 'spät', 'oft', 'schnell', 'langsam',
  'gut', 'besser', 'schlecht', 'groß', 'alt', 'warm', 'kalt', 'heiß', 'hoch',
]);
// Проверенные формы из вопросов корпуса и типичные формы yes/no-вопросов.
// Это не генератор окончаний: незнакомую форму мы не объявляем глаголом.
const VERIFIED_FINITE_FORMS = new Set([
  ...MODAL_FORMS,
  'bedeutet', 'sagt', 'heißen', 'ist', 'sind', 'war', 'waren', 'kostet',
  'tut', 'wiegen', 'führt', 'dauert', 'verschlimmert', 'bessert', 'schlafen',
  'geht', 'haben', 'hatten', 'wurden', 'gibt', 'kommt', 'macht', 'hat',
  'hatte', 'wird', 'wirst', 'werdet', 'seid', 'bist', 'wart', 'habt', 'möcht',
  // Явно проверенные формы из текущего корпуса. Мы не угадываем глагол по
  // окончанию: для новых слов fallback остаётся осторожным.
  'arbeite', 'beginnen', 'behandeln', 'bekämpfen', 'bespreche', 'brauche',
  'brauchen', 'dokumentiere', 'empfehlen', 'erklären', 'fordern', 'führe',
  'handelt', 'informieren', 'lerne', 'machen', 'miete', 'mieten', 'notieren',
  'passen', 'prüfen', 'spritzen', 'stellen', 'stillen', 'taste', 'untersucht',
  'untersuchen', 'vermuten', 'warten', 'wohne', 'wählen', 'wünschen',
  'übernehme', 'überwachen', 'befindet', 'fragt', 'fühlt', 'kontrolliert',
  'koordiniert', 'zeigt', 'hätte',
]);
// Точные именные группы из словаря можно использовать и без переданной
// карточки. Это не общее правило «артикль + любое существительное»: так
// случайный заглавный токен не превращается в подлежащее.
const KNOWN_NOUN_SUBJECTS = new Set(VOCAB
  .filter((entry) => entry.type === 'noun' && ['der', 'die', 'das'].includes(entry.article) && entry.stem)
  .map((entry) => `${entry.article} ${entry.stem}`.toLowerCase()));
const KNOWN_NOUN_STEMS = new Set(VOCAB
  .filter((entry) => entry.type === 'noun' && entry.stem)
  .map((entry) => entry.stem.toLowerCase()));
const KNOWN_NOUN_PLURALS = new Set(VOCAB
  .filter((entry) => entry.type === 'noun' && entry.plural && entry.plural !== '-')
  .map((entry) => norm(entry.plural)));
const POSSESSIVE_DETERMINERS = new Set([
  'mein', 'meine', 'dein', 'deine', 'kein', 'keine',
  'unser', 'unsere', 'euer', 'eure',
]);
const isKnownNounSubject = (article, noun) => KNOWN_NOUN_SUBJECTS.has(`${article} ${noun}`)
  || (POSSESSIVE_DETERMINERS.has(article) && KNOWN_NOUN_STEMS.has(noun));
const finiteFormsCache = new Map();
const isFiniteVerbMatch = (match) => {
  const infinitive = typeof match.verb === 'string' ? match.verb : match.verb?.infinitive;
  const forms = getVerbForms(infinitive);
  if (!forms) return false;
  if (!finiteFormsCache.has(infinitive)) {
    const keys = new Set();
    const values = [
      ...Object.values(forms.present || {}),
      ...Object.values(forms.preterite || {}),
      ...(forms.extraForms || []),
    ];
    for (const form of values) {
      for (const word of String(form || '').match(/[A-Za-zÄÖÜäöüß]+/g) || []) {
        keys.add(norm(word));
      }
    }
    finiteFormsCache.set(infinitive, keys);
  }
  return finiteFormsCache.get(infinitive).has(norm(match.text));
};
const NON_FINITE_AFTER_SUBJECT = new Set([
  'nicht', 'kein', 'keine', 'keinen', 'noch', 'schon', 'bitte', 'und', 'oder',
  'aber', 'dann', 'dort', 'hier', 'heute', 'morgens', 'abends', 'nachts',
]);
// Союз распознаём только в начале реплики или после знака препинания.
// Иначе «als Arzt», «während des Einstichs» и «noch nicht da» будут
// ошибочно приняты за придаточные предложения.
const SUBORDINATE_CONJUNCTION = /(?:^|[,;])\s*(weil|dass|ob|wenn|obwohl|so dass|damit|indem|falls|bevor|nachdem|sobald|da)\b/i;
const cleanToken = (word) => {
  const value = String(word);
  // Многоточие — самостоятельный член фразы, а не окончание слова.
  if (/^[.!?…,;]+$/.test(value) && /(?:\.{3}|…)/.test(value)) return value;
  return value.replace(/[.?!,;:„“"…]+$/g, '');
};
const hintFormula = (words) => words.map(cleanToken).filter(Boolean).join(' → ');

const grammarHint = (title, formula, rule, tokens = null, verbIndex = -1) => {
  const hint = { title, formula, rule };
  if (tokens && verbIndex >= 0 && tokens[verbIndex]) {
    hint.verb = tokens[verbIndex];
    hint.verbIndex = verbIndex;
  }
  return hint;
};

const hasFollowingCoordination = (lower, start) => lower.slice(start)
  .some((word) => ['und', 'oder', 'aber'].includes(word));
const hasSeveralSentences = (raw) => /[.!?…]\s+(?:[—–-]\s+)?["'„“]*[A-ZÄÖÜ]/.test(raw);

/**
 * Контекстная подсказка для "Сборки фразы". Номер слова указываем только
 * там, где простая синтаксическая модель действительно это подтверждает.
 * `verb` и `verbIndex` нужны интерфейсу для общей подсветки глагола.
 */
export function grammarHintFor(text, entry = null) {
  const raw = String(text ?? '').trim();
  const words = raw.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const tokens = words.map(cleanToken).filter(Boolean);
  if (!tokens.length) return null;
  const lower = tokens.map((word) => word.toLowerCase());
  const formula = hintFormula(words);
  const isQuestion = /\?\s*["'„“»”)\]]*$/.test(raw);
  const rawSpans = [...raw.matchAll(/\S+/g)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  const verbMatches = findVerbFormsInText(raw);
  const finiteVerbMatches = verbMatches.filter(isFiniteVerbMatch).map((match) => {
    const index = rawSpans.findIndex((span) => match.start >= span.start && match.start < span.end);
    return index < 0 ? null : { ...match, index };
  }).filter(Boolean);
  const finiteVerbAt = (index) => finiteVerbMatches.find((item) => item.index === index) || null;
  const verifiedVerbAt = (index) => {
    const direct = finiteVerbAt(index);
    if (direct) return direct;
    const token = tokens[index];
    if (!token) return null;
    // Заглавную форму не угадываем по регулярной модели: в середине фразы
    // это может быть существительное. Известные формы из парадигмы и
    // строчные регулярные формы распознаются без ручного списка корпуса.
    const known = VERIFIED_FINITE_FORMS.has(lower[index])
      || (!/^[A-ZÄÖÜ]/u.test(token) && isFiniteVerbForm(token));
    return known ? { verb: tokens[index], text: token, index } : null;
  };

  if (isQuestion) {
    const title = 'Порядок слов в вопросе';
    const multipleSentences = hasSeveralSentences(raw);
    const startsWithQuestionWord = QUESTION_WORDS.has(lower[0]);
    const modalFirst = MODAL_FORMS.has(lower[0]) && Boolean(verifiedVerbAt(0));
    const firstIsFinite = Boolean(verifiedVerbAt(0));

    if (!multipleSentences && startsWithQuestionWord) {
      const phraseLength = (lower[0] === 'wie' || lower[0] === 'wo')
        && QUESTION_PHRASE_SECOND_WORDS.has(lower[1]) ? 2 : 1;
      const verbIndex = phraseLength;
      const verb = tokens[verbIndex];
      if (verb && verifiedVerbAt(verbIndex)
        && !hasFollowingCoordination(lower, verbIndex + 1)) {
        const questionPhrase = tokens.slice(0, phraseLength).join(' ');
        let rule = `«${questionPhrase}» — вопросительная группа: она задаёт, какую информацию спрашивают, и занимает первое поле вопроса. Поэтому спрягаемый глагол «${verb}» ставится сразу после всей этой группы. После глагола идёт оставшаяся часть вопроса. Роль самой вопросительной группы зависит от смысла: «Wer» может быть подлежащим, а «Was» или «Wie viel» — дополнением либо обстоятельством. Считаются смысловые группы, а не отдельные слова — например, «Wie viel» занимает одно поле, хотя состоит из двух слов.`;
        if (MODAL_FORMS.has(lower[verbIndex])) {
          rule += ' Если это вопрос с модальным глаголом, он спрягается и стоит сразу после вопросительной группы; смысловой глагол остаётся в инфинитиве и закрывает глагольную рамку в конце.';
        }
        return grammarHint(title, formula, rule, tokens, verbIndex);
      }
    }

    if (!multipleSentences && modalFirst) {
      const verb = tokens[0];
      const rule = `Это вопрос да/нет: вопросительного слова нет, поэтому вопрос помечается позицией спрягаемого глагола в самом начале (V1). Подлежащее следует за ним. Если есть модальный глагол «${verb}», он несёт лицо и время; смысловой глагол остаётся в инфинитиве и уходит в конец, образуя рамку предложения.`;
      return grammarHint(title, formula, rule, tokens, 0);
    }

    if (!multipleSentences && firstIsFinite) {
      const verb = tokens[0];
      const rule = `Это вопрос да/нет без вопросительного слова. Чтобы отличить его от утверждения, спрягаемый глагол «${verb}» выносится в первую позицию (V1), а подлежащее ставится сразу после него. Остальные члены предложения идут дальше.`;
      return grammarHint(title, formula, rule, tokens, 0);
    }

    return {
      title,
      formula,
      rule: 'Разберите вопрос по группам: вопросительная фраза, глагол, подлежащее и остальные члены. Номер глагола среди слов зависит от длины начальной группы; для нераспознанной конструкции не делайте вывод о номере только по вопросительному слову.',
    };
  }

  const conjunction = raw.match(SUBORDINATE_CONJUNCTION);
  if (conjunction) {
    if (!hasSeveralSentences(raw)) {
      const clauseStart = conjunction.index + conjunction[0].length;
      const boundary = raw.slice(clauseStart).search(/[,.!?;]/);
      const clauseEnd = boundary < 0 ? raw.length : clauseStart + boundary;
      const clauseVerb = finiteVerbMatches
        .filter((item) => item.start >= clauseStart && item.start < clauseEnd)
        .at(-1);
      if (clauseVerb && tokens[clauseVerb.index]) {
        const verb = tokens[clauseVerb.index];
        return grammarHint(
          'Порядок слов в придаточном предложении',
          formula,
          `Союз «${conjunction[1]}» вводит зависимую придаточную часть и занимает её левую рамку. В такой части спрягаемый глагол «${verb}» уходит в конец: это отличает её от самостоятельного главного предложения с глаголом на второй позиции. Если придаточная часть стоит первой, после запятой начинается главное предложение со своим порядком слов.`,
          tokens,
          clauseVerb.index,
        );
      }
    }
    return {
      title: 'Как разобрать порядок слов',
      formula,
      rule: 'Разберите фразу по группам: подлежащее, глагол и остальные члены. Для сложных и нераспознанных конструкций сверьте разбор по смыслу.',
    };
  }

  // Если в начале стоит обстоятельство (например, Heute), оно занимает
  // единственное поле Vorfeld. Спрягаемый глагол остаётся на второй
  // синтаксической позиции, а подлежащее переходит за него.
  if (!isQuestion && tokens.length >= 3 && verifiedVerbAt(1)
    && SUBJECT_PRONOUNS.has(lower[2]) && !SUBORDINATE_CONJUNCTION.test(raw)) {
    const first = tokens[0];
    const verb = tokens[1];
    const subject = tokens[2];
    let rule = `«${first}» — вынесенный в начало член предложения (не подлежащее): он занимает первое поле (Vorfeld). Поэтому спрягаемый глагол «${verb}» обязан идти следующим — во второй синтаксической позиции (V2). Подлежащее «${subject}» перемещается за глагол; это обычная инверсия после обстоятельства, а не отдельное исключение.`;
    if (MODAL_FORMS.has(lower[1])) {
      rule += ` «${verb}» — модальный глагол: он спрягается по подлежащему и занимает V2; смысловой инфинитив уходит в конец, а дополнения располагаются между двумя глаголами.`;
    }
    return grammarHint('Порядок слов: начальный член предложения', formula, rule, tokens, 1);
  }

  // Простое утверждение с местоименным подлежащим. Если второе слово —
  // частица или союз, а не глагол, не делаем поспешный синтаксический вывод.
  const secondWordIsCapitalized = /^[A-ZÄÖÜ]/.test(words[1] || '');
  if (SUBJECT_PRONOUNS.has(lower[0]) && tokens.length >= 3
    && !secondWordIsCapitalized && verifiedVerbAt(1)
    && !NON_FINITE_AFTER_SUBJECT.has(lower[1])) {
    const subject = tokens[0];
    const verb = tokens[1];
    const rest = tokens.slice(2);
    const simpleClause = !hasFollowingCoordination(lower, 2);
    let rule = `«${subject}» — подлежащее: именно оно выполняет действие. В этой фразе подлежащее занимает первое поле (Vorfeld), поэтому спрягаемый глагол «${verb}» стоит следующим, во втором поле главного предложения (V2). Это не просто второе слово, а второй член предложения. После глагола идёт оставшаяся часть сказуемого: дополнение, обстоятельство или именная часть — в зависимости от самого глагола.`;
    if (!simpleClause) rule += ' Здесь после подлежащего начинается составная часть; позицию глагола нужно определять отдельно внутри каждой части.';
    if (MODAL_FORMS.has(lower[1])) {
      rule += ' Модальный глагол спрягается по подлежащему и занимает позицию V2. Он образует левую часть глагольной рамки; смысловой глагол сохраняет инфинитив и ставится в конец, поэтому дополнения оказываются между двумя глаголами.';
    }
    const nichtIndex = rest.findIndex((word) => word.toLowerCase() === 'nicht');
    if (nichtIndex === rest.length - 1 && nichtIndex >= 0) {
      const before = rest.slice(0, nichtIndex);
      rule += before.length
        ? ` «nicht» отрицает действие целиком и стоит после уже названной группы «${before.join(' ')}»; конечная позиция здесь закрывает сказуемое.`
        : ' «nicht» отрицает действие, а не существительное; поэтому оно относится к сказуемому и располагается рядом с ним.';
    } else if (rest.some((word) => /^kein(e|en|em|er|es)?$/i.test(word))) {
      rule += ' «kein/keine/keinen» отрицает именно существительное и потому стоит непосредственно перед ним как определитель. Его окончание согласуется с родом, числом и падежом этой именной группы; «nicht» обычно отрицает действие или другой член предложения.';
    } else if (!simpleClause) {
      rule += ' Остальные группы сверьте с правильным ответом.';
    }
    return grammarHint('Порядок слов в утверждении', formula, rule, tokens, 1);
  }

  // Подлежащая группа состоит из определителя и существительного. Это вторая
  // синтаксическая позиция, но не 2-е слово; определитель берём только из
  // карточки или из точного fallback по словарю.
  const entrySubjectWords = entry?.article && entry?.stem
    ? `${entry.article} ${entry.stem}`.split(/\s+/)
    : null;
  const entrySubjectMatches = entrySubjectWords
    && lower[0] === entrySubjectWords[0]?.toLowerCase()
    && lower[1] === entrySubjectWords[1]?.toLowerCase();
  const corpusSubject = !entrySubjectMatches && isKnownNounSubject(lower[0], lower[1])
    ? words.slice(0, 2)
    : null;
  const subjectWords = entrySubjectMatches ? entrySubjectWords : corpusSubject;
  const hasLaterNounSubject = subjectWords && tokens.slice(3).some((_, offset) => {
    const index = offset + 3;
    return index + 1 < tokens.length
      && isKnownNounSubject(lower[index], lower[index + 1]);
  });
  // После вынесенного дополнения подлежащее часто стоит сразу после глагола:
  // «Das Ticket können Sie …», «Die Drainage entfernen wir …».
  const hasImmediateSubjectPronoun = subjectWords && SUBJECT_PRONOUNS.has(lower[3]);
  if (subjectWords && !hasLaterNounSubject && !hasImmediateSubjectPronoun) {
    if (subjectWords.length === 2 && lower[0] === subjectWords[0].toLowerCase()
      && lower[1] === subjectWords[1].toLowerCase() && tokens.length >= 4
      && verifiedVerbAt(2) && !/^[A-ZÄÖÜ]/.test(words[2] || '')
      && !NON_FINITE_AFTER_SUBJECT.has(lower[2])) {
      const verb = tokens[2];
      const simpleClause = !hasFollowingCoordination(lower, 3);
      let rule = `«${subjectWords.join(' ')}» — единая подлежащая группа (артикль и существительное не занимают два отдельных синтаксических поля). Она стоит первой, поэтому спрягаемый глагол «${verb}» занимает второе поле главного предложения (V2). Дальше идёт остальная часть сказуемого и предложения: её функция зависит от глагола.`;
      if (!simpleClause) rule += ' В составной фразе каждую часть нужно разбирать отдельно: у неё своя рамка и своя позиция спрягаемого глагола.';
      if (MODAL_FORMS.has(lower[2])) {
        rule += ' Модальный глагол спрягается по подлежащему и занимает позицию V2; смысловой глагол остаётся в инфинитиве и уходит в конец. Так два глагола образуют рамку, внутри которой стоят дополнения и обстоятельства.';
      } else if (simpleClause) {
        rule += ' Далее следуют дополнения и другие члены предложения.';
      }
      return grammarHint('Порядок слов в утверждении', formula, rule, tokens, 2);
    }
  }

  // Не выдумываем разбор для сложных конструкций. В частности, не переносим
  // правило «глагол на 2-м месте» на неизвестную или расширенную фразу.
  return {
    title: 'Как разобрать порядок слов',
    formula,
    rule: 'Немецкое главное предложение строится вокруг спрягаемого глагола во второй синтаксической позиции (V2): перед ним может стоять только одна смысловая группа, а не обязательно одно слово. Сначала найдите подлежащее и спрягаемый глагол, затем определите, какая группа вынесена в начало. Если начало занимает обстоятельство или дополнение, подлежащее обычно переходит за глагол. Для конструкции с модальным глаголом проверьте, не стоит ли инфинитив в конце. Если конкретная форма или роль слов не распознана, я не буду угадывать их: это только общий ориентир по V2.',
  };
}

// Ловушки — это дополнительные плитки, а не замена правильных слов. Мы берём
// только формы, которые уже известны из корпуса/парадигм: не выдумываем новые
// глагольные формы и не добавляем случайные слова из другого контекста.
const BUILD_TRAP_ARTICLE_GROUPS = [
  ['der', 'die', 'das', 'den', 'dem', 'des'],
  ['ein', 'eine', 'einen', 'einem', 'einer', 'eines'],
  ['kein', 'keine', 'keinen', 'keinem', 'keiner', 'keines'],
  ['mein', 'meine', 'meinen', 'meinem', 'meiner', 'meines'],
  ['dein', 'deine', 'deinen', 'deinem', 'deiner', 'deines'],
];
const BUILD_AUXILIARY_FORMS = new Set([
  'hat', 'habe', 'hast', 'haben', 'habt', 'hatte', 'hatten',
  'ist', 'bist', 'sind', 'seid', 'war', 'warst', 'waren', 'wart',
  'wird', 'wirst', 'werden', 'werdet', 'wurde', 'wurdest', 'wurden', 'wurdet',
]);
const BUILD_MODAL_FORMS = new Set([
  ...MODAL_FORMS, 'können', 'müssen', 'dürfen', 'sollen', 'wollen', 'mögen', 'möchten',
]);

function buildTrapCandidates(parts) {
  const expected = parts.words;
  const cleaned = expected.map(cleanToken);
  const expectedKeys = new Set(cleaned.map((token) => norm(token)));
  const used = new Set();
  const traps = [];
  const add = (candidate) => {
    const value = String(candidate || '').trim();
    if (!value || /\s/.test(value) || /[.,!?…]/.test(value)) return;
    const key = norm(value);
    if (!key || expectedKeys.has(key) || used.has(key)) return;
    used.add(key);
    traps.push(value);
  };
  const addFirst = (candidates) => {
    for (const candidate of shuffle(candidates)) {
      const before = traps.length;
      add(candidate);
      if (traps.length > before) return true;
    }
    return false;
  };
  const isNoun = (token) => {
    const key = norm(token);
    if (KNOWN_NOUN_STEMS.has(key) || KNOWN_NOUN_PLURALS.has(key)) return true;
    // Для пользовательских карточек разрешаем capitalized существительное,
    // но не принимаем за него спрягаемую форму глагола.
    return /^[A-ZÄÖÜ]/.test(token || '') && !findVerbFormsInText(token).length;
  };
  const isDeterminerNoun = (index) => Boolean(cleaned[index + 1] && isNoun(cleaned[index + 1]));

  // Один неверный артикль/определитель — понятная ловушка для падежа и рода.
  // Проверьте следующий токен: «das» в «das wiederholen» — местоимение, а не
  // артикль, и не должен порождать искусственную ловушку артикля.
  for (let i = 0; i < expected.length; i++) {
    const key = norm(cleaned[i]);
    const group = BUILD_TRAP_ARTICLE_GROUPS.find((forms) => forms.some((form) => norm(form) === key));
    if (group && isDeterminerNoun(i) && addFirst(group)) break;
  }

  // Вторая ловушка — другая форма того же известного глагола. Выбираем только
  // если подлежащее однозначно определено: иначе форма может быть верной для
  // другого лица и такая «ловушка» была бы некорректной.
  if (traps.length < 2) {
    const pronounKeys = { ich: 'ich', du: 'du', er: 'er/sie/es', es: 'er/sie/es', wir: 'wir', ihr: 'ihr' };
    const subjectKey = (verbIndex) => {
      const pronouns = new Set();
      for (let i = 0; i < cleaned.length; i++) {
        if (i === verbIndex) continue;
        const raw = cleaned[i];
        const key = norm(raw);
        if (pronounKeys[key]) pronouns.add(pronounKeys[key]);
        if (raw === 'Sie') pronouns.add('sie/Sie');
      }
      if (pronouns.size === 1) return [...pronouns][0];
      if (pronouns.size > 1) return null;
      // Именное подлежащее: der/die/das + известное существительное. Мн. число
      // использует ту же форму, что и формальное Sie.
      for (let i = 0; i < cleaned.length - 1; i++) {
        if (!['der', 'die', 'das'].includes(norm(cleaned[i])) || !isDeterminerNoun(i)) continue;
        const nounKey = norm(cleaned[i + 1]);
        return KNOWN_NOUN_PLURALS.has(nounKey) ? 'sie/Sie' : 'er/sie/es';
      }
      // «Das ist ...» — подлежащее, а не артикль; в остальных позициях das
      // может быть дополнением, поэтому не угадываем.
      if (norm(cleaned[0]) === 'das' && !isDeterminerNoun(0)) return 'er/sie/es';
      return null;
    };

    const matches = findVerbFormsInText(expected.join(' ')).filter(isFiniteVerbMatch);
    const verbIndexFor = (match) => {
      // findVerbFormsInText игнорирует числа и standalone «…», поэтому его
      // tokenIndex не всегда совпадает с parts.words. Восстанавливаем позицию
      // по offset в точно той же строке expected.join(' ').
      let offset = 0;
      for (let i = 0; i < expected.length; i++) {
        const start = offset;
        offset += expected[i].length + 1;
        if (match.start >= start && match.start < start + expected[i].length) return i;
      }
      return -1;
    };
    const isNonFiniteContext = (match, verbIndex, forms) => {
      let clauseStart = 0;
      for (let i = 0; i < verbIndex; i++) {
        if (/[,;!?…]$/.test(expected[i]) || ['und', 'oder', 'aber', 'denn', 'weil', 'dass', 'ob', 'wenn'].includes(norm(cleaned[i]))) {
          clauseStart = i + 1;
        }
      }
      const before = new Set(cleaned.slice(clauseStart, verbIndex).map((token) => norm(token)));
      const hasForm = (formsSet) => [...before].some((token) => formsSet.has(token));
      const formKey = norm(match.text);
      // «hat … überwiesen» и «kann … gehen»: participle/инфинитив здесь не
      // является отдельным спрягаемым глаголом для выбора ловушки.
      if (formKey === norm(forms.participle) && hasForm(BUILD_AUXILIARY_FORMS)) return true;
      if (formKey === norm(forms.infinitive) && hasForm(BUILD_MODAL_FORMS)) return true;
      return false;
    };
    for (const match of matches) {
      const verbIndex = verbIndexFor(match);
      if (verbIndex < 0 || norm(cleaned[verbIndex]) !== norm(match.text)) continue;
      const infinitive = typeof match.verb === 'string' ? match.verb : match.verb?.infinitive;
      const forms = getVerbForms(infinitive);
      if (!forms || isNonFiniteContext(match, verbIndex, forms)) continue;
      const key = subjectKey(verbIndex);
      if (!key) continue;
      const correct = norm(cleaned[verbIndex]);
      const presentCorrect = norm(forms.present?.[key]);
      const pastCorrect = norm(forms.preterite?.[key]);
      const pool = correct === presentCorrect
        ? Object.values(forms.present || {})
        : correct === pastCorrect
          ? Object.values(forms.preterite || {})
          : [];
      // Не добавляем форму, которая уже является правильной для этого лица;
      // expectedKeys дополнительно защищает от совпадения с другим словом.
      if (addFirst(pool) && traps.length >= 2) break;
    }
  }
  return traps.slice(0, 2);
}

export function makeBuild(entry, { withTraps = false } = {}) {
  const text = buildTextFor(entry);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 3) return null;
  const parts = splitBuildText(text);
  if (!parts.words.length) return null;
  const traps = withTraps ? buildTrapCandidates(parts) : [];
  return {
    kind: 'build',
    prompt: 'Соберите немецкую фразу из слов',
    sub: entry.ex?.de === text ? entry.ex.ru : entry.ru,
    // Конечный знак не перемешивается вместе со словами: он уже показан
    // отдельно в поле ответа и не подсказывает, какое слово будет последним.
    // Ловушки добавляются в банк, но правильный ответ по-прежнему состоит
    // ровно из parts.words; неиспользованные ловушки не влияют на оценку.
    tokens: shuffleDifferent([...parts.words, ...traps]),
    ...(traps.length ? { distractorTokens: traps } : {}),
    answer: text,
    acceptedAnswers: Array.isArray(entry.buildAlternatives) ? entry.buildAlternatives.filter((value) => typeof value === 'string') : [],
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
      options: shuffle([ans, ...wrong]), answer: ans, explain: `${n} = ${ans}`, speakAnswer: ans,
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
      explain: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} = ${ans}`, speakAnswer: ans,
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
      explain: `${day}.${month + 1} = der ${ORD[day - 1]}. ${MONTHS[month]}`, speakAnswer: ans,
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
    options: shuffle([ans, ...others]), answer: ans, explain: `${ru} → ${ans}`, speakAnswer: ans,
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
  // Целевые карточки берутся только из entries, а opts.pool — это источник
  // дистракторов (например, весь корпус). Иначе «Мои ошибки» с полным
  // корпусом в pool спрашивал случайные слова вместо очереди ошибок.
  const targets = (entries || []).filter(Boolean);
  if (!targets.length) return [];
  const pool = (Array.isArray(opts.pool) && opts.pool.length ? opts.pool : targets).filter(Boolean);
  if (!pool.length) return [];

  // Фильтры формата тоже применяются только к targets: pool — источник
  // дистракторов, а не целей. Раньше артикль/мн.число/сборка выбирали цели из
  // пула, и «Мои ошибки» с полным корпусом спрашивал случайные слова.
  let eligible = targets;
  if (mode === 'article') {
    eligible = targets.filter(canAskArticle);
  } else if (mode === 'plural') {
    eligible = targets.filter(canAskPlural);
  } else if (mode === 'build') {
    eligible = targets.filter(canAskBuild);
  } else if (mode === 'quiz' && opts.formats?.length) {
    if (opts.formats.every((f) => f === 'article')) eligible = targets.filter(canAskArticle);
    else if (opts.formats.every((f) => f === 'plural')) eligible = targets.filter(canAskPlural);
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
    else if (mode === 'build') q = makeBuild(e, { withTraps: Boolean(opts.withTraps) });
    else if (mode === 'article') q = canAskArticle(e) ? makeChoice(e, 'article', pool) : null;
    else if (mode === 'plural') q = makePluralTyping(e);
    else if (mode === 'sprint') q = makeChoice(e, pick(['ru_de', 'de_ru']), pool);
    if (q) qs.push(q);
  }
  return qs;
}

export { cleanPromptWord, uniq };
