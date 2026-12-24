import { TOPICS, TRACKS, LEVELS, filterEntries, allEntries } from '../data/index.js';
import { getState } from '../store.js';
import { icon } from './icons.js';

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

export function speakBtn(text, ctx, { slow = false, title = 'Прослушать произношение', label = '' } = {}) {
  return `<button class="icon-btn sm speak-trigger" data-speak="${esc(text)}" data-slow="${slow ? '1' : '0'}" title="${title}" aria-label="${title}">${label || icon('volume')}</button>`;
}

export function bindSpeak(root, ctx) {
  root.querySelectorAll('[data-speak]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      ctx.speak(btn.dataset.speak, btn.dataset.slow === '1');
    });
  });
}

export function entryCardHTML(entry, ctx, { showTopic = true, actions = '' } = {}) {
  const plural = entry.plural && entry.plural !== '-'
    ? `<div class="small muted">мн.: <span class="gender-die">die ${esc(entry.plural)}</span></div>` : '';
  const ex = entry.ex
    ? `<div class="example"><div class="de">${esc(entry.ex.de)} ${speakBtn(entry.ex.de, ctx)}</div><div class="ru">${esc(entry.ex.ru)}</div></div>` : '';
  const tip = entry.tip ? `<div class="tip">${icon('lightbulb', 'tip-ico')} ${esc(entry.tip)}</div>` : '';
  return `<div class="card">
    <div class="row between">
      <div>
        <div class="word-de">${deHTML(entry)}</div>
        <div class="word-ru">${esc(entry.ru)}</div>
        ${plural}
      </div>
      <div class="row">${speakBtn(entry.de, ctx)}${actions}</div>
    </div>
    ${ex}${tip}
    ${showTopic ? `<div class="row tiny muted" style="margin-top:12px"><span class="pill">${esc(TOPICS[entry.topic]?.label || entry.topic)}</span><span class="pill">${esc(entry.level)}</span>${entry.custom ? '<span class="pill accent">моё</span>' : ''}</div>` : ''}
  </div>`;
}

export function filtersHTML(ctx, { showLevel = true, showTopic = true, showQuery = true } = {}) {
  const f = ctx.filter;
  const topics = Object.entries(TOPICS)
    .filter(([, t]) => f.track === 'all' || t.track === f.track);
  return `<div class="filters" id="filters">
    <select data-filter="track" aria-label="Дорожка">
      <option value="all"${f.track === 'all' ? ' selected' : ''}>Все дорожки</option>
      ${Object.entries(TRACKS).map(([k, v]) => `<option value="${k}"${f.track === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}
    </select>
    ${showLevel ? `<select data-filter="level" aria-label="Уровень">
      <option value="all"${f.level === 'all' ? ' selected' : ''}>Все уровни</option>
      ${LEVELS.map((l) => `<option value="${l}"${f.level === l ? ' selected' : ''}>${l}</option>`).join('')}
    </select>` : ''}
    ${showTopic ? `<select data-filter="topic" aria-label="Тема">
      <option value="all"${f.topic === 'all' ? ' selected' : ''}>Все темы</option>
      ${topics.map(([k, v]) => `<option value="${k}"${f.topic === k ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}
    </select>` : ''}
    ${showQuery ? `<input data-filter="query" type="search" placeholder="Поиск по русскому или немецкому…" value="${esc(f.query || '')}">` : ''}
    <button class="btn sm ghost" data-filter-reset>Сбросить</button>
  </div>`;
}

export function bindFilters(root, ctx, onChange) {
  const f = root.querySelector('#filters');
  if (!f) return;
  f.querySelectorAll('[data-filter]').forEach((inp) => {
    const ev = inp.tagName === 'INPUT' ? 'input' : 'change';
    inp.addEventListener(ev, () => {
      ctx.filter[inp.dataset.filter] = inp.value;
      if (inp.dataset.filter === 'track') {
        ctx.filter.topic = 'all';
        const ts = f.querySelector('[data-filter="topic"]');
        if (ts) {
          ts.innerHTML = `<option value="all">Все темы</option>` + Object.entries(TOPICS)
            .filter(([, t]) => ctx.filter.track === 'all' || t.track === ctx.filter.track)
            .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
          ts.value = 'all';
        }
      }
      onChange?.();
    });
  });
  const reset = f.querySelector('[data-filter-reset]');
  reset?.addEventListener('click', () => {
    ctx.filter = { track: 'all', level: 'all', topic: 'all', query: '' };
    onChange?.();
  });
}

export function currentEntries(ctx) {
  return filterEntries(allEntries(getState().custom), ctx.filter);
}

export function progressBar(pct, label = '') {
  const w = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="progress" title="${esc(label)}"><span style="width:${w}%"></span></div>`;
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
