/**
 * Валидатор учебного корпуса Deutsch Klinik.
 * Запуск: npm run validate  (или node scripts/validate.mjs)
 *
 * Проверяет:
 *  • словарь: уникальность id и немецких слов (в том числе в сыром корпусе до дедупликации),
 *    корректные артикли/род/мн. число, ссылки на темы/дорожки/уровни, примеры;
 *  • уроки: уникальность id, существование всех слов в BY_ID, непустые заголовки/пояснения;
 *  • диалоги: структура реплик, ровно один верный вариант на ход, отсутствие кириллицы в немецком тексте;
 *  • тексты: валидные ссылки extra в BY_ID, корректные индексы ответов;
 *  • грамматика: генерация вопросов по всем правилам без пустых ответов и дублей вариантов.
 */
import { VOCAB, RAW_VOCAB, BY_ID, TOPICS, TRACKS, LEVELS, LEGACY_ID_MAP, ENTRY_TYPES } from '../js/data/index.js';
import { LESSONS } from '../js/data/lessons.js';
import { DIALOGUES } from '../js/data/dialogues.js';
import { TEXTS } from '../js/data/texts.js';
import { GRAMMAR_RULES } from '../js/data/grammar.js';
import { SATZBAU_FORMS, SATZBAU_MODALS, SATZBAU_OBJECTS, SATZBAU_VERBS, filterCompatibleObjects, getSatzbauObject } from '../js/data/satzbau.js';
import { makeSatzbauQuestion } from '../js/satzbau.js';
import { splitBuildText } from '../js/build.js';
import { norm } from '../js/answer.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const errors = [];
const fail = (msg) => errors.push(msg);
const hasCyrillic = (s) => /[а-яА-ЯёЁ]/.test(String(s || ''));

// 1. Сырой корпус до дедупликации: index.js отбрасывает повторный id с
// console.warn, поэтому до этой проверки потерянная карточка нигде не всплывала.
const rawIds = new Map();
for (const e of RAW_VOCAB) {
  if (rawIds.has(e.id)) {
    fail(`Словарь: повторный id ${e.id} в сыром корпусе («${rawIds.get(e.id)}» и «${e.de}») — карточка будет молча выброшена`);
  } else {
    rawIds.set(e.id, e.de);
  }
}
if (RAW_VOCAB.length !== VOCAB.length) {
  fail(`Словарь: из ${RAW_VOCAB.length} сырых записей в VOCAB попало ${VOCAB.length} — часть карточек потеряна при дедупликации`);
}

// 1б. Словарь после дедупликации
const seenIds = new Set();
const seenDe = new Map();
const byTrack = {};
let withEx = 0;

for (const e of VOCAB) {
  if (!e.id || typeof e.id !== 'string') fail(`Словарь: пустой id у ${JSON.stringify(e)}`);
  if (seenIds.has(e.id)) fail(`Словарь: дубликат id ${e.id}`);
  seenIds.add(e.id);

  if (!e.de || !String(e.de).trim()) fail(`Словарь: пустое de у ${e.id}`);
  if (!e.ru || !String(e.ru).trim() || !hasCyrillic(e.ru)) fail(`Словарь: некорректный перевод ru у ${e.id}: ${e.ru}`);
  if (hasCyrillic(e.de)) fail(`Словарь: кириллица в немецском слове ${e.id}: ${e.de}`);

  const nk = norm(e.de);
  if (seenDe.has(nk)) fail(`Словарь: дубль немецкого слова «${e.de}» (${seenDe.get(nk)} и ${e.id})`);
  else seenDe.set(nk, e.id);

  if (!TRACKS[e.track]) fail(`Словарь: неизвестная дорожка ${e.track} у ${e.id}`);
  if (!LEVELS.includes(e.level)) fail(`Словарь: неизвестный уровень ${e.level} у ${e.id}`);
  if (!TOPICS[e.topic]) fail(`Словарь: неизвестная тема ${e.topic} у ${e.id}`);

  if (e.article) {
    if (!['der', 'die', 'das'].includes(e.article)) fail(`Словарь: неверный артикль ${e.article} у ${e.id}`);
    if (!e.stem) fail(`Словарь: нет stem у существительного ${e.id}`);
    if (e.plural == null || !String(e.plural).trim()) fail(`Словарь: нет plural у существительного ${e.id}`);
  }

  // Тип записи управляет подбором форматов упражнений, поэтому «случайная»
  // строка в этом поле (например, пример фразы) должна ломать CI.
  if (!ENTRY_TYPES.includes(e.type)) {
    fail(`Словарь: недопустимый type «${String(e.type).slice(0, 60)}» у ${e.id}`);
  }
  if (e.tip != null && typeof e.tip !== 'string') fail(`Словарь: tip не строка у ${e.id}`);
  if (typeof e.tip === 'string' && e.tip.length > 30 && /^[A-ZÄÖÜ][^.!?]*\s[^.!?]*[.!?]$/.test(e.tip)) {
    fail(`Словарь: в tip попал пример-предложение у ${e.id}: ${e.tip}`);
  }

  if (e.ex) {
    withEx++;
    if (typeof e.ex !== 'object' || Array.isArray(e.ex)) fail(`Словарь: ex не объект у ${e.id}`);
    const extraExKeys = Object.keys(e.ex).filter((k) => k !== 'de' && k !== 'ru');
    if (extraExKeys.length) fail(`Словарь: лишние ключи в ex у ${e.id}: ${extraExKeys.join(', ')}`);
    if (!e.ex.de || hasCyrillic(e.ex.de)) fail(`Словарь: некорректный ex.de у ${e.id}: ${e.ex.de}`);
    if (!e.ex.ru || !hasCyrillic(e.ex.ru)) fail(`Словарь: некорректный ex.ru у ${e.id}: ${e.ex.ru}`);
  }
  byTrack[e.track] = (byTrack[e.track] || 0) + 1;
}

