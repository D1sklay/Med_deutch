import { getEntry, allEntries } from './data/index.js';
import { icon } from './ui/icons.js';
import { LESSONS } from './data/lessons.js';
import { getState, getSettings, setSetting } from './store.js';
import { speak, stopSpeaking, ttsAvailable } from './audio.js';
import { buildQuestions } from './exercises.js';
import { runDrill } from './modes/drill.js';
import { renderDashboard } from './modes/dashboard.js';
import { renderLessons } from './modes/lessons.js';
import { renderCards } from './modes/cards.js';
import { renderDrillLauncher, DRILL_CONFIG } from './modes/drills.js';
import { renderShadow } from './modes/shadow.js';
import { renderDialogues } from './modes/dialogues.js';
import { renderGrammar } from './modes/grammar.js';
import { renderReading } from './modes/reading.js';
import { renderDictionary } from './modes/dictionary.js';
import { renderSettings } from './modes/settings.js';

const NAV = [
  { group: 'Старт', items: [
    ['home', 'home', 'Обзор'],
    ['lessons', 'map', 'Уроки A0–A1'],
  ]},
  { group: 'Память и слова', items: [
    ['cards', 'cards', 'Карточки SRS'],
    ['dictionary', 'book', 'Словарь'],
    ['reading', 'reading', 'Чтение'],
  ]},
  { group: 'Тренировки', items: [
    ['quiz', 'quiz', 'Квиз'],
    ['typing', 'keyboard', 'Ввод текста'],
    ['build', 'blocks', 'Сборка фразы'],
    ['dictation', 'headphones', 'Диктант'],
    ['article', 'palette', 'Артикли'],
    ['plural', 'repeat', 'Мн. число'],
    ['numbers', 'hash', 'Числа и время'],
    ['grammar', 'grid', 'Грамматика'],
    ['mistakes', 'bandage', 'Мои ошибки'],
    ['sprint', 'zap', 'Спринт 60 с'],
  ]},
  { group: 'Речь и сценарии', items: [
    ['shadow', 'mic', 'Shadowing'],
    ['dialogues', 'chat', 'Диалоги'],
  ]},
  { group: 'Система', items: [
    ['settings', 'settings', 'Настройки'],
  ]},
];

const BOTTOM = [
  ['home', 'home', 'Обзор'],
  ['lessons', 'map', 'Уроки'],
  ['cards', 'cards', 'Карточки'],
  ['quiz', 'quiz', 'Квиз'],
  ['__menu', 'more', 'Ещё'],
];

const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('backdrop');
const bottomNav = document.getElementById('bottomNav');
const toastEl = document.getElementById('toast');
let toastTimer = null;

const ctx = {
  filter: { track: 'all', level: 'all', topic: 'all', query: '' },
  cardDir: 'ru_de',
  cleanup: null,
  getEntry: (id) => getEntry(id, getState().custom),
  getSettings,
  getState,
  speak: (text, slow = false) => {
    const s = getSettings();
    speak(text, { rate: s.rate, voiceURI: s.voiceURI, slow });
  },
  toast: (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  },
  go: (mode) => {
    stopSpeaking();
    if (location.hash === `#${mode}`) render();
    else location.hash = `#${mode}`;
  },
  rerender: () => render(),
  applyTheme: () => {
    document.documentElement.dataset.theme = getSettings().theme === 'light' ? 'light' : 'dark';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',
      getSettings().theme === 'light' ? '#f4f2ec' : '#0b1220');
  },
  startSession: (mode, entries) => {
    const qs = buildQuestions(mode === 'mistakes' ? 'quiz' : mode, entries, Math.min(15, entries.length), {});
    if (!qs.length) { ctx.toast('Нет вопросов для этой выборки'); return; }
    ctx.cleanup?.();
    runDrill(view, ctx, { icon: 'bandage', questions: qs, mode, title: 'Разбор ошибок', scheduleSrs: true, backLabel: 'К обзору' });
  },
};

function buildNav() {
  sidebar.innerHTML = `<div class="sidebar-brand"><span class="brand-mark">${icon('cross')}</span><div><div class="brand-title">Deutsch Klinik</div><span class="brand-sub">Атлас врача · A0 → A2</span></div></div>` +
    NAV.map((g) => `<div class="nav-group"><div class="nav-group-title">${g.group}</div>
      ${g.items.map(([id, ico, label]) => `<button class="nav-item" data-nav="${id}"><span class="ico">${icon(ico)}</span><span>${label}</span><span class="badge" data-badge="${id}"></span></button>`).join('')}
    </div>`).join('');
  bottomNav.innerHTML = BOTTOM.map(([id, ico, label]) =>
    `<button data-nav="${id}"><span class="ico">${icon(ico)}</span><span>${label}</span></button>`).join('');

  document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => {
    closeMenu();
    if (b.dataset.nav === '__menu') { openMenu(); return; }
    ctx.go(b.dataset.nav);
  }));
}

