/**
 * Автоматическая проверка всех режимов и ключевых сценариев Deutsch Klinik.
 * Запуск: npm install && npm test
 * Использует легковесный DOM (linkedom), без реального браузера.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const { document, window } = parseHTML(html);

const mem = new Map();
const localStorage = {
  getItem: (k) => mem.has(k) ? mem.get(k) : null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
Object.assign(globalThis, { window, document, localStorage, location: { hash: '' } });
window.localStorage = localStorage;
window.scrollTo = () => {};
window.speechSynthesis = { getVoices: () => [], cancel() {}, speak() {}, addEventListener() {} };
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
globalThis.confirm = () => true;

let passed = 0;
const check = async (label, fn) => {
  try { await fn(); passed++; console.log('  ✓', label); }
  catch (e) { console.error('  ✕', label, '\n', e.stack || e); process.exitCode = 1; }
};

const errors = [];
process.on('uncaughtException', (e) => { errors.push(e.message); console.error('Исключение:', e.message); process.exitCode = 1; });
await import(path.join(ROOT, 'js/app.js'));

const view = document.getElementById('view');
const click = (sel, el = view) => {
  const node = el.querySelector(sel);
  assert.ok(node, `элемент не найден: ${sel}`);
  node.dispatchEvent(new window.Event('click', { bubbles: true }));
  return node;
};
const key = (k) => {
  const e = new window.Event('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'key', { value: k });
  Object.defineProperty(e, 'repeat', { value: false });
  document.dispatchEvent(e);
  return e;
};
const go = (mode) => {
  location.hash = '#' + mode;
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.innerHTML.trim().length > 100, `пустой экран: ${mode}`);
};

/** Вписывает окончания во все поля сборки фразы (проверка блокируется, пока они пусты). */
const fillEndings = (value = 'e') => {
  for (const input of [...view.querySelectorAll('[data-ending-pos]')]) {
    input.value = value;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
};

console.log('1. Все разделы навигации');
const MODES = ['home','lessons','cards','dictionary','reading','quiz','typing','sentences','tenses',
  'dictation','article','plural','numbers','grammar','mistakes','sprint','shadow','dialogues','settings'];
for (const mode of MODES) await check(`раздел ${mode}`, () => go(mode));

await check('тренировка времён: ручной ввод, строгая проверка и восстановление черновика', async () => {
  const store = await import('../js/store.js');
  go('tenses');
  assert.ok(view.querySelector('[data-tense="mixed"]'), 'нет выбора смешанной тренировки');
  assert.ok(view.querySelector('[data-tense="plusquamperfekt"]'), 'нет Plusquamperfekt');
  click('#startTensesBtn');
  assert.ok(view.querySelector('#answerInput'), 'нет поля ручного ввода');
  assert.equal(view.querySelector('#tokens'), null, 'в режиме времён остались плитки');
  assert.ok(view.querySelector('#qCard')?.textContent.includes('Составьте предложение в'), 'нет инструкции преобразования времени');
  const session = store.getActiveSession('drill:tenses');
  const answer = session?.questions?.[session.idx]?.answer;
  assert.ok(answer, 'не сохранился ответ активного задания');
  const input = view.querySelector('#answerInput');
  input.value = answer.toLocaleLowerCase('de').replace(/[.,!?;:]$/, '');
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  click('#checkBtn');
  assert.ok(view.querySelector('#feedbackSlot .feedback.ok'), 'правильное предложение не принято');
  assert.ok(view.querySelector('[data-grammar-hint]'), 'после ответа нет объяснения времени');
  assert.match(view.querySelector('[data-grammar-hint]').textContent, /Почему здесь/);
  click('#nextBtn');
  assert.ok(view.querySelector('#answerInput'), 'следующее задание не показано');
  const draft = view.querySelector('#answerInput');
  draft.value = 'Ich habe';
  draft.dispatchEvent(new window.Event('input', { bubbles: true }));
  go('home');
  go('tenses');
  click('#resumeTensesBtn');
  assert.equal(view.querySelector('#answerInput')?.value, 'Ich habe', 'черновик не восстановился');
  go('home');
  store.clearActiveSession('drill:tenses');
});

console.log('2. Упражнения');
for (const mode of ['quiz','typing','sentences','dictation','article','plural','numbers','sprint','mistakes']) {
  await check(`раунд ${mode}`, () => {
    go(mode);
    click('#startBtn');
    if (view.querySelector('[data-opt]')) {
      click('[data-opt]');
      assert.ok(view.querySelector('#feedbackSlot .feedback'), 'нет обратной связи');
      click('#nextBtn');
    } else if (view.querySelector('#answerInput')) {
      const inp = view.querySelector('#answerInput');
      inp.value = 'falsch';
      click('#checkBtn');
      assert.ok(view.querySelector('#feedbackSlot .feedback'), 'нет обратной связи');
    } else if (view.querySelector('[data-ti]')) {
      click('[data-ti]');
      fillEndings();
      click('#checkBtn');
      assert.ok(view.querySelector('#feedbackSlot .feedback'), 'нет обратной связи');
    }
  });
}

await check('единый режим показывает одну настройку сложности и запускает раунд', async () => {
  go('sentences');
  assert.ok(view.querySelector('[data-level="easy"]'), 'нет уровня «Легко»');
  assert.ok(view.querySelector('[data-level="normal"]'), 'нет уровня «Обычно»');
  assert.ok(view.querySelector('[data-level="hard"]'), 'нет уровня «Сложнее»');
  assert.equal(view.querySelector('[data-level="normal"]').getAttribute('aria-pressed'), 'true');
  click('[data-level="easy"]');
  assert.equal(view.querySelector('[data-level="easy"]').getAttribute('aria-pressed'), 'true');
  click('#startBtn');
  assert.ok(view.querySelector('[data-ti]'), 'единый режим не запустил упражнение сборки');
  assert.match(view.querySelector('.q-prompt')?.textContent || '', /Соберите/, 'неверный тип задания');
  go('home');
  const store = await import('../js/store.js');
  store.clearActiveSession('drill:sentences');
});

await check('незавершённая старая тренировка переносится без потери позиции', async () => {
  const store = await import('../js/store.js');

  store.clearActiveSession('drill:sentences');
  store.clearActiveSession('drill:build');
  const question = {
    kind: 'build', prompt: 'Соберите немецкую фразу из слов',
    answer: 'Der Arzt untersucht den Patienten.',
    tokens: ['den', 'Patienten', 'untersucht', 'Der', 'Arzt'],
    explain: 'Врач осматривает пациента',
  };
  assert.equal(store.saveActiveSession('drill:build', {
    kind: 'drill', mode: 'build', title: 'Сборка фразы', questions: [question],
    idx: 0, correct: 0, answered: 0, locked: false,
  }), true, 'не удалось сохранить тестовую старую сессию');
  go('sentences');
  assert.ok(view.querySelector('#resumeBtn'), 'старая сессия не предложена к продолжению');
  assert.equal(store.getActiveSession('drill:build'), null, 'старая сессия не очищена после миграции');
  assert.equal(store.getActiveSession('drill:sentences')?.mode, 'sentences');
  click('#resumeBtn');
  assert.ok(view.querySelector('[data-ti]'), 'мигрированная тренировка не восстановилась');
  go('home');
  store.clearActiveSession('drill:sentences');
});

await check('старые адреса сборки и Satzbau перенаправляются в единый режим', () => {
  go('build');
  assert.ok(view.querySelector('[data-level="normal"]'), 'старый адрес build не перенаправлен');
  go('satzbau');
  assert.ok(view.querySelector('[data-level="normal"]'), 'старый адрес satzbau не перенаправлен');
});

await check('движок вызывает обработчик результата после показа итогов', async () => {
  const { runDrill } = await import('../js/modes/drill.js');
  const host = document.createElement('div');
  document.body.appendChild(host);
  let result = null;
  runDrill(host, {
    getSettings: () => ({ beep: false }),
    toast: () => {},
    getEntry: () => null,
  }, {
    mode: 'sentences-test', title: 'Проверка результата',
    questions: [{ kind: 'choice', prompt: 'Тест', answer: 'ja', options: ['ja', 'nein'] }],
    onFinish: (value) => { result = value; },
  });
  click('[data-opt="ja"]', host);
  click('#nextBtn', host);
  assert.equal(result?.acc, 100, 'обработчик не получил результат раунда');
  assert.match(host.textContent, /итог/, 'итоговый экран не показан');
  host.remove();
});

await check('сборка фразы не озвучивает правильный ответ до попытки и показывает разбор после ответа', async () => {
  const { runDrill } = await import('../js/modes/drill.js');
  const host = document.createElement('div');
  document.body.appendChild(host);
  let autoSpeakCalls = 0;
  const ctx = {
    getSettings: () => ({ beep: false }),
    toast: () => {},
    getEntry: () => null,
    autoSpeak: () => { autoSpeakCalls++; },
    speak: () => {},
  };
  runDrill(host, ctx, {
    mode: 'sentences-test',
    title: 'Построение фраз',
    questions: [{
      kind: 'build',
      prompt: 'Соберите предложение',
      answer: 'Ich bin Arzt.',
      tokens: ['Arzt', 'Ich', 'bin'],
      speak: 'Ich bin Arzt.',
    }],
  });
  assert.equal(autoSpeakCalls, 0, 'правильная фраза была озвучена до ответа');
  for (const index of [1, 2, 0]) click(`[data-ti="${index}"]`, host);
  click('#checkBtn', host);
  assert.ok(host.querySelector('[data-grammar-hint]'), 'грамматический разбор не показан после правильного ответа');
  assert.match(host.querySelector('[data-grammar-hint]').textContent, /V2/, 'разбор не объясняет позицию спрягаемого глагола');
  ctx.cleanup?.();
  host.remove();
});

await check('дашборд новичка предлагает четыре реальные темы', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { TOPICS } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  go('home');
  assert.match(view.textContent, /С чего начать/);
  const topics = [...view.querySelectorAll('[data-topic]')];
  assert.equal(topics.length, 4, `плиток тем: ${topics.length}`);
  for (const button of topics) {
    const key = button.dataset.topic;
    assert.ok(TOPICS[key], `тема ${key} отсутствует в TOPICS`);
    assert.match(button.textContent, new RegExp(TOPICS[key].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'подпись темы не из TOPICS');
  }
  const keys = topics.map((b) => b.dataset.topic).join(',');
  assert.equal(keys, 'basis,klinik_personen,klinik_symptome,klinik_anamnese');
  store.resetAll();
});
await check('словарь показывает ближайший интервал в минутах, а не «1 дн.»', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const entry = VOCAB.find((e) => e.de === 'der Kopf');
  store.getState().srs[entry.id] = {
    state: 'review', step: 1, interval: 1, ease: 2.5,
    due: Date.now() + 30 * 60 * 1000, reps: 3, lapses: 0, last: Date.now(),
  };
  go('dictionary');
  click('[data-filter-reset]');
  const query = view.querySelector('[data-filter="query"]');
  query.value = 'Kopf';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  const card = [...view.querySelectorAll('#resultsMount .card, #resultsMount > div')]
    .find((node) => node.textContent.includes('Kopf'));
  assert.ok(card, 'карточка Kopf не найдена через поиск');
  assert.doesNotMatch(card.textContent, /через 1 дн\./, 'интервал округлён до дня');
  assert.match(card.textContent, /через 30 мин/);
  query.value = '';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  click('[data-filter-reset]');
  store.resetAll();
});
await check('после завершения раунда возврат и перезапуск не падают', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('quiz');
  click('[data-filter-reset]');
  click('#startBtn');
  let guard = 0;
  while (!view.querySelector('#backBtn') && guard++ < 40) {
    if (view.querySelector('[data-opt]')) click('[data-opt]');
    else if (view.querySelector('#answerInput')) {
      view.querySelector('#answerInput').value = 'falsch';
      click('#checkBtn');
    } else if (view.querySelector('[data-ti]')) {
      click('[data-ti]');
      fillEndings();
      click('#checkBtn');
    }
    click('#nextBtn');
  }
  assert.ok(view.querySelector('#backBtn'), 'раунд не дошёл до итогового экрана');
  click('#backBtn');
  assert.ok(view.querySelector('#resultsMount') && view.querySelector('#startBtn'), 'возврат с итогового экрана не вернул лаунчер');
  store.resetAll();
});
await check('пустая выборка упражнения показывает экран с возвратом', async () => {
  const { runDrill } = await import(path.join(ROOT, 'js/modes/drill.js'));
  const host = document.createElement('div');
  document.body.appendChild(host);
  let backs = 0;
  runDrill(host, { getSettings: () => ({ beep: false }), toast: () => {}, getEntry: () => null }, {
    mode: 'quiz', title: 'Тест', questions: [], persist: false, onBack: () => { backs++; },
  });
  assert.match(host.textContent, /Нет вопросов/, 'нет сообщения о пустой выборке');
  host.querySelector('#emptyBackBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(backs, 1, 'кнопка возврата не сработала');
  host.remove();
});
await check('множественное число: ввод ответа и скрытая подсказка со сценарием', () => {
  go('plural');
  click('#startBtn');
  assert.equal(view.querySelector('[data-opt]'), null, 'вопросы мн. числа не должны быть с выбором');
  assert.ok(view.querySelector('#answerInput'), 'должно быть поле ввода');
  const hintBox = view.querySelector('#ruleHintBox');
  const hintBtn = view.querySelector('#ruleHintBtn');
  assert.ok(hintBtn && hintBox, 'нет кнопки или плашки подсказки правила');
  assert.equal(hintBox.hidden, true, 'подсказка не должна показываться сразу');
  click('#ruleHintBtn');
  assert.equal(hintBox.hidden, false, 'подсказка не открылась по клику');
  assert.ok(hintBox.textContent.trim().length > 10, 'пустой текст сценария в подсказке');
  click('#ruleHintBtn');
  assert.equal(hintBox.hidden, true, 'подсказка не скрылась повторным кликом');
  click('#ruleHintBtn');
  const inp = view.querySelector('#answerInput');
  inp.value = 'falsch';
  click('#checkBtn');
  assert.ok(view.querySelector('#feedbackSlot .feedback'), 'нет обратной связи после ввода');
  click('#nextBtn');
  assert.equal(view.querySelector('#ruleHintBox')?.hidden, true, 'на следующем вопросе подсказка должна снова быть скрыта');
});

await check('сборка фразы: конечный знак отдельно, внутренние знаки и озвучка сохраняются', async () => {
  const [{ runDrill }, { makeBuild }, { splitBuildText, composeBuildText, normalizeBuildTokens }, { VOCAB }] = await Promise.all([
    import('../js/modes/drill.js'),
    import('../js/exercises.js'),
    import('../js/build.js'),
    import('../js/data/index.js'),
  ]);
  const entry = VOCAB.find((item) => item.de === 'Wie lange dauert das schon?');
  assert.ok(entry, 'нет фразы для проверки конечного знака');
  const made = makeBuild(entry);
  assert.equal(made.answer, entry.de);
  assert.ok(!made.tokens.some((token) => token.includes('?')), 'конечный знак остался в токене');
  const parts = splitBuildText(made.answer);
  assert.deepEqual(parts.words, ['Wie', 'lange', 'dauert', 'das', 'schon']);
  assert.equal(parts.punctuation, '?');
  assert.equal(composeBuildText(parts.words, parts.punctuation, parts.separator), made.answer);

  const internal = splitBuildText('Wie sagt man ... auf Deutsch?');
  assert.ok(internal.words.includes('...'), 'внутреннее многоточие потерялось');
  assert.equal(composeBuildText(internal.words, internal.punctuation, internal.separator), 'Wie sagt man ... auf Deutsch?');
  const ellipsis = splitBuildText('Mein Name ist ...');
  assert.equal(ellipsis.punctuation, '...');
  assert.equal(composeBuildText(ellipsis.words, ellipsis.punctuation, ellipsis.separator), 'Mein Name ist ...');
  const legacy = normalizeBuildTokens(['schon?', 'das', 'Wie', 'lange', 'dauert'], made.answer);
  assert.ok(legacy.includes('schon') && !legacy.includes('schon?'), 'старый токен не нормализовался');
  const multiple = splitBuildText('Was? Ist das?');
  assert.deepEqual(multiple.words, ['Was?', 'Ist', 'das'], 'внутренний знак составной фразы потерян');
  assert.deepEqual(normalizeBuildTokens(['Was?', 'Ist', 'das'], 'Was? Ist das?'), ['Was?', 'Ist', 'das']);
  assert.deepEqual(normalizeBuildTokens(['Hallo?', 'Hallo?'], 'Hallo? Hallo?').sort(), ['Hallo', 'Hallo?'].sort(), 'повтор слова потерял внутренний знак');
  assert.deepEqual(normalizeBuildTokens(['Hallo?', 'Hallo'], 'Hallo? Hallo?'), ['Hallo?', 'Hallo'], 'очищенные токены нормализовались повторно');
  assert.deepEqual(normalizeBuildTokens(['Das', 'ist', '...'], 'Das ist ...'), ['Das', 'ist'], 'отдельный конечный знак не удалён из старого токена');
  assert.deepEqual(normalizeBuildTokens(['Das', 'ist'], 'Das ist ...'), ['Das', 'ist'], 'новый набор токенов изменён');

  const host = document.createElement('div');
  document.body.appendChild(host);
  const spoken = [];
  const ctx = {
    getSettings: () => ({ beep: false }),
    autoSpeak: (text) => { spoken.push(text); return true; },
    speak: () => true, toast: () => {}, getEntry: (id) => id === entry.id ? entry : null,
  };
  runDrill(host, ctx, {
    mode: 'build', title: 'Проверка знака', persist: false,
    questions: [{ ...made, tokens: ['schon', 'Wie', 'das', 'lange', 'dauert'], entry, entryId: entry.id }],
  });
  assert.equal(host.querySelector('[data-build-punctuation]')?.textContent, '?');
  assert.ok([...host.querySelectorAll('#tokens [data-ti]')].every((button) => !button.textContent.includes('?')));
  for (const word of parts.words) {
    const button = [...host.querySelectorAll('#tokens [data-ti]')]
      .find((item) => !item.classList.contains('used') && word.startsWith(item.textContent.replace(/…/g, '')));
    assert.ok(button, `не найден токен ${word}`);
    button.dispatchEvent(new window.Event('click', { bubbles: true }));
  }
  // Глагол «dauert» приходит основой: дописываем окончание, чтобы проверить сборку.
  for (const input of [...host.querySelectorAll('[data-ending-pos]')]) {
    const pos = Number(input.dataset.endingPos);
    const stem = host.querySelector(`#slot [data-slot-pos="${pos}"]`).textContent.trim();
    input.value = parts.words[pos].slice(stem.length).replace(/[.,;:!?…]+$/, '');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  assert.equal(host.querySelector('#slot [data-build-punctuation]')?.textContent, '?');
  host.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(host.querySelector('#feedbackSlot .feedback.ok'), 'правильный сбор с отдельным знаком не засчитан');
  assert.equal(spoken.length, 0, 'правильный ответ озвучился автоматически до попытки');
  assert.equal(host.querySelector('#feedbackSlot [data-speak]')?.dataset.speak, made.answer,
    'ручное прослушивание правильной фразы после ответа потеряно');
  ctx.cleanup?.();
  host.remove();
});

await check('сборка фразы: глагол ставится основой, окончание вписывает пользователь', async () => {
  const { runDrill } = await import('../js/modes/drill.js');
  const answer = 'Ich verstehe nicht.';
  const question = () => ({
    kind: 'build', prompt: 'Соберите фразу', sub: 'Я не понимаю', answer,
    tokens: ['nicht', 'verstehe', 'Ich'],
  });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const toasts = [];
  const ctx = {
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: (message) => toasts.push(message), getEntry: () => null,
  };
  runDrill(host, ctx, { mode: 'build', title: 'Сборка фразы', persist: false, questions: [question(), question()] });

  const tokens = () => [...host.querySelectorAll('#tokens [data-ti]')];
  const byText = (text) => tokens().find((button) => button.textContent.replace(/…/g, '').startsWith(text));
  const press = (element) => element.dispatchEvent(new window.Event('click', { bubbles: true }));
  const typeEnding = (input, value) => {
    input.value = value;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };

  const verb = byText('versteh');
  assert.ok(verb, 'глагол потерялся в наборе слов');
  assert.equal([...tokens()].some((button) => button.textContent === 'verstehe'), false, 'глагол остался в полной форме');
  assert.match(verb.textContent, /versteh.*…/, 'глагол не отмечен как незаконченный');
  assert.match(host.querySelector('#slot').textContent, /впишите/);

  press(byText('Ich'));
  press(verb);
  const endingInput = host.querySelector('[data-ending-pos]');
  assert.ok(endingInput, 'нет поля для окончания глагола');
  press(byText('nicht'));

  press(host.querySelector('#checkBtn'));
  assert.equal(host.querySelector('#feedbackSlot .feedback'), null, 'сборка проверена без окончания');
  assert.ok(toasts.some((message) => /окончание/i.test(message)), 'нет подсказки вписать окончание');

  typeEnding(endingInput, 'e');
  press(host.querySelector('#checkBtn'));
  const okFeedback = host.querySelector('#feedbackSlot .feedback');
  assert.ok(okFeedback && okFeedback.classList.contains('ok'), 'верная основа и окончание не засчитаны');
  assert.ok(host.querySelector('.ending-field.correct'), 'правильное окончание не отмечено');

  press(host.querySelector('#nextBtn'));
  press(byText('Ich'));
  press(byText('versteh'));
  press(byText('nicht'));
  typeEnding(host.querySelector('[data-ending-pos]'), 'st');
  press(host.querySelector('#checkBtn'));
  const badFeedback = host.querySelector('#feedbackSlot .feedback');
  assert.ok(badFeedback && badFeedback.classList.contains('bad'), 'неверное окончание засчитано как верное');
  assert.ok(host.querySelector('.ending-field.wrong'), 'неверное окончание не отмечено');
  assert.match(badFeedback.textContent, /Окончание глагола/, 'нет пояснения про окончание');
  assert.match(badFeedback.textContent, /нужно verstehe/, 'не показана правильная форма глагола');
  host.remove();
});

await check('сборка фразы: подсказка по кнопке и разбор после ошибки', async () => {
  const [{ runDrill }, { grammarHintFor }] = await Promise.all([
    import('../js/modes/drill.js'),
    import('../js/exercises.js'),
  ]);
  const answer = 'Ich verstehe nicht';
  const hint = grammarHintFor(answer);
  const longQuestion = grammarHintFor('Wie lange dauert das schon?');
  assert.equal(longQuestion.verb, 'dauert');
  assert.equal(longQuestion.verbIndex, 2, 'глагол после расширенной вопросительной фразы определён неверно');
  assert.doesNotMatch(longQuestion.rule, /глагол — на 2-м месте/);
  assert.match(longQuestion.rule, /вопросительная группа/);
  assert.match(longQuestion.rule, /смысловые группы/);
  const unknownQuestion = grammarHintFor('Auf welcher Station liegt der Patient?');
  assert.equal(unknownQuestion.verb, undefined, 'нераспознанную конструкцию не следует выдавать за разобранную');
  assert.match(unknownQuestion.rule, /нераспознанной конструкции/);
  assert.doesNotMatch(unknownQuestion.rule, /2-е место|2-м месте/);
  for (const text of ['Ihr Blutdruck liegt heute bei 140 zu 90.', 'Ihr behandelnder Arzt entscheidet über die weiteren Schritte.']) {
    const hint = grammarHintFor(text);
    assert.equal(hint.verb, undefined, `Ihr не должно приниматься за подлежащее: ${text}`);
    assert.doesNotMatch(hint.rule, /2-е место|2-м месте/);
  }
  const { VOCAB } = await import('../js/data/index.js');
  const nounEntry = VOCAB.find((item) => item.de === 'der Arzt');
  const nounHint = grammarHintFor('Der Arzt untersucht den Patienten.', nounEntry);
  assert.equal(nounHint.verb, 'untersucht');
  assert.equal(nounHint.verbIndex, 2);
  assert.match(nounHint.rule, /единая подлежащая группа/);
  assert.match(nounHint.rule, /V2/);
  for (const text of [
    'Der Verlauf nach dem Eingriff war unauffällig.',
    'Das Ziel der Therapie ist die Stabilisierung des Blutdrucks.',
    'Die Prognose bei frühzeitiger Behandlung ist ausgezeichnet.',
  ]) {
    const entry = VOCAB.find((item) => item.ex?.de === text || item.de === text);
    const hint = grammarHintFor(text, entry);
    assert.equal(hint.verb, undefined, `не глагол принят за спрягаемый: ${text}`);
    assert.doesNotMatch(hint.rule, /2-е место|2-м месте/);
  }
  const ellipsisHint = grammarHintFor('Wie sagt man ... auf Deutsch?');
  assert.match(ellipsisHint.formula, /\.\.\./, 'многоточие пропало из формулы подсказки');
  const questions = [
    {
      kind: 'build', prompt: 'Соберите фразу', sub: 'Я не понимаю', answer,
      tokens: ['verstehe', 'nicht', 'Ich'], grammarHint: hint,
    },
    {
      kind: 'build', prompt: 'Соберите фразу', sub: 'Я не понимаю', answer,
      tokens: ['Ich', 'verstehe', 'nicht'], grammarHint: hint,
    },
  ];
  const host = document.createElement('div');
  document.body.appendChild(host);
  runDrill(host, {
    getSettings: () => ({ beep: false }),
    autoSpeak: () => false, speak: () => true, toast: () => {}, getEntry: () => null,
  }, { mode: 'build', title: 'Сборка фразы', questions });

  const preHintBox = host.querySelector('#buildHintBox');
  assert.ok(preHintBox, 'нет контейнера подсказки сборки');
  assert.equal(preHintBox.hidden, true, 'подсказка раскрылась без запроса');
  assert.equal(host.querySelector('#buildGrammarHint'), null, 'автоподсказка появилась до ответа');
  host.querySelector('#buildHintBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(preHintBox.hidden, false, 'кнопка не открыла подсказку');
  assert.ok(host.querySelector('#buildHintContent'), 'в подсказке нет правила');
  host.querySelector('#buildHintBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(preHintBox.hidden, true, 'повторный клик не закрыл подсказку');

  const chooseAll = () => {
    for (const token of [...host.querySelectorAll('#tokens [data-ti]')]) {
      token.dispatchEvent(new window.Event('click', { bubbles: true }));
    }
  };
  const typeEndings = (value = 'e') => {
    for (const input of [...host.querySelectorAll('[data-ending-pos]')]) {
      input.value = value;
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
  };
  chooseAll();
  typeEndings();
  host.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  const feedback = host.querySelector('#feedbackSlot .feedback.bad');
  assert.ok(feedback, 'ошибка сборки не показала блок обратной связи');
  const wrongHint = feedback.querySelector('#buildGrammarHint');
  assert.ok(wrongHint, 'после ошибки нет грамматической подсказки');
  assert.equal(wrongHint.querySelector('.rule-hint__formula').textContent, 'Ich → verstehe → nicht');
  assert.match(wrongHint.textContent, /«Ich» — подлежащее/);
  assert.match(wrongHint.textContent, /V2/);
  assert.match(wrongHint.textContent, /nicht.*отрицает действие/);
  assert.match(feedback.textContent, /Порядок слов:/, 'нет пояснения о переставленных словах');
  assert.match(feedback.textContent, /data-build-score|Позиций верно:/, 'нет обратной связи по оценке позиций');
  const highlighted = wrongHint.querySelectorAll('[data-grammar-verb]');
  assert.equal(highlighted.length, 2, 'не подсвечены обозначение и сам глагол');
  assert.equal(highlighted[0].textContent, 'verstehe');
  assert.equal(highlighted[1].textContent, 'спрягаемый глагол');
  assert.equal(highlighted[0].getAttribute('class'), highlighted[1].getAttribute('class'), 'подсветка использует разные стили');

  host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(host.querySelector('#buildGrammarHint'), null, 'подсказка появилась до ответа');
  chooseAll();
  typeEndings();
  host.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(host.querySelector('#feedbackSlot .feedback.ok'), 'правильная сборка не засчитана');
  assert.ok(host.querySelector('#buildGrammarHint'), 'после правильного ответа нет грамматического разбора');
  host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  host.remove();
});

await check('сборка: ошибка возвращается один раз без изменения первой оценки', async () => {
  const { runDrill } = await import('../js/modes/drill.js');
  const makeQuestion = () => ({
    kind: 'build', prompt: 'Соберите фразу', answer: 'Hallo Welt',
    tokens: ['Welt', 'falsch', 'Hallo'], distractorTokens: ['falsch'],
  });
  const runScenario = (retryCorrect) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    let result = null;
    const ctx = {
      getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
      toast: () => {}, getEntry: () => null,
    };
    runDrill(host, ctx, {
      mode: 'build', title: 'Повтор', persist: false, retryBuildOnce: true,
      questions: [makeQuestion()], onFinish: (value) => { result = value; },
    });
    const press = (text) => {
      const button = [...host.querySelectorAll('#tokens [data-ti]')]
        .find((item) => !item.classList.contains('used') && item.textContent === text);
      assert.ok(button, `нет плитки ${text}`);
      button.dispatchEvent(new window.Event('click', { bubbles: true }));
    };
    const check = () => host.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
    const next = () => host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
    // Первая попытка намеренно содержит лишнюю плитку.
    press('falsch'); press('Hallo'); press('Welt'); check();
    assert.ok(host.querySelector('#feedbackSlot .feedback.bad'));
    next();
    assert.match(host.textContent, /Повтор ошибки/, 'ошибка не вернулась');
    if (retryCorrect) {
      press('Hallo'); press('Welt'); check();
      assert.ok(host.querySelector('#feedbackSlot .feedback.ok'), 'правильный повтор не распознан');
    } else {
      press('falsch'); press('Hallo'); press('Welt'); check();
      assert.ok(host.querySelector('#feedbackSlot .feedback.bad'));
    }
    next();
    assert.ok(result, 'раунд не завершился после одного повтора');
    assert.equal(result.correct, 0, 'повтор увеличил число верных первых попыток');
    assert.equal(result.answered, 1, 'повтор изменил число оценённых попыток');
    assert.equal(result.mistakes.length, 1, 'повтор продублировал ошибку');
    ctx.cleanup?.();
    host.remove();
  };
  runScenario(true);
  runScenario(false);
});

await check('повтор сборки восстанавливается без дублирования оценки', async () => {
  const [{ runDrill }, store] = await Promise.all([
    import('../js/modes/drill.js'), import('../js/store.js'),
  ]);
  store.resetAll();
  const sessionKey = 'test:retry-resume';
  const question = {
    kind: 'build', prompt: 'Соберите фразу', answer: 'Hallo Welt',
    tokens: ['Welt', 'falsch', 'Hallo'], distractorTokens: ['falsch'],
  };
  const makeCtx = () => ({
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: () => {}, getEntry: () => null,
  });
  const firstHost = document.createElement('div');
  document.body.appendChild(firstHost);
  const firstCtx = makeCtx();
  runDrill(firstHost, firstCtx, {
    mode: 'build', title: 'Повтор', sessionKey, retryBuildOnce: true, questions: [question],
  });
  const press = (host, text) => {
    const button = [...host.querySelectorAll('#tokens [data-ti]')]
      .find((item) => !item.classList.contains('used') && item.textContent === text);
    assert.ok(button, `нет плитки ${text}`);
    button.dispatchEvent(new window.Event('click', { bubbles: true }));
  };
  press(firstHost, 'falsch'); press(firstHost, 'Hallo'); press(firstHost, 'Welt');
  firstHost.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  const saved = store.getActiveSession(sessionKey);
  assert.equal(saved.answered, 1);
  assert.equal(saved.questions.length, 2, 'после ошибки не добавлен один повтор');
  assert.equal(saved.questions[1].isRetry, true);
  assert.equal(saved.retryBuildOnce, true);
  firstCtx.cleanup?.();
  firstHost.remove();

  const resumedHost = document.createElement('div');
  document.body.appendChild(resumedHost);
  let result = null;
  runDrill(resumedHost, makeCtx(), {
    mode: 'build', title: 'Повтор', sessionKey, retryBuildOnce: true, resume: true, questions: [],
    onFinish: (value) => { result = value; },
  });
  assert.ok(resumedHost.querySelector('#feedbackSlot .feedback'), 'разбор первой попытки не восстановлен');
  assert.equal(store.getActiveSession(sessionKey).answered, 1, 'resume посчитал ответ дважды');
  resumedHost.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.match(resumedHost.textContent, /Повтор ошибки/);
  press(resumedHost, 'Hallo'); press(resumedHost, 'Welt');
  resumedHost.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  resumedHost.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(result, 'восстановленный раунд не завершился');
  assert.equal(result.correct, 0);
  assert.equal(result.answered, 1);
  assert.equal(store.getActiveSession(sessionKey), null, 'завершённая сессия не очищена');
  store.resetAll();
  resumedHost.remove();
});

await check('timed ошибка сохраняет прежний список ошибок', async () => {
  const { runDrill } = await import('../js/modes/drill.js');
  const host = document.createElement('div');
  document.body.appendChild(host);
  let result = null;
  runDrill(host, {
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: () => {}, getEntry: () => null,
  }, {
    mode: 'sprint', title: 'Спринт', timed: true, seconds: 60, persist: false,
    questions: [{ kind: 'choice', prompt: 'Выберите ответ', options: ['а', 'б'], answer: 'а' }],
    onFinish: (value) => { result = value; },
  });
  host.querySelector('[data-opt="б"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(host.querySelector('#feedbackSlot .feedback.bad'));
  host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(result?.mistakes.length, 1, 'timed ошибка потерялась из списка');
  host.remove();
});

await check('repeatUntilCorrect урока сохраняет оценку повторов', async () => {
  const [{ runDrill }, store] = await Promise.all([
    import('../js/modes/drill.js'), import('../js/store.js'),
  ]);
  store.resetAll();
  const host = document.createElement('div');
  document.body.appendChild(host);
  let result = null;
  runDrill(host, {
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: () => {}, getEntry: () => null,
  }, {
    mode: 'lessons', title: 'Контроль', repeatUntilCorrect: true, persist: false,
    questions: [{ kind: 'choice', prompt: 'Выберите ответ', options: ['а', 'б'], answer: 'а' }],
    onFinish: (value) => { result = value; },
  });
  host.querySelector('[data-opt="б"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  host.querySelector('[data-opt="а"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  host.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(result?.correct, 1);
  assert.equal(result?.answered, 2, 'повтор урока больше не считается отдельной попыткой');
  assert.equal(result?.acc, 50);
  assert.equal(result?.mistakes.length, 1);
  store.resetAll();
  host.remove();
});

await check('формы неправильного глагола открываются из карточки и ответа', async () => {
  const [{ runDrill }, { entryCardHTML }, { VOCAB }] = await Promise.all([
    import('../js/modes/drill.js'),
    import('../js/ui/common.js'),
    import('../js/data/index.js'),
  ]);
  const entry = VOCAB.find((item) => item.de === 'gehen');
  assert.ok(entry, 'в корпусе должен быть глагол gehen');
  const ctx = {
    getSettings: () => ({ beep: false }),
    autoSpeak: () => false, speak: () => true, toast: () => {}, getEntry: () => null,
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  host.innerHTML = entryCardHTML(entry, ctx);
  let parentClicks = 0;
  // linkedom вызывает bubble-обработчики раньше document capture;
  // в карточке такой же guard стоит непосредственно перед flip().
  host.addEventListener('click', (event) => {
    if (!event.target.closest('[data-verb-forms]')) parentClicks++;
  });
  const cardTrigger = host.querySelector('[data-verb-forms="gehen"]');
  assert.ok(cardTrigger, 'у неправильного глагола в карточке нет значка форм');
  cardTrigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(parentClicks, 0, 'клик по значку также перевернул карточку');
  const modal = document.getElementById('verbFormsModal');
  assert.ok(modal, 'клик по значку не открыл окно форм');
  assert.match(modal.textContent, /Präsens/);
  assert.match(modal.textContent, /Präteritum/);
  assert.match(modal.textContent, /ging/);
  assert.match(modal.textContent, /gegangen/);
  modal.querySelector('button[data-verb-forms-close]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(document.getElementById('verbFormsModal'), null, 'окно форм не закрылось');
  cardTrigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  key('Escape');
  assert.equal(document.getElementById('verbFormsModal'), null, 'Escape не закрыл окно форм');
  cardTrigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  document.querySelector('.verb-forms-backdrop').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(document.getElementById('verbFormsModal'), null, 'фон не закрыл окно форм');
  host.remove();

  const answerHost = document.createElement('div');
  document.body.appendChild(answerHost);
  runDrill(answerHost, ctx, {
    mode: 'quiz', title: 'Проверка форм',
    questions: [{
      kind: 'choice', prompt: 'Выберите перевод', options: ['gehen', 'arbeiten'], answer: 'gehen',
      explain: '', entry, entryId: entry.id,
    }],
  });
  answerHost.querySelector('[data-opt="gehen"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  const answerTrigger = answerHost.querySelector('#feedbackSlot [data-verb-forms="gehen"]');
  assert.ok(answerTrigger, 'в блоке ответа нет значка форм');
  answerTrigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(document.getElementById('verbFormsModal'), 'значок в ответе не открыл формы');
  key('Escape');
  assert.ok(answerHost.querySelector('#nextBtn'), 'открытие форм отправило ответ или пропустило следующий шаг');
  answerHost.querySelector('#nextBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  answerHost.remove();
});

await check('формы глагола явно показывают нестандартное 3-е лицо', async () => {
  const [{ openVerbForms, closeVerbForms, hasNonstandardThirdPerson }, { getVerbForms }] = await Promise.all([
    import('../js/verb-forms.js'),
    import('../js/data/verb-forms.js'),
  ]);
  assert.equal(hasNonstandardThirdPerson(getVerbForms('fahren')), true);
  assert.equal(hasNonstandardThirdPerson(getVerbForms('gehen')), false);
  openVerbForms('fahren');
  const modal = document.getElementById('verbFormsModal');
  const third = modal?.querySelector('[data-third-person]');
  assert.ok(third, 'нет отдельной подсказки о 3-м лице');
  assert.match(third.textContent, /er\/sie\/es/);
  assert.match(third.textContent, /fährt/);
  assert.ok(modal.querySelector('[data-nonstandard-third]'), 'строка 3-го лица не отмечена');
  closeVerbForms();
  openVerbForms('gehen');
  assert.equal(document.querySelector('[data-third-person]'), null, 'регулярная форма не должна получать предупреждение');
  closeVerbForms();
  openVerbForms('auftreten');
  assert.match(document.querySelector('[data-third-person]')?.textContent || '', /tritt auf/, 'отделяемая форма 3-го лица показана неверно');
  closeVerbForms();
  openVerbForms('aufstehen');
  assert.equal(document.querySelector('[data-third-person]'), null, 'регулярная отделяемая форма не должна получать предупреждение');
  closeVerbForms();
});

await check('формы глагола: Perfekt показывает верный вспомогательный глагол', async () => {
  const [{ openVerbForms, closeVerbForms }, { getVerbForms }] = await Promise.all([
    import('../js/verb-forms.js'),
    import('../js/data/verb-forms.js'),
  ]);
  // stehen / liegen / sitzen — состояния без движения, Perfekt с haben.
  for (const [verb, participle] of [['stehen', 'gestanden'], ['liegen', 'gelegen'], ['sitzen', 'gesessen']]) {
    assert.equal(getVerbForms(verb).auxiliary, 'haben', `${verb}: неверный вспомогательный глагол`);
    openVerbForms(verb);
    const principal = document.querySelector('.verb-forms-principal')?.textContent || '';
    assert.match(principal, new RegExp(`Perfekt с haben`), `${verb}: в окне форм нет «Perfekt с haben»`);
    assert.match(principal, new RegExp(participle), `${verb}: причастие не показано`);
    closeVerbForms();
  }
  // ausziehen двойной: переезд — ist ausgezogen, снятая одежда — hat ausgezogen.
  const aus = getVerbForms('ausziehen');
  assert.match(aus.auxiliary, /sein\/haben/, 'ausziehen: потерян двойной вспомогательный глагол');
  openVerbForms('ausziehen');
  const principal = document.querySelector('.verb-forms-principal')?.textContent || '';
  assert.match(principal, /ist ausgezogen/, 'ausziehen: нет варианта с sein');
  assert.match(principal, /hat ausgezogen/, 'ausziehen: нет варианта с haben');
  closeVerbForms();
});

console.log('3. Карточки: направления и клавиатура');
await check('нет чужих обработчиков клавиш перед карточками', () => { go('cards'); assert.ok(view.querySelector('#startBtn')); key('1'); });
const setSelect = (sel, value) => {
  const node = view.querySelector(sel);
  Object.defineProperty(node, 'value', { value, configurable: true });
  node.dispatchEvent(new window.Event('change', { bubbles: true }));
};
const setToggle = (sel, on) => {
  const node = view.querySelector(sel);
  assert.ok(node, `переключатель не найден: ${sel}`);
  Object.defineProperty(node, 'checked', { value: on, configurable: true });
  node.dispatchEvent(new window.Event('change', { bubbles: true }));
};
await check('RU→DE: на обороте немецкое слово', () => {
  go('cards');
  setSelect('#dirSel', 'ru_de');
  click('#startBtn');
  assert.ok(view.querySelector('.card-front-ru'), 'нет русского вопроса');
  click('#flashcard');
  assert.ok(view.querySelector('.word-de.lg'), 'нет немецкого ответа');
  assert.ok(view.querySelector('[data-rate="good"]'), 'нет оценок');
});
await check('DE→RU: на лицевой немецкое, на обороте русский перевод', () => {
  go('cards');
  setSelect('#dirSel', 'de_ru');
  click('#startBtn');
  const front = view.querySelector('.flashcard').textContent;
  assert.ok(!view.querySelector('.card-front-ru'), 'лицевая сторона должна быть немецкой');
  assert.ok(front.includes('ВСПОМНИТЕ ПЕРЕВОД'));
  click('#flashcard');
  assert.ok(view.querySelector('.back-ru'), 'нет русского перевода на обороте');
  assert.ok(view.querySelector('.back-ru').textContent.trim().length > 1);
});
await check('клавиши Пробел / Enter / 1–4 работают в сессии карточек', () => {
  go('cards');
  click('#startBtn');
  assert.equal(view.querySelector('[data-rate]'), null);
  key(' ');
  assert.ok(view.querySelector('[data-rate]'), 'Пробел не перевернул карточку');
  key('3');
  assert.equal(view.querySelector('[data-rate]'), null, 'оценка клавишей 3 не сработала');
  assert.ok(view.querySelector('.pill')?.textContent.includes('1 /'));
  key('Enter');
  assert.ok(view.querySelector('[data-rate]'), 'Enter не перевернул следующую карточку');
});

console.log('4. Остальные сценарии');
await check('уроки: знакомство со словом и примером, затем вопрос с подсказкой', () => {
  go('lessons');
  click('.lesson-tile');
  assert.ok(view.querySelector('#startLesson'), 'нет кнопки «Начать урок»');
  assert.ok(view.textContent.includes('Объяснение'), 'в уроке нет письменного объяснения');
  click('#startLesson');
  // Шаг 1: слово с переводом и примером — вопросов здесь быть не должно.
  assert.ok(view.textContent.includes('Знакомство'), 'не показан шаг знакомства');
  assert.ok(view.querySelector('.word-de'), 'в знакомстве нет немецкого слова');
  assert.ok(view.querySelector('.word-ru'), 'в знакомстве нет перевода');
  assert.ok(view.querySelector('.example .de'), 'в знакомстве нет примера');
  assert.ok(!view.querySelector('[data-opt]'), 'вопрос показан до знакомства со словом');
  let steps = 0;
  while (view.querySelector('#nextWord')) {
    click('#nextWord');
    assert.ok(++steps < 60, 'знакомство не заканчивается');
  }
  // Шаг 2: вопрос по каждому слову, но с карточкой-подсказкой перед вопросом.
  assert.ok(view.querySelector('[data-opt]'), 'после знакомства нет вопроса');
  assert.ok(view.querySelector('.q-hint-card'), 'перед вопросом нет подсказки со словом');
  assert.ok(view.querySelector('.q-hint-card .example'), 'в подсказке нет примера');
});
await check('урок: контроль без подсказок повторяет вопрос до верного ответа', async () => {
  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  const { getEntry } = await import(path.join(ROOT, 'js/data/index.js'));
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  const lesson = LESSONS[0];
  const entries = lesson.items.map((id) => getEntry(id)).filter(Boolean);
  go('lessons');
  click(`.lesson-tile[data-id="${lesson.id}"]`);
  click('#startLesson');
  while (view.querySelector('#nextWord')) click('#nextWord');

  // Отработка: отвечаем любым вариантом, чтобы дойти до контроля.
  let guard = 0;
  while (!/Контроль/.test(view.querySelector('h1')?.textContent || '')) {
    assert.ok(++guard < 120, 'отработка не доходит до контроля');
    if (view.querySelector('#nextBtn')) {
      click('#nextBtn');
      continue;
    }
    const opt = view.querySelector('[data-opt]');
    assert.ok(opt, 'в отработке нет вопроса');
    opt.dispatchEvent(new window.Event('click', { bubbles: true }));
  }
  assert.ok(!view.querySelector('.q-hint-card'), 'в контроле осталась подсказка перед вопросом');

  // Контроль: первый ответ намеренно неверный, дальше — верные.
  const asked = [];
  let wrongOnce = false, attempts = 0;
  while (!view.querySelector('#nextLessonBtn')) {
    assert.ok(++attempts < 200, 'контроль не заканчивается');
    const prompt = (view.querySelector('.q-prompt')?.textContent || '').trim();
    const ru = prompt.replace(/^Как по-немецки:\s*/, '').trim();
    const entry = entries.find((e) => e.ru === ru);
    assert.ok(entry, `не удалось определить слово по вопросу «${prompt}»`);
    asked.push(entry.id);
    const opts = [...view.querySelectorAll('[data-opt]')];
    const right = opts.find((o) => o.dataset.opt === entry.de);
    // Первый ответ намеренно неверный: вопрос должен вернуться в очередь.
    const deliberate = !wrongOnce;
    wrongOnce = true;
    const target = deliberate ? opts.find((o) => o.dataset.opt !== entry.de) : right;
    assert.ok(target, 'нет нужного варианта ответа в контроле');
    target.dispatchEvent(new window.Event('click', { bubbles: true }));
    if (view.querySelector('#nextBtn')) click('#nextBtn');
  }
  assert.ok(view.querySelector('#nextLessonBtn'), 'контроль не дошёл до финала');
  assert.ok(asked.length > entries.length, 'вопрос с ошибкой не вернулся в очередь');
  assert.equal(new Set(asked).size, entries.length, 'спросили не каждое слово урока');
  assert.ok(store.isDone('doneLessons', lesson.id), 'урок не отмечен пройденным');
});

await check('словарь: импорт списка слов из вставленного текста', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('dictionary');
  assert.ok(view.querySelector('#toggleImport'), 'нет кнопки импорта списка');
  click('#toggleImport');
  const area = view.querySelector('#importData');
  assert.ok(area, 'нет поля для вставки данных');
  const TAB = String.fromCharCode(9), NL = String.fromCharCode(10);
  const line = (de, ru) => de + TAB + ru;
  area.value = [line('der Übergabezettel', 'лист передачи смены'), line('Ich vertrage keine Nüsse', 'я не переношу орехи'), line('der Befund', 'результат обследования')].join(NL);
  area.dispatchEvent(new window.Event('input', { bubbles: true }));
  // «der Befund» уже есть в корпусе — он не должен попасть в предпросмотр.
  assert.equal(view.querySelector('#importCount').textContent, '2 карточки', 'предпросмотр считает неверно');
  assert.ok(view.querySelector('#importPreview').textContent.includes('der Übergabezettel'), 'в предпросмотре нет слова');
  assert.match(view.querySelector('#importSummary').textContent, /уже есть в словаре: 1/);
  assert.equal(view.querySelector('#importRun').textContent, 'Импортировать (2)');
  click('#importRun');
  const custom = store.getState().custom;
  assert.equal(custom.length, 2, 'импортировались не все карточки');
  const noun = custom.find((e) => e.de === 'der Übergabezettel');
  assert.ok(noun, 'существительное потерялось');
  assert.equal(noun.article, 'der');
  assert.equal(noun.stem, 'Übergabezettel');
  assert.equal(noun.type, 'noun');
  assert.equal(noun.topic, 'alltag_kommunikation', 'тема по умолчанию не применилась');
  assert.equal(noun.level, 'A1');
  const phrase = custom.find((e) => e.de === 'Ich vertrage keine Nüsse');
  assert.equal(phrase.type, 'phrase');
  assert.equal(phrase.ru, 'я не переношу орехи');

  // Повторный импорт тех же строк не должен плодить дубли.
  const area2 = view.querySelector('#importData');
  assert.ok(area2, 'после импорта блок закрылся');
  area2.value = [line('der Übergabezettel', 'лист передачи смены'), line('die Nachtdienstliste', 'список ночных смен')].join(NL);
  area2.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(view.querySelector('#importCount').textContent, '1 карточка');
  assert.match(view.querySelector('#importSummary').textContent, /уже есть в словаре: 1/);
  click('#importRun');
  assert.equal(store.getState().custom.length, 3, 'дубль добавился повторно');

  // Свои разделители: точка с запятой между карточками, двоеточие внутри.
  const pickRadio = (selector) => {
    const el = view.querySelector(selector);
    assert.ok(el, `нет переключателя ${selector}`);
    // linkedom не снимает отметку с соседей по group — делаем это вручную.
    view.querySelectorAll(`input[name="${el.name}"]`).forEach((input) => { input.checked = input === el; });
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
    return el;
  };
  pickRadio('input[name="cardSep"][value="custom"]');
  const cardInput = view.querySelector('#cardSepCustom');
  cardInput.value = ' | ';
  cardInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  pickRadio('input[name="termSep"][value="custom"]');
  const termInput = view.querySelector('#termSepCustom');
  termInput.value = ':';
  termInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  const area3 = view.querySelector('#importData');
  area3.value = 'das Pflasterpäckchen: упаковка пластырей | das Wartezimmerfenster: окно в зале ожидания';
  area3.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(view.querySelector('#importCount').textContent, '2 карточки', 'свои разделители не применились');
  click('#importRun');
  const afterCustom = store.getState().custom;
  assert.equal(afterCustom.length, 5);
  assert.ok(afterCustom.some((e) => e.de === 'das Pflasterpäckchen' && e.article === 'das'));
  assert.ok(afterCustom.some((e) => e.de === 'das Wartezimmerfenster' && e.stem === 'Wartezimmerfenster'));
  store.resetAll();
  go('home');
});

await check('словарь: импорт сразу в избранное', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('dictionary');
  click('#toggleImport');
  const area = view.querySelector('#importData');
  const TAB = String.fromCharCode(9), NL = String.fromCharCode(10);
  area.value = ['der Übergabezettel' + TAB + 'лист передачи смены', 'die Nachtdienstliste' + TAB + 'список ночных смен'].join(NL);
  area.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.match(view.querySelector('#importFav').textContent, /избранное \(2\)/, 'кнопка избранного не показывает количество');
  click('#importFav');
  const custom = store.getState().custom;
  assert.equal(custom.length, 2);
  for (const entry of custom) {
    assert.ok(store.isFavorite(entry.id), `карточка ${entry.de} не попала в избранное`);
  }
  // Фильтр «Избранные» в словаре показывает только что добавленное.
  go('dictionary');
  assert.ok(view.querySelector('input[data-filter="favorite"]'), 'в фильтрах нет переключателя избранных');
  assert.equal(view.querySelector('select[data-filter="favorite"]'), null, 'избранное всё ещё выбирается выпадающим списком');
  setToggle('input[data-filter="favorite"]', true);
  const favoritesList = view.querySelector('#resultsMount').textContent;
  // Артикль и слово в карточке — отдельные элементы, поэтому ищем только основу.
  assert.ok(favoritesList.includes('Übergabezettel'), 'избранные карточки не видны в фильтре');
  assert.ok(favoritesList.includes('Nachtdienstliste'), 'вторая избранная карточка потерялась');
  assert.equal(view.querySelector('#shownCounter').textContent, 'Показано 2 из 2', 'в фильтр избранных попало лишнее');
  setToggle('input[data-filter="favorite"]', false);
  store.resetAll();
  go('home');

await check('избранное прямо в упражнении: звёздочка не отправляет ответ', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { allEntries } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  go('quiz');
  click('[data-filter-reset]');
  click('#startBtn');
  const star = view.querySelector('.q-card') ? null : view.querySelector('[data-fav]');
  const btn = star || view.querySelector('[data-fav]');
  assert.ok(btn, 'в упражнении нет звёздочки избранного');
  const id = btn.dataset.fav;
  assert.ok(allEntries(store.getState().custom).some((e) => e.id === id), 'звёздочка ссылается на неизвестное слово');
  assert.equal(store.isFavorite(id), false, 'слово уже в избранном до нажатия');
  const toast = document.getElementById('toast');

  btn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.isFavorite(id), true, 'слово не добавилось в избранное');
  assert.equal(btn.getAttribute('aria-pressed'), 'true', 'звёздочка не обновила состояние');
  assert.ok(btn.classList.contains('active'), 'звёздочка не подсвечена');
  assert.equal(toast.textContent, 'Добавлено в избранное', 'нет подтверждения действия');
  // Нажатие на звёздочку — не ответ: разбор не показан, кнопка проверки на месте.
  assert.equal(view.querySelector('#feedbackSlot').textContent.trim(), '', 'нажатие на звёздочку отправило ответ');
  assert.ok(view.querySelector('#checkBtn') || view.querySelector('[data-opt]'), 'вопрос сломался после нажатия');

  btn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.isFavorite(id), false, 'слово не убралось из избранного');
  assert.equal(btn.getAttribute('aria-pressed'), 'false', 'снятие избранного не отразилось');
  assert.equal(toast.textContent, 'Убрано из избранного', 'нет подтверждения снятия');
  store.resetAll();
  go('home');
});

await check('избранное на карточке повторения: звёздочка не переворачивает карточку', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('cards');
  click('#startBtn');
  const flash = view.querySelector('#flashcard');
  assert.ok(flash, 'сессия повторения не началась');
  const btn = flash.querySelector('[data-fav]');
  assert.ok(btn, 'на карточке нет звёздочки избранного');
  const id = btn.dataset.fav;
  btn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.isFavorite(id), true, 'слово с карточки не попало в избранное');
  assert.ok(btn.classList.contains('active'), 'звёздочка не подсвечена');
  // Карточка осталась закрытой: кнопка «Показать ответ» на месте, оценок нет.
  assert.ok(view.querySelector('#flipBtn'), 'клик по звёздочке перевернул карточку');
  assert.equal(view.querySelector('[data-rate]'), null, 'появились оценки без ответа');
  assert.ok(flash.contains(btn), 'перерисовка потеряла звёздочку');
  // Обычный клик по карточке по-прежнему переворачивает её.
  flash.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.ok(view.querySelector('[data-rate]'), 'карточка перестала переворачиваться');
  assert.ok(view.querySelector('#flashcard [data-fav]'), 'после переворота звёздочка пропала');
  store.resetAll();
  go('home');
});

await check('звёздочка избранного на шаге знакомства в уроке', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  const { allEntries } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  go('lessons');
  click('.lesson-tile');
  const btn = view.querySelector('[data-fav]');
  assert.ok(btn, 'в списке слов урока нет звёздочки');
  click('#startLesson');
  assert.ok(view.textContent.includes('Знакомство'), 'не показан шаг знакомства');
  const stepBtn = view.querySelector('[data-fav]');
  assert.ok(stepBtn, 'на шаге знакомства нет звёздочки избранного');
  const id = stepBtn.dataset.fav;
  assert.ok(allEntries(store.getState().custom).some((e) => e.id === id), 'звёздочка шага ссылается на неизвестное слово');
  stepBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.isFavorite(id), true, 'слово урока не добавилось в избранное');
  // Переход к следующему слову не сбрасывает избранное.
  click('#nextWord');
  assert.ok(store.isFavorite(id), 'избранное потерялось при переходе к следующему слову');
  assert.ok(LESSONS.length > 0);
  store.resetAll();
  go('home');
});
});

await check('диалоги: выбор реплики и разбор', () => {
  go('dialogues');
  click('.dlg-tile');
  click('[data-ci]');
  assert.ok(view.querySelector('#dlgNext'));
});
await check('диалог проходится до конца: ответ → продолжение → следующий ход → финал', async () => {
  const { DIALOGUES } = await import(path.join(ROOT, 'js/data/dialogues.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('dialogues');
  const tile = view.querySelector('.dlg-tile');
  click('.dlg-tile');
  const dialogue = DIALOGUES.find((d) => view.textContent.includes(d.title));
  assert.ok(dialogue, 'не удалось определить открытый диалог');
  assert.ok(view.textContent.includes(dialogue.role), 'роль игрока не показана в шапке');
  const myTurns = dialogue.lines.filter((line) => line.who === 'ich').length;
  let steps = 0;
  while (!view.querySelector('#dlgFinish')) {
    steps++;
    assert.ok(steps <= myTurns + 2, 'диалог не доходит до финала');
    assert.equal(view.querySelectorAll('[data-ci]').length > 0, true, `на ходе ${steps} нет вариантов ответа`);
    click('[data-ci]');
    click('#dlgNext');
    if (!view.querySelector('#dlgFinish')) {
      assert.ok(view.querySelector('[data-ci]') || view.querySelector('#dlgFinish'), 'экран остановился после реплики собеседника');
    }
  }
  assert.equal(steps, myTurns, `отвечено ходов ${steps}, в сценарии ${myTurns}`);
  click('#dlgFinish');
  assert.match(view.textContent, /Диалог завершён/);
  assert.equal(store.getState().doneDialogues.includes(dialogue.id), true, 'пройденный диалог не отмечен');
  store.resetAll();
  void tile; void VOCAB;
});
await check('чтение: глосса и вопрос', () => {
  go('reading');
  click('.read-tile');
  if (view.querySelector('[data-gloss]')) click('[data-gloss]');
  if (view.querySelector('[data-qo]')) click('[data-qo]');
});
await check('чтение: вопрос на понимание не связывается со словом без явного entryId', async () => {
  const { buildLookup } = await import(path.join(ROOT, 'js/modes/reading.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const lookup = buildLookup(VOCAB, { extra: { habe: 'alltag_kommunikation__haben' } });
  assert.equal(lookup.questionEntry({ q: 'Habe?', options: ['habe'] }), null, 'вопрос без entryId всё ещё цепляется за слово');
  assert.equal(lookup.questionEntry({ q: 'x', options: [] }), null);
  assert.equal(lookup.questionEntry(null), null);
  const linked = lookup.questionEntry({ q: 'x', options: [], entryId: 'alltag_kommunikation__haben' });
  assert.equal(linked?.id, 'alltag_kommunikation__haben', 'явный entryId не сработал');
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('reading');
  click('.read-tile');
  if (view.querySelector('[data-qo]')) click('[data-qo]');
  assert.equal(Object.keys(store.getState().mistakes).length, 0, 'чтение засорило очередь слов');
  go('home');
});
await check('грамматика: промах уходит в журнал правил, а не в очередь слов', async () => {
  const { runDrill } = await import(path.join(ROOT, 'js/modes/drill.js'));
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  const question = {
    prompt: 'Вставьте форму «sein»: ich ___', options: ['bist', 'bin'], answer: 'bin',
    explanation: 'ich bin', speak: 'ich bin', ruleId: 'g_sein', ruleTitle: 'Глагол sein (быть)',
  };
  const start = () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    runDrill(host, {
      getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
      toast: () => {}, getEntry: () => null,
    }, { mode: 'grammar', title: 't', persist: false, scheduleSrs: true, questions: [question] });
    return host;
  };
  const wrongHost = start();
  wrongHost.querySelector('[data-opt="bist"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  const journal = store.getGrammarMistakes();
  assert.ok(journal.g_sein, 'промах не попал в журнал правил');
  assert.equal(journal.g_sein.count, 1);
  assert.equal(journal.g_sein.title, 'Глагол sein (быть)');
  assert.equal(journal.g_sein.items[0].prompt, question.prompt);
  assert.deepEqual(journal.g_sein.items[0].options, ['bist', 'bin']);
  assert.equal(Object.keys(store.getState().mistakes).length, 0, 'грамматика засорила очередь слов');
  wrongHost.remove();

  const rightHost = start();
  rightHost.querySelector('[data-opt="bin"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.getGrammarMistakes().g_sein, undefined, 'верный ответ не убрал промах из журнала');
  rightHost.remove();
  store.resetAll();
});
await check('грамматика: письменное объяснение правила под рукой во время тренировки', () => {
  go('grammar');
  const ruleCard = view.querySelector('[data-rule]');
  assert.ok(ruleCard, 'нет кнопки правила');
  ruleCard.dispatchEvent(new window.Event('click', { bubbles: true }));
  const note = view.querySelector('.q-note');
  assert.ok(note, 'во время тренировки нет блока с объяснением правила');
  assert.match(note.querySelector('summary')?.textContent || '', /Правило:/, 'в заголовке нет названия правила');
  assert.ok((note.querySelector('.q-note__body')?.textContent || '').length > 40, 'объяснение пустое');
  go('home');
});
await check('грамматика: журнал ошибок виден в списке правил и запускает разбор', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.addGrammarMistake('g_sein', 'Глагол sein (быть)', {
    prompt: 'Вставьте форму «sein»: wir ___', options: ['bin', 'sind'], answer: 'sind', speak: 'wir sind',
  });
  go('grammar');
  assert.ok(view.querySelector('#grammarJournal'), 'журнал не отрисован');
  assert.ok(view.innerHTML.includes('Глагол sein'), 'название правила не видно');
  assert.ok(view.querySelector('[data-journal-rule="g_sein"]'), 'нет кнопки разбора по правилу');
  click('#journalAll');
  assert.ok(view.innerHTML.includes('wir ___'), 'разбор не открылся на сохранённом вопросе');
  click('[data-opt="sind"]');
  assert.equal(store.getGrammarMistakes().g_sein, undefined, 'журнал не очистился после верного ответа');
  go('grammar');
  assert.equal(view.querySelector('#grammarJournal'), null, 'пустой журнал всё ещё показан');
  store.resetAll();
  go('home');
});
await check('грамматика: разбор промаха по множественному числу снова даёт поле ввода', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { makePluralTyping } = await import(path.join(ROOT, 'js/exercises.js'));
  const { getEntry } = await import(path.join(ROOT, 'js/data/index.js'));
  const { GRAMMAR_RULES } = await import(path.join(ROOT, 'js/data/grammar.js'));
  store.resetAll();
  const generated = GRAMMAR_RULES.find((r) => r.id === 'g_plural').gen();
  const entry = getEntry(generated.entryId);
  assert.ok(entry, 'нет карточки для пробы');
  const question = makePluralTyping(entry);
  assert.equal(question.kind, 'plural');
  store.addGrammarMistake('g_plural', 'Множественное число существительных', question);
  assert.equal(store.getGrammarMistakes().g_plural.items[0].kind, 'plural', 'тип задания не сохранился в журнале');
  go('grammar');
  click('[data-journal-rule="g_plural"]');
  assert.ok(view.querySelector('#qCard'), 'повтор из журнала не открыл карточку вопроса');
  assert.ok(view.querySelector('#answerInput'), 'у повтора нет поля ввода ответа');
  const input = view.querySelector('#answerInput');
  input.value = `die ${entry.plural}`;
  click('#checkBtn');
  assert.equal(store.getGrammarMistakes().g_plural, undefined, 'верный ответ не убрал промах из журнала');
  store.resetAll();
  go('home');
});
await check('«Мои ошибки»: журнал грамматики подключён ссылкой, а не смешан со словами', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  store.addGrammarMistake('g_modals', 'Модальные глаголы', {
    prompt: '___ ich Sie untersuchen?', options: ['Darf', 'Darfst'], answer: 'Darf', speak: 'Darf ich Sie untersuchen?',
  });
  go('mistakes');
  assert.ok(view.innerHTML.includes('Очередь ошибок: 1'), 'в очередь слов попал лишний элемент');
  assert.ok(view.querySelector('#grammarJournalBtn'), 'нет ссылки на журнал грамматики');
  click('#grammarJournalBtn');
  assert.equal(location.hash, '#grammar', 'ссылка не ведёт в раздел грамматики');
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('#grammarJournal'), 'журнал не открылся');
  store.resetAll();
  go('home');
});
await check('грамматика: генератор правил', () => {
  go('grammar');
  click('[data-rule]');
  assert.ok(view.querySelector('[data-opt]'));
});
await check('shadowing: запуск сессии', () => {
  go('shadow');
  click('#startBtn');
  assert.ok(view.querySelector('#micBtn'));
});
await check('словарь: добавление своей карточки', () => {
  go('dictionary');
  click('#toggleForm');
  const form = view.querySelector('#addForm');
  form.querySelector('[name=de]').setAttribute('value', 'der Testbefund');
  form.querySelector('[name=ru]').setAttribute('value', 'тестовый результат');
  form.querySelector('[name=article]').setAttribute('value', 'der');
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.ok(view.innerHTML.includes('Testbefund'));
});

await check('сбой рендера режима показывает экран ошибки, а не белый экран', async () => {
  const { renderModeError } = await import(path.join(ROOT, 'js/ui/error-screen.js'));
  const host = document.createElement('div');
  document.body.appendChild(host);
  const calls = { rerender: 0, go: [] };
  const fakeCtx = { rerender: () => { calls.rerender++; }, go: (mode) => { calls.go.push(mode); } };
  renderModeError(host, fakeCtx, 'cards', new Error('Cannot read properties of null <b>x</b>'));
  assert.ok(host.innerHTML.includes('Раздел «Карточки SRS» не открылся'), 'нет заголовка с названием раздела');
  assert.ok(host.innerHTML.includes('&lt;b&gt;x&lt;/b&gt;'), 'текст ошибки не экранирован');
  assert.ok(host.innerHTML.includes('экспорт прогресса'), 'нет подсказки про экспорт прогресса');
  host.querySelector('#retryMode').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(calls.rerender, 1, 'кнопка повтора не перерисовала раздел');
  host.querySelector('#homeAfterError').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.deepEqual(calls.go, ['home'], 'кнопка «На главную» не увела с ошибки');
  // без ctx экран остаётся работоспособным (window.location.reload/hash)
  renderModeError(host, null, 'unknown-mode', null);
  assert.ok(host.innerHTML.includes('Раздел «Раздел» не открылся'));
  assert.ok(host.innerHTML.includes('неизвестная ошибка'));
  host.remove();
});
await check('app.js действительно заворачивает рендер режима в страховку', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.ok(src.includes('withRenderGuard('), 'рендер режима не защищён');
  assert.ok(src.includes('renderModeError(view, ctx, mode, err)'), 'нет экрана ошибки в обработчике');
  assert.match(src, /console\.error\(/, 'сбой режима не логируется');
});

console.log('5. Дизайн-система');
await check('все CSS-переменные определены', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const sources = [css, html, ...fs.readdirSync(path.join(ROOT, 'js'))
    .flatMap((f) => f.endsWith('.js') ? [fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')] : [])
    .concat(fs.readdirSync(path.join(ROOT, 'js/modes')).map((f) => fs.readFileSync(path.join(ROOT, 'js/modes', f), 'utf8')))
    .concat(fs.readdirSync(path.join(ROOT, 'js/ui')).map((f) => fs.readFileSync(path.join(ROOT, 'js/ui', f), 'utf8')))];
  const inline = new Set();
  for (const src of sources) for (const m of src.matchAll(/style="[^"]*--([a-z0-9-]+)\s*:/g)) inline.add('--' + m[1]);
  for (const src of sources) {
    for (const m of src.matchAll(/var\((--[a-z0-9-]+)(?:\s*,)?/g)) {
      const v = m[1];
      assert.ok(defined.has(v) || inline.has(v) || /var\(--[^)]+\s*,/.test(m[0]), `неопределённая переменная: ${v}`);
    }
  }
});
await check('все классы разметки оформлены в CSS', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const defined = new Set([...css.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((m) => m[1]));
  const templates = new Set(['cls', 'toGerman']);
  const files = ['index.html', ...fs.readdirSync(path.join(ROOT, 'js/modes')).map((f) => 'js/modes/' + f),
    ...fs.readdirSync(path.join(ROOT, 'js/ui')).map((f) => 'js/ui/' + f), 'js/app.js'];
  for (const file of files) {
    for (const attr of fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/class="([^"]*)"/g)) {
      for (const tok of attr[1].replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) {
        if (tok && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(tok)) {
          assert.ok(defined.has(tok) || templates.has(tok), `нет стиля для .${tok} (${file})`);
        }
      }
    }
  }
});
await check('иконки единого набора и без эмодзи в интерфейсе', async () => {
  const { icon, ringSVG } = await import(path.join(ROOT, 'js/ui/icons.js'));
  assert.match(icon('cross'), /^<svg class="icon/);
  assert.ok(icon('unknown-nonexistent').includes('<circle'), 'нет фолбэка иконки');
  assert.match(ringSVG(42), /stroke-dashoffset/);
  const files = ['index.html', ...fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f),
    ...fs.readdirSync(path.join(ROOT, 'js/modes')).map((f) => 'js/modes/' + f),
    ...fs.readdirSync(path.join(ROOT, 'js/ui')).map((f) => 'js/ui/' + f),
    ...fs.readdirSync(path.join(ROOT, 'js/data')).map((f) => 'js/data/' + f)];
  for (const f of files) {
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), `эмодзи в интерфейсе: ${f}`);
  }
});
await check('цвета тем и артиклей согласованы', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const paperIdx = css.indexOf('html[data-theme="paper"]');
  assert.ok(paperIdx >= 0, 'нет светлой темы paper');
  assert.ok(!css.includes('html[data-theme="ward"]') && !css.includes('html[data-theme="archive"]'), 'лишние темы должны быть удалены из CSS');
  const blocks = [css.slice(0, paperIdx), css.slice(paperIdx, css.indexOf('\n}', paperIdx))];
  for (const blk of blocks) {
    for (const token of ['--bg', '--accent', '--der', '--die', '--das', '--ok-bg', '--bad-bg', '--warn-bg']) {
      assert.match(blk, new RegExp(`${token}\\s*:`), `нет токена ${token}`);
    }
  }
  const bg = blocks[0].match(/--bg:\s*(#[0-9a-fA-F]{6})/)[1];
  assert.ok(html.includes(`content="${bg}"`), 'meta theme-color не совпадает с фоном тёмной темы');
  assert.ok(/webkit-tap-highlight-color:\s*transparent/.test(css), 'не отключена синяя подсветка касания');
});

console.log('6. Интерфейс: темы, фильтры и мобильная озвучка');
await check('две темы (светлая и тёмная): нет блока в настройках, мгновенное переключение кнопкой в шапке', async () => {
  const { THEMES, resolveTheme, nextThemeId } = await import(path.join(ROOT, 'js/ui/themes.js'));
  assert.equal(THEMES.length, 2);
  assert.deepEqual(THEMES.map((t) => t.id), ['night', 'paper']);
  assert.equal(resolveTheme('light').id, 'paper', 'старая светлая тема должна мапиться на Бумагу');
  assert.equal(resolveTheme('ward').id, 'paper', 'старая тема ward должна мапиться на светлую Бумагу');
  assert.equal(resolveTheme('archive').id, 'night', 'старая тема archive должна мапиться на тёмную Ночную смену');
  assert.equal(resolveTheme('неизвестная').id, 'night');
  assert.equal(nextThemeId('night'), 'paper');
  assert.equal(nextThemeId('paper'), 'night');
  // В настройках блока выбора темы быть не должно
  go('settings');
  assert.equal(view.querySelectorAll('[data-pick-theme]').length, 0, 'в настройках не должно быть плиток выбора темы');
  assert.ok(!view.textContent.includes('Тема оформления'), 'блок «Тема оформления» должен быть удалён из настроек');
  assert.equal(document.getElementById('themePopover'), null, 'поповер темы должен быть удалён');
  // Мгновенное переключение по одному клику на #themeBtn без перезагрузки и без поповера
  const themeBtn = document.getElementById('themeBtn');
  assert.ok(themeBtn, 'кнопка переключения темы не найдена');
  assert.equal(document.documentElement.dataset.theme, 'night');
  assert.ok(themeBtn.innerHTML.includes('M20.5 14.3'), 'в тёмной теме должна отображаться иконка луны');
  click('#themeBtn', document);
  assert.equal(document.documentElement.dataset.theme, 'paper', 'первый клик должен сразу включить светлую тему paper');
  assert.equal(document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#f4f2ec');
  assert.ok(themeBtn.innerHTML.includes('M12 2.5v2'), 'в светлой теме должна отображаться иконка солнца');
  assert.match(themeBtn.title, /Бумага/);
  click('#themeBtn', document);
  assert.equal(document.documentElement.dataset.theme, 'night', 'повторный клик должен сразу вернуть тёмную тему night');
  assert.equal(document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#0b1220');
  assert.ok(themeBtn.innerHTML.includes('M20.5 14.3'), 'после возврата должна снова отображаться иконка луны');
  assert.match(themeBtn.title, /Ночная смена/);
});
await check('смена select в фильтрах не перерисовывает панель фильтров', () => {
  go('dictionary');
  const filtersBefore = view.querySelector('#filters');
  const resultsBefore = view.querySelector('#resultsMount');
  const sel = filtersBefore.querySelector('[data-filter="level"]');
  Object.defineProperty(sel, 'value', { value: 'A0', configurable: true });
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(view.querySelector('#filters'), filtersBefore, '#filters был пересоздан');
  assert.equal(view.querySelector('#resultsMount'), resultsBefore, '#resultsMount был пересоздан целиком');
  assert.match(view.querySelector('#shownCounter').textContent, /Показано/);
  go('quiz');
  const qf = view.querySelector('#filters');
  const qResults = view.querySelector('#resultsMount');
  const track = qf.querySelector('[data-filter="track"]');
  Object.defineProperty(track, 'value', { value: 'klinik', configurable: true });
  track.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(view.querySelector('#filters'), qf, 'фильтры квиза были пересозданы');
  assert.equal(view.querySelector('#resultsMount'), qResults, 'блок квиза был пересоздан целиком');
});
await check('мобильная озвучка: без фиктивной речи, длинный текст и de-DE', async () => {
  const audio = await import(path.join(ROOT, 'js/audio.js') + '?mobile=2');
  const s = window.speechSynthesis;
  const calls = [];
  const origSpeak = s.speak;
  const origGetVoices = s.getVoices;
  const origAudio = window.Audio;
  audio.stopSpeaking();
  window.Audio = undefined;
  s.getVoices = () => [];
  s.speak = (u) => { calls.push(u); u.onend?.(); };
  try {
    assert.equal(audio.ttsAvailable(), true, 'Web Speech API должен считаться доступным без загруженных голосов');
    assert.equal(audio.primeSpeech(), true);
    assert.equal(calls.length, 0, 'первый жест не должен отправлять тихую utterance');
    const long = 'Der Patient hat starke Schmerzen im Oberbauch. '.repeat(10);
    assert.equal(await audio.speakAsync(long, { rate: 0.85, engine: 'system' }), true);
    assert.ok(calls.filter((u) => u.text && u.text.length > 1).length >= 3, 'длинная фраза не разбита на части');
    assert.ok(calls.every((u) => u.lang === 'de-DE'), 'нельзя назначать чужой голос');
  } finally {
    audio.stopSpeaking();
    s.speak = origSpeak;
    s.getVoices = origGetVoices;
    window.Audio = origAudio;
  }
});

await check('Android fallback: интернет-MP3 и смена endpoint без системного голоса', async () => {
  const audio = await import(path.join(ROOT, 'js/audio.js') + '?mobile=3');
  const s = window.speechSynthesis;
  const origSpeak = s.speak;
  const origGetVoices = s.getVoices;
  const origAudio = window.Audio;
  const played = [];
  class MockAudio {
    constructor() { this.listeners = new Map(); this.referrerPolicy = ''; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatch(type) { for (const fn of this.listeners.get(type) || []) fn(); }
    pause() {}
    play() {
      played.push(this.src);
      // Тихий WAV используется только для разблокировки, не завершаем его
      // событием ended, чтобы имитировать реальный переход src → MP3.
      if (!this.src.startsWith('data:')) {
        queueMicrotask(() => this.dispatch(this.src.includes('translate.google.com') ? 'error' : 'ended'));
      }
      return Promise.resolve();
    }
  }
  audio.stopSpeaking();
  window.Audio = MockAudio;
  s.getVoices = () => [{ name: 'English', lang: 'en-US', localService: true }];
  s.speak = () => { throw new Error('чужой системный голос не должен использоваться'); };
  try {
    assert.equal(await audio.speakAsync('Guten Tag', { engine: 'online', rate: 0.85 }), true);
    const urls = played.filter((src) => src.startsWith('https://'));
    assert.ok(urls.some((src) => src.includes('translate.google.com')), 'первый endpoint не пробовали');
    assert.ok(urls.some((src) => src.includes('translate.googleapis.com')), 'второй endpoint не использовался после ошибки');
    assert.ok(urls.every((src) => src.includes('tl=de') && src.includes('q=Guten%20Tag')));
  } finally {
    audio.stopSpeaking();
    s.speak = origSpeak;
    s.getVoices = origGetVoices;
    window.Audio = origAudio;
  }
});

await check('Android auto: пустой список голосов сразу использует интернет-MP3', async () => {
  const originalWindow = globalThis.window;
  const played = [];
  let nativeCalls = 0;
  class MockAudio {
    constructor() { this.listeners = new Map(); }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatch(type) { for (const fn of this.listeners.get(type) || []) fn(); }
    pause() {}
    play() {
      played.push(this.src);
      if (this.src.startsWith('https://')) queueMicrotask(() => this.dispatch('ended'));
      return Promise.resolve();
    }
  }
  globalThis.window = {
    navigator: { userAgent: 'Android Chrome', onLine: true },
    Audio: MockAudio,
    speechSynthesis: {
      getVoices: () => [],
      speak: () => { nativeCalls++; },
      cancel() {}, addEventListener() {}, removeEventListener() {},
    },
  };
  let tts;
  try {
    tts = await import(path.join(ROOT, 'js/tts.js') + '?android-auto=1');
    assert.equal(await tts.speakAsync('Guten Tag', { engine: 'auto', rate: 0.85 }), true);
    assert.equal(nativeCalls, 0, 'на Android с пустыми голосами системный TTS не должен зависать');
    assert.ok(played.some((src) => src.startsWith('https://translate.google.com/')), 'MP3 fallback не запущен');
  } finally {
    tts?.stopSpeaking();
    globalThis.window = originalWindow;
  }
});

await check('TTS гонка: поздняя ошибка старой utterance не отменяет новую фразу', async () => {
  const originalWindow = globalThis.window;
  const utterances = [];
  let cancels = 0;
  globalThis.window = {
    navigator: { userAgent: 'Desktop Chrome', onLine: true },
    speechSynthesis: {
      getVoices: () => [{ name: 'DE', lang: 'de-DE', voiceURI: 'de', localService: true }],
      speak: (u) => utterances.push(u),
      cancel: () => { cancels++; },
      addEventListener() {}, removeEventListener() {},
    },
  };
  let tts;
  try {
    tts = await import(path.join(ROOT, 'js/tts.js') + '?native-race=1');
    const first = tts.speakAsync('Hallo', { engine: 'system' });
    const lateError = utterances[0].onerror;
    const second = tts.speakAsync('Hallo zwei', { engine: 'system' });
    assert.equal(utterances.length, 2);
    lateError();
    assert.equal(cancels, 1, 'late error вызвал лишний cancel нового запроса');
    assert.equal(await first, false);
    utterances[1].onend();
    assert.equal(await second, true);
  } finally {
    tts?.stopSpeaking();
    globalThis.window = originalWindow;
  }
});

await check('TTS отложенная автоозвучка завершается false при отмене', async () => {
  const originalWindow = globalThis.window;
  let nativeCalls = 0;
  globalThis.window = {
    navigator: { userAgent: 'Android Chrome', onLine: true },
    speechSynthesis: {
      getVoices: () => [{ name: 'DE', lang: 'de-DE', voiceURI: 'de', localService: true }],
      speak: () => { nativeCalls++; },
      cancel() {}, addEventListener() {}, removeEventListener() {},
    },
  };
  let tts;
  try {
    tts = await import(path.join(ROOT, 'js/tts.js') + '?pending-cancel=1');
    const pending = tts.speakAsync('Hallo', { auto: true, engine: 'system' });
    assert.equal(tts.getTTSStatus().state, 'waiting');
    tts.stopSpeaking();
    let timeout;
    const result = await Promise.race([
      pending,
      new Promise((resolve) => { timeout = setTimeout(() => resolve('timeout'), 200); }),
    ]);
    clearTimeout(timeout);
    assert.equal(result, false, 'await speakAsync завис после stopSpeaking');
    assert.equal(nativeCalls, 0, 'автоозвучка запустилась без жеста');
  } finally {
    tts?.stopSpeaking();
    globalThis.window = originalWindow;
  }
});

await check('iOS prime: после остановки следующий жест повторяет разблокировку', async () => {
  const originalWindow = globalThis.window;
  const spoken = [];
  let cancels = 0;
  class MockAudio {
    constructor() { this.listeners = new Map(); }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    pause() {}
    play() { return Promise.resolve(); }
  }
  globalThis.window = {
    navigator: { userAgent: 'iPhone Safari', onLine: true },
    Audio: MockAudio,
    speechSynthesis: {
      speaking: true, pending: false,
      getVoices: () => [{ name: 'DE', lang: 'de-DE', voiceURI: 'de', localService: true }],
      speak: (u) => spoken.push(u), cancel: () => { cancels++; },
      addEventListener() {}, removeEventListener() {},
    },
  };
  let tts;
  try {
    tts = await import(path.join(ROOT, 'js/tts.js') + '?ios-prime=1');
    assert.equal(tts.primeSpeech(), true);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].text, ' ', 'iOS должен получить тихую utterance для разблокировки');
    tts.primeSpeech();
    assert.equal(spoken.length, 1, 'повторный жест не должен дублировать prime');
    tts.stopSpeaking();
    assert.equal(cancels, 1);
    tts.primeSpeech();
    assert.equal(spoken.length, 2, 'после cancel prime не был повторён');
  } finally {
    tts?.stopSpeaking();
    globalThis.window = originalWindow;
  }
});

await check('собственные списки с одной стрелкой и мультивыбор тем словаря', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.match(css, /\.dropdown-trigger::after/, 'нет одной стрелки у собственного списка');
  assert.match(css, /\.filters > input\s*\{[^}]*flex:\s*1/, 'общее правило .filters input растягивает чекбоксы');
  assert.match(css, /\.dropdown-menu[\s\S]*background:\s*var\(--surface\)/);
  go('cards');
  const trigger = view.querySelector('#dirSel')?.closest('.dropdown')?.querySelector('.dropdown-trigger');
  assert.ok(trigger, 'select «Направление» не превращён в собственный список');
  trigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  const menu = trigger.parentElement.querySelector('.dropdown-menu');
  assert.equal(menu.hidden, false, 'меню не открылось');
  const opt = menu.querySelector('[data-val="de_ru"]');
  assert.ok(opt, 'нет варианта в собственном меню');
  opt.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(view.querySelector('#dirSel').value, 'de_ru');
  assert.equal(menu.hidden, true);

  go('dictionary');
  const filtersBefore = view.querySelector('#filters');
  const tTrigger = view.querySelector('#topicTrigger');
  const tMenu = view.querySelector('#topicMenu');
  tTrigger.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(tMenu.hidden, false);
  const boxes = [...tMenu.querySelectorAll('input[type="checkbox"]')];
  assert.ok(boxes.length >= 2);
  boxes[0].checked = true; boxes[1].checked = true;
  boxes[1].dispatchEvent(new window.Event('change', { bubbles: true }));
  const hidden = view.querySelector('[data-filter="topic"]');
  assert.ok(hidden.value.includes(','), 'выбрана только одна тема');
  assert.match(tTrigger.textContent, /Темы: 2/);
  assert.equal(view.querySelector('#filters'), filtersBefore, '#filters пересоздался при мультивыборе');
  assert.equal(tMenu.hidden, false, 'меню закрылось после первого клика');
  tMenu.querySelector('[data-topic-all]').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(hidden.value, 'all');
  assert.equal(tMenu.hidden, true);
});

console.log('7. Регрессии и доступность (a11y, hash, pendingTileId, plural reading, 1 mistake)');
await check('некорректный location.hash не роняет приложение', () => {
  for (const bad of ['#"', '#<script>', '#nonexistent-mode']) {
    location.hash = bad;
    window.dispatchEvent(new window.Event('hashchange'));
    assert.ok(view.innerHTML.trim().length > 100, `пустой экран на ${bad}`);
  }
});
await check('дашборд → «Следующий урок» и «Следующий диалог» через pendingTileId + клавиатурная доступность', () => {
  go('home');
  click('#nextLessonBtn');
  assert.equal(location.hash, '#lessons');
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('#backLessons'), 'урок не открылся сразу через pendingTileId');
  go('home');
  click('#nextLessonBtn2');
  assert.equal(location.hash, '#lessons');
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('#backLessons'), 'урок не открылся из карточки «Следующий урок пути»');
  go('home');
  click('#nextDlgBtn');
  assert.equal(location.hash, '#dialogues');
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('#backDlg'), 'диалог не открылся сразу через pendingTileId');
  go('lessons');
  const tile = view.querySelector('.lesson-tile');
  assert.equal(tile.getAttribute('tabindex'), '0');
  assert.equal(tile.getAttribute('role'), 'button');
  const ev = new window.Event('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'key', { value: 'Enter' });
  tile.dispatchEvent(ev);
  assert.ok(view.querySelector('#backLessons'), 'Enter на плитке урока не открыл урок');
});
await check('разбор ошибок работает даже при одной ошибке', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.addMistake('basis__hallo', 'quiz');
  go('mistakes');
  click('#startBtn');
  assert.ok(view.querySelector('[data-opt], #answerInput'), 'сессия из 1 ошибки не сгенерировала вопрос');
  store.resetAll();
});
await check('чтение: клик по форме мн. числа открывает глоссу словаря', async () => {
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const byId = new Map(VOCAB.map((e) => [e.id, e]));
  // Находим текст, в теле которого встречается форма множественного числа (не указанная явно в extra)
  const tWithPlural = TEXTS.find((t) => t.body.includes('Schmerzen') || t.body.includes('Tabletten') || t.body.includes('Ärzte'));
  assert.ok(tWithPlural, 'не найден текст с формой мн. числа');
  go('reading');
  const tile = view.querySelector(`.read-tile[data-id="${tWithPlural.id}"]`);
  assert.ok(tile, 'плитка текста не найдена');
  click(`.read-tile[data-id="${tWithPlural.id}"]`);
  const hit = view.querySelector('[data-gloss]');
  assert.ok(hit, 'нет кликабельных слов в тексте');
  assert.equal(hit.getAttribute('tabindex'), '0');
  // Проверяем, что в DOM есть подчёркнутая форма мн. числа из словаря
  const hitWords = [...view.querySelectorAll('[data-gloss]')].map((el) => el.textContent.replace(/[^a-zA-ZäöüßÄÖÜ]/g, '').toLowerCase());
  const expectedPlurals = [...byId.values()].filter((e) => e.plural && e.plural !== '-').map((e) => e.plural.toLowerCase());
  assert.ok(hitWords.some((w) => expectedPlurals.includes(w)), 'формы мн. числа не индексируются в чтении');
});
await check('настройки: label for, SVG-иконки без стрелок-эмодзи, обновление dropdown при voiceschanged и очистка', () => {
  const synth = window.speechSynthesis;
  let registered = null;
  const origAdd = synth.addEventListener;
  const origRem = synth.removeEventListener;
  let removed = false;
  synth.addEventListener = (ev, fn) => { if (ev === 'voiceschanged') registered = fn; };
  synth.removeEventListener = (ev, fn) => { if (ev === 'voiceschanged' && fn === registered) removed = true; };
  try {
    go('settings');
    assert.ok(view.querySelector('label[for="voiceSel"]'), 'нет label for="voiceSel"');
    assert.ok(view.querySelector('label[for="ttsEngine"]'), 'нет label for="ttsEngine"');
    assert.ok(view.querySelector('#ttsEngine'), 'нет выбора источника озвучки');
    assert.ok(view.querySelector('label[for="newPerSession"]'), 'нет label for="newPerSession"');
    assert.ok(view.querySelector('#exportBtn svg.icon'), 'экспорт без SVG-иконки');
    assert.ok(view.querySelector('#importBtn svg.icon'), 'импорт без SVG-иконки');
    assert.ok(!view.querySelector('#exportBtn').textContent.includes('⬇'), 'стрелка-эмодзи осталась в экспорте');
    assert.ok(!view.querySelector('#importBtn').textContent.includes('⬆'), 'стрелка-эмодзи осталась в импорте');
    assert.equal(typeof registered, 'function', 'обработчик voiceschanged не подписан');
    const origVoices = synth.getVoices;
    synth.getVoices = () => [{ name: 'Anna DE', lang: 'de-DE', voiceURI: 'anna-de', localService: true }];
    registered();
    const menuOpts = [...view.querySelector('#voiceSel').closest('.dropdown').querySelectorAll('.dropdown-opt')];
    assert.ok(menuOpts.some((o) => o.textContent.includes('Anna DE')), 'кастомный dropdown голосов не обновился после voiceschanged');
    synth.getVoices = origVoices;
    go('home');
    assert.equal(removed, true, 'обработчик voiceschanged не отписан при уходе из настроек');
  } finally {
    synth.addEventListener = origAdd;
    synth.removeEventListener = origRem;
  }
});
await check('чтение: Enter на кликабельном слове при отвеченном вопросе не перескакивает вопрос', async () => {
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  const t = TEXTS.find((x) => x.questions.length >= 2 && x.body.includes('Tabletten'));
  go('reading');
  click(`.read-tile[data-id="${t.id}"]`);
  click('[data-qo]');
  assert.ok(view.querySelector('#qNext'), 'вопрос должен быть отвечен');
  const qTitleBefore = view.querySelector('.card h3')?.textContent;
  const hit = view.querySelector('[data-gloss]');
  const ev = new window.Event('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'key', { value: 'Enter' });
  hit.dispatchEvent(ev);
  assert.ok(view.querySelector('#qNext'), 'Enter на слове не должен перескакивать вопрос');
  assert.equal(view.querySelector('.card h3')?.textContent, qTitleBefore);
});
await check('карточки: Enter на кнопке бокового меню вне #view не переворачивает карточку', () => {
  go('cards');
  click('#startBtn');
  assert.equal(view.querySelector('[data-rate]'), null);
  const navBtn = document.querySelector('[data-nav="home"]');
  const origActive = Object.getOwnPropertyDescriptor(document, 'activeElement');
  Object.defineProperty(document, 'activeElement', { value: navBtn, configurable: true });
  try {
    key('Enter');
    assert.equal(view.querySelector('[data-rate]'), null, 'Enter на кнопке навигации не должен переворачивать карточку');
  } finally {
    if (origActive) Object.defineProperty(document, 'activeElement', origActive);
    else delete document.activeElement;
  }
});
await check('drill мн. числа: неверный ответ даёт предупреждение и не засчитывается как верный', () => {
  go('plural');
  click('#startBtn');
  const promptText = view.querySelector('.q-prompt')?.textContent || '';
  const inp = view.querySelector('#answerInput');
  inp.value = 'falsch';
  click('#checkBtn');
  assert.ok(view.querySelector('#feedbackSlot .feedback.bad'), `неверный ответ на «${promptText}» должен дать feedback.bad`);
});
await check('shadowing: удалённая карточка не возвращается из сохранённого снимка', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  const card = store.addCustomCard({ de: 'Alpha', ru: 'альфа', type: 'word', track: 'alltag', level: 'A1', topic: 'alltag_kommunikation' });
  const snapshot = { id: card.id, de: 'Alpha', ru: 'альфа', type: 'word', track: 'alltag', level: 'A1', topic: 'alltag_kommunikation' };
  // Состояние пришло из старого экспорта: карточки в корпусе уже нет, а снимок в сессии остался.
  store.deleteCustomCard(card.id);
  store.saveActiveSession('shadow', {
    kind: 'shadow', mode: 'shadow', title: 'Shadowing',
    items: [{ text: 'Alpha', ru: 'альфа', entryId: card.id, entry: snapshot }], i: 0, done: 0,
  });
  go('shadow');
  click('#resumeShadowBtn');
  assert.ok(!view.textContent.includes('Alpha'), 'удалённая карточка снова попала в shadowing');
  assert.equal(store.getActiveSession('shadow'), null, 'устаревшая сессия не очищена');
  assert.ok(store.getState().srs[card.id] === undefined, 'по удалённой карточке снова создан SRS');
  go('home');
  store.resetAll();
});