if (Object.keys(BY_ID).length !== VOCAB.length) {
  fail(`BY_ID (${Object.keys(BY_ID).length}) не совпадает с VOCAB (${VOCAB.length})`);
}

for (const [oldId, targetId] of Object.entries(LEGACY_ID_MAP)) {
  if (!BY_ID[targetId]) fail(`LEGACY_ID_MAP: целевой id ${targetId} (для ${oldId}) отсутствует в BY_ID`);
  if (LEGACY_ID_MAP[targetId]) fail(`LEGACY_ID_MAP: циклическая ссылка ${oldId} -> ${targetId}`);
}

// 2. Уроки
const lessonIds = new Set();
for (const l of LESSONS) {
  if (!l.id || lessonIds.has(l.id)) fail(`Уроки: дубликат или пустой id ${l.id}`);
  lessonIds.add(l.id);
  if (!LEVELS.includes(l.level)) fail(`Уроки: неверный уровень ${l.level} у ${l.id}`);
  if (!l.title || !l.intro || !l.takeaway) fail(`Уроки: неполные поля у ${l.id}`);
  if (!Array.isArray(l.items)) fail(`Уроки: items не массив у ${l.id}`);
  // Письменное объяснение выводится в карточке урока и в блоке над вопросами:
  // пустой или англоязычный текст там выглядел бы поломкой.
  if (l.explain !== undefined) {
    if (!Array.isArray(l.explain) || !l.explain.length) fail(`Уроки: explain должен быть непустым массивом у ${l.id}`);
    else for (const par of l.explain) {
      if (typeof par !== 'string' || par.trim().length < 40) fail(`Уроки: слишком короткое объяснение у ${l.id}`);
      if (!hasCyrillic(par)) fail(`Уроки: объяснение без русского текста у ${l.id}`);
    }
  }
  if (l.takeaway.length > 220) fail(`Уроки: слишком длинный takeaway у ${l.id}`);
  const items = new Set();
  for (const eid of l.items) {
    if (!BY_ID[eid]) fail(`Уроки: битая ссылка ${eid} в уроке ${l.id}`);
    if (items.has(eid)) fail(`Уроки: слово ${eid} повторяется в уроке ${l.id}`);
    items.add(eid);
  }
}

