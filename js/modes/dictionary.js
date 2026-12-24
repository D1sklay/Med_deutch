import { allEntries, TOPICS, TRACKS, LEVELS } from '../data/index.js';
import { getState, getCardState, addCustomCard, deleteCustomCard, schedule } from '../store.js';
import { isAnchored } from '../srs.js';
import { esc, filtersHTML, bindFilters, redrawPreservingFilter, deHTML, entryCardHTML, bindSpeak, currentEntries } from '../ui/common.js';

export function renderDictionary(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  let limit = 40, showForm = false;

  function statusBadge(id) {
    const s = getCardState(id);
    if (!s) return '<span class="pill">новая</span>';
    if (isAnchored(s)) return '<span class="pill ok">закреплена</span>';
    if (s.due <= Date.now()) return '<span class="pill accent">повторить</span>';
    return `<span class="pill">через ${Math.max(1, Math.round((s.due - Date.now()) / 86400000))} дн.</span>`;
  }

  function draw() {
    const all = currentEntries(ctx);
    const shown = all.slice(0, limit);
    const form = showForm ? `<div class="card" style="margin-bottom:20px">
      <h2>Добавить свою карточку</h2>
      <p class="small muted">Свои слова учатся наравне со встроенными и сохраняются в вашем прогрессе.</p>
      <form id="addForm" class="grid cols2">
        <div class="field"><label class="small muted">Немецкое слово / фраза *</label><br><input name="de" required placeholder="der Befund или Ich habe Schmerzen" style="width:100%"></div>
        <div class="field"><label class="small muted">Русский перевод *</label><br><input name="ru" required placeholder="результат обследования" style="width:100%"></div>
        <div class="field"><label class="small muted">Артикль (для существительных)</label><br><select name="article" style="width:100%"><option value="">— не существительное —</option><option>der</option><option>die</option><option>das</option></select></div>
        <div class="field"><label class="small muted">Множественное число (без артикля)</label><br><input name="plural" placeholder="Befunde" style="width:100%"></div>
        <div class="field"><label class="small muted">Дорожка</label><br><select name="track" style="width:100%"><option value="klinik">Клиника</option><option value="alltag">Быт</option><option value="basis">Фундамент</option></select></div>
        <div class="field"><label class="small muted">Тема</label><br><select name="topic" style="width:100%">${Object.entries(TOPICS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
        <div class="field"><label class="small muted">Уровень</label><br><select name="level" style="width:100%">${LEVELS.map((l) => `<option value="${l}"${l === 'A1' ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label class="small muted">Подсказка (по-русски)</label><br><input name="tip" placeholder="Например: не путать с ..." style="width:100%"></div>
        <div class="row" style="grid-column:1/-1">
          <button class="btn primary" type="submit">Сохранить карточку</button>
          <button class="btn ghost" type="button" id="cancelForm">Отмена</button>
        </div>
      </form>
    </div>` : '';

    root.innerHTML = `<div class="section">
      <div class="row between">
        <div><h1>📚 Словарь</h1><p class="lead">${all.length} карточек · бытовой + медицинский немецкий. Добавляйте свои слова из практики.</p></div>
        <button class="btn primary" id="toggleForm">${showForm ? 'Закрыть форму' : '+ Своя карточка'}</button>
      </div>
      ${form}
      ${filtersHTML(ctx)}
      <div class="row" style="margin-bottom:12px"><span class="pill">Показано ${shown.length} из ${all.length}</span></div>
      <div class="grid cols2">${shown.map((e) => `<div>
        ${entryCardHTML(e, ctx, { showTopic: true, actions: `${statusBadge(e.id)}${e.custom ? `<button class="btn sm danger" data-del="${esc(e.id)}" title="Удалить">✕</button>` : ''}<button class="btn sm" data-add="${esc(e.id)}" title="Отправить в повторение">+</button>` })}
      </div>`).join('')}</div>
      ${all.length > shown.length ? `<div class="center" style="margin-top:20px"><button class="btn" id="moreBtn">Показать ещё 40</button></div>` : ''}
    </div>`;
    bindSpeak(root, ctx);
    bindFilters(root, ctx, () => redrawPreservingFilter(root, draw));

    root.querySelector('#toggleForm').addEventListener('click', () => { showForm = !showForm; draw(); });
    root.querySelector('#cancelForm')?.addEventListener('click', () => { showForm = false; draw(); });
    root.querySelector('#moreBtn')?.addEventListener('click', () => { limit += 40; draw(); });

    root.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
      schedule(b.dataset.add, 'good');
      ctx.toast('Карточка отправлена в повторение');
      draw();
    }));
    root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      deleteCustomCard(b.dataset.del);
      ctx.toast('Карточка удалена');
      draw();
    }));
    root.querySelector('#addForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target;
      const val = (name) => form.querySelector(`[name="${name}"]`)?.value || '';
      const article = val('article');
      const rawDe = val('de').trim();
      const de = rawDe.replace(new RegExp(`^${article}\\s+`, 'i'), '');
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
      showForm = false;
      ctx.toast('Карточка добавлена');
      draw();
    });
  }
  draw();
}
