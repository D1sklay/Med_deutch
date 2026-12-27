import { shuffle } from '../answer.js';
import { getActiveSession, setSetting } from '../store.js';
import { esc } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { runDrill } from './drill.js';

const SESSION_KEY = 'drill:tenses';
const ROUND_SIZE = 8;

export const GERMAN_TENSES = Object.freeze({
  präsens: { label: 'Präsens', ru: 'Настоящее', short: 'сейчас', formula: 'спрягаемый глагол в Präsens' },
  präteritum: { label: 'Präteritum', ru: 'Простое прошедшее', short: 'рассказ / письменная речь', formula: 'спрягаемый глагол в Präteritum' },
  perfekt: { label: 'Perfekt', ru: 'Разговорное прошедшее', short: 'завершённое действие', formula: 'haben / sein в Präsens → Partizip II в конце' },
  plusquamperfekt: { label: 'Plusquamperfekt', ru: 'Предпрошедшее', short: 'раньше другого прошлого события', formula: 'hatte / war → Partizip II в конце' },
});

const EXAMPLES = Object.freeze([
  {
    id: 'everyday-learn', track: 'alltag', source: 'Ich lerne Deutsch.',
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
    id: 'everyday-buy', track: 'alltag', source: 'Wir kaufen Brot.',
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
    id: 'everyday-visit', track: 'alltag', source: 'Sie besucht ihre Freundin.',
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
    id: 'everyday-drive', track: 'alltag', source: 'Er fährt nach Hause.',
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
    id: 'everyday-call', track: 'alltag', source: 'Ich rufe dich an.',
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
    id: 'everyday-pause', track: 'alltag', source: 'Wir machen eine Pause.',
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
    id: 'everyday-coffee', track: 'alltag', source: 'Sie trinkt einen Kaffee.',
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
    id: 'everyday-doctor', track: 'alltag', source: 'Ich gehe zum Arzt.',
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
    id: 'clinic-examine', track: 'klinik', source: 'Der Arzt untersucht den Patienten.',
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
    id: 'clinic-measure', track: 'klinik', source: 'Die Pflegekraft misst den Blutdruck.',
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
    id: 'clinic-medication', track: 'klinik', source: 'Der Patient nimmt das Medikament.',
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
    id: 'clinic-report', track: 'klinik', source: 'Die Ärztin schreibt den Bericht.',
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
    id: 'clinic-stay', track: 'klinik', source: 'Der Patient bleibt im Krankenhaus.',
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
    id: 'clinic-blood', track: 'klinik', source: 'Wir nehmen Blut ab.',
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
    id: 'clinic-recommend', track: 'klinik', source: 'Der Arzt empfiehlt eine Therapie.',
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
    id: 'clinic-recover', track: 'klinik', source: 'Die Patientin fühlt sich besser.',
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
]);

const TENSE_IDS = Object.keys(GERMAN_TENSES);
const wordTokens = (sentence) => String(sentence).match(/[A-Za-zÄÖÜäöüß]+(?:['’-][A-Za-zÄÖÜäöüß]+)*[.,!?;:]?/gu) || [];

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
      ? `Перестройте в ${grammar.label}. Ситуация: ${item.context} Исходная фраза: ${item.source}`
      : `Перестройте в ${grammar.label}: ${item.source}`;
    return {
      kind: 'build',
      questionId: `tense-${item.id}-${targetTense}`,
      prompt,
      sub: item.ru,
      answer: target,
      tokens: shuffle(wordTokens(target)),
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
  return shuffle(questions);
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
          <button type="button" class="btn primary" id="startTensesBtn">${icon('play')} Начать · ${track === 'all' ? 16 : ROUND_SIZE} заданий</button>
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
      retryBuildOnce: true,
      backLabel: 'К временам',
      onBack: render,
      onRestart: () => start(false),
    });
  };

  render();
}
