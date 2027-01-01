import { VOCAB } from './index.js';
import { articleHintFor } from '../articleHint.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pickOptions = (correct, pool, count = 4) => {
  const others = shuffle([...new Set(pool)].filter((x) => x !== correct));
  return shuffle([correct, ...others.slice(0, Math.max(1, count - 1))]);
};

const ARTICLE_NOUNS = VOCAB.filter((e) => e.type === 'noun' && !e.pluralOnly && ['der', 'die', 'das'].includes(e.article));
const PLURAL_NOUNS = VOCAB.filter((e) => e.type === 'noun' && !e.pluralOnly && e.plural && e.plural !== '-' && e.plural !== e.stem);
const BARE_NOUNS = VOCAB.filter((e) => e.type === 'noun' && !e.pluralOnly && !e.hasAdj && !e.weak && !e.bareAkkAmbiguous && ['der', 'die', 'das'].includes(e.article));
const WEAK_SINGULAR_NOUNS = VOCAB.filter((e) => e.type === 'noun' && e.weak && !e.mixedWeak && !e.hasAdj && !e.pluralOnly && e.article === 'der');

const weakForm = (stem) => (stem.endsWith('e') ? `${stem}n` : `${stem}en`);

const SEIN_FORMS = { ich: 'bin', du: 'bist', er: 'ist', sie: 'ist', es: 'ist', wir: 'sind', ihr: 'seid', Sie: 'sind', 'sie (мн.)': 'sind' };

const HABEN_FRAMES = [
  { p: 'Ich ___ Fieber.', a: 'habe', ru: 'У меня температура.', speak: 'Ich habe Fieber.' },
  { p: 'Der Patient ___ Schmerzen.', a: 'hat', ru: 'У пациента боли.', speak: 'Der Patient hat Schmerzen.' },
  { p: 'Sie ___ einen Termin.', a: 'haben', ru: 'У вас есть запись?', speak: 'Sie haben einen Termin.' },
  { p: 'Wir ___ keine Allergien.', a: 'haben', ru: 'У нас нет аллергии.', speak: 'Wir haben keine Allergien.' },
  { p: 'Du ___ eine Versicherungskarte.', a: 'hast', ru: 'У тебя есть карта страховки.', speak: 'Du hast eine Versicherungskarte.' },
  { p: 'Ihr ___ heute einen Termin.', a: 'habt', ru: 'У вас сегодня запись.', speak: 'Ihr habt heute einen Termin.' },
  { p: 'Die Schwester ___ das Rezept.', a: 'hat', ru: 'У медсестры есть рецепт.', speak: 'Die Schwester hat das Rezept.' },
  { p: 'Ich ___ keine Allergien.', a: 'habe', ru: 'У меня нет аллергии.', speak: 'Ich habe keine Allergien.' },
  { p: '___ Sie Fieber?', a: 'Haben', ru: 'У вас есть температура?', speak: 'Haben Sie Fieber?' },
  { p: '___ du Schmerzen?', a: 'Hast', ru: 'У тебя есть боли?', speak: 'Hast du Schmerzen?' },
];

const WEAK_AKK_EXTRA = [
  {
    prompt: 'Ich untersuche ___ Patienten.',
    sub: 'Я осматриваю пациента (слабое склонение).',
    options: ['den', 'der', 'dem', 'die'],
    answer: 'den',
    explanation: 'der Patient — слабое существительное мужского рода: в Akkusativ — den Patienten.',
    speakAnswer: 'Ich untersuche den Patienten.',
  },
  {
    prompt: 'Wir behandeln den verletzten ___.',
    sub: 'Мы лечим пострадавшего (der Verletzte).',
    options: ['Verletzten', 'Verletzte', 'Verletztes', 'Verletzter'],
    answer: 'Verletzten',
    explanation: 'der Verletzte склоняется как слабое существительное: в Akkusativ — den Verletzten.',
    speakAnswer: 'Wir behandeln den verletzten Verletzten.',
  },
];

