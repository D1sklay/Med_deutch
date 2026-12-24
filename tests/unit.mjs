/**
 * Модульные тесты (Node.js, без браузера) для ядра Deutsch Klinik:
 * answer.js, srs.js, store.js, audio.js, exercises.js, grammar.js.
 * Запуск: node tests/unit.mjs
 */
import assert from 'node:assert/strict';

// Минимальные моки браузерного окружения для модулей, читающих localStorage / window
const mem = new Map();
const localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
};
globalThis.localStorage = localStorage;
globalThis.window = {
  localStorage,
  navigator: {},
  speechSynthesis: { getVoices: () => [], cancel() {}, speak() {}, addEventListener() {} },
};
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };

const { norm, levenshtein, checkAnswer, expectedVariants, shuffleDifferent } = await import('../js/answer.js');
const { newCardState, reviewCard, isDue, isNewCard, isAnchored, cardStatus, summarize } = await import('../js/srs.js');
const store = await import('../js/store.js');
const audio = await import('../js/audio.js');
const { buildQuestions, makeBuild, makeNumberDrill, makeNumberQuestion, makePluralTyping, canAskPlural } = await import('../js/exercises.js');
const { pluralHintFor, checkPluralAnswer } = await import('../js/plural.js');
const { THEMES, resolveTheme, DEFAULT_THEME } = await import('../js/ui/themes.js');
const { VOCAB } = await import('../js/data/index.js');
const { GRAMMAR_RULES } = await import('../js/data/grammar.js');

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('  ✓', name);
};

console.log('1. answer.js — нормализация и проверка ответов');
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
test('допуск опечаток по длине слова', () => {
  assert.equal(checkAnswer('Hus', 'Haus').ok, true);      // 4 буквы → 1 опечатка
  assert.equal(checkAnswer('Arst', 'Arzt').ok, true);     // 5 букв → 1 опечатка
  assert.equal(checkAnswer('Arx', 'Arm').ok, false);     // 3 буквы → опечатки запрещены
  assert.equal(checkAnswer('Krankenhauz', 'Krankenhaus').ok, true); // 11 букв → 1–2 опечатки
  assert.equal(checkAnswer('Haus', 'Haus', { strict: true }).ok, true);
  assert.equal(checkAnswer('Hauz', 'Haus', { strict: true }).ok, false);
  assert.equal(levenshtein(norm('Straße'), norm('Strasse')), 0);
});

console.log('2. srs.js — SM-2 и статусы карточек');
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
test('new + hard переводит в learning, relearning + again даёт 1 мин', () => {
  const now = 1_700_000_000_000;
  const r1 = reviewCard(newCardState(now), 'hard', now);
  assert.equal(r1.state.state, 'learning');
  const r2 = reviewCard({ ...newCardState(now), state: 'relearning' }, 'again', now);
  assert.equal(r2.label, '1 мин');
  assert.equal(r2.state.state, 'relearning');
  const r3 = reviewCard({ ...newCardState(now), state: 'review', interval: 21 }, 'good', now);
  assert.equal(isAnchored(r3.state), true);
});

console.log('3. store.js — санитизация импорта, streak, enrollCard');
test('importData отвергает мусор и очищает повреждённые поля', () => {
  assert.throws(() => store.importData('{not json'));
  assert.throws(() => store.importData('[]'));
  const res = store.importData(JSON.stringify({
    srs: { x1: { state: 'invalid', ease: 999, interval: -5, due: -100 }, '': {} },
    mistakes: { m1: { count: -3, modes: ['quiz', 'quiz', 123] } },
    custom: [{ id: 'c1', de: 'das Testwort', ru: 'тест', article: 'das', track: 'bad', level: 'Z9', topic: 'bad' }, { de: '' }],
    settings: { rate: 99, newPerSession: 500, reviewPerSession: 0, theme: 'nope' },
  }));
  const st = store.getState();
  assert.equal(st.srs.x1.state, 'new');
  assert.equal(st.srs.x1.ease, 3.0);
  assert.equal(st.srs.x1.interval, 0);
  assert.equal(st.mistakes.m1.count, 1);
  assert.deepEqual(st.mistakes.m1.modes, ['quiz']);
  assert.equal(st.custom.length, 1);
  assert.equal(st.custom[0].track, 'klinik');
  assert.equal(st.custom[0].level, 'A1');
  assert.equal(st.settings.rate, 1.25);
  assert.equal(st.settings.newPerSession, 60);
  assert.equal(st.settings.reviewPerSession, 1);
  assert.equal(st.settings.theme, 'night');
  assert.ok(res && typeof res === 'object');
});
test('getStreak сбрасывается при пропуске дня и сохраняется сегодня/вчера', () => {
  const now = new Date(2026, 11, 24, 12, 0, 0);
  assert.equal(store.getStreak({ lastDay: '2026-12-24', streak: 4 }, now), 4);
  assert.equal(store.getStreak({ lastDay: '2026-12-23', streak: 4 }, now), 4);
  assert.equal(store.getStreak({ lastDay: '2026-12-21', streak: 4 }, now), 0);
});
test('addCustomCard создаёт уникальные ID, enrollCard сохраняет выученные review-карточки', () => {
  store.resetAll();
  const c1 = store.addCustomCard({ de: 'das Wort', ru: 'слово', article: 'das' });
  const c2 = store.addCustomCard({ de: 'das Wort', ru: 'слово 2', article: 'das' });
  assert.notEqual(c1, c2);
  // enrollCard на новой карточке записывает её, а на review с интервалом 14 дней — не затирает
  const rNew = store.enrollCard('basis__hallo');
  assert.equal(rNew.status, 'enrolled');
  const futureDue = Date.now() + 14 * 86400000;
  store.getState().srs['basis__hallo'] = { state: 'review', step: 0, interval: 14, ease: 2.5, due: futureDue, reps: 3, lapses: 0, last: Date.now() };
  const rSch = store.enrollCard('basis__hallo');
  assert.equal(rSch.status, 'scheduled');
  assert.equal(store.getCardState('basis__hallo').interval, 14);
});

