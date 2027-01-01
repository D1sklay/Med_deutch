import { LESSONS } from '../data/lessons.js';
import { icon } from '../ui/icons.js';
import { markDone, isDone, getState, enrollCard, addMistake, clearMistake, getActiveSession } from '../store.js';
import { allEntries } from '../data/index.js';
import { buildQuestions } from '../exercises.js';
import { esc, entryCardHTML, bindSpeak, bindClickable, progressBar, speakBtn, bindFavorites } from '../ui/common.js';
import { runDrill } from './drill.js';
import { bindDeepLinkButtons, deepLinkButtonHTML, syncHash } from '../ui/deep-link.js';

const pluralLessons = (n) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} короткий урок`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} коротких урока`;
  return `${n} коротких уроков`;
};

export function renderLessons(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  function list() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.onkeydown = null;
    // Возврат к списку убирает id из адреса: иначе F5 снова открывал урок.
    syncHash('lessons');
    ctx.setSubLabel?.('');
    const done = getState().doneLessons;
    const pct = Math.round((done.length / LESSONS.length) * 100);
    const groups = ['A0', 'A1', 'A2'];
    root.innerHTML = `<div class="section">
      <h1>Пошаговый путь: от нуля к первым диалогам</h1>
      <p class="lead">${pluralLessons(LESSONS.length)}: вежливость, цветные артикли и «фразы-спасатели», затем быт и клинический минимум. После проверки слова попадают в интервальное повторение.</p>
      <div class="card" style="margin-bottom:20px">
        <div class="row between"><strong>Пройдено уроков: ${done.length} из ${LESSONS.length}</strong><span class="pill accent">${pct}%</span></div>
        ${progressBar(pct)}
      </div>
      ${groups.map((lv) => {
        const items = LESSONS.filter((l) => l.level === lv);
        if (!items.length) return '';
        return `<div class="section"><h2>${lv}${lv === 'A0' ? ' · фундамент до А1' : ''}</h2>
          <div class="grid cols2">${items.map((l) => {
            const globalNum = LESSONS.indexOf(l) + 1;
            return `<div class="card clickable lesson-tile" data-id="${l.id}" tabindex="0" role="button">
              <div class="row between"><span class="pill ${isDone('doneLessons', l.id) ? 'ok' : ''}">${isDone('doneLessons', l.id) ? '✓ пройден' : `${l.items.length} слов`}</span><span class="small muted">${esc(l.track === 'klinik' ? 'Клиника' : l.track === 'alltag' ? 'Быт' : 'Фундамент')}</span></div>
              <h3 style="margin-top:10px">${globalNum}. ${esc(l.title)}</h3>
              <div class="small muted">${esc(l.intro.slice(0, 105))}${l.intro.length > 105 ? '…' : ''}</div>
            </div>`;
          }).join('')}</div></div>`;
      }).join('')}
    </div>`;
    root.querySelectorAll('.lesson-tile').forEach((tile) =>
      bindClickable(tile, () => openLesson(tile.dataset.id)));
    if (ctx.pendingTileId) {
      const id = ctx.pendingTileId;
      ctx.pendingTileId = null;
      if (LESSONS.some((x) => x.id === id)) openLesson(id);
    }
  }

  // Урок идёт тремя шагами: знакомство (слово + перевод + пример) → отработка
  // с подсказкой перед каждым вопросом → контроль без подсказок, где вопрос
  // возвращается в очередь, пока на него не будет верного ответа.
  const practiceKeyOf = (l) => `drill:lessons:${l.id}:practice`;
  const controlKeyOf = (l) => `drill:lessons:${l.id}:control`;

  function openLesson(id) {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.onkeydown = null;
    const l = LESSONS.find((x) => x.id === id);
    if (!l) return list();
    syncHash('lessons', l.id);
    ctx.setSubLabel?.(l.title);
    const entries = l.items.map((eid) => ctx.getEntry(eid)).filter(Boolean);
    const savedPractice = getActiveSession(practiceKeyOf(l));
    const savedControl = getActiveSession(controlKeyOf(l));
    // Старые сохранения (один общий ключ drill:lessons:<id>) тоже подходят для
    // продолжения: их содержимое — вопросы проверки.
    const savedLegacy = getActiveSession(`drill:lessons:${l.id}`);
    const explain = Array.isArray(l.explain) ? l.explain.filter(Boolean) : [];
    const done = isDone('doneLessons', l.id);

    root.innerHTML = `<div class="section" style="max-width:760px;margin:0 auto">
      <div class="row between" style="gap:8px;flex-wrap:wrap;align-items:center">
        <button class="btn sm ghost" id="backLessons">← Все уроки</button>
        ${deepLinkButtonHTML('Ссылка на урок')}
      </div>
      <div style="margin-top:14px">
        <div class="row"><span class="pill accent">${l.level}</span><span class="pill">${esc(l.track === 'klinik' ? 'Клиника' : l.track === 'alltag' ? 'Быт' : 'Фундамент')}</span>${done ? '<span class="pill ok">✓ пройден</span>' : ''}</div>
        <h1 style="margin-top:10px">${esc(l.title)}</h1>
        <p class="lead">${esc(l.intro)}</p>
      </div>
      ${explain.length ? `<div class="card" style="margin-bottom:16px">
        <h3>${icon('book')} Объяснение</h3>
        ${explain.map((p) => `<p style="margin:8px 0">${esc(p)}</p>`).join('')}
      </div>` : ''}
      ${l.phonetics ? `<div class="card" style="margin-bottom:16px"><h3>Буквы и звуки</h3>
        <div class="list">${l.phonetics.map(([k, v]) => `<div class="list-row"><strong style="min-width:120px">${esc(k)}</strong><span class="small muted">${esc(v)}</span></div>`).join('')}</div></div>` : ''}
      ${entries.length ? `<h2>Слова и фразы урока</h2>
        <div class="grid cols2" style="margin-bottom:18px">${entries.map((e) => entryCardHTML(e, ctx, { showTopic: false, favorite: true })).join('')}</div>` : ''}
      <div class="card">
        <div class="tip" style="margin-top:0">${icon('lightbulb', 'tip-ico')} ${esc(l.takeaway)}</div>
        <p class="small muted" style="margin:12px 0 0">Как устроен урок: сначала знакомство — каждое слово с переводом и примером, затем отработка с подсказкой перед вопросом, и в конце контроль без подсказок: вопрос повторяется, пока вы не ответите верно.</p>
        <div class="row" style="margin-top:16px;flex-wrap:wrap">
          <button class="btn primary" id="startLesson">${entries.length ? (done ? 'Пройти урок заново' : 'Начать урок') : 'Отметить урок пройденным'}</button>
          ${savedPractice || savedControl || savedLegacy ? '<button class="btn" id="resumeLessonBtn">Продолжить с места остановки</button>' : ''}
        </div>
      </div>
    </div>`;
    bindSpeak(root, ctx);
    bindFavorites(root, ctx);
    root.querySelector('#backLessons').addEventListener('click', list);
    bindDeepLinkButtons(root, ctx, 'lessons', l.id);

    root.querySelector('#startLesson').addEventListener('click', () => {
      if (!entries.length) {
        markDone('doneLessons', l.id);
        ctx.toast('Урок отмечен пройденным');
        return list();
      }
      startLesson();
    });
    root.querySelector('#resumeLessonBtn')?.addEventListener('click', () => startLesson());

    function startLesson() {
      // Состояние читаем заново на каждый запуск: страница могла быть открыта до
      // того, как сессия появилась, а старое сохранение без суффикса шага
      // (drill:lessons:<id>) тоже должно подхватываться по «Продолжить».
      if (getActiveSession(practiceKeyOf(l))) return startPractice(true);
      if (getActiveSession(controlKeyOf(l))) return startControl(true);
      if (getActiveSession(`drill:lessons:${l.id}`)) return startControl(true, true);
      return preview(0);
    }

    // Шаг 1: знакомство — по одному слову, без вопросов.
    function preview(i) {
      ctx.cleanup?.();
      ctx.cleanup = null;
      const entry = entries[i];
      if (!entry) return startPractice(false);
      const pct = Math.round((i / entries.length) * 100);
      const last = i === entries.length - 1;
      root.innerHTML = `<div class="section" style="max-width:720px;margin:0 auto">
        <div class="row between" style="gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn sm ghost" id="previewBack">← К уроку</button>
          <span class="pill">Знакомство · ${i + 1} из ${entries.length}</span>
        </div>
        <h1 style="margin-top:12px;font-size:22px">${esc(l.title)}</h1>
        ${progressBar(pct, `Слово ${i + 1} из ${entries.length}`)}
        <div style="margin-top:16px">${entryCardHTML(entry, ctx, { showTopic: false, favorite: true })}</div>
        <div class="row" style="margin-top:16px;flex-wrap:wrap">
          <button class="btn" id="prevWord" ${i === 0 ? 'disabled' : ''}>← Назад</button>
          <button class="btn primary" id="nextWord">${last ? 'К отработке →' : 'Дальше →'}</button>
        </div>
        <p class="small muted" style="margin-top:10px">Сначала слово, перевод и пример — вопросы будут после знакомства. <span class="kbd">→</span> дальше, <span class="kbd">←</span> назад.</p>
      </div>`;
      bindSpeak(root, ctx);
      bindFavorites(root, ctx);
      const goNext = () => (last ? startPractice(false) : preview(i + 1));
      root.querySelector('#previewBack').addEventListener('click', () => openLesson(l.id));
      root.querySelector('#prevWord').addEventListener('click', () => preview(Math.max(0, i - 1)));
      root.querySelector('#nextWord').addEventListener('click', goNext);
      root.onkeydown = (e) => {
        if (e.target.closest('input, textarea')) return;
        if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goNext(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); preview(Math.max(0, i - 1)); }
      };
      root.querySelector('#nextWord').focus();
    }

    function lessonQuestions(format) {
      const pool = allEntries(getState().custom);
      const qs = entries.map((e) => buildQuestions('quiz', [e], 1, { formats: [format], pool })[0]).filter(Boolean);
      return qs.length ? qs : entries.map((e) => buildQuestions('typing', [e], 1, {})[0]).filter(Boolean);
    }

    // Шаг 2: вопрос по каждому слову, но с карточкой-подсказкой перед вопросом.
    function startPractice(resume) {
      // В отработке объяснение урока под рукой — оно же служит подсказкой.
      const note = (explain.length || l.phonetics)
        ? { title: 'Объяснение урока', open: false, html: `${explain.map((p) => `<p>${esc(p)}</p>`).join('')}${l.phonetics ? `<div class="q-note__examples">${l.phonetics.map(([k, v]) => `<div><strong>${esc(k)}</strong> — ${esc(v)}</div>`).join('')}</div>` : ''}` }
        : null;
      runDrill(root, ctx, {
        questions: lessonQuestions('de_ru'),
        note,
        mode: 'lessons',
        sessionKey: practiceKeyOf(l),
        resume,
        showEntryCard: true,
        title: `Отработка: ${l.title}`,
        backLabel: 'К уроку',
        onBack: () => openLesson(l.id),
        onRestart: () => startPractice(false),
        onFinish: () => startControl(false),
      });
    }

    // Шаг 3: те же слова без подсказок, до верного ответа на каждое.
    function startControl(resume, legacy = false) {
      runDrill(root, ctx, {
        questions: lessonQuestions('ru_de'),
        mode: 'lessons',
        sessionKey: legacy ? `drill:lessons:${l.id}` : controlKeyOf(l),
        resume,
        repeatUntilCorrect: true,
        title: `Контроль: ${l.title}`,
        backLabel: 'К уроку',
        onBack: () => openLesson(l.id),
        onRestart: () => startControl(false),
        onFinish: ({ correct, answered, acc, mistakes }) => {
          for (const m of mistakes || []) {
            if (m.entryId) addMistake(m.entryId, 'lessons');
          }
          markDone('doneLessons', l.id);
          entries.forEach((e) => {
            enrollCard(e.id);
            if (!(mistakes || []).some((m) => m.entryId === e.id)) clearMistake(e.id);
          });
          const hard = [...new Set((mistakes || []).map((m) => m.entryId).filter(Boolean))]
            .map((eid) => ctx.getEntry(eid)).filter(Boolean);
          root.innerHTML = `<div class="section" style="max-width:560px;margin:0 auto">
            <h1>Урок пройден!</h1>
            <div class="card" style="margin-top:16px">
              <div class="row" style="gap:24px">
                <div><div class="stat-num" style="color:var(--accent)">${correct} / ${answered}</div><div class="stat-label">верных ответов · точность ${acc}%</div></div>
              </div>
              ${hard.length ? `<div style="margin-top:16px"><h3>Пришлось повторить (${hard.length})</h3>
                <div class="list">${hard.map((e) => `<div class="list-row"><div><strong>${esc(e.de)}</strong><div class="small muted">${esc(e.ru)}</div></div>${speakBtn(e.de, ctx)}</div>`).join('')}</div></div>`
                : '<p class="muted" style="margin-top:14px">Все слова ответились верно с первого раза.</p>'}
              <div class="tip" style="margin-top:14px">${icon('lightbulb', 'tip-ico')} ${esc(l.takeaway)}</div>
              <div class="row" style="margin-top:18px;flex-wrap:wrap">
                <button class="btn primary" id="nextLessonBtn">Следующий урок</button>
                <button class="btn" id="repeatLessonBtn">Пройти урок заново</button>
                <button class="btn" id="toListBtn">К списку уроков</button>
              </div>
            </div>
          </div>`;
          bindSpeak(root, ctx);
          root.querySelector('#toListBtn').addEventListener('click', list);
          root.querySelector('#repeatLessonBtn').addEventListener('click', () => preview(0));
          root.querySelector('#nextLessonBtn').addEventListener('click', () => {
            const next = LESSONS[LESSONS.findIndex((x) => x.id === l.id) + 1];
            if (next) openLesson(next.id); else list();
          });
        },
      });
    }
  }

  list();
}