const DATIV_EXTRA = [
  {
    prompt: 'Ich spreche mit ___ Kollegen.',
    sub: 'Я разговариваю с коллегами (мн. число).',
    options: ['den', 'dem', 'der', 'die'],
    answer: 'den',
    explanation: 'Во множественном числе в Dativ артикль den, а к существительному добавляется -n: mit den Kollegen.',
    speakAnswer: 'Ich spreche mit den Kollegen.',
  },
  {
    prompt: 'Der Patient liegt in ___ Station.',
    sub: 'Пациент лежит в отделении.',
    options: ['der', 'die', 'dem', 'das'],
    answer: 'der',
    explanation: 'die Station (женский род) после in (где?) требует Dativ: in der Station.',
    speakAnswer: 'Der Patient liegt in der Station.',
  },
  {
    prompt: 'Ich warte in ___ Wartezimmer.',
    sub: 'Я жду в зале ожидания.',
    options: ['dem', 'das', 'der', 'den'],
    answer: 'dem',
    explanation: 'das Wartezimmer (средний род) после in (где?) требует Dativ: in dem Wartezimmer (сокращённо im Wartezimmer).',
    speakAnswer: 'Ich warte im Wartezimmer.',
  },
  {
    prompt: 'Wir sind heute bei ___ Hausarzt.',
    sub: 'Мы сегодня у терапевта.',
    options: ['dem', 'den', 'der', 'das'],
    answer: 'dem',
    explanation: 'der Hausarzt (мужской род) после bei требует Dativ: bei dem Hausarzt (сокращённо beim Hausarzt).',
    speakAnswer: 'Wir sind heute beim Hausarzt.',
  },
  {
    prompt: 'Ich arbeite in ___ Klinik.',
    sub: 'Я работаю в клинике.',
    options: ['der', 'die', 'das', 'dem'],
    answer: 'der',
    explanation: 'die Klinik (женский род) после in (где?) требует Dativ: in der Klinik.',
    speakAnswer: 'Ich arbeite in der Klinik.',
  },
  {
    prompt: 'Ich gehe zu ___ Ärztin.',
    sub: 'Я иду к врачу (жен.).',
    options: ['der', 'die', 'dem', 'den'],
    answer: 'der',
    explanation: 'die Ärztin после zu требует Dativ: zu der Ärztin (сокращённо zur Ärztin).',
    speakAnswer: 'Ich gehe zur Ärztin.',
  },
  {
    prompt: 'Ich spreche mit dem ___.',
    sub: 'Я разговариваю с пациентом (слабое склонение).',
    options: ['Patienten', 'Patient', 'Patients', 'Patientin'],
    answer: 'Patienten',
    explanation: 'der Patient — слабое существительное мужского рода: в Dativ — dem Patienten.',
    speakAnswer: 'Ich spreche mit dem Patienten.',
  },
];

const NEGATION_CASES = [
  { p: 'Ich habe ___ Schmerzen.', a: 'keine', explain: 'Перед существительным во мн. числе (Schmerzen) → keine.', ru: 'У меня нет болей.' },
  { p: 'Ich habe ___ Termin.', a: 'keinen', explain: 'der Termin в винительном падеже (Akkusativ) → keinen.', ru: 'У меня нет записи.' },
  { p: 'Ich verstehe ___.', a: 'nicht', explain: 'Отрицание глагола → nicht.', ru: 'Я не понимаю.' },
  { p: 'Das ist ___ gut.', a: 'nicht', explain: 'Отрицание прилагательного → nicht.', ru: 'Это не хорошо.' },
  { p: 'Der Patient hat ___ Fieber.', a: 'kein', explain: 'Перед существительным среднего рода (das Fieber) → kein.', ru: 'У пациента нет температуры.' },
  { p: 'Wir haben ___ Allergien.', a: 'keine', explain: 'Перед существительным во мн. числе (Allergien) → keine.', ru: 'У нас нет аллергии.' },
  { p: 'Das ist ___ Problem.', a: 'kein', explain: 'Перед существительным среднего рода (das Problem) → kein.', ru: 'Это не проблема.' },
  { p: 'Ich brauche ___ Ausweis.', a: 'keinen', explain: 'der Ausweis в винительном падеже (Akkusativ) → keinen.', ru: 'Мне не нужно удостоверение.' },
  { p: 'Sie hat heute ___ Zeit.', a: 'keine', explain: 'Перед существительным женского рода (die Zeit) → keine.', ru: 'У неё сегодня нет времени.' },
  { p: 'Der Befund ist ___ pathologisch.', a: 'nicht', explain: 'Отрицание прилагательного (pathologisch) → nicht.', ru: 'Заключение не патологическое.' },
  { p: 'Er kommt heute ___.', a: 'nicht', explain: 'Отрицание обстоятельства / глагола → nicht.', ru: 'Он сегодня не придёт.' },
  { p: 'Ich bin ___ Arzt.', a: 'kein', explain: 'Перед существительным профессии без артикля (das/der Arzt) → kein.', ru: 'Я не врач.' },
];