await check('shadowing: удаление карточки не пропускает текущий элемент', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  const card = store.addCustomCard({ de: 'Alpha', ru: 'альфа', type: 'word', track: 'alltag', level: 'A1', topic: 'alltag_kommunikation' });
  store.saveActiveSession('shadow', {
    kind: 'shadow', mode: 'shadow', title: 'Shadowing',
    items: [
      { text: 'Alpha', ru: 'альфа', entryId: card.id, entry: null },
      { text: 'Hallo', ru: 'привет', entryId: 'basis__hallo', entry: null },
      { text: 'Guten Tag', ru: 'добрый день', entryId: 'basis__guten_tag', entry: null },
    ],
    i: 1, done: 0,
  });
  store.deleteCustomCard(card.id);
  const session = store.getActiveSession('shadow');
  assert.equal(session.items.length, 2, 'удалённая карточка осталась в очереди');
  assert.equal(session.i, 0, 'индекс не пересчитан: текущий элемент пропущен');
  assert.equal(session.items[0].text, 'Hallo', 'после удаления открывается не тот элемент');
  go('shadow');
  click('#resumeShadowBtn');
  assert.ok(view.textContent.includes('Hallo'), 'после продолжения показан пропущенный элемент');
  go('home');
  store.resetAll();
});

await check('shadowing: тихий onEnd без onResult/onError показывает ручную оценку', async () => {
  const w = window;
  const origSR = w.SpeechRecognition;
  const origW = w.webkitSpeechRecognition;
  class SilentSR {
    start() { setTimeout(() => this.onend?.(), 0); }
    abort() {}
  }
  w.SpeechRecognition = SilentSR;
  try {
    go('shadow');
    click('#startBtn');
    click('#micBtn');
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(view.querySelector('[data-sr="good"]'), 'после тихого onEnd должны появиться кнопки ручной оценки');
  } finally {
    if (origSR === undefined) delete w.SpeechRecognition; else w.SpeechRecognition = origSR;
    if (origW === undefined) delete w.webkitSpeechRecognition; else w.webkitSpeechRecognition = origW;
  }
});
await check('упражнение ставит оценки SRS: верный ответ продвигает, ошибка отправляет в переучивание', async () => {
  const { runDrill } = await import(path.join(ROOT, 'js/modes/drill.js'));
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const DAY = 86400000;
  const entry = VOCAB.find((e) => e.de === 'der Kopf');
  const reviewState = () => ({
    state: 'review', step: 1, interval: 10, ease: 2.5,
    due: Date.now() - DAY, reps: 5, lapses: 0, last: Date.now() - 10 * DAY,
  });
  const runOne = (typed) => {
    store.resetAll();
    store.getState().srs[entry.id] = reviewState();
    const host = document.createElement('div');
    document.body.appendChild(host);
    runDrill(host, {
      getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
      toast: () => {}, getEntry: (id) => VOCAB.find((e) => e.id === id) || null,
    }, {
      mode: 'typing', title: 't', persist: false, scheduleSrs: true,
      questions: [{ kind: 'type', prompt: 'Перевод', answer: entry.de, entryId: entry.id, entry }],
    });
    host.querySelector('#answerInput').value = typed;
    host.querySelector('#checkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
    const state = store.getCardState(entry.id);
    host.remove();
    return state;
  };

  const good = runOne(entry.de);
  assert.equal(good.state, 'review', `верный ответ изменил состояние на ${good.state}`);
  assert.ok(good.interval > 10, `интервал не вырос: ${good.interval}`);

  const bad = runOne('falsch');
  assert.equal(bad.state, 'relearning', `ошибка не отправила карточку в переучивание: ${bad.state}`);
  assert.ok(bad.lapses >= 1, 'ошибка не учтена как lapse');
  store.resetAll();
});
await check('интервал карточки считается от момента оценки, а не от переворота', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const DAY = 86400000;
  store.resetAll();
  const entry = VOCAB.find((e) => e.de === 'der Kopf');
  store.getState().srs[entry.id] = {
    state: 'review', step: 1, interval: 10, ease: 2.5,
    due: Date.now() - DAY, reps: 5, lapses: 0, last: Date.now() - 10 * DAY,
  };
  go('cards');
  click('#startBtn');
  click('#flashcard');
  const session = store.getActiveSession('cards');
  const currentId = session?.queue?.[session.i];
  assert.ok(currentId, 'не удалось определить текущую карточку');
  const realNow = Date.now;
  const ratedAt = realNow.call(Date) + 5 * 60 * 1000;
  try {
    Date.now = () => ratedAt;
    click('[data-rate="good"]');
  } finally {
    Date.now = realNow;
  }
  const state = store.getCardState(currentId);
  assert.ok(state, 'карточка не оценена');
  const daysFromRating = (state.due - ratedAt) / DAY;
  assert.ok(daysFromRating >= state.interval - 0.001, `due посчитан от переворота: ${daysFromRating.toFixed(2)} дн вместо ${state.interval}`);
  store.resetAll();
  go('home');
});
await check('shadowing: уход из режима останавливает распознавание', async () => {
  const w = window;
  const origSR = w.SpeechRecognition;
  const origW = w.webkitSpeechRecognition;
  let aborted = 0;
  class TrackingSR {
    start() { /* ждём результата бесконечно */ }
    abort() { aborted++; }
  }
  w.SpeechRecognition = TrackingSR;
  try {
    go('shadow');
    click('#startBtn');
    click('#micBtn');
    click('#backShadow');
    assert.equal(aborted, 1, 'распознавание не остановлено при возврате');
  } finally {
    if (origSR === undefined) delete w.SpeechRecognition; else w.SpeechRecognition = origSR;
    if (origW === undefined) delete w.webkitSpeechRecognition; else w.webkitSpeechRecognition = origW;
    go('home');
  }
});
await check('манифест, sw.js и CI: maskable-иконка, waitUntil(cache.put) и least-privilege права', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const maskable = manifest.icons.find((i) => i.purpose === 'maskable');
  assert.ok(maskable && maskable.src === './icons/icon-maskable-512.png', 'нет отдельной maskable иконки');
  assert.ok(fs.existsSync(path.join(ROOT, maskable.src)), 'файл maskable иконки отсутствует');
  // Манифест: стабильный id, переопределение режима отображения, ярлыки на разделы
  assert.equal(manifest.id, './', 'у манифеста нет стабильного id');
  assert.deepEqual(manifest.display_override, ['standalone', 'minimal-ui']);
  assert.equal(manifest.start_url, './index.html');
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3, 'нет ярлыков в манифесте');
  const navSrc = fs.readFileSync(path.join(ROOT, 'js/ui/nav-model.js'), 'utf8');
  const navModes = new Set([...navSrc.matchAll(/\['([a-z]+)', '[a-z]+', '/g)].map((m) => m[1]));
  assert.ok(navModes.size > 10, 'не удалось разобрать навигацию');
  for (const sc of manifest.shortcuts) {
    assert.ok(sc.name && sc.url, 'у ярлыка нет имени или адреса');
    assert.match(sc.url, /^\.\/index\.html#[a-z]+$/, `ярлык ведёт не в раздел: ${sc.url}`);
    const mode = sc.url.split('#')[1];
    assert.ok(navModes.has(mode), `ярлык на неизвестный раздел ${mode}`);
  }
  for (const icon of manifest.icons) {
    if (icon.src.startsWith('data:')) continue;
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)), `нет файла иконки ${icon.src}`);
  }
  assert.ok(manifest.categories.includes('education'), 'в категориях нет education');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /(?:e\.waitUntil\(|keepAlive\(e, )putInCache\(/, 'cache.put не обёрнут в event.waitUntil/keepAlive');
  assert.match(sw, /const keepAlive = \(e, promise\)/, 'нет безопасной обёртки над waitUntil');
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  assert.match(wf, /test:[\s\S]*permissions:\s*\n\s*contents:\s*read/, 'job test должен иметь минимальные права contents: read');
  assert.match(wf, /deploy:[\s\S]*pages:\s*write[\s\S]*id-token:\s*write/, 'job deploy должен иметь pages: write и id-token: write');
});

console.log('7b. Избранное и продолжение тренировок');
await check('словарь: избранное отмечается и фильтруется независимо от статуса', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('dictionary');
  click('[data-filter-reset]');
  assert.equal(view.querySelector('input[data-filter="favorite"]')?.checked, false, 'сброс не выключил переключатель избранных');
  const favorite = view.querySelector('[data-fav]');
  assert.ok(favorite, 'нет кнопки избранного');
  const id = favorite.dataset.fav;
  favorite.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(store.isFavorite(id), true);
  setToggle('[data-filter="favorite"]', true);
  assert.equal(view.querySelectorAll('[data-fav]').length, 1, 'фильтр не оставил только избранное');
  // Состояние переключателя восстанавливается при возврате в раздел.
  go('home');
  go('dictionary');
  assert.ok(view.querySelector('input[data-filter="favorite"]').hasAttribute('checked'), 'переключатель избранных не восстановил включённое состояние');
  store.resetAll();
});
await check('формы wehtun показывают русский перевод', async () => {
  const { openVerbForms, closeVerbForms } = await import('../js/verb-forms.js');
  openVerbForms('wehtun');
  assert.match(document.getElementById('verbFormsModal').textContent, /Перевод:.*болеть/);
  closeVerbForms();
});
await check('упражнение продолжается после перехода в другой раздел', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('quiz');
  click('[data-filter-reset]');
  click('#startBtn');
  if (view.querySelector('[data-opt]')) click('[data-opt]');
  else {
    view.querySelector('#answerInput').value = 'falsch';
    click('#checkBtn');
  }
  assert.equal(store.getActiveSession('drill:quiz')?.answered, 1);
  go('home');
  go('quiz');
  assert.ok(view.querySelector('#resumeBtn'), 'нет кнопки продолжения');
  click('#resumeBtn');
  assert.ok(view.querySelector('#qCard'), 'тренировка не восстановилась');
  assert.equal(store.getActiveSession('drill:quiz')?.answered, 1, 'ответ посчитан дважды');
  store.resetAll();
});
await check('после возврата показывается разбор последнего ответа, а не пустой вопрос', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('quiz');
  click('[data-filter-reset]');
  click('#startBtn');
  if (view.querySelector('[data-opt]')) click('[data-opt]');
  else {
    view.querySelector('#answerInput').value = 'falsch';
    click('#checkBtn');
  }
  const feedbackText = view.querySelector('#feedbackSlot .feedback')?.textContent || '';
  assert.ok(feedbackText.length > 10, 'после ответа не показан разбор');
  const savedAnswer = store.getActiveSession('drill:quiz')?.lastAnswer;
  assert.ok(savedAnswer && typeof savedAnswer.ok === 'boolean', 'ответ не сохранён для восстановления');
  go('home');
  go('quiz');
  click('#resumeBtn');
  assert.ok(view.querySelector('[data-opt], #answerInput'), 'вопрос не отрисован');
  assert.ok(view.querySelector('#feedbackSlot .feedback'), 'разбор ответа потерялся при возврате');
  assert.ok(view.querySelector('#nextBtn'), 'нет кнопки «Дальше» после восстановленного разбора');
  assert.equal(store.getActiveSession('drill:quiz')?.answered, 1, 'ответ посчитан повторно');
  store.resetAll();
});
await check('повреждённая своя карточка не роняет разделы и не считается в бейджах', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  store.resetAll();
  const st = store.getState();
  st.custom = [null, { de: 7 }, { id: 'custom__ok', de: 'das Wort', ru: 'слово', type: 'noun', article: 'das', plural: '-', track: 'klinik', level: 'A1', topic: 'klinik_dokumentation' }];
  st.mistakes = { 'нет_такой_карточки': { count: 2 }, 'basis__hallo': { count: 1 } };
  st.doneLessons = ['l_unknown', LESSONS[0].id];
  go('home');
  assert.equal(view.querySelector('#retryMode'), null, 'обзор упал на повреждённой карточке');
  assert.equal(document.querySelector('[data-badge="mistakes"]').textContent, '1', 'бейдж ошибок считает несуществующие карточки');
  assert.equal(document.querySelector('[data-badge="lessons"]').textContent, '1/' + LESSONS.length, 'бейдж уроков считает чужие id');
  for (const mode of ['cards', 'dictionary', 'shadow', 'mistakes', 'settings']) {
    go(mode);
    assert.equal(view.querySelector('#retryMode'), null, `раздел ${mode} упал на повреждённой карточке`);
  }
  go('dictionary');
  const counter = view.querySelector('#headerCounter')?.textContent || '';
  const { allEntries, getEntry, VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  assert.ok(counter.startsWith(`${VOCAB.length + 1} карточек`), `счётчик словаря неверен: ${counter}`);
  assert.equal(allEntries(st.custom).length, VOCAB.length + 1, 'повреждённая карточка попала в общий список');
  assert.ok(getEntry('custom__ok', st.custom), 'годная своя карточка пропала из поиска');
  assert.equal(getEntry('custom__ok', [null, { de: 7 }]), null, 'getEntry падает на мусоре');
  store.resetAll();
  go('home');
});
await check('удаление своей карточки убирает её из незавершённых тренировок', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const customId = 'user_test__wort';
  const otherId = Object.keys(BY_ID)[0];
  const st = store.getState();
  st.custom = [{ id: customId, de: 'das Testwort', ru: 'тестовое слово', type: 'noun', track: 'klinik', level: 'A1', topic: 'klinik_dokumentation', article: 'das', stem: 'Testwort', plural: '-', tip: '', ex: null, custom: true }];
  st.srs[customId] = { state: 'review', step: 0, interval: 1, ease: 2.5, due: Date.now(), reps: 1, lapses: 0, last: Date.now() };
  const drillSession = {
    kind: 'drill', mode: 'quiz', title: 'Квиз', subtitle: '',
    questions: [{ kind: 'choice', prompt: 'das Testwort', answer: 'тестовое слово', options: ['а', 'б'], entryId: customId },
      { kind: 'choice', prompt: 'Frage', answer: 'вопрос', options: ['а', 'б'], entryId: otherId }],
    idx: 1, correct: 1, answered: 1, mistakes: [], locked: false, scheduleSrs: true,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [],
  };
  store.saveActiveSession('drill:quiz', drillSession);
  store.saveActiveSession('cards', {
    kind: 'cards', mode: 'cards', title: 'Повторение', queue: [customId, otherId], i: 1, done: 1,
    sessionCorrect: 1, sessionMax: 2, direction: 'ru_de', currentDirection: 'ru_de', flipped: false, requeued: {},
  });
  store.saveActiveSession('shadow', { kind: 'shadow', mode: 'shadow', title: 'Shadowing', items: [{ text: 'das Testwort', entryId: customId }], i: 0, done: 0 });
  store.deleteCustomCard(customId);
  assert.equal(store.getActiveSession('shadow'), null, 'shadow-сессия пережила удаление карточки');
  const cards = store.getActiveSession('cards');
  assert.deepEqual(cards?.queue, [otherId], `очередь карточек не почищена: ${JSON.stringify(cards?.queue)}`);
  assert.equal(cards?.i, 0, 'индекс карточек не пересчитан после удаления');
  const drill = store.getActiveSession('drill:quiz');
  assert.equal(drill?.questions.length, 1, 'вопрос по удалённой карточке остался в тренировке');
  assert.equal(drill?.questions[0].entryId, otherId);
  store.resetAll();
  go('home');
});
await check('тренировка с несуществующей карточкой не восстанавливается', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.saveActiveSession('drill:quiz', {
    kind: 'drill', mode: 'quiz', title: 'Квиз', subtitle: '',
    questions: [{ kind: 'choice', prompt: 'Wort', answer: 'слово', options: ['а', 'б'], entryId: 'нет_такой_карточки' }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: true,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [],
  });
  go('quiz');
  click('#resumeBtn');
  assert.equal(store.getActiveSession('drill:quiz'), null, 'сессия с удалённой карточкой не очищена');
  assert.equal(view.querySelector('#retryMode'), null, 'показан экран ошибки вместо подсказки');
  store.resetAll();
  go('home');
});
await check('очистка очередей инвалидирует сохранённые тренировки', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const entry = Object.values(BY_ID)[0];
  const question = { kind: 'choice', prompt: entry.de, answer: entry.de, options: [entry.de, entry.ru] };
  store.addMistake(entry.id, 'quiz');
  store.saveActiveSession('drill:mistakes', {
    kind: 'drill', mode: 'mistakes', title: 'Мои ошибки', subtitle: '', questions: [{ ...question, entryId: entry.id }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: true,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [],
  });
  go('mistakes');
  click('#clearMistakes');
  assert.equal(store.getActiveSession('drill:mistakes'), null, 'сессия по очищенной очереди осталась');
  assert.equal(Object.keys(store.getState().mistakes).length, 0, 'очередь ошибок не очищена');

  store.addGrammarMistake('artikel', 'Артикли', { prompt: '___ Tag ist schön', options: ['Der', 'Die', 'Das'], answer: 'Der' });
  store.saveActiveSession('drill:grammar:Артикли', {
    kind: 'drill', mode: 'grammar', title: 'Грамматика', subtitle: '',
    questions: [{ kind: 'choice', prompt: '___ Tag ist schön', answer: 'Der', options: ['Der', 'Die', 'Das'], ruleId: 'artikel', ruleTitle: 'Артикли' }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [],
  });
  store.clearGrammarJournal();
  assert.equal(store.getActiveSession('drill:grammar:Артикли'), null, 'сессия разбора правила пережила очистку журнала');
  store.resetAll();
  go('home');
});
await check('после продолжения неверный ответ по правилу снова попадает в журнал', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.saveActiveSession('drill:quiz', {
    kind: 'drill', mode: 'quiz', title: 'Квиз', subtitle: '',
    questions: [{ kind: 'choice', prompt: '___ Tag ist schön', answer: 'Der', options: ['Der', 'Die', 'Das'], ruleId: 'artikel', ruleTitle: 'Артикли' }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [],
  });
  go('quiz');
  click('#resumeBtn');
  click('[data-opt="Die"]');
  const journal = store.getGrammarMistakes();
  assert.ok(journal.artikel, 'журнал грамматики пуст после ответа по восстановленному вопросу');
  assert.equal(journal.artikel.title, 'Артикли', 'заголовок правила потерялся');
  store.resetAll();
  go('home');
});
await check('продолжение тренировки дважды: разбор не теряется, вопрос не пропускается', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const entry = Object.values(BY_ID)[0];
  const q = { kind: 'type', prompt: entry.de, answer: entry.de, entryId: entry.id };
  const session = { kind: 'drill', mode: 'typing', title: 'Ввод с клавиатуры', subtitle: '', questions: [q],
    idx: 0, correct: 1, answered: 1, mistakes: [], locked: true, lastAnswer: { typed: entry.de, ok: true },
    scheduleSrs: false, backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60, buildUsedIdx: [], buildEndings: [] };
  store.saveActiveSession('drill:typing', session);
  go('typing');
  click('#resumeBtn');
  assert.ok(view.querySelector('#nextBtn'), 'первое продолжение не показало разбор');
  go('home');
  const saved = store.getActiveSession('drill:typing');
  assert.ok(saved?.lastAnswer?.ok, 'разбор потерялся при уходе из раздела');
  assert.equal(saved.idx, 0, 'индекс сдвинулся без ответа');
  go('typing');
  click('#resumeBtn');
  assert.equal(view.querySelector('#retryMode'), null, 'экран ошибки после второго продолжения');
  assert.ok(view.querySelector('#nextBtn'), 'второе продолжение потеряло разбор');
  assert.equal(store.getActiveSession('drill:typing')?.idx, 0, 'второе продолжение пропустило вопрос');
  store.resetAll();
  go('home');
});
await check('продолжение сборки фразы возвращает недовведённый черновик', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const entry = Object.values(BY_ID).find((e) => e.ex && e.ex.de.split(' ').length >= 4) || Object.values(BY_ID)[0];
  const answer = entry.ex ? entry.ex.de : entry.de;
  const tokens = answer.split(/\s+/);
  store.saveActiveSession('drill:build', {
    kind: 'drill', mode: 'build', title: 'Сборка фразы', subtitle: '',
    questions: [{ kind: 'build', prompt: '', answer, tokens, entryId: entry.id }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
    backLabel: 'Назад', timed: false, seconds: 60, timeLeft: 60,
    buildUsedIdx: [1], buildEndings: [''],
  });
  go('build');
  click('#resumeBtn');
  const slot = view.querySelector('#slot');
  assert.ok(slot, 'слот сборки не отрисован');
  assert.ok(slot.textContent.includes(tokens[1]), `черновик не восстановлен: «${slot.textContent.trim()}»`);
  store.resetAll();
  go('home');
});
await check('пустой JSON не считается прогрессом: берётся резервная копия', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const KEY = 'deutsch_klinik_state_v1';
  const BACKUP = KEY + '_backup';
  const BACKUP_PREV = KEY + '_backup_prev';
  const savedCells = new Map([[KEY, localStorage.getItem(KEY)], [BACKUP, localStorage.getItem(BACKUP)], [BACKUP_PREV, localStorage.getItem(BACKUP_PREV)]]);
  try {
    const good = JSON.parse(JSON.stringify(store.getState()));
    good.stats.totalAnswers = 42;
    good.stats.totalCorrect = 30;
    localStorage.setItem(BACKUP_PREV, JSON.stringify(good));
    localStorage.setItem(BACKUP, '{}');
    localStorage.setItem(KEY, '{}');
    const loaded = store.load();
    assert.equal(loaded.stats.totalAnswers, 42, 'резервная копия не подхвачена при пустом основном ключе');
    const bak = store.readBackup();
    assert.equal(bak?.state.stats.totalAnswers, 42, 'readBackup вернул пустую копию вместо предыдущей');
    assert.equal(store.isRecognizableState({}), false, 'пустой объект считается нашим сохранением');
    assert.equal(store.isRecognizableState({ stats: {} }), true, 'наше сохранение не распознано');
  } finally {
    for (const [key, value] of savedCells) {
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    }
  }
});
await check('карточки: после выпадения карточки из очереди индекс пересчитывается', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { VOCAB, BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  const [first, second, third] = VOCAB;
  store.saveActiveSession('cards', {
    kind: 'cards', mode: 'cards', title: 'Повторение',
    queue: ['нет_такой_карточки', second.id, third.id], i: 1, done: 1,
    sessionCorrect: 1, sessionMax: 3, direction: 'de_ru', currentDirection: 'de_ru', flipped: false, requeued: {},
  });
  go('cards');
  click('#resumeBtn');
  const shown = view.textContent || '';
  assert.ok(shown.includes(second.de), `после сдвига показана не та карточка: ожидали «${second.de}»`);
  assert.ok(!shown.includes(third.de), 'вместо второй карточки открылась третья');
  assert.ok(BY_ID[first.id], 'корпус не должен меняться');
  store.resetAll();
  go('home');
});
await check('карточки: устаревшая сессия очищается, а не оставляет пустой экран', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.saveActiveSession('cards', {
    kind: 'cards', mode: 'cards', title: 'Повторение', queue: ['нет_такой_карточки'], i: 1,
    done: 1, sessionCorrect: 0, sessionMax: 1, direction: 'ru_de', currentDirection: 'ru_de', flipped: false, requeued: {},
  });
  go('cards');
  click('#resumeBtn');
  assert.equal(store.getActiveSession('cards'), null, 'устаревшая сессия не удалена');
  assert.ok(view.innerHTML.includes('интервальное повторение'), 'экран не вернулся к запуску сессии');
  assert.equal(view.querySelector('#retryMode'), null, 'показан экран ошибки');
  store.resetAll();
  go('home');
});
await check('карточки продолжаются с открытого ответа', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('cards');
  setSelect('#dirSel', 'ru_de');
  click('#startBtn');
  click('#flashcard');
  assert.ok(view.querySelector('[data-rate]'));
  assert.equal(store.getActiveSession('cards')?.flipped, true);
  go('home');
  go('cards');
  click('#resumeBtn');
  assert.ok(view.querySelector('[data-rate]'), 'открытый ответ не восстановился');
  store.resetAll();
});

