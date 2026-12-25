import { allEntries, TOPICS, LEVELS } from '../data/index.js';
import { icon } from '../ui/icons.js';
import { getState, getCardState, addCustomCard, deleteCustomCard, enrollCard, getLastSaveError, toggleFavorite, isFavorite } from '../store.js';
import { isAnchored, formatSpan } from '../srs.js';
import { esc, filtersHTML, bindFilters, deHTML, entryCardHTML, bindSpeak, currentEntries } from '../ui/common.js';

export function renderDictionary(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  let limit = 40, showForm = false;

  function statusBadge(id) {
    const s = getCardState(id);
    if (!s) return '<span class="pill">новая</span>';
    if (isAnchored(s)) return '<span class="pill ok">закреплена</span>';
    if (s.due <= Date.now()) return '<span class="pill accent">повторить</span>';
    return `<span class="pill">через ${formatSpan(Math.max(0, s.due - Date.now()))}</span>`;
  }

  // Обновляет только сетку карточек и счётчик — фильтры и форма не перерисовываются.
  function renderResults() {
    const all = currentEntries(ctx);
    const shown = all.slice(0, limit);
    const box = root.querySelector('#resultsMount');
    box.innerHTML = `
      <div class="row" style="margin-bottom:12px"><span class="pill" id="shownCounter">Показано ${shown.length} из ${all.length}</span></div>
      <div class="grid cols2">${shown.map((e) => `<div>
        ${entryCardHTML(e, ctx, { showTopic: true, actions: `<button class="btn sm favorite-btn${isFavorite(e.id) ? ' active' : ''}" data-fav="${esc(e.id)}" aria-pressed="${isFavorite(e.id)}" title="${isFavorite(e.id) ? 'Убрать из избранного' : 'Добавить в избранное'}" aria-label="${isFavorite(e.id) ? 'Убрать из избранного' : 'Добавить в избранное'}">★</button>${statusBadge(e.id)}${e.custom ? `<button class="btn sm danger" data-del="${esc(e.id)}" title="Удалить">✕</button>` : ''}<button class="btn sm" data-add="${esc(e.id)}" title="Отправить в повторение">${icon('plus', 'mini-ico')}</button>` })}
      </div>`).join('')}</div>
      ${all.length > shown.length ? `<div class="center" style="margin-top:20px"><button class="btn" id="moreBtn">Показать ещё 40</button></div>` : ''}`;
    bindSpeak(box, ctx);
    root.querySelector('#headerCounter').textContent = `${allEntries(getState().custom).length} карточек · бытовой + медицинский немецкий. Добавляйте свои слова из практики.`;
    box.querySelector('#moreBtn')?.addEventListener('click', () => { limit += 40; renderResults(); });
    box.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => {
      const favorite = !isFavorite(b.dataset.fav);
      toggleFavorite(b.dataset.fav);
      ctx.toast(getLastSaveError() ? 'Избранное изменено, но браузер не сохранил данные' : favorite ? 'Добавлено в избранное' : 'Убрано из избранного');
      renderResults();
    }));
    box.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
      const res = enrollCard(b.dataset.add);
      if (getLastSaveError()) {
        ctx.toast('Добавлено в сессию, но браузер не сохранил данные');
      } else if (res.status === 'scheduled') {
        ctx.toast('Уже в расписании повторения — интервал сохранён');
      } else if (res.status === 'already_due') {
        ctx.toast('Карточка уже ждёт повторения сейчас');
      } else {
        ctx.toast('Карточка отправлена в повторение');
      }
      renderResults();
    }));
    box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Удалить эту карточку?')) return;
      deleteCustomCard(b.dataset.del);
      ctx.refreshKnownWords?.();
      ctx.refreshKnownWords?.();
      ctx.toast(getLastSaveError() ? 'Удалено, но браузер не сохранил изменение' : 'Карточка удалена');
      renderResults();
    }));
  }

  function drawShell() {
    const form = showForm ? `<div class="card" style="margin-bottom:20px">
      <h2>Добавить свою карточку</h2>
      <p class="small muted">Свои слова учатся наравне со встроенными и сохраняются в вашем прогрессе.</p>
      <form id="addForm" class="grid cols2">
        <div class="field"><label class="small muted">Немецкое слово / фраза *</label><input name="de" required placeholder="der Befund или Ich habe Schmerzen"></div>
        <div class="field"><label class="small muted">Русский перевод *</label><input name="ru" required placeholder="результат обследования"></div>
        <div class="field"><label class="small muted">Артикль (для существительных)</label><select name="article"><option value="">— не существительное —</option><option>der</option><option>die</option><option>das</option></select></div>
        <div class="field"><label class="small muted">Множественное число (без артикля)</label><input name="plural" placeholder="Befunde"></div>
        <div class="field"><label class="small muted">Дорожка</label><select name="track"><option value="klinik">Клиника</option><option value="alltag">Быт</option><option value="basis">Фундамент</option></select></div>
        <div class="field"><label class="small muted">Тема</label><select name="topic">${Object.entries(TOPICS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
        <div class="field"><label class="small muted">Уровень</label><select name="level">${LEVELS.map((l) => `<option value="${l}"${l === 'A1' ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label class="small muted">Подсказка (по-русски)</label><input name="tip" placeholder="Например: не путать с ..."></div>
        <div class="row" style="grid-column:1/-1">
          <button class="btn primary" type="submit">Сохранить карточку</button>
          <button class="btn ghost" type="button" id="cancelForm">Отмена</button>
        </div>
      </form>
    </div>` : '';

    root.innerHTML = `<div class="section">
      <div class="row between">
        <div><h1 class="page-head__title">${icon('book', 'head-ico')}<span>Словарь</span></h1><p class="lead" id="headerCounter"></p></div>
        <button class="btn primary" id="toggleForm">${showForm ? 'Закрыть форму' : '+ Своя карточка'}</button>
      </div>
      <div id="formMount">${form}</div>
      <div id="filterMount"></div>
      <div id="resultsMount"></div>
    </div>`;
    root.querySelector('#filterMount').innerHTML = filtersHTML(ctx);
    bindFilters(root, ctx, renderResults);

    root.querySelector('#toggleForm').addEventListener('click', () => { showForm = !showForm; drawShell(); renderResults(); });
    root.querySelector('#cancelForm')?.addEventListener('click', () => { showForm = false; drawShell(); renderResults(); });
    root.querySelector('#addForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const val = (name) => f.querySelector(`[name="${name}"]`)?.value || '';
      const article = val('article');
      const rawDe = val('de').trim();
      const de = article ? rawDe.replace(/^(der|die|das)\s+/i, '').trim() : rawDe;
      addCustomCard({
        de,
        ru: val('ru'),
        article,
        plural: val('plural'),
        type: article ? 'noun' : (rawDe.includes(' ') ? 'phrase' : 'word'),
        track: val('track'),
        topic: val('topic'),
        level: val('level'),
        tip: val('tip'),
      });
      ctx.refreshKnownWords?.();
      showForm = false;
      ctx.toast(getLastSaveError() ? 'Карточка добавлена, но не сохранилась в браузере' : 'Карточка добавлена');
      drawShell();
      renderResults();
    });
    renderResults();
  }

  drawShell();
}
