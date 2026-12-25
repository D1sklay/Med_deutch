/**
 * Окончания глаголов для режима «Сборка фразы».
 *
 * В предложение глагол ставится основой («geh»), а окончание пользователь
 * вписывает сам — так тренируется не только порядок слов, но и спряжение.
 * Правила намеренно осторожные: фразы берутся из корпуса без разметки частей
 * речи, поэтому окончание отделяется только там, где это безопасно.
 *
 *  • заглавные слова не трогаем — в немецком они почти всегда существительные
 *    (или начало фразы, где существительное и глагол не отличить);
 *  • основу берём только у глаголов корпуса, а у известных неправильных
 *    глаголов сверяемся с реальными формами парадигмы (gibt, fährt, nimmt);
 *  • причастия и притяжательные основы (mein, dein, kein …) исключаем:
 *    «verloren» — причастие, а «meinen» — форма артикля, а не глагол.
 */
import { norm } from './answer.js';
import { VOCAB } from './data/index.js';
import { IRREGULAR_VERBS } from './data/verb-forms.js';

/** Окончания, которые отделяем: презенс, прошедшее время и Konjunktiv II слабых глаголов. */
const ENDINGS = Object.freeze(['test', 'eten', 'etet', 'ete', 'ten', 'tet', 'est', 'et', 'en', 'te', 'st', 'e', 't', 'n']);

/**
 * Личные окончания по лицам. Длинные варианты идут раньше коротких, но выбор
 * в finiteForms также сверяется с основой инфинитива: «bittest» — bitt + est,
 * а не bitte + st. У du после ß возможна форма heißt = heiß + t.
 */
const PERSON_ENDINGS = Object.freeze({
  present: {
    ich: ['e'],
    du: ['est', 'st', 't'],
    'er/sie/es': ['et', 't'],
    wir: ['en', 'n'],
    ihr: ['et', 't'],
    'sie/Sie': ['en', 'n'],
  },
  preterite: {
    ich: ['ete', 'te', 'e'],
    du: ['test', 'est', 'st', 't'],
    'er/sie/es': ['ete', 'te', 'e'],
    wir: ['eten', 'ten', 'en', 'n'],
    ihr: ['etet', 'et', 'tet', 't'],
    'sie/Sie': ['eten', 'ten', 'en', 'n'],
  },
});

/** Основы, которые чаще бывают артиклем/местоимением, чем глаголом. */
const POSSESSIVE_BASES = new Set(['mein', 'dein', 'kein', 'unser', 'euer', 'ihr']);

