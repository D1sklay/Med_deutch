import { reviewCard, summarize, isDue, isNewCard, newCardState } from '../srs.js';
import { getState, getCardState, schedule, recordAnswer, addMistake, clearMistake, getSettings, getActiveSession, saveActiveSession, clearActiveSession } from '../store.js';
import { esc, filtersHTML, bindFilters, currentEntries, deHTML, entryWordHTML, answerTextHTML, speakBtn, bindSpeak, progressBar, favoriteBtnHTML, bindFavorites } from '../ui/common.js';
import { icon, ringSVG } from '../ui/icons.js';
import { selectPrioritizedEntries } from '../exercises.js';
import { syncHash } from '../ui/deep-link.js';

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
    const saved = getActiveSession('cards');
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
        <button class="btn primary" id="startBtn" data-resume="false" ${s.due + s.fresh > 0 ? '' : 'disabled'}>${icon('play')} Начать сессию</button>
        ${saved ? '<button class="btn sm ghost" id="resumeBtn">Продолжить незавершённую сессию</button>' : ''}
        ${!saved && s.due + s.fresh === 0 ? '<span class="small muted">Всё повторено на сегодня — можно тренировать другие режимы</span>' : ''}
      </div>
      <div class="small muted">Оценки: <strong>Снова</strong> — не вспомнил(а), <strong>Трудно</strong> — с усилием, <strong>Хорошо</strong> — вспомнил(а), <strong>Легко</strong> — сразу. Кнопка показывает следующий интервал.</div>
    </div>`;
    box.querySelector('#dirSel').addEventListener('change', (e) => { ctx.cardDir = e.target.value; });
    box.querySelector('#startBtn').addEventListener('click', (event) => startSession(root, entries, ctx, { resume: event.currentTarget.dataset.resume === 'true' }));
    box.querySelector('#resumeBtn')?.addEventListener('click', () => {
      const start = box.querySelector('#startBtn');
      if (!start) return;
      start.dataset.resume = 'true';
      start.dispatchEvent(new (window.Event || globalThis.Event)('click', { bubbles: true }));
    });
    // Пришли по «Продолжить» с дашборда (#cards/resume): сразу в сессию.
    if (saved && typeof location !== 'undefined' && location.hash.split('/')[1] === 'resume') {
      syncHash('cards');
      box.querySelector('#resumeBtn')?.click();
    }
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

function startSession(root, entries, ctx, { resume = false } = {}) {
  const sessionKey = 'cards';
  const saved = resume ? getActiveSession(sessionKey) : null;
  const restored = saved?.kind === 'cards' ? saved : null;
  const now = Date.now();
  const st = getSettings();
  const reviewLimit = Math.max(1, st.reviewPerSession || 30);
  const newLimit = Math.max(1, st.newPerSession || 12);
  let queue = [], i = 0, flipped = false, sessionCorrect = 0, done = 0, sessionMax = 0;
  let flipNow = 0, flipSeed = 0;
  let swallowUntil = 0;
  const requeued = new Map();

  const cardFor = (entry, forcedDirection = '') => {
    const direction = forcedDirection || (ctx.cardDir === 'mix'
      ? (Math.random() < 0.65 ? 'ru_de' : 'de_ru')
      : (ctx.cardDir || 'ru_de'));
    return { entry, direction };
  };

  // Сессия могла остаться без карточек: свои слова удалили, импорт заменил
  // корпус. Раньше «Продолжить» в этом случае молча ничего не делал.
  const dropStaleSession = () => {
    clearActiveSession(sessionKey);
    ctx.toast?.('Незавершённая сессия устарела — начните новую');
    renderCards(root, ctx);
  };

  if (restored) {
    // Часть карточек могла исчезнуть (удалили своё слово, импорт заменил
    // корпус). Индекс пересчитываем по числу выживших до текущей позиции, иначе
    // после фильтрации открывалась не та карточка.
    const survivors = [];
    let newIndex = 0;
    restored.queue.forEach((id, position) => {
      const cardEntry = ctx.getEntry(id);
      if (!cardEntry) return;
      if (position < restored.i) newIndex++;
      survivors.push(cardEntry);
    });
    queue = survivors;
    if (!queue.length) return dropStaleSession();
    i = Math.min(newIndex, queue.length);
    if (i >= queue.length) { clearActiveSession(sessionKey); return renderCards(root, ctx); }
    sessionCorrect = restored.sessionCorrect;
    done = restored.done;
    // Знаменатель прогресса не должен превышать фактическую очередь.
    sessionMax = Math.min(Math.max(restored.sessionMax || 0, queue.length), queue.length);
    flipped = restored.flipped;
    flipNow = restored.flipNow;
    flipSeed = restored.flipSeed;
    Object.entries(restored.requeued || {}).forEach(([id, value]) => requeued.set(id, value));
  } else {
    const due = entries.filter((e) => isDue(getCardState(e.id), now));
    const fresh = entries.filter((e) => isNewCard(getCardState(e.id)));
    queue = [
      ...selectPrioritizedEntries(due, reviewLimit),
      ...selectPrioritizedEntries(fresh, newLimit),
    ];
    if (!queue.length) return;
    sessionMax = queue.length;
  }
  document.activeElement?.blur?.();
  let current = cardFor(queue[i], restored?.currentDirection || '');

  function persist() {
    saveActiveSession(sessionKey, {
      kind: 'cards', mode: 'cards', title: 'Повторение',
      queue: queue.map((entry) => entry.id), i, done, sessionCorrect, sessionMax,
      direction: ctx.cardDir || 'ru_de', currentDirection: current.direction,
      flipped, flipNow, flipSeed, requeued: Object.fromEntries(requeued),
    });
  }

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
        <div class="row between" style="align-items:flex-start;margin-bottom:18px">
          <div class="card-face-label" style="margin-bottom:0">${icon(toGerman ? 'keyboard' : 'reading')} ${toGerman ? 'ВСПОМНИТЕ ПО-НЕМЕЦКИ' : 'ВСПОМНИТЕ ПЕРЕВОД'}</div>
          ${favoriteBtnHTML(entry.id, { label: 'это слово' })}
        </div>
        <div class="${toGerman ? 'card-front-ru' : 'word-de lg'}">${toGerman ? esc(front) : deHTML(entry)}</div>
        ${flipped ? `<div class="back" style="margin-top:18px;width:100%">${backHTML}</div>`
          : `<div class="small muted" style="margin-top:22px">Нажмите на карточку или <span class="kbd">Пробел</span>, чтобы перевернуть · свайп — тоже · <span class="kbd">T</span> озвучка</div>`}
      </div>
      ${flipped ? `<div class="rate-grid">${previews}</div>` : `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary" id="flipBtn">Показать ответ ↵</button></div>`}
      <div class="row small muted" style="justify-content:center;margin-top:14px"><span><span class="kbd">1</span>–<span class="kbd">4</span> оценка после открытия · свайп → «Хорошо», ← «Снова»</span></div>
    </div>`;
    bindSpeak(root, ctx);
    bindFavorites(root, ctx);
    root.querySelector('#flashcard').addEventListener('click', (e) => {
      // После свайпа браузер пришлёт синтетический клик — карточка уже перелистнулась.
      if (Date.now() < swallowUntil) return;
      // Звёздочка избранного живёт на карточке, но переворачивать её не должна.
      if (e.target.closest('[data-speak], [data-verb-forms], [data-fav]')) return;
      flip();
    });
    bindSwipe(root.querySelector('#flashcard'));
    root.querySelector('#flipBtn')?.addEventListener('click', flip);
    root.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => rate(b.dataset.rate)));

    // Горячие клавиши живут на document: после перерисовки фокус часто уходит на body,
    // и обработчик на #view перестаёт получать события.
    ctx.cleanup?.();
    const onKey = (e) => {
      if (e.repeat) return;
      const tag = document.activeElement?.tagName;
      // Фокус на звёздочке: пробел и Enter должны нажимать её, а не переворачивать карточку.
      if (document.activeElement?.dataset?.fav) return;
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
    persist();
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
    // Интервал считается от нажатия оценки, а не от переворота карточки:
    // если пользователь думал над ответом несколько минут, они не «съедаются».
    // Seed переворота сохраняет совпадение с подписью интервала на кнопке.
    schedule(entryId, key, { now: Date.now(), rng: flipNow ? () => flipSeed : Math.random });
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

  // Свайп по карточке (п.5): на лицевой стороне — переворот, на обороте
  // вправо — «Хорошо», влево — «Снова». Горизонтальный жест не конфликтует
  // с вертикальной прокруткой: карточке задан touch-action: pan-y.
  function bindSwipe(el) {
    if (!el) return;
    const SWIPE_MIN = 70;
    let drag = null;
    let rafId = 0;
    // Трансформацию применяем не чаще раза за кадр: pointermove может прилетать
    // чаще обновления экрана, и запись стиля на каждое событие заставляет браузер
    // на каждый чих перерисовывать карточку с тенью и градиентом — отсюда лаг.
    const scheduleFrame = (cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : (cb(), 0));
    const applyDrag = () => {
      rafId = 0;
      if (drag?.active) el.style.transform = `translate3d(${drag.dx}px, 0, 0) rotate(${drag.dx / 22}deg)`;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType && e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (e.target?.closest?.('[data-speak], [data-verb-forms], [data-fav]')) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, active: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.active && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        drag.active = true;
        el.style.transition = 'none';
        // Свой слой у карточки: сдвиг и поворот едут по композитору без перерисовки тени.
        el.style.willChange = 'transform';
      }
      if (drag.active) {
        drag.dx = dx;
        // Синтетический клик после pointerup не должен переворачивать карточку.
        swallowUntil = Date.now() + 500;
        if (!rafId) rafId = scheduleFrame(applyDrag);
      }
    });
    const endDrag = (e, commit) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { dx, active } = drag;
      drag = null;
      if (rafId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        rafId = 0;
      }
      el.style.transition = '';
      el.style.transform = '';
      el.style.willChange = '';
      if (!commit || !active) return;
      swallowUntil = Date.now() + 500;
      if (Math.abs(dx) < SWIPE_MIN) return;
      if (!flipped) flip();
      else rate(dx > 0 ? 'good' : 'again');
    };
    el.addEventListener('pointerup', (e) => endDrag(e, true));
    el.addEventListener('pointercancel', (e) => endDrag(e, false));
  }

  function finish() {
    clearActiveSession(sessionKey);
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
