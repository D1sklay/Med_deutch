import { shuffle } from '../answer.js';
import { getActiveSession, setSetting } from '../store.js';
import { esc } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { runDrill } from './drill.js';

const SESSION_KEY = 'drill:tenses';
const ROUND_SIZE = 16;

export const GERMAN_TENSES = Object.freeze({
  präsens: { label: 'Präsens', ru: 'Настоящее', short: 'сейчас', formula: 'спрягаемый глагол в Präsens' },
  präteritum: { label: 'Präteritum', ru: 'Простое прошедшее', short: 'рассказ / письменная речь', formula: 'спрягаемый глагол в Präteritum' },
  perfekt: { label: 'Perfekt', ru: 'Разговорное прошедшее', short: 'завершённое действие', formula: 'haben / sein в Präsens → Partizip II в конце' },
  plusquamperfekt: { label: 'Plusquamperfekt', ru: 'Предпрошедшее', short: 'раньше другого прошлого события', formula: 'hatte / war → Partizip II в конце' },
});

const EXAMPLES = Object.freeze([
  {
    id: 'everyday-learn', track: 'alltag', cue: 'Ich (lernen) Deutsch.',
    ru: 'Я учу немецкий.',
    forms: {
      präsens: 'Ich lerne Deutsch.',
      präteritum: 'Ich lernte Deutsch.',
      perfekt: 'Ich habe Deutsch gelernt.',
      plusquamperfekt: 'Bevor ich nach Berlin zog, hatte ich Deutsch gelernt.',
    },
    context: 'До переезда в Берлин.',
    verb: 'lernte',
  },
  {
    id: 'everyday-buy', track: 'alltag', cue: 'Wir (kaufen) Brot.',
    ru: 'Мы покупаем хлеб.',
    forms: {
      präsens: 'Wir kaufen Brot.',
      präteritum: 'Wir kauften Brot.',
      perfekt: 'Wir haben Brot gekauft.',
      plusquamperfekt: 'Bevor der Laden schloss, hatten wir Brot gekauft.',
    },
    context: 'До закрытия магазина.',
    verb: 'kauften',
  },
  {
    id: 'everyday-visit', track: 'alltag', cue: 'Sie (besuchen) ihre Freundin.',
    ru: 'Она навещает подругу.',
    forms: {
      präsens: 'Sie besucht ihre Freundin.',
      präteritum: 'Sie besuchte ihre Freundin.',
      perfekt: 'Sie hat ihre Freundin besucht.',
      plusquamperfekt: 'Bevor sie nach Hause fuhr, hatte sie ihre Freundin besucht.',
    },
    context: 'До того, как она поехала домой.',
    verb: 'besuchte',
  },
  {
    id: 'everyday-drive', track: 'alltag', cue: 'Er (fahren) nach Hause.',
    ru: 'Он едет домой.',
    forms: {
      präsens: 'Er fährt nach Hause.',
      präteritum: 'Er fuhr nach Hause.',
      perfekt: 'Er ist nach Hause gefahren.',
      plusquamperfekt: 'Bevor es dunkel wurde, war er nach Hause gefahren.',
    },
    context: 'До наступления темноты.',
    verb: 'fuhr',
  },
  {
    id: 'everyday-call', track: 'alltag', cue: 'Ich (anrufen) dich.',
    ru: 'Я тебе звоню.',
    forms: {
      präsens: 'Ich rufe dich an.',
      präteritum: 'Ich rief dich an.',
      perfekt: 'Ich habe dich angerufen.',
      plusquamperfekt: 'Bevor ich losfuhr, hatte ich dich angerufen.',
    },
    context: 'До того, как я отправился в путь.',
    verb: 'rief',
  },
  {
    id: 'everyday-pause', track: 'alltag', cue: 'Wir (machen) eine Pause.',
    ru: 'Мы делаем перерыв.',
    forms: {
      präsens: 'Wir machen eine Pause.',
      präteritum: 'Wir machten eine Pause.',
      perfekt: 'Wir haben eine Pause gemacht.',
      plusquamperfekt: 'Bevor die Arbeit weiterging, hatten wir eine Pause gemacht.',
    },
    context: 'До возобновления работы.',
    verb: 'machten',
  },
  {
    id: 'everyday-coffee', track: 'alltag', cue: 'Sie (trinken) einen Kaffee.',
    ru: 'Она пьёт кофе.',
    forms: {
      präsens: 'Sie trinkt einen Kaffee.',
      präteritum: 'Sie trank einen Kaffee.',
      perfekt: 'Sie hat einen Kaffee getrunken.',
      plusquamperfekt: 'Bevor sie losging, hatte sie einen Kaffee getrunken.',
    },
    context: 'До того, как она вышла.',
    verb: 'trank',
  },
  {
    id: 'everyday-doctor', track: 'alltag', cue: 'Ich (gehen) zum Arzt.',
    ru: 'Я иду к врачу.',
    forms: {
      präsens: 'Ich gehe zum Arzt.',
      präteritum: 'Ich ging zum Arzt.',
      perfekt: 'Ich bin zum Arzt gegangen.',
      plusquamperfekt: 'Bevor ich zur Arbeit fuhr, war ich zum Arzt gegangen.',
    },
    context: 'До того, как я поехал на работу.',
    verb: 'ging',
  },
  {
    id: 'clinic-examine', track: 'klinik', cue: 'Der Arzt (untersuchen) den Patienten.',
    ru: 'Врач осматривает пациента.',
    forms: {
      präsens: 'Der Arzt untersucht den Patienten.',
      präteritum: 'Der Arzt untersuchte den Patienten.',
      perfekt: 'Der Arzt hat den Patienten untersucht.',
      plusquamperfekt: 'Bevor der Patient nach Hause ging, hatte der Arzt ihn untersucht.',
    },
    context: 'До того, как пациент ушёл домой.',
    verb: 'untersuchte',
  },
  {
    id: 'clinic-measure', track: 'klinik', cue: 'Die Pflegekraft (messen) den Blutdruck.',
    ru: 'Медработник измеряет давление.',
    forms: {
      präsens: 'Die Pflegekraft misst den Blutdruck.',
      präteritum: 'Die Pflegekraft maß den Blutdruck.',
      perfekt: 'Die Pflegekraft hat den Blutdruck gemessen.',
      plusquamperfekt: 'Bevor der Arzt kam, hatte die Pflegekraft den Blutdruck gemessen.',
    },
    context: 'До прихода врача.',
    verb: 'maß',
  },
  {
    id: 'clinic-medication', track: 'klinik', cue: 'Der Patient (nehmen) das Medikament.',
    ru: 'Пациент принимает лекарство.',
    forms: {
      präsens: 'Der Patient nimmt das Medikament.',
      präteritum: 'Der Patient nahm das Medikament.',
      perfekt: 'Der Patient hat das Medikament genommen.',
      plusquamperfekt: 'Bevor die Schmerzen nachließen, hatte der Patient das Medikament genommen.',
    },
    context: 'До того, как боль ослабла.',
    verb: 'nahm',
  },
  {
    id: 'clinic-report', track: 'klinik', cue: 'Die Ärztin (schreiben) den Bericht.',
    ru: 'Врач пишет заключение.',
    forms: {
      präsens: 'Die Ärztin schreibt den Bericht.',
      präteritum: 'Die Ärztin schrieb den Bericht.',
      perfekt: 'Die Ärztin hat den Bericht geschrieben.',
      plusquamperfekt: 'Bevor die Visite begann, hatte die Ärztin den Bericht geschrieben.',
    },
    context: 'До начала обхода.',
    verb: 'schrieb',
  },
  {
    id: 'clinic-stay', track: 'klinik', cue: 'Der Patient (bleiben) im Krankenhaus.',
    ru: 'Пациент остаётся в больнице.',
    forms: {
      präsens: 'Der Patient bleibt im Krankenhaus.',
      präteritum: 'Der Patient blieb im Krankenhaus.',
      perfekt: 'Der Patient ist im Krankenhaus geblieben.',
      plusquamperfekt: 'Bevor er entlassen wurde, war der Patient drei Tage im Krankenhaus geblieben.',
    },
    context: 'До выписки пациента.',
    verb: 'blieb',
  },
  {
    id: 'clinic-blood', track: 'klinik', cue: 'Wir (abnehmen) Blut.',
    ru: 'Мы берём кровь.',
    forms: {
      präsens: 'Wir nehmen Blut ab.',
      präteritum: 'Wir nahmen Blut ab.',
      perfekt: 'Wir haben Blut abgenommen.',
      plusquamperfekt: 'Bevor das Labor anrief, hatten wir Blut abgenommen.',
    },
    context: 'До звонка из лаборатории.',
    verb: 'nahmen',
  },
  {
    id: 'clinic-recommend', track: 'klinik', cue: 'Der Arzt (empfehlen) eine Therapie.',
    ru: 'Врач рекомендует терапию.',
    forms: {
      präsens: 'Der Arzt empfiehlt eine Therapie.',
      präteritum: 'Der Arzt empfahl eine Therapie.',
      perfekt: 'Der Arzt hat eine Therapie empfohlen.',
      plusquamperfekt: 'Bevor der Patient ging, hatte der Arzt eine Therapie empfohlen.',
    },
    context: 'До ухода пациента.',
    verb: 'empfahl',
  },
  {
    id: 'clinic-recover', track: 'klinik', cue: 'Die Patientin (sich besser fühlen).',
    ru: 'Пациентке становится лучше.',
    forms: {
      präsens: 'Die Patientin fühlt sich besser.',
      präteritum: 'Die Patientin fühlte sich besser.',
      perfekt: 'Die Patientin hat sich besser gefühlt.',
      plusquamperfekt: 'Bevor der Arzt eintraf, hatte sich die Patientin schon besser gefühlt.',
    },
    context: 'До прибытия врача.',
    verb: 'fühlte',
  },

  {
    id: 'everyday-cook', track: 'alltag', cue: 'Ich (kochen) heute Abend eine Suppe.',
    ru: 'Сегодня вечером я готовлю суп.',
    forms: {
      präsens: 'Ich koche heute Abend eine Suppe.',
      präteritum: 'Ich kochte gestern Abend eine Suppe.',
      perfekt: 'Ich habe gestern Abend eine Suppe gekocht.',
      plusquamperfekt: 'Bevor meine Gäste kamen, hatte ich eine Suppe gekocht.',
    },
    context: 'До прихода гостей.',
    verb: 'kochte',
  },
  {
    id: 'everyday-forget', track: 'alltag', cue: 'Ich (vergessen) oft meinen Schlüssel.',
    ru: 'Я часто забываю ключ.',
    forms: {
      präsens: 'Ich vergesse oft meinen Schlüssel.',
      präteritum: 'Ich vergaß gestern meinen Schlüssel.',
      perfekt: 'Ich habe gestern meinen Schlüssel vergessen.',
      plusquamperfekt: 'Bevor ich zur Arbeit fuhr, hatte ich meinen Schlüssel vergessen.',
    },
    context: 'До поездки на работу.',
    verb: 'vergaß',
  },
  {
    id: 'everyday-wait', track: 'alltag', cue: 'Wir (warten) auf den Bus.',
    ru: 'Мы ждём автобус.',
    forms: {
      präsens: 'Wir warten auf den Bus.',
      präteritum: 'Wir warteten auf den Bus.',
      perfekt: 'Wir haben auf den Bus gewartet.',
      plusquamperfekt: 'Bevor der Bus endlich kam, hatten wir lange gewartet.',
    },
    context: 'До того, как наконец приехал автобус.',
    verb: 'warteten',
  },
  {
    id: 'everyday-find', track: 'alltag', cue: 'Sie (finden) eine interessante Wohnung.',
    ru: 'Она находит интересную квартиру.',
    forms: {
      präsens: 'Sie findet eine interessante Wohnung.',
      präteritum: 'Sie fand eine interessante Wohnung.',
      perfekt: 'Sie hat eine interessante Wohnung gefunden.',
      plusquamperfekt: 'Bevor sie den Mietvertrag unterschrieb, hatte sie eine Wohnung gefunden.',
    },
    context: 'До подписания договора аренды.',
    verb: 'fand',
  },
  {
    id: 'everyday-write', track: 'alltag', cue: 'Er (schreiben) seiner Mutter eine Nachricht.',
    ru: 'Он пишет матери сообщение.',
    forms: {
      präsens: 'Er schreibt seiner Mutter eine Nachricht.',
      präteritum: 'Er schrieb seiner Mutter eine Nachricht.',
      perfekt: 'Er hat seiner Mutter eine Nachricht geschrieben.',
      plusquamperfekt: 'Bevor er das Haus verließ, hatte er seiner Mutter geschrieben.',
    },
    context: 'До выхода из дома.',
    verb: 'schrieb',
  },
  {
    id: 'everyday-sleep', track: 'alltag', cue: 'Das Kind (schlafen) schon.',
    ru: 'Ребёнок уже спит.',
    forms: {
      präsens: 'Das Kind schläft schon.',
      präteritum: 'Das Kind schlief schon.',
      perfekt: 'Das Kind hat schon geschlafen.',
      plusquamperfekt: 'Als die Eltern nach Hause kamen, hatte das Kind schon geschlafen.',
    },
    context: 'До возвращения родителей.',
    verb: 'schlief',
  },
  {
    id: 'everyday-clean', track: 'alltag', cue: 'Wir (aufräumen) die Küche.',
    ru: 'Мы убираем кухню.',
    forms: {
      präsens: 'Wir räumen die Küche auf.',
      präteritum: 'Wir räumten die Küche auf.',
      perfekt: 'Wir haben die Küche aufgeräumt.',
      plusquamperfekt: 'Bevor unsere Freunde ankamen, hatten wir die Küche aufgeräumt.',
    },
    context: 'До прихода друзей.',
    verb: 'räumten',
  },
  {
    id: 'everyday-arrive', track: 'alltag', cue: 'Der Zug (ankommen) pünktlich.',
    ru: 'Поезд прибывает вовремя.',
    forms: {
      präsens: 'Der Zug kommt pünktlich an.',
      präteritum: 'Der Zug kam pünktlich an.',
      perfekt: 'Der Zug ist pünktlich angekommen.',
      plusquamperfekt: 'Bevor wir am Bahnhof ankamen, war der Zug schon angekommen.',
    },
    context: 'До нашего прибытия на вокзал.',
    verb: 'kam',
  },
  {
    id: 'clinic-ask', track: 'klinik', cue: 'Die Ärztin (fragen) den Patienten nach Schmerzen.',
    ru: 'Врач спрашивает пациента о боли.',
    forms: {
      präsens: 'Die Ärztin fragt den Patienten nach Schmerzen.',
      präteritum: 'Die Ärztin fragte den Patienten nach Schmerzen.',
      perfekt: 'Die Ärztin hat den Patienten nach Schmerzen gefragt.',
      plusquamperfekt: 'Bevor die Untersuchung begann, hatte die Ärztin den Patienten nach Schmerzen gefragt.',
    },
    context: 'До начала обследования.',
    verb: 'fragte',
  },
  {
    id: 'clinic-feel', track: 'klinik', cue: 'Der Patient (klagen) über Übelkeit.',
    ru: 'Пациент жалуется на тошноту.',
    forms: {
      präsens: 'Der Patient klagt über Übelkeit.',
      präteritum: 'Der Patient klagte über Übelkeit.',
      perfekt: 'Der Patient hat über Übelkeit geklagt.',
      plusquamperfekt: 'Bevor die Ärztin eintraf, hatte der Patient über Übelkeit geklagt.',
    },
    context: 'До прихода врача.',
    verb: 'klagte',
  },
  {
    id: 'clinic-show', track: 'klinik', cue: 'Der Patient (zeigen) der Ärztin seine Hand.',
    ru: 'Пациент показывает врачу свою руку.',
    forms: {
      präsens: 'Der Patient zeigt der Ärztin seine Hand.',
      präteritum: 'Der Patient zeigte der Ärztin seine Hand.',
      perfekt: 'Der Patient hat der Ärztin seine Hand gezeigt.',
      plusquamperfekt: 'Bevor die Ärztin die Hand untersuchte, hatte der Patient sie ihr gezeigt.',
    },
    context: 'До осмотра руки врачом.',
    verb: 'zeigte',
  },
  {
    id: 'clinic-prescribe', track: 'klinik', cue: 'Der Arzt (verschreiben) ein Medikament.',
    ru: 'Врач назначает лекарство.',
    forms: {
      präsens: 'Der Arzt verschreibt ein Medikament.',
      präteritum: 'Der Arzt verschrieb ein Medikament.',
      perfekt: 'Der Arzt hat ein Medikament verschrieben.',
      plusquamperfekt: 'Bevor der Patient die Apotheke verließ, hatte der Arzt ein Medikament verschrieben.',
    },
    context: 'До ухода пациента из аптеки.',
    verb: 'verschrieb',
  },
  {
    id: 'clinic-wait', track: 'klinik', cue: 'Die Patientin (warten) auf das Ergebnis.',
    ru: 'Пациентка ждёт результат.',
    forms: {
      präsens: 'Die Patientin wartet auf das Ergebnis.',
      präteritum: 'Die Patientin wartete auf das Ergebnis.',
      perfekt: 'Die Patientin hat auf das Ergebnis gewartet.',
      plusquamperfekt: 'Bevor die Ärztin zurückkam, hatte die Patientin auf das Ergebnis gewartet.',
    },
    context: 'До возвращения врача.',
    verb: 'wartete',
  },
  {
    id: 'clinic-explain', track: 'klinik', cue: 'Die Ärztin (erklären) die Behandlung.',
    ru: 'Врач объясняет лечение.',
    forms: {
      präsens: 'Die Ärztin erklärt die Behandlung.',
      präteritum: 'Die Ärztin erklärte die Behandlung.',
      perfekt: 'Die Ärztin hat die Behandlung erklärt.',
      plusquamperfekt: 'Bevor der Patient zustimmte, hatte die Ärztin die Behandlung erklärt.',
    },
    context: 'До согласия пациента.',
    verb: 'erklärte',
  },
  {
    id: 'clinic-improve', track: 'klinik', cue: 'Die Atmung (werden) ruhiger.',
    ru: 'Дыхание становится спокойнее.',
    forms: {
      präsens: 'Die Atmung wird ruhiger.',
      präteritum: 'Die Atmung wurde ruhiger.',
      perfekt: 'Die Atmung ist ruhiger geworden.',
      plusquamperfekt: 'Als der Arzt eintraf, war die Atmung bereits ruhiger geworden.',
    },
    context: 'К моменту прибытия врача.',
    verb: 'wurde',
  },
  {
    id: 'clinic-discharge', track: 'klinik', cue: 'Der Patient (verlassen) das Krankenhaus.',
    ru: 'Пациент покидает больницу.',
    forms: {
      präsens: 'Der Patient verlässt das Krankenhaus.',
      präteritum: 'Der Patient verließ das Krankenhaus.',
      perfekt: 'Der Patient hat das Krankenhaus verlassen.',
      plusquamperfekt: 'Bevor der Arzt den Bericht fertigstellte, hatte der Patient das Krankenhaus verlassen.',
    },
    context: 'До того, как врач закончил отчёт.',
    verb: 'verließ',
  },
]);

