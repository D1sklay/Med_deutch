import { buildQuestions, makeNumberDrill, canAskArticle, canAskPlural } from '../exercises.js';
import { getState, clearMistake, getSettings } from '../store.js';
import { allEntries } from '../data/index.js';
import { esc, filtersHTML, bindFilters, currentEntries, entryWordHTML, speakBtn, bindSpeak } from '../ui/common.js';
import { runDrill } from './drill.js';
import { shuffle } from '../answer.js';
import { icon } from '../ui/icons.js';

export const DRILL_CONFIG = {
  quiz: {
    title: 'Квиз · выбор ответа',
    subtitle: 'Узнавайте слова, артикли и формы. Смешанные форматы закрепляют материал с разных сторон.',
    icon: 'quiz',
  },
  typing: {
    title: 'Ввод с клавиатуры',
    subtitle: 'Печатайте немецкое слово или фразу по-русски. Опечатки и набор ae вместо ä прощаются.',
    icon: 'keyboard',
  },
  build: {
    title: 'Сборка фразы',
    subtitle: 'Соберите предложение из перемешанных слов — так тренируется порядок слов.',
    icon: 'blocks',
  },
  dictation: {
    title: 'Диктант и аудирование',
    subtitle: 'Слушайте немецкую речь и записывайте её. Начните с замедленной скорости.',
    icon: 'headphones',
  },
  article: {
    title: 'Тренажёр артиклей',
    subtitle: 'der / die / das — цвет подскажет род, но попробуйте вспомнить без подсказки.',
    icon: 'palette',
  },
  plural: {
    title: 'Множественное число',
    subtitle: 'Вписывайте форму множественного числа (можно с «die» или без). Сценарий образования всегда под рукой — откройте подсказку, когда нужно.',
    icon: 'repeat',
  },
  numbers: {
    title: 'Числа, время, даты и дозы',
    subtitle: 'Генератор: числа 1–100, время («halb acht»), корректные даты и дозировки вида «1-0-1».',
    icon: 'hash',
  },
  sprint: {
    title: 'Спринт 60 секунд',
    subtitle: 'Быстрый замер скорости и точности. Не влияет на интервалы повторения — только рекорд.',
    icon: 'zap',
  },
  mistakes: {
    title: 'Мои ошибки',
    subtitle: 'Всё, где вы ошиблись, автоматически собирается сюда. Разберите очередь, чтобы убрать из неё слова.',
    icon: 'bandage',
  },
};

