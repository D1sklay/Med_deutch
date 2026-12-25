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
import { VOCAB } from './data/index.js';
import { IRREGULAR_VERBS } from './data/verb-forms.js';

/** Окончания, которые отделяем: презенс, прошедшее время и Konjunktiv II слабых глаголов. */
const ENDINGS = Object.freeze(['test', 'est', 'ten', 'tet', 'st', 'et', 'en', 'te', 'e', 't', 'n']);

/** Личные окончания по лицам: так у неправильного глагола находится «своя» основа. */
const PERSON_ENDINGS = Object.freeze({
  present: {
    ich: ['e'],
    du: ['st', 'est'],
    // Сначала -et: у основ на -t/-d (bittet, arbeitet) окончание именно -et,
    // иначе «bittet» распадается на «bitte» + «t» и сборка даёт «bitteet».
    'er/sie/es': ['et', 't'],
    wir: ['en', 'n'],
    ihr: ['et', 't'],
    'sie/Sie': ['en', 'n'],
  },
  // В прошедшем времени основа уже содержит -t- (hatt-, wurd-, konnt-),
  // поэтому окончание ищем от короткого к длинному: «hatt» + «e», «hatt» + «en».
  preterite: {
    ich: ['e', 'te', 'ete'],
    du: ['est', 'st', 'test'],
    'er/sie/es': ['e', 'te', 'ete'],
    wir: ['en', 'ten', 'eten'],
    ihr: ['et', 't', 'tet'],
    'sie/Sie': ['en', 'ten', 'eten'],
  },
});

/** Основы, которые чаще бывают артиклем/местоимением, чем глаголом. */
const POSSESSIVE_BASES = new Set(['mein', 'dein', 'kein', 'unser', 'euer', 'ihr']);

/** Пунктуация, которая остаётся за полем окончания: «arbeite,» → «arbeit» + «e» + «,». */
const TRAILING_PUNCTUATION = /[.,;:!?…"'„“»)\]]+$/u;

/** слова, которые в корпусе описаны не как глагол: «bitte», «danke», «seit» и т. п. */
const nonVerbWords = new Set();
/** основа → набор реальных форм неправильного глагола (или null для регулярной модели). */
const verbBases = new Map();
/** реальная форма неправильного глагола → окончание, которое у неё можно отделить. */
const knownForms = new Map();

const baseOf = (infinitive) => {
  const inf = String(infinitive || '').trim().toLowerCase();
  if (inf.length <= 3) return '';
  if (inf.endsWith('en')) return inf.slice(0, -2);
  if (inf.endsWith('n')) return inf.slice(0, -1);
  return '';
};

/** Формы парадигмы, у которых можно отделить личное окончание. */
function finiteForms(paradigm, participle) {
  const result = [];
  const skip = new Set([String(participle || '').trim().toLowerCase()].filter(Boolean));
  for (const tense of ['present', 'preterite']) {
    const byPerson = paradigm?.[tense] || {};
    for (const [person, rawForm] of Object.entries(byPerson)) {
      const form = String(rawForm || '').trim().toLowerCase();
      // Отделяемые приставки (ruft an) не трогаем: их место в предложении особенное.
      if (!form || form.includes(' ') || skip.has(form)) continue;
      for (const ending of PERSON_ENDINGS[tense][person] || []) {
        if (form.endsWith(ending) && form.length - ending.length >= 3) {
          result.push([form, ending]);
          break;
        }
      }
    }
  }
  return result;
}

function registerVerb(infinitive, paradigm, participle) {
  const base = baseOf(infinitive);
  if (base.length < 3) return;
  const forms = paradigm ? finiteForms(paradigm, participle) : [];
  const known = forms.length ? new Set(forms.map(([form]) => form)) : null;
  // Проверенная парадигма неправильного глагола важнее общей модели.
  if (!verbBases.has(base) || (verbBases.get(base) === null && known)) {
    verbBases.set(base, known);
  }
  // У неправильных глаголов основа меняется (gibt, fährt, nimmt), поэтому
  // окончание ищем прямо в реальной форме: так «gib…» тоже становится заданием.
  for (const [form, ending] of forms) {
    if (!knownForms.has(form)) knownForms.set(form, ending);
  }
}

for (const entry of VOCAB) {
  if (entry.type === 'noun' || entry.type === 'verb') continue;
  const value = String(entry.de || '').trim().toLowerCase();
  if (value) nonVerbWords.add(value);
}

for (const entry of VOCAB) {
  if (entry.type === 'verb') registerVerb(entry.de, null, null);
}

/**
 * Частые глаголы, которые встречаются во фразах корпуса, но не заведены
 * отдельными карточками («dauert», «bekommt», «fehlt Ihnen?»). Без них эти
 * глаголы оставались бы в полной форме и задание терялось.
 */
const EXTRA_VERBS = [
  'bekommen', 'dauern', 'passieren', 'setzen', 'befinden', 'verordnen',
  'klagen', 'fehlen', 'klingen', 'aussehen', 'zunehmen', 'schwitzen', 'niesen',
];
for (const infinitive of EXTRA_VERBS) registerVerb(infinitive, null, null);

for (const verb of IRREGULAR_VERBS) {
  registerVerb(verb.infinitive, verb, verb.participle);
}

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
  if (nonVerbWords.has(lower)) return null;

  // Неправильный глагол: окончание известно из парадигмы («gib…» + «t»).
  if (knownForms.has(lower)) {
    const ending = knownForms.get(lower);
    return {
      stem: core.slice(0, core.length - ending.length),
      ending: core.slice(core.length - ending.length),
      suffix,
    };
  }

  for (const ending of ENDINGS) {
    if (!lower.endsWith(ending)) continue;
    const base = lower.slice(0, lower.length - ending.length);
    if (base.length < 3) continue;
    if (POSSESSIVE_BASES.has(base)) continue;
    if (!verbBases.has(base)) continue;
    const known = verbBases.get(base);
    // У неправильного глагола принимаем только реальные формы парадигмы.
    if (known && !known.has(lower)) continue;
    return {
      stem: core.slice(0, base.length),
      ending: core.slice(base.length),
      suffix,
    };
  }
  return null;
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