const TENSE_IDS = Object.keys(GERMAN_TENSES);

const SENTENCE_TYPES = Object.freeze([
  { id: 'affirmative', label: 'утвердительное' },
  { id: 'negative', label: 'отрицательное' },
  { id: 'question', label: 'вопросительное' },
]);

function applySentenceType(sentence, tense, type) {
  const clean = sentence.trim().replace(/[.!?]+$/, '');
  const words = clean.split(/\\s+/);
  if (type === 'affirmative') return `${clean}.`;

  if (type === 'question') {
    // Plusquamperfekt already starts with a subordinate clause; after its comma
    // the finite verb is in the correct V2 position for a yes/no question.
    if (!/^Bevor\\b/i.test(clean) && words.length > 1) {
      [words[0], words[1]] = [words[1], words[0]];
    }
    return `${words.join(' ')}?`;
  }

  // In compound tenses, nicht precedes the final participle. In simple
  // tenses, place it after the finite verb; separable prefixes stay at the end.
  if (tense === 'perfekt' || tense === 'plusquamperfekt') {
    words.splice(words.length - 1, 0, 'nicht');
  } else {
    const separablePrefixes = new Set(['ab', 'an', 'auf', 'aus', 'ein', 'mit', 'vor', 'zu', 'zurück']);
    if (separablePrefixes.has(words.at(-1)?.replace(/[.,!?]$/, ''))) {
      words.splice(words.length - 1, 0, 'nicht');
    } else {
      words.splice(Math.min(2, words.length), 0, 'nicht');
    }
  }
  return `${words.join(' ')}.`;
}