// 3. Диалоги
const dlgIds = new Set();
for (const d of DIALOGUES) {
  if (!d.id || dlgIds.has(d.id)) fail(`Диалоги: дубликат или пустой id ${d.id}`);
  dlgIds.add(d.id);
  if (!Array.isArray(d.lines) || d.lines.length < 2) fail(`Диалоги: мало реплик в ${d.id}`);
  if (!d.lines.some((l) => l.who === 'ich')) fail(`Диалоги: нет реплик игрока в ${d.id}`);
  for (let i = 0; i < d.lines.length; i++) {
    const l = d.lines[i];
    if (!l.who) fail(`Диалоги: нет who в ${d.id}[${i}]`);
    if (l.who === 'ich') {
      if (!Array.isArray(l.choices) || l.choices.length < 2) fail(`Диалоги: мало вариантов в ${d.id}[${i}]`);
      const okCount = (l.choices || []).filter((c) => c.ok).length;
      if (okCount !== 1) fail(`Диалоги: в ${d.id}[${i}] должно быть ровно 1 ok:true, найдено ${okCount}`);
      for (const c of l.choices || []) {
        if (!c.de || hasCyrillic(c.de)) fail(`Диалоги: некорректный вариант de в ${d.id}[${i}]`);
        if (!c.ru || !hasCyrillic(c.ru)) fail(`Диалоги: некорректный вариант ru в ${d.id}[${i}]`);
      }
    } else {
      if (!l.de || hasCyrillic(l.de)) fail(`Диалоги: некорректный de в ${d.id}[${i}]: ${l.de}`);
      if (!l.ru || !hasCyrillic(l.ru)) fail(`Диалоги: некорректный ru в ${d.id}[${i}]: ${l.ru}`);
    }
  }
}

// 4. Тексты
const textIds = new Set();
for (const t of TEXTS) {
  if (!t.id || textIds.has(t.id)) fail(`Тексты: дубликат или пустой id ${t.id}`);
  textIds.add(t.id);
  if (!t.body || hasCyrillic(t.body)) fail(`Тексты: некорректный body в ${t.id}`);
  if (!t.translation || !hasCyrillic(t.translation)) fail(`Тексты: некорректный translation в ${t.id}`);
  const bodyLower = String(t.body).toLowerCase();
  for (const [tok, eid] of Object.entries(t.extra || {})) {
    if (eid && !BY_ID[eid]) fail(`Тексты: битая ссылка extra[${tok}]=${eid} в ${t.id}`);
    // Подсветка ищется по токену в тексте: ключ вне body — мёртвая настройка.
    if (!bodyLower.includes(String(tok).toLowerCase())) {
      fail(`Тексты: ключ extra[${tok}] не встречается в тексте ${t.id}`);
    }
  }
  if (!Array.isArray(t.questions) || !t.questions.length) fail(`Тексты: нет вопросов в ${t.id}`);
  for (let i = 0; i < (t.questions || []).length; i++) {
    const q = t.questions[i];
    if (!Array.isArray(q.options) || q.options.length < 2) fail(`Тексты: мало вариантов в ${t.id}[q${i}]`);
    if (q.entryId !== undefined && !BY_ID[q.entryId]) {
      fail(`Тексты: вопрос ${t.id}[q${i}] ссылается на несуществующую карточку ${q.entryId}`);
    }
    if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) {
      fail(`Тексты: неверный correct=${q.correct} в ${t.id}[q${i}]`);
    }
  }
}

// 5. Грамматика
const ruleIds = new Set();
let genCount = 0;
for (const r of GRAMMAR_RULES) {
  if (!r.id || ruleIds.has(r.id)) fail(`Грамматика: дубликат или пустой id ${r.id}`);
  ruleIds.add(r.id);
  if (!r.title || !r.rule || typeof r.gen !== 'function') fail(`Грамматика: неполное правило ${r.id}`);
  for (let k = 0; k < 25; k++) {
    const q = r.gen();
    genCount++;
    if (!q || !q.prompt || !q.answer) fail(`Грамматика: пустой вопрос в ${r.id}`);
    if (q.options) {
      const uniq = new Set(q.options);
      if (uniq.size !== q.options.length) fail(`Грамматика: дубли вариантов в ${r.id}: ${JSON.stringify(q.options)}`);
      if (!q.options.includes(q.answer)) fail(`Грамматика: ответ «${q.answer}» отсутствует в вариантах ${JSON.stringify(q.options)} (${r.id})`);
    }
  }
}

