import { TOPICS, TRACKS, LEVELS, filterEntries, allEntries } from '../data/index.js';
import { getState, isFavorite, toggleFavorite, getLastSaveError } from '../store.js';
import { icon } from './icons.js';
import { closeAllDropdowns, syncSelectEl } from './select.js';
import { answerTextHTML, verbFormsButtonHTML } from '../verb-forms.js';

export { answerTextHTML, verbFormsButtonHTML };

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function articleHTML(article) {
  if (!article) return '';
  const cls = article === 'der' ? 'der' : article === 'die' ? 'die' : 'das';
  return `<span class="art ${cls}">${esc(article)}</span>`;
}

export function deHTML(entry, large = false) {
  if (entry.article && entry.stem) {
    return `${articleHTML(entry.article)}${esc(entry.stem)}`;
  }
  return esc(entry.de);
}

/** Немецкое слово или фраза в ответе со значками форм неправильных глаголов. */
export function entryWordHTML(entry) {
  if (!entry) return '';
  if (entry.article && entry.stem) return deHTML(entry);
  return answerTextHTML(entry.de);
}

export function speakBtn(text, ctx, { slow = false, title = 'Прослушать произношение', label = '' } = {}) {
  return `<button type="button" class="icon-btn sm speak-trigger" data-speak="${esc(text)}" data-slow="${slow ? '1' : '0'}" title="${esc(title)}" aria-label="${esc(title)}">${label || icon('volume')}</button>`;
}

export function bindSpeak(root, ctx) {
  root.querySelectorAll('[data-speak]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      ctx.speak(btn.dataset.speak, btn.dataset.slow === '1');
    });
  });
}

/** Делает кликабельный элемент доступным с клавиатуры (Enter / Space). */
export function bindClickable(el, fn) {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
  if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  el.addEventListener('click', fn);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      fn(e);
    }
  });
}

/**
 * Кнопка-звёздочка для избранного. Нужна в разных местах — в словаре, на
 * карточке повторения, в упражнениях и на шаге урока, — поэтому разметка
 * живёт здесь, а обработчик подключает bindFavorites().
 */
export function favoriteBtnHTML(id, { label = '' } = {}) {
  if (!id) return '';
  const on = isFavorite(id);
  const text = on ? 'Убрать из избранного' : 'Добавить в избранное';
  const suffix = label ? ` · ${label}` : '';
  return `<button class="btn sm favorite-btn${on ? ' active' : ''}" data-fav="${esc(id)}" aria-pressed="${on}" title="${text}${suffix}" aria-label="${text}${suffix}">★</button>`;
}

/**
 * Включает звёздочки внутри root. Состояние обновляем у всех кнопок с тем же
 * id: на экране их может быть несколько (подсказка перед вопросом и шапка).
 * Клик не должен всплывать к родителям — карточка повторения по клику
 * переворачивается, и звёздочка не должна её переворачивать.
 */
export function bindFavorites(root, ctx) {
  root.querySelectorAll('[data-fav]').forEach((btn) => {
    if (btn.dataset.favBound === '1') return;
    btn.dataset.favBound = '1';
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = btn.dataset.fav;
      if (!id) return;
      toggleFavorite(id);
      const on = isFavorite(id);
      const text = on ? 'Убрать из избранного' : 'Добавить в избранное';
      root.querySelectorAll('[data-fav]').forEach((other) => {
        if (other.dataset.fav !== id) return;
        other.classList.toggle('active', on);
        other.setAttribute('aria-pressed', String(on));
        other.setAttribute('title', text);
        other.setAttribute('aria-label', text);
      });
      const failed = getLastSaveError();
      ctx?.toast?.(failed
        ? 'Избранное изменено, но браузер не сохранил данные'
        : on ? 'Добавлено в избранное' : 'Убрано из избранного');
    });
  });
}

export function entryCardHTML(entry, ctx, { showTopic = true, actions = '', favorite = false } = {}) {
  const plural = entry.plural && entry.plural !== '-'
    ? `<div class="small muted">мн.: <span class="gender-die">die ${esc(entry.plural)}</span></div>` : '';
  const ex = entry.ex
    ? `<div class="example"><div class="de">${answerTextHTML(entry.ex.de)} ${speakBtn(entry.ex.de, ctx)}</div><div class="ru">${esc(entry.ex.ru)}</div></div>` : '';
  const tip = entry.tip ? `<div class="tip">${icon('lightbulb', 'tip-ico')} ${answerTextHTML(entry.tip)}</div>` : '';
  return `<div class="card">
    <div class="row between">
      <div>
        <div class="word-de">${entryWordHTML(entry)}</div>
        <div class="word-ru">${esc(entry.ru)}</div>
        ${plural}
      </div>
      <div class="row">${favorite ? favoriteBtnHTML(entry.id) : ''}${speakBtn(entry.de, ctx)}${actions}</div>
    </div>
    ${ex}${tip}
    ${showTopic ? `<div class="row tiny muted" style="margin-top:12px"><span class="pill">${esc(TOPICS[entry.topic]?.label || entry.topic)}</span><span class="pill">${esc(entry.level)}</span>${entry.custom ? '<span class="pill accent">моё</span>' : ''}</div>` : ''}
  </div>`;
}