export function renderDrillLauncher(root, ctx, mode) {
  root.onkeydown = null;
  ctx.cleanup = null;
  const cfg = DRILL_CONFIG[mode];
  const st = getState();
  const showFilters = !['numbers', 'mistakes'].includes(mode);

  // Панель фильтров монтируется один раз; при смене select перерисовывается
  // только блок запуска (#resultsMount), без потери фокуса и мерцания списков.
  const renderResults = () => {
    ctx.cleanup?.();
    ctx.cleanup = null;
    const entries = currentEntries(ctx);
    const articleEntries = entries.filter(canAskArticle);
    const pluralEntries = entries.filter(canAskPlural);
    const used = mode === 'article' ? articleEntries : mode === 'plural' ? pluralEntries : entries;
    const mistakes = Object.entries(st.mistakes)
      .map(([id, m]) => ({ entry: ctx.getEntry(id), m }))
      .filter((x) => x.entry);

    let extra = '';
    if (mode === 'quiz') {
      extra = `<label class="small muted">Формат вопросов
        <select id="quizFormat" class="btn sm" style="margin-left:6px">
          <option value="mix">Смешанно</option>
          <option value="ru_de">Русский → Немецкий</option>
          <option value="de_ru">Немецкий → Русский</option>
          <option value="article">Артикль der/die/das</option>
          <option value="plural">Множественное число (ввод)</option>
          <option value="listen">Аудирование → перевод</option>
        </select></label>`;
    } else if (mode === 'typing') {
      extra = `<label class="small muted">Направление
        <select id="typeDir" class="btn sm" style="margin-left:6px">
          <option value="ru_de">Русский → Немецкий</option>
          <option value="de_ru">Немецкий → Русский</option>
        </select></label>`;
    } else if (mode === 'numbers') {
      extra = `<label class="small muted">Что тренируем
        <select id="numKind" class="btn sm" style="margin-left:6px">
          <option value="mix">Всё подряд</option>
          <option value="number">Числа 1–100</option>
          <option value="time">Время (Uhr)</option>
          <option value="date">Даты</option>
          <option value="dosage">Дозировки и кратность</option>
        </select></label>`;
    }

    const count = mode === 'sprint' ? 40 : 12;
    const box = root.querySelector('#resultsMount');
    box.innerHTML = mode === 'mistakes'
      ? `<div class="card">
          <div class="row between"><h2>Очередь ошибок: ${mistakes.length}</h2>
            ${mistakes.length ? '<button class="btn danger sm" id="clearMistakes">Очистить всё</button>' : ''}
          </div>
          ${mistakes.length ? `<div class="list" style="margin-top:12px">${mistakes.slice(0, 40).map(({ entry, m }) => `
            <div class="list-row">
              <div style="flex:1"><div class="word-de">${entryWordHTML(entry)}</div>
                <div class="small muted">${esc(entry.ru)} · ошибок: ${m.count}${m.modes?.length ? ` · режимы: ${esc(m.modes.join(', '))}` : ''}</div></div>
              ${speakBtn(entry.de, ctx)}
              <button class="btn sm ghost" data-clear-id="${esc(entry.id)}" title="Убрать из очереди">✓</button>
            </div>`).join('')}</div>` : '<p class="muted">Пока ошибок нет. Ошибки из квиза, ввода, диктанта и карточек появятся здесь автоматически.</p>'}
          ${mistakes.length ? `<button class="btn primary" id="startBtn" style="margin-top:16px">Разобрать ошибки (${Math.min(mistakes.length, 20)})</button>` : ''}
        </div>`
      : `<div class="card">
          <div class="row" style="margin-bottom:12px">${extra}
            <span class="pill">${used.length} слов в выборке</span>
          </div>
          <div class="row">
            <button class="btn primary" id="startBtn" ${used.length || mode === 'numbers' ? '' : 'disabled'}>${icon('play')} Начать</button>
            <span class="small muted">${mode === 'sprint' ? '60 секунд · ' + esc(st.stats.sprintBest ? `рекорд: ${st.stats.sprintBest}` : 'рекорд ещё не установлен') : `${count} упражнений за раунд`}</span>
          </div>
        </div>`;
    bindSpeak(box, ctx);

    box.querySelector('#startBtn')?.addEventListener('click', () => {
      if (mode === 'numbers') {
        const kind = box.querySelector('#numKind')?.value || 'mix';
        const kinds = kind === 'mix' ? ['number', 'time', 'date', 'dosage'] : [kind];
        const run = () => {
          const qs = Array.from({ length: 16 }, (_, i) => makeNumberDrill(kinds[i % kinds.length]));
          runDrill(root, ctx, { questions: qs, mode, title: cfg.title, subtitle: cfg.subtitle, icon: cfg.icon, onBack: renderResults, onRestart: run });
        };
        run();
        return;
      }
      if (mode === 'mistakes') {
        const list = mistakes.slice(0, 20).map((x) => x.entry);
        const run = () => {
          const qs = buildQuestions('quiz', list, list.length, { pool: allEntries(getState().custom) });
          runDrill(root, ctx, { questions: qs, mode, title: 'Разбор ошибок', scheduleSrs: true, icon: 'bandage', onBack: renderResults, onRestart: run });
        };
        run();
        return;
      }
      const buildRoundQs = () => {
        let qs = [];
        if (mode === 'quiz') {
          const f = box.querySelector('#quizFormat')?.value || 'mix';
          const formats = f === 'mix' ? undefined : [f];
          qs = buildQuestions('quiz', used, Math.min(count, used.length), { formats });
          if (f === 'listen') qs.forEach((q) => { q.speak = q.entry?.de; });
        } else if (mode === 'typing') {
          const dir = box.querySelector('#typeDir')?.value || 'ru_de';
          qs = buildQuestions('typing', used, Math.min(count, used.length), { showHints: getSettings().showHints, direction: dir });
        } else {
          qs = buildQuestions(mode, used, Math.min(count, used.length), {});
        }
        return qs;
      };
      const initialQs = buildRoundQs();
      if (!initialQs.length) {
        ctx.toast(mode === 'build'
          ? 'Для сборки фраз нужны карточки из 3+ слов — расширьте фильтры (например, уровень A1–A2)'
          : 'Выберите больше слов в фильтрах');
        return;
      }
      const run = (firstQs) => {
        runDrill(root, ctx, {
          questions: firstQs || buildRoundQs(),
          mode,
          title: cfg.title,
          subtitle: cfg.subtitle,
          icon: cfg.icon,
          scheduleSrs: mode === 'quiz' || mode === 'typing' || mode === 'dictation',
          timed: mode === 'sprint',
          seconds: 60,
          backLabel: 'К режиму',
          onBack: renderResults,
          onRestart: () => {
            const nextQs = buildRoundQs();
            if (!nextQs.length) { renderResults(); return; }
            run(nextQs);
          },
        });
      };
      run(initialQs);
    });

    box.querySelector('#clearMistakes')?.addEventListener('click', () => {
      if (!confirm('Очистить всю очередь ошибок? Это действие нельзя отменить.')) return;
      Object.keys(st.mistakes).forEach((id) => clearMistake(id));
      ctx.toast('Очередь ошибок очищена');
      renderResults();
    });
    box.querySelectorAll('[data-clear-id]').forEach((b) => b.addEventListener('click', () => {
      clearMistake(b.dataset.clearId);
      renderResults();
    }));
  };

  root.innerHTML = `<div class="section">
    <h1 class="page-head__title">${icon(cfg.icon, 'head-ico')}<span>${esc(cfg.title)}</span></h1>
    <p class="lead">${esc(cfg.subtitle)}</p>
    <div id="filterMount"></div>
    <div id="resultsMount"></div>
  </div>`;
  if (showFilters) {
    root.querySelector('#filterMount').innerHTML = filtersHTML(ctx);
    bindFilters(root, ctx, renderResults);
  }
  renderResults();
}

