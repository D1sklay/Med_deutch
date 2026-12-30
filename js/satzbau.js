import { norm, shuffle, shuffleDifferent } from './answer.js';
import { splitBuildText } from './build.js';
import {
  SATZBAU_FORMS, SATZBAU_VERBS,
  filterCompatibleObjects, getSatzbauModal, getSatzbauObject, getSatzbauVerb,
} from './data/satzbau.js';

const capitalize = (value) => String(value || '').charAt(0).toUpperCase() + String(value || '').slice(1);
const formById = (id) => SATZBAU_FORMS.find((form) => form.id === id) || null;

/**
 * Собирает один вопрос из ручной таблицы. Несовместимая пара глагол/объект
 * возвращает null: генератор не пытается «исправить» её автоматически.
 */
export function makeSatzbauQuestion({
  verbId, objectId, form = 'affirmative', modalId = 'koennen',
} = {}) {
  const verb = getSatzbauVerb(verbId);
  const object = getSatzbauObject(objectId);
  const formInfo = formById(form);
  const modal = getSatzbauModal(modalId);
  if (!verb || !object || !formInfo || !modal || !verb.objectIds.includes(object.id)) return null;

  const subject = verb.subject;
  const modalWord = modal.forms[subject.id];
  if (!modalWord) return null;
  let answer;
  let title;
  let rule;
  let verbWord;
  let explanation;

  if (form === 'affirmative') {
    answer = `${subject.de} ${verb.finite} ${object.de}.`;
    verbWord = verb.finite;
    title = 'Порядок слов в утверждении';
    rule = 'В утверждении спрягаемый глагол стоит на втором месте. Подлежащее и объект сохраняют свои формы.';
    explanation = `${verb.ru} · ${object.ru}`;
  } else if (form === 'question') {
    answer = `${capitalize(verb.finite)} ${subject.afterVerb} ${object.de}?`;
    verbWord = verb.finite;
    title = 'Порядок слов в вопросе да / нет';
    rule = 'В вопросе да / нет спрягаемый глагол стоит первым, а подлежащее — сразу после него.';
    explanation = `Вопрос: ${verb.ru} · ${object.ru}`;
  } else if (form === 'negative') {
    answer = `${subject.de} ${verb.finite} ${object.negative}.`;
    verbWord = verb.finite;
    title = 'Отрицание существительного';
    rule = 'Отрицание существительного с артиклем передаётся формой kein; падеж и род объекта сохраняются.';
    explanation = `Отрицание: ${object.negative} · ${verb.ru} · ${object.ru}`;
  } else if (form === 'modal') {
    answer = `${subject.de} ${modalWord} ${object.de} ${verb.infinitive}.`;
    verbWord = modalWord;
    title = 'Конструкция с модальным глаголом';
    rule = 'Модальный глагол спрягается и стоит на втором месте. Инфинитив основного глагола уходит в конец.';
    explanation = `Модальный глагол ${modal.label} · ${verb.ruInfinitive} · ${object.ru}`;
  } else {
    return null;
  }

  const parts = splitBuildText(answer);
  if (parts.words.length < 3) return null;
  const verbIndex = parts.words.findIndex((token) => norm(token) === norm(verbWord));
  return {
    kind: 'build',
    prompt: `Соберите фразу: ${formInfo.label}`,
    sub: `${verb.ru} · ${object.de} (${object.ru})${form === 'modal' ? ` · ${modal.label}` : ''}`,
    answer,
    tokens: shuffleDifferent(parts.words),
    explain: `${answer} — ${explanation}`,
    speak: answer,
    grammarHintLocked: true,
    grammarHint: {
      title,
      formula: parts.words.join(' → '),
      rule,
      ...(verbIndex >= 0 ? { verb: verbWord, verbIndex } : {}),
    },
  };
}

/**
 * Строит раунд из выбранных фильтров. «mix» означает все значения соответствующего
 * фильтра; объекты всегда берутся через filterCompatibleObjects для каждого глагола.
 */
export function makeSatzbauQuestions({
  verbId = SATZBAU_VERBS[0]?.id,
  objectId = 'mix',
  form = 'mix',
  modalId = 'koennen',
} = {}) {
  const verb = getSatzbauVerb(verbId);
  if (!verb) return [];
  const forms = form === 'mix' ? SATZBAU_FORMS : [formById(form)].filter(Boolean);
  const objects = objectId === 'mix'
    ? filterCompatibleObjects(verb.id)
    : filterCompatibleObjects(verb.id).filter((object) => object.id === objectId);
  if (!forms.length || !objects.length) return [];

  const questions = [];
  for (const object of objects) {
    for (const formInfo of forms) {
      const question = makeSatzbauQuestion({ verbId: verb.id, objectId: object.id, form: formInfo.id, modalId });
      if (question) questions.push(question);
    }
  }
  return shuffle(questions);
}