function selectedTopics(topic) {
  if (!topic || topic === 'all') return [];
  return String(topic).split(',').filter((k) => TOPICS[k]);
}

function topicTriggerLabel(topic) {
  const sel = selectedTopics(topic);
  if (!sel.length) return 'Все темы';
  if (sel.length === 1) return TOPICS[sel[0]]?.label || sel[0];
  return `Темы: ${sel.length}`;
}

function topicChecksHTML(filter) {
  const selected = new Set(selectedTopics(filter.topic));
  const list = Object.entries(TOPICS).filter(([, t]) => filter.track === 'all' || t.track === filter.track);
  return `<button type="button" class="dropdown-opt${selected.size === 0 ? ' selected' : ''}" data-topic-all>Все темы</button>
    <div class="dropdown-sep"></div>
    ${list.map(([k, v]) => `<label class="dropdown-check"><input type="checkbox" value="${esc(k)}"${selected.has(k) ? ' checked' : ''}><span>${esc(v.label)}</span></label>`).join('')}`;
}

export function refreshTopicWidget(root, ctx) {
  const menu = root.querySelector('#topicMenu');
  if (!menu) return;
  menu.innerHTML = topicChecksHTML(ctx.filter);
  const trigger = root.querySelector('#topicTrigger');
  if (trigger) trigger.textContent = topicTriggerLabel(ctx.filter.topic);
  const hidden = root.querySelector('[data-filter="topic"]');
  if (hidden) hidden.value = ctx.filter.topic || 'all';
}

