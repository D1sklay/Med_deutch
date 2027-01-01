import { DIALOGUES } from '../data/dialogues.js';
import { icon } from '../ui/icons.js';
import { markDone, isDone, getState, recordAnswer, getActiveSession, saveActiveSession, clearActiveSession } from '../store.js';
import { esc, speakBtn, bindSpeak, bindClickable, answerTextHTML } from '../ui/common.js';
import { checkAnswer, shuffle } from '../answer.js';
import { beep } from '../audio.js';
import { bindDeepLinkButtons, deepLinkButtonHTML, syncHash } from '../ui/deep-link.js';

const WHO = {
  rezeption: 'Регистратура', apotheker: 'Фармацевт', vermieter: 'Арендодатель',
  patient: 'Пациент', arzt: 'Врач', kollege: 'Коллега', pflege: 'Медсестра', ich: 'Вы',
};

export function renderDialogues(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  function list() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.onkeydown = null;
    syncHash('dialogues');
    ctx.setSubLabel?.('');
    const savedDlg = getActiveSession('dialogue');
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('chat', 'head-ico')}<span>Ролевые диалоги</span></h1>
      <p class="lead">Живые сценарии: регистратура, аптека, квартира, анамнез, осмотр, назначение, передача смены, неотложная помощь, выписка. Вы играете врача или пациента и выбираете реплику.</p>
      <div class="grid cols2">${DIALOGUES.map((d) => `<div class="card clickable dlg-tile" data-id="${d.id}" tabindex="0" role="button">
        <div class="row between"><span class="pill ${d.track === 'klinik' ? 'accent' : ''}">${d.track === 'klinik' ? 'Клиника' : 'Быт'}</span>
          <span class="pill ${isDone('doneDialogues', d.id) ? 'ok' : ''}">${isDone('doneDialogues', d.id) ? '✓ пройден' : d.level}</span></div>
        <h3 style="margin-top:10px">${esc(d.title)}</h3>
        <div class="small muted">${esc(d.situation)}</div>
        <div class="tiny muted" style="margin-top:8px">${d.lines.filter((l) => l.who === 'ich').length} ваших реплик</div>
        ${savedDlg?.entityId === d.id ? '<div class="tiny" style="margin-top:8px">↩ есть незавершённый проход</div>' : ''}
      </div>`).join('')}</div>
    </div>`;
    root.querySelectorAll('.dlg-tile').forEach((t) => bindClickable(t, () => open(t.dataset.id)));
    if (ctx.pendingTileId) {
      const id = ctx.pendingTileId;
      ctx.pendingTileId = null;
      if (DIALOGUES.some((x) => x.id === id)) open(id);
    }
  }

  function open(id) {
    const d = DIALOGUES.find((x) => x.id === id);
    if (!d) return list();
    syncHash('dialogues', d.id);
    ctx.setSubLabel?.(d.title);
    let step = 0, correct = 0, answered = 0;
    let activeChoices = [];
    let lastShuffledStep = -1;
    /** Реплика NPC, которую нужно озвучить после перерисовки. */
    let pendingSpeak = '';
    const stream = [];
    // Восстановление незавершённого прохода этого же сценария: шаг и история
    // реплик лежат в activeSessions (см. persist в choose).
    const savedSession = getActiveSession('dialogue');
    if (savedSession?.entityId === d.id && Array.isArray(savedSession.stream) && savedSession.stream.length) {
      step = Math.min(Math.max(0, savedSession.step || 0), d.lines.length);
      correct = savedSession.correct || 0;
      answered = savedSession.answered || 0;
      stream.push(...savedSession.stream);
    }

    /**
     * Прокручивает реплики NPC до следующего хода игрока. Без этого экран
     * останавливался: после ответа показывалась фраза собеседника, но ни
     * вариантов ответа, ни кнопки «Продолжить» для неё не было.
     */
    function advanceNpc() {
      while (step < d.lines.length && d.lines[step].who !== 'ich') {
        const npc = d.lines[step];
        stream.push({ who: npc.who, de: npc.de, ru: npc.ru });
        pendingSpeak = npc.de;
        step++;
      }
    }
    // Роль задаётся в данных сценария: по набору WHO её не определить
    // (в сценариях пациента бывают и врач, и медсестра, и регистратура).
    const userRole = d.role
      || (d.lines.some((l) => l.who === 'arzt' || l.who === 'kollege' || l.who === 'pflege') ? 'Вы — пациент' : 'Вы — врач');

    ctx.cleanup = () => { root.onkeydown = null; };

    function render() {
      let choicesHTML = '';
      const line = d.lines[step];
      if (line && line.who === 'ich') {
        if (lastShuffledStep !== step) {
          activeChoices = shuffle(line.choices);
          lastShuffledStep = step;
        }
        choicesHTML = `<div class="card" style="margin-top:16px">
          <h3>Ваш ход · выберите реплику</h3>
          <div class="options">${activeChoices.map((c, i) =>
            `<button class="opt" data-ci="${i}"><span class="kbd">${i + 1}</span> &nbsp;${esc(c.de)}<div class="small muted" style="font-weight:400;margin-top:2px">${esc(c.ru)}</div></button>`).join('')}</div>
          <div class="row" style="margin-top:12px">
            <button class="btn sm ghost" id="freeBtn">${icon('edit')} Написать свой вариант</button>
          </div>
          <div id="freeBox"></div>
          <div id="dlgFeedback"></div>
        </div>`;
      }
      const nextBtn = step >= d.lines.length
        ? `<button class="btn primary" id="dlgFinish">Завершить диалог</button>` : '';

      root.innerHTML = `<div class="section" style="max-width:760px;margin:0 auto">
        <div class="row between" style="gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn sm ghost" id="backDlg">← Все диалоги</button>
          ${deepLinkButtonHTML('Ссылка на диалог')}
        </div>
        <div style="margin-top:14px"><div class="row"><span class="pill accent">${d.level}</span><span class="pill">${esc(userRole)}</span></div>
        <h1 style="margin-top:8px">${esc(d.title)}</h1>
        <p class="lead">${esc(d.situation)}</p></div>
        <div class="dialogue-stream">${stream.map((m) => `<div class="msg ${m.who === 'ich' ? 'me' : 'npc'}">
          <div class="who">${esc(WHO[m.who] || m.who)}${m.ok === true ? ' ✓' : m.ok === false ? ' ✕' : ''}</div>
          <div class="de">${answerTextHTML(m.de)} ${speakBtn(m.de, ctx)}</div>
          <div class="ru">${esc(m.ru)}</div>
        </div>`).join('')}</div>
        ${choicesHTML}${nextBtn}
      </div>`;
      bindSpeak(root, ctx);
      root.querySelector('#backDlg').addEventListener('click', list);
      bindDeepLinkButtons(root, ctx, 'dialogues', d.id);

      const currentLine = d.lines[step];
      // Не откладываем озвучку на setTimeout: на mobile это теряет user gesture.
      // ctx.autoSpeak сам поставит фразу в очередь до первого касания.
      if (pendingSpeak) {
        const text = pendingSpeak;
        pendingSpeak = '';
        ctx.autoSpeak(text, false);
      } else if (currentLine && currentLine.who !== 'ich') {
        ctx.autoSpeak(currentLine.de, false);
      }

      if (currentLine && currentLine.who === 'ich') {
        root.querySelectorAll('[data-ci]').forEach((b) => b.addEventListener('click', () => choose(activeChoices[+b.dataset.ci])));
        root.querySelector('#freeBtn').addEventListener('click', () => {
          root.querySelector('#freeBox').innerHTML = `<div class="row" style="margin-top:10px">
            <input id="freeInput" class="field grow" autocomplete="off" placeholder="Напишите по-немецки…">
            <button class="btn primary sm" id="freeCheck">Проверить</button></div>`;
          const checkFree = () => {
            const typed = (root.querySelector('#freeInput')?.value || '').trim();
            if (!typed) { ctx.toast('Напишите реплику по-немецки'); return; }
            const good = activeChoices.find((c) => c.ok);
            const ok = checkAnswer(typed, good.de).ok;
            choose({ ...good, de: typed, ru: 'Ваш вариант', ok, why: ok ? 'Смысл совпадает с ожидаемой репликой.' : `Лучше сказать: «${good.de}» — ${good.ru}` });
          };
          root.querySelector('#freeCheck').addEventListener('click', checkFree);
          root.querySelector('#freeInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !root.querySelector('#dlgFeedback')?.innerHTML) { e.preventDefault(); checkFree(); }
          });
          root.querySelector('#freeInput').focus?.();
        });
      }
      root.querySelector('#dlgFinish')?.addEventListener('click', finish);

      root.onkeydown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (/^[1-9]$/.test(e.key) && currentLine?.who === 'ich' && !root.querySelector('#dlgFeedback')?.innerHTML) {
          const c = activeChoices[+e.key - 1];
          if (c) { e.preventDefault(); choose(c); }
        }
      };
    }

    /** Контрольная точка после хода игрока: отсюда диалог можно продолжить. */
    function persist() {
      if (!answered) return;
      saveActiveSession('dialogue', {
        kind: 'dialogue', mode: 'dialogues', title: d.title, entityId: d.id,
        step, total: d.lines.length, correct, answered,
        stream: stream.map((m) => ({
          who: m.who, de: m.de, ru: m.ru,
          ...(m.ok === true || m.ok === false ? { ok: m.ok } : {}),
        })),
      });
    }

    function choose(choice) {
      answered++;
      if (choice.ok) correct++;
      recordAnswer(!!choice.ok);
      beep(choice.ok ? 'ok' : 'bad', ctx.getSettings().beep !== false);
      stream.push({ who: 'ich', de: choice.de, ru: choice.ru, ok: choice.ok });
      const fb = root.querySelector('#dlgFeedback');
      fb.innerHTML = `<div class="feedback ${choice.ok ? 'ok' : 'bad'}">
        <strong>${choice.ok ? '✓ Подходящая реплика' : '✕ Не лучший вариант'}</strong>
        ${choice.why ? `<div class="explain">${answerTextHTML(choice.why)}</div>` : ''}
        <div style="margin-top:10px"><button class="btn primary sm" id="dlgNext">Продолжить ↵</button></div>
      </div>`;
      root.querySelectorAll('[data-ci], #freeBtn, #freeCheck, #freeInput').forEach((b) => { b.disabled = true; });
      root.querySelector('#dlgNext').addEventListener('click', () => {
        step++;
        advanceNpc();
        render();
        persist();
      });
      root.onkeydown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'Enter') { e.preventDefault(); root.querySelector('#dlgNext')?.click(); }
      };
    }

    function finish() {
      root.onkeydown = null;
      if (getActiveSession('dialogue')?.entityId === d.id) clearActiveSession('dialogue');
      const pct = Math.round((correct / Math.max(1, answered)) * 100);
      markDone('doneDialogues', d.id);
      root.innerHTML = `<div class="section" style="max-width:620px;margin:0 auto">
        <h1>Диалог завершён</h1>
        <div class="card" style="margin-top:16px">
          <div class="row" style="gap:24px">
            <div><div class="stat-num" style="color:var(--accent)">${correct} / ${answered}</div><div class="stat-label">удачных реплик · ${pct}%</div></div>
          </div>
          <div class="row" style="margin-top:18px">
            <button class="btn primary" id="replayBtn">Пройти ещё раз</button>
            <button class="btn" id="allBtn">Все диалоги</button>
          </div>
        </div>
      </div>`;
      root.querySelector('#replayBtn').addEventListener('click', () => open(d.id));
      root.querySelector('#allBtn').addEventListener('click', list);
    }

    // Вступительные реплики NPC показываем сразу и останавливаемся на ходе игрока.
    // При восстановлении step/stream уже заданы из сессии: advanceNpc на
    // реплике игрока ничего не делает, а в конце истории покажет финал.
    if (!stream.length) step = 0;
    advanceNpc();
    render();
  }

  list();
}
