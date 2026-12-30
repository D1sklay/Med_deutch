import { allEntries, TOPICS, LEVELS } from '../data/index.js';
import { icon } from '../ui/icons.js';
import { getState, getCardState, addCustomCard, addCustomCards, deleteCustomCard, enrollCard, getLastSaveError, toggleFavorite, isFavorite } from '../store.js';
import { isAnchored, formatSpan } from '../srs.js';
import { esc, filtersHTML, bindFilters, deHTML, entryCardHTML, bindSpeak, currentEntries } from '../ui/common.js';
import { parseWordList, TERM_SEPARATORS, CARD_SEPARATORS } from '../word-import.js';

export function renderDictionary(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  let limit = 40, showForm = false, showImport = false;
  // Вставленный текст и выбранные разделители переживают перерисовку блока
  // (переключение формы своей карточки не должно стирать список).
  const imp = { text: '', term: 'tab', card: 'newline', customTerm: '', customCard: '', topic: 'alltag_kommunikation', level: 'A1', result: '', last: null };
  const cardsWord = (n) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'карточка';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'карточки';
    return 'карточек';
  };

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

  /** Разметка блока «Импортировать данные»: как в макете — вставка, два разделителя, предпросмотр. */
  function importBlockHTML() {
    if (!showImport) return '';
    const termOpt = (value, label) => `<label class="import-sep__opt"><input type="radio" name="termSep" value="${value}"${imp.term === value ? ' checked' : ''}><span>${esc(label)}</span></label>`;
    const cardOpt = (value, label) => `<label class="import-sep__opt"><input type="radio" name="cardSep" value="${value}"${imp.card === value ? ' checked' : ''}><span>${esc(label)}</span></label>`;
    return `<div class="card" id="importBlock" style="margin-bottom:20px">
      <h2>Импортировать данные</h2>
      <p class="small muted">Скопируйте и вставьте свои данные (из Word, Excel, Google Docs и т.п.). В каждой строке — немецкое слово и перевод, а разделители выберите ниже: по умолчанию табуляция между словом и переводом и перевод строки между карточками.</p>
      <textarea id="importData" class="import-text" rows="7" spellcheck="false" placeholder="Слово 1&#9;Определение 1&#10;Слово 2&#9;Определение 2">${esc(imp.text)}</textarea>
      <div class="import-seps">
        <fieldset class="import-sep">
          <legend class="small muted">Между термином и определением</legend>
          ${TERM_SEPARATORS.map((o) => termOpt(o.id, o.label)).join('')}
          <input id="termSepCustom" class="import-sep__input" placeholder="Свой символ" aria-label="Свой разделитель между словом и переводом" value="${esc(imp.customTerm)}">
        </fieldset>
        <fieldset class="import-sep">
          <legend class="small muted">Между карточками</legend>
          ${CARD_SEPARATORS.map((o) => cardOpt(o.id, o.label)).join('')}
          <input id="cardSepCustom" class="import-sep__input" placeholder="Свой символ" aria-label="Свой разделитель между карточками" value="${esc(imp.customCard)}">
        </fieldset>
      </div>
      <div class="grid cols2" style="margin-top:12px">
        <div class="field"><label class="small muted" for="importTopic">Тема для добавленных слов</label><select id="importTopic">${Object.entries(TOPICS).map(([k, v]) => `<option value="${k}"${k === imp.topic ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select></div>
        <div class="field"><label class="small muted" for="importLevel">Уровень</label><select id="importLevel">${LEVELS.map((l) => `<option${l === imp.level ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="row between" style="margin-top:16px;align-items:baseline">
        <strong>Предварительный просмотр</strong><span class="pill" id="importCount">0 карточек</span>
      </div>
      <div class="import-preview" id="importPreview"></div>
      <div class="small muted" id="importSummary" style="margin-top:8px">${esc(imp.result)}</div>
      <div class="row" style="margin-top:14px;flex-wrap:wrap">
        <button class="btn primary" id="importRun" disabled>Импортировать</button>
        <button class="btn" id="importFav" disabled title="Добавить все карточки и сразу пометить их избранными">★ Импортировать в избранное</button>
      </div>
    </div>`;
  }

  /** Разделители и параметры из полей блока (пользователь мог переключить их после вставки). */
  function importOptions() {
    // Ищем по свойству checked, а не по селектору :checked: атрибут остаётся
    // на первом варианте, и переключение могло не считываться.
    const checked = (name, fallback) => {
      const inputs = [...root.querySelectorAll(`input[name="${name}"]`)];
      return (inputs.find((input) => input.checked) || inputs[0])?.value || fallback;
    };
    const termId = checked('termSep', 'tab');
    const cardId = checked('cardSep', 'newline');
    const customTerm = root.querySelector('#termSepCustom')?.value || '';
    const customCard = root.querySelector('#cardSepCustom')?.value || '';
    const termSep = termId === 'custom'
      ? (customTerm || '\t')
      : (TERM_SEPARATORS.find((o) => o.id === termId)?.value || '\t');
    const cardSep = cardId === 'custom'
      ? (customCard || '\n')
      : (CARD_SEPARATORS.find((o) => o.id === cardId)?.value || '\n');
    return {
      termSep, cardSep, termId, cardId, customTerm, customCard,
      topic: root.querySelector('#importTopic')?.value || imp.topic,
      level: root.querySelector('#importLevel')?.value || imp.level,
    };
  }

  /** Пересчитывает предпросмотр; ничего не добавляет в словарь. */
  function updateImport() {
    const box = root.querySelector('#importBlock');
    if (!box) return;
    const textarea = root.querySelector('#importData');
    const opts = importOptions();
    imp.text = textarea.value;
    imp.term = opts.termId;
    imp.card = opts.cardId;
    imp.customTerm = opts.customTerm;
    imp.customCard = opts.customCard;
    imp.topic = opts.topic;
    imp.level = opts.level;
    const parsed = parseWordList(imp.text, { termSep: opts.termSep, cardSep: opts.cardSep });
    // Уже знакомые слова не добавляем повторно: иначе словарь пухнет дублями.
    const known = new Set(allEntries(getState().custom).map((e) => e.de.toLowerCase()));
    const fresh = [];
    const dupes = [];
    for (const row of parsed.rows) {
      const key = row.de.toLowerCase();
      if (known.has(key)) dupes.push(row);
      else { known.add(key); fresh.push(row); }
    }
    imp.last = { fresh, skipped: parsed.skipped, duplicates: parsed.duplicates, dupes, opts };
    root.querySelector('#importCount').textContent = `${fresh.length} ${cardsWord(fresh.length)}`;
    const preview = root.querySelector('#importPreview');
    preview.innerHTML = fresh.length
      ? `<div class="list">${fresh.slice(0, 20).map((row) => `<div class="list-row">
          <div><strong>${esc(row.de)}</strong><div class="small muted">${esc(row.ru)}</div></div>
          <span class="pill">${row.type === 'noun' ? 'существительное' : row.type === 'phrase' ? 'фраза' : 'слово'}</span>
        </div>`).join('')}</div>${fresh.length > 20 ? `<div class="small muted center" style="margin-top:8px">…и ещё ${fresh.length - 20}</div>` : ''}`
      : '<p class="small muted" style="margin:0">Пока нет данных для просмотра.</p>';
    const notes = [];
    if (parsed.skipped.length) {
      const first = parsed.skipped[0];
      notes.push(`пропущено строк: ${parsed.skipped.length} (${first.reason}, строка ${first.line})`);
    }
    if (parsed.duplicates.length) notes.push(`повторов внутри списка: ${parsed.duplicates.length}`);
    if (dupes.length) notes.push(`уже есть в словаре: ${dupes.length}`);
    root.querySelector('#importSummary').textContent = notes.join(' · ');
    const run = root.querySelector('#importRun');
    const fav = root.querySelector('#importFav');
    run.disabled = !fresh.length;
    fav.disabled = !fresh.length;
    run.textContent = `Импортировать${fresh.length ? ` (${fresh.length})` : ''}`;
    fav.textContent = `★ Импортировать в избранное${fresh.length ? ` (${fresh.length})` : ''}`;
  }

  /** Добавляет разобранные карточки; favorite — сразу пометить все избранными. */
  function runImport(favorite) {
    if (!imp.last) updateImport();
    const batch = imp.last;
    if (!batch || !batch.fresh.length) {
      ctx.toast('Нечего импортировать: проверьте разделители и данные');
      return;
    }
    const { added, rejected } = addCustomCards(batch.fresh.map((row) => ({
      de: row.de,
      ru: row.ru,
      article: row.article || '',
      type: row.type,
      track: TOPICS[batch.opts.topic]?.track || 'alltag',
      topic: batch.opts.topic,
      level: batch.opts.level,
    })), { favorite });
    ctx.refreshKnownWords?.();
    const parts = [`Добавлено ${added.length} ${cardsWord(added.length)}`];
    if (favorite && added.length) parts.push('все в избранном');
    if (batch.dupes.length) parts.push(`уже было: ${batch.dupes.length}`);
    if (batch.skipped.length) parts.push(`пропущено: ${batch.skipped.length}`);
    if (rejected.length) parts.push(`не удалось: ${rejected.length}`);
    imp.result = parts.join(' · ');
    ctx.toast(getLastSaveError() ? `${imp.result} · браузер не сохранил данные` : imp.result);
    if (added.length) {
      imp.text = '';
      imp.last = null;
      drawShell();
    } else {
      updateImport();
    }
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
        <div class="row" style="flex-wrap:wrap">
          <button class="btn" id="toggleImport">${showImport ? 'Закрыть импорт' : '⬆ Импорт списка'}</button>
          <button class="btn primary" id="toggleForm">${showForm ? 'Закрыть форму' : '+ Своя карточка'}</button>
        </div>
      </div>
      <div id="formMount">${form}</div>
      ${importBlockHTML()}
      <div id="filterMount"></div>
      <div id="resultsMount"></div>
    </div>`;
    root.querySelector('#filterMount').innerHTML = filtersHTML(ctx);
    bindFilters(root, ctx, renderResults);

    root.querySelector('#toggleForm').addEventListener('click', () => { showForm = !showForm; drawShell(); renderResults(); });
    root.querySelector('#toggleImport').addEventListener('click', () => {
      if (root.querySelector('#importBlock')) imp.text = root.querySelector('#importData').value;
      showImport = !showImport;
      imp.last = null;
      drawShell();
      renderResults();
    });
    if (showImport) {
      updateImport();
      for (const ev of ['input', 'change']) {
        root.querySelector('#importBlock').addEventListener(ev, (e) => {
          // Пересчёт только предпросмотра: текстовое поле не перерисовывается,
          // курсор и выделение остаются на месте.
          if (e.target?.matches('input, textarea, select')) updateImport();
        });
      }
      root.querySelector('#importRun').addEventListener('click', () => runImport(false));
      root.querySelector('#importFav').addEventListener('click', () => runImport(true));
    }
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