export function buildTenseRound(track = 'alltag', tense = 'mixed') {
  const selectedTrack = ['alltag', 'klinik', 'all'].includes(track) ? track : 'alltag';
  const selectedTense = tense === 'mixed' || TENSE_IDS.includes(tense) ? tense : 'mixed';
  const entries = EXAMPLES.filter((item) => selectedTrack === 'all' || item.track === selectedTrack);
  const questions = entries.map((item, index) => {
    const targetTense = selectedTense === 'mixed' ? TENSE_IDS[index % TENSE_IDS.length] : selectedTense;
    const target = item.forms[targetTense];
    const grammar = GERMAN_TENSES[targetTense];
    const plusquam = targetTense === 'plusquamperfekt';
    const rule = targetTense === 'präsens'
      ? 'В Präsens смысловой глагол спрягается по лицу и числу. В обычном главном предложении он занимает вторую синтаксическую позицию (V2).'
      : targetTense === 'präteritum'
        ? 'В Präteritum меняется сама форма смыслового глагола: у слабых глаголов обычно добавляется -te, у сильных меняется корневая гласная или основа (например, fahren → fuhr, messen → maß). В главном предложении спрягаемая форма остаётся на позиции V2.'
        : targetTense === 'perfekt'
          ? 'Perfekt строится из haben или sein в Präsens и Partizip II смыслового глагола. В главном предложении вспомогательный глагол занимает позицию V2, а Partizip II уходит в конец. sein обычно выбирается у глаголов перемещения/изменения состояния и у bleiben; выбор зависит от значения глагола.'
          : 'Plusquamperfekt показывает действие, которое уже завершилось до другого события в прошлом. Он строится из hatte или war (Präteritum от haben/sein) и Partizip II. В придаточной части с bevor спрягаемая форма стоит в конце; в главной части hatte/war занимает V2, а Partizip II — конец сказуемого.';
    const formula = targetTense === 'plusquamperfekt'
      ? 'Bevor … → hatte / war → подлежащее → … → Partizip II'
      : targetTense === 'perfekt'
        ? 'подлежащее → haben / sein → … → Partizip II'
        : 'подлежащее → спрягаемый глагол → остальные члены предложения';
    const prompt = plusquam
      ? `Составьте предложение в ${grammar.label}. Ситуация: ${item.context} Опора: ${item.cue}`
      : `Составьте предложение в ${grammar.label}: ${item.cue}`;
    return {
      kind: 'type',
      strictAnswer: true,
      questionId: `tense-${item.id}-${targetTense}`,
      prompt,
      sub: item.ru,
      answer: target,
      explain: `${target} — ${item.ru}`,
      grammarHintLocked: true,
      grammarHint: {
        title: `Почему здесь ${grammar.label}`,
        formula,
        rule,
        verb: targetTense === 'perfekt' || plusquam ? (target.match(/\b(?:habe|hast|hat|haben|habt|bin|bist|ist|sind|seid|hatte|hattest|hatten|war|warst|waren|wart)\b/) || [])[0] || '' : item.verb,
      },
      ruleId: `tense-${targetTense}`,
      ruleTitle: grammar.label,
    };
  });
  return shuffle(questions).map((question, index) => {
    const sentenceType = SENTENCE_TYPES[index % SENTENCE_TYPES.length];
    const tense = question.ruleId.slice('tense-'.length);
    const answer = applySentenceType(question.answer, tense, sentenceType.id);
    const typePrompt = sentenceType.id === 'affirmative'
      ? 'утвердительное'
      : sentenceType.id === 'negative' ? 'отрицательное' : 'вопросительное';
    return {
      ...question,
      sentenceType: sentenceType.id,
      affirmativeAnswer: question.answer,
      answer,
      prompt: question.prompt.replace('Составьте предложение', `Составьте ${typePrompt} предложение`),
      sub: `${question.sub} · Тип: ${sentenceType.label}`,
      explain: `${answer} — ${question.sub} (${sentenceType.label} предложение)`,
    };
  });
}

