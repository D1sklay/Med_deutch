/** Сериализация незавершённых тренировок. В сохранении нет функций и HTML. */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 5000) => typeof value === 'string' ? value.slice(0, max) : '';
const count = (value, fallback = 0) => Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
const stringArray = (value, max = 200) => Array.isArray(value)
  ? value.slice(0, max).map((item) => text(item, 5000)).filter(Boolean)
  : [];
const FORBIDDEN_IDS = new Set(['__proto__', 'prototype', 'constructor']);
const safeId = (value) => {
  const id = text(value, 300);
  // Object.prototype тоже имеет собственные имена (toString, valueOf и др.).
  // Они не должны попадать в lookup по обычному объекту BY_ID.
  const prototypeName = Object.prototype.hasOwnProperty.call(Object.prototype, id);
  return id && !FORBIDDEN_IDS.has(id) && !prototypeName ? id : '';
};

const hint = (value) => {
  if (!isObject(value)) return null;
  const clean = {
    title: text(value.title, 500),
    formula: text(value.formula, 2000),
    rule: text(value.rule, 5000),
  };
  const verb = text(value.verb, 1000);
  if (verb) clean.verb = verb;
  if (Number.isInteger(value.verbIndex)) clean.verbIndex = value.verbIndex;
  return clean.title || clean.formula || clean.rule ? clean : null;
};

const entry = (value) => {
  if (!isObject(value)) return null;
  const clean = {
    id: safeId(value.id),
    de: text(value.de, 5000),
    ru: text(value.ru, 5000),
    type: text(value.type, 30),
    article: ['der', 'die', 'das'].includes(value.article) ? value.article : null,
    stem: text(value.stem, 1000),
    plural: text(value.plural, 1000),
    track: text(value.track, 50),
    level: text(value.level, 20),
    topic: text(value.topic, 100),
    tip: text(value.tip, 5000),
    custom: Boolean(value.custom),
  };
  if (isObject(value.ex) && text(value.ex.de) && text(value.ex.ru)) {
    clean.ex = { de: text(value.ex.de), ru: text(value.ex.ru) };
  }
  return clean.id && clean.de && clean.ru ? clean : null;
};

/** Оставляет только поля, которые движок упражнений действительно читает. */
export function sanitizeQuestion(raw) {
  if (!isObject(raw)) return null;
  const kind = text(raw.kind, 30) || (Array.isArray(raw.options) ? 'choice' : 'type');
  const answer = text(raw.answer, 5000);
  if (!answer && kind !== 'build') return null;
  const clean = {
    kind,
    prompt: text(raw.prompt, 5000),
    answer,
    sub: text(raw.sub, 5000),
    explain: text(raw.explain, 5000),
    explanation: text(raw.explanation, 5000),
    articleHint: text(raw.articleHint, 500),
    speak: text(raw.speak, 5000),
    speakAnswer: text(raw.speakAnswer, 5000),
    entryId: safeId(raw.entryId),
    mistakeLabel: text(raw.mistakeLabel, 5000),
    hintWord: text(raw.hintWord, 1000),
    lang: text(raw.lang, 10),
    format: text(raw.format, 30),
    drillKind: text(raw.drillKind, 30),
    dictation: Boolean(raw.dictation),
    exDe: text(raw.exDe, 5000),
    exRu: text(raw.exRu, 5000),
    // Правило и его заголовок нужны и после восстановления: по ним неверный
    // ответ пишется в журнал грамматики (addGrammarMistake), а верный — чистит его.
    ruleId: text(raw.ruleId, 200),
    ruleTitle: text(raw.ruleTitle, 500),
    strictAnswer: raw.strictAnswer === true,
  };
  if (Array.isArray(raw.options)) clean.options = stringArray(raw.options, 20);
  if (Array.isArray(raw.tokens)) clean.tokens = stringArray(raw.tokens, 100);
  if (Array.isArray(raw.distractorTokens)) clean.distractorTokens = stringArray(raw.distractorTokens, 20);
  // Идентификатор нужен для того, чтобы повтор ошибки не путался с исходным
  // вопросом после восстановления очереди. Старые сохранения просто получают
  // идентификаторы при загрузке, их поля не требуются.
  const questionId = safeId(raw.questionId);
  const retryOf = safeId(raw.retryOf);
  if (questionId) clean.questionId = questionId;
  if (retryOf) clean.retryOf = retryOf;
  if (raw.isRetry === true) clean.isRetry = true;
  if (Number.isFinite(raw.retryCount) && raw.retryCount >= 0) clean.retryCount = Math.floor(raw.retryCount);
  if (raw.retryScheduled === true) clean.retryScheduled = true;
  if (raw.grammarHintLocked === true) clean.grammarHintLocked = true;
  const ruleHint = hint(raw.ruleHint);
  const grammarHint = hint(raw.grammarHint);
  if (ruleHint) clean.ruleHint = ruleHint;
  if (grammarHint) clean.grammarHint = grammarHint;
  // Карточка восстанавливается по entryId из корпуса при загрузке, поэтому её
  // текст в сохранении дублировать не нужно: это лишние десятки КБ в
  // localStorage на каждую тренировку. Полные данные оставляем только для
  // вопросов без id (числа, время, дозировки).
  const savedEntry = entry(raw.entry);
  if (savedEntry && !clean.entryId) clean.entry = savedEntry;
  // promptHTML намеренно не сохраняется: при восстановлении показывается esc(q.prompt).
  return clean;
}

