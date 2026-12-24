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

console.log('1. Все разделы навигации');
const MODES = ['home','lessons','cards','dictionary','reading','quiz','typing','build',
  'dictation','article','plural','numbers','grammar','mistakes','sprint','shadow','dialogues','settings'];
for (const mode of MODES) await check(`раздел ${mode}`, () => go(mode));

console.log('2. Упражнения');
for (const mode of ['quiz','typing','build','dictation','article','plural','numbers','sprint','mistakes']) {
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
      click('#checkBtn');
      assert.ok(view.querySelector('#feedbackSlot .feedback'), 'нет обратной связи');
    }
  });
}

console.log('3. Карточки: направления и клавиатура');
await check('нет чужих обработчиков клавиш перед карточками', () => { go('cards'); assert.ok(view.querySelector('#startBtn')); key('1'); });
const setSelect = (sel, value) => {
  const node = view.querySelector(sel);
  Object.defineProperty(node, 'value', { value, configurable: true });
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
await check('уроки: открытие и проверка', () => {
  go('lessons');
  click('.lesson-tile');
  click('#checkLesson');
  assert.ok(view.querySelector('[data-opt]'));
});
await check('диалоги: выбор реплики и разбор', () => {
  go('dialogues');
  click('.dlg-tile');
  click('[data-ci]');
  assert.ok(view.querySelector('#dlgNext'));
});
await check('чтение: глосса и вопрос', () => {
  go('reading');
  click('.read-tile');
  if (view.querySelector('[data-gloss]')) click('[data-gloss]');
  if (view.querySelector('[data-qo]')) click('[data-qo]');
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

await check('чтение: повторное «в повторение» не сдвигает due карточки', async () => {
  const store = await import(path.join(ROOT, 'js/store.js'));
  go('reading');
  click('.read-tile');
  click('[data-gloss]');
  const id = view.querySelector('[data-gloss]').dataset.gloss;
  click('#addCardBtn');
  const due1 = store.getCardState(id)?.due;
  assert.ok(due1, 'карточка не попала в расписание');
  click('#addCardBtn');
  assert.equal(store.getCardState(id).due, due1, 'due сдвинулся при повторном клике');
});

await check('уроки и чтение: плитки и глоссы открываются с клавиатуры', () => {
  const enter = (el) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'key', { value: 'Enter' });
    el.dispatchEvent(e);
  };
  go('lessons');
  const tile = view.querySelector('.lesson-tile');
  assert.equal(tile.getAttribute('tabindex'), '0');
  assert.equal(tile.getAttribute('role'), 'button');
  enter(tile);
  assert.ok(view.querySelector('#checkLesson'), 'Enter не открыл урок');

  go('reading');
  click('.read-tile');
  const hit = view.querySelector('[data-gloss]');
  assert.equal(hit.getAttribute('tabindex'), '0');
  enter(hit);
  assert.ok(view.querySelector('#addCardBtn'), 'Enter не открыл глоссу');
});

await check('shadowing: уход с экрана останавливает микрофон, поздний результат игнорируется', () => {
  const instances = [];
  window.SpeechRecognition = class {
    constructor() { this.aborted = false; instances.push(this); }
    start() {}
    abort() { this.aborted = true; }
    stop() {}
  };
  try {
    go('shadow');
    click('#startBtn');
    click('#micBtn');
    assert.equal(instances.length, 1, 'recognizer не создан');
    const rec = instances[0];
    go('home'); // hashchange -> app render -> ctx.cleanup() сессии shadowing
    assert.equal(rec.aborted, true, 'микрофон не остановлен при уходе с экрана');
    rec.onresult?.({ results: [[{ transcript: 'Hallo' }]] }); // поздний результат после ухода
    assert.ok(!view.innerHTML.includes('Распознано'), 'поздний результат попал на экран');
  } finally {
    delete window.SpeechRecognition;
  }
});

await check('dashboard: кнопки «следующий урок/диалог» открывают цель без таймаутов', () => {
  go('home');
  click('#nextLessonBtn');
  window.dispatchEvent(new window.Event('hashchange')); // как браузер после смены хэша
  assert.ok(view.querySelector('#checkLesson'), 'следующий урок не открыт');
  go('home');
  click('#nextDlgBtn');
  window.dispatchEvent(new window.Event('hashchange'));
  assert.ok(view.querySelector('#backDlg'), 'следующий диалог не открыт');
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
  const iconsSrc = fs.readFileSync(path.join(ROOT, 'js/ui/icons.js'), 'utf8');
  const definedIcons = new Set([...iconsSrc.matchAll(/^\s{2}([a-zA-Z]+):/gm)].map((m) => m[1]));
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(src), `эмодзи в интерфейсе: ${f}`);
    // Каждое используемое имя иконки обязано существовать в PATHS (иначе тихий фолбэк на info, как было с 'edit').
    for (const m of src.matchAll(/icon\('([a-zA-Z]+)'/g)) {
      assert.ok(definedIcons.has(m[1]), `иконка '${m[1]}' не определена в js/ui/icons.js (${f})`);
    }
  }
});
await check('цвета тем и артиклей согласованы', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const blocks = [css.slice(0, css.indexOf('html[data-theme="ward"]'))];
  for (const name of ['ward', 'archive', 'paper']) {
    const i = css.indexOf(`html[data-theme="${name}"]`);
    assert.ok(i >= 0, `нет темы ${name}`);
    blocks.push(css.slice(i, css.indexOf('\n}', i)));
  }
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
await check('четыре темы и переключение без перезагрузки', async () => {
  const { THEMES, resolveTheme } = await import(path.join(ROOT, 'js/ui/themes.js'));
  assert.equal(THEMES.length, 4);
  assert.equal(resolveTheme('light').id, 'paper', 'старая светлая тема должна магниться на Бумагу');
  assert.equal(resolveTheme('неизвестная').id, 'night');
  go('settings');
  assert.equal(view.querySelectorAll('[data-pick-theme]').length, 4, 'в настройках не 4 темы');
  click('[data-pick-theme="ward"]');
  assert.equal(document.documentElement.dataset.theme, 'ward');
  assert.equal(document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#f0f5fa');
  click('[data-pick-theme="archive"]');
  assert.equal(document.documentElement.dataset.theme, 'archive');
  click('[data-pick-theme="night"]');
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
await check('мобильная озвучка: разблокировка и длинный текст', async () => {
  const audio = await import(path.join(ROOT, 'js/audio.js') + '?mobile=1');
  const s = window.speechSynthesis;
  const calls = [];
  const origSpeak = s.speak;
  s.speak = (u) => { calls.push(u); u.onend?.(); };
  assert.equal(audio.ttsAvailable(), true, 'Web Speech API должен считаться доступным без загруженных голосов');
  assert.equal(audio.primeSpeech(), true);
  assert.ok(calls.length >= 1, 'первый жест не разблокировал TTS');
  const long = 'Der Patient hat starke Schmerzen im Oberbauch. '.repeat(10);
  assert.equal(audio.speak(long, { rate: 0.85 }), true);
  assert.ok(calls.filter((u) => u.text && u.text.length > 1).length >= 3, 'длинная фраза не разбита на части');
  assert.ok(calls.every((u) => !u.text || u.lang === 'de-DE'));
  s.speak = origSpeak;
  audio.stopSpeaking();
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

console.log('7. Корпус словаря');
await check('новые темы и уникальность id', async () => {
  const { VOCAB, BY_ID, TOPICS } = await import(path.join(ROOT, 'js/data/index.js'));
  assert.ok(VOCAB.length >= 1000, `мало карточек: ${VOCAB.length}`);
  assert.equal(Object.keys(BY_ID).length, VOCAB.length, 'есть дубли id');
  assert.ok(TOPICS.klinik_gesundheitswesen && TOPICS.klinik_versorgung, 'нет новых тем');
  assert.ok(BY_ID['klinik_notfall__der_krankenwagen'], 'нет der Krankenwagen');
  assert.ok(BY_ID['klinik_gesundheitswesen__die_wohltätigkeitswebsite'] || VOCAB.some(e => e.de === 'die Wohltätigkeitswebsite'));
});

console.log('8. Статические файлы');
await check('все ссылки из index.html и sw.js существуют', () => {
  const urls = new Set([...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const m of sw.matchAll(/'(\.\/[^']+)'/g)) urls.add(m[1]);
  for (const u of urls) {
    if (u.startsWith('data:')) continue;
    assert.ok(fs.existsSync(path.join(ROOT, u)), `отсутствует файл: ${u}`);
  }
});

await check('PWA: иконки манифеста существуют и покрывают 192/512', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const sizes = new Set();
  for (const icon of manifest.icons) {
    assert.ok(icon.src && !icon.src.startsWith('data:'), 'иконка должна быть файлом, а не data URI');
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)), `нет файла иконки: ${icon.src}`);
    sizes.add(icon.sizes);
  }
  assert.ok(sizes.has('192x192') && sizes.has('512x512'), `нет размеров 192/512: ${[...sizes].join(', ')}`);
  assert.ok(html.includes('apple-touch-icon'), 'нет apple-touch-icon в index.html');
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
  assert.ok(wf.includes('branches: [main]') && wf.includes('node scripts/build.mjs') && wf.includes('actions/deploy-pages'));
});

await check('нет необработанных ошибок', () => assert.equal(errors.length, 0, errors.join('; ')));
console.log(`\nПройдено проверок: ${passed}`);
