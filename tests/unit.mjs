/**
 * Модульные тесты (Node.js, без браузера) для ядра Deutsch Klinik:
 * answer.js, srs.js, store.js, audio.js, exercises.js, plural.js, grammar.js, data/index.js.
 * Запуск: node tests/unit.mjs
 */
import assert from 'node:assert/strict';

// Минимальные моки браузерного окружения для модулей, читающих localStorage / window
const mem = new Map();
let failSave = false;
const localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    if (failSave) throw new Error('QuotaExceededError');
    mem.set(k, String(v));
  },
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};
const winEvents = [];
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
};
globalThis.localStorage = localStorage;
globalThis.window = {
  localStorage,
  navigator: {},
  speechSynthesis: { getVoices: () => [], cancel() {}, speak() {}, addEventListener() {}, removeEventListener() {} },
  dispatchEvent: (ev) => { winEvents.push(ev); return true; },
};
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };

const { norm, levenshtein, checkAnswer, expectedVariants, shuffleDifferent, setKnownWords } = await import('../js/answer.js');
const { newCardState, reviewCard, isDue, isNewCard, isAnchored, cardStatus, summarize } = await import('../js/srs.js');
const store = await import('../js/store.js');
const common = await import('../js/ui/common.js');
const audio = await import('../js/audio.js');
const { buildQuestions, selectPrioritizedEntries, makeBuild, makeDictation, makeNumberDrill, makeNumberQuestion, makePluralTyping, canAskPlural, grammarHintFor, makeChoice, makeTyping } = await import('../js/exercises.js');
const { pluralHintFor, checkPluralAnswer, detectUmlautShift } = await import('../js/plural.js');
const { articleHintFor } = await import('../js/articleHint.js');
const { getVerbForms, getVerbTranslation, findVerbFormsInText, IRREGULAR_VERBS } = await import('../js/data/verb-forms.js');
const { answerTextHTML } = await import('../js/verb-forms.js');
const { splitVerbEnding, analyzeBuildTokens, composeBuildWord, hasVerbEndings, isFiniteVerbForm } = await import('../js/verb-endings.js');
const { THEMES, resolveTheme, nextThemeId, DEFAULT_THEME } = await import('../js/ui/themes.js');
const { NAV_IDS, DEFAULT_BOTTOM, DEFAULT_QUICK } = await import('../js/ui/nav-model.js');
const { VOCAB, RAW_VOCAB, BY_ID, filterEntries, getEntry } = await import('../js/data/index.js');
const { parseWordList, TERM_SEPARATORS, CARD_SEPARATORS, splitArticle } = await import('../js/word-import.js');
const { GRAMMAR_RULES } = await import('../js/data/grammar.js');
const { DIALOGUES } = await import('../js/data/dialogues.js');
const { LEGACY_ID_MAP } = await import('../js/data/helpers.js');
const { restoreQuestions, sanitizeQuestion, sanitizeSession } = await import('../js/session.js');
const { sanitizeBuildSelection, composeBuildSelection, evaluateBuild, splitBuildText } = await import('../js/build.js');
const { makeSatzbauQuestion, makeSatzbauQuestions } = await import('../js/satzbau.js');
const { SATZBAU_OBJECTS, SATZBAU_VERBS, filterCompatibleObjects } = await import('../js/data/satzbau.js');
const { buildSentenceRound, SENTENCE_LEVELS } = await import('../js/modes/sentences.js');
const { buildTenseRound, GERMAN_TENSES } = await import('../js/modes/tenses.js');
const { strictSentenceKey, strictSentenceIssues } = await import('../js/modes/drill.js');


setKnownWords(VOCAB);

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('  ✓', name);
};

test('режим времён требует ручного ввода и строго проверяет формы предложения', () => {
  const round = buildTenseRound('all', 'mixed');
  assert.equal(round.length, 32);
  assert.ok(round.every((q) => q.kind === 'type' && q.strictAnswer === true));
  assert.ok(round.every((q) => !q.tokens), 'в режиме времён остались плитки');
  const distribution = Object.fromEntries(Object.keys(GERMAN_TENSES).map((id) => [id, round.filter((q) => q.ruleId === `tense-${id}`).length]));
  assert.deepEqual(Object.values(distribution), [8, 8, 8, 8]);
  const perfekt = buildTenseRound('alltag', 'perfekt')[0];
  assert.match(perfekt.answer, /\b(habe|hast|hat|haben|habt|bin|bist|ist|sind|seid)\b/);
  assert.equal(strictSentenceKey('ICH HABE DEUTSCH GELERNT.'), strictSentenceKey('Ich habe Deutsch gelernt'));
  assert.notEqual(strictSentenceKey('Ich habe Deutsch gelernt'), strictSentenceKey('Ich hat Deutsch gelernt'));
  assert.notEqual(strictSentenceKey('Ich habe Deutsch gelernt'), strictSentenceKey('Ich habe Deutsch lernen'));
  assert.notEqual(strictSentenceKey('Ich habe Deutsch gelernt'), strictSentenceKey('Ich habe gelernt Deutsch'));
  assert.deepEqual(strictSentenceIssues('Ich hat Deutsch gelernt', 'Ich habe Deutsch gelernt'), [
    { position: 2, actual: 'hat', expected: 'habe' },
  ]);
  const sanitized = sanitizeQuestion({ kind: 'type', strictAnswer: true, answer: 'Ich habe gelernt.' });
  assert.equal(sanitized.strictAnswer, true, 'строгий режим не переживает сериализацию');
  const session = sanitizeSession({
    kind: 'drill', mode: 'tenses', questions: [{ kind: 'type', strictAnswer: true, answer: 'Ich habe gelernt.' }],
    typedDraft: 'Ich ha',
  });
  assert.equal(session.typedDraft, 'Ich ha', 'черновик не переживает сериализацию сессии');
  // Снимки ответов и позиция просмотра: по ним после возврата рисуются кубики
  // с результатом и открывается разбор прошлых заданий.
  const withAnswers = sanitizeSession({
    kind: 'drill', mode: 'quiz',
    questions: [
      { kind: 'type', answer: 'Haus', questionId: 'q1' },
      { kind: 'build', prompt: 'Соберите', answer: 'Ich komme', tokens: ['Ich', 'komme'], questionId: 'q2' },
    ],
    idx: 2,
    answers: {
      q1: { typed: 'Haus', ok: true },
      q2: { typed: 'Ich komme', ok: false, usedIdx: [0, 1], endings: ['', 'e'] },
    },
    reviewIdx: 1,
  });
  assert.deepEqual(withAnswers.answers.q1, { typed: 'Haus', ok: true, usedIdx: [], endings: [] });
  assert.deepEqual(withAnswers.answers.q2, { typed: 'Ich komme', ok: false, usedIdx: [0, 1], endings: ['', 'e'] });
  assert.equal(withAnswers.reviewIdx, 1, 'позиция просмотра не сохранилась');
  const noAnswers = sanitizeSession({
    kind: 'drill', mode: 'quiz', questions: [{ kind: 'type', answer: 'Haus', questionId: 'q1' }], idx: 1,
  });
  assert.deepEqual(noAnswers.answers, {}, 'пустые снимки должны быть объектом');
  assert.equal(noAnswers.reviewIdx, -1, 'по умолчанию просмотр выключен');
  const dirtyAnswers = sanitizeSession({
    kind: 'drill', mode: 'quiz', questions: [{ kind: 'type', answer: 'Haus', questionId: 'q1' }],
    // Вычисляемый ключ создаёт обычное свойство «__proto__» — его должен отсеять safeId.
    answers: { ['__proto__']: { typed: 'x', ok: true }, q1: { typed: 'Haus', ok: true, usedIdx: [-5, 3, 'a'], endings: 5 } },
    reviewIdx: 99,
  });
  assert.deepEqual(Object.keys(dirtyAnswers.answers), ['q1'], 'мусорные ключи попали в снимки');
  assert.deepEqual(dirtyAnswers.answers.q1.usedIdx, [3], 'мусорные индексы плиток не отфильтрованы');
  assert.deepEqual(dirtyAnswers.answers.q1.endings, [], 'не-массив окончаний должен стать пустым');
  assert.equal(dirtyAnswers.reviewIdx, -1, 'позиция просмотра вне диапазона должна сбрасываться');

});

console.log('1. answer.js — нормализация, опечатки и защита от ложных совпадений');
test('ß ↔ ss, умлауты ae/oe/ue ↔ ä/ö/ü, ё ↔ е', () => {
  assert.equal(norm('Straße'), 'strasse');
  assert.equal(checkAnswer('Grosse', 'groß / Grosse').ok, true);
  assert.equal(checkAnswer('die Strasse', 'die Straße').ok, true);
  assert.equal(checkAnswer('die Strase', 'die Straße').ok, true);
  assert.equal(checkAnswer('ärzte', 'Ärzte').ok, true);
  assert.equal(checkAnswer('aerzte', 'Ärzte', { strict: true }).ok, true);
  assert.equal(checkAnswer('Arzte', 'Ärzte', { strict: true }).ok, false);
  assert.equal(checkAnswer('еще', 'ещё').ok, true);
});
test('варианты через / и скобки', () => {
  assert.ok(expectedVariants('врач / доктор').includes('врач'));
  assert.ok(expectedVariants('врач / доктор').includes('доктор'));
  assert.equal(checkAnswer('das', 'der / das').ok, true);
  assert.equal(checkAnswer('таблетка', 'таблетка (пилюля)').ok, true);
});
test('допуск реальных опечаток по длине слова', () => {
  assert.equal(checkAnswer('Arx', 'Arm').ok, false);                  // ≤4 буквы → строго точное совпадение
  assert.equal(checkAnswer('Arst', 'Arzt').ok, false);               // 4 буквы → строго
  assert.equal(checkAnswer('Zimer', 'Zimmer').ok, true);             // 6 букв, пропуск удвоенной m
  assert.equal(checkAnswer('Kapsle', 'Kapsel').ok, true);            // 6 букв, перестановка соседних el/le
  assert.equal(checkAnswer('Krankenhauz', 'Krankenhaus').ok, true);  // 11 букв → 1 опечатка
  assert.equal(checkAnswer('больниа', 'больница').ok, true);         // 8 букв → 1 пропуск
  assert.equal(checkAnswer('Haus', 'Haus', { strict: true }).ok, true);
  assert.equal(checkAnswer('Hauz', 'Haus', { strict: true }).ok, false);
  assert.equal(levenshtein(norm('Straße'), norm('Strasse')), 0);
});
test('реальные разные слова не принимаются за опечатки', () => {
  // Короткие слова (≤4) и разные слова из 5+ букв (DE и RU)
  for (const [typed, expected] of [
    ['Hus', 'Haus'], ['kein', 'Nein'], ['sein', 'Nein'], ['Darm', 'Arm'],
    ['bitten', 'Bitte'], ['danken', 'Danke'], ['Nacht', 'nicht'], ['wann', 'dann'],
    ['оknо', 'окно'], ['соль', 'боль'], ['боль', 'соль'], ['пить', 'пять'], ['семья', 'семь'],
    ['десять', 'девять'], ['двадцать', 'двенадцать'], ['стул', 'стол'], ['говорить', 'готовить'],
    ['показывать', 'заказывать'],
  ]) {
    assert.equal(checkAnswer(typed, expected).ok, false, `ложное совпадение: "${typed}" принято за "${expected}"`);
  }
});

test('setKnownWords пересобирает наборы: удалённое слово снова не «своё»', () => {
  const custom = { id: 'c1', de: 'die Nierenschale', ru: 'почечная тарелка', stem: 'Nierenschale', plural: 'Nierenschalen', type: 'noun' };
  setKnownWords([custom]);
  assert.equal(checkAnswer('Nierenschale', 'Nierenschalen').ok, false, 'реальное слово принято за опечатку');
  // После импорта/сброса/удаления карточки набор должен пересобраться, а не дополняться.
  setKnownWords([]);
  assert.equal(checkAnswer('Nierenschale', 'Nierenschalen').ok, true, 'слово осталось в наборе после пересборки');
  setKnownWords(VOCAB);
  assert.equal(checkAnswer('die Ärzte', 'die Ärzte').ok, true);
});

console.log('2. srs.js — SM-2, валидация оценок и детерминированный rng');
test('new не попадает в isDue, но попадает в isNewCard и summarize.fresh', () => {
  const now = 1_700_000_000_000;
  const n = newCardState(now);
  assert.equal(isDue(n, now), false);
  assert.equal(isNewCard(n), true);
  assert.equal(cardStatus(n, now), 'new');
  const sum = summarize({ a: n }, [{ id: 'a' }], now);
  assert.deepEqual({ due: sum.due, fresh: sum.fresh, anchored: sum.anchored }, { due: 0, fresh: 1, anchored: 0 });
});
test('SM-2 при ease=1.3 и interval=1 не застревает на 1', () => {
  const now = 1_700_000_000_000;
  let st = { ...newCardState(now), state: 'review', ease: 1.3, interval: 1 };
  for (let i = 0; i < 6; i++) {
    const nextGood = reviewCard(st, 'good', now);
    assert.ok(nextGood.state.interval >= 2, `good stuck at ${nextGood.state.interval}`);
    st = nextGood.state;
  }
  const nextHard = reviewCard({ ...newCardState(now), state: 'review', ease: 1.3, interval: 1 }, 'hard', now);
  assert.ok(nextHard.state.interval >= 2);
});
test('new + hard переводит в learning, relearning + again даёт 1 мин, неизвестная оценка бросает TypeError', () => {
  const now = 1_700_000_000_000;
  const r1 = reviewCard(newCardState(now), 'hard', now);
  assert.equal(r1.state.state, 'learning');
  const r2 = reviewCard({ ...newCardState(now), state: 'relearning' }, 'again', now);
  assert.equal(r2.label, '1 мин');
  assert.equal(r2.state.state, 'relearning');
  const r3 = reviewCard({ ...newCardState(now), state: 'review', interval: 21 }, 'good', now);
  assert.equal(isAnchored(r3.state), true);
  assert.throws(() => reviewCard(newCardState(now), 'invalid', now), TypeError);
});
test('инъекция rng делает превью и применённый интервал идентичными', () => {
  const now = 1_700_000_000_000;
  const st = { ...newCardState(now), state: 'review', interval: 10, ease: 2.5 };
  const p1 = reviewCard(st, 'good', now, () => 0.37);
  const p2 = reviewCard(st, 'good', now, () => 0.37);
  assert.equal(p1.state.interval, p2.state.interval);
  assert.equal(p1.label, p2.label);
});

