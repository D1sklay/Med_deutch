import { currentEntries, esc, filtersHTML, bindFilters, speakBtn, bindSpeak, progressBar, answerTextHTML, favoriteBtnHTML, bindFavorites } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { shuffle } from '../answer.js';
import { selectPrioritizedEntries } from '../exercises.js';
import { recognize, cancelRecognition, compareSpoken, speechRecognitionAvailable, speechRecognitionContextError, beep, stopSpeaking } from '../audio.js';
import { recordAnswer, schedule, clearMistake, addMistake, getActiveSession, saveActiveSession, clearActiveSession } from '../store.js';
import { syncHash } from '../ui/deep-link.js';

export function renderShadow(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  const renderResults = () => {
    ctx.cleanup?.();
    ctx.cleanup = null;
    const entries = currentEntries(ctx);
    const saved = getActiveSession('shadow');
    const box = root.querySelector('#resultsMount');
    const micSupported = speechRecognitionAvailable() && !speechRecognitionContextError();
    const micBadge = micSupported
      ? `<span class="pill">${icon('mic')} микрофон проверится при нажатии</span>`
      : '<span class="pill warn">самопроверка без микрофона</span>';
    box.innerHTML = `<div class="card">
      <div class="row">
        <label class="small muted">Материал
          <select id="srcSel" class="btn sm" style="margin-left:6px">
            <option value="phrase">Фразы и слова</option>
            <option value="example">Примеры в контексте</option>
            <option value="mix">Смешанно</option>
          </select>
        </label>
        <button class="btn primary" id="startBtn" ${entries.length ? '' : 'disabled'}>${icon('play')} Начать (12 фраз)</button>
        ${saved ? '<button class="btn sm ghost" id="resumeShadowBtn">Продолжить незавершённый раунд</button>' : ''}
        ${micBadge}
      </div>
    </div>`;
    box.querySelector('#startBtn').addEventListener('click', () => {
      const src = box.querySelector('#srcSel').value;
      let pool = entries;
      if (src === 'example') {
        pool = entries.filter((e) => e.ex && e.ex.de && e.ex.de.split(' ').length <= 16);
        if (!pool.length) {
          ctx.toast('В выбранных карточках нет примеров — выберите «Фразы и слова» или другой фильтр');
          return;
        }
      }
      const items = selectPrioritizedEntries(pool, 12).map((e) => {
        const useEx = src === 'example' || (src === 'mix' && e.ex && Math.random() < 0.5);
        const text = useEx && e.ex ? e.ex.de : e.de;
        return { text, ru: (useEx && e.ex) ? e.ex.ru : e.ru, entry: e };
      }).filter((x) => x.text && x.text.split(' ').length <= 16);
      if (!items.length) { ctx.toast('Нет фраз по текущим фильтрам'); return; }
      start(root, ctx, items, renderShadow);
    });
    box.querySelector('#resumeShadowBtn')?.addEventListener('click', () => start(root, ctx, [], renderShadow, { resume: true }));
    // Пришли по «Продолжить» с дашборда (#shadow/resume): сразу в раунд.
    if (saved && typeof location !== 'undefined' && location.hash.split('/')[1] === 'resume') {
      syncHash('shadow');
      box.querySelector('#resumeShadowBtn')?.click();
    }
  };

  root.innerHTML = `<div class="section">
    <h1 class="page-head__title">${icon('mic', 'head-ico')}<span>Shadowing · повторение за диктором</span></h1>
    <p class="lead">Слушайте фразу и повторяйте её вслух одновременно или сразу после. Микрофон сравнит слова, но можно заниматься и без него — просто оцените себя честно.</p>
    <div id="filterMount"></div>
    <div id="resultsMount"></div>
  </div>`;
  root.querySelector('#filterMount').innerHTML = filtersHTML(ctx);
  bindFilters(root, ctx, renderResults);
  renderResults();
}