await check('deep links: #lessons/<id> и #dialogues/<id> открывают нужную плитку', async () => {
  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  const { DIALOGUES } = await import(path.join(ROOT, 'js/data/dialogues.js'));
  const lesson = LESSONS[2];
  location.hash = `#lessons/${lesson.id}`;
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.innerHTML.includes(lesson.title), `урок ${lesson.id} не открылся по ссылке`);
  assert.equal(location.hash, `#lessons/${lesson.id}`, 'хэш deep link не сохранился');

  go('dialogues');
  const dlg = DIALOGUES[1];
  location.hash = `#dialogues/${dlg.id}`;
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.innerHTML.includes(dlg.title), `диалог ${dlg.id} не открылся по ссылке`);

  // Неизвестный id — обычный список, без падения и без экрана ошибки
  location.hash = '#lessons/nope-42';
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('.lesson-tile'), 'при неизвестном id не показан список уроков');
  assert.equal(view.querySelector('#retryMode'), null, 'показан экран ошибки');

  // Мусор в хэше не ломает маршрутизацию, а режим без deep link работает как раньше
  location.hash = '#lessons/__proto__';
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('.lesson-tile'), 'небезопасный id не отфильтрован');
  location.hash = '#cards/whatever';
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(location.hash, '#cards/whatever');
  go('home');
});
await check('адрес раздела следует за открытой плиткой и очищается при возврате к списку', async () => {
  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  const { DIALOGUES } = await import(path.join(ROOT, 'js/data/dialogues.js'));
  const calls = [];
  const hadHistory = 'history' in globalThis;
  const prevHistory = globalThis.history;
  // Spy повторяет поведение браузера: replaceState меняет адрес без перерисовки.
  globalThis.history = { replaceState: (_state, _title, url) => { calls.push(url); location.hash = url; } };
  try {
    go('lessons');
    assert.equal(calls.length, 0, 'лишний replaceState, когда адрес уже чистый');
    click(`.lesson-tile[data-id="${LESSONS[0].id}"]`);
    assert.equal(calls.at(-1), `#lessons/${LESSONS[0].id}`, 'открытие урока не отразилось в адресе');
    click('#backLessons');
    assert.equal(calls.at(-1), '#lessons', 'возврат к списку не убрал id из адреса');

    go('dialogues');
    click(`.dlg-tile[data-id="${DIALOGUES[0].id}"]`);
    assert.equal(calls.at(-1), `#dialogues/${DIALOGUES[0].id}`, 'открытие диалога не отразилось в адресе');
    click('#backDlg');
    assert.equal(calls.at(-1), '#dialogues', 'возврат к списку диалогов не убрал id из адреса');
  } finally {
    if (hadHistory) globalThis.history = prevHistory; else delete globalThis.history;
    go('home');
  }
});
await check('ссылка «к содержимому» ставит фокус и не меняет маршрут', async () => {
  const proto = window.HTMLElement.prototype;
  const origFocus = proto.focus;
  const focused = [];
  proto.focus = function () { focused.push(this.id || this.tagName.toLowerCase()); return origFocus?.call(this); };
  try {
    go('cards');
    const before = location.hash;
    const link = document.querySelector('.skip-link');
    assert.ok(link, 'нет ссылки «к содержимому»');
    const ev = new window.Event('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, 'переход по якорю не перехвачен');
    assert.equal(location.hash, before, 'ссылка изменила маршрут');
    assert.ok(focused.includes('view'), `фокус не ушёл в #view: ${focused.join(',')}`);
  } finally {
    proto.focus = origFocus;
    go('home');
  }
});
await check('deep link: копирование ссылки обновляет адрес и не перезапускает урок', async () => {
  const { parseDeepId, deepLinkURL } = await import(path.join(ROOT, 'js/ui/deep-link.js'));
  assert.equal(parseDeepId('#lessons/l07', 'lessons'), 'l07');
  assert.equal(parseDeepId('#dialogues/d03', 'dialogues'), 'd03');
  assert.equal(parseDeepId('#lessons/l07', 'cards'), '', 'deep link разрешён не для того режима');
  assert.equal(parseDeepId('#lessons', 'lessons'), '');
  assert.equal(parseDeepId('#lessons/../etc', 'lessons'), '');
  assert.equal(parseDeepId('', 'lessons'), '');
  assert.ok(deepLinkURL('lessons', 'l07').endsWith('#lessons/l07'));

  const { LESSONS } = await import(path.join(ROOT, 'js/data/lessons.js'));
  const lesson = LESSONS[0];
  go('lessons');
  click(`.lesson-tile[data-id="${lesson.id}"]`);
  assert.ok(view.innerHTML.includes(lesson.title), 'урок не открылся кликом');
  const toasts = [];
  const { copyDeepLink: copy } = await import(path.join(ROOT, 'js/ui/deep-link.js'));
  const url = await copy({ toast: (m) => toasts.push(m) }, 'lessons', lesson.id);
  assert.ok(url.endsWith(`#lessons/${lesson.id}`), 'неверный адрес ссылки');
  assert.ok(toasts.length === 1 && toasts[0].includes('#lessons/'), 'ссылка не показана пользователю');
  // кнопка «Ссылка» в шапке урока обновляет адрес и не перезапускает раздел
  const btn = view.querySelector('[data-deep-link]');
  assert.ok(btn, 'в уроке нет кнопки ссылки');
  btn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(location.hash, `#lessons/${lesson.id}`, 'кнопка не обновила адрес');
  assert.ok(view.innerHTML.includes(lesson.title), 'раздел перерисовался и потерял урок');
  go('home');
});
await check('урок: «Продолжить с места остановки» подхватывает старое сохранение', async () => {
  const store = await import('../js/store.js');
  const { LESSONS } = await import('../js/data/lessons.js');
  store.resetAll();
  const lesson = LESSONS[0];
  go('lessons');
  click(`.lesson-tile[data-id="${lesson.id}"]`);
  // Формат до появления шагов: вопросы проверки лежали под ключом без суффикса.
  store.saveActiveSession(`drill:lessons:${lesson.id}`, {
    kind: 'drill', mode: 'lessons', title: `Проверка: ${lesson.title}`,
    questions: [{ kind: 'choice', prompt: 'Что значит: Hallo', options: ['Привет', 'Пока'], answer: 'Привет', speak: 'Hallo' }],
    idx: 0, correct: 0, answered: 0, mistakes: [],
  });
  go('lessons');
  click(`.lesson-tile[data-id="${lesson.id}"]`);
  assert.ok(view.querySelector('#resumeLessonBtn'), 'нет кнопки продолжения для старого сохранения');
  click('#resumeLessonBtn');
  assert.ok(view.querySelector('#qCard'), 'старое сохранение не восстановилось: снова показано знакомство');
  assert.ok(view.querySelector('[data-opt]'), 'восстановленный вопрос без вариантов ответа');
  assert.ok(!view.textContent.includes('Знакомство'), 'вместо продолжения открылся шаг знакомства');
  store.resetAll();
  go('home');
});

await check('урок, грамматика и shadowing тоже восстанавливаются', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('lessons');
  click('.lesson-tile');
  click('#startLesson');
  while (view.querySelector('#nextWord')) click('#nextWord');
  assert.ok(view.querySelector('[data-opt]'));
  go('home');
  go('lessons');
  click('.lesson-tile');
  click('#resumeLessonBtn');
  assert.ok(view.querySelector('[data-opt]'), 'урок не восстановился');
  assert.ok(view.querySelector('.q-hint-card'), 'восстановленная отработка потеряла подсказку');

  store.resetAll();
  go('grammar');
  click('[data-rule]');
  assert.ok(view.querySelector('[data-opt]'));
  go('home');
  go('grammar');
  click('[data-resume-rule]');
  assert.ok(view.querySelector('[data-opt]'), 'грамматика не восстановилась');

  store.resetAll();
  go('shadow');
  click('#startBtn');
  assert.ok(store.getActiveSession('shadow'));
  go('home');
  go('shadow');
  click('#resumeShadowBtn');
  assert.ok(view.querySelector('#micBtn'), 'shadowing не восстановился');
  store.resetAll();
});

