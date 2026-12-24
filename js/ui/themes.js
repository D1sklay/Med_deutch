/** Каталог тем оформления: данные для переключателя, палитры и мета-тегов. */
export const THEMES = [
  {
    id: 'night', name: 'Ночная смена', mode: 'dark', meta: '#0b1220',
    note: 'Глубокие чернила и клиническая бирюза',
    swatches: ['#0b1220', '#172338', '#2ed3bd', '#66b8ff', '#ff8a95'],
  },
  {
    id: 'paper', name: 'Бумага', mode: 'light', meta: '#f4f2ec',
    note: 'Тёплая бумага и спокойный бирюзовый',
    swatches: ['#f4f2ec', '#fffefa', '#0e9687', '#1d6fc4', '#cf4555'],
  },
  {
    id: 'ward', name: 'Утренний обход', mode: 'light', meta: '#f0f5fa',
    note: 'Светлый клинический голубой',
    swatches: ['#f0f5fa', '#ffffff', '#0b8494', '#1b62b8', '#c84058'],
  },
  {
    id: 'archive', name: 'Тёплый архив', mode: 'dark', meta: '#14110e',
    note: 'Тёмный уголь и мягкий янтарь',
    swatches: ['#14110e', '#252019', '#e0a65c', '#7ab8ea', '#f08a8a'],
  },
];

export const DEFAULT_THEME = 'night';

/** Старые сохранённые значения и неверные id приводятся к существующей теме. */
export function resolveTheme(id) {
  if (id === 'light') return THEMES.find((t) => t.id === 'paper');
  return THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME);
}

export const themeIcon = (id) => (resolveTheme(id).mode === 'light' ? 'sun' : 'moon');