const MODALS = {
  können: { forms: { ich: 'kann', du: 'kannst', er: 'kann', wir: 'können', ihr: 'könnt', Sie: 'können' }, pool: ['kann', 'kannst', 'können', 'könnt'] },
  müssen: { forms: { ich: 'muss', du: 'musst', er: 'muss', wir: 'müssen', ihr: 'müsst', Sie: 'müssen' }, pool: ['muss', 'musst', 'müssen', 'müsst'] },
  dürfen: { forms: { ich: 'darf', du: 'darfst', er: 'darf', wir: 'dürfen', ihr: 'dürft', Sie: 'dürfen' }, pool: ['darf', 'darfst', 'dürfen', 'dürft'] },
  sollen: { forms: { ich: 'soll', du: 'sollst', er: 'soll', wir: 'sollen', ihr: 'sollt', Sie: 'sollen' }, pool: ['soll', 'sollst', 'sollen', 'sollt'] },
  wollen: { forms: { ich: 'will', du: 'willst', er: 'will', wir: 'wollen', ihr: 'wollt', Sie: 'wollen' }, pool: ['will', 'willst', 'wollen', 'wollt'] },
};

const CLEAN_MODAL_FRAMES = [
  { verb: 'können', pron: 'ich', tail: 'kaum Deutsch sprechen', ru: 'Я почти не могу говорить по-немецки.' },
  { verb: 'können', pron: 'Sie', tail: 'mich fragen', ru: 'Вы можете меня спросить.' },
  { verb: 'können', pron: 'wir', tail: 'Ihnen sofort helfen', ru: 'Мы можем вам сразу помочь.' },
  { verb: 'können', pron: 'du', tail: 'die Tablette mit Wasser einnehmen', ru: 'Ты можешь принять таблетку с водой.' },
  { verb: 'müssen', pron: 'ich', tail: 'den Blutdruck messen', ru: 'Я должен измерить давление.' },
  { verb: 'müssen', pron: 'er', tail: 'nüchtern bleiben', ru: 'Он должен оставаться натощак.' },
  { verb: 'müssen', pron: 'Sie', tail: 'die Tablette einnehmen', ru: 'Вы должны принять таблетку.' },
  { verb: 'müssen', pron: 'wir', tail: 'ein EKG schreiben', ru: 'Мы должны сделать ЭКГ.' },
  { verb: 'dürfen', pron: 'ich', tail: 'Sie kurz untersuchen', q: true, ru: 'Можно я вас быстро осмотрю?' },
  { verb: 'dürfen', pron: 'wir', tail: 'hier nicht rauchen', ru: 'Нам здесь нельзя курить.' },
  { verb: 'dürfen', pron: 'du', tail: 'das Medikament nicht absetzen', ru: 'Тебе нельзя отменять препарат.' },
  { verb: 'sollen', pron: 'ich', tail: 'morgen zur Kontrolle kommen', q: true, ru: 'Я должен прийти завтра на контроль?' },
  { verb: 'sollen', pron: 'er', tail: 'im Bett bleiben', ru: 'Он должен оставаться в постели.' },
  { verb: 'sollen', pron: 'Sie', tail: 'dreimal täglich einnehmen', ru: 'Вам следует принимать три раза в день.' },
  { verb: 'wollen', pron: 'ich', tail: 'Deutsch lernen', ru: 'Я хочу учить немецкий.' },
  { verb: 'wollen', pron: 'wir', tail: 'Ihnen einen Termin geben', ru: 'Мы хотим дать вам запись.' },
];