function openMenu() {
  sidebar.classList.add('open');
  backdrop.hidden = false;
}
function closeMenu() {
  sidebar.classList.remove('open');
  backdrop.hidden = true;
}
backdrop.addEventListener('click', closeMenu);
document.getElementById('menuBtn').innerHTML = icon('menu');
document.getElementById('menuBtn').addEventListener('click', () =>
  sidebar.classList.contains('open') ? closeMenu() : openMenu());
document.getElementById('themeBtn').addEventListener('click', () => {
  setSetting('theme', getSettings().theme === 'light' ? 'dark' : 'light');
  ctx.applyTheme();
  updateShellIcons();
});
const speechBtn = document.getElementById('speechStatus');
const themeBtn = document.getElementById('themeBtn');
const updateShellIcons = () => {
  const light = document.documentElement.dataset.theme === 'light';
  themeBtn.innerHTML = icon(light ? 'moon' : 'sun');
  themeBtn.title = light ? 'Тёмная тема «Ночная смена»' : 'Светлая тема «Бумага»';
};
const updateSpeechStatus = () => {
  speechBtn.innerHTML = icon(ttsAvailable() ? 'volume' : 'mute');
  speechBtn.title = ttsAvailable() ? 'Озвучка работает · нажмите для проверки' : 'Немецкий голос не найден · настройки';
};
speechBtn.addEventListener('click', () => {
  if (ttsAvailable()) ctx.speak('Guten Tag. Ich lerne Deutsch.', false);
  else ctx.go('settings');
});

function updateBadges() {
  const st = getState();
  const entries = allEntries(st.custom);
  const now = Date.now();
  const due = entries.filter((e) => {
    const s = st.srs[e.id];
    return s && s.due <= now;
  }).length;
  const badges = {
    cards: due || '',
    mistakes: Object.keys(st.mistakes).length || '',
    lessons: `${st.doneLessons.length}/${LESSONS.length}`,
  };
  document.querySelectorAll('[data-badge]').forEach((el) => { el.textContent = badges[el.dataset.badge] || ''; });
  document.querySelectorAll('[data-nav].active').forEach((el) => el.classList.remove('active'));
  const mode = currentMode();
  document.querySelectorAll(`[data-nav="${mode}"]`).forEach((el) => el.classList.add('active'));
  const label = NAV.flatMap((g) => g.items).find(([id]) => id === mode)?.[2] || 'Обзор';
  const sec = document.getElementById('topbarSection');
  if (sec) sec.textContent = label;
}

function currentMode() {
  const m = (location.hash || '#home').slice(1);
  return document.querySelector(`[data-nav="${m}"]`) ? m : 'home';
}

function render() {
  ctx.cleanup?.();
  ctx.cleanup = null;
  view.onkeydown = null;
  const mode = currentMode();
  updateSpeechStatus();
  ctx.applyTheme();
  updateShellIcons();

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
    default:
      if (DRILL_CONFIG[mode]) renderDrillLauncher(view, ctx, mode);
      else renderDashboard(view, ctx);
  }
  updateBadges();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

window.addEventListener('hashchange', render);
window.speechSynthesis?.addEventListener?.('voiceschanged', updateSpeechStatus);
buildNav();
render();

const nav = globalThis.navigator || window.navigator;
if (nav && 'serviceWorker' in nav && location.protocol.startsWith('http')) {
  const hadController = !!nav.serviceWorker.controller;
  window.addEventListener('load', () => {
    nav.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        // Проверяем обновление при возвращении на вкладку, чтобы не ждать 24 часа.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) reg.update().catch(() => {});
        });
      })
      .catch(() => { /* офлайн не критичен */ });

    // Новый SW активировался и взял управление → показываем свежую версию.
    // Перезагружаем один раз за сессию: состояние SRS хранится в localStorage,
    // поэтому активная сессия не теряет уже сохранённые ответы.
    nav.serviceWorker.addEventListener('controllerchange', () => {
      let reloaded = false;
      try { reloaded = sessionStorage.getItem('dk-sw-reloaded') === '1'; } catch (_) {}
      if (reloaded || !hadController) return;
      try { sessionStorage.setItem('dk-sw-reloaded', '1'); } catch (_) {}
      if (typeof ctx.toast === 'function') ctx.toast('Установлена новая версия · обновляю страницу');
      setTimeout(() => window.location.reload(), 250);
    });
  });
}