console.log('3. store.js — санитизация, бэкап, миграция id, dk:save-error');
test('importData отвергает мусор и очищает повреждённые поля и id своих карточек', () => {
  assert.throws(() => store.importData('{not json'));
  assert.throws(() => store.importData('[]'));
  const res = store.importData(JSON.stringify({
    srs: { x1: { state: 'invalid', ease: 999, interval: -5, due: -100 }, '': {}, __proto__: {} },
    mistakes: { m1: { count: -3, modes: ['quiz', 'quiz', 123] } },
    custom: [
      { id: 'bad"id onclick="x', de: 'der Testwort', ru: 'тест', article: 'das', track: 'bad', level: 'Z9', topic: 'bad' },
      { de: '' },
    ],
    settings: { rate: 99, newPerSession: 500, reviewPerSession: 0, theme: 'nope', sentenceTrack: 'klinik' },
  }));
  const st = store.getState();
  assert.equal(st.srs.x1.state, 'new');
  assert.equal(st.srs.x1.ease, 3.0);
  assert.equal(st.srs.x1.interval, 0);
  assert.equal(st.mistakes.m1.count, 1);
  assert.deepEqual(st.mistakes.m1.modes, ['quiz']);
  assert.equal(st.custom.length, 1);
  assert.match(st.custom[0].id, /^[a-zA-Z0-9_:-]+$/);
  assert.equal(st.custom[0].de, 'das Testwort');
  assert.equal(st.custom[0].stem, 'Testwort');
  assert.equal(st.custom[0].track, 'klinik');
  assert.equal(st.custom[0].level, 'A1');
  assert.equal(st.settings.rate, 1.25);
  assert.equal(st.settings.newPerSession, 60);
  assert.equal(st.settings.reviewPerSession, 1);
  assert.equal(st.settings.theme, 'night');
  assert.equal(st.settings.sentenceTrack, 'klinik', 'направление тренировки не сохраняется при импорте');
  assert.ok(res && typeof res === 'object');
});
test('журнал грамматики: хранит вопрос, не дублирует, чистится верным ответом и санитизируется', () => {
  store.resetAll();
  const q = (prompt) => ({
    prompt, options: ['bin', 'bist'], answer: 'bin', explanation: 'ich bin', speak: 'ich bin', ruleId: 'g_sein', ruleTitle: 'Глагол sein', secret: 'x',
  });
  store.addGrammarMistake('g_sein', 'Глагол sein', q('Вставьте форму «sein»: ich ___'));
  let rec = store.getGrammarMistakes().g_sein;
  assert.equal(rec.count, 1);
  assert.equal(rec.items[0].prompt, 'Вставьте форму «sein»: ich ___');
  assert.equal(rec.items[0].secret, undefined);
  assert.equal(rec.title, 'Глагол sein');
  // промах по грамматике не попадает в очередь слов
  assert.equal(Object.keys(store.getState().mistakes).length, 0);

  for (let i = 0; i < 7; i++) store.addGrammarMistake('g_sein', 'Глагол sein', q(`вопрос ${i}`));
  rec = store.getGrammarMistakes().g_sein;
  assert.equal(rec.count, 8);
  assert.equal(rec.items.length, 5);
  // повторный промах по тому же вопросу поднимает его наверх, но не дублирует
  store.addGrammarMistake('g_sein', 'Глагол sein', q('вопрос 5'));
  rec = store.getGrammarMistakes().g_sein;
  assert.equal(rec.items.filter((x) => x.prompt === 'вопрос 5').length, 1);
  assert.equal(rec.items[0].prompt, 'вопрос 5');

  // Тип задания переживает сохранение в журнале: иначе повтор из журнала
  // рисовал «choice без вариантов» и поля ввода не было вовсе.
  store.addGrammarMistake('g_plural', 'Множественное число', {
    kind: 'plural', lang: 'de', prompt: 'Напишите множественное число: der Chef',
    sub: 'начальник', answer: 'die Chefs', explanation: 'der Chef → die Chefs', entryId: 'basis__der_chef',
  });
  assert.equal(store.getGrammarMistakes().g_plural.items[0].kind, 'plural');
  store.clearGrammarMistake('g_plural');

  // верный ответ на посторонний вопрос правила ничего не списывает
  const before = JSON.stringify(store.getGrammarMistakes().g_sein);
  store.clearGrammarMistake('g_sein', 'совсем другой вопрос');
  assert.equal(JSON.stringify(store.getGrammarMistakes().g_sein), before);

  // верный ответ убирает ровно этот вопрос; без prompt — правило целиком
  store.clearGrammarMistake('g_sein', 'вопрос 5');
  rec = store.getGrammarMistakes().g_sein;
  assert.equal(rec.items.some((x) => x.prompt === 'вопрос 5'), false);
  store.clearGrammarMistake('g_sein');
  assert.equal(store.getGrammarMistakes().g_sein, undefined);

  // мусорные id и формы игнорируются
  store.addGrammarMistake('__proto__', 'x', q('p'));
  store.addGrammarMistake('', 'x', q('p'));
  store.addGrammarMistake('g_article', 'x', { prompt: '   ' });
  assert.equal(Object.keys(store.getGrammarMistakes()).length, 0);
  assert.equal(Object.prototype.prompt, undefined);
  store.resetAll();
});
test('импорт чистит повреждённый журнал грамматики', () => {
  const res = store.importData(JSON.stringify({
    srs: {},
    grammarMistakes: {
      g_sein: { count: -5, last: 'x', title: 42, items: [{ prompt: '  ich ___  ', options: ['bin', 7, 'bist'], answer: 'bin' }, { prompt: '' }, 'мусор'] },
      g_haben: 'не объект',
      '': { count: 2 },
    },
  }));
  const j = res.grammarMistakes;
  assert.deepEqual(Object.keys(j), ['g_sein']);
  assert.equal(j.g_sein.count, 1);
  assert.equal(j.g_sein.last, 0);
  assert.equal(j.g_sein.title, '');
  assert.equal(j.g_sein.items.length, 1);
  assert.equal(j.g_sein.items[0].prompt, 'ich ___');
  assert.deepEqual(j.g_sein.items[0].options, ['bin', 'bist']);
  store.resetAll();
});
test('importData отклоняет большой файл и файл от новой версии, не трогая прогресс', () => {
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  const before = JSON.stringify(store.getState());
  assert.throws(() => store.importData(''), /Пустой файл/);
  assert.throws(() => store.importData(null), /Пустой файл/);
  const huge = JSON.stringify({ srs: {}, pad: 'x'.repeat(store.MAX_IMPORT_BYTES + 16) });
  assert.throws(() => store.importData(huge), /слишком большой/);
  assert.throws(() => store.importData(JSON.stringify({ version: 99, srs: {} })), /версии 99/);
  const many = { srs: Object.fromEntries(Array.from({ length: 20001 }, (_, i) => [`id${i}`, {}])) };
  assert.throws(() => store.importData(JSON.stringify(many)), /больше предела/);
  const tooManyCards = { srs: {}, custom: Array.from({ length: 4001 }, () => ({ de: 'das Wort', ru: 'слово' })) };
  assert.throws(() => store.importData(JSON.stringify(tooManyCards)), /своих карточек/);
  // отклонённый файл не изменил ни прогресс, ни бэкап
  assert.equal(JSON.stringify(store.getState()), before, 'отклонённый импорт изменил состояние');
  // старые файлы и файлы без версии по-прежнему принимаются
  assert.ok(store.importData(JSON.stringify({ srs: {} })));
  assert.ok(store.importData(JSON.stringify({ version: 1, srs: {} })));
  assert.equal(store.getState().version, 1, 'версия состояния должна остаться текущей');
  store.resetAll();
});
test('getStreak сбрасывается при пропуске дня и сохраняется сегодня/вчера', () => {
  const now = new Date(2026, 11, 24, 12, 0, 0);
  assert.equal(store.getStreak({ lastDay: '2026-12-24', streak: 4 }, now), 4);
  assert.equal(store.getStreak({ lastDay: '2026-12-23', streak: 4 }, now), 4);
  assert.equal(store.getStreak({ lastDay: '2026-12-21', streak: 4 }, now), 0);
});
test('ttsEngine сохраняется и неверный source при импорте откатывается к auto', () => {
  store.resetAll();
  assert.equal(store.getSettings().ttsEngine, 'auto');
  store.setSetting('ttsEngine', 'online');
  assert.equal(store.getSettings().ttsEngine, 'online');
  store.importData(JSON.stringify({ srs: {}, settings: { ttsEngine: 'wrong-engine' } }));
  assert.equal(store.getSettings().ttsEngine, 'auto');
  store.resetAll();
});
test('addCustomCard срезает лишний ведущий артикль, enrollCard сохраняет review', () => {
  store.resetAll();
  const c1 = store.addCustomCard({ de: 'der Mann', ru: 'мужчина', article: 'die' });
  const c2 = store.addCustomCard({ de: 'das Wort', ru: 'слово 2', article: 'das' });
  assert.notEqual(c1.id, c2.id);
  const added = store.getState().custom.find((e) => e.id === c1.id);
  assert.equal(added.de, 'die Mann');
  assert.equal(added.stem, 'Mann');
  const rNew = store.enrollCard('basis__hallo');
  assert.equal(rNew.status, 'enrolled');
  const futureDue = Date.now() + 14 * 86400000;
  store.getState().srs['basis__hallo'] = { state: 'review', step: 0, interval: 14, ease: 2.5, due: futureDue, reps: 3, lapses: 0, last: Date.now() };
  const rSch = store.enrollCard('basis__hallo');
  assert.equal(rSch.status, 'scheduled');
  assert.equal(store.getCardState('basis__hallo').interval, 14);
});
test('сырой корпус не теряет карточки при дедупликации', () => {
  // index.js отбрасывает повторный id с console.warn: без этой проверки
  // случайно совпавший id уносил бы карточку из корпуса молча.
  assert.equal(RAW_VOCAB.length, VOCAB.length, `в сыром корпусе ${RAW_VOCAB.length}, в VOCAB ${VOCAB.length}`);
  const ids = new Set();
  const words = new Map();
  for (const e of RAW_VOCAB) {
    assert.ok(!ids.has(e.id), `повторный id ${e.id} («${e.de}»)`);
    ids.add(e.id);
    const nk = norm(e.de);
    assert.ok(!words.has(nk), `повторное немецкое слово «${e.de}» (${words.get(nk)} и ${e.id})`);
    words.set(nk, e.id);
  }
});
test('миграция старых id дублей из main сохраняет прогресс в srs и mistakes', () => {
  store.resetAll();
  const migrated = store.importData(JSON.stringify({
    srs: {
      'alltag_apotheke__die_tablette': { state: 'review', step: 0, interval: 15, ease: 2.5, due: Date.now() + 10000, reps: 4, lapses: 0, last: Date.now() },
    },
    mistakes: {
      'klinik_station__die_zimmer': { count: 3, last: Date.now(), modes: ['quiz'] },
    },
  }));
  assert.equal(migrated.srs['klinik_medikamente__die_tablette']?.interval, 15);
  assert.equal(migrated.srs['alltag_apotheke__die_tablette'], undefined);
  assert.equal(migrated.mistakes['alltag_wohnen__das_zimmer']?.count, 3);
  assert.equal(getEntry('alltag_apotheke__die_tablette')?.id, 'klinik_medikamente__die_tablette');
  // Все 19 карт миграции указывают на реально существующие id в корпусе
  for (const targetId of Object.values(LEGACY_ID_MAP)) {
    assert.ok(BY_ID[targetId], `битая цель миграции: ${targetId}`);
  }
});
test('бэкап перед importData и восстановление при битом localStorage', () => {
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  store.importData(JSON.stringify({ srs: { 'basis__hallo': { state: 'learning', step: 1, interval: 0, ease: 2.5, due: Date.now(), reps: 1, lapses: 0, last: Date.now() } } }));
  assert.ok(mem.has('deutsch_klinik_state_v1_backup'), 'не создан бэкап перед импортом');
  // Имитируем повреждение основного ключа в localStorage
  mem.set('deutsch_klinik_state_v1', '{broken json!!!');
  const recovered = store.load();
  assert.equal(recovered.mistakes['basis__hallo']?.count, 1, 'прогресс не восстановился из резервной копии');
});
test('ротация бэкапов: если свежая копия битая, восстановление берёт предыдущую', () => {
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  store.importData(store.exportData());            // снимок A → свежий бэкап
  store.addMistake('basis__danke', 'quiz');        // состояние B = A + danke
  store.importData(store.exportData());            // снимок B → свежий, A → предыдущий
  assert.ok(mem.has('deutsch_klinik_state_v1_backup_prev'), 'нет второй резервной копии');
  mem.set('deutsch_klinik_state_v1', '{broken json');
  mem.set('deutsch_klinik_state_v1_backup', 'тоже битый');
  const rec = store.load();
  assert.equal(rec.mistakes['basis__hallo']?.count, 1, 'не восстановилось из предыдущей копии');
  assert.equal(rec.mistakes['basis__danke'], undefined, 'взята не та копия');
  assert.ok(store.readBackup(), 'readBackup ничего не находит');
  store.resetAll();
});
test('сброс прогресса оставляет снимок в резервной копии', () => {
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  store.resetAll();
  assert.equal(Object.keys(store.getState().mistakes).length, 0, 'сброс не очистил прогресс');
  const bak = store.readBackup();
  assert.ok(bak, 'снимок перед сбросом не создан');
  assert.equal(bak.state.mistakes['basis__hallo']?.count, 1, 'снимок не содержит прежний прогресс');
  store.resetAll();
});
test('ошибка записи localStorage выставляет lastSaveError и событие dk:save-error', () => {
  winEvents.length = 0;
  failSave = true;
  try {
    assert.equal(store.setSetting('beep', false), false);
    assert.ok(store.getLastSaveError(), 'lastSaveError не установлен');
    assert.ok(winEvents.some((e) => e.type === 'dk:save-error'), 'событие dk:save-error не отправлено');
  } finally {
    failSave = false;
    store.resetAll();
  }
});

console.log('4. audio.js — compareSpoken, germanVoices и ttsAvailable');
test('compareSpoken учитывает порядок слов и лишние слова-паразиты', () => {
  assert.equal(audio.compareSpoken('Ich gehe nach Haus', 'Ich gehe nach Haus').score, 100);
  assert.ok(audio.compareSpoken('Ich gehe nach Haus', 'Haus nach gehe Ich').score < 50);
  assert.equal(audio.compareSpoken('Ich gehe nach Haus', 'Ich gehe dann nach Haus').score, 100);
});
test('germanVoices и ttsAvailable проверяют наличие немецкого голоса', () => {
  // Пустой список (асинхронная загрузка) → льгота true
  window.speechSynthesis.getVoices = () => [];
  assert.equal(audio.ttsAvailable(), true);
  // Только английский голос → false
  window.speechSynthesis.getVoices = () => [{ name: 'EN', lang: 'en-US', localService: true }];
  assert.equal(audio.ttsAvailable(), false);
  // Есть немецкие de, de-DE, de-AT → true и сортировка de-DE первой
  window.speechSynthesis.getVoices = () => [
    { name: 'Plain', lang: 'de', localService: true },
    { name: 'DE', lang: 'de-DE', localService: true },
    { name: 'AT', lang: 'de-AT', localService: true },
    { name: 'EN', lang: 'en-US', localService: true },
  ];
  assert.equal(audio.ttsAvailable(), true);
  const list = audio.germanVoices();
  assert.equal(list.length, 3);
  assert.equal(list[0].lang, 'de-DE');
  // Явный online-режим не должен подменяться системным голосом.
  const originalAudio = window.Audio;
  const originalGlobalAudio = globalThis.Audio;
  window.Audio = undefined;
  globalThis.Audio = undefined;
  try {
    assert.equal(audio.ttsAvailable('online'), false);
    assert.equal(audio.ttsAvailable('system'), true);
  } finally {
    window.Audio = originalAudio;
    globalThis.Audio = originalGlobalAudio;
  }
});
test('TTS helper: нормализация locale, разбиение длинного текста и no-referrer URL', () => {
  assert.equal(audio.normalizeLang('de_DE'), 'de-DE');
  const chunks = audio.chunksOf('Der Patient hat starke Schmerzen. '.repeat(8), 45);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 45));
  const url = audio.onlineTtsUrl('Guten Tag', audio.ONLINE_ENDPOINTS[0]);
  assert.match(url, /^https:\/\/translate\.google\.com\/translate_tts\?/);
  assert.match(url, /tl=de/);
  assert.match(url, /q=Guten%20Tag/);
  assert.equal(audio.onlineTtsUrl('Test', audio.ONLINE_ENDPOINTS[1]).includes('client=gtx'), true);
});

console.log('4c. ui/error-screen.js — страховка от белого экрана');
const { withRenderGuard, modeTitle, MODE_TITLES } = await import('../js/ui/error-screen.js');
test('withRenderGuard возвращает true/false и не выпускает исключение наружу', () => {
  let calls = 0;
  assert.equal(withRenderGuard(() => { calls++; }), true);
  assert.equal(calls, 1);
  const err = new Error('boom');
  let seen = null;
  assert.equal(withRenderGuard(() => { throw err; }, (e) => { seen = e; }), false);
  assert.equal(seen, err);
  // обработчик ошибки сам может упасть — приложение всё равно не должно рушиться
  assert.equal(withRenderGuard(() => { throw err; }, () => { throw new Error('внутри обработчика'); }), false);
  assert.equal(withRenderGuard(() => { throw err; }), false);
});
test('modeTitle знает все режимы приложения и не падает на неизвестном', () => {
  for (const mode of ['home', 'lessons', 'cards', 'shadow', 'dialogues', 'grammar', 'reading', 'dictionary', 'settings', 'quiz', 'typing', 'dictation', 'sentences', 'build', 'satzbau', 'article', 'plural', 'numbers', 'sprint', 'mistakes']) {
    assert.ok(MODE_TITLES[mode], `нет подписи режима ${mode}`);
  }
  assert.equal(modeTitle('nope'), 'Раздел');
  assert.equal(modeTitle(undefined), 'Раздел');
});

