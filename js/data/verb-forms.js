import { norm } from '../answer.js';
import { VOCAB } from './index.js';

export const VERB_PRONOUNS = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];

const toForms = (values) => Object.fromEntries(VERB_PRONOUNS.map((pronoun, i) => [pronoun, values[i]]));
const past = (one, plural, second = `${one}st`, ihr = `${one}t`) => [one, second, one, plural, ihr, plural];
const make = (infinitive, present, preterite, participle, auxiliary = 'haben', note = '') => ({
  infinitive,
  present: toForms(present),
  preterite: toForms(preterite),
  participle,
  auxiliary,
  note,
});

const verbs = [];
const add = (infinitive, present, preterite, participle, auxiliary = 'haben', note = '') => {
  verbs.push(make(infinitive, present, preterite, participle, auxiliary, note));
};

// Основные формы хранятся для каждого лица. Так подсказка не ограничивается
// инфинитивом: она помогает разобрать и спряжённую форму в готовом ответе.
add('sein', ['bin', 'bist', 'ist', 'sind', 'seid', 'sind'], past('war', 'waren'), 'gewesen', 'sein');
add('haben', ['habe', 'hast', 'hat', 'haben', 'habt', 'haben'], past('hatte', 'hatten'), 'gehabt');
add('werden', ['werde', 'wirst', 'wird', 'werden', 'werdet', 'werden'], past('wurde', 'wurden'), 'geworden', 'sein');
add('können', ['kann', 'kannst', 'kann', 'können', 'könnt', 'können'], past('konnte', 'konnten'), 'gekonnt');
add('müssen', ['muss', 'musst', 'muss', 'müssen', 'müsst', 'müssen'], past('musste', 'mussten'), 'gemusst');
add('dürfen', ['darf', 'darfst', 'darf', 'dürfen', 'dürft', 'dürfen'], past('durfte', 'durften'), 'gedurft');
add('sollen', ['soll', 'sollst', 'soll', 'sollen', 'sollt', 'sollen'], past('sollte', 'sollten'), 'gesollt');
add('wollen', ['will', 'willst', 'will', 'wollen', 'wollt', 'wollen'], past('wollte', 'wollten'), 'gewollt');
add('mögen', ['möchte', 'möchtest', 'möchte', 'möchten', 'möchtet', 'möchten'], past('mochte', 'mochten', 'mochtest', 'mochtet'), 'gemocht');
add('wissen', ['weiß', 'weißt', 'weiß', 'wissen', 'wisst', 'wissen'], past('wusste', 'wussten'), 'gewusst');
// Имперсональный глагол: используются только формы es.
add('geschehen', [null, null, 'geschieht', null, null, null], [null, null, 'geschah', null, null, null], 'geschehen', 'sein', 'Только форма es: es geschieht / es geschah.');