export function serializeQuestions(questions) {
  return Array.isArray(questions) ? questions.slice(0, 200).map(sanitizeQuestion).filter(Boolean) : [];
}

/** Восстанавливает связь вопроса с карточкой из текущего корпуса. */
export function restoreQuestions(questions, getEntry) {
  const source = Array.isArray(questions) ? questions.slice(0, 200) : [];
  // safeId также отклоняет имена prototype. Не теряем исходный битый id при
  // санитизации: иначе guard ниже не увидел бы его и оставил бы вопрос без
  // карточки вместо того, чтобы удалить привязанную к несуществующей карточке.
  const validSource = source.filter((raw) => {
    if (!isObject(raw)) return true;
    return [raw.entryId, raw.entry?.id].every((id) => !id || Boolean(safeId(id)));
  });
  return serializeQuestions(validSource).map((question) => {
    const id = question.entryId || question.entry?.id;
    const currentEntry = id && typeof getEntry === 'function' ? getEntry(id) : null;
    // Вопрос привязан к карточке, которой больше нет (своё слово удалили или
    // импорт заменил корпус): спрашивать его нельзя — ответ снова записал бы
    // прогресс по несуществующему id.
    if (id && !currentEntry) return null;
    if (currentEntry) question.entry = currentEntry;
    else if (!question.entry) delete question.entry;
    if (question.kind === 'plural' && !question.entry) return null;
    return question;
  }).filter(Boolean);
}

const mistakes = (value) => Array.isArray(value) ? value.slice(0, 200).map((raw) => {
  if (!isObject(raw)) return null;
  const clean = {
    de: text(raw.de, 5000), ru: text(raw.ru, 5000), label: text(raw.label, 5000),
    answer: text(raw.answer, 5000), speak: text(raw.speak, 5000), entryId: safeId(raw.entryId),
    // Связь ошибки с заданием раунда: по ней из итога открывается просмотр
    // вопроса, даже если у задания нет карточки (сборка, грамматика).
    questionId: safeId(raw.questionId),
  };
  return clean.de || clean.answer || clean.label ? clean : null;
}).filter(Boolean) : [];

const savedEntryIds = (value) => Array.isArray(value) ? value.slice(0, 200).map((item) => {
  if (typeof item === 'string') return safeId(item);
  return entry(item)?.id || '';
}).filter(Boolean) : [];

