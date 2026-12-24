/**
 * Юнит-проверки чистой логики (без DOM). Запуск: npm run test:unit
 * Для store.js нужен localStorage до импорта — ставим мок заранее.
 */
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

let passed = 0;
const check = (label, fn) => {
  try { fn(); passed++; console.log('  ✓', label); }
  catch (e) { console.error('  ✕', label, '\n', e.stack || e); process.exitCode = 1; }
};

const { VOCAB } = await import('../js/data/index.js');
const { buildQuestions, makeTyping } = await import('../js/exercises.js');

console.log('1. Генератор упражнений');
await check('typing: направление de_ru не теряется в buildQuestions', () => {
  const qs = buildQuestions('typing', VOCAB.slice(0, 80), 10, { direction: 'de_ru' });
  assert.ok(qs.length >= 5, `мало вопросов: ${qs.length}`);
  assert.ok(qs.every((q) => q.prompt.startsWith('Переведите на русский')), qs.map((q) => q.prompt).join(' | '));
  assert.ok(qs.every((q) => q.answer === q.entry.ru));
});
await check('typing: без direction остаётся ru_de', () => {
  const qs = buildQuestions('typing', VOCAB.slice(0, 80), 10, {});
  assert.ok(qs.length >= 5);
  assert.ok(qs.every((q) => q.prompt.startsWith('Напишите по-немецки')));
  assert.ok(qs.every((q) => q.answer === q.entry.de));
});
await check('makeTyping de_ru: подсказка и ответ на русском', () => {
  const e = VOCAB.find((x) => x.de === 'der Arzt');
  const q = makeTyping(e, { direction: 'de_ru', withHint: true });
  assert.equal(q.answer, e.ru);
  assert.equal(q.hintWord, e.ru.split(' ')[0]);
});


