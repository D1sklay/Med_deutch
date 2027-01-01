/**
 * Страховка от белого экрана: если рендер режима бросил исключение, показываем
 * понятный экран с ошибкой вместо пустой страницы. Модуль намеренно не тянет
 * зависимости от режимов — он должен работать даже когда сломан сам режим.
 */
import { esc } from './common.js';

export const MODE_TITLES = {
  home: 'Обзор',
  lessons: 'Уроки A0–A2',
  cards: 'Карточки SRS',
  shadow: 'Shadowing',
  dialogues: 'Диалоги',
  grammar: 'Грамматика',
  reading: 'Чтение',
  dictionary: 'Словарь',
  settings: 'Настройки',
  quiz: 'Квиз',
  typing: 'Ввод с клавиатуры',
  sentences: 'Построение фраз',
  dictation: 'Диктант и аудирование',
  build: 'Сборка фразы',
  satzbau: 'Satzbau · преобразования',
  article: 'Тренажёр артиклей',
  plural: 'Множественное число',
  numbers: 'Числа, время и дозы',
  sprint: 'Спринт 60 секунд',
  mistakes: 'Мои ошибки',
  tenses: 'Времена немецкого',
};

export const modeTitle = (mode) => MODE_TITLES[mode] || 'Раздел';

/**
 * Выполняет рендер и возвращает true/false вместо исключения.
 * onError вызывается ровно один раз — им пользуется и лог, и тост.
 */
export function withRenderGuard(render, onError) {
  try {
    render();
    return true;
  } catch (err) {
    try {
      onError?.(err);
    } catch (_) { /* обработчик ошибки сам не должен ронять приложение */ }
    return false;
  }
}

const errText = (err) => {
  if (!err) return 'неизвестная ошибка';
  const msg = typeof err.message === 'string' && err.message.trim() ? err.message : String(err);
  return msg.length > 200 ? `${msg.slice(0, 200)}…` : msg;
};

/**
 * Экран ошибки режима. Кнопка «Попробовать снова» повторяет рендер, «На главную»
 * уводит в безопасный раздел; прогресс к этому моменту уже в localStorage.
 */
export function renderModeError(root, ctx, mode, err) {
  const title = modeTitle(mode);
  root.innerHTML = `<div class="section">
    <div class="card" style="max-width:560px">
      <h2>Раздел «${esc(title)}» не открылся</h2>
      <p class="muted">При отрисовке что-то сломалось. Прогресс не потерян: он сохраняется в браузере после каждого ответа.</p>
      <p class="small muted">Ошибка: <code>${esc(errText(err))}</code></p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" id="retryMode">Попробовать снова</button>
        <button class="btn ghost" id="homeAfterError">На главную</button>
      </div>
      <p class="tiny muted" style="margin-top:12px">Если раздел падает снова, сделайте экспорт прогресса в «Настройках», прежде чем сбрасывать данные.</p>
    </div>
  </div>`;

  root.querySelector('#retryMode')?.addEventListener('click', () => {
    if (typeof ctx?.rerender === 'function') ctx.rerender();
    else window.location.reload();
  });
  root.querySelector('#homeAfterError')?.addEventListener('click', () => {
    if (typeof ctx?.go === 'function') ctx.go('home');
    else window.location.hash = '#home';
  });
}
