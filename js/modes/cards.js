import { reviewCard, summarize, isDue, isNewCard, newCardState } from '../srs.js';
import { getState, getCardState, schedule, recordAnswer, addMistake, clearMistake, getSettings } from '../store.js';
import { esc, filtersHTML, bindFilters, currentEntries, deHTML, entryWordHTML, answerTextHTML, speakBtn, bindSpeak, progressBar } from '../ui/common.js';
import { icon, ringSVG } from '../ui/icons.js';
import { shuffle } from '../answer.js';

const RATINGS = [
  ['again', 'Снова', 'rate-again'],
  ['hard', 'Трудно', 'rate-hard'],
  ['good', 'Хорошо', 'rate-good'],
  ['easy', 'Легко', 'rate-easy'],
];

export function renderCards(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  const renderStats = () => {
    const s = summarize(getState().srs, currentEntries(ctx));
    root.querySelector('#statsMount').innerHTML = `
      <div class="card metric accent"><div class="row between"><div class="stat-num">${s.due}</div><span class="metric-ico">${icon('clock')}</span></div><div class="stat-label">готовы сейчас</div></div>
      <div class="card metric"><div class="row between"><div class="stat-num">${s.fresh}</div><span class="metric-ico">${icon('cards')}</span></div><div class="stat-label">новых слов</div></div>
      <div class="card metric"><div class="row between"><div class="stat-num">${s.known}</div><span class="metric-ico">${icon('check')}</span></div><div class="stat-label">в долгой памяти</div></div>
      <div class="card metric ok"><div class="row between"><div class="stat-num">${s.anchored}</div><span class="metric-ico">${icon('checkCircle')}</span></div><div class="stat-label">закреплено (≥21 дн.)</div></div>`;
  };

  const renderResults = () => {
    const entries = currentEntries(ctx);
    const s = summarize(getState().srs, entries);
    const box = root.querySelector('#resultsMount');
    box.innerHTML = `<div class="card">
      <div class="row" style="margin-bottom:14px">
        <label class="small muted">Направление
          <select id="dirSel" class="btn sm" style="margin-left:6px">
            <option value="ru_de"${ctx.cardDir === 'ru_de' ? ' selected' : ''}>Русский → Немецкий</option>
            <option value="de_ru"${ctx.cardDir === 'de_ru' ? ' selected' : ''}>Немецкий → Русский (перевод)</option>
            <option value="mix"${!ctx.cardDir || ctx.cardDir === 'mix' ? ' selected' : ''}>Смешанно</option>
          </select>
        </label>
        <button class="btn primary" id="startBtn" ${s.due + s.fresh === 0 ? 'disabled' : ''}>${icon('play')} Начать сессию</button>
        ${s.due + s.fresh === 0 ? '<span class="small muted">Всё повторено на сегодня — можно тренировать другие режимы</span>' : ''}
      </div>
      <div class="small muted">Оценки: <strong>Снова</strong> — не вспомнил(а), <strong>Трудно</strong> — с усилием, <strong>Хорошо</strong> — вспомнил(а), <strong>Легко</strong> — сразу. Кнопка показывает следующий интервал.</div>
    </div>`;
    box.querySelector('#dirSel').addEventListener('change', (e) => { ctx.cardDir = e.target.value; });
    box.querySelector('#startBtn').addEventListener('click', () => startSession(root, entries, ctx));
  };

  // Каркас и панель фильтров создаются один раз: смена select не трогает ни их,
  // ни заголовок — перерисовываются только показатели и блок запуска сессии.
  root.innerHTML = `<div class="section">
    <h1 class="page-head__title">${icon('cards', 'head-ico')}<span>Карточки · интервальное повторение</span></h1>
    <p class="lead">Карточка приходит ровно тогда, когда вы начинаете её забывать. Артикль и множественное число — часть карточки.</p>
    <div class="grid cols4" id="statsMount" style="margin-bottom:18px"></div>
    <div id="filterMount"></div>
    <div id="resultsMount"></div>
  </div>`;
  root.querySelector('#filterMount').innerHTML = filtersHTML(ctx);
  bindFilters(root, ctx, () => { renderStats(); renderResults(); });
  renderStats();
  renderResults();
}

