/**
 * Собственные выпадающие списки с одной стрелкой в цветах темы и без системной синей подсветки.
 * Нативный <select> остаётся в DOM (скрыт), поэтому формы, фильтры и существующие
 * обработчики change продолжают работать без переписывания экранов.
 */
import { esc } from './common.js';

const OPEN = [];

export function closeAllDropdowns(except = null) {
  for (let i = OPEN.length - 1; i >= 0; i--) {
    const d = OPEN[i];
    if (!d.trigger.isConnected) {
      OPEN.splice(i, 1);
      continue;
    }
    if (d === except) continue;
    d.menu.hidden = true;
    d.trigger.setAttribute('aria-expanded', 'false');
    OPEN.splice(i, 1);
  }
}

export function cleanupSelects() {
  while (OPEN.length) {
    const d = OPEN.pop();
    if (!d.trigger.isConnected) continue;
    d.menu.hidden = true;
    d.trigger.setAttribute('aria-expanded', 'false');
  }
}

export function syncSelectEl(select) {
  const wrap = select?.closest?.('.dropdown');
  if (!wrap) return;
  const trigger = wrap.querySelector('.dropdown-trigger');
  const menu = wrap.querySelector('.dropdown-menu');
  if (trigger) trigger.disabled = !!select.disabled;
  if (menu) {
    const cur = [...select.options].find((o) => o.selected) || select.options[0];
    if (trigger) trigger.textContent = cur ? cur.textContent : '';
    menu.querySelectorAll('.dropdown-opt').forEach((b) => {
      const on = b.dataset.val === (cur ? cur.value : '');
      b.classList.toggle('selected', on);
      b.setAttribute('aria-selected', String(on));
    });
  }
}

/** Пересобирает пункты собственного списка после динамического обновления select.options. */
export function refreshSelectEl(select) {
  const wrap = select?.closest?.('.dropdown');
  if (!wrap) return;
  const menu = wrap.querySelector('.dropdown-menu');
  if (!menu) return;
  const opts = [...select.options];
  menu.innerHTML = opts.map((o) => `<button type="button" tabindex="-1" class="dropdown-opt${o.selected || o.value === select.value ? ' selected' : ''}"
    role="option" aria-selected="${o.selected || o.value === select.value}" data-val="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
  syncSelectEl(select);
}

function setValue(select, value) {
  const opts = [...select.options];
  let ok = false;
  try { select.value = value; ok = select.value === value; } catch (_) {}
  if (!ok) {
    opts.forEach((o) => { o.removeAttribute('selected'); o.selected = false; });
    const chosen = opts.find((o) => o.value === value);
    if (chosen) { chosen.setAttribute('selected', ''); chosen.selected = true; }
  }
  select.dispatchEvent(new (window.Event || globalThis.Event)('change', { bubbles: true }));
}

function enhance(select) {
  select.dataset.dropdownReady = '1';
  const inline = select.classList.contains('btn');
  const wrap = document.createElement('div');
  wrap.className = 'dropdown';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dropdown-trigger' + (inline ? ' btn' : '');
  trigger.disabled = !!select.disabled;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const ariaLabel = select.getAttribute('aria-label')
    || select.closest('label')?.childNodes?.[0]?.textContent?.trim()
    || '';
  if (ariaLabel) trigger.setAttribute('aria-label', ariaLabel);
  const menu = document.createElement('div');
  menu.className = 'dropdown-menu';
  menu.setAttribute('role', 'listbox');
  if (ariaLabel) menu.setAttribute('aria-label', ariaLabel);
  menu.hidden = true;

  const renderMenu = () => {
    const opts = [...select.options];
    menu.innerHTML = opts.map((o) => `<button type="button" tabindex="-1" class="dropdown-opt${o.selected || o.value === select.value ? ' selected' : ''}"
      role="option" aria-selected="${o.selected || o.value === select.value}" data-val="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
    syncLabel();
  };
  const syncLabel = () => {
    const cur = [...select.options].find((o) => o.selected) || select.options[0];
    trigger.textContent = cur ? cur.textContent : '';
    trigger.disabled = !!select.disabled;
    menu.querySelectorAll('.dropdown-opt').forEach((b) => {
      const on = b.dataset.val === (cur ? cur.value : '');
      b.classList.toggle('selected', on);
      b.setAttribute('aria-selected', String(on));
    });
  };

  select.parentNode.insertBefore(wrap, select);
  wrap.appendChild(trigger);
  wrap.appendChild(menu);
  wrap.appendChild(select);
  select.classList.add('dropdown-native');
  renderMenu();

  const api = { wrap, trigger, menu, sync: syncLabel };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (trigger.disabled) return;
    const wasOpen = !menu.hidden;
    closeAllDropdowns();
    if (wasOpen) return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    OPEN.push(api);
    document.dispatchEvent(new (window.Event || globalThis.Event)('dk:dropdown-open'));
    // Сбрасываем прошлую правую привязку, иначе меню остаётся у правого края
    // даже там, где влезает по обычному левому.
    menu.style.left = '';
    menu.style.right = '';
    const r = menu.getBoundingClientRect?.();
    if (r && r.right > (window.innerWidth || 3840) - 8) {
      menu.style.left = 'auto';
      menu.style.right = '0';
    }
  });

  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.dropdown-opt');
    if (!opt) return;
    e.stopPropagation();
    setValue(select, opt.dataset.val);
    syncLabel();
    closeAllDropdowns();
    trigger.focus?.();
  });

  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('.dropdown-opt')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus?.(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, i - 1)]?.focus?.(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeAllDropdowns(); trigger.focus?.(); }
  });

  wrap.addEventListener('focusout', (e) => {
    if (!menu.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) {
      closeAllDropdowns();
    }
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      if (menu.hidden) {
        e.preventDefault();
        trigger.click();
        if (e.key === 'ArrowDown') menu.querySelector('.dropdown-opt')?.focus?.();
      }
    }
  });

  select.addEventListener('change', syncLabel);
}

export function enhanceSelects(root = document) {
  if (!root?.querySelectorAll) return;
  for (const select of root.querySelectorAll('select:not([data-dropdown-ready]):not([data-filter="topic"])')) {
    enhance(select);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('.dropdown')) closeAllDropdowns();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllDropdowns();
  });
}
