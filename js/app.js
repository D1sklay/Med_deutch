import { getEntry, allEntries, TRACKS, LEVELS, TOPICS } from './data/index.js';
import { icon } from './ui/icons.js';
import { nextThemeId, resolveTheme, themeIcon } from './ui/themes.js';
import { enhanceSelects, cleanupSelects } from './ui/select.js';
import { withRenderGuard, renderModeError, modeTitle } from './ui/error-screen.js';
import { parseDeepId } from './ui/deep-link.js';
import { NAV, NAV_IDS, DEFAULT_BOTTOM } from './ui/nav-model.js';
import { cleanupFilters, esc } from './ui/common.js';
import { primeSpeech, cancelRecognition, getTTSStatus } from './audio.js';
import { LESSONS } from './data/lessons.js';
import { getState, getSettings, setSetting, loadModeFilters, saveModeFilters } from './store.js';
import { isDue } from './srs.js';
import { speak, stopSpeaking, ttsAvailable } from './audio.js';
import { buildQuestions } from './exercises.js';
import { setKnownWords } from './answer.js';
import { runDrill } from './modes/drill.js';
import { renderDashboard } from './modes/dashboard.js';
import { renderLessons } from './modes/lessons.js';
import { renderCards } from './modes/cards.js';
import { renderDrillLauncher, DRILL_CONFIG } from './modes/drills.js';
import { renderSentenceLauncher } from './modes/sentences.js';
import { renderTensesLauncher } from './modes/tenses.js';
import { renderShadow } from './modes/shadow.js';
import { renderDialogues } from './modes/dialogues.js';
import { renderGrammar } from './modes/grammar.js';
import { renderReading } from './modes/reading.js';
import { renderDictionary } from './modes/dictionary.js';
import { renderSettings } from './modes/settings.js';
import { initVerbForms, closeVerbForms } from './verb-forms.js';

const VALID_MODES = new Set([...NAV.flatMap((g) => g.items).map(([id]) => id), 'build', 'satzbau']);
const LEGACY_SENTENCE_MODES = new Set(['build', 'satzbau']);
const defaultFilter = () => ({ track: 'all', level: 'all', topic: 'all', query: '', favorite: 'all' });
const modeFilters = new Map();

/** Восстановленный фильтр из хранилища: неизвестные значения сбрасываются к «все». */
function restoredFilter(saved) {
  const f = defaultFilter();
  if (!saved || typeof saved !== 'object') return f;
  if (saved.track === 'all' || TRACKS[saved.track]) f.track = saved.track;
  if (saved.level === 'all' || LEVELS.includes(saved.level)) f.level = saved.level;
  if (saved.favorite === 'favorites') f.favorite = 'favorites';
  if (typeof saved.topic === 'string' && saved.topic) {
    const parts = saved.topic.split(',').map((s) => s.trim()).filter((s) => TOPICS[s]);
    f.topic = parts.length ? parts.join(',') : 'all';
  }
  return f;
}

for (const [mode, f] of Object.entries(loadModeFilters())) {
  modeFilters.set(mode, restoredFilter(f));
}

/** Записывает фильтры всех режимов (кроме строки поиска) в localStorage. */
function persistFilters() {
  const out = {};
  for (const [mode, f] of modeFilters) {
    out[mode] = { track: f.track, level: f.level, topic: f.topic, favorite: f.favorite };
  }
  saveModeFilters(out);
}

const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('backdrop');
const bottomNav = document.getElementById('bottomNav');
const toastEl = document.getElementById('toast');
let toastTimer = null;

let swRegistration = null;
let waitingSW = null;
let userRequestedReload = false;

const refreshKnownWords = () => setKnownWords(allEntries(getState().custom));

const TOPBAR_TAGLINE = 'Атлас врача · A0 → A2';