// Базовые сильные глаголы. Отдельные записи нужны также для
// распознавания отделяемых глаголов вроде anrufen и aufnehmen.
add('tun', ['tue', 'tust', 'tut', 'tun', 'tut', 'tun'], past('tat', 'taten', 'tatest', 'tatet'), 'getan');
add('gehen', ['gehe', 'gehst', 'geht', 'gehen', 'geht', 'gehen'], past('ging', 'gingen'), 'gegangen', 'sein');
add('fahren', ['fahre', 'fährst', 'fährt', 'fahren', 'fahrt', 'fahren'], past('fuhr', 'fuhren'), 'gefahren', 'sein', 'При движении обычно Perfekt с sein; при управлении транспортным средством возможен haben.');
add('steigen', ['steige', 'steigst', 'steigt', 'steigen', 'steigt', 'steigen'], past('stieg', 'stiegen'), 'gestiegen', 'sein');
add('kommen', ['komme', 'kommst', 'kommt', 'kommen', 'kommt', 'kommen'], past('kam', 'kamen'), 'gekommen', 'sein');
add('bleiben', ['bleibe', 'bleibst', 'bleibt', 'bleiben', 'bleibt', 'bleiben'], past('blieb', 'blieben'), 'geblieben', 'sein');
add('essen', ['esse', 'isst', 'isst', 'essen', 'esst', 'essen'], past('aß', 'aßen', 'aßt', 'aßt'), 'gegessen');
add('trinken', ['trinke', 'trinkst', 'trinkt', 'trinken', 'trinkt', 'trinken'], past('trank', 'tranken'), 'getrunken');
add('helfen', ['helfe', 'hilfst', 'hilft', 'helfen', 'helft', 'helfen'], past('half', 'halfen'), 'geholfen');
add('beginnen', ['beginne', 'beginnst', 'beginnt', 'beginnen', 'beginnt', 'beginnen'], past('begann', 'begannen'), 'begonnen');
add('sprechen', ['spreche', 'sprichst', 'spricht', 'sprechen', 'sprecht', 'sprechen'], past('sprach', 'sprachen'), 'gesprochen');
add('lesen', ['lese', 'liest', 'liest', 'lesen', 'lest', 'lesen'], past('las', 'lasen', 'lasest', 'last'), 'gelesen');
add('schreiben', ['schreibe', 'schreibst', 'schreibt', 'schreiben', 'schreibt', 'schreiben'], past('schrieb', 'schrieben'), 'geschrieben');
add('finden', ['finde', 'findest', 'findet', 'finden', 'findet', 'finden'], past('fand', 'fanden', 'fandest', 'fandet'), 'gefunden');
add('geben', ['gebe', 'gibst', 'gibt', 'geben', 'gebt', 'geben'], past('gab', 'gaben'), 'gegeben');
add('nehmen', ['nehme', 'nimmst', 'nimmt', 'nehmen', 'nehmt', 'nehmen'], past('nahm', 'nahmen'), 'genommen');
add('sehen', ['sehe', 'siehst', 'sieht', 'sehen', 'seht', 'sehen'], past('sah', 'sahen'), 'gesehen');
add('bitten', ['bitte', 'bittest', 'bittet', 'bitten', 'bittet', 'bitten'], past('bat', 'baten', 'batest', 'batet'), 'gebeten');
add('rufen', ['rufe', 'rufst', 'ruft', 'rufen', 'ruft', 'rufen'], past('rief', 'riefen'), 'gerufen');
add('verstehen', ['verstehe', 'verstehst', 'versteht', 'verstehen', 'versteht', 'verstehen'], past('verstand', 'verstanden', 'verstandest', 'verstandet'), 'verstanden');
add('unterschreiben', ['unterschreibe', 'unterschreibst', 'unterschreibt', 'unterschreiben', 'unterschreibt', 'unterschreiben'], past('unterschrieb', 'unterschrieben'), 'unterschrieben');
add('verschreiben', ['verschreibe', 'verschreibst', 'verschreibt', 'verschreiben', 'verschreibt', 'verschreiben'], past('verschrieb', 'verschrieben'), 'verschrieben');
add('verbinden', ['verbinde', 'verbindest', 'verbindet', 'verbinden', 'verbindet', 'verbinden'], past('verband', 'verbanden', 'verbandest', 'verbandet'), 'verbunden');
add('entlassen', ['entlasse', 'entlässt', 'entlässt', 'entlassen', 'entlasst', 'entlassen'], past('entließ', 'entließen', 'entließest', 'entließt'), 'entlassen');
add('erhalten', ['erhalte', 'erhältst', 'erhält', 'erhalten', 'erhaltet', 'erhalten'], past('erhielt', 'erhielten', 'erhieltst', 'erhieltet'), 'erhalten');
add('betragen', ['betrage', 'beträgst', 'beträgt', 'betragen', 'betragt', 'betragen'], past('betrug', 'betrugen'), 'betragen');
add('überweisen', ['überweise', 'überweist', 'überweist', 'überweisen', 'überweist', 'überweisen'], past('überwies', 'überwiesen', 'überwiesest', 'überwiest'), 'überwiesen');
add('vertragen', ['vertrage', 'verträgst', 'verträgt', 'vertragen', 'vertragt', 'vertragen'], past('vertrug', 'vertrugen'), 'vertragen');
add('erbrechen', ['erbreche', 'erbrichst', 'erbricht', 'erbrechen', 'erbrecht', 'erbrechen'], past('brach', 'brachen'), 'erbrochen');
add('tragen', ['trage', 'trägst', 'trägt', 'tragen', 'tragt', 'tragen'], past('trug', 'trugen'), 'getragen');
add('schließen', ['schließe', 'schließt', 'schließt', 'schließen', 'schließt', 'schließen'], past('schloss', 'schlossen', 'schlossest', 'schlosst'), 'geschlossen');
add('ziehen', ['ziehe', 'ziehst', 'zieht', 'ziehen', 'zieht', 'ziehen'], past('zog', 'zogen'), 'gezogen');
add('halten', ['halte', 'hältst', 'hält', 'halten', 'haltet', 'halten'], past('hielt', 'hielten', 'hieltst', 'hieltet'), 'gehalten');
add('verlieren', ['verliere', 'verlierst', 'verliert', 'verlieren', 'verliert', 'verlieren'], past('verlor', 'verloren'), 'verloren');
add('vergessen', ['vergesse', 'vergisst', 'vergisst', 'vergessen', 'vergesst', 'vergessen'], past('vergaß', 'vergaßen', 'vergaßest', 'vergaßt'), 'vergessen');
// stehen / liegen / sitzen — состояния без движения: Perfekt с haben
// (hat gestanden, hat gelegen, hat gesessen), хотя смысл «нахождения» сбивает.
add('stehen', ['stehe', 'stehst', 'steht', 'stehen', 'steht', 'stehen'], past('stand', 'standen', 'standest', 'standet'), 'gestanden');
add('liegen', ['liege', 'liegst', 'liegt', 'liegen', 'liegt', 'liegen'], past('lag', 'lagen'), 'gelegen');
add('sitzen', ['sitze', 'sitzt', 'sitzt', 'sitzen', 'sitzt', 'sitzen'], past('saß', 'saßen', 'saßt', 'saßt'), 'gesessen');
add('lassen', ['lasse', 'lässt', 'lässt', 'lassen', 'lasst', 'lassen'], past('ließ', 'ließen', 'ließest', 'ließt'), 'gelassen');
add('schlafen', ['schlafe', 'schläfst', 'schläft', 'schlafen', 'schlaft', 'schlafen'], past('schlief', 'schliefen'), 'geschlafen');
add('messen', ['messe', 'misst', 'misst', 'messen', 'messt', 'messen'], past('maß', 'maßen', 'maßest', 'maßt'), 'gemessen');
add('wiegen', ['wiege', 'wiegst', 'wiegt', 'wiegen', 'wiegt', 'wiegen'], past('wog', 'wogen'), 'gewogen');
add('heißen', ['heiße', 'heißt', 'heißt', 'heißen', 'heißt', 'heißen'], past('hieß', 'hießen', 'hießest', 'hießt'), 'geheißen');
add('empfehlen', ['empfehle', 'empfiehlst', 'empfiehlt', 'empfehlen', 'empfehlt', 'empfehlen'], past('empfahl', 'empfahlen'), 'empfohlen');
add('kennen', ['kenne', 'kennst', 'kennt', 'kennen', 'kennt', 'kennen'], past('kannte', 'kannten'), 'gekannt');
add('nennen', ['nenne', 'nennst', 'nennt', 'nennen', 'nennt', 'nennen'], past('nannte', 'nannten'), 'genannt');
add('bringen', ['bringe', 'bringst', 'bringt', 'bringen', 'bringt', 'bringen'], past('brachte', 'brachten', 'brachtest', 'brachtet'), 'gebracht');
add('treten', ['trete', 'trittst', 'tritt', 'treten', 'tretet', 'treten'], past('trat', 'traten', 'tratest', 'tratet'), 'getreten');
add('raten', ['rate', 'rätst', 'rät', 'raten', 'ratet', 'raten'], past('riet', 'rieten', 'rietest', 'rietet'), 'geraten');