console.log('5. exercises.js и grammar.js — генерация без сбоев');
test('buildQuestions генерирует валидные вопросы по всем режимам', () => {
  const sample = VOCAB.filter((e) => e.level === 'A0' || e.level === 'A1').slice(0, 60);
  const nouns = VOCAB.filter((e) => e.article && e.plural && e.plural !== '-').slice(0, 60);
  for (const mode of ['quiz', 'typing', 'build', 'dictation', 'article', 'plural', 'sprint']) {
    const pool = mode === 'article' || mode === 'plural' ? nouns : sample;
    const qs = buildQuestions(mode, pool, 15, {});
    assert.ok(qs.length > 0, `нет вопросов для ${mode}`);
    for (const q of qs) {
      assert.ok(q.answer && typeof q.answer === 'string', `пустой answer в ${mode}`);
      if (q.options) {
        assert.ok(q.options.length >= 2, `мало вариантов в ${mode}`);
        assert.ok(q.options.includes(q.answer), `ответ отсутствует в options (${mode})`);
      }
    }
  }
  // Если в выборке нет существительных или длинных фраз, article/plural/build безопасно возвращают []
  assert.deepEqual(buildQuestions('article', sample.filter((e) => !e.article), 10, {}), []);
  assert.deepEqual(buildQuestions('plural', sample.filter((e) => !e.plural || e.plural === '-'), 10, {}), []);
  const shortOnly = VOCAB.filter((e) => !e.ex && e.de.split(/\s+/).length < 3).slice(0, 20);
  assert.deepEqual(buildQuestions('build', shortOnly, 5, {}), []);
  assert.equal(makeBuild(shortOnly[0]), null);
  const longPhrase = VOCAB.find((e) => e.de.split(/\s+/).length >= 3);
  const b = makeBuild(longPhrase);
  assert.equal(b.kind, 'build');
  assert.ok(Array.isArray(b.tokens) && b.tokens.length >= 3);
  assert.notEqual(b.tokens.join(' '), b.answer);
  // Контекстная грамматическая подсказка для сборки фразы.
  // Для сборки предпочитается длинный пример (>= 4 слов), поэтому подсказку про
  // саму карточку проверяем на её собственном тексте без примера.
  const negationEntry = VOCAB.find((e) => e.id === 'basis__ich_verstehe_nicht');
  const negationBuild = makeBuild({ ...negationEntry, ex: null });
  assert.equal(negationBuild.answer, 'Ich verstehe nicht');
  assert.equal(negationBuild.grammarHint.formula, 'Ich → verstehe → nicht');
  assert.match(negationBuild.grammarHint.rule, /«Ich» — подлежащее/);
  assert.match(negationBuild.grammarHint.rule, /V2/);
  assert.match(negationBuild.grammarHint.rule, /nicht/);
  const questionEntry = VOCAB.find((e) => e.id === 'basis__koennen_sie_das_wiederholen');
  assert.match(makeBuild({ ...questionEntry, ex: null }).grammarHint.title, /вопросе/);
  // Пример длиной от четырёх слов становится текстом задания «Сборка фразы»
  const longExample = VOCAB.find((e) => e.type !== 'phrase' && e.ex && e.ex.de.split(' ').length >= 4);
  assert.equal(makeBuild(longExample).answer, longExample.ex.de, 'сборка не использует длинный пример');
  // У фразы собственный текст уже предложение: пример её не подменяет.
  const phraseWithExample = VOCAB.find((e) => e.type === 'phrase' && e.de.split(/\s+/).length >= 3 && e.ex && e.ex.de.split(' ').length >= 4);
  const phraseBuild = makeBuild(phraseWithExample);
  assert.ok(phraseBuild, 'фраза с примером перестала попадать в сборку');
  assert.equal(phraseBuild.answer, phraseWithExample.de, 'сборка фразы подменилась примером');
  // Падежная пометка в карточке («kommen aus +Dat») не слово: в сборку идёт
  // пример с правильным падежом.
  const collocation = VOCAB.find((e) => /\s\+\s?(?:Dat|Akk|Gen|Nom)\b/.test(e.de) && e.ex && e.ex.de.split(' ').length >= 3);
  const collBuild = makeBuild(collocation);
  assert.ok(collBuild, `выражение ${collocation.de} выпало из сборки фразы`);
  assert.equal(collBuild.answer, collocation.ex.de, 'сборка выражения не использует пример');
  assert.doesNotMatch(collBuild.tokens.join(' '), /\+(?:Dat|Akk|Gen|Nom)/, 'в токенах осталась падежная пометка');
  // «als», «da» и «während» бывают предлогами/обстоятельствами, а не союзами.
  for (const text of [
    'Ich arbeite als Arzt.',
    'Das Ergebnis ist noch nicht da',
    'Bitte halten Sie während des Einstichs mit der Nadel still.',
  ]) {
    assert.notEqual(grammarHintFor(text).title, 'Порядок слов в придаточном предложении', text);
  }
  assert.match(grammarHintFor('Da er einen Blutverdünner nimmt, blutet die Wunde länger.').title, /придаточном/);
  assert.ok(buildQuestions('build', VOCAB, 100, {}).every((q) => q.grammarHint?.title && q.grammarHint?.rule));
  // Сессия из 1 ошибки с общим пулом работает (детерминированно для форматов выбора и артикля)
  const singleMistakeChoice = buildQuestions('quiz', [sample[0]], 1, { pool: VOCAB, formats: ['ru_de'] });
  assert.equal(singleMistakeChoice.length, 1);
  assert.equal(singleMistakeChoice[0].kind, 'choice');
  assert.ok(singleMistakeChoice[0].options && singleMistakeChoice[0].options.length >= 2);
  const singleMistakeArticle = buildQuestions('quiz', [nouns[0]], 1, { pool: VOCAB, formats: ['article'] });
  assert.equal(singleMistakeArticle.length, 1);
  assert.equal(singleMistakeArticle[0].options.length, 3);
  // Цели — только entries: pool служит источником дистракторов, поэтому
  // специализированные форматы не подменяют вопрос чужой карточкой.
  for (const [mode, target, formats] of [['quiz', nouns[0], ['article']], ['quiz', nouns[1], ['plural']], ['article', nouns[2], null], ['plural', nouns[3], null], ['build', sample[0], null]]) {
    for (let i = 0; i < 20; i++) {
      const qs = buildQuestions(mode, [target], 1, formats ? { pool: VOCAB, formats } : { pool: VOCAB });
      if (!qs.length) continue;
      assert.equal(qs[0].entryId, target.id, `${mode}: цель взята не из entries (${qs[0].entryId} вместо ${target.id})`);
    }
  }
  // Диктант согласует перевод с выбранной фразой (ex.de → ex.ru)
  const withEx = VOCAB.find((e) => e.ex && e.ex.de.split(/\s+/).length <= 10 && e.ex.ru !== e.ru);
  for (let i = 0; i < 30; i++) {
    const d = makeDictation(withEx);
    if (d.answer === withEx.ex.de) {
      assert.equal(d.sub, withEx.ex.ru);
      assert.ok(d.explain.includes(withEx.ex.ru));
    } else {
      assert.equal(d.sub, withEx.ru);
    }
  }
  const nd = makeNumberDrill('time');
  assert.ok(nd && nd.answer);
  for (let i = 0; i < 30; i++) {
    const nq = makeNumberQuestion();
    assert.ok(nq.prompt && nq.answer, 'пустой вопрос в makeNumberQuestion');
  }
  assert.equal(shuffleDifferent(['der', 'die', 'das']).length, 3);
});

test('ловушки добавляют только лишние плитки и не мешают правильному ответу', () => {
  const entry = { id: 'trap-fixture', de: 'Der Patient hat Fieber.', ru: 'У пациента температура', type: 'phrase' };
  const question = makeBuild(entry, { withTraps: true });
  assert.ok(question, 'тестовая фраза не попала в сборку');
  assert.ok(question.distractorTokens.length > 0, 'ловушки не добавлены');
  const expected = splitBuildText(question.answer).words;
  for (const token of expected) assert.ok(question.tokens.includes(token), `правильная плитка ${token} потерялась`);
  const expectedKeys = new Set(expected.map((token) => token.toLowerCase()));
  for (const trap of question.distractorTokens) assert.ok(!expectedKeys.has(trap.toLowerCase()), `ловушка заменила правильное слово: ${trap}`);

  const splits = analyzeBuildTokens(question.tokens);
  const usedIdx = expected.map((token) => question.tokens.indexOf(token));
  const endings = usedIdx.map((tokenIndex) => splits[tokenIndex]?.ending || '');
  const parts = splitBuildText(question.answer);
  const correct = evaluateBuild({
    answer: question.answer, tokens: question.tokens, usedIdx, endings, splits,
    punctuation: parts.punctuation, separator: parts.separator,
  });
  assert.equal(correct.ok, true, 'неиспользованная ловушка испортила правильный ответ');
  const trapIndex = question.tokens.indexOf(question.distractorTokens[0]);
  assert.ok(trapIndex >= 0);
  const withExtra = evaluateBuild({
    answer: question.answer, tokens: question.tokens,
    usedIdx: [...usedIdx, trapIndex], endings: [...endings, ''], splits,
    punctuation: parts.punctuation, separator: parts.separator,
  });
  assert.equal(withExtra.ok, false, 'лишняя плитка была засчитана как правильный ответ');

  const verbQuestion = makeBuild({ id: 'verb-trap-fixture', de: 'Ich gehe heute.', ru: 'test', type: 'phrase' }, { withTraps: true });
  assert.ok(verbQuestion.distractorTokens?.length > 0, 'не добавлена форма глагола');
  assert.ok(!verbQuestion.distractorTokens.includes('gehe'), 'правильная форма глагола стала ловушкой');
  const numeric = makeBuild({ id: 'numeric-trap-fixture', de: '58 Jahre alt ist der Patient.', ru: 'test', type: 'phrase' }, { withTraps: true });
  assert.ok(numeric.distractorTokens.some((token) => ['bin', 'bist', 'sind', 'seid'].includes(token)),
    'число перед глаголом сдвинуло выбор глагольной ловушки');
  const perfect = makeBuild({ id: 'perfect-trap-fixture', de: 'Der Arzt hat Sie überwiesen.', ru: 'test', type: 'phrase' }, { withTraps: true });
  assert.ok(!perfect.distractorTokens.some((token) => token.startsWith('überwies')),
    'participle после hat стал finite-ловушкой');
  const modal = makeBuild({ id: 'modal-trap-fixture', de: 'Ich kann nicht kommen.', ru: 'test', type: 'phrase' }, { withTraps: true });
  assert.ok(!modal.distractorTokens.some((token) => ['kommst', 'kommt', 'kamen'].includes(token)),
    'инфинитив после modal стал finite-ловушкой');
  assert.equal(makeBuild(entry).distractorTokens, undefined, 'ловушки включены без opt-in');
});

test('Satzbau преобразует утверждение, вопрос, отрицание и модальный глагол', () => {
  const make = (form, verbId = 'untersuchen', objectId = 'untersuchen-patient') =>
    makeSatzbauQuestion({ verbId, objectId, form });
  assert.equal(make('affirmative').answer, 'Der Arzt untersucht den Patienten.');
  assert.equal(make('question').answer, 'Untersucht der Arzt den Patienten?');
  assert.equal(make('negative').answer, 'Der Arzt untersucht keinen Patienten.');
  assert.equal(make('modal').answer, 'Der Arzt kann den Patienten untersuchen.');
  assert.equal(make('modal', 'helfen', 'helfen-patient').answer, 'Die Ärztin kann dem Patienten helfen.');
  assert.equal(makeSatzbauQuestion({ verbId: 'untersuchen', objectId: 'untersuchen-patient', form: 'modal', modalId: 'muessen' }).answer,
    'Der Arzt muss den Patienten untersuchen.');
  assert.equal(makeSatzbauQuestion({ verbId: 'untersuchen', objectId: 'untersuchen-patient', form: 'modal', modalId: 'moechten' }).answer,
    'Der Arzt möchte den Patienten untersuchen.');
  assert.equal(makeSatzbauQuestion({ verbId: 'lesen', objectId: 'lesen-zeitung', form: 'modal', modalId: 'muessen' }).answer,
    'Wir müssen die Zeitung lesen.');
  assert.equal(make('negative', 'helfen', 'helfen-patient').answer, 'Die Ärztin hilft keinem Patienten.');
  assert.equal(makeSatzbauQuestion({ verbId: 'helfen', objectId: 'messen-blutdruck' }), null,
    'несовместимый объект не должен попадать в вопрос');

  const compatible = filterCompatibleObjects('helfen');
  assert.deepEqual(compatible.map((object) => object.id),
    ['helfen-patient', 'helfen-patientin', 'helfen-kollege']);
  assert.ok(compatible.every((object) => object.case === 'Dativ'));
  const withForeign = filterCompatibleObjects('helfen', [...SATZBAU_OBJECTS, { id: 'foreign-object' }]);
  assert.ok(!withForeign.some((object) => object.id === 'foreign-object'));
  const round = makeSatzbauQuestions({ verbId: 'untersuchen' });
  assert.equal(round.length, 12, 'три объекта × четыре формы должны дать 12 вопросов');
  assert.equal(new Set(round.map((question) => question.answer)).size, 12);
});

test('все curated Satzbau комбинации проходят strict сборку', () => {
  let checked = 0;
  for (const verb of SATZBAU_VERBS) {
    for (const object of filterCompatibleObjects(verb.id)) {
      for (const form of ['affirmative', 'question', 'negative', 'modal']) {
        const question = makeSatzbauQuestion({ verbId: verb.id, objectId: object.id, form });
        assert.ok(question, `нет вопроса: ${verb.id}/${object.id}/${form}`);
        const parts = splitBuildText(question.answer);
        const splits = analyzeBuildTokens(question.tokens);
        const available = question.tokens.map((token, index) => ({ token, index }));
        const usedIdx = parts.words.map((word) => {
          const at = available.findIndex((item) => item.token === word);
          assert.ok(at >= 0, `плитка ${word} потерялась в ${question.answer}`);
          return available.splice(at, 1)[0].index;
        });
        const endings = usedIdx.map((tokenIndex) => splits[tokenIndex]?.ending || '');
        const result = evaluateBuild({
          answer: question.answer, tokens: question.tokens, usedIdx, endings, splits,
          punctuation: parts.punctuation, separator: parts.separator,
        });
        assert.equal(result.ok, true, `strict evaluation не принял ${question.answer}`);
        assert.equal(composeBuildSelection({
          tokens: question.tokens, usedIdx, endings, splits,
          punctuation: parts.punctuation, separator: parts.separator,
        }), question.answer);
        checked++;
      }
    }
  }
  assert.equal(checked, 84);
});

test('единая тренировка фраз формирует сбалансированные раунды по сложности', () => {
  assert.deepEqual(Object.keys(SENTENCE_LEVELS), ['easy', 'normal', 'hard']);
  for (const level of ['easy', 'normal', 'hard']) {
    const round = buildSentenceRound(VOCAB, level);
    assert.equal(round.length, 12, `уровень ${level}: раунд должен содержать 12 заданий`);
    assert.ok(round.every((question) => question.kind === 'build'));
    assert.ok(round.every((question) => question.answer && Array.isArray(question.tokens) && question.tokens.length >= 2));
  }
  const easy = buildSentenceRound(VOCAB, 'easy');
  assert.ok(easy.every((question) => ![
    'Порядок слов в вопросе да / нет',
    'Отрицание существительного',
    'Конструкция с модальным глаголом',
  ].includes(question.grammarHint?.title)),
  'лёгкий уровень не должен включать вопросы, отрицания и модальные преобразования');
  const normal = buildSentenceRound(VOCAB, 'normal');
  const sequence = normal.map((question) => question.grammarHintLocked ? 'transform' : 'build');
  const pairCount = Math.min(sequence.filter((type) => type === 'build').length,
    sequence.filter((type) => type === 'transform').length);
  assert.ok(pairCount > 0, 'обычный раунд должен содержать оба типа заданий');
  for (let index = 1; index < pairCount * 2; index++) {
    assert.notEqual(sequence[index], sequence[index - 1], 'сборка и преобразования должны чередоваться');
  }
  const normalTitles = new Set(normal.map((question) => question.grammarHint?.title));
  for (const title of [
    'Порядок слов в утверждении',
    'Порядок слов в вопросе да / нет',
    'Отрицание существительного',
    'Конструкция с модальным глаголом',
  ]) {
    assert.ok(normalTitles.has(title), `обычный уровень пропустил форму: ${title}`);
  }
  assert.equal(buildSentenceRound(VOCAB, 'unknown').length, 12,
    'неизвестный уровень должен безопасно переходить к обычному');
  const everyday = buildSentenceRound(VOCAB, 'normal', 'alltag');
  assert.equal(everyday.length, 12, 'повседневное направление должно давать полный раунд');
  assert.ok(everyday.every((question) => question.entry?.track !== 'klinik' && !question.grammarHintLocked),
    'в повседневный раунд попали медицинские фразы или клинические преобразования');
  const clinical = buildSentenceRound(VOCAB, 'normal', 'klinik');
  assert.equal(clinical.length, 12, 'медицинское направление должно давать полный раунд');
  assert.ok(clinical.filter((question) => !question.grammarHintLocked)
    .every((question) => question.entry?.track === 'klinik'),
  'в медицинский раунд попала повседневная фраза');
  const everydayPhrases = VOCAB.filter((entry) => entry.track === 'alltag' && entry.type === 'phrase');
  for (const phrase of ['Ich bin gleich zurück', 'Das klingt gut', 'Ich hätte gern einen Kaffee', 'eine Pause machen']) {
    assert.ok(everydayPhrases.some((entry) => entry.de === phrase), `нет новой повседневной фразы: ${phrase}`);
  }
});

