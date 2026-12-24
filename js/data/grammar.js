import { VOCAB } from './index.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const NOUNS = VOCAB.filter((e) => e.type === 'noun' && e.plural && e.plural !== '-');
const ARTICLES = ['der', 'die', 'das'];

const conjugate = {
  sein: { ich: 'bin', du: 'bist', er: 'ist', sie: 'ist', es: 'ist', wir: 'sind', ihr: 'seid', Sie: 'sind', 'sie (mn.)': 'sind' },
  haben: { ich: 'habe', du: 'hasst', er: 'hat', sie: 'hat', es: 'hat', wir: 'haben', ihr: 'habt', Sie: 'haben', 'sie (mn.)': 'haben' },
};

// Исправленная форма 2-го лица для haben
conjugate.haben.du = 'hast';

const MODALS = {
  können: { ich: 'kann', du: 'kannst', er: 'kann', wir: 'können', Sie: 'können' },
  müssen: { ich: 'muss', du: 'musst', er: 'muss', wir: 'müssen', Sie: 'müssen' },
  dürfen: { ich: 'darf', du: 'darfst', er: 'darf', wir: 'dürfen', Sie: 'dürfen' },
  sollen: { ich: 'soll', du: 'sollst', er: 'soll', wir: 'sollen', Sie: 'sollen' },
  wollen: { ich: 'will', du: 'willst', er: 'will', wir: 'wollen', Sie: 'wollen' },
};

const PERFEKT = [
  ['arbeiten', 'hat gearbeitet', 'Ich habe heute gearbeitet.', 'Я сегодня работал(а).', 'haben'],
  ['fragen', 'hat gefragt', 'Ich habe den Patienten gefragt.', 'Я спросил(а) пациента.', 'haben'],
  ['untersuchen', 'hat untersucht', 'Der Arzt hat den Bauch untersucht.', 'Врач осмотрел живот.', 'haben'],
  ['verschreiben', 'hat verschrieben', 'Sie hat ein Medikament verschrieben.', 'Она назначила лекарство.', 'haben'],
  ['genommen', 'hat genommen', 'Ich habe eine Tablette genommen.', 'Я принял(а) таблетку.', 'haben'],
  ['gehen', 'ist gegangen', 'Der Patient ist nach Hause gegangen.', 'Пациент ушёл домой.', 'sein'],
  ['kommen', 'ist gekommen', 'Der Notarzt ist gekommen.', 'Врач скорой приехал.', 'sein'],
  ['geschrieben', 'hat geschrieben', 'Ich habe den Arztbrief geschrieben.', 'Я написал(а) выписной эпикриз.', 'haben'],
  ['gesagt', 'hat gesagt', 'Die Schwester hat es gesagt.', 'Медсестра это сказала.', 'haben'],
  ['geholfen', 'hat geholfen', 'Das Medikament hat geholfen.', 'Лекарство помогло.', 'haben'],
  ['geerbt', 'hat geerbt', '-', '-', 'haben'],
].filter((x) => x[2] !== '-');

// Слабые маскулины: в Akkusativ основа получает -(e)n (den Patienten, den Namen, den Herrn).
const WEAK_ACC_STEM = {
  Patient: 'Patienten', Name: 'Namen', Mensch: 'Menschen', Kollege: 'Kollegen',
  Herr: 'Herrn', Nachbar: 'Nachbarn', Gedanke: 'Gedanken', Junge: 'Jungen',
};

/** Форма существительного в винительном падеже: «der» → «den» (+ -en у слабых маскулинов). */
export function accusativeForm(entry) {
  if (entry.article !== 'der') return { article: entry.article, stem: entry.stem };
  return { article: 'den', stem: WEAK_ACC_STEM[entry.stem] || entry.stem };
}