const ctx = {
  mode: 'home',
  pendingTileId: null,
  subLabel: '',
  filter: defaultFilter(),
  setFilter: (patch, mode = ctx.mode) => {
    const cur = modeFilters.get(mode) || defaultFilter();
    const next = { ...cur, ...patch };
    modeFilters.set(mode, next);
    if (mode === ctx.mode) ctx.filter = next;
    persistFilters();
  },
  resetFilter: (mode = ctx.mode) => {
    const next = defaultFilter();
    modeFilters.set(mode, next);
    if (mode === ctx.mode) ctx.filter = next;
    persistFilters();
  },
  // Вторая строка топбара: название открытого элемента (урок, диалог, текст).
  // Пустая строка возвращает обычную подпись приложения.
  setSubLabel: (text) => {
    ctx.subLabel = text || '';
    const el = document.getElementById('topbarSub');
    if (el) el.textContent = ctx.subLabel || TOPBAR_TAGLINE;
  },
  cardDir: 'ru_de',
  cleanup: null,
  getEntry: (id) => getEntry(id, getState().custom),
  getSettings,
  getState,
  refreshKnownWords,
  speak: (text, slow = false, options = {}) => {
    const s = getSettings();
    return speak(text, {
      rate: s.rate,
      voiceURI: s.voiceURI,
      engine: s.ttsEngine || 'auto',
      slow,
      ...options,
      onError: (message, meta) => {
        updateSpeechStatus();
        // Автоозвучка не должна засыпать пользователя toast'ами после каждого
        // переключения карточки. Блокировка касанием — исключение: без
        // подсказки Mi Browser останется с тишиной и непонятным состоянием.
        const playbackBlocked = meta?.playbackError?.name === 'NotAllowedError';
        if (!meta?.auto || playbackBlocked) ctx.toast(message, playbackBlocked ? 7000 : 5200);
        options.onError?.(message, meta);
      },
    });
  },
  autoSpeak: (text, slow = false, force = false) => {
    const s = getSettings();
    if (!force && !s.autoSpeak) return false;
    return ctx.speak(text, slow, { auto: true });
  },
  toast: (msg, duration = 2600) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
  },
  checkForUpdate: async () => {
    if (!swRegistration) return { status: 'unregistered' };
    if (waitingSW || swRegistration.waiting) {
      waitingSW = waitingSW || swRegistration.waiting;
      return { status: 'ready' };
    }
    await swRegistration.update();
    if (waitingSW || swRegistration.waiting) {
      waitingSW = waitingSW || swRegistration.waiting;
      return { status: 'ready' };
    }
    return { status: 'current' };
  },
  applyUpdate: () => {
    const worker = waitingSW || swRegistration?.waiting;
    if (!worker) return false;
    userRequestedReload = true;
    worker.postMessage({ type: 'SKIP_WAITING' });
    return true;
  },
  go: (mode, id) => {
    stopSpeaking();
    cancelRecognition();
    const safeMode = LEGACY_SENTENCE_MODES.has(mode) ? 'sentences' : VALID_MODES.has(mode) ? mode : 'home';
    // Второй аргумент даёт deep link: #lessons/l07, #dialogues/d03.
    const target = id ? `#${safeMode}/${id}` : `#${safeMode}`;
    if (location.hash === target) render();
    else location.hash = target;
  },
  rerender: () => render(),
  applyTheme: () => {
    const t = resolveTheme(getSettings().theme);
    document.documentElement.dataset.theme = t.id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.meta);
    // Установленное PWA берёт цвета из манифеста: для светлой темы нужен
    // отдельный файл, иначе адресная строка остаётся тёмной.
    document.querySelector('link[rel="manifest"]')
      ?.setAttribute('href', t.id === 'paper' ? 'manifest-paper.webmanifest' : 'manifest.webmanifest');
  },
  startSession: (mode, entries) => {
    const pool = [...entries];
    const run = () => {
      const qs = buildQuestions(mode === 'mistakes' ? 'quiz' : mode, pool, Math.min(15, pool.length), {
        pool: allEntries(getState().custom),
        withTraps: mode === 'build',
      });
      if (!qs.length) { ctx.toast('Нет вопросов для этой выборки'); return; }
      ctx.cleanup?.();
      runDrill(view, ctx, { icon: 'bandage', questions: qs, mode, title: 'Разбор ошибок', scheduleSrs: true, retryBuildOnce: mode === 'build', backLabel: 'К обзору', onRestart: run, onBack: () => ctx.go('home') });
    };
    run();
  },
};