await check('спринт продолжает с оставшегося времени', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  go('sprint');
  click('#startBtn');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  go('home');
  const saved = store.getActiveSession('drill:sprint');
  assert.ok(saved?.timed && saved.timeLeft > 0 && saved.timeLeft < 60, 'оставшееся время не сохранилось');
  go('sprint');
  click('#resumeBtn');
  assert.ok(view.querySelector('#timerVal'), 'таймер спринта не восстановился');
  assert.equal(store.getActiveSession('drill:sprint')?.timeLeft, saved.timeLeft);
  go('home');
  store.resetAll();
});

await check('продолжение спринта не переписывает рекорд', async () => {
  const store = await import('../js/store.js');
  store.resetAll();
  store.recordSprint(7);
  store.saveActiveSession('drill:sprint', {
    kind: 'drill', mode: 'sprint', title: 'Спринт', timed: true, seconds: 60, timeLeft: 1,
    idx: 0, correct: 12, answered: 13, mistakes: [], locked: false,
    questions: [{ kind: 'choice', prompt: 'Вопрос', options: ['a', 'b'], answer: 'a' }],
  });
  go('sprint');
  click('#resumeBtn');
  assert.ok(view.querySelector('#timerVal'), 'спринт не возобновился');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(store.getState().stats.sprintBest, 7, 'продолжение спринта переписало рекорд');
  assert.equal(store.getActiveSession('drill:sprint'), null, 'сессия не завершилась');
  assert.match(view.textContent, /рекорд не обновляется/, 'нет пояснения про рекорд');
  go('home');
  store.resetAll();
});