function shuffleLocal(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const GRAMMAR_RULES = [
  {
    id: 'g_article', level: 'A0', title: 'Артикли der / die / das',
    rule: 'У каждого существительного есть род. der — мужской (синий), die — женский (красный), das — средний (зелёный). Множественное число всегда начинается с die. Артикль учите вместе со словом.',
    examples: [['der Arzt — die Ärzte', 'врач'], ['die Schwester — die Schwestern', 'медсестра'], ['das Kind — die Kinder', 'ребёнок']],
    gen: () => {
      const e = pick(NOUNS);
      return {
        kind: 'choice',
        prompt: `Выберите артикль: ${e.stem}`,
        sub: e.ru,
        options: ARTICLES,
        answer: e.article,
        explanation: `${e.article} ${e.stem} (${e.ru}), мн. число: die ${e.plural}`,
        speak: e.de,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_plural', level: 'A1', title: 'Множественное число существительных',
    rule: 'Чаще всего прибавляется -en (der Tag → die Tage, die Wunde → die Wunden). Некоторые меняют гласную: der Arzt → die Ärzte, der Zahn → die Zähne, die Hand → die Hände. Не угадывайте — запоминайте форму сразу.',
    examples: [['der Arzt → die Ärzte', 'чередование a → ä'], ['das Kind → die Kinder', 'без чередования'], ['die Hand → die Hände', 'чередование a → ä']],
    gen: () => {
      const e = pick(NOUNS);
      return {
        kind: 'type',
        prompt: `Напишите множественное число: ${e.article} ${e.stem}`,
        sub: e.ru,
        answer: e.plural,
        explanation: `${e.article} ${e.stem} → die ${e.plural}`,
        speak: e.de,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_sein', level: 'A0', title: 'Глагол sein (быть)',
    rule: 'Спряжение: ich bin, du bist, er/sie/es ist, wir sind, ihr seid, sie/Sie sind. В просто предложении глагол стоит на втором месте.',
    examples: [['Ich bin Arzt.', 'Я врач.'], ['Wir sind im Krankenhaus.', 'Мы в больнице.'], ['Sie ist Patientin.', 'Она пациентка.']],
    gen: () => {
      const verb = pick(['sein', 'sein', 'haben']);
      const pron = pick(Object.keys(conjugate[verb]));
      const ans = conjugate[verb][pron];
      return {
        kind: 'choice',
        prompt: `Вставьте форму «${verb}»: ${pron} ___`,
        options: verb === 'sein'
          ? ['bin', 'bist', 'ist', 'sind', 'seid']
          : ['habe', 'hast', 'hat', 'haben', 'habt'],
        answer: ans,
        explanation: `${pron} ${ans} (${verb === 'sein' ? 'быть' : 'иметь'})`,
      };
    },
  },
  {
    id: 'g_haben', level: 'A0', title: 'Глагол haben и конструкция «у меня есть»',
    rule: 'ich habe, du hast, er/sie/es hat, wir haben, ihr habt, sie/Sie haben. По-немецки «у меня боль» = «Ich habe Schmerzen», «у вас температура?» = «Haben Sie Fieber?».',
    examples: [['Ich habe Kopfschmerzen.', 'У меня головная боль.'], ['Haben Sie Allergien?', 'У вас есть аллергия?'], ['Wir haben einen Termin.', 'У нас есть запись.']],
    gen: () => {
      const frames = [
        ['Ich ___ Fieber.', 'habe', 'У меня температура.'],
        ['Der Patient ___ Schmerzen.', 'hat', 'У пациента боль.'],
        ['Haben ___ einen Termin?', 'Sie', 'У вас есть запись?'],
        ['Wir ___ keine Allergien.', 'haben', 'У нас нет аллергий.'],
        ['Du ___ eine Versicherungskarte.', 'hast', 'У тебя есть карта страховки.'],
      ];
      const [f, ans, ru] = pick(frames);
      return { kind: 'type', prompt: `Заполните пропуск: ${f}`, sub: ru, answer: ans, explanation: f.replace('___', ans) + ` — ${ru}` };
    },
  },
  {
    id: 'g_akkusativ', level: 'A1', title: 'Винительный падеж (Akkusativ): кого? что?',
    rule: 'При прямом дополнении (кого? что?) меняется только мужской артикль: der → den. die, das имн. die не меняются. Ср.: „der Patient“ → „Ich untersuche den Patienten“.',
    examples: [['Ich untersuche den Patienten.', 'Я осматриваю пациента.'], ['Ich nehme die Tablette.', 'Я принимаю таблетку.'], ['Ich schreibe das Rezept.', 'Я выписываю рецепт.']],
    gen: () => {
      const e = pick(NOUNS);
      const accForm = accusativeForm(e);
      const acc = accForm.article;
      // Глагол подбирается под тему существительного, чтобы не получалось «Ich untersuche den Termin».
      const verbs = ['Ich sehe', 'Ich brauche'];
      if (['klinik_koerper', 'klinik_personen', 'klinik_untersuchung', 'klinik_symptome'].includes(e.topic)) verbs.push('Ich untersuche');
      if (['klinik_medikamente', 'alltag_apotheke', 'alltag_essen'].includes(e.topic)) verbs.push('Ich nehme');
      const verb = pick(verbs);
      const weakNote = accForm.stem !== e.stem ? ' Слово — слабое существительное: основа получает -(e)n.' : '';
      return {
        kind: 'choice',
        prompt: `${verb} ___ ${accForm.stem}`,
        sub: `${e.ru} (винительный падеж)`,
        options: ARTICLES.concat(['den']),
        answer: acc,
        explanation: `${verb} ${acc} ${accForm.stem}: мужской род меняет der → den, остальные остаются без изменений.${weakNote}`,
        speak: `${verb} ${acc} ${accForm.stem}`,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_dativ', level: 'A2', title: 'Дательный падеж (Dativ) после mit / in / bei',
    rule: 'После предлогов mit, bei, in (где? в чём?) мужской и средний род получают -m: dem, женский — der, множественное — den (+n). „mit dem Arzt“, „in der Station“, „mit den Kollegen“.',
    examples: [['Ich arbeite mit dem Arzt.', 'Я работаю с врачом.'], ['Der Patient liegt in der Station.', 'Пациент лежит в отделении.'], ['Ich spreche mit den Kollegen.', 'Я говорю с коллегами.']],
    gen: () => {
      const e = pick(NOUNS.filter((x) => ['der', 'die', 'das'].includes(x.article)));
      const dat = e.article === 'der' || e.article === 'das' ? 'dem' : 'der';
      const prep = pick(['mit', 'in', 'bei']);
      return {
        kind: 'choice',
        prompt: `Выберите форму: ${prep} ___ ${e.stem}`,
        sub: e.ru,
        options: ['der', 'dem', 'den', 'das'],
        answer: dat,
        explanation: `${prep} ${dat} ${e.stem}: после ${prep} в значении места/совместимости используется Dativ.`,
        speak: `${prep} ${dat} ${e.stem}`,
        entryId: e.id,
      };
    },
  },
  {
    id: 'g_negation', level: 'A1', title: 'Отрицание: nicht или kein?',
    rule: 'kein(е) стоит перед существительным и означает «никакой / нет»: „Ich habe keine Allergien“. nicht отрицает глагол или прилагательное и стоит после глагола: „Ich verstehe nicht“, „Das ist nicht gut“.',
    examples: [['Ich habe keinen Termin.', 'У меня нет записи.'], ['Ich verstehe nicht.', 'Я не понимаю.'], ['Der Befund ist nicht pathologisch.', 'Заключение не патологическое.']],
    gen: () => {
      const cases = [
        { p: 'Ich habe ___ Schmerzen.', a: 'keine', explain: 'Перед существительным (Schmerzen, мн.) → keine.', ru: 'У меня нет боли.' },
        { p: 'Ich habe ___ Termin.', a: 'keinen', explain: 'der Termin в винительном падеже → keinen.', ru: 'У меня нет записи.' },
        { p: 'Ich verstehe ___ ', a: 'nicht', explain: 'Отрицание глагола → nicht в конце.', ru: 'Я не понимаю.' },
        { p: 'Das ist ___ gut.', a: 'nicht', explain: 'Отрицание прилагательного → nicht.', ru: 'Это не хорошо.' },
        { p: 'Der Patient hat ___ Fieber.', a: 'kein', explain: 'Перед существительным среднего рода (das Fieber) → kein.', ru: 'У пациента нет температуры.' },
      ];
      const c = pick(cases);
      return { kind: 'choice', prompt: c.p.trim(), sub: c.ru, options: ['kein', 'keine', 'keinen', 'nicht'], answer: c.a, explanation: c.explain };
    },
  },
  {
    id: 'g_modals', level: 'A2', title: 'Модальные глаголы: können / müssen / dürfen / sollen',
    rule: 'Модальный глагол спрягается, а основной глагол остаётся в инфинитиве и уходит в конец: „Ich muss die Tablette einnehmen“, „Darf ich Sie fragen?“.',
    examples: [['Darf ich Sie untersuchen?', 'Можно я вас осмотрю?'], ['Ich muss den Blutdruck messen.', 'Я должен измерить давление.'], ['Ich kann kaum Deutsch.', 'Я почти не говорю по-немецки.']],
    gen: () => {
      const verb = pick(Object.keys(MODALS));
      const pron = pick(Object.keys(MODALS[verb]));
      const tail = pick(['die Tablette einnehmen', 'Sie fragen', 'den Blutdruck messen', 'Deutsch sprechen', 'zur Kontrolle kommen']);
      // er == ich (kann/kann), Sie == wir (können) — без дедупликации две кнопки одинаковые.
      const forms = [...new Set([MODALS[verb].ich, MODALS[verb].du, MODALS[verb].er, MODALS[verb].wir, MODALS[verb].Sie])];
      return {
        kind: 'choice',
        prompt: `${pron} ___ ${tail}?`,
        answer: MODALS[verb][pron],
        options: shuffleLocal(forms),
        explanation: `${pron} ${MODALS[verb][pron]} ${tail} — форма «${verb}» + инфинитив в конце.`,
      };
    },
  },
  {
    id: 'g_perfekt', level: 'A2', title: 'Прошедшее время (Perfekt)',
    rule: 'Perfekt = haben или sein + Partizip II (ge- + основа + -t / -en). Глаголы движения (gehen, kommen) используют sein. В предложении форма haben/sein на 2-м месте, причастие — в конце.',
    examples: [['Ich habe den Patienten untersucht.', 'Я осмотрел пациента.'], ['Der Patient ist gekommen.', 'Пациент пришёл.']],
    gen: () => {
      const [inf, part, de, ru, aux] = pick(PERFEKT);
      const forms = aux === 'sein' ? ['ist', 'bin', 'sind', 'hat'] : ['hat', 'habe', 'haben', 'ist'];
      // aux в данных — инфинитив (haben/sein), а в предложении стоит спряжённая форма (habe/hat/ist…):
      // именно её ищем, blanks-им и делаем ответом. Раньше ответом был сам инфинитив, которого нет среди опций.
      const conjugated = (aux === 'sein' ? ['bin', 'bist', 'ist', 'sind', 'seid'] : ['habe', 'hast', 'hat', 'haben', 'habt'])
        .find((f) => new RegExp(`\\b${f}\\b`).test(de));
      const blanked = conjugated ? de.replace(new RegExp(`\\b${conjugated}\\b`), '___') : de;
      return {
        kind: 'choice',
        prompt: `Вставьте вспомогательный глагол: ${blanked}`,
        sub: `${ru} (инфинитив: ${inf}, причастие: ${part.split(' ')[1]})`,
        options: forms,
        answer: conjugated || aux,
        explanation: `${de} — ${conjugated || aux} + ${part.split(' ')[1]}: ${aux === 'sein' ? 'глаголы движения образуют Perfekt с sein' : 'Perfekt = haben + Partizip II в конце предложения'}.`,
      };
    },
  },
  {
    id: 'g_bleiben', level: 'A2', title: 'Порядок слов: глагол на 2-м месте',
    rule: 'В утверждении с разными обстоятельствами (время → место → действие) фиксированный порядок: сначала обстоятельство времени, затем глагол, затем подлежащее. «Heute arbeite ich im Krankenhaus», а не «Heute ich arbeite».',
    examples: [['Heute arbeite ich im Krankenhaus.', 'Сегодня я работаю в больнице.'], ['Morgen habe ich einen Termin.', 'Завтра у меня запись.']],
    gen: () => {
      const variants = [
        { p: 'Heute ... ich im Krankenhaus.', a: 'arbeite', opts: ['arbeite', 'ich arbeite', 'arbeiten'], ex: 'Heute arbeite ich im Krankenhaus.' },
        { p: 'Morgen ... ich einen Termin.', a: 'habe', opts: ['habe', 'ich habe', 'haben'], ex: 'Morgen habe ich einen Termin.' },
        { p: 'Jetzt ... der Arzt den Patienten.', a: 'untersucht', opts: ['untersucht', 'der Arzt untersucht', 'untersuchen'], ex: 'Jetzt untersucht der Arzt den Patienten.' },
        { p: 'Seit drei Tagen ... ich Kopfschmerzen.', a: 'habe', opts: ['habe', 'ich habe', 'hat'], ex: 'Seit drei Tagen habe ich Kopfschmerzen.' },
      ];
      const c = pick(variants);
      return { kind: 'choice', prompt: c.p, options: c.opts, answer: c.a, explanation: `Правильный порядок: «${c.ex}» — глагол занимает 2-е место.` };
    },
  },
];