function bindNavButtons(rootEl) {
  rootEl.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => {
    closeMenu();
    if (b.dataset.nav === '__menu') { openMenu(); return; }
    ctx.go(b.dataset.nav);
  }));
}

function toggleNavGroup(btn) {
  const wrap = btn.closest('.nav-group');
  const collapsed = !wrap.classList.contains('collapsed');
  wrap.classList.toggle('collapsed', collapsed);
  btn.setAttribute('aria-expanded', String(!collapsed));
  const next = new Set(getSettings().navCollapsed || []);
  if (collapsed) next.add(btn.dataset.navGroup); else next.delete(btn.dataset.navGroup);
  setSetting('navCollapsed', [...next]);
}

function buildNav() {
  const collapsed = new Set(getSettings().navCollapsed || []);
  sidebar.innerHTML = `<div class="sidebar-brand"><span class="brand-mark">${icon('cross')}</span><div><div class="brand-title">Deutsch Klinik</div><span class="brand-sub">Атлас врача · A0 → A2</span></div></div>` +
    NAV.map((g) => {
      const isCollapsed = collapsed.has(g.group);
      return `<div class="nav-group${isCollapsed ? ' collapsed' : ''}"><button type="button" class="nav-group-title" data-nav-group="${esc(g.group)}" aria-expanded="${!isCollapsed}"><span>${esc(g.group)}</span><span class="chev">${icon('chevronRight')}</span></button>
      <div class="nav-group-items">${g.items.map(([id, ico, label]) => `<button class="nav-item" data-nav="${id}"><span class="ico">${icon(ico)}</span><span>${label}</span><span class="badge" data-badge="${id}"></span></button>`).join('')}</div>
    </div>`;
    }).join('');
  bindNavButtons(sidebar);
  sidebar.querySelectorAll('[data-nav-group]').forEach((btn) => btn.addEventListener('click', () => toggleNavGroup(btn)));
}

/** Нижняя панель телефона: выбранные разделы (3–7) плюс всегдашняя кнопка «Ещё». */
function renderBottomNav() {
  const saved = getSettings().bottomNav;
  const wanted = (Array.isArray(saved) ? saved : DEFAULT_BOTTOM).filter((id) => NAV_IDS.has(id));
  const sections = wanted.length >= 3 ? wanted.slice(0, 7) : DEFAULT_BOTTOM;
  const byId = new Map(NAV.flatMap((g) => g.items).map(([id, ico, label]) => [id, [ico, label]]));
  bottomNav.innerHTML = sections.map((id) => {
    const [ico, label] = byId.get(id);
    return `<button data-nav="${id}"><span class="ico">${icon(ico)}</span><span>${label}</span></button>`;
  }).join('') + `<button data-nav="__menu"><span class="ico">${icon('more')}</span><span>Ещё</span></button>`;
  bindNavButtons(bottomNav);
}

const menuBtn = document.getElementById('menuBtn');
menuBtn.innerHTML = icon('menu');
menuBtn.setAttribute('aria-label', 'Открыть меню');
menuBtn.setAttribute('aria-controls', 'sidebar');
menuBtn.setAttribute('aria-expanded', 'false');

function drawerFocusables() {
  return [...sidebar.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]
    .filter((el) => !el.closest('.nav-group.collapsed'));
}
function openMenu() {
  sidebar.classList.add('open');
  backdrop.hidden = false;
  menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn.setAttribute('aria-label', 'Закрыть меню');
  drawerFocusables()[0]?.focus?.();
}
function closeMenu() {
  const wasOpen = sidebar.classList.contains('open');
  sidebar.classList.remove('open');
  backdrop.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-label', 'Открыть меню');
  if (wasOpen) menuBtn.focus?.();
}
backdrop.addEventListener('click', closeMenu);
menuBtn.addEventListener('click', () =>
  sidebar.classList.contains('open') ? closeMenu() : openMenu());