const addSeparable = (infinitive, baseInfinitive, prefix, participle, auxiliary = 'haben', note = '') => {
  const base = verbs.find((verb) => verb.infinitive === baseInfinitive);
  if (!base) throw new Error(`Не найден базовый глагол: ${baseInfinitive}`);
  const present = VERB_PRONOUNS.map((pronoun) => `${base.present[pronoun]} ${prefix}`);
  const preterite = VERB_PRONOUNS.map((pronoun) => `${base.preterite[pronoun]} ${prefix}`);
  verbs.push({
    ...make(infinitive, present, preterite, participle, auxiliary, note || `Отделяемый глагол: приставка «${prefix}» в спряжённых формах уходит в конец.`),
    separable: true,
    base: baseInfinitive,
    prefix,
  });
};

addSeparable('anrufen', 'rufen', 'an', 'angerufen');
addSeparable('abraten', 'raten', 'ab', 'abgeraten');
addSeparable('auftreten', 'treten', 'auf', 'aufgetreten', 'sein', 'При возникновении симптомов Perfekt с sein; при открывании двери возможен haben.');
addSeparable('eintreten', 'treten', 'ein', 'eingetreten', 'sein', 'При наступлении или входе часто с sein; в других значениях возможен haben.');
addSeparable('aufrufen', 'rufen', 'auf', 'aufgerufen');
addSeparable('aufstehen', 'stehen', 'auf', 'aufgestanden', 'sein');
addSeparable('aufnehmen', 'nehmen', 'auf', 'aufgenommen');
addSeparable('abnehmen', 'nehmen', 'ab', 'abgenommen');
addSeparable('einnehmen', 'nehmen', 'ein', 'eingenommen');
addSeparable('übernehmen', 'nehmen', 'über', 'übernommen');
addSeparable('einsteigen', 'steigen', 'ein', 'eingestiegen', 'sein');
addSeparable('aussteigen', 'steigen', 'aus', 'ausgestiegen', 'sein');
addSeparable('umsteigen', 'steigen', 'um', 'umgestiegen', 'sein');
addSeparable('auftragen', 'tragen', 'auf', 'aufgetragen');
addSeparable('eintragen', 'tragen', 'ein', 'eingetragen');
addSeparable('aufschreiben', 'schreiben', 'auf', 'aufgeschrieben');
addSeparable('einsehen', 'sehen', 'ein', 'eingesehen');
addSeparable('durchfahren', 'fahren', 'durch', 'durchgefahren', 'sein');
addSeparable('ausschließen', 'schließen', 'aus', 'ausgeschlossen');
// ausziehen двойной: переезд — ist ausgezogen, снятая одежда — hat ausgezogen.
addSeparable('ausziehen', 'ziehen', 'aus', 'ausgezogen', 'sein/haben');
addSeparable('wehtun', 'tun', 'weh', 'wehgetan');
addSeparable('leidtun', 'tun', 'leid', 'leidgetan');

