/**
 * Ручная таблица для режима «Satzbau · преобразования».
 *
 * Это не парсер и не копия чужого генератора: каждый глагол явно перечисляет
 * допустимые объектные фразы, а у каждой фразы хранятся падеж и проверенная
 * отрицательная форма. Так фильтр объектов не превращается в догадку по
 * окончанию существительного.
 */

export const SATZBAU_FORMS = [
  { id: 'affirmative', label: 'Утверждение' },
  { id: 'question', label: 'Вопрос да / нет' },
  { id: 'negative', label: 'Отрицание' },
  { id: 'modal', label: 'Модальный глагол' },
];

export const SATZBAU_MODALS = [
  {
    id: 'koennen', infinitive: 'können', label: 'können', ru: 'мочь',
    forms: { ich: 'kann', du: 'kannst', er: 'kann', wir: 'können', ihr: 'könnt', sie: 'können' },
  },
  {
    id: 'muessen', infinitive: 'müssen', label: 'müssen', ru: 'быть должным',
    forms: { ich: 'muss', du: 'musst', er: 'muss', wir: 'müssen', ihr: 'müsst', sie: 'müssen' },
  },
  {
    id: 'moechten', infinitive: 'möchten', label: 'möchten', ru: 'желать',
    forms: { ich: 'möchte', du: 'möchtest', er: 'möchte', wir: 'möchten', ihr: 'möchtet', sie: 'möchten' },
  },
];

// negative — не механическая замена артикля, а отдельно проверенная фраза:
// падеж и род сохраняются, например den Patienten → keinen Patienten,
// dem Patienten → keinem Patienten.
export const SATZBAU_OBJECTS = [
  { id: 'untersuchen-patient', de: 'den Patienten', negative: 'keinen Patienten', ru: 'пациента', case: 'Akkusativ' },
  { id: 'untersuchen-child', de: 'das Kind', negative: 'kein Kind', ru: 'ребёнка', case: 'Akkusativ' },
  { id: 'untersuchen-senior', de: 'den Oberarzt', negative: 'keinen Oberarzt', ru: 'старшего врача', case: 'Akkusativ' },

  { id: 'nehmen-tablette', de: 'die Tablette', negative: 'keine Tablette', ru: 'таблетку', case: 'Akkusativ' },
  { id: 'nehmen-medikament', de: 'das Medikament', negative: 'kein Medikament', ru: 'лекарство', case: 'Akkusativ' },
  { id: 'nehmen-wasser', de: 'das Wasser', negative: 'kein Wasser', ru: 'воду', case: 'Akkusativ' },

  { id: 'messen-blutdruck', de: 'den Blutdruck', negative: 'keinen Blutdruck', ru: 'давление', case: 'Akkusativ' },
  { id: 'messen-temperatur', de: 'die Temperatur', negative: 'keine Temperatur', ru: 'температуру', case: 'Akkusativ' },
  { id: 'messen-puls', de: 'den Puls', negative: 'keinen Puls', ru: 'пульс', case: 'Akkusativ' },

  { id: 'helfen-patient', de: 'dem Patienten', negative: 'keinem Patienten', ru: 'пациенту', case: 'Dativ' },
  { id: 'helfen-patientin', de: 'der Patientin', negative: 'keiner Patientin', ru: 'пациентке', case: 'Dativ' },
  { id: 'helfen-kollege', de: 'dem Kollegen', negative: 'keinem Kollegen', ru: 'коллеге', case: 'Dativ' },

  { id: 'lesen-zeitung', de: 'die Zeitung', negative: 'keine Zeitung', ru: 'газету', case: 'Akkusativ' },
  { id: 'lesen-buch', de: 'das Buch', negative: 'kein Buch', ru: 'книгу', case: 'Akkusativ' },
  { id: 'lesen-brief', de: 'den Brief', negative: 'keinen Brief', ru: 'письмо', case: 'Akkusativ' },

  { id: 'trinken-milch', de: 'die Milch', negative: 'keine Milch', ru: 'молоко', case: 'Akkusativ' },
  { id: 'trinken-tee', de: 'den Tee', negative: 'keinen Tee', ru: 'чай', case: 'Akkusativ' },
  { id: 'trinken-wasser', de: 'das Wasser', negative: 'kein Wasser', ru: 'воду', case: 'Akkusativ' },

  { id: 'sehen-arzt', de: 'den Arzt', negative: 'keinen Arzt', ru: 'врача', case: 'Akkusativ' },
  { id: 'sehen-labor', de: 'das Labor', negative: 'kein Labor', ru: 'лабораторию', case: 'Akkusativ' },
  { id: 'sehen-befund', de: 'den Befund', negative: 'keinen Befund', ru: 'результат', case: 'Akkusativ' },
];

