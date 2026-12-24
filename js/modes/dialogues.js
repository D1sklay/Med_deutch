import { DIALOGUES } from '../data/dialogues.js';
import { icon } from '../ui/icons.js';
import { markDone, isDone, getState, recordAnswer } from '../store.js';
import { esc, speakBtn, bindSpeak, bindClickable } from '../ui/common.js';
import { checkAnswer, shuffle } from '../answer.js';
import { beep } from '../audio.js';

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
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('chat', 'head-ico')}<span>Ролевые диалоги</span></h1>
      <p class="lead">Живые сценарии: регистратура, аптека, квартира, анамнез, осмотр, назначение, передача смены, неотложная помощь, выписка. Вы играете врача или пациента и выбираете реплику.</p>
      <div class="grid cols2">${DIALOGUES.map((d) => `<div class="card clickable dlg-tile" data-id="${d.id}" tabindex="0" role="button">
        <div class="row between"><span class="pill ${d.track === 'klinik' ? 'accent' : ''}">${d.track === 'klinik' ? 'Клиника' : 'Быт'}</span>
          <span class="pill ${isDone('doneDialogues', d.id) ? 'ok' : ''}">${isDone('doneDialogues', d.id) ? '✓ пройден' : d.level}</span></div>
        <h3 style="margin-top:10px">${esc(d.title)}</h3>
        <div class="small muted">${esc(d.situation)}</div>
        <div class="tiny muted" style="margin-top:8px">${d.lines.filter((l) => l.who === 'ich').length} ваших реплик</div>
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
    let step = 0, correct = 0, answered = 0;
    let speakTimer = null;
    let activeChoices = [];
    let lastShuffledStep = -1;
    const stream = [];
    const userRole = d.lines.some((l) => l.who === 'arzt' || l.who === 'kollege' || l.who === 'pflege') ? 'Вы — пациент' : 'Вы — врач';

    const clearSpeakTimer = () => { if (speakTimer) { clearTimeout(speakTimer); speakTimer = null; } };
    ctx.cleanup = () => { clearSpeakTimer(); root.onkeydown = null; };

    function render() {
      clearSpeakTimer();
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
        <button class="btn sm ghost" id="backDlg">← Все диалоги</button>
        <div style="margin-top:14px"><div class="row"><span class="pill accent">${d.level}</span><span class="pill">${esc(userRole)}</span></div>
        <h1 style="margin-top:8px">${esc(d.title)}</h1>
        <p class="lead">${esc(d.situation)}</p></div>
        <div class="dialogue-stream">${stream.map((m) => `<div class="msg ${m.who === 'ich' ? 'me' : 'npc'}">
          <div class="who">${esc(WHO[m.who] || m.who)}${m.ok === true ? ' ✓' : m.ok === false ? ' ✕' : ''}</div>
          <div class="de">${esc(m.de)} ${speakBtn(m.de, ctx)}</div>
          <div class="ru">${esc(m.ru)}</div>
        </div>`).join('')}</div>
        ${choicesHTML}${nextBtn}
      </div>`;
      bindSpeak(root, ctx);
      root.querySelector('#backDlg').addEventListener('click', list);

      const currentLine = d.lines[step];
      if (currentLine && currentLine.who !== 'ich' && ctx.getSettings().autoSpeak) {
        speakTimer = setTimeout(() => { speakTimer = null; ctx.speak(currentLine.de, false); }, 220);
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

    function choose(choice) {
      answered++;
      if (choice.ok) correct++;
      recordAnswer(!!choice.ok);
      beep(choice.ok ? 'ok' : 'bad', ctx.getSettings().beep !== false);
      stream.push({ who: 'ich', de: choice.de, ru: choice.ru, ok: choice.ok });
      const fb = root.querySelector('#dlgFeedback');
      fb.innerHTML = `<div class="feedback ${choice.ok ? 'ok' : 'bad'}">
        <strong>${choice.ok ? '✓ Подходящая реплика' : '✕ Не лучший вариант'}</strong>
        ${choice.why ? `<div class="explain">${esc(choice.why)}</div>` : ''}
        <div style="margin-top:10px"><button class="btn primary sm" id="dlgNext">Продолжить ↵</button></div>
      </div>`;
      root.querySelectorAll('[data-ci], #freeBtn, #freeCheck, #freeInput').forEach((b) => { b.disabled = true; });
      root.querySelector('#dlgNext').addEventListener('click', () => {
        step++;
        if (step < d.lines.length) {
          const npc = d.lines[step];
          if (npc.who !== 'ich') stream.push({ who: npc.who, de: npc.de, ru: npc.ru });
        }
        render();
      });
      root.onkeydown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key === 'Enter') { e.preventDefault(); root.querySelector('#dlgNext')?.click(); }
      };
    }

    function finish() {
      clearSpeakTimer();
      root.onkeydown = null;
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

    // Первая реплика (обычно NPC)
    const first = d.lines[0];
    if (first.who !== 'ich') {
      stream.push({ who: first.who, de: first.de, ru: first.ru });
      step = 1;
    } else {
      step = 0;
    }
    render();
  }

  list();
}