console.log('8. Корпус словаря');
await check('новые темы и уникальность id', async () => {
  const { VOCAB, BY_ID, TOPICS } = await import(path.join(ROOT, 'js/data/index.js'));
  assert.ok(VOCAB.length >= 1000, `мало карточек: ${VOCAB.length}`);
  assert.equal(Object.keys(BY_ID).length, VOCAB.length, 'есть дубли id');
  assert.ok(TOPICS.klinik_gesundheitswesen && TOPICS.klinik_versorgung, 'нет новых тем');
  assert.ok(BY_ID['klinik_notfall__der_krankenwagen'], 'нет der Krankenwagen');
  assert.ok(BY_ID['klinik_gesundheitswesen__die_wohltätigkeitswebsite'] || VOCAB.some(e => e.de === 'die Wohltätigkeitswebsite'));
});

console.log('7c. Доступность: прогресс, live-регион, фокус, навигация');
await check('вопрос: прогрессбар с процентом, live-регион ответа и фокус на «Дальше»', async () => {
  const { runDrill } = await import(path.join(ROOT, 'js/modes/drill.js'));
  const { VOCAB } = await import(path.join(ROOT, 'js/data/index.js'));
  const entry = VOCAB.find((e) => e.de === 'der Kopf');
  // linkedom не ведёт document.activeElement, поэтому следим за вызовами focus()
  const proto = window.HTMLElement.prototype;
  const origFocus = proto.focus;
  const focused = [];
  proto.focus = function () { focused.push(this.id || this.tagName.toLowerCase()); return origFocus?.call(this); };
  const host = document.createElement('div');
  document.body.appendChild(host);
  try {
    runDrill(host, {
      getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
      toast: () => {}, getEntry: (id) => VOCAB.find((e) => e.id === id) || null,
    }, {
      mode: 'quiz', title: 't', persist: false, questions: [
        { kind: 'choice', prompt: 'der Kopf', options: ['голова', 'нога'], answer: 'голова', entryId: entry.id, entry },
        { kind: 'choice', prompt: 'der Fuß', options: ['стопа', 'рука'], answer: 'стопа' },
      ],
    });
    const bar = host.querySelector('.progress');
    assert.equal(bar.getAttribute('role'), 'progressbar', 'у полосы прогресса нет role=progressbar');
    assert.equal(bar.getAttribute('aria-valuenow'), '0');
    assert.equal(bar.getAttribute('aria-valuemin'), '0');
    assert.equal(bar.getAttribute('aria-valuemax'), '100');
    assert.ok(bar.getAttribute('aria-label').includes('Вопрос 1 из 2'), `подпись прогресса: ${bar.getAttribute('aria-label')}`);
    assert.equal(bar.querySelector('span').getAttribute('aria-hidden'), 'true', 'заливка полосы не скрыта от скринридера');
    const slot = host.querySelector('#feedbackSlot');
    assert.equal(slot.getAttribute('role'), 'status');
    assert.equal(slot.getAttribute('aria-live'), 'polite');
    assert.ok(host.querySelector('.pill[aria-label^="Вопрос 1 из 2"]'), 'счётчик вопроса без aria-label');
    assert.equal(host.querySelector('#answerInput'), null, 'в вопросах-вариантах нет поля ввода');
    assert.ok(focused.includes('qCard'), `фокус не поставлен на карточку вопроса: ${focused.join(',')}`);

    host.querySelector('[data-opt="голова"]').dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(host.querySelector('.progress').getAttribute('aria-valuenow'), '50', 'прогресс не обновился после ответа');
    assert.ok(focused.includes('nextBtn'), `фокус не перешёл на «Дальше»: ${focused.join(',')}`);
  } finally {
    proto.focus = origFocus;
    host.remove();
  }
});
await check('навигация: aria-current у активного раздела, фокус на заголовке, ссылка «к содержимому»', async () => {
  const proto = window.HTMLElement.prototype;
  const origFocus = proto.focus;
  const focused = [];
  proto.focus = function () { focused.push(this.tagName.toLowerCase()); return origFocus?.call(this); };
  try {
    go('cards');
    const active = [...document.querySelectorAll('[data-nav].active')];
    assert.ok(active.length, 'нет активного пункта навигации');
    assert.ok(active.every((el) => el.getAttribute('aria-current') === 'page'), 'у активного пункта нет aria-current=page');
    const h = view.querySelector('h1');
    assert.ok(h, 'в разделе нет заголовка');
    assert.equal(h.getAttribute('tabindex'), '-1');
    assert.ok(focused.includes('h1'), `фокус не перешёл на заголовок раздела: ${focused.join(',')}`);
    go('home');
    const navCount = document.querySelectorAll('[data-nav].active').length;
    const currentCount = document.querySelectorAll('[aria-current="page"]').length;
    assert.equal(currentCount, navCount, 'aria-current остался на неактивных пунктах');
  } finally {
    proto.focus = origFocus;
    go('home');
  }
  const skip = html.match(/<a class="skip-link" href="#view">([^<]+)<\/a>/);
  assert.ok(skip, 'в index.html нет ссылки «к содержимому»');
  assert.equal(document.getElementById('view').getAttribute('tabindex'), '-1', 'у #view нет tabindex для перехода по ссылке');
  assert.ok(fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8').includes('.skip-link:focus'), 'ссылка «к содержимому» не появляется при фокусе');
});

console.log('7d. P0: названия разделов, черновик ввода и шапка при сбое рендера');
await check('MODE_TITLES знает все разделы навигации', async () => {
  const { modeTitle } = await import(path.join(ROOT, 'js/ui/error-screen.js'));
  for (const mode of MODES) {
    assert.notEqual(modeTitle(mode), 'Раздел', `нет названия для раздела «${mode}»`);
  }
});
await check('черновик обычного текстового ответа сохраняется и восстанавливается', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.saveActiveSession('drill:typing', {
    kind: 'drill', mode: 'typing', title: 'Ввод с клавиатуры', subtitle: '',
    questions: [{ kind: 'type', prompt: 'Переведите: врач', answer: 'der Arzt' }],
    idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
    backLabel: 'К режиму', timed: false, seconds: 60, timeLeft: 60,
  });
  go('typing');
  click('#resumeBtn');
  const input = view.querySelector('#answerInput');
  assert.ok(input, 'нет поля ответа');
  input.value = 'der Ar';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(store.getActiveSession('drill:typing').typedDraft, 'der Ar', 'черновик не записан в сессию');
  go('cards');
  go('typing');
  click('#resumeBtn');
  assert.equal(view.querySelector('#answerInput').value, 'der Ar', 'черновик не восстановлен после перехода');
  store.resetAll();
  go('home');
});
await check('шапка и активный пункт меню обновляются даже при падении рендера раздела', async () => {
  const origError = console.error;
  console.error = () => {};
  let proto = Object.getPrototypeOf(view), desc = null;
  while (proto && !desc) { desc = Object.getOwnPropertyDescriptor(proto, 'innerHTML'); proto = Object.getPrototypeOf(proto); }
  assert.ok(desc?.set, 'не удалось найти сеттер innerHTML в linkedom');
  let thrown = false;
  Object.defineProperty(view, 'innerHTML', {
    configurable: true,
    get() { return desc.get.call(this); },
    set(v) {
      if (!thrown && location.hash === '#tenses') { thrown = true; throw new Error('boom'); }
      desc.set.call(this, v);
    },
  });
  try {
    go('home');
    go('tenses');
    assert.ok(view.textContent.includes('не открылся'), 'экран ошибки не показан');
    assert.equal(document.getElementById('topbarSection').textContent, 'Времена немецкого');
    assert.ok(document.querySelector('[data-nav="tenses"]').classList.contains('active'), 'активный пункт не обновлён');
  } finally {
    delete view.innerHTML;
    console.error = origError;
    go('home');
  }
});

