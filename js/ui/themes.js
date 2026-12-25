/** Каталог тем оформления: исходная тёмная («Ночная смена») и светлая («Бумага»). */
export const THEMES = [
  {
    id: 'night', name: 'Ночная смена', mode: 'dark', meta: '#0b1220',
    note: 'Тёмная тема: глубокие чернила и клиническая бирюза',
    swatches: ['#0b1220', '#172338', '#2ed3bd', '#66b8ff', '#ff8a95'],
  },
  {
    id: 'paper', name: 'Бумага', mode: 'light', meta: '#f4f2ec',
    note: 'Светлая тема: тёплая бумага и спокойный бирюзовый',
    swatches: ['#f4f2ec', '#fffefa', '#0e9687', '#1d6fc4', '#cf4555'],
  },
];

export const DEFAULT_THEME = 'night';

/** Старые сохранённые значения и неверные id приводятся к существующей теме. */
export function resolveTheme(id) {
  if (id === 'light' || id === 'ward') return THEMES.find((t) => t.id === 'paper');
  if (id === 'archive') return THEMES.find((t) => t.id === 'night');
  return THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME);
}

export const themeIcon = (id) => (resolveTheme(id).mode === 'light' ? 'sun' : 'moon');

/** Возвращает id другой темы для мгновенного переключения. */
export function nextThemeId(id) {
  return resolveTheme(id).id === 'night' ? 'paper' : 'night';
}
