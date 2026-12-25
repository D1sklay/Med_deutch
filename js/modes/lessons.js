import { LESSONS } from '../data/lessons.js';
import { icon } from '../ui/icons.js';
import { markDone, isDone, getState, enrollCard, addMistake, clearMistake, getActiveSession } from '../store.js';
import { buildQuestions } from '../exercises.js';
import { esc, entryCardHTML, bindSpeak, bindClickable, progressBar } from '../ui/common.js';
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

  function openLesson(id) {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.onkeydown = null;
    const l = LESSONS.find((x) => x.id === id);
    if (!l) return list();
    syncHash('lessons', l.id);
    const entries = l.items.map((eid) => ctx.getEntry(eid)).filter(Boolean);
    const sessionKey = `drill:lessons:${l.id}`;
    const saved = getActiveSession(sessionKey);
    let resumeLessonRequested = false;
    root.innerHTML = `<div class="section" style="max-width:760px;margin:0 auto">
      <div class="row between" style="gap:8px;flex-wrap:wrap;align-items:center">
        <button class="btn sm ghost" id="backLessons">← Все уроки</button>
        ${deepLinkButtonHTML('Ссылка на урок')}
      </div>
      <div style="margin-top:14px">
        <div class="row"><span class="pill accent">${l.level}</span><span class="pill">${esc(l.track === 'klinik' ? 'Клиника' : l.track === 'alltag' ? 'Быт' : 'Фундамент')}</span></div>
        <h1 style="margin-top:10px">${esc(l.title)}</h1>
        <p class="lead">${esc(l.intro)}</p>
      </div>
      ${l.phonetics ? `<div class="card" style="margin-bottom:16px"><h3>Буквы и звуки</h3>
        <div class="list">${l.phonetics.map(([k, v]) => `<div class="list-row"><strong style="min-width:120px">${esc(k)}</strong><span class="small muted">${esc(v)}</span></div>`).join('')}</div></div>` : ''}
      ${entries.length ? `<h2>Слова и фразы урока</h2>
        <div class="grid cols2" style="margin-bottom:18px">${entries.map((e) => entryCardHTML(e, ctx, { showTopic: false })).join('')}</div>` : ''}
      <div class="card">
        <div class="tip" style="margin-top:0">${icon('lightbulb', 'tip-ico')} ${esc(l.takeaway)}</div>
        <div class="row" style="margin-top:16px">
          <button class="btn primary" id="checkLesson">${entries.length ? 'Проверить урок и добавить в повторение' : 'Отметить урок пройденным'}</button>
          ${saved ? '<button class="btn" id="resumeLessonBtn">Продолжить незавершённую проверку</button>' : ''}
        </div>
      </div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelector('#backLessons').addEventListener('click', list);
    bindDeepLinkButtons(root, ctx, 'lessons', l.id);
    root.querySelector('#checkLesson').addEventListener('click', () => {
      if (!entries.length) {
        markDone('doneLessons', l.id);
        ctx.toast('Урок отмечен пройденным');
        return list();
      }
      const runQuiz = (resume = false) => {
        const qs = buildQuestions('quiz', entries, Math.min(10, entries.length), {});
        runDrill(root, ctx, {
          questions: qs,
          mode: 'lessons',
          sessionKey,
          resume,
          title: `Проверка: ${l.title}`,
          backLabel: 'К уроку',
          onBack: () => openLesson(l.id),
          onRestart: runQuiz,
          onFinish: ({ correct, answered, acc, mistakes }) => {
            // Ошибки из проверки урока попадают в очередь ошибок, верные слова добавляются в SRS без перезаписи интервалов
            for (const m of mistakes || []) {
              if (m.entryId) addMistake(m.entryId, 'lessons');
            }
            if (acc >= 70) {
              markDone('doneLessons', l.id);
              entries.forEach((e) => {
                enrollCard(e.id);
                if (!(mistakes || []).some((m) => m.entryId === e.id)) clearMistake(e.id);
              });
            }
            root.innerHTML = `<div class="section" style="max-width:560px;margin:0 auto">
              <h1>${acc >= 70 ? 'Урок пройден!' : 'Почти получилось'}</h1>
              <div class="card" style="margin-top:16px">
                <div class="row" style="gap:24px">
                  <div><div class="stat-num" style="color:var(--accent)">${correct} / ${answered}</div><div class="stat-label">верных ответов · ${acc}%</div></div>
                </div>
                <div class="tip" style="margin-top:14px">${icon('lightbulb', 'tip-ico')} ${esc(l.takeaway)}</div>
                <div class="row" style="margin-top:18px">
                  <button class="btn primary" id="nextLessonBtn">${acc >= 70 ? 'Следующий урок' : 'Повторить попытку'}</button>
                  <button class="btn" id="toListBtn">К списку уроков</button>
                </div>
              </div>
            </div>`;
            root.querySelector('#toListBtn').addEventListener('click', list);
            root.querySelector('#nextLessonBtn').addEventListener('click', () => {
              if (acc < 70) return openLesson(l.id);
              const next = LESSONS[LESSONS.findIndex((x) => x.id === l.id) + 1];
              if (next) openLesson(next.id); else list();
            });
          },
        });
      };
      runQuiz(resumeLessonRequested);
      resumeLessonRequested = false;
    });
    root.querySelector('#resumeLessonBtn')?.addEventListener('click', () => {
      resumeLessonRequested = true;
      root.querySelector('#checkLesson')?.click();
    });
  }

  list();
}