// «übergeben» бывает и нераздельным (übergibt), и отделяемым (gibt … über).
// Основной записью оставляем нераздельный вариант, а extraForms добавляем
// для распознавания отделяемого варианта в предложении.
const gebenBase = verbs.find((verb) => verb.infinitive === 'geben');
const uebergeben = make(
  'übergeben',
  ['übergebe', 'übergibst', 'übergibt', 'übergeben', 'übergebt', 'übergeben'],
  past('übergab', 'übergaben'),
  'übergeben',
  'haben',
  'Также возможна отделяемая форма: gebe … über, gab … über.',
);
Object.assign(uebergeben, {
  separable: true,
  base: 'geben',
  prefix: 'über',
  extraForms: [
    ...VERB_PRONOUNS.map((pronoun) => `${gebenBase.present[pronoun]} über`),
    ...VERB_PRONOUNS.map((pronoun) => `${gebenBase.preterite[pronoun]} über`),
  ],
});
verbs.push(uebergeben);

export const IRREGULAR_VERBS = verbs;
const byInfinitive = new Map(verbs.map((verb) => [norm(verb.infinitive), verb]));

// Перевод для глаголов, которых ещё нет в словаре. Словарные карточки
// имеют приоритет: например, «wehtun» там указан в медицинском контексте.
const FALLBACK_TRANSLATIONS = {
  werden: 'становиться / быть', geschehen: 'происходить', tun: 'делать',
  steigen: 'подниматься / повышаться', tragen: 'носить', 'schließen': 'закрывать',
  ziehen: 'тянуть', halten: 'держать / останавливаться', verlieren: 'терять',
  vergessen: 'забывать', stehen: 'стоять', liegen: 'лежать', sitzen: 'сидеть',
  lassen: 'оставлять / позволять', schlafen: 'спать', heißen: 'называться',
  empfehlen: 'рекомендовать', kennen: 'знать / быть знакомым', nennen: 'называть',
  bringen: 'приносить', treten: 'наступать / входить', raten: 'советовать / угадывать',
  abraten: 'отговаривать', auftreten: 'возникать', eintreten: 'входить / наступать',
  aufrufen: 'вызывать / открывать', aufstehen: 'вставать', ausschließen: 'исключать',
  ausziehen: 'выезжать / снимать', leidtun: 'сожалеть',
};
const fallbackTranslations = new Map(
  Object.entries(FALLBACK_TRANSLATIONS).map(([infinitive, translation]) => [norm(infinitive), translation]),
);
const vocabTranslations = new Map();
for (const entry of VOCAB) {
  if (entry.type !== 'verb' || !entry.de) continue;
  const key = norm(entry.de);
  if (key && !vocabTranslations.has(key)) vocabTranslations.set(key, entry.ru);
}