const themeBtn = document.getElementById('themeBtn');
const updateShellIcons = () => {
  const t = resolveTheme(getSettings().theme);
  const next = resolveTheme(nextThemeId(t.id));
  themeBtn.innerHTML = icon(themeIcon(t.id));
  const label = `Тема: ${t.name} · переключить на «${next.name}»`;
  themeBtn.title = label;
  themeBtn.setAttribute('aria-label', label);
};
themeBtn.addEventListener('click', () => {
  const next = resolveTheme(nextThemeId(getSettings().theme));
  setSetting('theme', next.id);
  ctx.applyTheme();
  updateShellIcons();
  ctx.toast('Тема: ' + next.name);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenu(); return; }
  // Focus trap открытого мобильного меню: Tab не должен уводить за пределы drawer.
  if (e.key !== 'Tab' || !sidebar.classList.contains('open')) return;
  const items = drawerFocusables();
  if (!items.length) return;
  const active = document.activeElement;
  if (!sidebar.contains(active)) {
    e.preventDefault();
    items[0].focus?.();
  } else if (e.shiftKey && active === items[0]) {
    e.preventDefault();
    items[items.length - 1].focus?.();
  } else if (!e.shiftKey && active === items[items.length - 1]) {
    e.preventDefault();
    items[0].focus?.();
  }
});
const speechBtn = document.getElementById('speechStatus');
const updateSpeechStatus = () => {
  const engineSetting = getSettings().ttsEngine || 'auto';
  const available = ttsAvailable(engineSetting);
  const status = getTTSStatus();
  const failed = status.state === 'error';
  const waiting = status.state === 'waiting';
  speechBtn.innerHTML = icon(available && !failed ? 'volume' : 'mute');
  const engineLabel = status.engine === 'system' ? 'системный голос' : status.engine === 'online' ? 'интернет-MP3' : '';
  speechBtn.title = failed
    ? `${status.message || 'Озвучка не запустилась'} · нажмите для повтора`
    : waiting
      ? 'Нажмите на экран один раз, чтобы включить озвучку'
      : available
        ? `Озвучка доступна${engineLabel ? ` · ${engineLabel}` : ''} · нажмите для проверки`
        : engineSetting === 'online'
          ? 'Интернет-MP3 недоступен в этом браузере · настройки'
          : engineSetting === 'system'
            ? 'Системный немецкий голос не найден · настройки'
            : 'Немецкий голос не найден · настройки';
  speechBtn.setAttribute('aria-label', speechBtn.title);
  speechBtn.dataset.state = status.state;
};
speechBtn.addEventListener('click', () => {
  if (ttsAvailable(getSettings().ttsEngine || 'auto')) ctx.speak('Guten Tag. Ich lerne Deutsch.', false);
  else ctx.go('settings');
});

function updateBadges() {
  const st = getState();
  const entries = allEntries(st.custom);
  const now = Date.now();
  const due = entries.filter((e) => isDue(st.srs[e.id], now)).length;
  // Бейджи считаются только по реально существующим карточкам и урокам: старые
  // или чужие id в импортированном состоянии иначе завышали счётчики.
  const knownVocabIds = new Set(entries.map((e) => e.id));
  const mistakeCount = Object.keys(st.mistakes).filter((id) => knownVocabIds.has(id)).length;
  const doneLessons = st.doneLessons.filter((id) => LESSONS.some((l) => l.id === id)).length;
  const badges = {
    cards: due || '',
    mistakes: mistakeCount || '',
    lessons: `${doneLessons}/${LESSONS.length}`,
  };
  document.querySelectorAll('[data-badge]').forEach((el) => { el.textContent = badges[el.dataset.badge] || ''; });
  document.querySelectorAll('[data-nav].active').forEach((el) => {
    el.classList.remove('active');
    el.removeAttribute('aria-current');
  });
  const mode = currentMode();
  document.querySelectorAll(`[data-nav="${mode}"]`).forEach((el) => {
    el.classList.add('active');
    // aria-current: активный раздел должен быть озвучен, а не только подсвечен
    el.setAttribute('aria-current', 'page');
  });
  const label = NAV.flatMap((g) => g.items).find(([id]) => id === mode)?.[2] || 'Обзор';
  const sec = document.getElementById('topbarSection');
  if (sec) sec.textContent = label;
  const sub = document.getElementById('topbarSub');
  if (sub) sub.textContent = ctx.subLabel || TOPBAR_TAGLINE;
}