function startSession(root, entries, ctx) {
  const now = Date.now();
  const st = getSettings();
  const reviewLimit = Math.max(1, st.reviewPerSession || 30);
  const newLimit = Math.max(1, st.newPerSession || 12);
  const due = entries.filter((e) => isDue(getCardState(e.id), now));
  const fresh = entries.filter((e) => isNewCard(getCardState(e.id)));
  const queue = [
    ...shuffle(due).slice(0, reviewLimit),
    ...shuffle(fresh).slice(0, newLimit),
  ];
  if (!queue.length) return;
  document.activeElement?.blur?.();
  let i = 0, flipped = false, sessionCorrect = 0, done = 0, sessionMax = queue.length;
  let flipNow = 0, flipSeed = 0;
  const requeued = new Map();

  const cardFor = (entry) => {
    const direction = ctx.cardDir === 'mix'
      ? (Math.random() < 0.65 ? 'ru_de' : 'de_ru')
      : (ctx.cardDir || 'ru_de');
    return { entry, direction };
  };
  let current = cardFor(queue[0]);

  function render() {
    const { entry, direction } = current;
    const toGerman = direction === 'ru_de';
    const front = toGerman ? entry.ru : entry.de;
    const backHTML = toGerman
      ? `<div class="word-de lg">${entryWordHTML(entry)}</div>
         ${entry.plural && entry.plural !== '-' ? `<div class="small muted" style="margin-top:4px">мн.: <span class="gender-die">die ${esc(entry.plural)}</span></div>` : ''}
         <div class="card-back-label">НЕМЕЦКИЙ · ${esc(entry.level)}</div>
         ${entry.ex ? `<div class="example" style="text-align:left"><div class="de">${answerTextHTML(entry.ex.de)} ${speakBtn(entry.ex.de, ctx)}</div><div class="ru">${esc(entry.ex.ru)}</div></div>` : ''}
         ${entry.tip ? `<div class="tip" style="text-align:left">${icon('lightbulb', 'tip-ico')} ${answerTextHTML(entry.tip)}</div>` : ''}
         <div class="row" style="justify-content:center;margin-top:12px">${speakBtn(entry.de, ctx, { label: `${icon('volume')} Прослушать`, slow: true })}</div>`
      : `<div class="word-de lg back-ru">${esc(entry.ru)}</div>
         <div class="card-back-label">ПЕРЕВОД · ${esc(entry.level)}</div>
         <div class="small muted" style="margin-top:10px">${entryWordHTML(entry)}${entry.plural && entry.plural !== '-' ? ` · die ${esc(entry.plural)}` : ''}</div>
         ${entry.ex ? `<div class="example" style="text-align:left"><div class="de">${answerTextHTML(entry.ex.de)} ${speakBtn(entry.ex.de, ctx)}</div><div class="ru">${esc(entry.ex.ru)}</div></div>` : ''}
         ${entry.tip ? `<div class="tip" style="text-align:left">${icon('lightbulb', 'tip-ico')} ${answerTextHTML(entry.tip)}</div>` : ''}
         <div class="row" style="justify-content:center;margin-top:12px">${speakBtn(entry.de, ctx, { label: `${icon('volume')} Прослушать`, slow: true })}</div>`;
    const previewTime = flipNow || now;
    const previewRng = flipNow ? () => flipSeed : Math.random;
    const previews = flipped ? RATINGS.map(([key, label, cls], ri) => {
      const { label: span } = reviewCard(getCardState(entry.id) || newCardState(previewTime), key, previewTime, previewRng);
      return `<button class="btn ${cls}" data-rate="${key}"><strong>${label}</strong><small><span class="kbd">${ri + 1}</span> ${esc(span)}</small></button>`;
    }).join('') : '';

    root.innerHTML = `<div class="section" style="max-width:680px;margin:0 auto">
      <div class="row between" style="margin-bottom:10px">
        <h1 class="page-head__title" style="font-size:20px">${icon('cards', 'head-ico')}<span>Повторение</span></h1>
        <span class="pill">${done} / ${sessionMax}</span>
      </div>
      ${sessionMax <= 16 ? `<div class="dot-grid">${queue.map((_, qi) =>
        `<span class="dot${qi === i ? ' now' : qi < i ? ' on' : ''}">${qi + 1}</span>`).join('')}</div>` : ''}
      ${progressBar((done / sessionMax) * 100)}
      <div class="card flashcard" id="flashcard">
        <div class="card-face-label">${icon(toGerman ? 'keyboard' : 'reading')} ${toGerman ? 'ВСПОМНИТЕ ПО-НЕМЕЦКИ' : 'ВСПОМНИТЕ ПЕРЕВОД'}</div>
        <div class="${toGerman ? 'card-front-ru' : 'word-de lg'}">${toGerman ? esc(front) : deHTML(entry)}</div>
        ${flipped ? `<div class="back" style="margin-top:18px;width:100%">${backHTML}</div>`
          : `<div class="small muted" style="margin-top:22px">Нажмите на карточку или <span class="kbd">Пробел</span>, чтобы перевернуть · <span class="kbd">T</span> озвучка</div>`}
      </div>
      ${flipped ? `<div class="rate-grid">${previews}</div>` : `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" id="flipBtn">Показать ответ ↵</button></div>`}
      <div class="row small muted" style="justify-content:center;margin-top:14px"><span><span class="kbd">1</span>–<span class="kbd">4</span> оценка после открытия</span></div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelector('#flashcard').addEventListener('click', (e) => {
      if (e.target.closest('[data-speak], [data-verb-forms]')) return;
      flip();
    });
    root.querySelector('#flipBtn')?.addEventListener('click', flip);
    root.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => rate(b.dataset.rate)));

    // Горячие клавиши живут на document: после перерисовки фокус часто уходит на body,
    // и обработчик на #view перестаёт получать события.
    ctx.cleanup?.();
    const onKey = (e) => {
      if (e.repeat) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'BUTTON' && !root.contains(document.activeElement)) return;
      const k = e.key;
      if (k.toLowerCase() === 't') { e.preventDefault(); ctx.speak(current.entry.de, true); return; }
      if (!flipped && (k === ' ' || k === 'Enter')) { e.preventDefault(); flip(); return; }
      if (flipped && /^[1-4]$/.test(k)) { e.preventDefault(); rate(RATINGS[+k - 1][0]); return; }
    };
    document.addEventListener('keydown', onKey);
    ctx.cleanup = () => document.removeEventListener('keydown', onKey);
    if ((!toGerman && !flipped) || (toGerman && flipped)) ctx.autoSpeak(entry.de, false);
  }

  function flip() {
    if (flipped) return;
    flipped = true;
    flipNow = Date.now();
    flipSeed = Math.random();
    render();
  }

  function rate(key) {
    if (!flipped) return;
    const ok = key !== 'again';
    const entryId = current.entry.id;
    schedule(entryId, key, flipNow ? { now: flipNow, rng: () => flipSeed } : {});
    flipNow = 0;
    flipSeed = 0;
    recordAnswer(ok);
    if (ok) clearMistake(entryId);
    else {
      addMistake(entryId, 'cards');
      const times = requeued.get(entryId) || 0;
      if (times < 2) {
        requeued.set(entryId, times + 1);
        const insertAt = Math.min(queue.length, i + 4);
        queue.splice(insertAt, 0, current.entry);
        sessionMax++;
      }
    }
    if (ok) sessionCorrect++;
    done++;
    i++;
    flipped = false;
    if (i >= queue.length) return finish();
    current = cardFor(queue[i]);
    render();
  }

  function finish() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    const pct = Math.round((sessionCorrect / sessionMax) * 100);
    root.innerHTML = `<div class="section" style="max-width:580px;margin:0 auto">
      <h1>Сессия завершена</h1>
      <div class="card" style="margin-top:16px">
        <div class="row between" style="gap:24px">
          <div>
            <div class="stat-num" style="color:var(--accent)">${sessionCorrect} / ${sessionMax}</div>
            <div class="stat-label">успешно · точность ${pct}%</div>
          </div>
          ${ringSVG(pct, 96, 8)}
        </div>
        ${progressBar(pct)}
        <p class="small muted" style="margin-top:16px">Следующие интервалы уже рассчитаны. Возвращайтесь, когда появятся карточки «готовы сейчас» — или тренируйтесь в других режимах без ограничений.</p>
        <div class="row" style="margin-top:18px">
          <button class="btn primary" id="againBtn">${icon('refresh')} Ещё сессию</button>
          <button class="btn" id="homeBtn">${icon('home')} К обзору</button>
        </div>
      </div>
    </div>`;
    root.querySelector('#againBtn').addEventListener('click', () => renderCards(root, ctx));
    root.querySelector('#homeBtn').addEventListener('click', () => ctx.go('home'));
  }

  render();
}