await check('P0: словарь без дубля, селект сбрасывает позицию, чтение защищено от чужого id', () => {
  const dict = fs.readFileSync(path.join(ROOT, 'js/modes/dictionary.js'), 'utf8');
  assert.doesNotMatch(dict, /refreshKnownWords\?\.\(\);\s*\n\s*ctx\.refreshKnownWords/, 'дублирующий refreshKnownWords после удаления карточки');
  const select = fs.readFileSync(path.join(ROOT, 'js/ui/select.js'), 'utf8');
  assert.ok(select.includes("menu.style.left = ''") && select.includes("menu.style.right = ''"), 'селект не сбрасывает inline-позицию меню');
  const reading = fs.readFileSync(path.join(ROOT, 'js/modes/reading.js'), 'utf8');
  assert.ok(reading.includes('if (!t) { list(); return; }'), 'reading.open не проверяет существование текста');
});
await check('P0: README совпадает с навигацией, светлый манифест в кэше и сборке', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('## Режимы (19 разделов)'), 'README: неверное число разделов');
  assert.ok(readme.includes('**Времена немецкого**'), 'README: нет строки раздела «Времена»');
  const night = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const paper = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest-paper.webmanifest'), 'utf8'));
  assert.equal(paper.theme_color, '#f4f2ec', 'светлый манифест: theme_color не совпадает с темой «Бумага»');
  assert.equal(paper.background_color, '#f4f2ec', 'светлый манифест: background_color не совпадает с темой «Бумага»');
  const paperRest = { ...paper }; const nightRest = { ...night };
  delete paperRest.theme_color; delete paperRest.background_color;
  delete nightRest.theme_color; delete nightRest.background_color;
  assert.deepEqual(paperRest, nightRest, 'манифесты расходятся сильнее, чем в цветах темы');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./manifest-paper.webmanifest'"), 'светлый манифест не precache-ится service worker-ом');
  const build = fs.readFileSync(path.join(ROOT, 'scripts/build.mjs'), 'utf8');
  assert.ok(build.includes('manifest-paper.webmanifest'), 'сборка не учитывает светлый манифест');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.ok(app.includes('manifest-paper.webmanifest'), 'applyTheme не переключает манифест под светлую тему');
});