export function filtersHTML(ctx, { showLevel = true, showTopic = true, showQuery = true } = {}) {
  const f = ctx.filter;
  return `<div class="filters" id="filters">
    <select data-filter="track" aria-label="Дорожка">
      <option value="all"${f.track === 'all' ? ' selected' : ''}>Все дорожки</option>
      ${Object.entries(TRACKS).map(([k, v]) => `<option value="${esc(k)}"${f.track === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}
    </select>
    ${showLevel ? `<select data-filter="level" aria-label="Уровень">
      <option value="all"${f.level === 'all' ? ' selected' : ''}>Все уровни</option>
      ${LEVELS.map((l) => `<option value="${l}"${f.level === l ? ' selected' : ''}>${l}</option>`).join('')}
    </select>` : ''}
    ${showTopic ? `<div class="dropdown dropdown--multi" id="topicDropdown">
      <button type="button" class="dropdown-trigger" id="topicTrigger" aria-label="Темы" aria-haspopup="true" aria-expanded="false">${esc(topicTriggerLabel(f.topic))}</button>
      <div class="dropdown-menu" id="topicMenu" hidden>${topicChecksHTML(f)}</div>
      <input type="hidden" data-filter="topic" value="${esc(f.topic || 'all')}">
    </div>` : ''}
    ${showQuery ? `<input data-filter="query" type="search" aria-label="Поиск" placeholder="Поиск по русскому или немецкому…" value="${esc(f.query || '')}">` : ''}
    <label class="fav-toggle" title="Показывать только избранные слова">
      <input type="checkbox" role="switch" data-filter="favorite" aria-label="Только избранное"${f.favorite === 'favorites' ? ' checked' : ''}>
      <span class="fav-toggle__track" aria-hidden="true"></span>
      <span class="fav-toggle__label">★ Только избранное</span>
    </label>
    <button class="btn sm ghost" data-filter-reset>Сбросить</button>
  </div>`;
}

let activeFiltersCleanup = null;

export function cleanupFilters() {
  if (activeFiltersCleanup) {
    activeFiltersCleanup();
    activeFiltersCleanup = null;
  }
}

function setFilterSelectValue(select, value) {
  if (!select) return;
  const options = [...select.options];
  try { select.value = value; } catch (_) { /* linkedom и некоторые старые браузеры */ }
  if (select.value !== value) {
    options.forEach((option) => { option.removeAttribute('selected'); option.selected = false; });
    const chosen = options.find((option) => option.value === value);
    if (chosen) { chosen.setAttribute('selected', ''); chosen.selected = true; }
  }
  syncSelectEl(select);
}

export function bindFilters(root, ctx, onChange) {
  cleanupFilters();
  const f = root.querySelector('#filters');
  if (!f) return;

  const closeTopicMenu = () => {
    const tm = f.querySelector('#topicMenu');
    if (tm) tm.hidden = true;
    f.querySelector('#topicTrigger')?.setAttribute('aria-expanded', 'false');
  };
  const closeMenus = () => { closeAllDropdowns(); closeTopicMenu(); };

  const onDropdownOpen = () => closeTopicMenu();
  const onDocClick = (e) => {
    if (!e.target.closest?.('#topicDropdown')) closeMenus();
  };
  document.addEventListener('dk:dropdown-open', onDropdownOpen);
  document.addEventListener('click', onDocClick);
  activeFiltersCleanup = () => {
    document.removeEventListener('dk:dropdown-open', onDropdownOpen);
    document.removeEventListener('click', onDocClick);
    closeMenus();
  };

  const applyFilterPatch = (patch) => {
    if (ctx.setFilter) ctx.setFilter(patch);
    else Object.assign(ctx.filter, patch);
  };

  f.querySelectorAll('[data-filter]').forEach((inp) => {
    const ev = inp.tagName === 'INPUT' ? 'input' : 'change';
    inp.addEventListener(ev, () => {
      const key = inp.dataset.filter;
      // Переключатель «Только избранное» обрабатывается ниже по событию
      // change: у checkbox своё value («on»), фильтру нужен флаг checked.
      if (key === 'favorite') return;
      const patch = { [key]: inp.value };
      if (key === 'track') patch.topic = 'all';
      applyFilterPatch(patch);
      if (key === 'track') refreshTopicWidget(root, ctx);
      onChange?.();
    });
  });

  const favToggle = f.querySelector('[data-filter="favorite"]');
  favToggle?.addEventListener('change', () => {
    applyFilterPatch({ favorite: favToggle.checked ? 'favorites' : 'all' });
    onChange?.();
  });

  // Мультивыбор тем словаря
  const trigger = f.querySelector('#topicTrigger');
  const menu = f.querySelector('#topicMenu');
  const hidden = f.querySelector('[data-filter="topic"]');
  if (trigger && menu && hidden) {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = !menu.hidden;
      closeMenus();
      if (wasOpen) return;
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      const r = menu.getBoundingClientRect?.();
      if (r && r.right > (window.innerWidth || 3840) - 8) {
        menu.style.left = 'auto'; menu.style.right = '0';
      }
    });
    menu.addEventListener('click', (e) => {
      const all = e.target.closest('[data-topic-all]');
      if (!all) return;
      e.preventDefault();
      menu.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = false; });
      hidden.value = 'all';
      trigger.textContent = 'Все темы';
      menu.querySelectorAll('.dropdown-opt').forEach((o) => o.classList.toggle('selected', o === all));
      hidden.dispatchEvent(new (window.Event || globalThis.Event)('input', { bubbles: true }));
      closeMenus();
    });
    menu.addEventListener('change', (e) => {
      if (!e.target.matches('input[type="checkbox"]')) return;
      const picked = [...menu.querySelectorAll('input[type="checkbox"]')].filter((c) => c.checked).map((c) => c.value);
      hidden.value = picked.length ? picked.join(',') : 'all';
      trigger.textContent = topicTriggerLabel(hidden.value);
      menu.querySelector('[data-topic-all]')?.classList.toggle('selected', picked.length === 0);
      hidden.dispatchEvent(new (window.Event || globalThis.Event)('input', { bubbles: true }));
      // Меню остаётся открытым: можно отметить сразу несколько тем.
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeMenus(); trigger.focus?.(); }
    });
    trigger.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && menu.hidden) {
        e.preventDefault();
        trigger.click();
        menu.querySelector('.dropdown-opt, input[type="checkbox"]')?.focus?.();
      }
    });
  }

  const reset = f.querySelector('[data-filter-reset]');
  reset?.addEventListener('click', () => {
    closeMenus();
    if (ctx.resetFilter) ctx.resetFilter();
    else ctx.filter = { track: 'all', level: 'all', topic: 'all', query: '', favorite: 'all' };
    const trackSel = f.querySelector('[data-filter="track"]');
    const levelSel = f.querySelector('[data-filter="level"]');
    const queryInp = f.querySelector('[data-filter="query"]');
    if (favToggle) favToggle.checked = false;
    setFilterSelectValue(trackSel, 'all');
    setFilterSelectValue(levelSel, 'all');
    if (queryInp) queryInp.value = '';
    refreshTopicWidget(root, ctx);
    onChange?.();
  });
}

export function currentEntries(ctx) {
  const state = getState();
  return filterEntries(allEntries(state.custom), {
    ...ctx.filter,
    favorites: state.favorites,
  });
}

export function progressBar(pct, label = '') {
  const w = Math.max(0, Math.min(100, Math.round(pct)));
  // role=progressbar: полоса — это не декор, скринридер должен знать процент.
  return `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${w}" aria-label="${esc(label || 'Прогресс')}" title="${esc(label)}"><span aria-hidden="true" style="width:${w}%"></span></div>`;
}

export function emptyState(title, hint = '') {
  return `<div class="card center empty-state">
    <div class="empty-ico">${icon('search')}</div>
    <h3>${esc(title)}</h3>
    <p class="muted small">${esc(hint)}</p>
  </div>`;
}

export function formatDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Перерисовка с сохранением фокуса и позиции курсора в поле фильтра */
export function redrawPreservingFilter(root, draw) {
  const active = document.activeElement;
  const key = active?.dataset?.filter;
  const start = active?.selectionStart ?? null;
  const end = active?.selectionEnd ?? null;
  draw();
  if (key) {
    const el = root.querySelector(`[data-filter="${key}"]`);
    if (el) {
      el.focus?.();
      if (start !== null && el.setSelectionRange) {
        try { el.setSelectionRange(start, end); } catch (_) { /* select не поддерживает */ }
      }
    }
  }
}