function currentMode() {
  // Хэш может нести deep link (#lessons/l07): режим — часть до слэша.
  const m = (location.hash || '#home').slice(1).split('/')[0];
  if (LEGACY_SENTENCE_MODES.has(m)) return 'sentences';
  return VALID_MODES.has(m) ? m : 'home';
}

/** Фокус на заголовок раздела: работает и когда h1 отрисован без tabindex. */
function focusModeHeading() {
  const h = view.querySelector('h1') || view.querySelector('h2');
  if (!h) return;
  if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
  h.focus?.();
}

let lastRenderedMode = null;

function render() {
  closeVerbForms();
  stopSpeaking();
  cancelRecognition();
  ctx.cleanup?.();
  ctx.cleanup = null;
  cleanupFilters();
  cleanupSelects();
  view.onkeydown = null;
  const mode = currentMode();
  ctx.mode = mode;
  ctx.subLabel = '';
  if (mode === 'lessons' || mode === 'dialogues' || mode === 'reading') {
    // Deep link открывает конкретную плитку. Если id в хэше нет, не трогаем
    // pendingTileId: так работают переходы с дашборда («Продолжить урок»).
    const deepId = parseDeepId(location.hash, mode);
    if (deepId) ctx.pendingTileId = deepId;
  } else {
    ctx.pendingTileId = null;
  }
  if (!modeFilters.has(mode)) modeFilters.set(mode, defaultFilter());
  ctx.filter = modeFilters.get(mode);
  updateSpeechStatus();
  ctx.applyTheme();
  updateShellIcons();

  // Любое исключение внутри режима раньше оставляло пустой экран: режимы
  // пишут в view.innerHTML напрямую, и до половины разметки дело не доходило.
  // Теперь сбой локализован — пользователь видит экран ошибки с повторным
  // рендером и уходом на главную, а прогресс в localStorage уже сохранён.
  const modeChanged = mode !== lastRenderedMode;
  lastRenderedMode = mode;
  const ok = withRenderGuard(() => {
    switch (mode) {
      case 'home': renderDashboard(view, ctx); break;
      case 'lessons': renderLessons(view, ctx); break;
      case 'cards': renderCards(view, ctx); break;
      case 'shadow': renderShadow(view, ctx); break;
      case 'dialogues': renderDialogues(view, ctx); break;
      case 'grammar': renderGrammar(view, ctx); break;
      case 'reading': renderReading(view, ctx); break;
      case 'dictionary': renderDictionary(view, ctx); break;
      case 'settings': renderSettings(view, ctx); break;
      case 'sentences': renderSentenceLauncher(view, ctx); break;
      case 'tenses': renderTensesLauncher(view, ctx); break;
      default:
        if (DRILL_CONFIG[mode]) renderDrillLauncher(view, ctx, mode);
        else renderDashboard(view, ctx);
    }
    enhanceSelects(view);
  }, (err) => {
    console.error(`Режим «${mode}» (${modeTitle(mode)}) упал при отрисовке:`, err);
    renderModeError(view, ctx, mode, err);
  });
  // Шапка и активный пункт меню обновляются в любом случае — иначе после
  // сбоя рендера заголовок и aria-current остаются от прошлого раздела.
  updateBadges();
  if (ok) {
    window.scrollTo(0, 0);
    // Смена раздела: фокус на заголовок, чтобы скринридер объявил новую страницу.
    if (modeChanged) focusModeHeading();
  }
}