/** Пунктуация, которая остаётся за полем окончания: «arbeite,» → «arbeit» + «e» + «,». */
const TRAILING_PUNCTUATION = /[.,;:!?…"'„“»)\]]+$/u;

/** слова, которые в корпусе описаны не как глагол: «bitte», «danke», «seit» и т. п. */
const nonVerbWords = new Set();
/** нормализованная основа → набор реальных форм (null для регулярной модели). */
const verbBases = new Map();
/** нормализованная реальная форма → окончание, которое у неё можно отделить. */
const knownForms = new Map();
/** Все проверенные спрягаемые формы, включая формы без отделяемого окончания. */
const finiteFormKeys = new Set();

const baseOf = (infinitive) => {
  const inf = String(infinitive || '').trim().toLowerCase();
  if (!inf || inf.includes(' ') || inf.length <= 3) return '';
  // «sein» не следует разбирать как регулярный инфинитив на -n:
  // иначе bist ошибочно превращается в bis + t.
  if (inf === 'sein') return 'se';
  if (inf.endsWith('en')) return inf.slice(0, -2);
  if (inf.endsWith('n')) return inf.slice(0, -1);
  return '';
};

/** Сравнение основ не зависит от умлаута и написания ß/ss. */
const fold = (value) => norm(value)
  .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');

/** Перечисляет единственные спрягаемые формы парадигмы, без причастий и приставок. */
function finiteEntries(paradigm, participle) {
  const result = [];
  const skip = new Set([norm(participle || '')].filter(Boolean));
  for (const tense of ['present', 'preterite']) {
    const byPerson = paradigm?.[tense] || {};
    for (const [person, rawForm] of Object.entries(byPerson)) {
      const form = String(rawForm || '').trim().toLowerCase();
      if (!form || form.includes(' ') || skip.has(norm(form))) continue;
      result.push({ form, person, tense });
    }
  }
  return result;
}

/** Находит окончание в реальной форме, отдавая приоритет основе инфинитива. */
function finiteForms(entries, infinitive) {
  const result = [];
  const base = fold(baseOf(infinitive));
  const shortBase = baseOf(infinitive).length < 3;
  for (const { form, person, tense } of entries) {
    const candidates = (PERSON_ENDINGS[tense][person] || []).map((ending) => {
      if (!form.endsWith(ending)) return null;
      const stem = form.slice(0, -ending.length);
      // У известной парадигмы допускаем короткую основу на ß с длинным
      // окончанием: aßen → aß + en. Короткие истечения вроде ha + st в
      // «hast» или li + est в «liest» по-прежнему отклоняем.
      if (stem.length < 3 && (shortBase || ending.length < 2 || !/[ß]$/i.test(stem))) return null;
      // У коротких основ sein/tun не выдумываем разбор bist → bis + t
      // или seid → sei + t. Пары вроде waren → war + en остаются доступны.
      if (shortBase && ending.length < 2) return null;
      return { ending, stem };
    }).filter(Boolean);
    if (!candidates.length) continue;

    const baseMatch = candidates.find((candidate) => fold(candidate.stem) === base);
    const missingShortST = form.endsWith('st') && !/(?:sst|ßt)$/i.test(form)
      && !candidates.some((candidate) => candidate.ending === 'st');
    // «hast» не превращаем в has + t только потому, что ha + st слишком
    // короткое. А у misst/isst/weißt после s/ß нужно именно t.
    if (missingShortST && !baseMatch) continue;
    const sStemMatch = /(?:sst|ßt)$/i.test(form)
      ? candidates.find((candidate) => candidate.ending === 't' && /(?:s|ß)$/i.test(candidate.stem))
      : null;

    let chosen = sStemMatch || baseMatch;
    if (!chosen && tense === 'preterite' && person === 'du') {
      // hattest = hatt + est; test выбираем только если он даёт
      // регулярную основу (machtest = mach + test).
      chosen = candidates.find((candidate) => candidate.ending === 'est')
        || candidates.find((candidate) => candidate.ending === 'st')
        || candidates.find((candidate) => candidate.ending === 't');
    }
    if (!chosen && tense === 'preterite' && ['wir', 'sie/Sie'].includes(person)) {
      // hatt + en предпочтительнее hat + ten; регулярная основа mach +
      // ten уже выбрана выше по совпадению с инфинитивом.
      chosen = candidates.find((candidate) => candidate.ending === 'en');
    }
    if (!chosen && tense === 'preterite' && ['ich', 'er/sie/es'].includes(person)) {
      // hatte = hatt + e; если регулярная основа не совпала, короткое
      // личное окончание не должно съедать -t из основы прошедшего времени.
      chosen = [...candidates].sort((a, b) => a.ending.length - b.ending.length)[0];
    }
    if (!chosen) chosen = candidates[0];
    result.push([form, chosen.ending]);
  }
  return result;
}

function registerVerb(infinitive, paradigm, participle) {
  const rawBase = baseOf(infinitive);
  const base = norm(rawBase);
  const entries = paradigm ? finiteEntries(paradigm, participle) : [];
  const forms = paradigm ? finiteForms(entries, infinitive) : [];
  const known = paradigm ? new Set(entries.map(({ form }) => norm(form))) : null;

  if (rawBase.length >= 3) {
    // Проверенная парадигма важнее общей регулярной модели.
    if (!verbBases.has(base) || (verbBases.get(base) === null && known)) {
      verbBases.set(base, known);
    }
  }
  for (const { form } of entries) finiteFormKeys.add(norm(form));
  // У неправильных глаголов основа меняется (gibt, fährt, nimmt), поэтому
  // окончание ищем прямо в реальной форме: так «gib…» тоже становится заданием.
  for (const [form, ending] of forms) {
    const key = norm(form);
    if (!knownForms.has(key)) knownForms.set(key, ending);
  }
}

for (const entry of VOCAB) {
  if (entry.type === 'noun' || entry.type === 'verb') continue;
  const value = String(entry.de || '').trim().toLowerCase();
  if (value) nonVerbWords.add(norm(value));
}

for (const entry of VOCAB) {
  if (entry.type === 'verb') registerVerb(entry.de, null, null);
}

/**
 * Частые глаголы, которые встречаются во фразах корпуса, но не заведены
 * отдельными карточками. Регулярная модель только дополняет реестр; она не
 * превращает любое слово с окончанием -en в глагол.
 */
const EXTRA_VERBS = [
  'bekommen', 'dauern', 'passieren', 'setzen', 'befinden', 'verordnen',
  'klagen', 'fehlen', 'klingen', 'aussehen', 'zunehmen', 'schwitzen', 'niesen',
  'lernen', 'bedeuten', 'kosten', 'lauten',
];
for (const infinitive of EXTRA_VERBS) registerVerb(infinitive, null, null);

for (const verb of IRREGULAR_VERBS) {
  registerVerb(verb.infinitive, verb, verb.participle);
}

const splitCore = (core, ending, suffix) => {
  if (!ending || !core.toLowerCase().endsWith(ending)) return null;
  const stem = core.slice(0, core.length - ending.length);
  if (!stem) return null;
  return { stem, ending: core.slice(core.length - ending.length), suffix };
};

/** Делит слово на основу, окончание и хвостовую пунктуацию; null — если слово не глагол. */
export function splitVerbEnding(token) {
  const raw = String(token ?? '');
  if (!raw) return null;
  const punctuationMatch = raw.match(TRAILING_PUNCTUATION);
  const suffix = punctuationMatch ? punctuationMatch[0] : '';
  const core = suffix ? raw.slice(0, -suffix.length) : raw;
  if (!core) return null;
  // Заглавная буква в немецком — почти всегда существительное или начало фразы.
  if (/^[A-ZÄÖÜ]/u.test(core)) return null;
  const lower = core.toLowerCase();
  const key = norm(core);
  if (nonVerbWords.has(key)) return null;

  // Неправильный глагол: окончание известно из парадигмы («gib…» + «t»).
  if (knownForms.has(key)) return splitCore(core, knownForms.get(key), suffix);

  for (const ending of ENDINGS) {
    // Нормализация нужна для поиска, но исходный суффикс проверяем отдельно:
    // иначе «heißt» могло бы ошибочно распасться по нормализованному «st».
    if (!lower.endsWith(ending) || !key.endsWith(ending)) continue;
    const base = key.slice(0, -ending.length);
    if (base.length < 3) continue;
    if (POSSESSIVE_BASES.has(base)) continue;
    if (!verbBases.has(base)) continue;
    const known = verbBases.get(base);
    // У неправильного глагола принимаем только реальные формы парадигмы.
    if (known && !known.has(key)) continue;
    const split = splitCore(core, ending, suffix);
    if (split) return split;
  }
  return null;
}

/**
 * Проверяет, является ли слово известной спрягаемой формой. Это не означает,
 * что окончание обязательно отделяется: ist/bin/weiß остаются целыми плитками,
 * но грамматическая подсказка может правильно назвать их глаголом.
 */
export function isFiniteVerbForm(token) {
  const raw = String(token ?? '');
  const punctuationMatch = raw.match(TRAILING_PUNCTUATION);
  const core = punctuationMatch ? raw.slice(0, -punctuationMatch[0].length) : raw;
  if (!core || /^[A-ZÄÖÜ]/u.test(core)) return false;
  const key = norm(core);
  // «bitte» — служебное слово, хотя формально совпадает с ich-формой
  // глагола bitten. Словарная пометка не-глагола имеет приоритет над
  // парадигмой, иначе подсказка называет частицу глаголом.
  if (nonVerbWords.has(key)) return false;
  if (finiteFormKeys.has(key) || knownForms.has(key)) return true;
  return Boolean(splitVerbEnding(core));
}

/** Разбор всех токенов фразы: на месте не-глаголов остаётся null. */
export function analyzeBuildTokens(tokens) {
  return (Array.isArray(tokens) ? tokens : []).map((token) => splitVerbEnding(token));
}

/** Есть ли в наборе хотя бы один глагол с отделённым окончанием. */
export const hasVerbEndings = (splits) => (Array.isArray(splits) ? splits : []).some(Boolean);

/** Слово целиком: основа + вписанное окончание + пунктуация, которая была в токене. */
export function composeBuildWord(split, ending = '') {
  if (!split) return '';
  return `${split.stem}${ending}${split.suffix || ''}`;
}