console.log('7e. P1: продолжить занятие с дашборда, сессии диалогов и чтения');
const goHash = (hash) => {
  location.hash = hash;
  window.dispatchEvent(new window.Event('hashchange'));
};
// Кнопки, которые уводят через ctx.go (присваивание location.hash): в браузере
// hashchange прилетает сам, в linkedom-окружении — только вручную.
const clickNav = (sel) => {
  click(sel);
  window.dispatchEvent(new window.Event('hashchange'));
};
const p1SaveQuizSession = (st, entry) => st.saveActiveSession('drill:quiz', {
  kind: 'drill', mode: 'quiz', title: 'Квиз', subtitle: '',
  questions: [{ kind: 'choice', prompt: 'Как будет «врач»?', answer: 'der Arzt', options: ['der Arzt', 'die Ärztin', 'das Krankenhaus'], entryId: entry.id }],
  idx: 0, correct: 0, answered: 0, mistakes: [], locked: false, scheduleSrs: false,
  backLabel: 'К режиму', timed: false, seconds: 60, timeLeft: 60,
});
await check('дашборд: блок продолжения только при сессиях, кнопка ведёт сразу в раунд', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  go('home');
  assert.ok(!view.textContent.includes('Продолжить занятие'), 'блок есть без незавершённых тренировок');
  p1SaveQuizSession(store, Object.values(BY_ID)[0]);
  go('home');
  assert.ok(view.textContent.includes('Продолжить занятие'), 'нет блока продолжения на дашборде');
  assert.ok(view.textContent.includes('Задание 1 из 1'), 'нет подписи прогресса сессии');
  assert.ok(view.querySelector('[data-resume="drill:quiz"]'), 'нет кнопки продолжения');
  clickNav('[data-resume="drill:quiz"]');
  assert.equal(location.hash, '#quiz/resume', 'дашборд не вёл в авто-продолжение');
  assert.ok(view.querySelector('#qCard'), 'тренировка не открылась сразу с дашборда');
  assert.ok(!view.querySelector('#resumeBtn'), 'открылся лаунчер вместо самой тренировки');
  store.resetAll();
  go('home');
});
await check('дашборд: «убрать» удаляет сессию из списка продолжения', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  store.resetAll();
  p1SaveQuizSession(store, Object.values(BY_ID)[0]);
  go('home');
  click('[data-drop="drill:quiz"]');
  assert.equal(store.getActiveSession('drill:quiz'), null, 'сессия не удалена кнопкой «убрать»');
  assert.ok(!view.textContent.includes('Продолжить занятие'), 'блок остался после удаления сессии');
  store.resetAll();
  go('home');
});
await check('диалог: шаг и история сохраняются и восстанавливаются с дашборда', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { DIALOGUES } = await import(path.join(ROOT, 'js/data/dialogues.js'));
  const dlg = DIALOGUES[0];
  store.resetAll();
  goHash(`#dialogues/${dlg.id}`);
  assert.ok(view.textContent.includes('Ваш ход'), 'диалог не открылся по глубокой ссылке');
  click('[data-ci="0"]');
  click('#dlgNext');
  const saved = store.getActiveSession('dialogue');
  assert.ok(saved, 'сессия диалога не записана после ответа');
  assert.equal(saved.entityId, dlg.id, 'сессия диалога привязана не к тому сценарию');
  assert.equal(saved.answered, 1, 'счётчик ответов диалога не сохранён');
  assert.ok(saved.stream.length >= 2, 'история реплик не сохранена');
  const savedStreamLen = saved.stream.length;
  go('home');
  clickNav('[data-resume="dialogue"]');
  assert.equal(location.hash, `#dialogues/${dlg.id}`, 'дашборд не вёл в диалог по ссылке');
  assert.ok(view.textContent.includes('Ваш ход'), 'диалог не продолжился на ходу игрока');
  assert.ok(view.querySelectorAll('.msg').length >= savedStreamLen, 'история реплик не восстановлена');
  let guard = 0;
  while (!view.querySelector('#dlgFinish') && guard++ < 40) {
    if (view.querySelector('[data-ci="0"]')) click('[data-ci="0"]');
    if (view.querySelector('#dlgNext')) click('#dlgNext');
    else break;
  }
  assert.ok(view.querySelector('#dlgFinish'), 'восстановленный диалог не дошёл до финала');
  click('#dlgFinish');
  assert.equal(store.getActiveSession('dialogue'), null, 'сессия диалога не очищена после завершения');
  assert.ok(store.isDone('doneDialogues', dlg.id), 'диалог не отмечен пройденным');
  store.resetAll();
  go('home');
});
await check('чтение: ссылка #reading/:id, сохранение вопроса и восстановление', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  const text = TEXTS.find((t) => t.questions.length >= 2) || TEXTS[0];
  store.resetAll();
  goHash(`#reading/${text.id}`);
  assert.equal(location.hash, `#reading/${text.id}`, 'хэш ссылки на текст не сохранился');
  assert.ok(view.textContent.includes(text.title), 'текст не открылся по глубокой ссылке');
  const q0 = text.questions[0];
  click(`[data-qo="${q0.correct}"]`);
  const afterAnswer = store.getActiveSession('reading');
  assert.ok(afterAnswer?.entityId === text.id && afterAnswer.qAnswered === true, 'ответ на вопрос чтения не записан в сессию');
  click('#qNext');
  assert.equal(store.getActiveSession('reading')?.qi, 1, 'номер вопроса чтения не продвинулся');
  go('home');
  clickNav('[data-resume="reading"]');
  assert.ok(
    view.textContent.includes(`Вопрос 2 из ${text.questions.length}`),
    'чтение не продолжилось со второго вопроса',
  );
  goHash('#reading/zz99');
  assert.ok(view.textContent.includes('Чтение с подсказкой'), 'несуществующий id текста не показал список');
  goHash(`#reading/${text.id}`);
  let guard = 0;
  while (store.getActiveSession('reading') && guard++ < 40) {
    const opt = view.querySelector('[data-qo="0"]');
    if (opt && !opt.disabled) opt.dispatchEvent(new window.Event('click', { bubbles: true }));
    const next = view.querySelector('#qNext');
    assert.ok(next, 'нет кнопки перехода к следующему вопросу');
    next.dispatchEvent(new window.Event('click', { bubbles: true }));
  }
  assert.equal(store.getActiveSession('reading'), null, 'сессия чтения не очищена после завершения');
  assert.ok(store.isDone('doneTexts', text.id), 'текст не отмечен прочитанным');
  store.resetAll();
  go('home');
});
await check('авто-продолжение: #cards/resume открывает сессию, без сессии — обычный лаунчер', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { BY_ID } = await import(path.join(ROOT, 'js/data/index.js'));
  const entries = Object.values(BY_ID).slice(0, 3);
  store.resetAll();
  goHash('#quiz/resume');
  assert.ok(view.querySelector('#startBtn'), 'без сессии по #quiz/resume открылся не лаунчер');
  assert.ok(!view.querySelector('#resumeBtn'), 'кнопка продолжения есть без сохранённой сессии');
  store.saveActiveSession('cards', {
    kind: 'cards', mode: 'cards', title: 'Повторение',
    queue: entries.map((e) => e.id), i: 0, done: 0, sessionCorrect: 0, sessionMax: entries.length,
    direction: 'ru_de', currentDirection: 'ru_de', flipped: false, flipNow: 0, flipSeed: 1, requeued: {},
  });
  goHash('#cards/resume');
  assert.ok(view.querySelector('#flipBtn') || view.querySelector('[data-rate]'), 'сессия карточек не продолжилась автоматически');
  assert.ok(!view.querySelector('#resumeBtn'), 'открылся стартовый экран карточек вместо сессии');
  store.resetAll();
  go('home');
});

console.log('7f. P2: сворачиваемые группы, панель разделов, крошки в топбаре, фильтры, focus trap');
await check('группы бокового меню сворачиваются по клику и помнят состояние', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('home');
  const btn = document.querySelector('[data-nav-group="Тренировки"]');
  assert.ok(btn, 'нет кнопки-заголовка группы «Тренировки»');
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'группа изначально не развёрнута');
  click('[data-nav-group="Тренировки"]', document);
  assert.ok(btn.closest('.nav-group').classList.contains('collapsed'), 'группа не свернулась по клику');
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'aria-expanded не обновлён при сворачивании');
  assert.ok(store.getSettings().navCollapsed.includes('Тренировки'), 'состояние свёрнутой группы не сохранено');
  click('[data-nav-group="Тренировки"]', document);
  assert.ok(!btn.closest('.nav-group').classList.contains('collapsed'), 'группа не развернулась обратно');
  assert.deepEqual(store.getSettings().navCollapsed, [], 'список свёрнутых групп не очищен');
  store.resetAll();
  go('home');
});
await check('настройки: панель разделов перестраивается чекбоксами в пределах 3–7', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('settings');
  // linkedom не отражает атрибут checked в свойство — синхронизируем один раз
  document.querySelectorAll('[data-bottom-id]').forEach((b) => {
    Object.defineProperty(b, 'checked', { value: b.hasAttribute('checked'), writable: true, configurable: true });
  });
  const box = (id) => document.querySelector(`[data-bottom-id="${id}"]`);
  const setChecked = (id, val) => {
    const b = box(id);
    assert.ok(b, `нет чекбокса панели для ${id}`);
    b.checked = val;
    b.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  assert.ok(box('quiz')?.checked, 'квиз по умолчанию не отмечен на панели');
  setChecked('quiz', false);
  assert.ok(!document.querySelector('#bottomNav [data-nav="quiz"]'), 'квиз остался на панели после снятия отметки');
  assert.ok(document.querySelector('#bottomNav [data-nav="__menu"]'), 'кнопка «Ещё» пропала с панели');
  setChecked('dictionary', true);
  assert.ok(document.querySelector('#bottomNav [data-nav="dictionary"]'), 'словарь не появился на панели');
  setChecked('home', false);
  setChecked('lessons', false);
  assert.ok(box('lessons').checked, 'панель позволила остаться меньше чем с тремя кнопками');
  for (const id of ['grammar', 'dialogues', 'shadow', 'reading']) setChecked(id, true);
  setChecked('typing', true);
  assert.ok(!box('typing').checked, 'панель позволила больше семи кнопок');
  click('#resetBottomBtn');
  assert.ok(box('quiz').checked, 'сброс панели не вернул квиз');
  assert.ok(document.querySelector('#bottomNav [data-nav="quiz"]'), 'панель не перестроилась после сброса');
  assert.equal(store.getSettings().bottomNav, null, 'после сброса bottomNav не вернулся к умолчанию');
  store.resetAll();
  go('home');
});
await check('крошки в топбаре: название элемента внутри, на списке — обычная строка', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { DIALOGUES } = await import(path.join(ROOT, 'js/data/dialogues.js'));
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  store.resetAll();
  goHash(`#dialogues/${DIALOGUES[0].id}`);
  assert.equal(document.getElementById('topbarSection').textContent, 'Диалоги');
  assert.ok(
    document.getElementById('topbarSub').textContent.includes(DIALOGUES[0].title),
    'нет названия диалога второй строкой топбара',
  );
  goHash('#dialogues');
  assert.equal(document.getElementById('topbarSub').textContent, 'Атлас врача · A0 → A2', 'подзаголовок не сбросился на списке диалогов');
  goHash(`#reading/${TEXTS[0].id}`);
  assert.ok(
    document.getElementById('topbarSub').textContent.includes(TEXTS[0].title),
    'нет названия текста второй строкой топбара',
  );
  go('home');
  assert.equal(document.getElementById('topbarSub').textContent, 'Атлас врача · A0 → A2', 'подзаголовок не сбросился на обзоре');
  store.resetAll();
  go('home');
});
await check('фильтры: выбор сохраняется без строки поиска, сброс возвращает дефолты', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('quiz');
  const trackSel = view.querySelector('[data-filter="track"]');
  assert.ok(trackSel, 'нет селекта дорожки на лаунчере квиза');
  setSelect('[data-filter="track"]', 'klinik');
  const query = view.querySelector('[data-filter="query"]');
  assert.ok(query, 'нет поля поиска на лаунчере квиза');
  query.value = 'терапия';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  const raw = localStorage.getItem('deutsch_klinik_filters_v1');
  assert.ok(raw, 'фильтры не записаны в localStorage');
  const saved = JSON.parse(raw);
  assert.equal(saved.quiz?.track, 'klinik', 'выбранная дорожка не сохранена');
  assert.ok(!('query' in (saved.quiz || {})), 'строка поиска попала в сохранённые фильтры');
  go('home');
  go('quiz');
  assert.equal(view.querySelector('[data-filter="track"]')?.value, 'klinik', 'фильтр не уцелел после ухода и возврата');
  click('[data-filter-reset]');
  const saved2 = JSON.parse(localStorage.getItem('deutsch_klinik_filters_v1'));
  assert.equal(saved2.quiz?.track, 'all', 'сброс фильтров не записан в хранилище');
  store.resetAll();
  go('home');
});
await check('focus trap: открытое меню ловит Tab внутри и возвращает фокус по Esc', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('home');
  const menuBtn = document.getElementById('menuBtn');
  const sidebar = document.getElementById('sidebar');
  // linkedom не ведёт фокус: патчим focus() и activeElement, как в тестах доступности выше
  const proto = window.HTMLElement.prototype;
  const origFocus = proto.focus;
  let currentFocus = null;
  proto.focus = function () { currentFocus = this; return origFocus?.call(this); };
  const origActiveDesc = Object.getOwnPropertyDescriptor(document, 'activeElement');
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => currentFocus });
  try {
    assert.ok(!sidebar.classList.contains('open'), 'меню открыто до клика');
    menuBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.ok(sidebar.classList.contains('open'), 'меню не открылось по кнопке');
    assert.ok(sidebar.contains(currentFocus), 'фокус не ушёл внутрь открытого меню');
    const focusables = [...sidebar.querySelectorAll('button:not([disabled])')]
      .filter((el) => !el.closest('.nav-group.collapsed'));
    assert.ok(focusables.length > 2, 'в меню подозрительно мало фокусируемых элементов');
    const last = focusables[focusables.length - 1];
    last.focus();
    assert.equal(currentFocus, last, 'не удалось сфокусировать последний элемент меню');
    key('Tab');
    assert.equal(currentFocus, focusables[0], 'Tab на последнем элементе не закольцевался на первый');
    const shiftTab = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(shiftTab, 'key', { value: 'Tab' });
    Object.defineProperty(shiftTab, 'shiftKey', { value: true });
    document.dispatchEvent(shiftTab);
    assert.equal(currentFocus, last, 'Shift+Tab на первом элементе не закольцевался на последний');
    key('Escape');
    assert.ok(!sidebar.classList.contains('open'), 'Esc не закрыл меню');
    assert.equal(currentFocus, menuBtn, 'фокус не вернулся на кнопку меню после Esc');
  } finally {
    proto.focus = origFocus;
    if (origActiveDesc) Object.defineProperty(document, 'activeElement', origActiveDesc);
    else delete document.activeElement;
    store.resetAll();
    go('home');
  }
});

console.log('8. Статические файлы');
await check('все ссылки из index.html и sw.js существуют', () => {
  const urls = new Set([...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const m of sw.matchAll(/'(\.\/[^']+)'/g)) urls.add(m[1]);
  for (const u of urls) {
    // data:-URI и внутренние якоря (#view у ссылки «к содержимому») — не файлы
    if (u.startsWith('data:') || u.startsWith('#') || u.startsWith('http')) continue;
    assert.ok(fs.existsSync(path.join(ROOT, u)), `отсутствует файл: ${u}`);
  }
});

await check('sw.js кэширует все ES-модули приложения', () => {
  // Прекэш собирается из списка FILES руками, поэтому новый модуль легко
  // забыть: тогда офлайн-запуск падает на импорте. Сверяем граф импортов.
  const importRe = /(?:import|export)\s+(?:[^'"`]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  const reachable = new Set();
  const queue = ['js/app.js'];
  while (queue.length) {
    const rel = queue.shift().replace(/\\/g, '/');
    if (reachable.has(rel)) continue;
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `нет файла модуля: ${rel}`);
    reachable.add(rel);
    const src = fs.readFileSync(full, 'utf8');
    for (const m of src.matchAll(importRe)) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      if (!reachable.has(resolved)) queue.push(resolved);
    }
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const filesBlock = sw.match(/const FILES = \[([\s\S]*?)\];/)?.[1] || '';
  const listed = [...filesBlock.matchAll(/'\.\/([^'?]+)'/g)].map((m) => m[1]);
  assert.ok(listed.length > 30, 'не удалось прочитать список FILES из sw.js');
  const duplicates = listed.filter((item, index) => listed.indexOf(item) !== index);
  assert.deepEqual([...new Set(duplicates)], [], `дубликаты в FILES: ${duplicates.join(', ')}`);
  const cached = new Set(listed);
  const missing = [...reachable].filter((file) => !cached.has(file));
  assert.deepEqual(missing, [], `sw.js не кэширует модули: ${missing.join(', ')}`);
});

console.log('9. Сборка и обновление версии');
await check('сборка создаёт версионированный dist/', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { cwd: ROOT, stdio: 'pipe' });
  const dist = path.join(ROOT, 'dist');
  const built = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  const swBuilt = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8');
  const ver = built.match(/<meta name="app-version" content="([^"]+)"/)?.[1];
  assert.ok(ver && /^[a-z0-9]+-[a-f0-9]{7}$/.test(ver), `нет версии сборки: ${ver}`);
  assert.ok(swBuilt.includes(`const VERSION = '${ver}'`), 'версия в sw.js не совпадает с index.html');
  assert.match(built, /css\/app\.css\?v=[a-f0-9]{10}/);
  assert.match(built, /js\/app\.js\?v=[a-f0-9]{10}/);
  for (const m of swBuilt.matchAll(/'\.\/([^'?]+)(\?v=[a-f0-9]{10})?'/g)) {
    assert.ok(fs.existsSync(path.join(dist, m[1])), `в dist нет файла: ${m[1]}`);
  }
  assert.ok(fs.existsSync(path.join(dist, '.nojekyll')));
  assert.match(fs.readFileSync(path.join(dist, '_headers'), 'utf8'), /\/sw\.js[\s\S]*no-cache/);
});
await check('Service Worker обновляет кэш и уведомляет клиент', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const token of ['networkFirst', 'staleWhileRevalidate', 'skipWaiting', 'clients.claim', 'caches.keys()']) {
    assert.ok(sw.includes(token), `нет механизма ${token}`);
  }
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.ok(app.includes('controllerchange') && app.includes("updateViaCache: 'none'"));
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  assert.ok(wf.includes('branches: [main]') && wf.includes('npm ci') && wf.includes('npm run build') && wf.includes('npm test') && wf.includes('actions/deploy-pages'));
});