window.addEventListener('hashchange', render);
window.addEventListener('dk:bottomnav-changed', () => {
  renderBottomNav();
  updateBadges();
});
window.addEventListener('dk:state-reset', () => {
  modeFilters.clear();
  buildNav();
  renderBottomNav();
  updateBadges();
});
window.addEventListener('dk:save-error', () => {
  ctx.toast('Не удалось сохранить прогресс — сделайте экспорт JSON в Настройках');
});
window.speechSynthesis?.addEventListener?.('voiceschanged', updateSpeechStatus);
window.addEventListener('dk:tts-status', updateSpeechStatus);
window.addEventListener('online', updateSpeechStatus);
window.addEventListener('offline', updateSpeechStatus);
// iOS Safari / Android Chrome: первый жест разблокирует именно HTMLAudio,
// который затем будет играть MP3. Не используем тихую speechSynthesis-utterance.
// Слушатели не once: primeSpeech сам защищает разблокировку от повторов.
// «Перейти к содержимому»: якорь #view увёл бы маршрут на несуществующий режим
// (currentMode() → home), поэтому перехватываем клик и просто ставим фокус.
document.querySelector('.skip-link')?.addEventListener('click', (e) => {
  e.preventDefault();
  view.focus();
});
document.addEventListener('pointerdown', primeSpeech, { capture: true, passive: true });
document.addEventListener('touchstart', primeSpeech, { capture: true, passive: true });
document.addEventListener('keydown', primeSpeech, { capture: true });
document.addEventListener('visibilitychange', (event) => {
  if (!document.hidden) { primeSpeech(event); updateSpeechStatus(); }
});
refreshKnownWords();
buildNav();
renderBottomNav();
initVerbForms();
render();
if (typeof MutationObserver !== 'undefined') {
  // Подхватываем только новые неулучшенные select'ы, объединяя мутации в один кадр rAF.
  let selectRaf = 0;
  const hasUnenhancedSelect = (node) =>
    node.nodeType === 1 && (
      Boolean(node.matches?.('select:not([data-dropdown-ready]):not([data-filter="topic"])'))
      || Boolean(node.querySelector?.('select:not([data-dropdown-ready]):not([data-filter="topic"])'))
    );
  new MutationObserver((mutations) => {
    if (selectRaf) return;
    for (const m of mutations) {
      for (const n of m.addedNodes) {
        if (hasUnenhancedSelect(n)) {
          const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(cb, 0);
          selectRaf = raf(() => {
            selectRaf = 0;
            enhanceSelects(view);
          });
          return;
        }
      }
    }
  }).observe(view, { childList: true, subtree: true });
}

const nav = globalThis.navigator || window.navigator;
if (nav && 'serviceWorker' in nav && location.protocol.startsWith('http')) {
  const watchWaiting = (reg) => {
    if (reg.waiting && nav.serviceWorker.controller) {
      waitingSW = reg.waiting;
    }
    reg.addEventListener?.('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener?.('statechange', () => {
        if (installing.state === 'installed' && nav.serviceWorker.controller) {
          waitingSW = installing;
          if (typeof ctx.toast === 'function') ctx.toast('Доступна новая версия (можно применить в Настройках)');
        }
      });
    });
  };
  window.addEventListener('load', () => {
    nav.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        swRegistration = reg;
        watchWaiting(reg);
        // Проверяем обновление при возвращении на вкладку, чтобы не ждать 24 часа.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) reg.update().catch(() => {});
        });
      })
      .catch(() => { /* офлайн не критичен */ });

    // Никогда не перезагружаем страницу посреди активной сессии без согласия пользователя.
    nav.serviceWorker.addEventListener('controllerchange', () => {
      waitingSW = null;
      if (!userRequestedReload) {
        if (typeof ctx.toast === 'function') ctx.toast('Обновление готово — применится при следующем запуске');
        return;
      }
      userRequestedReload = false;
      window.location.reload();
    });
  });
}
