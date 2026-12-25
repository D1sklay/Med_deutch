/**
 * Единый набор тонких SVG-иконок (стиль Lucide, ISC).
 * Одна толщина штриха, единая сетка 24×24, currentColor — иконки наследуют
 * цвет родителя и не «разносятся» по разным ОС, в отличие от эмодзи.
 */
const PATHS = {
  cross: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 7.5v9M7.5 12h9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>',
  moon: '<path d="M20.5 14.3A8.6 8.6 0 0 1 9.7 3.5a8.6 8.6 0 1 0 10.8 10.8Z"/>',
  volume: '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="M15 9a4.5 4.5 0 0 1 0 6"/><path d="M17.8 6.2a8.2 8.2 0 0 1 0 11.6"/>',
  mute: '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="m16 9 5 6M21 9l-5 6"/>',
  home: '<path d="M3.5 10.6 12 3.5l8.5 7.1"/><path d="M5.6 9.6V20a1 1 0 0 0 1 1h10.8a1 1 0 0 0 1-1V9.6"/>',
  map: '<path d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13Z"/><path d="M9 4.5v13M15 6.5v13"/>',
  cards: '<rect x="3.5" y="5.5" width="14" height="15" rx="2.2"/><path d="M7.5 3h10.8A2.2 2.2 0 0 1 20.5 5.2v11.3"/>',
  book: '<path d="M4 5.2A1.7 1.7 0 0 1 5.7 3.5H19v17H5.7A1.7 1.7 0 0 1 4 18.8V5.2Z"/><path d="M8 3.5v17"/>',
  reading: '<path d="M3.5 5.5c3-1 5.5-.6 8.5 1v13c-3-1.6-5.5-2-8.5-1v-13Z"/><path d="M20.5 5.5c-3-1-5.5-.6-8.5 1v13c3-1.6 5.5-2 8.5-1v-13Z"/>',
  quiz: '<rect x="3.5" y="4" width="17" height="16" rx="2.4"/><path d="m8 9 1.5 1.5L12 8"/><path d="M14.5 9.5H17"/><path d="m8 14.5 1.5 1.5L12 13.5"/><path d="M14.5 15H17"/>',
  keyboard: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/>',
  blocks: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><path d="M17 13.5v7M13.5 17h7"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13" width="4" height="7" rx="1.8"/><rect x="17.5" y="13" width="4" height="7" rx="1.8"/>',
  palette: '<circle cx="12" cy="12" r="8.5"/><circle cx="8.5" cy="9.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="15.5" cy="9.5" r="1"/><circle cx="15.5" cy="14.5" r="1"/><path d="M12 20.5a2.5 2.5 0 0 1-2.5-2.5c0-1.4 1.1-2 2.5-2"/>',
  repeat: '<path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 11V9a3 3 0 0 1 3-3h14"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 13v2a3 3 0 0 1-3 3h-14"/>',
  hash: '<path d="M9 3.5 7.5 20.5M16.5 3.5 15 20.5M3.5 9h17M2.5 15h17"/>',
  grid: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9.5h17M3.5 15h17M9.5 3.5v17M15 3.5v17"/>',
  bandage: '<path d="M12 3.4 2.9 19.6h18.2L12 3.4Z"/><path d="M12 9.4v4.6M12 17.2h.01"/>',
  zap: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  chat: '<path d="M20.5 11.5a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.4-4.7A8.5 8.5 0 1 1 20.5 11.5Z"/>',
  settings: '<path d="M4 6.5h8M17 6.5h3M4 12h3M12 12h8M4 17.5h7M16 17.5h4"/><circle cx="14.5" cy="6.5" r="2.2"/><circle cx="9.5" cy="12" r="2.2"/><circle cx="13.5" cy="17.5" r="2.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  check: '<path d="m4.5 12.6 4.7 4.7L19.5 7"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.8"/>',
  xCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
  flame: '<path d="M12 21c4 0 6.5-2.8 6.5-6.4 0-2.9-1.7-5.4-3.3-7-.2 1.8-1.2 2.9-2.2 3.3.4-3.2-.8-6-3-8.4-.3 3.5-2 5.3-3.2 7.3-.9 1.5-1.3 3-1.3 4.8C5.5 18.2 8 21 12 21Z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.7"/><circle cx="12" cy="12" r="1"/>',
  sparkles: '<path d="m12 3 1.7 4.6L18.5 9l-4.8 1.6L12 15l-1.7-4.4L5.5 9l4.8-1.4L12 3Z"/><path d="m18 15.5.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3Z"/>',
  arrowRight: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19.5 12h-15M10.5 6l-6 6 6 6"/>',
  chevronRight: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  lightbulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2h5c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"/>',
  chart: '<path d="M4 20V11M10 20V4.5M16 20v-6M22 20H2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6h.01"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4 19.5h16"/>',
  upload: '<path d="M12 15.5v-11M7.5 8.5 12 4l4.5 4.5M4 19.5h16"/>',
  trash: '<path d="M4 7h16M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7M6.5 7l.9 12a1.4 1.4 0 0 0 1.4 1.3h6.4a1.4 1.4 0 0 0 1.4-1.3L17.5 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  play: '<path d="M7.5 4.8v14.4L19.5 12 7.5 4.8Z"/>',
  shield: '<path d="M12 3.2 4.8 6v5.6c0 4.4 3 7.9 7.2 9.2 4.2-1.3 7.2-4.8 7.2-9.2V6L12 3.2Z"/><path d="m9 12 2.2 2.2L15.4 10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  forms: '<path d="M4 5h16M4 12h10M4 19h16"/><path d="m16 9 3 3-3 3"/>',
};

export function icon(name, cls = '') {
  const path = PATHS[name] || PATHS.info;
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function ringSVG(pct, size = 108, stroke = 8) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - p / 100);
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle class="ring__track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
      <circle class="ring__value" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring__label"><strong>${p}%</strong><span>закреплено</span></div>
  </div>`;
}