/** Общий формат записей activeSessions в хранилище прогресса. */
export function sanitizeSession(raw) {
  if (!isObject(raw)) return null;
  const kind = ['drill', 'cards', 'shadow', 'dialogue', 'reading'].includes(raw.kind) ? raw.kind : null;
  if (!kind) return null;
  const clean = {
    version: 1,
    kind,
    mode: text(raw.mode, 50),
    title: text(raw.title, 500),
    subtitle: text(raw.subtitle, 5000),
    updatedAt: count(raw.updatedAt, Date.now()),
  };
  // Ссылка на конкретную сущность (сценарий диалога, текст чтения) нужна,
  // чтобы восстановить именно её и открыть по кнопке «Продолжить».
  const entityId = safeId(raw.entityId);
  if (entityId) clean.entityId = entityId;
  if (kind === 'drill') {
    clean.questions = serializeQuestions(raw.questions);
    if (!clean.questions.length) return null;
    clean.idx = Math.min(count(raw.idx), clean.questions.length);
    clean.correct = count(raw.correct);
    clean.answered = count(raw.answered);
    clean.mistakes = mistakes(raw.mistakes);
    clean.locked = Boolean(raw.locked);
    clean.typedDraft = text(raw.typedDraft, 5000);
    // Пропущенные без штрафа вопросы: по ним итог исключает задания из
    // знаменателя, а после возврата кубик остаётся серым, а не «отвеченным».
    clean.skippedIds = Array.isArray(raw.skippedIds)
      ? raw.skippedIds.slice(0, 200).map((item) => safeId(typeof item === 'string' ? item.trim() : '')).filter(Boolean)
      : [];
    // Снимки ответов по questionId: по ним после возврата рисуются «кубики» с
    // результатом и открывается разбор прошлых заданий.
    clean.answers = {};
    if (isObject(raw.answers)) {
      for (const [id, value] of Object.entries(raw.answers).slice(0, 200)) {
        const key = safeId(id);
        if (!key || !isObject(value)) continue;
        clean.answers[key] = {
          typed: text(value.typed, 5000),
          ok: value.ok === true,
          usedIdx: Array.isArray(value.usedIdx)
            ? value.usedIdx.slice(0, 200).map((item) => count(item, -1)).filter((item) => item >= 0)
            : [],
          endings: Array.isArray(value.endings) ? value.endings.slice(0, 200).map((item) => text(item, 32)) : [],
        };
      }
    }
    // -1 — обычный режим; иначе индекс задания, открытого для просмотра.
    clean.reviewIdx = Number.isInteger(raw.reviewIdx) && raw.reviewIdx >= 0 && raw.reviewIdx < clean.questions.length
      ? raw.reviewIdx : -1;
    // Ответ, который уже показан на экране: по нему после возврата
    // восстанавливается разбор, а не «пустой» вопрос без объяснения.
    if (isObject(raw.lastAnswer)) {
      clean.lastAnswer = { typed: text(raw.lastAnswer.typed, 5000), ok: Boolean(raw.lastAnswer.ok) };
    }
    clean.buildUsedIdx = Array.isArray(raw.buildUsedIdx)
      ? raw.buildUsedIdx.slice(0, 200).map((item) => count(item, -1)).filter((item) => item >= 0)
      : [];
    // Вписанные окончания хранятся по позициям слов, поэтому пустые
    // значения остаются на своих местах.
    clean.buildEndings = Array.isArray(raw.buildEndings)
      ? raw.buildEndings.slice(0, 200).map((item) => text(item, 32))
      : [];
    clean.scheduleSrs = Boolean(raw.scheduleSrs);
    clean.retryBuildOnce = Boolean(raw.retryBuildOnce);
    clean.timed = Boolean(raw.timed);
    clean.seconds = Math.max(1, Math.min(3600, count(raw.seconds, 60)));
    clean.timeLeft = Math.max(0, Math.min(clean.seconds, count(raw.timeLeft, clean.seconds)));
    clean.backLabel = text(raw.backLabel, 100);
  } else if (kind === 'cards') {
    clean.queue = savedEntryIds(raw.queue);
    if (!clean.queue.length) return null;
    clean.i = Math.min(count(raw.i), clean.queue.length);
    clean.done = count(raw.done);
    clean.sessionCorrect = count(raw.sessionCorrect);
    clean.sessionMax = Math.max(clean.queue.length, count(raw.sessionMax, clean.queue.length));
    clean.direction = ['ru_de', 'de_ru', 'mix'].includes(raw.direction) ? raw.direction : 'ru_de';
    clean.currentDirection = ['ru_de', 'de_ru'].includes(raw.currentDirection) ? raw.currentDirection : '';
    clean.flipped = Boolean(raw.flipped);
    clean.flipNow = count(raw.flipNow);
    clean.flipSeed = typeof raw.flipSeed === 'number' && Number.isFinite(raw.flipSeed) ? raw.flipSeed : 0;
    clean.requeued = {};
    if (isObject(raw.requeued)) {
      for (const [id, value] of Object.entries(raw.requeued).slice(0, 200)) {
        if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
        clean.requeued[id] = Math.min(2, count(value));
      }
    }
  } else if (kind === 'shadow') {
    clean.items = Array.isArray(raw.items) ? raw.items.slice(0, 100).map((item) => {
      if (!isObject(item)) return null;
      const saved = entry(item.entry);
      const cleanItem = {
        text: text(item.text, 5000), ru: text(item.ru, 5000),
        entryId: safeId(item.entryId || saved?.id), entry: saved,
      };
      return cleanItem.text ? cleanItem : null;
    }).filter(Boolean) : [];
    if (!clean.items.length) return null;
    clean.i = Math.min(count(raw.i), clean.items.length);
    clean.done = count(raw.done);
  } else if (kind === 'dialogue') {
    if (!clean.entityId) return null;
    clean.step = count(raw.step);
    clean.total = count(raw.total);
    clean.correct = count(raw.correct);
    clean.answered = count(raw.answered);
    // История реплик целиком: по одному номеру шага восстановление показало бы
    // «правильные» реплики вместо тех, что выбрал пользователь.
    clean.stream = Array.isArray(raw.stream) ? raw.stream.slice(0, 100).map((m) => {
      if (!isObject(m)) return null;
      const who = text(m.who, 30);
      const de = text(m.de, 5000);
      if (!who || !de) return null;
      const cleanMsg = { who, de, ru: text(m.ru, 5000) };
      if (m.ok === true) cleanMsg.ok = true;
      else if (m.ok === false) cleanMsg.ok = false;
      return cleanMsg;
    }).filter(Boolean) : [];
    if (!clean.stream.length) return null;
  } else if (kind === 'reading') {
    if (!clean.entityId) return null;
    clean.qi = Math.min(count(raw.qi), 500);
    clean.total = count(raw.total);
    clean.qCorrect = count(raw.qCorrect);
    clean.showTranslation = Boolean(raw.showTranslation);
    // Уже показанный вопрос восстанавливается с обратной связью, чтобы
    // повторный вход не засчитывал тот же ответ дважды.
    clean.qAnswered = Boolean(raw.qAnswered);
    clean.qPicked = Number.isInteger(raw.qPicked) && raw.qPicked >= 0 && raw.qPicked < 20 ? raw.qPicked : null;
  }
  return clean;
}