export const SATZBAU_VERBS = [
  {
    id: 'untersuchen', infinitive: 'untersuchen', ru: 'осматривать', ruFinite: 'осматривает', ruInfinitive: 'осмотреть',
    subject: { id: 'er', de: 'Der Arzt', afterVerb: 'der Arzt', ru: 'врач' },
    finite: 'untersucht',
    objectIds: ['untersuchen-patient', 'untersuchen-child', 'untersuchen-senior'],
  },
  {
    id: 'nehmen', infinitive: 'nehmen', ru: 'принимать', ruFinite: 'принимает', ruInfinitive: 'принять',
    subject: { id: 'er', de: 'Der Patient', afterVerb: 'der Patient', ru: 'пациент' },
    finite: 'nimmt',
    objectIds: ['nehmen-tablette', 'nehmen-medikament', 'nehmen-wasser'],
  },
  {
    id: 'messen', infinitive: 'messen', ru: 'измерять', ruFinite: 'измеряет', ruInfinitive: 'измерить',
    subject: { id: 'er', de: 'Die Schwester', afterVerb: 'die Schwester', ru: 'медсестра' },
    finite: 'misst',
    objectIds: ['messen-blutdruck', 'messen-temperatur', 'messen-puls'],
  },
  {
    id: 'helfen', infinitive: 'helfen', ru: 'помогать', ruFinite: 'помогает', ruInfinitive: 'помочь',
    subject: { id: 'er', de: 'Die Ärztin', afterVerb: 'die Ärztin', ru: 'врач' },
    finite: 'hilft',
    objectIds: ['helfen-patient', 'helfen-patientin', 'helfen-kollege'],
  },
  {
    id: 'lesen', infinitive: 'lesen', ru: 'читать', ruFinite: 'читают', ruInfinitive: 'прочитать',
    subject: { id: 'wir', de: 'Wir', afterVerb: 'wir', ru: 'мы' },
    finite: 'lesen',
    objectIds: ['lesen-zeitung', 'lesen-buch', 'lesen-brief'],
  },
  {
    id: 'trinken', infinitive: 'trinken', ru: 'пить', ruFinite: 'пьёт', ruInfinitive: 'выпить',
    subject: { id: 'er', de: 'Das Kind', afterVerb: 'das Kind', ru: 'ребёнок' },
    finite: 'trinkt',
    objectIds: ['trinken-milch', 'trinken-tee', 'trinken-wasser'],
  },
  {
    id: 'sehen', infinitive: 'sehen', ru: 'видеть', ruFinite: 'вижу', ruInfinitive: 'увидеть',
    subject: { id: 'ich', de: 'Ich', afterVerb: 'ich', ru: 'я' },
    finite: 'sehe',
    objectIds: ['sehen-arzt', 'sehen-labor', 'sehen-befund'],
  },
];

export const getSatzbauVerb = (id) => SATZBAU_VERBS.find((verb) => verb.id === id) || null;
export const getSatzbauObject = (id) => SATZBAU_OBJECTS.find((object) => object.id === id) || null;
export const getSatzbauModal = (id) => SATZBAU_MODALS.find((modal) => modal.id === id) || null;

/**
 * Оставляет только объекты, явно указанные для выбранного глагола. Переданный
 * pool может содержать объекты других глаголов — они не попадут в список.
 */
export function filterCompatibleObjects(verbId, pool = SATZBAU_OBJECTS) {
  const verb = getSatzbauVerb(verbId);
  if (!verb || !Array.isArray(pool)) return [];
  const allowed = new Set(verb.objectIds);
  return pool.filter((object) => object && allowed.has(object.id));
}
