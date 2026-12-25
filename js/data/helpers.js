// Общие конструкторы записей словаря.
// id строится детерминированно из темы + немецкого текста:
// при добавлении новых слов в середину файла прогресс по старым карточкам не ломается.

export const LEVELS = ['A0', 'A1', 'A2'];

/** Допустимые типы записей словаря: валидатор и конструкторы сверяются с этим списком. */
export const ENTRY_TYPES = ['noun', 'verb', 'word', 'phrase', 'num', 'adj', 'adv'];
export const TRACKS = {
  basis: 'Фундамент',
  alltag: 'Быт (Alltag)',
  klinik: 'Клиника (Klinik)',
};

export const TOPICS = {
  basis:        { label: 'Каркас А0',       track: 'basis' },
  alltag_personen:    { label: 'Люди и семья',   track: 'alltag' },
  alltag_wohnen:      { label: 'Жильё и адрес',  track: 'alltag' },
  alltag_essen:       { label: 'Еда и кафе',     track: 'alltag' },
  alltag_transport:   { label: 'Транспорт',      track: 'alltag' },
  alltag_behoerden:   { label: 'Документы и деньги', track: 'alltag' },
  alltag_apotheke:    { label: 'Аптека и самочувствие', track: 'alltag' },
  alltag_arbeit:      { label: 'Работа и учёба', track: 'alltag' },
  alltag_kommunikation:{ label: 'Общение и глаголы', track: 'alltag' },
  alltag_zeit:        { label: 'Время и календарь', track: 'alltag' },
  alltag_haushalt:    { label: 'Домашние дела', track: 'alltag' },
  alltag_freizeit:    { label: 'Досуг и погода', track: 'alltag' },
  alltag_kollokationen:{ label: 'Выражения с глаголами (быт)', track: 'alltag' },
  klinik_personen:    { label: 'Персонал и пациенты', track: 'klinik' },
  klinik_koerper:     { label: 'Тело и органы',  track: 'klinik' },
  klinik_symptome:    { label: 'Симптомы и жалобы', track: 'klinik' },
  klinik_anamnese:    { label: 'Анамнез и расспрос', track: 'klinik' },
  klinik_untersuchung:{ label: 'Осмотр и измерения', track: 'klinik' },
  klinik_diagnosen:   { label: 'Диагнозы',       track: 'klinik' },
  klinik_therapie:    { label: 'Лечение и процедуры', track: 'klinik' },
  klinik_medikamente: { label: 'Лекарства и дозировки', track: 'klinik' },
  klinik_labor:       { label: 'Лаборатория и анализы', track: 'klinik' },
  klinik_station:     { label: 'Стационар и смена', track: 'klinik' },
  klinik_notfall:     { label: 'Неотложная помощь', track: 'klinik' },
  klinik_dokumentation:{ label: 'Документация и выписка', track: 'klinik' },
  klinik_gesundheitswesen:{ label: 'Здравоохранение и страхование', track: 'klinik' },
  klinik_versorgung:   { label: 'Практика и обслуживание', track: 'klinik' },
  klinik_kollokationen:{ label: 'Выражения с глаголами (клиника)', track: 'klinik' },
};

export const slug = (s) => s.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export const entryId = (topic, de) => `${topic}__${slug(de)}`;

const mk = (type, de, ru, track, level, topic, extra = {}) => ({
  id: `${topic}__${slug(de)}`,
  de, ru, type, track, level, topic,
  article: null, stem: null, plural: null, ex: null, tip: '',
  pluralOnly: false,
  weak: false,
  hasAdj: false,
  ...extra,
});

/** Существительное: артикль хранится отдельно, мн. число — без артикля */
export const n = (article, stem, plural, ru, track, level, topic, exDe, exRu, tip = '', opts = {}) =>
  mk('noun', `${article} ${stem}`, ru, track, level, topic, {
    article,
    stem,
    plural,
    ex: (exDe && exRu) ? { de: exDe.trim(), ru: exRu.trim() } : null,
    tip: tip || '',
    ...opts,
  });

