import { getActiveSession } from '../store.js';
import { esc } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { enhanceSelects } from '../ui/select.js';
import {
  SATZBAU_FORMS, SATZBAU_MODALS, SATZBAU_VERBS,
  filterCompatibleObjects, getSatzbauVerb,
} from '../data/satzbau.js';
import { makeSatzbauQuestions } from '../satzbau.js';
import { runDrill } from './drill.js';

const optionHTML = (items, selected) => items.map((item) =>
  `<option value="${esc(item.id)}"${item.id === selected ? ' selected' : ''}>${esc(item.label)}</option>`).join('');

/** Лаунчер curated-конструкций; сам раунд использует общий strict build-движок. */
export function renderSatzbauLauncher(root, ctx, mode, cfg) {
  root.onkeydown = null;
  const sessionKey = `drill:${mode}`;
  let verbId = SATZBAU_VERBS[0]?.id || '';
  let objectId = 'mix';
  let form = 'mix';
  let modalId = SATZBAU_MODALS[0]?.id || '';

  const currentQuestions = () => makeSatzbauQuestions({ verbId, objectId, form, modalId });

  const launch = (questions, resume = false) => {
    runDrill(root, ctx, {
      questions,
      mode,
      sessionKey,
      resume,
      title: cfg.title,
      subtitle: cfg.subtitle,
      icon: cfg.icon,
      retryBuildOnce: true,
      scheduleSrs: false,
      backLabel: 'К режиму',
      onBack: render,
      onRestart: () => {
        const next = currentQuestions();
        if (!next.length) { render(); return; }
        launch(next);
      },
    });
  };

  const start = (resume = false) => {
    const questions = resume ? [] : currentQuestions();
    if (!resume && !questions.length) {
      ctx.toast('Для этих фильтров нет совместимых конструкций');
      return;
    }
    launch(questions, resume);
  };

  function render() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    const verb = getSatzbauVerb(verbId) || SATZBAU_VERBS[0];
    if (!verb) return;
    verbId = verb.id;
    const objects = filterCompatibleObjects(verbId);
    if (objectId !== 'mix' && !objects.some((object) => object.id === objectId)) objectId = 'mix';
    const saved = getActiveSession(sessionKey);
    const canResume = saved?.kind === 'drill' && saved.mode === mode;
    const count = currentQuestions().length;
    const formItems = [{ id: 'mix', label: 'Все четыре формы' }, ...SATZBAU_FORMS];
    const objectItems = [
      { id: 'mix', label: 'Все совместимые объекты' },
      ...objects.map((object) => ({ id: object.id, label: `${object.de} · ${object.case} · ${object.ru}` })),
    ];
    const verbItems = SATZBAU_VERBS.map((item) => ({ id: item.id, label: `${item.infinitive} · ${item.ru}` }));
    const modalItems = SATZBAU_MODALS.map((item) => ({ id: item.id, label: `${item.label} · ${item.ru}` }));

    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon(cfg.icon, 'head-ico')}<span>${esc(cfg.title)}</span></h1>
      <p class="lead">${esc(cfg.subtitle)}</p>
      <div class="card">
        <div class="row" style="gap:12px;align-items:end;flex-wrap:wrap">
          <label class="small muted">Форма
            <select id="satzbauForm" class="btn sm">${optionHTML(formItems, form)}</select>
          </label>
          <label class="small muted">Глагол
            <select id="satzbauVerb" class="btn sm">${optionHTML(verbItems, verbId)}</select>
          </label>
          <label class="small muted">Модальный глагол
            <select id="satzbauModal" class="btn sm">${optionHTML(modalItems, modalId)}</select>
          </label>
        </div>
        <label class="small muted" style="display:block;margin-top:12px">Объект
          <select id="satzbauObject" class="btn sm">${optionHTML(objectItems, objectId)}</select>
        </label>
        <div class="small muted" style="margin-top:12px">
          Для «${esc(verb.infinitive)}» доступно ${objects.length} совместимых объектов. Объекты других глаголов не добавляются.
        </div>
        <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">
          ${objects.map((object) => `<span class="pill">${esc(object.de)} · ${esc(object.case)}</span>`).join('')}
        </div>
        <div class="row" style="margin-top:18px;gap:10px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn primary" id="startBtn">${icon('play')} Начать · ${count} упражнений</button>
          ${canResume ? '<button type="button" class="btn sm ghost" id="resumeBtn">Продолжить незавершённый раунд</button>' : ''}
        </div>
      </div>
      <p class="small muted" style="margin-top:12px">Порядок плиток и окончания проверяются строго. Грамматическая подсказка остаётся скрытой, пока вы её не запросите.</p>
    </div>`;
    enhanceSelects(root);

    root.querySelector('#satzbauForm')?.addEventListener('change', (event) => {
      form = event.target.value;
      render();
    });
    root.querySelector('#satzbauVerb')?.addEventListener('change', (event) => {
      verbId = event.target.value;
      objectId = 'mix';
      render();
    });
    root.querySelector('#satzbauObject')?.addEventListener('change', (event) => {
      objectId = event.target.value;
      render();
    });
    root.querySelector('#satzbauModal')?.addEventListener('change', (event) => {
      modalId = event.target.value;
      render();
    });
    root.querySelector('#startBtn')?.addEventListener('click', () => start(false));
    root.querySelector('#resumeBtn')?.addEventListener('click', () => start(true));
  }

  render();
}