test('grammarHintFor распознаёт регулярные и короткие спрягаемые формы', () => {
  for (const [text, verb, verbIndex] of [
    ['Ich lerne Deutsch', 'lerne', 1],
    ['Was bedeutet das?', 'bedeutet', 1],
    ['Wie viel kostet das?', 'kostet', 2],
    ['Ich bin Arzt', 'bin', 1],
    ['Du bist ...', 'bist', 1],
    ['Wie heissen Sie?', 'heissen', 1],
    ['Ich möchte einen Termin', 'möchte', 1],
  ]) {
    const hint = grammarHintFor(text);
    assert.equal(hint.verb, verb, text);
    assert.equal(hint.verbIndex, verbIndex, text);
    assert.match(hint.rule, /спрягаемый глагол/, text);
  }
  assert.equal(grammarHintFor('Essen ist wichtig').verb, undefined, 'существительное Essen не стало глаголом');
  const nounHint = grammarHintFor('Der Arzt untersucht den Patienten.');
  assert.equal(nounHint.verb, 'untersucht');
  assert.equal(nounHint.verbIndex, 2);
  for (const text of ['Mein Name ist ...', 'Meine Schwester ist Krankenschwester.']) {
    assert.equal(grammarHintFor(text).verb, 'ist', text);
    assert.equal(grammarHintFor(text).verbIndex, 2, text);
  }
  assert.equal(grammarHintFor('Mein Unbekannt ist hier.').verb, undefined);
  for (const text of [
    'Den Patienten untersucht der Arzt.',
    'Die Frau sieht der Arzt.',
    'Das Ticket können Sie am Automaten kaufen.',
    'Die Drainage entfernen wir morgen.',
  ]) {
    assert.equal(grammarHintFor(text).verb, undefined, `вынесенная группа не объявлена подлежащим: ${text}`);
  }
});
test('grammarHintFor explains why German word order changes', () => {
  const fronted = grammarHintFor('Heute gehe ich zum Arzt.');
  assert.equal(fronted.verb, 'gehe');
  assert.match(fronted.rule, /Vorfeld/);
  assert.match(fronted.rule, /второй синтаксической позиции/);
  assert.match(fronted.rule, /инверсия/);

  const wQuestion = grammarHintFor('Wie viel kostet das?');
  assert.equal(wQuestion.verb, 'kostet');
  assert.match(wQuestion.rule, /вопросительная группа/);
  assert.match(wQuestion.rule, /смысловые группы/);
  const subjectQuestion = grammarHintFor('Wer hilft dem Patienten?');
  assert.match(subjectQuestion.rule, /может быть подлежащим/,
    'разбор не должен ошибочно утверждать, что подлежащее всегда стоит после глагола');

  const yesNo = grammarHintFor('Geht der Patient heute?');
  assert.equal(yesNo.verb, 'Geht');
  assert.match(yesNo.rule, /вопрос да\/нет/);
  assert.match(yesNo.rule, /V1/);

  const subordinate = grammarHintFor('Weil der Patient Fieber hat.');
  assert.equal(subordinate.verb, 'hat');
  assert.match(subordinate.rule, /зависимую придаточную часть/);
  assert.match(subordinate.rule, /уходит в конец/);

  const modal = grammarHintFor('Ich kann heute kommen.');
  assert.equal(modal.verb, 'kann');
  assert.match(modal.rule, /глагольной рамки/);
  assert.match(modal.rule, /инфинитив/);
});

test('build.js — строгая оценка порядка, окончаний и восстановление пары индексов', () => {
  const answer = 'Ich verstehe nicht.';
  const tokens = ['nicht', 'verstehe', 'Ich'];
  const splits = analyzeBuildTokens(tokens);
  const correct = evaluateBuild({
    answer, tokens, usedIdx: [2, 1, 0], endings: ['', 'e', ''], splits, punctuation: '.',
  });
  assert.equal(correct.ok, true, 'правильная сборка не принята');
  assert.equal(correct.score, 100);
  assert.equal(correct.typed, answer);
  assert.equal(composeBuildSelection({ tokens, usedIdx: [2, 1, 0], endings: ['', 'e', ''], splits, punctuation: '.' }), answer);

  const wrongOrder = evaluateBuild({
    answer, tokens, usedIdx: [1, 2, 0], endings: ['e', '', ''], splits, punctuation: '.',
  });
  assert.equal(wrongOrder.ok, false, 'перестановка слов принята из-за допуска опечатки');
  assert.ok(wrongOrder.orderIssues.some((issue) => issue.type === 'order'));
  assert.ok(wrongOrder.score < 100);

  const wrongEnding = evaluateBuild({
    answer, tokens, usedIdx: [2, 1, 0], endings: ['', 'st', ''], splits, punctuation: '.',
  });
  assert.equal(wrongEnding.ok, false, 'неверное окончание принята');
  assert.equal(wrongEnding.endingIssues[0].expected, 'verstehe');

  const incomplete = evaluateBuild({ answer, tokens, usedIdx: [2, 1], endings: ['', 'e'], splits });
  assert.equal(incomplete.ok, false);
  assert.ok(incomplete.orderIssues.some((issue) => issue.type === 'missing'));
  const duplicate = evaluateBuild({ answer, tokens, usedIdx: [2, 1, 1], endings: ['', 'e', ''], splits });
  assert.equal(duplicate.ok, false, 'одна плитка использована дважды');
  assert.ok(duplicate.orderIssues.some((issue) => issue.type === 'duplicate'));

  const extraTile = evaluateBuild({
    answer, tokens: [...tokens, 'heute'], usedIdx: [2, 1, 0, 3], endings: ['', 'e', '', ''], splits: [...splits, null],
  });
  assert.equal(extraTile.ok, false);
  assert.equal(extraTile.correctPositions, 3);
  assert.equal(extraTile.totalPositions, 4);
  assert.equal(extraTile.score, 75, 'лишняя плитка не позволила неправильному ответу показать 100%');

  const restored = sanitizeBuildSelection([99, 2, 2, 1], ['bad', 'e', 'wrong', 'st'], 3);
  assert.deepEqual(restored.usedIdx, [2, 1], 'повреждённый или повторный индекс не отброшен');
  assert.deepEqual(restored.endings, ['e', 'st'], 'окончание сдвинулось относительно индекса');

  const punctuation = evaluateBuild({
    answer: 'Was? Ist das?', tokens: ['das', 'Was?', 'Ist'],
    usedIdx: [1, 2, 0], endings: [], splits: [null, null, null], punctuation: '?',
  });
  assert.equal(punctuation.ok, true, 'внутренняя пунктуация или конечный знак потеряны');
  assert.equal(punctuation.typed, 'Was? Ist das?');
});
test('сборка принимает только явно заданный грамматически корректный альтернативный порядок', () => {
  const entry = {
    id: 'messen-blood-pressure',
    de: 'Ich messe jetzt Ihren Blutdruck',
    ru: 'Сейчас я измерю ваше давление',
    type: 'phrase',
    buildAlternatives: ['Ich messe Ihren Blutdruck jetzt'],
  };
  const question = makeBuild(entry);
  assert.deepEqual(question.acceptedAnswers, entry.buildAlternatives);
  const splits = analyzeBuildTokens(question.tokens);
  const altWords = splitBuildText(entry.buildAlternatives[0]).words;
  const available = question.tokens.map((token, index) => ({ token, index }));
  const usedIdx = altWords.map((word) => {
    const found = available.findIndex((item) => item.token === word);
    assert.ok(found >= 0, `нет плитки для ${word}`);
    return available.splice(found, 1)[0].index;
  });
  const endings = usedIdx.map((index) => splits[index]?.ending || '');
  const accepted = evaluateBuild({
    answer: question.answer, acceptedAnswers: question.acceptedAnswers,
    tokens: question.tokens, usedIdx, endings, splits,
  });
  assert.equal(accepted.ok, true, 'корректный альтернативный порядок не засчитан');
  assert.equal(accepted.acceptedAlternative, true);
  assert.equal(accepted.score, 100);
  assert.equal(accepted.typed, entry.buildAlternatives[0]);

  const unlisted = evaluateBuild({
    answer: question.answer, acceptedAnswers: question.acceptedAnswers,
    tokens: question.tokens, usedIdx: [...usedIdx].reverse(),
    endings: [...endings].reverse(), splits,
  });
  assert.equal(unlisted.ok, false, 'произвольная перестановка слов была принята');
});

test('все правила грамматики выдают валидные вопросы; Akkusativ и слабое склонение грамматически корректны', () => {
  assert.equal(GRAMMAR_RULES.length, 11);
  for (const r of GRAMMAR_RULES) {
    for (let i = 0; i < 25; i++) {
      const q = r.gen();
      assert.ok(q.prompt && q.answer, `пустой вопрос в ${r.id}`);
      if (q.options) assert.ok(q.options.includes(q.answer), `нет ответа в вариантах ${r.id}`);
      // Каждый вопрос знает своё правило (журнал ошибок), а entryId — только настоящая карточка
      assert.equal(q.ruleId, r.id, `вопрос без ruleId в ${r.id}`);
      assert.equal(q.ruleTitle, r.title);
      if (q.entryId) assert.ok(BY_ID[q.entryId], `entryId вне корпуса в ${r.id}: ${q.entryId}`);
    }
  }
  // Вопросы о форме глагола и порядке слов не принадлежат ни одному слову
  for (const id of ['g_sein', 'g_haben', 'g_negation', 'g_modals', 'g_perfekt', 'g_bleiben']) {
    const rule = GRAMMAR_RULES.find((r) => r.id === id);
    for (let i = 0; i < 20; i++) {
      assert.equal(rule.gen().entryId, undefined, `у ${id} появился выдуманный entryId`);
    }
  }
  const akk = GRAMMAR_RULES.find((r) => r.id === 'g_akkusativ');
  for (let i = 0; i < 300; i++) {
    const q = akk.gen();
    if (q.entryId) {
      const stem = q.prompt.split('___ ')[1];
      assert.ok(!['Muskel.', 'Nerv.', 'Schmerz.', 'Defibrillator.'].includes(stem), `слабое существительное в голом Akkusativ: ${stem}`);
    }
  }
  const pluralRule = GRAMMAR_RULES.find((r) => r.id === 'g_plural');
  const pq = pluralRule.gen();
  assert.equal(pq.kind, 'plural');
  assert.ok(pq.entry && pq.answer.startsWith('die '));
});

console.log('5b. verb-forms.js — формы и значки в ответах');
test('неправильные глаголы распознаются во всех формах, но не в существительных и частицах', () => {
  assert.equal(getVerbForms('gehen').present.ich, 'gehe');
  assert.equal(getVerbForms('gehen').preterite.ich, 'ging');
  assert.equal(getVerbForms('gehen').participle, 'gegangen');
  assert.equal(getVerbForms('anrufen').present.du, 'rufst an');
  assert.equal(getVerbForms('messen').preterite.ich, 'maß');
  assert.equal(getVerbForms('vergessen').preterite.ich, 'vergaß');
  assert.equal(getVerbForms('geschehen').present['er/sie/es'], 'geschieht');
  assert.equal(getVerbForms('geschehen').present.ich, null);
  assert.equal(getVerbForms('arbeiten'), null);

  // 1-е лицо единственного числа образуется от основы инфинитива (кроме
  // модальных): так ловится опечатка вроде «bliebe» вместо «bleibe».
  const MODAL_VERBS = new Set(['können', 'müssen', 'dürfen', 'sollen', 'wollen', 'wissen', 'tun']);
  for (const verb of IRREGULAR_VERBS) {
    const ich = verb.present['ich'];
    const du = verb.present['du'] || '';
    if (!ich || MODAL_VERBS.has(verb.infinitive)) continue;
    const stem = verb.infinitive.replace(/en$/, '');
    if (!du.startsWith(stem)) continue;
    assert.ok([`${stem}e`, verb.infinitive.replace(/n$/, '') + 'e'].includes(ich),
      `${verb.infinitive}: форма ich «${ich}» не от основы инфинитива`);
  }

  const verbsIn = (text) => findVerbFormsInText(text).map((match) => match.verb.infinitive);
  assert.deepEqual(verbsIn('Ich kann gehen'), ['können', 'gehen']);
  assert.deepEqual(verbsIn('Ich rufe den Oberarzt an.'), ['anrufen']);
  assert.deepEqual(verbsIn('Ich rufe den Oberarzt.'), ['rufen']);
  assert.deepEqual(verbsIn('Ich fahre durch die Stadt.'), ['fahren']);
  assert.deepEqual(verbsIn('Ich fahre durch.'), ['durchfahren']);
  assert.deepEqual(verbsIn('Wir nehmen Ihnen Blut ab'), ['abnehmen']);
  assert.deepEqual(verbsIn('Es tut mir leid'), ['leidtun']);
  assert.deepEqual(verbsIn('Er gibt die Schlüssel über.'), ['übergeben']);
  assert.deepEqual(verbsIn('Er übergibt die Schlüssel.'), ['übergeben']);
  assert.deepEqual(verbsIn('Bitte bringen Sie die Karte mit.'), ['bringen']);
  assert.deepEqual(verbsIn('Die Bauchschmerzen treten besonders nach dem Essen auf.'), ['auftreten']);
  assert.deepEqual(verbsIn('Nach der Tablette trat eine schnelle Besserung ein.'), ['eintreten']);
  assert.deepEqual(verbsIn('Aus medizinischen Gründen raten wir von der Reise ab.'), ['abraten']);
  assert.deepEqual(verbsIn('Vergessen Sie die abendliche Einnahme nicht.'), ['vergessen']);
  assert.deepEqual(verbsIn('Gern geschehen.'), ['geschehen']);
  assert.deepEqual(verbsIn('Wie bitte?'), []);
  assert.deepEqual(verbsIn('Sie, bitte.'), []);
  assert.deepEqual(verbsIn('Ich bitte Sie.'), ['bitten']);
  assert.deepEqual(verbsIn('vor dem Essen'), []);
  assert.deepEqual(verbsIn('Essen ist wichtig.'), ['sein']);
  assert.deepEqual(verbsIn('Essen Sie die Tablette.'), ['essen']);
  assert.deepEqual(verbsIn('Durchfall oder Erbrechen'), []);
  assert.deepEqual(verbsIn('Er sagt: „Nehmen Sie eine Tablette.“'), ['nehmen']);

  const html = answerTextHTML('Ich kann gehen');
  assert.equal((html.match(/data-verb-forms=/g) || []).length, 2);
  assert.match(html, /data-verb-forms="können"/);
  assert.match(html, /data-verb-forms="gehen"/);
  assert.ok(!answerTextHTML('Ich arbeite').includes('data-verb-forms'));
});