console.log('4. audio.js — compareSpoken и germanVoices');
test('compareSpoken учитывает порядок слов и лишние слова-паразиты', () => {
  assert.equal(audio.compareSpoken('Ich gehe nach Haus', 'Ich gehe nach Haus').score, 100);
  assert.ok(audio.compareSpoken('Ich gehe nach Haus', 'Haus nach gehe Ich').score < 50);
  assert.equal(audio.compareSpoken('Ich gehe nach Haus', 'Ich gehe dann nach Haus').score, 100);
});
test('germanVoices распознаёт de, de-DE и de-AT', () => {
  window.speechSynthesis.getVoices = () => [
    { name: 'Plain', lang: 'de', localService: true },
    { name: 'DE', lang: 'de-DE', localService: true },
    { name: 'AT', lang: 'de-AT', localService: true },
    { name: 'EN', lang: 'en-US', localService: true },
  ];
  const list = audio.germanVoices();
  assert.equal(list.length, 3);
  assert.equal(list[0].lang, 'de-DE');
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
  // Если в выборке нет существительных, article/plural безопасно возвращают []
  assert.deepEqual(buildQuestions('article', sample.filter((e) => !e.article), 10, {}), []);
  assert.deepEqual(buildQuestions('plural', sample.filter((e) => !e.plural || e.plural === '-'), 10, {}), []);
  const longPhrase = VOCAB.find((e) => e.de.split(/\s+/).length >= 3);
  const b = makeBuild(longPhrase);
  assert.equal(b.kind, 'build');
  assert.ok(Array.isArray(b.tokens) && b.tokens.length >= 3);
  assert.notEqual(b.tokens.join(' '), b.answer);
  const nd = makeNumberDrill('time');
  assert.ok(nd && nd.answer);
  for (let i = 0; i < 30; i++) {
    const nq = makeNumberQuestion();
    assert.ok(nq.prompt && nq.answer, 'пустой вопрос в makeNumberQuestion');
  }
  const shuffled = shuffleDifferent(['der', 'die', 'das']);
  assert.equal(shuffled.length, 3);
});
test('все правила грамматики выдают валидные вопросы', () => {
  assert.equal(GRAMMAR_RULES.length, 11);
  for (const r of GRAMMAR_RULES) {
    for (let i = 0; i < 20; i++) {
      const q = r.gen();
      assert.ok(q.prompt && q.answer, `пустой вопрос в ${r.id}`);
      if (q.options) assert.ok(q.options.includes(q.answer), `нет ответа в вариантах ${r.id}`);
    }
  }
});

console.log('6. plural.js — сценарии мн. числа и проверка ввода');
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
  // Ни один сценарий не пустой и не спойлерит готовую форму мн. числа
  for (const e of VOCAB.filter(canAskPlural)) {
    const h = pluralHintFor(e);
    assert.ok(h.title && h.rule && h.formula, `пустая подсказка для ${e.id}`);
    assert.notEqual(h.kind, 'special', `нераспознанный сценарий для ${e.id}: ${e.article} ${e.stem} -> die ${e.plural}`);
  }
});
test('checkPluralAnswer принимает ввод с «die», без «die» и ae/oe/ue, ловит забытый умлаут и неверный артикль', () => {
  const arzt = VOCAB.find((e) => e.de === 'der Arzt');
  assert.equal(checkPluralAnswer('die Ärzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('Ärzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('die aerzte', arzt).ok, true);
  assert.equal(checkPluralAnswer('aerzte', arzt).ok, true);
  const noUml = checkPluralAnswer('Arzte', arzt);
  assert.equal(noUml.ok, false);
  assert.equal(noUml.reason, 'umlaut');
  const badArt = checkPluralAnswer('der Ärzte', arzt);
  assert.equal(badArt.ok, false);
  assert.equal(badArt.reason, 'article');
  assert.equal(checkPluralAnswer('die', arzt).ok, false);
  assert.equal(checkPluralAnswer('', arzt).status, 'empty');

  const behandelnder = VOCAB.find((e) => e.de === 'der behandelnde Arzt');
  assert.equal(checkPluralAnswer('behandelnde Ärzte', behandelnder).ok, true);
  assert.equal(checkPluralAnswer('die behandelnden Ärzte', behandelnder).ok, true);
  assert.equal(checkPluralAnswer('die behandelnde Ärzte', behandelnder).ok, true);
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

console.log('7. themes.js — ровно две исходные темы и миграция старых значений');
test('остаются night и paper; ward/light → paper, archive → night', () => {
  assert.equal(THEMES.length, 2);
  assert.equal(DEFAULT_THEME, 'night');
  assert.equal(resolveTheme('night').id, 'night');
  assert.equal(resolveTheme('paper').id, 'paper');
  assert.equal(resolveTheme('light').id, 'paper');
  assert.equal(resolveTheme('ward').id, 'paper');
  assert.equal(resolveTheme('archive').id, 'night');
  assert.equal(resolveTheme('unknown').id, 'night');
});

console.log(`\nМодульные тесты пройдены: ${passed}`);