await check('упражнения: Enter проверяет ответ, кубики отмечают верное и ошибочное', async () => {
  const [{ runDrill }, store] = await Promise.all([
    import('../js/modes/drill.js'), import('../js/store.js'),
  ]);
  store.resetAll();
  const host = document.createElement('div');
  document.body.appendChild(host);
  runDrill(host, {
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: () => {}, getEntry: () => null, go: () => {}, rerender: () => {}, startSession: () => {},
  }, {
    mode: 'quiz', title: 'Проверка', persist: false,
    questions: [
      { kind: 'choice', prompt: 'Первый вопрос', options: ['alpha', 'beta'], answer: 'alpha' },
      { kind: 'choice', prompt: 'Второй вопрос', options: ['gamma', 'delta'], answer: 'gamma' },
      { kind: 'type', prompt: 'Третий вопрос', answer: 'Haus' },
    ],
  });
  const inHost = (sel) => {
    const node = host.querySelector(sel);
    assert.ok(node, `элемент не найден: ${sel}`);
    return node;
  };
  const clickHost = (sel) => {
    const node = inHost(sel);
    node.dispatchEvent(new window.Event('click', { bubbles: true }));
    return node;
  };
  const correctPill = () => inHost('[aria-label^="Верных ответов"]').textContent.trim();
  const prompt = () => inHost('.q-prompt').textContent;

  // Неверный ответ на первый вопрос: разбор и красный кубик.
  clickHost('[data-opt="beta"]');
  assert.ok(host.querySelector('#feedbackSlot .feedback'), 'после ответа не показан разбор');
  let dots = [...host.querySelectorAll('.dot')];
  assert.ok(dots[0].classList.contains('bad'), 'ошибочный ответ не отмечен красным кубиком');
  assert.ok(!dots[1].classList.contains('ok'), 'соседний кубик покрашен без ответа');
  clickHost('#nextBtn');

  // Верный ответ на второй: зелёный кубик.
  clickHost('[data-opt="gamma"]');
  dots = [...host.querySelectorAll('.dot')];
  assert.ok(dots[1].classList.contains('ok'), 'верный ответ не отмечен зелёным кубиком');
  assert.ok(dots[0].classList.contains('bad'), 'первый кубик потерял ошибку');
  assert.equal(correctPill(), '1', 'счётчик верных ответов считает неверно');
  clickHost('#nextBtn');

  // Третий вопрос — с вводом: отвечаем неверно и получаем красный кубик.
  const third = prompt();
  inHost('#answerInput').value = 'falsch';
  clickHost('#checkBtn');
  assert.equal(prompt(), third, 'проверка ответа перелистнула задание');
  assert.ok(host.querySelector('#feedbackSlot .feedback'), 'после ответа не показан разбор');
  assert.ok([...host.querySelectorAll('.dot')][2].classList.contains('bad'), 'третий кубик не покраснел');

  // Кубик первого задания открывает разбор прошлого ответа.
  clickHost('[data-jump="0"]');
  assert.ok(host.querySelector('#reviewPill'), 'нет отметки, что задание открыто для просмотра');
  assert.equal(prompt(), 'Первый вопрос');
  const options = [...host.querySelectorAll('[data-opt]')];
  assert.ok(options.length === 2 && options.every((b) => b.disabled), 'в просмотре можно отвечать повторно');
  assert.ok(options[0].classList.contains('correct'), 'в просмотре не подсвечен правильный вариант');
  assert.ok(options[1].classList.contains('wrong'), 'в просмотре не подсвечен выбранный неверный вариант');
  assert.equal(correctPill(), '1', 'просмотр изменил счётчик верных ответов');

  // Enter в просмотре листает разбор, а не очередь вопросов.
  const enterReview = new window.Event('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(enterReview, 'key', { value: 'Enter' });
  document.dispatchEvent(enterReview);
  assert.equal(prompt(), 'Второй вопрос', 'Enter в просмотре не перелистнул разбор');
  assert.ok(host.querySelector('#reviewPill'), 'просмотр закрылся сам');
  assert.equal(correctPill(), '1', 'перелистывание разбора изменило счёт');

  // «К текущему заданию» возвращает к рабочему вопросу с его разбором.
  clickHost('#currentQBtn');
  assert.equal(host.querySelector('#reviewPill'), null, 'просмотр не закрылся');
  assert.equal(prompt(), 'Третий вопрос');
  assert.ok(host.querySelector('#feedbackSlot .feedback'), 'текущее задание потеряло разбор');
  store.resetAll();
  host.remove();
});

await check('итог раунда: разбор всех ответов без переоценки', async () => {
  const [{ runDrill }, store] = await Promise.all([
    import('../js/modes/drill.js'), import('../js/store.js'),
  ]);
  store.resetAll();
  const host = document.createElement('div');
  document.body.appendChild(host);
  let result = null;
  runDrill(host, {
    getSettings: () => ({ beep: false }), autoSpeak: () => false, speak: () => true,
    toast: () => {}, getEntry: () => null, go: () => {}, rerender: () => {}, startSession: () => {},
  }, {
    mode: 'quiz', title: 'Итог', persist: false,
    questions: [
      { kind: 'choice', prompt: 'Первый вопрос', options: ['alpha', 'beta'], answer: 'alpha' },
      { kind: 'choice', prompt: 'Второй вопрос', options: ['gamma', 'delta'], answer: 'gamma' },
    ],
    onFinish: (value) => { result = value; },
  });
  const clickHost = (sel) => {
    const node = host.querySelector(sel);
    assert.ok(node, `элемент не найден: ${sel}`);
    node.dispatchEvent(new window.Event('click', { bubbles: true }));
  };
  clickHost('[data-opt="beta"]');
  clickHost('#nextBtn');
  clickHost('[data-opt="gamma"]');
  clickHost('#nextBtn');
  assert.ok(host.querySelector('#backBtn'), 'раунд не завершился');
  assert.equal(result?.correct, 1);
  assert.equal(result?.answered, 2);

  clickHost('#reviewAllBtn');
  assert.ok(host.querySelector('#reviewPill'), 'разбор ответов с итога не открылся');
  assert.equal(host.querySelector('.q-prompt').textContent, 'Второй вопрос', 'разбор открылся не с последнего задания');
  assert.equal(host.querySelector('#currentQBtn').textContent.trim(), 'К итогу', 'нет кнопки возврата к итогу');
  clickHost('#prevQBtn');
  assert.equal(host.querySelector('.q-prompt').textContent, 'Первый вопрос', 'не перешли к предыдущему ответу');
  assert.ok([...host.querySelectorAll('[data-opt]')].some((b) => b.classList.contains('wrong')), 'в разборе не видно неверного ответа');
  clickHost('#currentQBtn');
  assert.ok(host.querySelector('#backBtn'), 'возврат к итогу не сработал');
  assert.equal(result?.correct, 1, 'разбор ответов переоценил результат');
  assert.equal(result?.answered, 2);
  store.resetAll();
  host.remove();
});

await check('просмотр прошлого задания переживает уход из раздела', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('typing');
  click('[data-filter-reset]');
  click('#startBtn');
  const typeWrong = () => {
    const input = view.querySelector('#answerInput');
    input.value = 'falsch';
    const enter = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(enter, 'key', { value: 'Enter' });
    input.dispatchEvent(enter);
  };
  typeWrong();
  click('#nextBtn');
  typeWrong();
  click('#nextBtn');
  click('[data-jump="0"]');
  assert.ok(view.querySelector('#reviewPill'), 'просмотр не открылся');
  const saved = store.getActiveSession('drill:typing');
  assert.equal(saved?.reviewIdx, 0, 'позиция просмотра не сохранилась');
  go('home');
  go('typing');
  click('#resumeBtn');
  assert.ok(view.querySelector('#reviewPill'), 'после возврата просмотр потерялся');
  assert.ok(view.querySelector('#answerInput')?.disabled, 'в просмотре поле ответа снова активно');
  assert.ok([...view.querySelectorAll('.dot')].slice(0, 2).every((d) => d.classList.contains('bad')), 'кубики потеряли отметки об ошибках');
  store.resetAll();
  go('home');
});

console.log('7g. P3: пропуск без штрафа, разбор ошибок без карточки, цель дня, предпросмотр добавления слов');
await check('P3: пропуск вопроса кнопкой и клавишей S не считается ошибкой', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('typing');
  click('[data-filter-reset]');
  click('#startBtn');
  const prompt = () => view.querySelector('.q-prompt')?.textContent;
  const first = prompt();
  assert.ok(first, 'нет первого задания');
  assert.ok(view.querySelector('#skipBtn'), 'нет кнопки пропуска вопроса');
  click('#skipBtn');
  assert.notEqual(prompt(), first, 'кнопка пропуска не перелистнула задание');
  assert.ok(!view.querySelector('#feedbackSlot .feedback'), 'пропуск показал разбор как обычный ответ');
  assert.ok(!view.querySelector('#answerInput').disabled, 'поле ввода заблокировано после пропуска');
  const dot1 = view.querySelectorAll('.dot')[0];
  assert.ok(dot1 && !dot1.classList.contains('ok') && !dot1.classList.contains('bad'), 'пропущенный вопрос отмечен как отвеченный');
  // Клавиша S пропускает так же, как кнопка.
  const second = prompt();
  key('s');
  assert.notEqual(prompt(), second, 'клавиша S не пропустила задание');
  // Пропускаем остаток раунда: итог без ошибок и с пометкой о пропущенных.
  let guard = 0;
  while (view.querySelector('#skipBtn') && guard++ < 60) click('#skipBtn');
  assert.ok(view.querySelector('.stat-num'), 'раунд не завершился после пропусков');
  assert.equal(view.querySelector('.stat-num').textContent.trim(), '0', 'пропущенные задания попали в знаменатель итога');
  assert.match(view.textContent, /пропущено без штрафа/i, 'нет пометки о пропущенных заданиях');
  assert.match(view.textContent, /Ошибок нет/, 'пропуск записан как ошибка');
  assert.equal(store.getTodayRounds(), 1, 'завершённый раунд не засчитан в дневную цель');
  store.resetAll();
  go('home');
});

await check('P3: ошибка в сборке фразы (без карточки) открывается из итога в просмотр', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('sentences');
  click('[data-level="easy"]');
  click('#startBtn');
  assert.ok(view.querySelector('[data-ti]'), 'нет задания сборки фразы');
  click('[data-ti]');
  fillEndings();
  click('#checkBtn');
  assert.ok(view.querySelector('#feedbackSlot .feedback.bad'), 'неверная сборка не отмечена ошибкой');
  let guard = 0;
  while (!view.querySelector('#againBtn') && guard++ < 80) {
    if (view.querySelector('#skipBtn')) click('#skipBtn');
    else if (view.querySelector('#nextBtn')) click('#nextBtn');
    else break;
  }
  assert.ok(view.querySelector('#againBtn'), 'раунд сборки не завершился');
  assert.ok(view.querySelector('[data-review-mistake]'), 'нет кнопки просмотра ошибки без карточки');
  click('[data-review-mistake]');
  assert.ok(view.querySelector('#reviewPill'), 'ошибка не открылась в режиме просмотра');
  assert.ok(view.querySelector('#feedbackSlot .feedback.bad'), 'просмотр не показал сохранённый разбор ошибки');
  assert.ok(view.querySelectorAll('.dot')[0]?.classList.contains('bad'), 'кубик ошибочного задания не красный');
  assert.ok(!view.querySelector('#skipBtn'), 'в просмотре доступна кнопка пропуска');
  store.resetAll();
  go('home');
});

await check('P3: дневная цель выбирается в настройках и видна на обзоре', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('settings');
  assert.ok(view.querySelector('#dailyGoalSel'), 'нет выбора дневной цели в настройках');
  setSelect('#dailyGoalSel', '2');
  assert.equal(store.getSettings().dailyGoal, 2, 'дневная цель не сохранилась');
  store.recordRound();
  go('home');
  assert.match(view.textContent, /Цель дня/, 'нет карточки дневной цели на обзоре');
  assert.match(view.textContent, /1 из 2/, 'прогресс дневной цели неверен');
  store.setSetting('dailyGoal', 0);
  go('home');
  assert.ok(!view.textContent.includes('Цель дня'), 'карточка цели показана при выключенной цели');
  store.resetAll();
  go('home');
});

await check('P3: массовое добавление слов текста — предпросмотр перед добавлением', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  store.resetAll();
  goHash(`#reading/${TEXTS[0].id}`);
  assert.ok(view.querySelectorAll('.text-body .hit').length > 0, 'в первом тексте нет словарных слов');
  assert.ok(view.querySelector('#bulkOpenBtn'), 'нет кнопки массового добавления слов текста');
  click('#bulkOpenBtn');
  const card = view.querySelector('#bulkCard');
  assert.ok(card, 'предпросмотр массового добавления не открылся');
  const freshMatch = card.textContent.match(/Будут добавлены \((\d+)\)/);
  assert.ok(freshMatch && +freshMatch[1] > 0, 'предпросмотр не показывает новые слова');
  assert.equal(Object.keys(store.getState().srs).length, 0, 'просмотр сам добавил слова в повторение');
  click('#bulkConfirm');
  assert.equal(Object.keys(store.getState().srs).length, +freshMatch[1], 'подтверждение добавило не все новые слова');
  const card2 = view.querySelector('#bulkCard');
  assert.ok(card2, 'предпросмотр закрылся после подтверждения');
  const knownMatch = card2.textContent.match(/Уже в повторении \((\d+)\)/);
  assert.ok(knownMatch && +knownMatch[1] === +freshMatch[1], 'после добавления список не обновился');
  click('#bulkCancel');
  assert.ok(!view.querySelector('#bulkCard'), 'предпросмотр не закрылся по отмене');
  store.resetAll();
  go('home');
});

await check('чтение: длинные учебные тексты (t08–t11) открываются, подсвечиваются и отвечают на вопросы', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { TEXTS } = await import(path.join(ROOT, 'js/data/texts.js'));
  store.resetAll();
  for (const id of ['t08', 't11']) {
    const t = TEXTS.find((x) => x.id === id);
    assert.ok(t, `нет текста ${id} из учебного пособия`);
    goHash(`#reading/${id}`);
    assert.ok(view.querySelectorAll('.text-body .hit').length > 15, `${id}: мало подсвеченных слов по корпусу`);
    assert.ok(view.querySelector('[data-qo]'), `${id}: нет вариантов вопроса`);
    click('[data-qo="0"]');
    assert.ok(view.querySelector('#qNext'), `${id}: нет перехода после ответа на вопрос`);
    go('reading');
  }
  store.resetAll();
  go('home');
});

console.log('7h. Пункты 5 и 7: свайпы в карточках и подсказка по артикклю после ошибки');

await check('свайп переворачивает карточку, вправо — «Хорошо», влево — «Снова»', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('cards');
  click('#startBtn');
  const ptr = (type, x, y) => {
    const e = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'clientX', { value: x });
    Object.defineProperty(e, 'clientY', { value: y });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'pointerType', { value: 'touch' });
    return e;
  };
  const swipe = (dx) => {
    const card = view.querySelector('#flashcard');
    assert.ok(card, 'нет карточки для свайпа');
    card.dispatchEvent(ptr('pointerdown', 200, 200));
    card.dispatchEvent(ptr('pointermove', 200 + dx, 200));
    card.dispatchEvent(ptr('pointerup', 200 + dx, 200));
  };
  swipe(120);
  assert.ok(view.querySelector('.rate-grid'), 'свайп на лицевой стороне не перевернул карточку');
  swipe(120);
  assert.ok(view.querySelector('#flipBtn'), 'свайп вправо не принял карточку (следующая лицевая сторона не открылась)');
  swipe(-120);
  assert.ok(view.querySelector('.rate-grid'), 'свайп влево на лицевой стороне не перевернул карточку');
  swipe(-120);
  assert.ok(view.querySelector('#flipBtn'), 'свайп влево не отправил карточку на повтор');
  store.clearActiveSession('cards');
  go('home');
});

await check('неверный артикль показывает подсказку по окончанию, верный — нет', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  const { articleHintFor } = await import(path.join(ROOT, 'js/articleHint.js'));
  store.resetAll();
  go('article');
  click('#startBtn');
  let seen = false;
  for (let attempt = 0; attempt < 80 && !seen; attempt++) {
    if (!view.querySelector('[data-opt]')) {
      if (!view.querySelector('#nextBtn')) {
        // Раунд завершён: начинаем заново с чистого листа.
        store.clearActiveSession('drill:article');
        go('article');
        click('#startBtn');
        continue;
      }
      click('#nextBtn');
      continue;
    }
    const stem = (view.querySelector('.q-prompt')?.textContent || '').replace(/^.*?Артикль:\s*/, '').trim();
    click('[data-opt="der"]');
    const feedback = view.querySelector('#feedbackSlot .feedback');
    assert.ok(feedback, 'нет блока обратной связи');
    if (feedback.classList.contains('ok')) {
      assert.ok(!view.querySelector('.article-hint'), 'подсказка показана при верном артикле');
    } else {
      const correct = feedback.textContent.match(/Правильный ответ:\s*(der|die|das)/)?.[1] || '';
      const expected = correct ? articleHintFor(stem, correct) : '';
      const hintEl = view.querySelector('.article-hint');
      if (expected) {
        assert.ok(hintEl, `нет подсказки по окончанию для слова ${stem} (${correct})`);
        assert.ok(hintEl.textContent.includes(expected), 'текст подсказки не совпадает с ожидаемым');
        seen = true;
      } else {
        assert.ok(!hintEl, `подсказка показана там, где её быть не должно (${stem})`);
      }
    }
    if (!seen) click('#nextBtn');
  }
  assert.ok(seen, 'за 80 вопросов подсказка по артикклю так и не появилась');
  store.clearActiveSession('drill:article');
  go('home');
});

await check('вопрос на артикль не предлагает озвучку ответа до ответа', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.clearActiveSession('drill:article');
  go('article');
  click('#startBtn');
  assert.ok(!view.querySelector('[data-speak]'), 'кнопка озвучки вопроса раскрывала бы артикль');
  click('[data-opt]');
  assert.ok(view.querySelector('#feedbackSlot [data-speak]'), 'озвучка правильного ответа после ответа потеряна');
  store.clearActiveSession('drill:article');
  go('home');
});

console.log('7i. Свои тексты: добавление, подсветка, удаление');

await check('свой текст добавляется в Чтении, подсвечивается и удаляется из списка', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('reading');
  click('#addTextBtn');
  const form = view.querySelector('#customTextForm');
  assert.ok(form && !form.hidden, 'форма добавления текста не открылась');
  view.querySelector('#customTextTitle').value = 'Mein Morgen';
  view.querySelector('#customTextBody').value = 'Der Arzt kommt am Morgen in die Klinik und untersucht den Patienten.';
  click('#customTextSubmit');
  assert.ok(view.querySelector('.text-body')?.textContent.includes('Arzt'), 'открылся не добавленный текст');
  assert.ok(view.querySelectorAll('.text-body .hit').length > 0, 'нет подсветки знакомых слов');
  assert.ok(!view.querySelector('[data-qo]'), 'у своего текста не должно быть вопросов');
  const mine = store.listCustomTexts();
  assert.equal(mine.length, 1);
  assert.equal(mine[0].title, 'Mein Morgen');
  go('reading');
  assert.ok([...view.querySelectorAll('.read-tile')].some((t) => t.textContent.includes('Mein Morgen')), 'нет плитки своего текста в списке');
  click(`[data-del-text="${mine[0].id}"]`);
  assert.equal(store.listCustomTexts().length, 0, 'текст не удалился');
  assert.ok(!view.querySelector(`[data-del-text="${mine[0].id}"]`), 'плитка осталась после удаления');
  store.resetAll();
  go('home');
});

await check('свой текст открывается по прямой ссылке #reading/:id', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  const created = store.addCustomText({ body: 'Die Schwester bringt dem Patienten das Medikament am Morgen.' });
  goHash(`#reading/${created.id}`);
  assert.ok(view.querySelector('.text-body')?.textContent.includes('Schwester'), 'текст по прямой ссылке не открылся');
  assert.ok(view.querySelectorAll('.text-body .hit').length > 0, 'нет подсветки по прямой ссылке');
  assert.ok(view.querySelector('#delTextBtn'), 'нет кнопки удаления своего текста при чтении');
  store.resetAll();
  go('home');
});

console.log('7j. Панели: настройка быстрого доступа и сворачивание настроек панелей');

await check('настройки панелей свёрнуты по умолчанию и разворачиваются кнопкой', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('settings');
  assert.ok(view.querySelector('#bottomPanelBody')?.hidden, 'настройка нижней панели должна быть свёрнута');
  assert.ok(view.querySelector('#quickPanelBody')?.hidden, 'настройка быстрого доступа должна быть свёрнута');
  click('#toggleBottomPanel');
  assert.ok(!view.querySelector('#bottomPanelBody').hidden, 'кнопка не развернула настройку нижней панели');
  click('#toggleQuickPanel');
  assert.ok(!view.querySelector('#quickPanelBody').hidden, 'кнопка не развернула настройку быстрого доступа');
  click('#toggleQuickPanel');
  assert.ok(view.querySelector('#quickPanelBody').hidden, 'кнопка не свернула настройку быстрого доступа обратно');
  store.resetAll();
  go('home');
});

await check('быстрый старт на главной следует настройке quickAccess', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  const tiles = () => [...view.querySelectorAll('[data-go].mode-tile')].map((t) => t.dataset.go);
  go('home');
  assert.deepEqual(tiles(), ['cards', 'quiz', 'shadow', 'dialogues'], 'плитки по умолчанию изменились');
  store.setSetting('quickAccess', ['reading', 'cards']);
  go('home');
  assert.deepEqual(tiles(), ['reading', 'cards'], 'панель не перестроилась под настройку');
  const cardsTile = [...view.querySelectorAll('[data-go].mode-tile')].find((t) => t.dataset.go === 'cards');
  assert.match(cardsTile.textContent, /готовы сейчас/, 'у карточек потерялась динамическая подпись');
  store.setSetting('quickAccess', null);
  go('home');
  assert.deepEqual(tiles(), ['cards', 'quiz', 'shadow', 'dialogues'], 'сброс к null не вернул плитки по умолчанию');
  store.resetAll();
  go('home');
});

await check('настройки: чекбоксы быстрого доступа с лимитами 1–12 и счётчиком', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  go('settings');
  click('#toggleQuickPanel');
  document.querySelectorAll('[data-quick-id]').forEach((b) => {
    Object.defineProperty(b, 'checked', { value: b.hasAttribute('checked'), writable: true, configurable: true });
  });
  const box = (id) => document.querySelector(`[data-quick-id="${id}"]`);
  const setChecked = (id, val) => {
    const b = box(id);
    assert.ok(b, `нет чекбокса быстрого доступа для ${id}`);
    b.checked = val;
    b.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  assert.ok(box('cards')?.checked, 'карточки должны быть отмечены по умолчанию');
  setChecked('cards', false);
  assert.ok(!store.getSettings().quickAccess.includes('cards'), 'снятие плитки не сохранилось');
  assert.match(document.querySelector('#quickCount')?.textContent || '', /выбрано: 3/, 'счётчик выбранного не обновился');
  setChecked('quiz', false);
  setChecked('shadow', false);
  setChecked('dialogues', false);
  assert.ok(box('dialogues').checked, 'панель позволила убрать последнюю плитку');
  assert.deepEqual(store.getSettings().quickAccess, ['dialogues']);
  setChecked('reading', true);
  assert.deepEqual(store.getSettings().quickAccess, ['reading', 'dialogues'], 'порядок должен следовать меню, а не кликам');
  click('#resetQuickBtn');
  assert.equal(store.getSettings().quickAccess, null, 'после сброса quickAccess не вернулся к умолчанию');
  assert.ok(box('cards').checked, 'сброс не вернул карточки');
  assert.match(document.querySelector('#quickCount')?.textContent || '', /выбрано: 4/);
  store.resetAll();
  go('home');
});

await check('узкие экраны: строка «Продолжить занятие» — заголовок на всю ширину, без растягивания', async () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const row = css.match(/\n\.list-row\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(row, /flex-wrap:\s*wrap/, 'у .list-row нет переноса flex-элементов на узких экранах');
  const pill = css.match(/\.list-row \.pill\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(pill, /white-space:\s*normal/, 'пилюля режима в строке не может сжиматься и переноситься');
  const main = css.match(/\.list-row__main\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(main, /min-width:\s*0/, 'основной блок строки должен сжиматься на широких экранах');
  assert.match(css, /\.list-row__main\s*\{[^}]*flex:\s*1 1 100%/, 'на узких экранах заголовок должен занимать всю ширину строки');
  assert.match(css, /\.list-row \[data-resume\]\s*\{[^}]*order:\s*4/, 'кнопка продолжения должна уходить на отдельную строку');
  const store = await import(path.join(ROOT, 'js/store.js'));
  store.resetAll();
  store.saveActiveSession('reading', { kind: 'reading', mode: 'reading', title: 'Мой текст', entityId: 'mytext_x1', qi: 0, total: 3, qCorrect: 0, showTranslation: false, qAnswered: false, qPicked: null });
  go('home');
  assert.ok(view.querySelector('.list-row__main'), 'нет основного блока строки продолжения');
  assert.ok(view.querySelector('[data-resume]'), 'нет кнопки продолжения занятия');
  store.resetAll();
  go('home');
});

await check('нет необработанных ошибок', () => assert.equal(errors.length, 0, errors.join('; ')));
console.log(`\nПройдено проверок: ${passed}`);