export function renderTensesLauncher(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup?.();
  ctx.cleanup = null;
  let track = ['alltag', 'klinik', 'all'].includes(ctx.getSettings().tenseTrack) ? ctx.getSettings().tenseTrack : 'alltag';
  let tense = ['mixed', ...TENSE_IDS].includes(ctx.getSettings().tenseFocus) ? ctx.getSettings().tenseFocus : 'mixed';

  const render = () => {
    const saved = getActiveSession(SESSION_KEY);
    const canResume = saved?.kind === 'drill' && saved.mode === 'tenses';
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('clock', 'head-ico')}<span>Времена немецкого языка</span></h1>
      <p class="lead">Преобразуйте одну и ту же мысль в разные времена и разберите, почему меняется форма глагола и порядок слов.</p>
      <div class="card" style="max-width:720px">
        <div class="small muted" style="margin-bottom:8px">Направление</div>
        <div class="row" style="gap:8px;flex-wrap:wrap" role="group" aria-label="Направление фраз">
          <button type="button" class="btn sm ${track === 'alltag' ? 'primary' : 'ghost'}" data-track="alltag" aria-pressed="${track === 'alltag'}">Повседневные</button>
          <button type="button" class="btn sm ${track === 'klinik' ? 'primary' : 'ghost'}" data-track="klinik" aria-pressed="${track === 'klinik'}">Медицинские</button>
          <button type="button" class="btn sm ${track === 'all' ? 'primary' : 'ghost'}" data-track="all" aria-pressed="${track === 'all'}">Все вперемешку</button>
        </div>
        <div class="small muted" style="margin:18px 0 8px">Какое время тренировать</div>
        <div class="row" style="gap:8px;flex-wrap:wrap" role="group" aria-label="Время">
          <button type="button" class="btn sm ${tense === 'mixed' ? 'primary' : 'ghost'}" data-tense="mixed" aria-pressed="${tense === 'mixed'}">Все времена</button>
          ${TENSE_IDS.map((id) => `<button type="button" class="btn sm ${tense === id ? 'primary' : 'ghost'}" data-tense="${id}" aria-pressed="${tense === id}">${GERMAN_TENSES[id].label}</button>`).join('')}
        </div>
        <p class="small muted" style="margin:12px 0 0">${tense === 'mixed'
          ? 'В раунде встретятся все четыре времени. Plusquamperfekt всегда дан с контекстом, чтобы было понятно, какое событие произошло раньше.'
          : `${GERMAN_TENSES[tense].ru}. ${GERMAN_TENSES[tense].short}.`}</p>
        <div class="row" style="margin-top:18px;gap:10px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn primary" id="startTensesBtn">${icon('play')} Начать · ${track === 'all' ? 32 : ROUND_SIZE} заданий</button>
          ${canResume ? '<button type="button" class="btn sm ghost" id="resumeTensesBtn">Продолжить тренировку</button>' : ''}
        </div>
      </div>
      <p class="small muted" style="margin-top:12px">Präteritum чаще встречается в письменном повествовании; в разговоре особенно часто используются Perfekt, а также Präteritum форм sein, haben и модальных глаголов.</p>
    </div>`;

    root.querySelectorAll('[data-track]').forEach((button) => button.addEventListener('click', () => {
      track = ['alltag', 'klinik', 'all'].includes(button.dataset.track) ? button.dataset.track : 'alltag';
      setSetting('tenseTrack', track);
      render();
    }));
    root.querySelectorAll('[data-tense]').forEach((button) => button.addEventListener('click', () => {
      tense = ['mixed', ...TENSE_IDS].includes(button.dataset.tense) ? button.dataset.tense : 'mixed';
      setSetting('tenseFocus', tense);
      render();
    }));
    root.querySelector('#startTensesBtn')?.addEventListener('click', () => start(false));
    root.querySelector('#resumeTensesBtn')?.addEventListener('click', () => start(true));
  };

  const start = (resume) => {
    const questions = resume ? [] : buildTenseRound(track, tense);
    runDrill(root, ctx, {
      questions,
      mode: 'tenses',
      sessionKey: SESSION_KEY,
      resume,
      title: 'Времена немецкого языка',
      subtitle: 'Präsens · Präteritum · Perfekt · Plusquamperfekt',
      icon: 'clock',
      scheduleSrs: false,
      backLabel: 'К временам',
      onBack: render,
      onRestart: () => start(false),
    });
  };

  render();
}
