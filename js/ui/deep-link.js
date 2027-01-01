/**
 * Deep links: адрес вида `#lessons/l07`, `#dialogues/d03` или `#reading/t01`
 * открывает конкретный урок/диалог/текст, а не только раздел. Ссылку можно
 * отдать коллеге или сохранить в закладках — прогресс при этом остаётся в
 * браузере получателя.
 */
export const DEEP_LINK_MODES = new Set(['lessons', 'dialogues', 'reading']);

const SAFE_ID = /^[a-z0-9_-]{1,40}$/i;

/** Возвращает id из хэша, только если он безопасен и относится к «плиточному» режиму. */
export function parseDeepId(hash, mode) {
  if (!DEEP_LINK_MODES.has(mode)) return '';
  const raw = String(hash || '').replace(/^#/, '');
  const [, id = ''] = raw.split('/');
  return SAFE_ID.test(id) ? id : '';
}

export function deepLinkURL(mode, id) {
  const base = typeof location !== 'undefined'
    ? `${location.origin}${location.pathname}`
    : '';
  return `${base}#${mode}/${id}`;
}

const legacyCopy = (url) => {
  try {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select?.();
    const ok = document.execCommand?.('copy');
    ta.remove();
    return Boolean(ok);
  } catch (_) {
    return false;
  }
};

/**
 * Копирует ссылку в буфер обмена, а если браузер не даёт — показывает адрес
 * тостом, чтобы его можно было скопировать вручную.
 */
export async function copyDeepLink(ctx, mode, id) {
  const url = deepLinkURL(mode, id);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      ctx?.toast?.('Ссылка скопирована');
      return url;
    }
  } catch (_) { /* нет разрешения — пробуем старый способ */ }
  if (legacyCopy(url)) {
    ctx?.toast?.('Ссылка скопирована');
    return url;
  }
  ctx?.toast?.(`Ссылка: ${url}`);
  return url;
}

/**
 * Приводит адресную строку к `#mode[/id]` без перерисовки раздела.
 * Возвращает true, если адрес уже такой (или изменить его не удалось).
 */
export function syncHash(mode, id) {
  const target = id ? `#${mode}/${id}` : `#${mode}`;
  try {
    if (typeof history !== 'undefined' && history.replaceState && typeof location !== 'undefined') {
      if (location.hash !== target) history.replaceState(null, '', target);
      return true;
    }
  } catch (_) { /* ignore */ }
  return false;
}

export const deepLinkButtonHTML = (label = 'Ссылка') =>
  `<button class="btn sm ghost" data-deep-link="${label}">${label}</button>`;

/**
 * Вешает копирование на кнопки `data-deep-link`. Адресная строка обновляется
 * через history.replaceState: ссылка становится видимой и делибельной, но
 * раздел не перерисовывается (иначе урок начался бы заново).
 */
export function bindDeepLinkButtons(root, ctx, mode, id) {
  root.querySelectorAll('[data-deep-link]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = `#${mode}/${id}`;
      let updated = false;
      try {
        if (typeof history !== 'undefined' && history.replaceState) {
          history.replaceState(null, '', target);
          updated = typeof location !== 'undefined' && location.hash === target;
        }
      } catch (_) { /* смена URL не критична */ }
      if (!updated) {
        // Окружение без history.replaceState (или с его заглушкой) — обновляем
        // хэш как обычно; раздел перерисуется и откроет ту же плитку.
        try { if (typeof location !== 'undefined') location.hash = target; } catch (_) { /* ignore */ }
      }
      copyDeepLink(ctx, mode, id);
    });
  });
}