export function getVerbTranslation(infinitive) {
  const key = norm(infinitive);
  return vocabTranslations.get(key) || fallbackTranslations.get(key) || '';
}

export function getVerbForms(infinitive) {
  return byInfinitive.get(norm(infinitive)) || null;
}

const WORD_RE = /[A-Za-zÄÖÜäöüß]+/g;
const tokensOf = (text) => [...String(text ?? '').matchAll(WORD_RE)].map((match) => ({
  raw: match[0],
  key: norm(match[0]),
  start: match.index,
  end: match.index + match[0].length,
}));

const addAlias = (map, key, verb) => {
  if (!key) return;
  const list = map.get(key) || [];
  if (!list.includes(verb)) list.push(verb);
  map.set(key, list);
};

const singleAliases = new Map();
const sequenceAliases = new Map();
for (const verb of verbs) {
  const forms = [
    verb.infinitive,
    ...VERB_PRONOUNS.map((pronoun) => verb.present[pronoun]),
    ...VERB_PRONOUNS.map((pronoun) => verb.preterite[pronoun]),
    verb.participle,
    ...(verb.extraForms || []),
  ];
  for (const form of forms) {
    if (!form) continue;
    const parts = tokensOf(form).map((token) => token.key);
    if (parts.length === 1) addAlias(singleAliases, parts[0], verb);
    // Разнесённые формы отделяемых глаголов проверяются compoundByBaseForm
    // вместе с позицией приставки; иначе «fahre durch die Stadt» ложно
    // распознаётся как durchfahren только по двум соседним словам.
    else if (parts.length > 1 && !verb.separable) addAlias(sequenceAliases, parts.join(' '), verb);
  }
}

// Для отделяемого глагола форма может быть разнесена по предложению:
// «Ich rufe den Oberarzt an». Сопоставляем базовую форму с приставкой,
// но значок ставим непосредственно после глагола, а не после всей фразы.
const compoundByBaseForm = new Map();
for (const verb of verbs.filter((item) => item.separable)) {
  const base = getVerbForms(verb.base);
  if (!base) continue;
  for (const pronoun of VERB_PRONOUNS) {
    for (const form of [base.present[pronoun], base.preterite[pronoun]]) {
      if (!form) continue;
      const parts = tokensOf(form).map((token) => token.key);
      if (parts.length === 1) addAlias(compoundByBaseForm, parts[0], verb);
    }
  }
}

