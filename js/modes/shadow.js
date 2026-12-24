import { currentEntries, esc, filtersHTML, bindFilters, speakBtn, bindSpeak, progressBar } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { shuffle } from '../answer.js';
import { recognize, compareSpoken, speechRecognitionAvailable, beep } from '../audio.js';
import { recordAnswer, schedule, clearMistake, addMistake } from '../store.js';

export function renderShadow(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  const renderResults = () => {
    const entries = currentEntries(ctx);
    const box = root.querySelector('#resultsMount');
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
        ${speechRecognitionAvailable() ? `<span class="pill ok">${icon('mic')} микрофон доступен</span>` : '<span class="pill warn">микрофон не поддерживается — самопроверка</span>'}
      </div>
    </div>`;
    box.querySelector('#startBtn').addEventListener('click', () => {
      const src = box.querySelector('#srcSel').value;
      const items = shuffle(entries).slice(0, 12).map((e) => {
        const text = src === 'example' && e.ex ? e.ex.de
          : src === 'mix' && e.ex && Math.random() < 0.5 ? e.ex.de : e.de;
        return { text, ru: e.ex && text === e.ex.de ? e.ex.ru : e.ru, entry: e };
      }).filter((x) => x.text.split(' ').length <= 16);
      if (!items.length) { ctx.toast('Нет фраз по текущим фильтрам'); return; }
      start(root, ctx, items);
    });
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

function start(root, ctx, items) {
  let i = 0, done = 0, comparing = false, lastResult = null;
  let selfRated = false;
  let recognition = null;
  let cancelled = false;

  // Уход с экрана (app.js зовёт ctx.cleanup перед рендером другого режима):
  // останавливаем микрофон и помечаем сессию отменённой, чтобы поздние
  // колбэки распознавания не писали в чужой экран (root — общий #view).
  ctx.cleanup = () => {
    cancelled = true;
    if (recognition) {
      try { if (recognition.abort) recognition.abort(); else recognition.stop?.(); } catch (_) { /* уже остановился */ }
      recognition = null;
    }
  };

  function render() {
    const item = items[i];
    root.onkeydown = null;
    root.innerHTML = `<div class="section" style="max-width:700px;margin:0 auto">
      <div class="row between" style="margin-bottom:10px">
        <h1 style="font-size:20px">Shadowing</h1>
        <span class="pill">${i + 1} / ${items.length} · ${icon('flame')} ${done} повторено</span>
      </div>
      ${progressBar((i / items.length) * 100)}
      <div class="card q-card" style="margin-top:16px">
        <div class="q-prompt" style="font-size:24px">${esc(item.text)}</div>
        <div class="q-sub">${esc(item.ru)}</div>
        <div class="row" style="justify-content:center">
          ${speakBtn(item.text, ctx, { slow: true, label: `${icon('volume')} Медленно`, title: 'Медленно' })}
          ${speakBtn(item.text, ctx, { label: `${icon('volume')} Обычно`, title: 'Обычная скорость' })}
          <button class="btn primary" id="micBtn">${icon('mic')} Сказать</button>
        </div>
        <div id="micResult" style="margin-top:14px"></div>
        <div id="rateSlot" style="margin-top:16px"></div>
      </div>
      <div class="row small muted" style="justify-content:center;margin-top:10px"><span><span class="kbd">T</span> прослушать · <span class="kbd">M</span> микрофон</span></div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelector('#micBtn').addEventListener('click', () => listen());
    if (ctx.getSettings().autoSpeak) ctx.speak(item.text, true);
    root.onkeydown = (e) => {
      if (e.key.toLowerCase() === 't') ctx.speak(item.text, true);
      if (e.key.toLowerCase() === 'm' && !comparing) listen();
    };
  }

  function listen() {
    if (comparing || cancelled) return;
    comparing = true;
    const item = items[i];
    const box = root.querySelector('#micResult');
    box.innerHTML = '<div class="pill warn">Слушаю… скажите фразу</div>';
    recognition = recognize({
      onResult: (heard) => {
        if (cancelled) return;
        const res = compareSpoken(item.text, heard);
        lastResult = res;
        const words = res.words.map((w) => `<span class="${w.ok ? '' : 'bad'}" style="${w.ok ? 'color:var(--ok)' : ''}">${esc(w.word)}</span>`).join(' ');
        box.innerHTML = `<div class="feedback ${res.score >= 70 ? 'ok' : 'bad'}">
          <strong>Распознано: ${res.score}%</strong>
          <div style="margin-top:6px;font-size:17px">${words}</div>
          <div class="small muted" style="margin-top:6px">Вы сказали: «${esc(heard)}»</div>
        </div>`;
        showRate();
      },
      onError: (msg) => {
        if (cancelled) return;
        box.innerHTML = `<div class="small muted">${esc(msg)}</div>`;
        showRate();
      },
      onEnd: () => { comparing = false; recognition = null; },
    });
  }

  function showRate() {
    if (selfRated || cancelled) return;
    selfRated = true;
    const score = lastResult?.score;
    root.querySelector('#rateSlot').innerHTML = `<div class="small muted" style="margin-bottom:8px">Как прошло повторение?</div>
      <div class="rate-grid" style="grid-template-columns:repeat(3,1fr)">
        <button class="btn rate-again" data-sr="again">Снова<span class="small">трудно</span></button>
        <button class="btn rate-good" data-sr="good">Хорошо<span class="small">получилось</span></button>
        <button class="btn rate-easy" data-sr="easy">Легко<span class="small">сразу</span></button>
      </div>
      ${typeof score === 'number' ? `<div class="tiny muted" style="margin-top:6px">Оценка микрофона не меняет SRS — вы решаете сами</div>` : ''}`;
    root.querySelectorAll('[data-sr]').forEach((b) => b.addEventListener('click', () => rate(b.dataset.sr)));
  }

  function rate(key) {
    const item = items[i];
    const ok = key !== 'again';
    recordAnswer(ok);
    if (item.entry?.id) {
      schedule(item.entry.id, ok ? 'good' : 'again');
      if (ok) clearMistake(item.entry.id); else addMistake(item.entry.id, 'shadow');
    }
    beep(ok ? 'ok' : 'bad');
    if (ok) done++;
    i++; selfRated = false; lastResult = null;
    if (i >= items.length) return finish();
    render();
  }

  function finish() {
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
    root.querySelector('#againBtn').addEventListener('click', () => start(root, ctx, shuffle(items)));
    root.querySelector('#backBtn').addEventListener('click', () => renderShadow(root, ctx));
  }

  render();
}