// [инфинитив, форма вспом. глагола, причастие II, предложение DE, перевод RU, тип aux]
const PERFEKT = [
  ['arbeiten', 'habe', 'gearbeitet', 'Ich habe heute gearbeitet.', 'Я сегодня работал(а).', 'haben'],
  ['fragen', 'habe', 'gefragt', 'Ich habe den Patienten gefragt.', 'Я спросил(а) пациента.', 'haben'],
  ['untersuchen', 'hat', 'untersucht', 'Der Arzt hat den Bauch untersucht.', 'Врач осмотрел живот.', 'haben'],
  ['verschreiben', 'hat', 'verschrieben', 'Sie hat ein Medikament verschrieben.', 'Она назначила лекарство.', 'haben'],
  ['nehmen', 'habe', 'genommen', 'Ich habe eine Tablette genommen.', 'Я принял(а) таблетку.', 'haben'],
  ['gehen', 'ist', 'gegangen', 'Der Patient ist nach Hause gegangen.', 'Пациент ушёл домой.', 'sein'],
  ['kommen', 'ist', 'gekommen', 'Der Notarzt ist gekommen.', 'Врач скорой приехал.', 'sein'],
  ['schreiben', 'habe', 'geschrieben', 'Ich habe den Arztbrief geschrieben.', 'Я написал(а) выписной эпикриз.', 'haben'],
  ['sagen', 'hat', 'gesagt', 'Die Schwester hat es gesagt.', 'Медсестра это сказала.', 'haben'],
  ['helfen', 'hat', 'geholfen', 'Das Medikament hat geholfen.', 'Лекарство помогло.', 'haben'],
  ['messen', 'hat', 'gemessen', 'Die Pflegekraft hat den Blutdruck gemessen.', 'Медсестра измерила давление.', 'haben'],
  ['bleiben', 'ist', 'geblieben', 'Der Patient ist im Krankenhaus geblieben.', 'Пациент остался в больнице.', 'sein'],
  ['ankommen', 'ist', 'angekommen', 'Der Rettungswagen ist angekommen.', 'Машина скорой помощи приехала.', 'sein'],
  ['einnehmen', 'hat', 'eingenommen', 'Der Patient hat die Tablette eingenommen.', 'Пациент принял таблетку.', 'haben'],
];

const BLEIBEN_VARIANTS = [
  { p: 'Heute ___ ich im Krankenhaus.', a: 'arbeite', opts: ['arbeite', 'arbeitet', 'arbeiten'], ex: 'Heute arbeite ich im Krankenhaus.', ru: 'Сегодня я работаю в больнице.' },
  { p: 'Morgen ___ ich einen Termin.', a: 'habe', opts: ['habe', 'hat', 'haben'], ex: 'Morgen habe ich einen Termin.', ru: 'Завтра у меня запись.' },
  { p: 'Jetzt ___ der Arzt den Patienten.', a: 'untersucht', opts: ['untersucht', 'untersuche', 'untersuchen'], ex: 'Jetzt untersucht der Arzt den Patienten.', ru: 'Сейчас врач осматривает пациента.' },
  { p: 'Seit drei Tagen ___ ich Kopfschmerzen.', a: 'habe', opts: ['habe', 'hat', 'haben'], ex: 'Seit drei Tagen habe ich Kopfschmerzen.', ru: 'У меня головная боль уже три дня.' },
  { p: 'Am Montag ___ der Patient zur Kontrolle.', a: 'kommt', opts: ['kommt', 'komme', 'kommen'], ex: 'Am Montag kommt der Patient zur Kontrolle.', ru: 'В понедельник пациент придёт на контроль.' },
  { p: 'Um acht Uhr ___ die Visite.', a: 'beginnt', opts: ['beginnt', 'beginne', 'beginnen'], ex: 'Um acht Uhr beginnt die Visite.', ru: 'В восемь часов начинается обход.' },
  { p: 'Nach dem Essen ___ Sie die Tablette.', a: 'nehmen', opts: ['nehmen', 'nehme', 'nimmt'], ex: 'Nach dem Essen nehmen Sie die Tablette.', ru: 'После еды вы принимаете таблетку.' },
  { p: 'Hier ___ die Anmeldung.', a: 'ist', opts: ['ist', 'bin', 'sind'], ex: 'Hier ist die Anmeldung.', ru: 'Здесь находится регистратура.' },
  { p: 'Jeden Tag ___ ich Deutsch.', a: 'lerne', opts: ['lerne', 'lernt', 'lernen'], ex: 'Jeden Tag lerne ich Deutsch.', ru: 'Каждый день я учу немецкий.' },
  { p: 'Bei Schmerzen ___ Sie sich sofort.', a: 'melden', opts: ['melden', 'melde', 'meldet'], ex: 'Bei Schmerzen melden Sie sich sofort.', ru: 'При боли вы сразу сообщаете.' },
];