/** Существительное, употребляемое только во множественном числе (Pluralwort, напр. die Kopfschmerzen) */
export const np = (stem, ru, track, level, topic, exDe, exRu, tip = '') =>
  mk('noun', `die ${stem}`, ru, track, level, topic, {
    article: 'die',
    stem,
    plural: '-',
    pluralOnly: true,
    ex: (exDe && exRu) ? { de: exDe.trim(), ru: exRu.trim() } : null,
    tip: tip || '',
  });

/** Глагол */
export const v = (de, ru, track, level, topic, exDe, exRu, tip = '') =>
  mk('verb', de, ru, track, level, topic, {
    ex: (exDe && exRu) ? { de: exDe.trim(), ru: exRu.trim() } : null,
    tip: tip || '',
  });

/**
 * Прилагательное / наречие / предлог / союз / местоимение.
 *
 * Шестым аргументом можно передать строку-тип (короткая форма) либо объект
 * `{ type, exDe, exRu, tip }`: раньше примеры сюда попадали «по ошибке»,
 * строка примера становилась типом записи, а перевод уходил в tip.
 */
export const w = (de, ru, track, level, topic, typeOrOptions = 'word', tip = '') => {
  const options = typeOrOptions && typeof typeOrOptions === 'object' ? typeOrOptions : { type: typeOrOptions, tip };
  const { type = 'word', exDe, exRu, tip: tipText = '', ...rest } = options;
  return mk(type, de, ru, track, level, topic, {
    ex: (exDe && exRu) ? { de: String(exDe).trim(), ru: String(exRu).trim() } : null,
    tip: tipText || '',
    ...rest,
  });
};

/** Устойчивая фраза: объект `{ exDe, exRu, tip }` вместо строки-подсказки тоже допустим. */
export const p = (de, ru, track, level, topic, tipOrOptions = '') => {
  const options = tipOrOptions && typeof tipOrOptions === 'object' ? tipOrOptions : { tip: tipOrOptions };
  const { exDe, exRu, tip = '', ...rest } = options;
  return mk('phrase', de, ru, track, level, topic, {
    ex: (exDe && exRu) ? { de: String(exDe).trim(), ru: String(exRu).trim() } : null,
    tip: tip || '',
    ...rest,
  });
};

export const pluralArticle = (article) => article === 'das' ? 'die' : 'die';
export const nounWithPlural = (entry) => entry.plural && entry.plural !== '-' ? `die ${entry.plural}` : '';

/**
 * Соответствие старых id дублирующихся карточек (main) их новым каноническим id
 * после устранения кросс-трековых дублей, чтобы не терять прогресс пользователя в localStorage.
 */
export const LEGACY_ID_MAP = {
  alltag_behoerden__melden: 'klinik_labor__melden',
  alltag_apotheke__die_tablette: 'klinik_medikamente__die_tablette',
  alltag_apotheke__die_kapsel: 'klinik_medikamente__die_kapsel',
  alltag_apotheke__der_saft: 'klinik_medikamente__der_saft',
  alltag_apotheke__die_salbe: 'klinik_medikamente__die_salbe',
  alltag_apotheke__die_tropfen: 'klinik_medikamente__die_tropfen',
  alltag_apotheke__das_fieber: 'klinik_symptome__das_fieber',
  alltag_apotheke__der_husten: 'klinik_symptome__der_husten',
  alltag_apotheke__einnehmen: 'klinik_medikamente__einnehmen',
  klinik_anamnese__waehrend: 'klinik_versorgung__waehrend',
  klinik_anamnese__rechts: 'alltag_transport__rechts',
  klinik_anamnese__links: 'alltag_transport__links',
  klinik_therapie__die_operation: 'klinik_anamnese__die_operation',
  klinik_therapie__senken: 'klinik_gesundheitswesen__senken',
  klinik_station__die_zimmer: 'alltag_wohnen__das_zimmer',
  klinik_station__das_bett: 'alltag_wohnen__das_bett',
  klinik_dokumentation__ausfuellen: 'alltag_behoerden__ausfuellen',
  klinik_dokumentation__unterschreiben: 'alltag_behoerden__unterschreiben',
  klinik_versorgung__das_diagnostisches_verfahren: 'klinik_versorgung__das_diagnostische_verfahren',
};

export const canonicalEntryId = (id) => LEGACY_ID_MAP[id] || id;