console.log('\n2. Store: импорт, санитизация, scheduleNew');
const store = await import('../js/store.js');
await check('store: битый JSON и чужой объект отклоняются с понятной ошибкой', () => {
  assert.throws(() => store.importData('{"srs":'), /JSON/);
  assert.throws(() => store.importData('{"hello":1}'), /Deutsch Klinik/);
  assert.throws(() => store.importData('42'), /Deutsch Klinik/);
});
await check('store: поля неверного типа санитизируются, а не ломают состояние', () => {
  store.resetAll();
  const before = store.exportData();
  store.importData(JSON.stringify({
    srs: { x1: { state: 'review', interval: 5, ease: 2.5, due: 123, reps: 2, lapses: 0, step: 0, last: 1 }, bad: 'nope' },
    custom: { bad: 1 },
    doneLessons: {},
    settings: { rate: 'fast', theme: 42, autoSpeak: 'yes', newPerSession: 9999 },
    stats: { days: { '2026-01-01': { answers: '3', correct: 2, sessions: 1 } }, streak: -5 },
  }));
  const st = store.getState();
  assert.deepEqual(st.custom, []);
  assert.deepEqual(st.doneLessons, []);
  assert.equal(st.settings.rate, 0.85);
  assert.equal(st.settings.theme, 'dark');
  assert.equal(st.settings.autoSpeak, true);
  assert.equal(st.settings.newPerSession, 60);
  assert.equal(st.stats.days['2026-01-01'].answers, 3);
  assert.equal(st.stats.streak, 0);
  assert.equal(st.srs.x1.interval, 5);
  assert.equal(st.srs.bad, undefined);
  const bak = JSON.parse(mem.get('deutsch_klinik_state_v1_backup'));
  assert.equal(bak.version, 1);
  store.importData(before);
  assert.equal(store.getState().srs.x1, undefined);
});
await check('store: load восстанавливается из бэкапа при битой основной записи', () => {
  store.resetAll();
  mem.set('deutsch_klinik_state_v1_backup', JSON.stringify({ version: 1, srs: {}, stats: { streak: 7 } }));
  mem.set('deutsch_klinik_state_v1', '{broken');
  assert.equal(store.load().stats.streak, 7);
  store.resetAll();
});
await check('store: scheduleNew добавляет один раз и не трогает существующую карточку', () => {
  store.resetAll();
  assert.equal(store.scheduleNew('card1'), true);
  const due = store.getCardState('card1').due;
  assert.equal(store.scheduleNew('card1'), false);
  assert.equal(store.getCardState('card1').due, due);
});
await check('store: save при переполнении возвращает false вместо исключения', () => {
  const origSet = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  try { assert.equal(store.save(), false); }
  finally { globalThis.localStorage.setItem = origSet; }
  assert.equal(store.save(), true);
  store.resetAll();
});
console.log('\n3. SRS');
const { reviewCard, newCardState } = await import('../js/srs.js');
await check('srs: rng детерминирует интервал (превью == применение)', () => {
  const rev = { state: 'review', interval: 10, ease: 2.5, due: 0, reps: 3, lapses: 0, step: 0 };
  const a = reviewCard(rev, 'good', 1000000, () => 0.5);
  const b = reviewCard(rev, 'good', 1000000, () => 0.5);
  assert.equal(a.state.interval, b.state.interval);
  assert.equal(a.label, b.label);
  const lo = reviewCard(rev, 'good', 1000000, () => 0);
  const hi = reviewCard(rev, 'good', 1000000, () => 0.999);
  assert.ok(lo.state.interval <= a.state.interval && a.state.interval <= hi.state.interval);
});
await check('srs: неизвестная оценка бросает TypeError, а не уходит в easy', () => {
  assert.throws(() => reviewCard(newCardState(0), 'bogus', 0), TypeError);
  assert.throws(() => reviewCard({ state: 'review', interval: 3, ease: 2.5, due: 0, reps: 1, lapses: 0 }, '', 0), TypeError);
});
await check('srs: переходы new → learning → review и again из review', () => {
  const g1 = reviewCard(newCardState(1000), 'good', 1000).state;
  assert.equal(g1.state, 'learning'); assert.equal(g1.step, 1); assert.equal(g1.due, 1000 + 10 * 60000);
  const g2 = reviewCard(g1, 'good', 2000).state;
  assert.equal(g2.state, 'review'); assert.equal(g2.interval, 1);
  const again = reviewCard(g2, 'again', 3000);
  assert.equal(again.state.state, 'relearning'); assert.equal(again.state.lapses, 1);
  assert.match(again.label, /10 мин/);
});
await check('store.schedule с тем же rng даёт подпись как превью', () => {
  store.resetAll();
  store.schedule('srsCard', 'easy', () => 0.5);
  const preview = reviewCard(newCardState(0), 'easy', 0, () => 0.5);
  assert.equal(store.getCardState('srsCard').interval, preview.state.interval);
});
console.log('\n4. Exercises: полнота раундов');
const { makeChoice } = await import('../js/exercises.js');
await check('quiz из существительных всегда даёт ровно count вопросов', () => {
  const nouns = VOCAB.filter((e) => e.type === 'noun');
  for (let i = 0; i < 5; i++) assert.equal(buildQuestions('quiz', nouns, 12, {}).length, 12);
});
await check('build: все вопросы раунда действительно kind=build', () => {
  const qs = buildQuestions('build', VOCAB, 6, {});
  assert.equal(qs.length, 6);
  assert.ok(qs.every((q) => q.kind === 'build'), qs.map((q) => q.kind).join(','));
});
await check('candidates берутся из entries, а не из pool дистракторов', () => {
  const subset = VOCAB.filter((e) => ['der Arzt', 'der Müll'].includes(e.de));
  assert.equal(subset.length, 2);
  const qs = buildQuestions('quiz', subset, 2, { pool: VOCAB });
  assert.ok(qs.length >= 1);
  assert.ok(qs.every((q) => subset.some((e) => e.id === q.entryId)));
});
await check('существительное без мн. числа: нет «die -» в разборе', () => {
  const e = VOCAB.find((x) => x.de === 'der Müll');
  assert.equal(e.plural, '-');
  assert.ok(!makeChoice(e, 'ru_de', VOCAB).explain.includes('die -'));
  assert.ok(!makeChoice(e, 'article', VOCAB).explain.includes('die -'));
});
console.log('\n5. Грамматика: валидность генераторов');
const { GRAMMAR_RULES, accusativeForm } = await import('../js/data/grammar.js');
await check('grammar: у всех правил явный kind, опции уникальны, ответ среди опций', () => {
  for (const r of GRAMMAR_RULES) {
    for (let i = 0; i < 30; i++) {
      const q = r.gen();
      assert.ok(q, `${r.id}: gen вернул пусто`);
      assert.ok(['choice', 'type', 'build'].includes(q.kind), `${r.id}: нет явного kind (${q.kind})`);
      if (q.options) {
        assert.equal(new Set(q.options).size, q.options.length, `${r.id}: дубли опций ${JSON.stringify(q.options)}`);
        assert.ok(q.options.includes(q.answer), `${r.id}: ответ не среди опций`);
      }
    }
  }
});
await check('grammar: модальные глаголы без одинаковых кнопок (er≠дубль ich)', () => {
  const g = GRAMMAR_RULES.find((r) => r.id === 'g_modals');
  for (let i = 0; i < 100; i++) {
    const q = g.gen();
    assert.equal(new Set(q.options).size, q.options.length, JSON.stringify(q.options));
  }
});
await check('grammar: слабые маскулины в Akkusativ получают -(e)n', () => {
  assert.deepEqual(accusativeForm({ article: 'der', stem: 'Patient' }), { article: 'den', stem: 'Patienten' });
  assert.deepEqual(accusativeForm({ article: 'der', stem: 'Name' }), { article: 'den', stem: 'Namen' });
  assert.deepEqual(accusativeForm({ article: 'der', stem: 'Arzt' }), { article: 'den', stem: 'Arzt' });
  assert.deepEqual(accusativeForm({ article: 'die', stem: 'Leber' }), { article: 'die', stem: 'Leber' });
  assert.deepEqual(accusativeForm({ article: 'das', stem: 'Kind' }), { article: 'das', stem: 'Kind' });
});
console.log('\n6. Свои карточки');
await check('custom: чужой артикль в вводе срезается, основа без дубля артикля', () => {
  store.resetAll();
  const e = store.addCustomCard({ de: 'der Mann', ru: 'мужчина', article: 'die', type: 'noun', topic: 'alltag_personen' });
  assert.equal(e.de, 'die Mann');
  assert.equal(e.stem, 'Mann');
  const e2 = store.addCustomCard({ de: 'Befund', ru: 'результат', article: 'der', type: 'noun' });
  assert.equal(e2.de, 'der Befund');
  assert.equal(e2.stem, 'Befund');
});
await check('custom: пустые de/ru запрещены, id уникальны даже при пустом slug', () => {
  assert.throws(() => store.addCustomCard({ de: '  ', ru: 'x' }), /немецкое слово/);
  assert.throws(() => store.addCustomCard({ de: 'Hallo', ru: '' }), /перевод/);
  const a = store.addCustomCard({ de: 'привет', ru: 'hallo' });
  const b = store.addCustomCard({ de: 'пока', ru: 'tschüss' });
  assert.notEqual(a.id, b.id);
  store.resetAll();
});
console.log('\n7. Целостность данных');
const { BY_ID, TOPICS, TRACKS, LEVELS } = await import('../js/data/index.js');
const { VOCAB_ALLTAG } = await import('../js/data/vocab_alltag.js');
const { VOCAB_KLINIK } = await import('../js/data/vocab_klinik.js');
const { VOCAB_HEALTH_SYSTEM } = await import('../js/data/vocab_health_system.js');
const { LESSONS } = await import('../js/data/lessons.js');
const { DIALOGUES } = await import('../js/data/dialogues.js');
const { TEXTS } = await import('../js/data/texts.js');
await check('data: в исходных массивах словаря нет дублей id (до фильтра в index.js)', () => {
  const raw = [...VOCAB_ALLTAG, ...VOCAB_KLINIK, ...VOCAB_HEALTH_SYSTEM];
  assert.equal(raw.length, VOCAB.length);
  assert.equal(new Set(raw.map((e) => e.id)).size, raw.length, 'дубли id в исходниках словаря');
});
await check('data: все карточки валидны (темы/уровни/существительные)', () => {
  for (const e of VOCAB) {
    assert.ok(e.de?.trim() && e.ru?.trim(), `пустое слово: ${e.id}`);
    assert.ok(TOPICS[e.topic], `${e.id}: неизвестная тема ${e.topic}`);
    assert.ok(LEVELS.includes(e.level), `${e.id}: уровень ${e.level}`);
    assert.ok(TRACKS[e.track], `${e.id}: дорожка ${e.track}`);
    if (e.type === 'noun') {
      assert.ok(['der', 'die', 'das'].includes(e.article), `${e.id}: артикль`);
      assert.ok(e.de.startsWith(`${e.article} `) && e.de.endsWith(e.stem), `${e.id}: de/stem не согласованы`);
      assert.ok(typeof e.plural === 'string' && e.plural.length > 0, `${e.id}: plural`);
    }
  }
});
await check('data: все уроки ссылаются на существующие карточки, id уникальны', () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  for (const l of LESSONS) for (const id of l.items) assert.ok(BY_ID[id], `${l.id} -> отсутствует ${id}`);
});
await check('data: диалоги играбельны (первая реплика — собеседник, у «ich» ровно один верный вариант)', () => {
  for (const d of DIALOGUES) {
    assert.ok(d.lines.length >= 2, `${d.id}: мало реплик`);
    assert.notEqual(d.lines[0].who, 'ich', `${d.id}: первая реплика не может быть игрока`);
    for (const line of d.lines) {
      if (line.who === 'ich') {
        // У реплик игрока de/ru лежат в вариантах, а не в самой строке.
        assert.ok(line.choices?.length >= 2, `${d.id}: у реплики игрока <2 вариантов`);
        assert.equal(line.choices.filter((c) => c.ok).length, 1, `${d.id}: должен быть ровно один ok-вариант`);
        for (const c of line.choices) assert.ok(c.de?.trim() && c.ru?.trim(), `${d.id}: пустой вариант реплики игрока`);
      } else {
        assert.ok(line.de?.trim() && line.ru?.trim(), `${d.id}: пустая реплика ${line.who}`);
      }
    }
  }
});
await check('data: тексты — ключи extra встречаются в тексте и резолвятся, вопросы валидны', () => {
  const tokensOf = (body) => new Set(body.toLowerCase().split(/\s+/).map((w) => w.replace(/^[^a-zäöüß0-9]+|[^a-zäöüß0-9]+$/g, '')).filter(Boolean));
  for (const t of TEXTS) {
    const toks = tokensOf(t.body);
    for (const [k, v] of Object.entries(t.extra || {})) {
      assert.equal(k, k.trim().toLowerCase(), `${t.id}: ключ extra '${k}' с пробелом/регистром никогда не сматчится`);
      assert.ok(toks.has(k), `${t.id}: ключа extra '${k}' нет среди слов текста`);
      if (v) assert.ok(BY_ID[v], `${t.id}: extra '${k}' -> отсутствует карточка ${v}`);
    }
    for (const q of t.questions) {
      assert.ok(q.options.length >= 2 && q.correct >= 0 && q.correct < q.options.length, `${t.id}: битый вопрос`);
    }
  }
});
console.log(`\nПройдено юнит-проверок: ${passed}`);
