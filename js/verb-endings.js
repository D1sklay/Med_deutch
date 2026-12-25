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
 *    глаголов дополнительно сверяем слово с реальными формами парадигмы;
 *  • притяжательные основы (mein, dein, kein …) исключаем: «meinen» — это
 *    форма артикля, а не глагол.
 */
import { VOCAB } from './data/index.js';
import { IRREGULAR_VERBS } from './data/verb-forms.js';

/** Окончания, которые отделяем: презенс, прошедшее время и Konjunktiv II слабых глаголов. */
const ENDINGS = Object.freeze(['test', 'est', 'ten', 'tet', 'st', 'et', 'en', 'te', 'e', 't', 'n']);

/** Основы, которые чаще бывают артиклем/местоимением, чем глаголом. */
const POSSESSIVE_BASES = new Set(['mein', 'dein', 'kein', 'unser', 'euer', 'ihr']);

/** Пунктуация, которая остаётся за полем окончания: «arbeite,» → «arbeit» + «e» + «,». */
const TRAILING_PUNCTUATION = /[.,;:!?…"'„“»)\]]+$/u;

/** слова, которые в корпусе описаны не как глагол: «bitte», «danke», «seit» и т. п. */
const nonVerbWords = new Set();
/** основа → набор реальных форм неправильного глагола (или null для регулярной модели). */
const verbBases = new Map();

const baseOf = (infinitive) => {
  const inf = String(infinitive || '').trim().toLowerCase();
  if (inf.length <= 3) return '';
  if (inf.endsWith('en')) return inf.slice(0, -2);
  if (inf.endsWith('n')) return inf.slice(0, -1);
  return '';
};

function registerVerb(infinitive, forms) {
  const base = baseOf(infinitive);
  if (base.length < 3) return;
  const knownForms = forms
    ? new Set(forms.filter(Boolean).map((form) => String(form).toLowerCase()))
    : null;
  // Проверенная парадигма неправильного глагола важнее общей модели.
  if (!verbBases.has(base) || (verbBases.get(base) === null && knownForms)) {
    verbBases.set(base, knownForms);
  }
}

for (const entry of VOCAB) {
  if (entry.type === 'verb') continue;
  if (entry.type === 'noun') continue;
  const value = String(entry.de || '').trim().toLowerCase();
  if (value) nonVerbWords.add(value);
}

for (const entry of VOCAB) {
  if (entry.type === 'verb') registerVerb(entry.de, null);
}

for (const verb of IRREGULAR_VERBS) {
  registerVerb(verb.infinitive, [
    ...Object.values(verb.present || {}),
    ...Object.values(verb.preterite || {}),
  ]);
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

  for (const ending of ENDINGS) {
    if (!lower.endsWith(ending)) continue;
    const base = lower.slice(0, lower.length - ending.length);
    if (base.length < 3) continue;
    if (POSSESSIVE_BASES.has(base)) continue;
    if (!verbBases.has(base)) continue;
    const knownForms = verbBases.get(base);
    if (knownForms && !knownForms.has(lower)) continue;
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