const hasPrefixAhead = (raw, tokens, index, prefix) => {
  const prefixKey = norm(prefix);
  for (let i = index + 1; i < Math.min(tokens.length, index + 17); i++) {
    const between = raw.slice(tokens[i - 1].end, tokens[i].start);
    if (/[.!?;:,]/.test(between) || /\n/.test(between)) return false;
    if (tokens[i].key !== prefixKey) continue;
    // В отделяемом глаголе приставка стоит в конце Main Clause:
    // «rufe … an», но не предлог «durch die Stadt».
    const after = raw.slice(tokens[i].end);
    const boundary = after.search(/[.!?;:,]|\n/);
    const tail = boundary >= 0 ? after.slice(0, boundary) : after;
    if (!/[A-Za-zÄÖÜäöüß]/.test(tail)) return true;
  }
  return false;
};

// Существительные из корпуса помогают не путать «Essen» с «essen» и
// «Erbrechen» с глаголом. Форма после местоимения остаётся глагольной:
// «Essen Sie…» — повелительное «ешьте».
const NOUN_KEYS = new Set();
for (const entry of VOCAB) {
  const values = entry.type === 'noun' ? [entry.stem, entry.plural] : [entry.de];
  for (const value of values) {
    if (!value || value === '-') continue;
    const words = [...String(value).matchAll(WORD_RE)];
    // В существительных форма может быть в начале («die Stadt»), а в
    // фразах достаточно учитывать заглавные слова после первого: «vor dem Essen».
    words.forEach((match, index) => {
      if (entry.type !== 'noun' && index === 0) return;
      if (!/^[A-ZÄÖÜ]/.test(match[0])) return;
      const key = norm(match[0]);
      if (key) NOUN_KEYS.add(key);
    });
  }
}
const SUBJECT_AFTER_VERB = new Set(['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'das', 'jemand', 'niemand', 'wer', 'was']);

/** Находит неправильные глаголы и их формы в обычном тексте без HTML. */
export function findVerbFormsInText(text) {
  const raw = String(text ?? '');
  const tokens = tokensOf(raw);
  const found = [];
  for (let i = 0; i < tokens.length; i++) {
    const key = tokens[i].key;
    const before = raw.slice(0, tokens[i].start);
    const sentenceStart = i === 0 || /[.!?…:]\s*["'„“]*$/.test(before) || /\n\s*$/.test(before);
    const nextKey = tokens[i + 1]?.key;
    const followsSubject = SUBJECT_AFTER_VERB.has(nextKey);
    // В середине предложения большая буква обычно указывает на существительное:
    // «vor dem Essen», «Durchfall oder Erbrechen». Прямая речь после кавычек — исключение.
    if (/^[A-ZÄÖÜ]/.test(tokens[i].raw) && !sentenceStart && !followsSubject) continue;
    if (/^[A-ZÄÖÜ]/.test(tokens[i].raw) && NOUN_KEYS.has(key) && !followsSubject) continue;
    // «bitte» — частица «пожалуйста», а не обязательно форма «ich bitte».
    if (key === 'bitte') {
      const previousToken = tokens[i - 1];
      const previous = previousToken?.key;
      const between = previousToken ? raw.slice(previousToken.end, tokens[i].start) : '';
      if (!previous || !['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr'].includes(previous) || /[,;:!?.]/.test(between)) continue;
    }
    let candidates = [...(singleAliases.get(key) || [])];
    const next = tokens[i + 1];
    if (next) {
      const adjacent = sequenceAliases.get(`${key} ${next.key}`) || [];
      if (adjacent.length) candidates = adjacent;
      else {
        const compound = (compoundByBaseForm.get(key) || [])
          .find((verb) => hasPrefixAhead(raw, tokens, i, verb.prefix));
        if (compound) candidates = [compound];
      }
    }
    if (!candidates.length) continue;
    found.push({
      verb: candidates[0],
      start: tokens[i].start,
      end: tokens[i].end,
      tokenIndex: i,
      text: tokens[i].raw,
    });
  }
  return found;
}