const RULES = [
  {
    id: 'g_article', level: 'A0', title: 'Артикли der / die / das',
    rule: 'У каждого существительного есть род. der — мужской (синий), die — женский (красный), das — средний (зелёный). Множественное число всегда начинается с die. Артикль учите вместе со словом.',
    examples: [['der Arzt — die Ärzte', 'врач'], ['die Schwester — die Schwestern', 'медсестра'], ['das Kind — die Kinder', 'ребёнок']],
    gen: () => {
      const e = pick(ARTICLE_NOUNS);
      const pluralPart = e.plural && e.plural !== '-'
        ? `, мн. число: die ${e.plural}`
        : ', употребляется без множественного числа';
      return {
        prompt: `Выберите артикль: ${e.stem}`,
        sub: e.ru,
        options: shuffle(['der', 'die', 'das']),
        answer: e.article,
        explanation: `${e.article} ${e.stem} (${e.ru})${pluralPart}.`,
        articleHint: articleHintFor(e.stem, e.article),
        speakAnswer: e.de,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_plural', level: 'A1', title: 'Множественное число существительных',
    rule: 'Чаще всего прибавляется -en / -n (die Wunde → die Wunden). Некоторые меняют гласную: der Arzt → die Ärzte, der Zahn → die Zähne, die Hand → die Hände. Не угадывайте — запоминайте форму сразу.',
    examples: [['der Arzt → die Ärzte', 'чередование a → ä'], ['das Kind → die Kinder', 'без чередования'], ['die Hand → die Hände', 'чередование a → ä']],
    gen: () => {
      const e = pick(PLURAL_NOUNS);
      return {
        kind: 'plural',
        lang: 'de',
        prompt: `Напишите множественное число: ${e.article} ${e.stem}`,
        sub: `${e.ru} · можно с «die» или без`,
        answer: `die ${e.plural}`,
        explanation: `${e.article} ${e.stem} → die ${e.plural}`,
        speakAnswer: `${e.article} ${e.stem}, die ${e.plural}`,
        entryId: e.id,
        entry: e,
      };
    },
  },
  {
    id: 'g_sein', level: 'A0', title: 'Глагол sein (быть)',
    rule: 'Спряжение: ich bin, du bist, er/sie/es ist, wir sind, ihr seid, sie/Sie sind. В простом предложении глагол стоит на втором месте.',
    examples: [['Ich bin Arzt.', 'Я врач.'], ['Wir sind im Krankenhaus.', 'Мы в больнице.'], ['Sie ist Patientin.', 'Она пациентка.']],
    gen: () => {
      const pron = pick(Object.keys(SEIN_FORMS));
      const ans = SEIN_FORMS[pron];
      const allForms = ['bin', 'bist', 'ist', 'sind', 'seid'];
      const pronSpoken = pron === 'sie (мн.)' ? 'sie' : pron;
      return {
        prompt: `Вставьте форму «sein»: ${pron} ___`,
        options: pickOptions(ans, allForms, 4),
        answer: ans,
        explanation: `${pron} ${ans} — глагол sein (быть).`,
        speakAnswer: `${pronSpoken} ${ans}`,
      };
    },
  },
  {
    id: 'g_haben', level: 'A0', title: 'Глагол haben и конструкция «у меня есть»',
    rule: 'ich habe, du hast, er/sie/es hat, wir haben, ihr habt, sie/Sie haben. По-немецки «у меня боль» = «Ich habe Schmerzen», «у вас температура?» = «Haben Sie Fieber?».',
    examples: [['Ich habe Kopfschmerzen.', 'У меня головная боль.'], ['Haben Sie Allergien?', 'У вас есть аллергия?'], ['Wir haben einen Termin.', 'У нас есть запись.']],
    gen: () => {
      const c = pick(HABEN_FRAMES);
      const isCapital = /^[A-ZÄÖÜ]/.test(c.a);
      const pool = isCapital ? ['Habe', 'Hast', 'Hat', 'Haben', 'Habt'] : ['habe', 'hast', 'hat', 'haben', 'habt'];
      const full = c.p.replace('___', c.a);
      return {
        prompt: `Выберите форму «haben»: ${c.p}`,
        sub: c.ru,
        options: pickOptions(c.a, pool, 4),
        answer: c.a,
        explanation: `${full} — ${c.ru}`,
        speakAnswer: c.speak,
      };
    },
  },
  {
    id: 'g_akkusativ', level: 'A1', title: 'Винительный падеж (Akkusativ): кого? что?',
    rule: 'При прямом дополнении (кого? что?) меняется только мужской артикль: der → den. die, das не меняются. Ср.: «der Patient» → «Ich untersuche den Patienten».',
    examples: [['Ich untersuche den Patienten.', 'Я осматриваю пациента.'], ['Ich nehme die Tablette.', 'Я принимаю таблетку.'], ['Ich schreibe das Rezept.', 'Я выписываю рецепт.']],
    gen: () => {
      if (Math.random() < 0.25) {
        const item = pick(WEAK_AKK_EXTRA);
        return { ...item, options: shuffle(item.options) };
      }
      const e = pick(BARE_NOUNS);
      const acc = e.article === 'der' ? 'den' : e.article;
      const verb = pick(['Ich brauche', 'Wir suchen', 'Ich sehe']);
      return {
        prompt: `${verb} ___ ${e.stem}.`,
        sub: `${e.ru} (винительный падеж)`,
        options: shuffle(['der', 'die', 'das', 'den']),
        answer: acc,
        explanation: acc === 'den'
          ? `${verb} den ${e.stem}: мужской род меняет der → den в Akkusativ.`
          : `${verb} ${acc} ${e.stem}: ${acc === 'die' ? 'женский род (die)' : 'средний род (das)'} в Akkusativ не меняется.`,
        speakAnswer: `${verb} ${acc} ${e.stem}`,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_dativ', level: 'A2', title: 'Дательный падеж (Dativ) после mit / in / bei',
    rule: 'После предлогов mit, bei, in (где?) мужской и средний род получают артикль dem, женский — der, множественное — den (+n у существительного). «mit dem Arzt», «in der Station», «mit den Kollegen».',
    examples: [['Ich arbeite mit dem Arzt.', 'Я работаю с врачом.'], ['Der Patient liegt in der Station.', 'Пациент лежит в отделении.'], ['Ich spreche mit den Kollegen.', 'Я говорю с коллегами.']],
    gen: () => {
      if (Math.random() < 0.4) {
        const item = pick(DATIV_EXTRA);
        return { ...item, options: shuffle(item.options) };
      }
      const e = pick(BARE_NOUNS);
      const dat = e.article === 'der' || e.article === 'das' ? 'dem' : 'der';
      const ruleNote = e.article === 'der'
        ? 'мужской род в Dativ получает dem'
        : e.article === 'das'
          ? 'средний род в Dativ получает dem'
          : 'женский род в Dativ получает der';
      return {
        prompt: `Выберите артикль в Dativ: mit ___ ${e.stem}`,
        sub: e.ru,
        options: shuffle(['der', 'dem', 'den', 'das']),
        answer: dat,
        explanation: `mit ${dat} ${e.stem}: после «mit» используется Dativ (${ruleNote}).`,
        speakAnswer: `mit ${dat} ${e.stem}`,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_weak_nouns', level: 'A2', title: 'Слабое склонение мужского рода (n-Deklination)',
    rule: 'Существительные мужского рода, обозначающие людей и профессии (der Patient, der Kollege, der Name), в Akkusativ, Dativ и Genitive получают окончание -en (или -n, если слово уже на -e): «den Patienten», «mit dem Kollegen».',
    examples: [['Ich untersuche den Patienten.', 'Я осматриваю пациента.'], ['Ich spreche mit dem Kollegen.', 'Я говорю с коллегой.'], ['Wie ist Ihr Name? — Meinen Namen ...', 'Как ваше имя? — Моё имя...']],
    gen: () => {
      const e = pick(WEAK_SINGULAR_NOUNS);
      const correct = weakForm(e.stem);
      const isAkk = Math.random() < 0.5;
      const isName = /name$/i.test(e.stem);
      const frame = isName
        ? (isAkk ? pick(['Ich kenne den', 'Wir nennen den', 'Bitte schreiben Sie den']) : pick(['Wir fragen nach dem', 'Ich beginne mit dem']))
        : (isAkk ? pick(['Ich kenne den', 'Wir sehen den', 'Ich untersuche den']) : pick(['Ich spreche mit dem', 'Wir helfen dem', 'Ich danke dem']));
      const caseName = frame.endsWith('den') ? 'Akkusativ' : 'Dativ';
      const optionSet = e.stem.endsWith('e')
        ? [correct, e.stem, `${e.stem}ns`, `${e.stem}s`]
        : [correct, e.stem, `${e.stem}e`, `${e.stem}s`];
      return {
        prompt: `${frame} ___`,
        sub: `${e.de} (${e.ru}) · ${caseName}`,
        options: shuffle(optionSet),
        answer: correct,
        explanation: `der ${e.stem} — слабое существительное мужского рода: в ${caseName} форма «${correct}» (${frame} ${correct}).`,
        speakAnswer: `${frame} ${correct}`,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_negation', level: 'A1', title: 'Отрицание: nicht или kein?',
    rule: 'kein / keine / keinen стоит перед существительным и означает «никакой / нет»: «Ich habe keine Allergien». nicht отрицает глагол, прилагательное или обстоятельство: «Ich verstehe nicht», «Das ist nicht gut».',
    examples: [['Ich habe keinen Termin.', 'У меня нет записи.'], ['Ich verstehe nicht.', 'Я не понимаю.'], ['Der Befund ist nicht pathologisch.', 'Заключение не патологическое.']],
    gen: () => {
      const c = pick(NEGATION_CASES);
      const full = c.p.replace('___', c.a);
      return {
        prompt: c.p,
        sub: c.ru,
        options: shuffle(['kein', 'keine', 'keinen', 'nicht']),
        answer: c.a,
        explanation: `${full} — ${c.explain}`,
        speakAnswer: full,
      };
    },
  },
  {
    id: 'g_modals', level: 'A2', title: 'Модальные глаголы: können / müssen / dürfen / sollen / wollen',
    rule: 'Модальный глагол спрягается по лицам и стоит на 1-м (в вопросе) или 2-м (в утверждении) месте, а основной глагол в инфинитиве уходит в конец предложения: «Ich muss die Tablette einnehmen», «Darf ich Sie fragen?».',
    examples: [['Darf ich Sie untersuchen?', 'Можно я вас осмотрю?'], ['Ich muss den Blutdruck messen.', 'Я должен измерить давление.'], ['Ich kann kaum Deutsch sprechen.', 'Я почти не могу говорить по-немецки.']],
    gen: () => {
      const f = pick(CLEAN_MODAL_FRAMES);
      const m = MODALS[f.verb];
      const ans = m.forms[f.pron];
      const isQuestion = Boolean(f.q);
      const cap = (s) => s[0].toUpperCase() + s.slice(1);
      const blank = isQuestion ? cap(ans) : ans;
      const rawOpts = [...new Set(Object.values(m.forms))];
      const opts = shuffle(rawOpts.map((x) => (isQuestion ? cap(x) : x)));
      const pronDisplay = isQuestion ? f.pron : cap(f.pron);
      const prompt = isQuestion
        ? `___ ${pronDisplay} ${f.tail}?`
        : `${pronDisplay} ___ ${f.tail}.`;
      const full = isQuestion
        ? `${blank} ${pronDisplay} ${f.tail}?`
        : `${pronDisplay} ${blank} ${f.tail}.`;
      return {
        prompt,
        sub: `${f.ru} (${f.verb})`,
        options: opts,
        answer: blank,
        explanation: `${full} — форма глагола «${f.verb}» для «${f.pron}» + инфинитив в конце.`,
        speakAnswer: full,
      };
    },
  },
  {
    id: 'g_perfekt', level: 'A2', title: 'Прошедшее время (Perfekt)',
    rule: 'Perfekt = haben или sein (в нужной форме!) + Partizip II. Глаголы движения и изменения состояния (gehen, kommen, bleiben) образуют Perfekt с sein; большинство остальных — с haben.',
    examples: [['Ich habe den Patienten untersucht.', 'Я осмотрел пациента.'], ['Der Patient ist gekommen.', 'Пациент пришёл.']],
    gen: () => {
      const [inf, auxForm, part, de, ru, auxType] = pick(PERFEKT);
      const blanked = de.replace(new RegExp(`\\b${auxForm}\\b`), '___');
      const pool = auxType === 'sein'
        ? ['bin', 'bist', 'ist', 'sind', 'seid', 'hat', 'habe']
        : ['habe', 'hast', 'hat', 'haben', 'habt', 'ist', 'sind'];
      const why = auxType === 'sein'
        ? 'Глаголы движения и изменения состояния (gehen, kommen, bleiben) образуют Perfekt с sein.'
        : 'Этот глагол образует Perfekt с haben.';
      return {
        prompt: `Вставьте вспомогательный глагол: ${blanked}`,
        sub: `${ru} (инфинитив: ${inf}, причастие: ${part})`,
        options: pickOptions(auxForm, pool, 4),
        answer: auxForm,
        explanation: `${de} — ${auxForm} + ${part}. ${why}`,
        speakAnswer: de,
      };
    },
  },
  {
    id: 'g_bleiben', level: 'A2', title: 'Порядок слов: глагол на 2-м месте',
    rule: 'В немецком утвердительном предложении спрягаемый глагол всегда стоит на 2-м месте. Если предложение начинается с обстоятельства (Heute, Morgen, Um 8 Uhr), глагол идёт сразу на 2-м месте, а подлежащее — на 3-м: «Heute arbeite ich im Krankenhaus».',
    examples: [['Heute arbeite ich im Krankenhaus.', 'Сегодня я работаю в больнице.'], ['Morgen habe ich einen Termin.', 'Завтра у меня запись.']],
    gen: () => {
      const c = pick(BLEIBEN_VARIANTS);
      return {
        prompt: `Выберите глагол на 2-м месте: ${c.p}`,
        sub: c.ru,
        options: shuffle(c.opts),
        answer: c.a,
        explanation: `Правильный порядок: «${c.ex}» — глагол в нужной форме стоит на 2-м месте.`,
        speakAnswer: c.ex,
      };
    },
  },
];

/**
 * Вопрос грамматики всегда несёт своё правило. У вопросов о форме глагола или
 * порядке слов карточки в словаре нет, поэтому промах по ним уходит в журнал
 * правил (ruleId), а не в очередь слов; вопросы, построенные на слове корпуса,
 * дополнительно несут entryId и двигают SRS этого слова.
 */
export const GRAMMAR_RULES = RULES.map((r) => ({
  ...r,
  gen: () => {
    const q = r.gen?.();
    return q ? { ...q, ruleId: r.id, ruleTitle: r.title } : null;
  },
}));