function start(root, ctx, items, backFn, { resume = false } = {}) {
  const sessionKey = 'shadow';
  const saved = resume ? getActiveSession(sessionKey) : null;
  const restored = saved?.kind === 'shadow' ? saved : null;
  if (restored) {
    // Если карточка удалена, снимок entry её не воскрешает: для элемента с
    // entryId источник истины — только корпус, снимок нужен лишь старым сессиям.
    items = restored.items.map((item) => ({
      ...item,
      entry: item.entryId ? ctx.getEntry(item.entryId) : item.entry,
    })).filter((item) => item.text);
    // Свою карточку могли удалить: из очереди выпадают и элементы, чьей карточки
    // больше нет, — иначе ответ снова записывал бы прогресс по удалённому id.
    items = items.filter((item) => item.entry ? item.text : !item.entryId);
    if (!items.length) {
      clearActiveSession(sessionKey);
      ctx.toast?.('Незавершённая сессия устарела — начните новую');
      return backFn(root, ctx);
    }
  }
  if (!items.length) return;
  let i = restored ? Math.min(restored.i, items.length) : 0;
  let done = restored ? restored.done : 0;
  let comparing = false, lastResult = null, selfRated = false, gen = 0;
  const hasMic = speechRecognitionAvailable() && !speechRecognitionContextError();
  /** Уход из режима: сначала гасим распознавание, чтобы микрофон не работал после смены экрана. */
  const leave = () => {
    ctx.cleanup?.();
    ctx.cleanup = null;
    backFn(root, ctx);
  };

  if (i >= items.length) { clearActiveSession(sessionKey); return leave(); }

  function persist() {
    saveActiveSession(sessionKey, {
      kind: 'shadow', mode: 'shadow', title: 'Shadowing',
      items: items.map((item) => ({ text: item.text, ru: item.ru, entryId: item.entry?.id || '', entry: item.entry })),
      i, done,
    });
  }

  ctx.cleanup = () => {
    gen++;
    comparing = false;
    cancelRecognition();
    root.onkeydown = null;
  };

  function render() {
    gen++;
    comparing = false;
    selfRated = false;
    lastResult = null;
    cancelRecognition();
    const curGen = gen;
    const item = items[i];
    root.onkeydown = null;
    root.innerHTML = `<div class="section" style="max-width:700px;margin:0 auto">
      <div class="row between" style="margin-bottom:10px">
        <div class="row"><button class="btn sm ghost" id="backShadow">← К режиму</button><h1 style="font-size:20px;margin:0">Shadowing</h1></div>
        <div class="row">
          ${favoriteBtnHTML(item.entry?.id, { label: 'это слово' })}
          <span class="pill">${i + 1} / ${items.length} · ${icon('flame')} ${done} повторено</span>
        </div>
      </div>
      ${progressBar((i / items.length) * 100)}
      <div class="card q-card" style="margin-top:16px">
        <div class="q-prompt" style="font-size:24px">${answerTextHTML(item.text)}</div>
        <div class="q-sub">${esc(item.ru)}</div>
        <div class="row" style="justify-content:center">
          ${speakBtn(item.text, ctx, { slow: true, label: `${icon('volume')} Медленно`, title: 'Медленно' })}
          ${speakBtn(item.text, ctx, { label: `${icon('volume')} Обычно`, title: 'Обычная скорость' })}
          <button class="btn primary" id="micBtn"${hasMic ? '' : ' disabled'}>${icon('mic')} ${hasMic ? 'Сказать' : 'Микрофон недоступен'}</button>
          <button class="btn ghost" id="selfCheckBtn">Оценить себя</button>
        </div>
        <div id="micResult" style="margin-top:14px">${hasMic ? '<div class="tiny muted">Наличие речевого API не гарантирует работу микрофона — статус появится после запуска.</div>' : ''}</div>
        <div id="rateSlot" style="margin-top:16px"></div>
      </div>
      <div class="row small muted" style="justify-content:center;margin-top:10px">
        <span><span class="kbd">T</span> прослушать</span>
        ${hasMic ? '<span><span class="kbd">M</span> микрофон</span>' : '<span>Повторите вслух и выберите оценку ниже</span>'}
      </div>
    </div>`;
    bindSpeak(root, ctx);
    bindFavorites(root, ctx);
    root.querySelector('#backShadow').addEventListener('click', leave);
    root.querySelector('#micBtn').addEventListener('click', () => listen(curGen));
    root.querySelector('#selfCheckBtn')?.addEventListener('click', () => {
      cancelRecognition();
      comparing = false;
      showRate();
    });
    if (!hasMic) showRate();
    ctx.autoSpeak(item.text, true);
    root.onkeydown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 't') { e.preventDefault(); ctx.speak(item.text, true); }
      if (e.key.toLowerCase() === 'm' && hasMic && !comparing) { e.preventDefault(); listen(curGen); }
    };
    persist();
  }

  function listen(curGen) {
    if (comparing) return;
    // Не даём озвучке и микрофону говорить одновременно: это ухудшает
    // распознавание на Android и может заблокировать iOS audio session.
    stopSpeaking();
    comparing = true;
    let settled = false;
    const item = items[i];
    const box = root.querySelector('#micResult');
    if (!box) { comparing = false; return; }
    box.innerHTML = '<div class="pill warn" role="status">Слушаю… скажите фразу</div>';
    recognize({
      timeout: ctx.recognitionTimeout,
      onStatus: (status) => {
        if (curGen !== gen || status.state === 'error') return;
        const resBox = root.querySelector('#micResult');
        if (!resBox) return;
        if (status.state === 'listening') {
          resBox.innerHTML = '<div class="pill ok" role="status">Микрофон включён — говорите</div>';
        } else if (status.state === 'speaking') {
          resBox.innerHTML = '<div class="pill" role="status">Слышу речь…</div>';
        }
      },
      onResult: (heard) => {
        if (curGen !== gen) return;
        settled = true;
        comparing = false;
        const res = compareSpoken(item.text, heard);
        lastResult = res;
        const words = res.words.map((w) => `<span class="${w.ok ? '' : 'bad'}" style="${w.ok ? 'color:var(--ok)' : ''}">${answerTextHTML(w.word)}</span>`).join(' ');
        const resBox = root.querySelector('#micResult');
        if (resBox) {
          resBox.innerHTML = `<div class="feedback ${res.score >= 70 ? 'ok' : 'bad'}">
            <strong>Распознано: ${res.score}%</strong>
            <div style="margin-top:6px;font-size:17px">${words}</div>
            <div class="small muted" style="margin-top:6px">Вы сказали: «${esc(heard)}»</div>
          </div>`;
        }
        showRate();
      },
      onError: (msg) => {
        if (curGen !== gen) return;
        settled = true;
        comparing = false;
        const resBox = root.querySelector('#micResult');
        if (resBox) resBox.innerHTML = `<div class="small" role="alert">${esc(msg)}</div><div class="tiny muted" style="margin-top:5px">Можно сразу оценить повторение вручную ниже.</div>`;
        showRate();
      },
      onEnd: () => {
        if (curGen !== gen) return;
        comparing = false;
        if (!settled) {
          const resBox = root.querySelector('#micResult');
          if (resBox) resBox.innerHTML = '<div class="small muted" role="status">Речь не распознана. Попробуйте сказать чётче или выберите оценку вручную ниже.</div>';
          showRate();
        }
      },
    });
  }

  function showRate() {
    if (selfRated) return;
    selfRated = true;
    const score = lastResult?.score;
    const slot = root.querySelector('#rateSlot');
    if (!slot) return;
    slot.innerHTML = `<div class="small muted" style="margin-bottom:8px">Как прошло повторение?</div>
      <div class="rate-grid" style="grid-template-columns:repeat(3,1fr)">
        <button class="btn rate-again" data-sr="again">Снова<span class="small">трудно</span></button>
        <button class="btn rate-good" data-sr="good">Хорошо<span class="small">получилось</span></button>
        <button class="btn rate-easy" data-sr="easy">Легко<span class="small">сразу</span></button>
      </div>
      ${typeof score === 'number' ? '<div class="tiny muted" style="margin-top:6px">Оценка микрофона не меняет SRS — вы решаете сами</div>' : ''}`;
    slot.querySelectorAll('[data-sr]').forEach((b) => b.addEventListener('click', () => rate(b.dataset.sr)));
  }

  function rate(key) {
    cancelRecognition();
    comparing = false;
    const item = items[i];
    const ok = key !== 'again';
    recordAnswer(ok);
    if (item.entry?.id) {
      schedule(item.entry.id, key);
      if (ok) clearMistake(item.entry.id); else addMistake(item.entry.id, 'shadow');
    }
    beep(ok ? 'ok' : 'bad', ctx.getSettings().beep !== false);
    if (ok) done++;
    i++;
    if (i >= items.length) return finish();
    render();
  }

  function finish() {
    clearActiveSession(sessionKey);
    ctx.cleanup = null;
    root.onkeydown = null;
    root.innerHTML = `<div class="section" style="max-width:560px;margin:0 auto">
      <h1>Раунд shadowing завершён</h1>
      <div class="card" style="margin-top:16px">
        <div class="stat-num" style="color:var(--accent)">${done} / ${items.length}</div>
        <div class="stat-label">фраз повторено уверенно</div>
        <p class="small muted" style="margin-top:14px">5–10 минут произношения вслух каждый день дают больший эффект, чем часы тихого чтения.</p>
        <div class="row" style="margin-top:18px">
          <button class="btn primary" id="againBtn">Ещё раунд</button>
          <button class="btn" id="backBtn">К настройкам режима</button>
        </div>
      </div>
    </div>`;
    root.querySelector('#againBtn').addEventListener('click', () => {
      ctx.cleanup?.();
      start(root, ctx, shuffle(items), backFn);
    });
    root.querySelector('#backBtn').addEventListener('click', leave);
  }

  render();
}