console.log('5c. verb-endings.js — окончания глаголов в сборке фразы');
test('окончание отделяется у глаголов корпуса, пунктуация остаётся при слове', () => {
  assert.deepEqual(splitVerbEnding('geht'), { stem: 'geh', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('arbeitet'), { stem: 'arbeit', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('verstehe'), { stem: 'versteh', ending: 'e', suffix: '' });
  assert.deepEqual(splitVerbEnding('arbeite,'), { stem: 'arbeit', ending: 'e', suffix: ',' });
  assert.deepEqual(splitVerbEnding('trinken.'), { stem: 'trink', ending: 'en', suffix: '.' });
  // Неправильные глаголы со сменой основы тоже дают задание на окончание.
  assert.deepEqual(splitVerbEnding('gibt'), { stem: 'gib', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('fährt'), { stem: 'fähr', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('nimmt'), { stem: 'nimm', ending: 't', suffix: '' });
  // Основа на -t: окончание -et, иначе «bittet» → «bitte» + «t» и сборка даёт «bitteet».
  assert.deepEqual(splitVerbEnding('bittet'), { stem: 'bitt', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('Der Patient bittet um Hilfe.'.split(' ')[2]), { stem: 'bitt', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('antwortet'), { stem: 'antwort', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('hatte'), { stem: 'hatt', ending: 'e', suffix: '' });
  assert.deepEqual(splitVerbEnding('hatten'), { stem: 'hatt', ending: 'en', suffix: '' });
  assert.deepEqual(splitVerbEnding('wurde'), { stem: 'wurd', ending: 'e', suffix: '' });
  // Глаголы, которые есть во фразах корпуса, но не заведены отдельными карточками.
  assert.deepEqual(splitVerbEnding('dauert'), { stem: 'dauer', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('bekommt'), { stem: 'bekomm', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('fehlt'), { stem: 'fehl', ending: 't', suffix: '' });
  // Регулярные глаголы из фраз корпуса и написание ß/ss.
  assert.deepEqual(splitVerbEnding('lerne'), { stem: 'lern', ending: 'e', suffix: '' });
  assert.deepEqual(splitVerbEnding('bedeutet'), { stem: 'bedeut', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('kostet'), { stem: 'kost', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('heissen'), { stem: 'heiss', ending: 'en', suffix: '' });
  assert.deepEqual(splitVerbEnding('heißt'), { stem: 'heiß', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('weißt'), { stem: 'weiß', ending: 't', suffix: '' });
  // Длинные окончания не съедают буквы из основы.
  assert.deepEqual(splitVerbEnding('bittest'), { stem: 'bitt', ending: 'est', suffix: '' });
  assert.deepEqual(splitVerbEnding('arbeitete'), { stem: 'arbeit', ending: 'ete', suffix: '' });
  assert.deepEqual(splitVerbEnding('hattest'), { stem: 'hatt', ending: 'est', suffix: '' });
  assert.deepEqual(splitVerbEnding('hattet'), { stem: 'hatt', ending: 'et', suffix: '' });
  assert.deepEqual(splitVerbEnding('machte'), { stem: 'mach', ending: 'te', suffix: '' });
  assert.deepEqual(splitVerbEnding('machtest'), { stem: 'mach', ending: 'test', suffix: '' });
  assert.deepEqual(splitVerbEnding('misst'), { stem: 'miss', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('isst'), { stem: 'iss', ending: 't', suffix: '' });
  assert.deepEqual(splitVerbEnding('aßen'), { stem: 'aß', ending: 'en', suffix: '' });
  assert.deepEqual(splitVerbEnding('möchte'), { stem: 'möcht', ending: 'e', suffix: '' });
  assert.deepEqual(splitVerbEnding('möchten'), { stem: 'möcht', ending: 'en', suffix: '' });
});
test('спрягаемые формы распознаются даже без отделяемого окончания', () => {
  for (const word of ['bist', 'seid', 'ist', 'bin', 'weiß']) {
    assert.equal(splitVerbEnding(word), null, `${word} не должен иметь выдуманную основу`);
    assert.equal(isFiniteVerbForm(word), true, `${word} должен быть известной спрягаемой формой`);
  }
  assert.equal(isFiniteVerbForm('lerne'), true);
  assert.equal(isFiniteVerbForm('Essen'), false, 'заглавное существительное не угадано как глагол');
  assert.equal(isFiniteVerbForm('Kopfschmerzen'), false);
  assert.equal(isFiniteVerbForm('bitte'), false, 'служебное «bitte» не стало формой bitten');
  assert.equal(isFiniteVerbForm('möchte'), true);
  assert.equal(isFiniteVerbForm('möchten'), true);
});
test('служебные слова, существительные и неправильные формы не трогаем', () => {
  for (const word of ['ist', 'hat', 'hast', 'seit', 'meinen', 'keine', 'einen', 'bitte', 'Sie', 'Nehmen', 'Essen', 'Kopfschmerzen', 'Tabletten', 'kann', 'war', 'ging', 'sind', 'bin', 'seid', 'weiß', 'verloren', 'geschwollen', 'nüchtern', 'morgen', 'gestern', 'sofort']) {
    assert.equal(splitVerbEnding(word), null, `слово ошибочно принято за глагол: ${word}`);
  }
  assert.equal(splitVerbEnding(''), null);
  assert.equal(splitVerbEnding(null), null);
});
test('слово собирается обратно из основы, окончания и пунктуации', () => {
  const split = splitVerbEnding('arbeite,');
  assert.equal(composeBuildWord(split, 'e'), 'arbeite,');
  assert.equal(composeBuildWord(split, ''), 'arbeit,');
  assert.equal(composeBuildWord(null, 'e'), '');
  assert.equal(hasVerbEndings(analyzeBuildTokens(['Ich', 'verstehe', 'nicht'])), true);
  assert.equal(hasVerbEndings(analyzeBuildTokens(['Guten', 'Tag'])), false);
});
test('разбор всех фраз корпуса восстанавливает каждое слово без потерь', () => {
  let checked = 0;
  for (const entry of VOCAB) {
    for (const phrase of [entry.de, entry.ex?.de].filter(Boolean)) {
      for (const token of String(phrase).split(/\s+/)) {
        const split = splitVerbEnding(token);
        if (!split) continue;
        assert.equal(composeBuildWord(split, split.ending), token, `разбор не восстанавливает слово: ${token}`);
        assert.ok(split.stem.length >= 3, `слишком короткая основа: ${token}`);
        assert.ok(split.ending.length >= 1, `пустое окончание: ${token}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 100, `слишком мало глаголов распознано: ${checked}`);
});

test('opts.pool даёт только дистракторы, цели берутся из entries', () => {
  const mistakes = ['der Kopf', 'das Fieber', 'die Hand'].map((de) => VOCAB.find((e) => e.de === de)).filter(Boolean);
  assert.equal(mistakes.length, 3);
  for (let i = 0; i < 25; i++) {
    const qs = buildQuestions('quiz', mistakes, mistakes.length, { pool: VOCAB });
    assert.ok(qs.length, 'вопросы не сгенерированы');
    for (const q of qs) {
      assert.ok(mistakes.some((m) => m.id === q.entryId), `вопрос не из очереди ошибок: ${q.entryId}`);
    }
  }
  // Одна ошибка: цель тоже должна остаться своей, а дистракторы — со стороны.
  const one = [mistakes[0]];
  for (let i = 0; i < 25; i++) {
    const qs = buildQuestions('quiz', one, 1, { pool: VOCAB });
    for (const q of qs) assert.equal(q.entryId, one[0].id, 'единственная ошибка подменена корпусом');
  }
  // Без opts.pool цели — это же и пул дистракторов.
  const plain = buildQuestions('quiz', mistakes, 2);
  assert.ok(plain.every((q) => mistakes.some((m) => m.id === q.entryId)));
});

console.log('6. plural.js — сценарии мн. числа и строгая проверка ввода');
test('pluralHintFor распознаёт все сценарии образования мн. числа', () => {
  const find = (de) => VOCAB.find((e) => e.de === de);
  assert.equal(pluralHintFor(find('der Arzt')).kind, 'umlaut_e');
  assert.equal(pluralHintFor(find('der Arzt')).formula, 'a→ä + -e');
  assert.equal(pluralHintFor(find('die Nacht')).kind, 'umlaut_e');
  assert.equal(pluralHintFor(find('der Vater')).kind, 'umlaut_only');
  assert.equal(pluralHintFor(find('das Zimmer')).kind, 'zero');
  assert.equal(pluralHintFor(find('das Krankenhaus')).kind, 'umlaut_er');
  assert.equal(pluralHintFor(find('das Kind')).kind, 'er');
  assert.equal(pluralHintFor(find('der Tag')).kind, 'e');
  assert.equal(pluralHintFor(find('die Woche')).kind, 'n');
  assert.equal(pluralHintFor(find('die Wohnung')).kind, 'en');
  assert.equal(pluralHintFor(find('die Ärztin')).kind, 'nen');
  assert.equal(pluralHintFor(find('das Auto')).kind, 's');
  assert.equal(pluralHintFor(find('das Ergebnis')).kind, 'se');
  assert.equal(pluralHintFor(find('das Antibiotikum')).kind, 'um_a');
  assert.equal(pluralHintFor(find('das Datum')).kind, 'um_en');
  assert.equal(pluralHintFor(find('die Bronchitis')).kind, 'is_iden');
  assert.equal(pluralHintFor(find('die Praxis')).kind, 'is_en');
  for (const e of VOCAB.filter(canAskPlural)) {
    const h = pluralHintFor(e);
    assert.ok(h.title && h.rule && h.formula, `пустая подсказка для ${e.id}`);
    assert.notEqual(h.kind, 'special', `нераспознанный сценарий для ${e.id}: ${e.article} ${e.stem} -> die ${e.plural}`);
  }
});
test('checkPluralAnswer принимает верные формы (с die/без/ae-oe-ue) и отвергает ед. число, пропуск окончания и умлаута', () => {
  const arzt = VOCAB.find((e) => e.de === 'der Arzt');
  assert.equal(checkPluralAnswer('die Ärzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('Ärzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('die aerzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('aerzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('Arzte', arzt).reason, 'umlaut');
  assert.equal(checkPluralAnswer('der Ärzte', arzt).reason, 'article');
  assert.equal(checkPluralAnswer('Arzt', arzt).reason, 'singular');
  assert.equal(checkPluralAnswer('die', arzt).ok, false);
  assert.equal(checkPluralAnswer('', arzt).status, 'empty');

  // Нулевое мн. число: форма совпадает с ед. числом → принимается
  const zimmer = VOCAB.find((e) => e.de === 'das Zimmer');
  assert.equal(checkPluralAnswer('Zimmer', zimmer).ok, true);
  assert.equal(checkPluralAnswer('die Zimmer', zimmer).ok, true);

  // Полная регрессия по всему корпусу: 0 ложных принятий ед. числа среди ненулевых существительных
  for (const e of VOCAB.filter(canAskPlural)) {
    const h = pluralHintFor(e);
    assert.equal(checkPluralAnswer(e.plural, e).ok, true, `не принята верная форма: ${e.plural}`);
    if (h.kind !== 'zero') {
      assert.equal(checkPluralAnswer(e.stem, e).ok, false, `принято ед. число вместо мн.: ${e.stem} -> ${e.plural}`);
    }
  }

  const behandelnder = VOCAB.find((e) => e.de === 'der behandelnde Arzt');
  assert.equal(checkPluralAnswer('behandelnde Ärzte', behandelnder).ok, true);
  assert.equal(checkPluralAnswer('die behandelnden Ärzte', behandelnder).ok, true);
  assert.equal(checkPluralAnswer('die behandelnde Ärzte', behandelnder).ok, true);
  assert.equal(checkPluralAnswer('behandelnde Arzt', behandelnder).ok, false);
});
test('buildQuestions("plural") возвращает вопросы на ввод со скрытой подсказкой-правилом', () => {
  const nouns = VOCAB.filter(canAskPlural).slice(0, 10);
  const qs = buildQuestions('plural', nouns, 10, {});
  assert.equal(qs.length, 10);
  for (const q of qs) {
    assert.equal(q.kind, 'plural');
    assert.ok(q.ruleHint && q.ruleHint.title && q.ruleHint.rule);
    assert.equal(q.options, undefined);
  }
  const pq = buildQuestions('quiz', nouns, 5, { formats: ['plural'] });
  assert.equal(pq.length, 5);
  assert.ok(pq.every((q) => q.kind === 'plural'));
  assert.equal(makePluralTyping(VOCAB.find((e) => e.type !== 'noun')), null);
});

test('чужая подмена умлаута не прощается, а ae/oe/ue — принимаются', () => {
  const byDe = (de) => VOCAB.find((e) => e.de === de);
  const table = [
    ['die Küche', 'Küchen', 'Kächen'],
    ['die Küche', 'Küchen', 'Kuchen'],
    ['der Bauch', 'Bäuche', 'Bäche'],
    ['der Bauch', 'Bäuche', 'Bauche'],
    ['der Kopf', 'Köpfe', 'Köpfe '],
    ['die Hand', 'Hände', 'Hände'],
    ['die Nacht', 'Nächte', 'Nechte'],
  ];
  for (const [de, plural, typed] of table) {
    const entry = byDe(de);
    assert.equal(entry.plural, plural, `корпус изменился: ${de}`);
    const res = checkPluralAnswer(typed, entry);
    const expectedOk = typed.trim() === plural;
    assert.equal(res.ok, expectedOk, `${de}: ввод «${typed}» → ${res.ok ? 'принят' : 'отвергнут'} (${res.reason || res.status})`);
    if (!expectedOk) assert.equal(res.reason, 'umlaut', `${de}: ввод «${typed}» отвергнут по другой причине`);
  }
  // ae/oe/ue — равнозначная запись умлаута
  assert.equal(checkPluralAnswer('Kuechen', byDe('die Küche')).ok, true);
  assert.equal(checkPluralAnswer('Baeuche', byDe('der Bauch')).ok, true);
  assert.equal(checkPluralAnswer('Koepfe', byDe('der Kopf')).ok, true);
});

test('ни один вариант с подменой или пропуском умлаута не засчитывается', () => {
  let checked = 0;
  for (const entry of VOCAB.filter(canAskPlural)) {
    const plural = String(entry.plural);
    if (!/[äöü]/.test(plural)) continue;
    const variants = new Set([
      plural.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u'),
      plural.replace(/ä/g, 'ö').replace(/ö/g, 'ü').replace(/ü/g, 'ä'),
    ]);
    for (const variant of variants) {
      if (!variant || variant === plural) continue;
      checked++;
      const res = checkPluralAnswer(variant, entry);
      assert.equal(res.ok, false, `${entry.de} → die ${plural}: принят вариант «${variant}»`);
    }
  }
  assert.ok(checked > 100, `слишком мало проверенных вариантов: ${checked}`);
});

test('подсказка про умлаут не дублирует au→äu как a→ä', () => {
  assert.deepEqual(detectUmlautShift('bauch', 'bäuche'), ['au→äu']);
  assert.deepEqual(detectUmlautShift('küche', 'küchen'), []);
  assert.deepEqual(detectUmlautShift('hand', 'hände'), ['a→ä']);
  assert.deepEqual(detectUmlautShift('saal', 'säle'), ['aa→ä']);
  const bauch = VOCAB.find((e) => e.de === 'der Bauch');
  assert.match(pluralHintFor(bauch).formula, /au→äu/);
  assert.doesNotMatch(pluralHintFor(bauch).formula, /a→ä/);
});

test('конструкторы записей: тип строкой и объектом с примером и подсказкой', async () => {
  const { w, p, ENTRY_TYPES } = await import('../js/data/helpers.js');
  const short = w('testwort', 'тестовое слово', 'klinik', 'A1', 'klinik_anamnese', 'adv');
  assert.equal(short.type, 'adv');
  assert.equal(short.ex, null);
  assert.equal(short.tip, '');

  const full = w('testwort', 'тестовое слово', 'klinik', 'A1', 'klinik_anamnese', {
    type: 'adj', exDe: 'Das ist ein Testwort.', exRu: 'Это тестовое слово.', tip: 'подсказка',
  });
  assert.equal(full.type, 'adj');
  assert.deepEqual(full.ex, { de: 'Das ist ein Testwort.', ru: 'Это тестовое слово.' });
  assert.equal(full.tip, 'подсказка');
  assert.equal(full.id, 'klinik_anamnese__testwort', 'id не должен зависеть от формы аргументов');

  const phrase = p('im Test', 'в тесте', 'klinik', 'A1', 'klinik_anamnese', {
    exDe: 'Im Test ist alles klar.', exRu: 'В тесте всё ясно.', tip: 'подсказка',
  });
  assert.equal(phrase.type, 'phrase');
  assert.deepEqual(phrase.ex, { de: 'Im Test ist alles klar.', ru: 'В тесте всё ясно.' });
  assert.equal(phrase.tip, 'подсказка');

  const legacy = p('im Test', 'в тесте', 'klinik', 'A1', 'klinik_anamnese', 'просто подсказка');
  assert.equal(legacy.tip, 'просто подсказка');
  assert.equal(legacy.ex, null);

  for (const entry of VOCAB) {
    assert.ok(ENTRY_TYPES.includes(entry.type), `недопустимый type у ${entry.id}: ${entry.type}`);
  }
});

test('примеры, попадавшие в type/tip, восстановлены в ex', () => {
  const seit = VOCAB.find((e) => e.de === 'seit');
  assert.equal(seit.type, 'word');
  assert.deepEqual(seit.ex, { de: 'Ich habe seit Montag Schmerzen.', ru: 'У меня боли с понедельника.' });
  assert.match(seit.tip, /Seit wann/);

  const gebiet = VOCAB.find((e) => e.de === 'auf dem Gebiet');
  assert.equal(gebiet.ex.de, 'Sie ist auf dem Gebiet der Inneren Medizin tätig.');
  assert.match(gebiet.tip, /в области медицины/);

  const karte = VOCAB.find((e) => e.de === 'die Krankenversichertenkarte vorlegen');
  assert.match(karte.ex?.de || '', /Krankenversichertenkarte/);
  assert.equal(karte.tip, '');

  for (const entry of VOCAB) {
    const tip = String(entry.tip || '');
    assert.equal(/^[A-ZÄÖÜ][^.!?]*\s[^.!?]*[.!?]$/.test(tip) && tip.length > 30, false, `в tip пример-предложение: ${entry.id}`);
  }
});

console.log('7. data/index.js и dialogues.js — поиск без умлаутов и перемешанные реплики');
test('filterEntries ищет без умлаутов (ae/oe/ue, a/o/u, ss и ё/е)', () => {
  assert.ok(filterEntries(VOCAB, { query: 'arzt' }).some((e) => e.de === 'der Arzt'));
  assert.ok(filterEntries(VOCAB, { query: 'aerzte' }).some((e) => e.de === 'der Arzt'));
  assert.ok(filterEntries(VOCAB, { query: 'schlussel' }).some((e) => e.de === 'der Schlüssel'));
  assert.ok(filterEntries(VOCAB, { query: 'schluessel' }).some((e) => e.de === 'der Schlüssel'));
  assert.ok(filterEntries(VOCAB, { query: 'Strasse' }).some((e) => e.de === 'die Straße'));
  assert.ok(filterEntries(VOCAB, { query: 'ребенок' }).some((e) => e.de === 'das Kind'));
});
test('в диалогах ok: true распределён по разным индексам (не всегда 0)', () => {
  const idxSet = new Set();
  for (const d of DIALOGUES) {
    for (const l of d.lines) {
      if (l.who !== 'ich') continue;
      const okIndices = l.choices.map((c, i) => (c.ok ? i : -1)).filter((i) => i >= 0);
      assert.equal(okIndices.length, 1, `в ${d.id} должна быть ровно 1 верная реплика`);
      idxSet.add(okIndices[0]);
    }
  }
  assert.ok(idxSet.size >= 3, `ok: true должен встречаться на всех позициях, найдены: ${[...idxSet]}`);
});

console.log('8. themes.js — ровно две исходные темы и миграция старых значений');
test('остаются night и paper; ward/light → paper, archive → night; мгновенное переключение nextThemeId', () => {
  assert.equal(THEMES.length, 2);
  assert.equal(DEFAULT_THEME, 'night');
  assert.equal(resolveTheme('night').id, 'night');
  assert.equal(resolveTheme('paper').id, 'paper');
  assert.equal(resolveTheme('light').id, 'paper');
  assert.equal(resolveTheme('ward').id, 'paper');
  assert.equal(resolveTheme('archive').id, 'night');
  assert.equal(resolveTheme('unknown').id, 'night');
  assert.equal(nextThemeId('night'), 'paper');
  assert.equal(nextThemeId('paper'), 'night');
  assert.equal(nextThemeId('light'), 'night');
  assert.equal(nextThemeId('ward'), 'night');
  assert.equal(nextThemeId('archive'), 'paper');
});

console.log('9. Дополнительные регрессии (краевые случаи ответа, мн. числа, миграции, грамматики)');
test('checkAnswer отвергает пустой ввод и мусор из пунктуации', () => {
  assert.equal(checkAnswer('', 'Arzt').status, 'empty');
  assert.equal(checkAnswer('   ', 'Arzt').status, 'empty');
  assert.equal(checkAnswer('!!!', 'Arzt').status, 'empty');
});
test('краевые случаи plural.js (aa→ä, -is→-en, только умлаут без окончания)', () => {
  const opSaal = VOCAB.find((e) => e.de === 'der Operationssaal');
  assert.equal(checkPluralAnswer('die Operationssäle', opSaal).ok, true);
  assert.equal(checkPluralAnswer('Operationssaele', opSaal).ok, true);
  assert.equal(checkPluralAnswer('Operationssaale', opSaal).reason, 'umlaut');
  assert.equal(checkPluralAnswer('Operationssaal', opSaal).reason, 'singular');

  const praxis = VOCAB.find((e) => e.de === 'die Praxis');
  assert.equal(checkPluralAnswer('Praxen', praxis).ok, true);
  assert.equal(checkPluralAnswer('Praxis', praxis).reason, 'singular');
  assert.equal(checkPluralAnswer('Prax', praxis).reason, 'suffix');

  const vater = VOCAB.find((e) => e.de === 'der Vater');
  assert.equal(checkPluralAnswer('Väter', vater).ok, true);
  assert.equal(checkPluralAnswer('Vaeter', vater).ok, true);
  assert.equal(checkPluralAnswer('Vater', vater).reason, 'singular');
});
test('LEGACY_ID_MAP не содержит циклов, и все цели присутствуют в BY_ID', () => {
  for (const [oldId, targetId] of Object.entries(LEGACY_ID_MAP)) {
    assert.ok(BY_ID[targetId], `цель миграции отсутствует в BY_ID: ${oldId} -> ${targetId}`);
    assert.equal(LEGACY_ID_MAP[targetId], undefined, `цикл в LEGACY_ID_MAP: ${oldId} -> ${targetId}`);
  }
});
test('g_weak_nouns исключает смешанно-слабые существительные; g_plural принимает ввод без die', () => {
  const weakRule = GRAMMAR_RULES.find((r) => r.id === 'g_weak_nouns');
  for (let i = 0; i < 200; i++) {
    const q = weakRule.gen();
    assert.ok(!q.prompt.includes('Muskel') && !q.prompt.includes('Schmerz'), `смешанно-слабое в g_weak_nouns: ${q.prompt}`);
  }
  const pluralRule = GRAMMAR_RULES.find((r) => r.id === 'g_plural');
  for (let i = 0; i < 40; i++) {
    const q = pluralRule.gen();
    assert.equal(checkPluralAnswer(q.entry.plural, q.entry).ok, true);
    assert.equal(checkPluralAnswer(q.answer, q.entry).ok, true);
    assert.equal(checkPluralAnswer(q.entry.stem, q.entry).ok, false);
  }
});
test('addCustomCard и importData очищают ведущее «die » в поле plural', () => {
  store.resetAll();
  const c = store.addCustomCard({ de: 'der Testbegriff', ru: 'понятие', article: 'der', plural: 'die Testbegriffe' });
  assert.equal(c.plural, 'Testbegriffe');
  store.importData(JSON.stringify({
    srs: {},
    custom: [{ id: 'custom__test2', de: 'die Testpille', ru: 'таблетка', article: 'die', plural: 'die Testpillen' }],
  }));
  assert.equal(store.getState().custom[0].plural, 'Testpillen');
  store.resetAll();
});

test('sw.js при активации удаляет только свои кэши', async () => {
  const fs = await import('node:fs/promises');
  const vm = await import('node:vm');
  const code = await fs.readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const version = code.match(/const VERSION = '([^']+)'/)[1];
  const cacheName = `deutsch-klinik-${version}`;
  const listeners = {};
  const deleted = [];
  const foreign = ['workbox-precache-other-app', 'portfolio-v2', 'some-other-app-cache'];
  const cachesMock = {
    keys: async () => [...foreign, 'deutsch-klinik-v1', cacheName],
    delete: async (key) => { deleted.push(key); return true; },
    open: async () => ({ addAll: async () => {}, put: async () => {}, match: async () => null }),
    match: async () => null,
  };
  const self = {
    addEventListener: (type, handler) => { listeners[type] = handler; },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
    registration: { scope: 'https://example.com/app/' },
    location: { origin: 'https://example.com' },
  };
  vm.runInNewContext(code, {
    self, caches: cachesMock, fetch: async () => ({ ok: false }), console,
    URL, Request, Response, Headers, setTimeout, Promise, Set, Map, JSON, Math, Date,
  });
  const waits = [];
  listeners.activate({ waitUntil: (promise) => waits.push(promise) });
  await Promise.all(waits);
  assert.deepEqual(deleted, ['deutsch-klinik-v1'], 'удалены чужие или текущий кэш');
  for (const name of foreign) assert.equal(deleted.includes(name), false, `удалён чужой кэш: ${name}`);
});

console.log('10. Избранное, приоритет и незавершённые сессии');
test('избранное независимо от SRS, migrируется и очищается только с своей карточкой', () => {
  store.resetAll();
  const id = VOCAB[0].id;
  store.toggleFavorite(id);
  store.getState().srs[id] = { state: 'review', step: 0, interval: 21, ease: 2.5, due: Date.now() + 1000, reps: 4, lapses: 0, last: Date.now() };
  assert.equal(store.isFavorite(id), true);
  assert.equal(isAnchored(store.getCardState(id)), true);
  store.schedule(id, 'good');
  assert.equal(store.isFavorite(id), true, 'SRS-оценка не должна снимать избранное');
  store.toggleFavorite(id);
  assert.equal(store.isFavorite(id), false);
  const [oldId, targetId] = Object.entries(LEGACY_ID_MAP)[0];
  store.importData(JSON.stringify({ srs: {}, favorites: [oldId, targetId, targetId, 42, '__proto__'] }));
  assert.deepEqual(store.getState().favorites, [targetId]);
  const custom = store.addCustomCard({ de: 'das Lieblingswort', ru: 'избранное слово' });
  store.toggleFavorite(custom.id);
  store.deleteCustomCard(custom.id);
  assert.equal(store.isFavorite(custom.id), false);
  store.resetAll();
});
test('фильтр «Избранные» и приоритет дают избранным заметное место', () => {
  const id = VOCAB[0].id;
  const only = filterEntries(VOCAB, { favorite: 'favorites', favorites: [id] });
  assert.equal(only.length, 1);
  assert.equal(only[0].id, id);
  assert.equal(filterEntries(VOCAB, { favorite: 'all', favorites: [] }).length, VOCAB.length);
  const sample = VOCAB.slice(0, 12);
  for (let i = 0; i < 30; i++) {
    const selected = selectPrioritizedEntries(sample, 4, new Set([id]));
    assert.equal(selected.length, 4);
    assert.ok(selected.some((entry) => entry.id === id), 'избранное не попало в подборку');
  }
  store.resetAll();
  store.toggleFavorite(id);
  const questions = buildQuestions('typing', sample, 1, {});
  assert.equal(questions[0]?.entryId, id, 'buildQuestions не учитывает избранное из store');
  store.resetAll();
});
test('активная сессия сохраняется без HTML и восстанавливает связь с карточкой', () => {
  store.resetAll();
  const entry = VOCAB[0];
  store.saveActiveSession('test:drill', {
    kind: 'drill', mode: 'quiz', title: 'Тест', idx: 0, correct: 1, answered: 1,
    questions: [{ kind: 'choice', prompt: 'Вопрос', options: ['а', 'б'], answer: 'а', entryId: entry.id, entry, promptHTML: '<img src=x onerror=alert(1)>' }],
    mistakes: [], locked: false,
  });
  const saved = store.getActiveSession('test:drill');
  assert.ok(saved);
  assert.equal(saved.questions[0].promptHTML, undefined);
  const restored = restoreQuestions(saved.questions, (id) => VOCAB.find((item) => item.id === id));
  assert.equal(restored[0].entry.id, entry.id);
  assert.equal(restored[0].answer, 'а');
  store.clearActiveSession('test:drill');
  assert.equal(store.getActiveSession('test:drill'), null);
  store.resetAll();
});
test('сохранённая сессия не дублирует карточку, а экспорт не содержит активных сессий', () => {
  store.resetAll();
  const entry = VOCAB.find((item) => item.ex?.de) || VOCAB[0];
  store.saveActiveSession('test:trim', {
    kind: 'drill', mode: 'build', title: 'Тест', idx: 0, correct: 0, answered: 0, mistakes: [],
    questions: [{ kind: 'build', prompt: 'Соберите фразу', answer: entry.de, tokens: entry.de.split(' '), entryId: entry.id, entry }],
  });
  const saved = store.getActiveSession('test:trim');
  assert.equal(saved.questions[0].entry, undefined, 'текст карточки продублирован в сохранении');
  const restored = restoreQuestions(saved.questions, (id) => VOCAB.find((item) => item.id === id));
  assert.equal(restored[0].entry.id, entry.id, 'карточка не восстановилась по entryId');
  const exported = JSON.parse(store.exportData());
  assert.equal(exported.activeSessions, undefined, 'активные сессии попали в файл прогресса');
  assert.equal(exported.version, 1);
  assert.ok(exported.settings && exported.stats && exported.srs, 'экспорт потерял блоки прогресса');
  store.resetAll();
});

test('служебные имена не используются как id карточек при восстановлении', () => {
  for (const id of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf']) {
    const clean = sanitizeQuestion({ kind: 'build', prompt: 'Вопрос', answer: 'Hallo Welt', tokens: ['Hallo', 'Welt'], entryId: id });
    assert.equal(clean.entryId, '', `служебный id сохранён: ${id}`);
    let lookupCalled = false;
    const restored = restoreQuestions([{ kind: 'build', prompt: 'Вопрос', answer: 'Hallo Welt', tokens: ['Hallo', 'Welt'], entryId: id }], () => { lookupCalled = true; return getEntry(id); });
    assert.equal(lookupCalled, false, `по служебному id выполнен lookup: ${id}`);
    assert.equal(restored.length, 0, `вопрос с служебным id не должен восстанавливаться: ${id}`);
  }
});

test('вписанные окончания сохраняются по позициям слов', () => {
  store.resetAll();
  store.saveActiveSession('test:endings', {
    kind: 'drill', mode: 'build', title: 'Сборка фразы', idx: 0, correct: 0, answered: 0, mistakes: [],
    questions: [{ kind: 'build', prompt: 'Соберите фразу', answer: 'Ich gehe', tokens: ['gehe', 'Ich'] }],
    buildUsedIdx: [1, 0], buildEndings: ['', 'e'],
  });
  const saved = store.getActiveSession('test:endings');
  assert.deepEqual(saved.buildUsedIdx, [1, 0]);
  assert.deepEqual(saved.buildEndings, ['', 'e'], 'пустое окончание потеряло свою позицию');
  store.clearActiveSession('test:endings');
  store.resetAll();
});

test('число незавершённых сессий ограничено, старые вытесняются', () => {
  store.resetAll();
  for (let i = 0; i < 20; i++) {
    store.saveActiveSession(`test:s${i}`, {
      kind: 'drill', mode: 'quiz', title: 'Тест',
      questions: [{ kind: 'type', prompt: 'Вопрос', answer: 'Antwort' }],
    });
  }
  const keys = Object.keys(store.getState().activeSessions);
  assert.equal(keys.length, 12, `слишком много сессий: ${keys.length}`);
  assert.equal(store.getActiveSession('test:s0'), null, 'самая старая сессия не вытеснена');
  assert.ok(store.getActiveSession('test:s19'), 'свежая сессия потерялась');
  store.resetAll();
});

test('усилители zu / sehr / so объяснены в подсказках и не подменяют друг друга', () => {
  // Подсказки — единственное место, где пользователь видит разницу между
  // «очень», «слишком» и «так», поэтому они обязаны её называть.
  const byDe = (de) => VOCAB.find((e) => e.de === de);
  const sehr = byDe('sehr');
  const zu = byDe('zu');
  const so = byDe('so');
  const zuSehr = byDe('zu sehr');
  const soSehr = byDe('so sehr');
  for (const [de, entry] of Object.entries({ sehr, zu, so, 'zu sehr': zuSehr, 'so sehr': soSehr })) {
    assert.ok(entry, `нет карточки «${de}»`);
    assert.ok(entry.tip.length > 40, `слишком короткая подсказка у «${de}»`);
    assert.ok(entry.ex?.de && entry.ex?.ru, `нет примера у «${de}»`);
  }
  assert.match(zu.tip, /слишком/i, 'zu не объяснено как «слишком»');
  assert.match(zu.tip, /sehr/i, 'zu не сравнивается с sehr');
  assert.match(sehr.tip, /очень/i);
  assert.match(sehr.tip, /zu/i, 'sehr не предупреждает о путанице с zu');
  assert.match(so.tip, /насколько|так/i, 'so не объяснено как «так/настолько»');
  assert.match(zuSehr.tip, /сильно/i, 'zu sehr не объяснено как «слишком сильно»');
  assert.match(soSehr.tip, /сильно/i, 'so sehr не объяснено как «так сильно»');
  // Значения не должны склеиваться: «слишком» и «очень» — разные слова.
  assert.notEqual(zu.ru, sehr.ru);
});

test('ловушки и один повтор сохраняются в незавершённой сессии', () => {
  store.resetAll();
  const question = {
    kind: 'build', prompt: 'Соберите фразу', answer: 'Hallo Welt',
    tokens: ['Welt', 'Hallo', 'die'], distractorTokens: ['die'],
    questionId: 'question-1', retryOf: 'question-1', isRetry: true,
    retryCount: 1, retryScheduled: true,
  };
  store.saveActiveSession('test:retry', {
    kind: 'drill', mode: 'build', title: 'Сборка', idx: 1, correct: 0, answered: 1,
    mistakes: [], retryBuildOnce: true, questions: [question],
  });
  const saved = store.getActiveSession('test:retry');
  assert.equal(saved.retryBuildOnce, true);
  assert.deepEqual(saved.questions[0].distractorTokens, ['die']);
  assert.equal(saved.questions[0].questionId, 'question-1');
  assert.equal(saved.questions[0].retryOf, 'question-1');
  assert.equal(saved.questions[0].isRetry, true);
  assert.equal(saved.questions[0].retryCount, 1);
  assert.equal(saved.questions[0].retryScheduled, true);
  const restored = restoreQuestions(saved.questions, () => null);
  assert.equal(restored[0].retryOf, 'question-1', 'повтор потерял связь с исходным вопросом');
  assert.deepEqual(restored[0].tokens, ['Welt', 'Hallo', 'die']);
  store.clearActiveSession('test:retry');
  store.resetAll();
});

test('в окне strong verb показывается перевод wehtun', () => {
  assert.match(getVerbTranslation('wehtun'), /болеть/);
  assert.match(getVerbTranslation('geschehen'), /происходить/);
  assert.match(getVerbTranslation('schließen'), /закрывать/);
  assert.match(getVerbTranslation('heißen'), /называться/);
});

console.log('12. word-import.js — импорт списка слов в словарь');
test('импорт: табуляция и перевод строки по умолчанию', () => {
  const { rows, skipped, duplicates } = parseWordList('der Befund\tрезультат обследования\nIch habe Schmerzen\tУ меня боли\n');
  assert.equal(rows.length, 2);
  assert.deepEqual(skipped, []);
  assert.deepEqual(duplicates, []);
  assert.equal(rows[0].de, 'der Befund');
  assert.equal(rows[0].ru, 'результат обследования');
  assert.equal(rows[0].article, 'der');
  assert.equal(rows[0].stem, 'Befund');
  assert.equal(rows[0].type, 'noun');
  assert.equal(rows[1].de, 'Ich habe Schmerzen');
  assert.equal(rows[1].type, 'phrase');
  assert.equal(rows[1].article, '');
});
test('импорт: запятая между словом и переводом, точка с запятой между карточками', () => {
  const { rows } = parseWordList('Hallo, привет; Tschüss, пока', { termSep: ',', cardSep: ';' });
  assert.deepEqual(rows.map((r) => [r.de, r.ru, r.type]), [['Hallo', 'привет', 'word'], ['Tschüss', 'пока', 'word']]);
});
test('импорт: свои разделители, CRLF и лишние пробелы', () => {
  const { rows } = parseWordList('  die Wunde  :  рана  \r\nder Zahn : зуб', { termSep: ':', cardSep: '\n' });
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].de, rows[0].ru], ['die Wunde', 'рана']);
  assert.equal(rows[1].article, 'der');
  assert.equal(rows[1].stem, 'Zahn');
});
test('импорт: строки без разделителя, пустые части и повторы не превращаются в карточки', () => {
  const { rows, skipped, duplicates } = parseWordList('nur ein Wort\nHallo\tпривет\nHallo\tпривет\n\tпусто');
  assert.deepEqual(rows.map((r) => r.de), ['Hallo']);
  assert.equal(skipped.length, 2, 'должны быть пропущены строка без разделителя и пустое слово');
  assert.equal(duplicates.length, 1, 'повтор внутри списка должен отсекаться');
  assert.match(skipped[0].reason, /нет разделителя/);
});
test('импорт: артикль распознаётся в любом регистре и не остаётся в основе', () => {
  assert.deepEqual(splitArticle('Die Wohnung'), { article: 'die', stem: 'Wohnung' });
  assert.deepEqual(splitArticle('der'), { article: '', stem: 'der' });
  assert.deepEqual(splitArticle('befund'), { article: '', stem: 'befund' });
  const { rows } = parseWordList('Das Bett\tкровать');
  assert.deepEqual([rows[0].de, rows[0].article, rows[0].stem, rows[0].type], ['das Bett', 'das', 'Bett', 'noun']);
});
test('импорт: варианты разделителей для интерфейса описаны значениями', () => {
  const term = Object.fromEntries(TERM_SEPARATORS.map((o) => [o.id, o.value]));
  const card = Object.fromEntries(CARD_SEPARATORS.map((o) => [o.id, o.value]));
  assert.equal(term.tab, '\t');
  assert.equal(term.comma, ',');
  assert.equal(card.newline, '\n');
  assert.equal(card.semicolon, ';');
  assert.equal(term.custom, '');
  assert.equal(card.custom, '');
});


console.log('14. Звёздочка избранного в общих карточках (ui/common.js)');
test('favoriteBtnHTML: без id кнопки нет, с id — состояние из избранного', () => {
  assert.equal(common.favoriteBtnHTML(''), '');
  assert.equal(common.favoriteBtnHTML(null), '');
  const id = 'basis__sehr';
  assert.equal(store.isFavorite(id), false);
  const off = common.favoriteBtnHTML(id);
  assert.ok(off.includes(`data-fav="${id}"`), 'в разметке нет id слова');
  assert.ok(off.includes('aria-pressed="false"'), 'выключенная звёздочка помечена неверно');
  assert.ok(!off.includes('active'), 'выключенная звёздочка подсвечена');
  assert.ok(off.includes('Добавить в избранное'), 'нет подписи для скринридера');
  store.toggleFavorite(id);
  const on = common.favoriteBtnHTML(id);
  assert.ok(on.includes('aria-pressed="true"'), 'избранное не отразилось в aria-pressed');
  assert.ok(on.includes('favorite-btn active'), 'избранное не подсвечено');
  assert.ok(on.includes('Убрать из избранного'), 'подпись не переключилась');
  assert.ok(on.includes('это слово') === false);
  assert.ok(common.favoriteBtnHTML(id, { label: 'это слово' }).includes('Убрать из избранного · это слово'), 'дополнительная подпись потерялась');
  store.toggleFavorite(id);
  assert.equal(store.isFavorite(id), false);
});
test('entryCardHTML: звёздочка появляется только по запросу', () => {
  const entry = { id: 'basis__sehr', de: 'sehr', ru: 'очень', article: '', stem: '', type: 'word', level: 'A0', topic: 'basis' };
  const plain = common.entryCardHTML(entry, {});
  assert.ok(!plain.includes('data-fav'), 'звёздочка появилась там, где её не просили');
  const withFav = common.entryCardHTML(entry, {}, { favorite: true });
  assert.equal((withFav.match(/data-fav=/g) || []).length, 1, 'звёздочка должна быть ровно одна');
  assert.ok(withFav.includes('data-fav="basis__sehr"'));
  // speakBtn остаётся на месте: звёздочка его не вытесняет.
  assert.ok(withFav.includes('data-speak'), 'кнопка озвучки потерялась');
});
console.log('13. Тренировка времён: направления, баланс, подсказки и их сохранение');
test('тренировка времён: направления, баланс четырёх времён и корректные формы', () => {
  const all = buildTenseRound('all', 'mixed');
  const everyday = buildTenseRound('alltag', 'mixed');
  const clinic = buildTenseRound('klinik', 'mixed');
  assert.equal(all.length, 32, 'общий раунд должен содержать 32 преобразования для 16 исходных фраз');
  assert.equal(everyday.length, 16);
  assert.equal(clinic.length, 16);
  assert.ok(everyday.every((q) => q.questionId.includes('everyday-')));
  assert.ok(clinic.every((q) => q.questionId.includes('clinic-')));
  for (const questions of [all, everyday, clinic]) {
    const counts = Object.fromEntries(Object.keys(GERMAN_TENSES).map((id) => [id, 0]));
    for (const q of questions) {
      const tense = Object.keys(GERMAN_TENSES).find((id) => q.grammarHint.title === `Почему здесь ${GERMAN_TENSES[id].label}`);
      assert.ok(tense, `неизвестное время в ${q.questionId}`);
      counts[tense]++;
      assert.equal(q.kind, 'type');
      assert.equal(q.strictAnswer, true);
      assert.equal(q.tokens, undefined, 'в режиме времён не должно быть набора плиток');

      assert.ok(q.grammarHint.rule.length > 80, 'нужно объяснение причины, а не только формула');
      assert.equal(q.grammarHintLocked, true);
      assert.equal(q.ruleId, `tense-${tense}`);
    }
    assert.ok(Object.values(counts).every((count) => count === questions.length / 4), 'в смешанном раунде времена должны распределяться поровну');
  }
  assert.equal(buildTenseRound('alltag', 'perfekt').length, 16);
  assert.ok(buildTenseRound('alltag', 'perfekt').every((q) => q.grammarHint.title.includes('Perfekt')));
  const samples = new Map([...all, ...buildTenseRound('klinik', 'perfekt'), ...buildTenseRound('klinik', 'plusquamperfekt')].map((q) => [q.questionId, q.answer]));
  assert.equal(samples.get('tense-clinic-measure-präteritum'), 'Die Pflegekraft maß den Blutdruck.');
  assert.equal(samples.get('tense-clinic-measure-perfekt'), 'Die Pflegekraft hat den Blutdruck gemessen.');
  assert.equal(samples.get('tense-clinic-measure-plusquamperfekt'), 'Bevor der Arzt kam, hatte die Pflegekraft den Blutdruck gemessen.');
  assert.equal(samples.get('tense-everyday-drive-plusquamperfekt'), 'Bevor es dunkel wurde, war er nach Hause gefahren.');
});

test('подсказки времени сохраняются при сериализации незавершённой сессии', () => {
  const question = buildTenseRound('klinik', 'plusquamperfekt')[0];
  const clean = sanitizeQuestion(question);
  assert.equal(clean.grammarHintLocked, true);
  assert.equal(clean.grammarHint.title, question.grammarHint.title);
  assert.equal(clean.grammarHint.rule, question.grammarHint.rule);
  assert.equal(clean.ruleId, question.ruleId);
  assert.equal(clean.ruleTitle, question.ruleTitle);
});

console.log('15. P0: сохранение настроек режимов и целостность журнала грамматики');
test('настройки режима времён переживают перезагрузку и экспорт/импорт', () => {
  const prevTrack = store.getSettings().tenseTrack;
  const prevFocus = store.getSettings().tenseFocus;
  try {
    store.setSetting('tenseTrack', 'klinik');
    store.setSetting('tenseFocus', 'perfekt');
    assert.equal(store.load().settings.tenseTrack, 'klinik', 'tenseTrack потерян при чтении localStorage');
    assert.equal(store.load().settings.tenseFocus, 'perfekt', 'tenseFocus потерян при чтении localStorage');
    const exported = store.exportData();
    store.importData(exported);
    assert.equal(store.getSettings().tenseTrack, 'klinik', 'tenseTrack потерян при импорте');
    assert.equal(store.getSettings().tenseFocus, 'perfekt', 'tenseFocus потерян при импорте');
  } finally {
    store.setSetting('tenseTrack', prevTrack ?? 'alltag');
    store.setSetting('tenseFocus', prevFocus ?? 'mixed');
  }
});
test('addGrammarMistake не увеличивает счётчик без валидного вопроса', () => {
  store.resetAll();
  store.addGrammarMistake('g_p0_regression', 'Тест', { prompt: 'Вопрос', answer: 'ja' });
  const before = store.getGrammarMistakes().g_p0_regression.count;
  assert.equal(before, 1);
  store.addGrammarMistake('g_p0_regression', 'Тест', { prompt: '', answer: '' });
  assert.equal(store.getGrammarMistakes().g_p0_regression.count, before, 'счётчик вырос без записи вопроса');
  store.resetAll();
});

console.log('16. P1: реестр незавершённых тренировок и сессии диалогов/чтения');
test('listActiveSessions отдаёт все сессии по свежести и убирает очищенные', () => {
  store.resetAll();
  assert.deepEqual(store.listActiveSessions(), [], 'реестр должен быть пуст после сброса');
  assert.equal(store.saveActiveSession('drill:quiz', {
    kind: 'drill', mode: 'quiz', title: 'Квиз',
    questions: [{ kind: 'choice', prompt: 'Как будет «врач»?', answer: 'der Arzt', options: ['der Arzt', 'die Ärztin'] }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
    backLabel: '', timed: false, seconds: 60, timeLeft: 60,
  }), true, 'drill-сессия не сохранилась');
  assert.equal(store.saveActiveSession('dialogue', {
    kind: 'dialogue', mode: 'dialogues', title: 'В регистратуре', entityId: 'd01',
    step: 2, total: 9, correct: 1, answered: 1,
    stream: [{ who: 'rezeption', de: 'Guten Tag!', ru: 'Добрый день!' }, { who: 'ich', de: 'Guten Tag!', ru: 'Добрый день!', ok: true }],
  }), true, 'диалоговая сессия не сохранилась');
  assert.equal(store.saveActiveSession('reading', {
    kind: 'reading', mode: 'reading', title: 'Текст', entityId: 't01',
    qi: 1, total: 3, qCorrect: 1, showTranslation: true, qAnswered: false, qPicked: null,
  }), true, 'читательская сессия не сохранилась');
  const list = store.listActiveSessions();
  assert.deepEqual(list.map((s) => s.key).sort(), ['dialogue', 'drill:quiz', 'reading'], 'реестр не содержит все сессии');
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i - 1].updatedAt >= list[i].updatedAt, 'сессии не отсортированы по свежести');
  }
  const dlg = list.find((s) => s.key === 'dialogue');
  assert.equal(dlg.entityId, 'd01', 'entityId диалога потерян');
  assert.equal(dlg.stream[1].ok, true, 'ок-flags реплик потеряны');
  store.clearActiveSession('dialogue');
  assert.ok(!store.listActiveSessions().some((s) => s.key === 'dialogue'), 'очищенная сессия осталась в реестре');
  store.resetAll();
});
test('sanitizeSession: диалоги/чтение требуют entityId и осмысленные данные', () => {
  assert.equal(
    sanitizeSession({ kind: 'dialogue', mode: 'dialogues', title: 'x', step: 1, stream: [{ who: 'arzt', de: 'Hallo' }] }),
    null, 'диалог без entityId принят',
  );
  assert.equal(
    sanitizeSession({ kind: 'dialogue', mode: 'dialogues', entityId: 'd01', stream: [] }),
    null, 'диалог без истории принят',
  );
  const dlg = sanitizeSession({
    kind: 'dialogue', mode: 'dialogues', entityId: 'd01', step: 3, total: 9, correct: 2, answered: 2,
    stream: [
      { who: 'arzt', de: 'Hallo', ru: 'Привет', ok: true },
      { de: 'без говорящего' },
      { who: 'ich', de: 'Ja', ru: 'Да', ok: false },
    ],
  });
  assert.equal(dlg.stream.length, 2, 'мусорная реплика не отфильтрована');
  assert.equal(dlg.stream[1].ok, false, 'флаг неверной реплики потерян');
  assert.equal(sanitizeSession({ kind: 'reading', mode: 'reading', qi: 1 }), null, 'чтение без entityId принято');
  const rd = sanitizeSession({ kind: 'reading', mode: 'reading', entityId: 't02', qi: 2, total: 4, qCorrect: 1, qAnswered: true, qPicked: 1 });
  assert.equal(rd.qi, 2, 'qi чтения потерян');
  assert.equal(rd.qPicked, 1, 'qPicked чтения потерян');
  assert.equal(
    sanitizeSession({ kind: 'reading', entityId: 't02', qi: 0, qPicked: -3 }).qPicked,
    null, 'отрицательный qPicked не сброшен',
  );
  const drill = sanitizeSession({ kind: 'drill', mode: 'quiz', title: 'Квиз', questions: [{ kind: 'choice', prompt: 'p', answer: 'a', options: ['a', 'b'] }] });
  assert.equal(drill.entityId, undefined, 'у drill-сессии не должно быть entityId');
});

console.log('17. P2: настройки навигации и сохранение фильтров');
test('настройки navCollapsed/bottomNav переживают санитизацию', () => {
  store.resetAll();
  store.setSetting('navCollapsed', ['Тренировки', 'Тренировки ', 42, '']);
  store.setSetting('bottomNav', ['quiz', 'home', 'quiz', 'bogus-mode']);
  const loaded = store.load().settings;
  assert.deepEqual(loaded.navCollapsed, ['Тренировки'], 'navCollapsed не очищен от мусора и дублей');
  assert.deepEqual(loaded.bottomNav, ['quiz', 'home', 'bogus-mode'], 'bottomNav: дубли не убраны на уровне стора');
  store.setSetting('bottomNav', null);
  assert.equal(store.load().settings.bottomNav, null, 'null (панель по умолчанию) не сохранился');
  store.setSetting('navCollapsed', 'не-массив');
  assert.deepEqual(store.load().settings.navCollapsed, [], 'строка вместо массива не сброшена к пустому');
  store.resetAll();
});
test('фильтры режимов: roundtrip без query, мусор отбрасывается, resetAll чистит ключ', () => {
  store.resetAll();
  assert.deepEqual(store.loadModeFilters(), {}, 'фильтры не пусты после сброса');
  store.saveModeFilters({
    quiz: { track: 'klinik', level: 'A1', topic: 'basis,klinik_personen', favorite: 'favorites', query: 'секретный запрос' },
    cards: { track: 5, level: null, topic: ['массив'], favorite: 'да' },
    broken: 'мусор',
  });
  const loaded = store.loadModeFilters();
  assert.equal(loaded.quiz.track, 'klinik', 'дорожка фильтра потеряна');
  assert.equal(loaded.quiz.topic, 'basis,klinik_personen', 'тема фильтра потеряна');
  assert.equal(loaded.quiz.favorite, 'favorites', 'избранное фильтра потеряно');
  assert.equal('query' in loaded.quiz, false, 'строка поиска не должна сохраняться');
  assert.deepEqual(loaded.cards, { track: 'all', level: 'all', topic: 'all', favorite: 'all' }, 'мусорные поля не приведены к all');
  assert.equal(loaded.broken, undefined, 'не-объектное значение фильтра принято');
  store.resetAll();
  assert.deepEqual(store.loadModeFilters(), {}, 'resetAll не очистил сохранённые фильтры');
});

console.log('18. P3: дневная цель, пропуск вопроса, разбор ошибок без карточки');
test('dailyGoal: по умолчанию выключена, диапазон ограничен 0–20', () => {
  store.resetAll();
  assert.equal(store.getSettings().dailyGoal, 0, 'дневная цель должна быть выключена по умолчанию');
  store.setSetting('dailyGoal', 4);
  assert.equal(store.load().settings.dailyGoal, 4, 'сохранённая цель потеряна');
  store.setSetting('dailyGoal', 999);
  assert.equal(store.load().settings.dailyGoal, 20, 'цель не ограничена сверху');
  store.setSetting('dailyGoal', -3);
  assert.equal(store.load().settings.dailyGoal, 0, 'отрицательная цель не сброшена');
  store.setSetting('dailyGoal', 'много');
  assert.equal(store.load().settings.dailyGoal, 0, 'мусорное значение цели не отсечено');
  store.resetAll();
});

test('recordRound/getTodayRounds: счётчик раундов переживает экспорт-импорт', () => {
  store.resetAll();
  assert.equal(store.getTodayRounds(), 0, 'счётчик не пуст после сброса');
  store.recordRound();
  store.recordRound();
  assert.equal(store.getTodayRounds(), 2, 'завершённые раунды не засчитаны');
  const exported = store.exportData();
  store.resetAll();
  assert.equal(store.getTodayRounds(), 0, 'счётчик не очищен сбросом');
  store.importData(exported);
  assert.equal(store.getTodayRounds(), 2, 'счётчик потерян при переносе прогресса');
  store.resetAll();
});

test('сессия drill: skippedIds санитизируется, ошибки без карточки сохраняют questionId', () => {
  const clean = sanitizeSession({
    kind: 'drill', mode: 'typing',
    questions: [
      { kind: 'type', answer: 'Haus', questionId: 'q1' },
      { kind: 'type', answer: 'Arzt', questionId: 'q2' },
    ],
    idx: 1,
    skippedIds: ['q1', ' __proto__ ', 42, null, 'q2'],
    mistakes: [
      { de: 'Haus', ru: 'дом', questionId: 'q1' },
      { de: 'Arzt', questionId: 'toString' },
      'мусор',
    ],
  });
  assert.deepEqual(clean.skippedIds, ['q1', 'q2'], 'мусор в skippedIds не отсечён');
  assert.equal(clean.mistakes.length, 2, 'мусорная ошибка не отсечена');
  assert.equal(clean.mistakes[0].questionId, 'q1', 'ошибка без карточки потеряла связь с заданием');
  assert.equal(clean.mistakes[0].entryId, '', 'entryId у ошибки без карточки не пуст');
  assert.equal(clean.mistakes[1].questionId, '', 'опасный questionId пропущен санитизацией');
});

console.log('19. Подсказки по артиклям (окончания)');
test('articleHintFor: суффиксы и начала слов дают подсказку только своего рода', () => {
  assert.match(articleHintFor('Zeitung', 'die'), /-ung/);
  assert.match(articleHintFor('Gesundheit', 'die'), /-heit/);
  assert.match(articleHintFor('Organismus', 'der'), /-ismus/);
  assert.match(articleHintFor('Lehrer', 'der'), /-er/);
  assert.match(articleHintFor('Woche', 'die'), /-e/);
  assert.match(articleHintFor('Gebäude', 'das'), /«ge-»/);
  assert.match(articleHintFor('Mädchen', 'das'), /-chen/);
  assert.match(articleHintFor('Dokument', 'das'), /-ment/);
  assert.equal(articleHintFor('Hund', 'der'), '');
  assert.equal(articleHintFor('Kind', 'das'), '');
  assert.equal(articleHintFor('Mutter', 'die'), '', 'die Mutter — исключение к -er, подсказки быть не должно');
  assert.equal(articleHintFor('Haus', 'das'), '', 'das Haus не должно получать der-подсказку по -us');
  assert.equal(articleHintFor('Milch', 'die'), '', 'die Milch не должна получать der-подсказку по -ich');
  assert.equal(articleHintFor('Messer', 'das'), '');
  assert.equal(articleHintFor('', 'der'), '');
  assert.equal(articleHintFor(null, 'der'), '');
  assert.equal(articleHintFor('Hund', 'foo'), '');
});

test('articleHintFor: ни одна подсказка корпуса не противоречит фактическому артиклю карточки', () => {
  let covered = 0;
  for (const e of VOCAB) {
    if (e.type !== 'noun' || e.pluralOnly || !['der', 'die', 'das'].includes(e.article)) continue;
    const t = articleHintFor(e.stem, e.article);
    if (!t) continue;
    covered++;
    assert.ok(t.endsWith(`${e.article} ${e.stem}.`), `подсказка противоречит карточке ${e.stem}`);
  }
  assert.ok(covered > 100, `подсказок слишком мало: ${covered}`);
});

test('подсказка проставляется обоими генераторами вопросов на артикль', () => {
  const withHint = VOCAB.find((e) => e.type === 'noun' && !e.pluralOnly && articleHintFor(e.stem, e.article));
  assert.ok(withHint, 'в корпусе нет существительного с подсказкой по окончанию');
  const q = makeChoice(withHint, 'article', VOCAB);
  assert.ok(q.articleHint, `у ${withHint.stem} подсказка должна существовать`);
  assert.equal(q.articleHint, articleHintFor(withHint.stem, withHint.article));
  const rule = GRAMMAR_RULES.find((r) => r.id === 'g_article');
  let grammarHint = '';
  for (let i = 0; i < 60 && !grammarHint; i++) {
    const gq = rule.gen();
    if (!gq?.articleHint) continue;
    const entry = BY_ID[gq.entryId];
    grammarHint = entry && gq.articleHint === articleHintFor(entry.stem, entry.article) ? gq.articleHint : 'MISMATCH';
  }
  assert.ok(grammarHint && grammarHint !== 'MISMATCH', 'генератор грамматики не проставил подсказку');
});


console.log('20. Автозвук вопроса не раскрывает ответ');
test('makeTyping: немецкий ответ не попадает в speak вопроса', () => {
  const noun = VOCAB.find((e) => e.type === 'noun');
  const phrase = VOCAB.find((e) => e.type === 'phrase') || noun;
  assert.ok(noun && phrase, 'нет подходящих карточек');
  for (const entry of [noun, phrase]) {
    const ruDe = makeTyping(entry, { direction: 'ru_de' });
    assert.ok(!ruDe.speak, 'ru_de: автозвук озвучил бы ответ');
    assert.equal(ruDe.speakAnswer, entry.de);
    const deRu = makeTyping(entry, { direction: 'de_ru' });
    assert.equal(deRu.speak, entry.de, 'de_ru: озвучка вопроса должна остаться');
  }
});

test('числовые вопросы не озвучивают ответ до выбора', () => {
  for (let i = 0; i < 40; i++) {
    const q = makeNumberQuestion();
    assert.ok(!q.speak, 'speak числового вопроса должен быть пуст');
    assert.equal(q.speakAnswer, q.answer);
  }
});

test('ни одно правило грамматики не кладёт ответ в speak вопроса', () => {
  for (const rule of GRAMMAR_RULES) {
    for (let i = 0; i < 12; i++) {
      const q = rule.gen();
      if (!q) continue;
      assert.ok(!q.speak || !norm(q.speak).includes(norm(q.answer)), `${rule.id}: speak раскрывает ответ`);
    }
  }
});

test('диктант, аудирование и форма мн. числа не пострадали', () => {
  const noun = VOCAB.find((e) => e.type === 'noun' && canAskPlural(e)) || VOCAB.find((e) => e.type === 'noun');
  const dict = makeDictation(noun);
  assert.ok(dict.speak && dict.dictation, 'диктант должен озвучивать текст задания');
  const listen = makeChoice(noun, 'listen', VOCAB);
  assert.equal(listen.speak, noun.de, 'аудирование должно озвучивать слово');
  const articleQ = makeChoice(noun, 'article', VOCAB);
  assert.ok(!articleQ.speak && articleQ.speakAnswer === noun.de, 'артикль: озвучка — только после ответа');
  const pluralQ = makeChoice(noun, 'plural', VOCAB);
  if (pluralQ) assert.equal(pluralQ.speakAnswer, `die ${noun.plural}`);
  const plural = makePluralTyping(noun);
  if (plural) assert.ok(!norm(plural.speak).includes(norm(plural.answer)), 'мн. число: в speak не должно быть ответа');
});


console.log('21. Свои тексты: добавление, санитизация, импорт-экспорт');
test('addCustomText: заголовок из текста, лимиты, сессия и удаление', () => {
  store.resetAll();
  const t1 = store.addCustomText({ body: '  Der Arzt kommt heute in die Klinik und untersucht den Patienten sehr genau.  ' });
  assert.ok(t1.id.startsWith('mytext_'), 'id должен начинаться с mytext_');
  assert.equal(t1.title, 'Der Arzt kommt heute in die…');
  assert.ok(t1.body.startsWith('Der Arzt'), 'текст должен обрезаться по краям');
  const t2 = store.addCustomText({ title: '  Mein   Tag ', body: 'Ich gehe zur Arbeit.' });
  assert.equal(t2.title, 'Mein Tag');
  assert.equal(store.listCustomTexts().length, 2);
  assert.equal(store.getCustomText(t1.id).body, t1.body);
  assert.throws(() => store.addCustomText({ body: '   ' }), /Вставьте немецкий текст/);
  assert.throws(() => store.addCustomText({ body: 'x'.repeat(30001) }), /слишком длинный/);
  store.saveActiveSession('reading', { kind: 'reading', mode: 'reading', title: t1.title, entityId: t1.id, qi: 0, total: 0, qCorrect: 0, showTranslation: false, qAnswered: false, qPicked: null });
  store.deleteCustomText(t2.id);
  assert.equal(store.listCustomTexts().length, 1);
  assert.equal(store.getCustomText(t2.id), null);
  store.deleteCustomText(t1.id);
  assert.equal(store.getActiveSession('reading'), null, 'сессия чтения удалённого текста должна очищаться');
  store.resetAll();
});

test('свои тексты переживают экспорт-импорт, мусор отсекается', () => {
  store.resetAll();
  store.addCustomText({ title: 'A', body: 'Guten Morgen, mein Name ist Anna.' });
  const data = JSON.parse(store.exportData());
  assert.ok(Array.isArray(data.customTexts) && data.customTexts.length === 1, 'экспорт должен включать customTexts');
  store.resetAll();
  assert.equal(store.listCustomTexts().length, 0);
  store.importData(JSON.stringify(data));
  assert.equal(store.listCustomTexts()[0].title, 'A');
  const dirty = {
    ...data,
    customTexts: [
      null,
      { id: 'hack', title: 'X', body: 'Этот текст не должен пройти проверку id.' },
      { id: 'mytext_ok1', title: 'B', body: 'Dritter Text über Klinik und Arzt für Anna.' },
      { id: 'mytext_ok1', title: 'дубль', body: 'Дубликат с тем же идентификатором.' },
      { id: 'mytext_big', title: 'C', body: 'x'.repeat(30001) },
    ],
  };
  store.importData(JSON.stringify(dirty));
  const texts = store.listCustomTexts();
  assert.equal(texts.length, 1, 'остаётся только валидная уникальная запись');
  assert.equal(texts[0].id, 'mytext_ok1');
  assert.equal(texts[0].title, 'B');
  store.resetAll();
});


console.log('22. Настраиваемые панели: быстрый доступ на главной');
test('quickAccess переживает санитизацию: null, дубли и кап 12', () => {
  store.resetAll();
  assert.equal(store.load().settings.quickAccess, null, 'по умолчанию quickAccess должен быть null');
  store.setSetting('quickAccess', ['reading', 'nope-mode', 'reading', 'cards']);
  assert.deepEqual(store.load().settings.quickAccess, ['reading', 'nope-mode', 'cards'], 'дубли должны убираться, неизвестные id на уровне стора остаются');
  const many = Array.from({ length: 15 }, (_, i) => `m${i}`);
  store.setSetting('quickAccess', many);
  assert.equal(store.load().settings.quickAccess.length, 12, 'список должен обрезаться до 12');
  store.setSetting('quickAccess', null);
  assert.equal(store.load().settings.quickAccess, null, 'null (плитки по умолчанию) не сохранился');
  store.resetAll();
});

test('DEFAULT_QUICK: плитки по умолчанию валидны и совпадают с прежним набором', () => {
  assert.deepEqual(DEFAULT_QUICK, ['cards', 'quiz', 'shadow', 'dialogues']);
  assert.ok(DEFAULT_QUICK.every((id) => NAV_IDS.has(id)), 'все плитки должны быть разделами из NAV');
  assert.ok(DEFAULT_BOTTOM.length >= 3 && DEFAULT_BOTTOM.length <= 7);
});

console.log(`\nМодульные тесты пройдены: ${passed}`);