// 5б. Curated Satzbau: фильтр объектов и все четыре преобразования должны быть
// непротиворечивыми, а не просто не падать во время рендера.
const satzbauObjectIds = new Set();
for (const object of SATZBAU_OBJECTS) {
  if (!object.id || satzbauObjectIds.has(object.id)) fail(`Satzbau: повторный или пустой object id ${object.id}`);
  satzbauObjectIds.add(object.id);
  if (!object.de || !object.negative || !object.ru) fail(`Satzbau: неполный объект ${object.id}`);
  if (!['Akkusativ', 'Dativ'].includes(object.case)) fail(`Satzbau: неизвестный падеж у ${object.id}: ${object.case}`);
}
const satzbauVerbIds = new Set();
let satzbauCount = 0;
for (const verb of SATZBAU_VERBS) {
  if (!verb.id || satzbauVerbIds.has(verb.id)) fail(`Satzbau: повторный или пустой verb id ${verb.id}`);
  satzbauVerbIds.add(verb.id);
  if (!verb.subject?.id || !verb.subject.de || !verb.subject.afterVerb || !verb.finite) {
    fail(`Satzbau: неполные данные подлежащего/глагола ${verb.id}`);
  }
  if (filterCompatibleObjects(verb.id).length !== verb.objectIds.length) {
    fail(`Satzbau: объектный фильтр не совпадает с objectIds у ${verb.id}`);
  }
  for (const objectId of verb.objectIds) {
    const object = getSatzbauObject(objectId);
    if (!object) {
      fail(`Satzbau: битая ссылка ${verb.id} -> ${objectId}`);
      continue;
    }
    for (const form of SATZBAU_FORMS) {
      const question = makeSatzbauQuestion({ verbId: verb.id, objectId, form: form.id });
      satzbauCount++;
      if (!question?.answer || !question.tokens?.length || !question.grammarHint?.rule) {
        fail(`Satzbau: пустой вопрос ${verb.id}/${objectId}/${form.id}`);
        continue;
      }
      const parts = splitBuildText(question.answer);
      const remaining = [...question.tokens];
      for (const word of parts.words) {
        const at = remaining.indexOf(word);
        if (at < 0) fail(`Satzbau: правильная плитка ${word} потерялась в ${question.answer}`);
        else remaining.splice(at, 1);
      }
    }
  }
}
for (const modal of SATZBAU_MODALS) {
  for (const verb of SATZBAU_VERBS) {
    if (!modal.forms[verb.subject.id]) fail(`Satzbau: у ${modal.id} нет формы для ${verb.subject.id}`);
  }
}
for (const object of SATZBAU_OBJECTS) {
  if (!SATZBAU_VERBS.some((verb) => verb.objectIds.includes(object.id))) {
    fail(`Satzbau: объект ${object.id} ни к одному глаголу не привязан`);
  }
}

// 6. Источники корпуса: у w()/p() шестой аргумент — либо строка-тип/подсказка,
// либо объект настроек, и тогда седьмого аргумента быть не должно: helpers.js
// молча игнорирует хвостовую подсказку, и она теряется (так пропали подсказки
// у восьми карточек темы basis).
const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/data');
for (const file of fs.readdirSync(DATA_DIR).filter((f) => /^vocab_.*\.js$/.test(f))) {
  const src = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
  src.split('\n').forEach((line, i) => {
    if (!/^\s*(?:w|p)\(/.test(line)) return;
    if (/\}\s*,\s*'/.test(line)) {
      fail(`Источники: ${file}:${i + 1} — подсказка после объекта настроек игнорируется`);
    }
  });
}

// 7. Примеры: у каждой карточки должен быть немецкий пример с переводом.
// Без него карточка не показывает контекст, а «Сборка фразы» теряет материал.
const withoutExample = VOCAB.filter((e) => !e.ex || !e.ex.de || !e.ex.ru);
for (const e of withoutExample.slice(0, 10)) {
  fail(`Пример: ${e.id} — нет немецкого примера или перевода`);
}
if (withoutExample.length > 10) fail(`Пример: ещё ${withoutExample.length - 10} карточек без примера`);

if (errors.length) {
  console.error(`Валидация не пройдена — ошибок: ${errors.length}`);
  for (const e of errors) console.error('  ✕', e);
  process.exit(1);
}

console.log('Валидация корпуса пройдена (0 ошибок):');
console.log(`  Словарь:    ${VOCAB.length} карточек (${Object.entries(byTrack).map(([k, v]) => `${k}: ${v}`).join(', ')}; с примерами: ${withEx})`);
console.log(`  Уроки:      ${LESSONS.length} (A0: ${LESSONS.filter((l) => l.level === 'A0').length}, A1: ${LESSONS.filter((l) => l.level === 'A1').length}, A2: ${LESSONS.filter((l) => l.level === 'A2').length})`);
console.log(`  Диалоги:    ${DIALOGUES.length} (${DIALOGUES.reduce((s, d) => s + d.lines.length, 0)} реплик)`);
console.log(`  Тексты:     ${TEXTS.length}`);
console.log(`  Грамматика: ${GRAMMAR_RULES.length} правил (${genCount} сгенерированных вопросов проверено)`);
console.log(`  Satzbau:    ${SATZBAU_VERBS.length} глаголов, ${SATZBAU_OBJECTS.length} объектов (${satzbauCount} вопросов проверено)`);
