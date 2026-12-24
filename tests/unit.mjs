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

console.log(`\nПройдено юнит-проверок: ${passed}`);
