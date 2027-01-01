/**
 * Модель навигации: группы бокового меню и состав нижней панели.
 * Вынесено из app.js, чтобы настройки панели в settings.js не дублировали список
 * разделов (иначе названия и иконки разойдутся между двумя копиями).
 */
export const NAV = [
  { group: 'Старт', items: [
    ['home', 'home', 'Обзор'],
    ['lessons', 'map', 'Уроки A0–A2'],
  ]},
  { group: 'Память и слова', items: [
    ['cards', 'cards', 'Карточки SRS'],
    ['dictionary', 'book', 'Словарь'],
    ['reading', 'reading', 'Чтение'],
  ]},
  { group: 'Тренировки', items: [
    ['quiz', 'quiz', 'Квиз'],
    ['typing', 'keyboard', 'Ввод текста'],
    ['sentences', 'blocks', 'Построение фраз'],
    ['tenses', 'clock', 'Времена немецкого'],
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

export const NAV_IDS = new Set(NAV.flatMap((g) => g.items.map(([id]) => id)));

/** Разделы нижней панели по умолчанию; кнопка «Ещё» добавляется всегда. */
export const DEFAULT_BOTTOM = ['home', 'lessons', 'cards', 'quiz'];

/** Плитки «Быстрый старт» на главной по умолчанию. */
export const DEFAULT_QUICK = ['cards', 'quiz', 'shadow', 'dialogues'];
