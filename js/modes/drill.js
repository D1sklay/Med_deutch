import { checkAnswer, norm, shuffle } from '../answer.js';
import { checkPluralAnswer } from '../plural.js';
import { recordAnswer, addMistake, clearMistake, schedule, recordSprint, getState, saveActiveSession, getActiveSession, clearActiveSession, addGrammarMistake, clearGrammarMistake } from '../store.js';
import { allEntries } from '../data/index.js';
import { beep } from '../audio.js';
import { esc, progressBar, speakBtn, bindSpeak, answerTextHTML, entryCardHTML, favoriteBtnHTML, bindFavorites } from '../ui/common.js';
import { icon, ringSVG } from '../ui/icons.js';
import { serializeQuestions, restoreQuestions } from '../session.js';
import {
  splitBuildText, normalizeBuildTokens, sanitizeBuildSelection,
  composeBuildSelection, evaluateBuild,
} from '../build.js';
import { analyzeBuildTokens, hasVerbEndings } from '../verb-endings.js';
import { grammarHintFor } from '../exercises.js';

const UMLAUTS = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'];

export const strictSentenceKey = (value) => String(value || '')
  .toLocaleLowerCase('de')
  .replace(/\p{P}/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const strictSentenceIssues = (typed, expected) => {
  const actual = strictSentenceKey(typed).split(' ').filter(Boolean);
  const target = strictSentenceKey(expected).split(' ').filter(Boolean);
  const issues = [];
  for (let i = 0; i < Math.max(actual.length, target.length); i++) {
    if (actual[i] !== target[i]) issues.push({ position: i + 1, actual: actual[i] || '—', expected: target[i] || '—' });
  }
  return issues;
};

const formulaWordKey = (value) => String(value || '')
  .replace(/[^A-Za-zÄÖÜäöüß]/g, '').toLowerCase();

/** Общий класс для обозначения и самой формы спрягаемого глагола. */
function grammarHintHTML(hint, id = 'buildGrammarHint') {
  if (!hint) return '';
  const parts = String(hint.formula || '').split(' → ');
  let verbIndex = Number.isInteger(hint.verbIndex) ? hint.verbIndex : -1;
  const verbKey = formulaWordKey(hint.verb);
  if (verbIndex >= 0 && verbKey && formulaWordKey(parts[verbIndex]) !== verbKey) {
    verbIndex = -1;
  }
  if (verbIndex < 0 && verbKey) {
    verbIndex = parts.findIndex((part) => formulaWordKey(part) === verbKey);
  }
  // Старые сохранённые подсказки не содержали метаданных. Если глагол
  // назван в правиле, находим его в формуле без догадки по суффиксу.
  if (verbIndex < 0 && !verbKey) {
    const match = String(hint.rule || '').match(/([A-Za-zÄÖÜäöüß]+)\s+—\s+спрягаемый глагол/);
    if (match) {
      const key = formulaWordKey(match[1]);
      verbIndex = parts.findIndex((part) => formulaWordKey(part) === key);
    }
  }
  const formulaHTML = parts.map((part, index) => {
    const content = answerTextHTML(part);
    return index === verbIndex
      ? `<span class="grammar-verb" data-grammar-verb>${content}</span>`
      : content;
  }).join(' → ');
  let ruleHTML = answerTextHTML(hint.rule || '');
  if (verbIndex >= 0) {
    ruleHTML = ruleHTML.replace(/спрягаемый глагол/gi, (label) =>
      `<span class="grammar-verb" data-grammar-verb>${label}</span>`);
  }
  const idHTML = id ? ` id="${esc(id)}"` : '';
  return `<div class="rule-hint"${idHTML} data-grammar-hint>
    <div class="rule-hint__head">${icon('lightbulb')}<strong>${esc(hint.title)}</strong></div>
    <div class="rule-hint__formula">${formulaHTML}</div>
    <p class="rule-hint__text">${ruleHTML}</p>
  </div>`;
}

/**
 * Универсальный движок упражнений: QCM, ввод, сборка фразы, диктант, спринт.
 */
export function runDrill(root, ctx, cfg) {
  const {
    mode, title, subtitle = '',
    scheduleSrs = false, timed = false, seconds = 60, icon: modeIcon = 'quiz',
    onFinish, onRestart, backLabel = 'К режиму',
  } = cfg;
  const sessionKey = cfg.sessionKey || `drill:${mode || 'drill'}`;
  const saved = cfg.resume ? getActiveSession(sessionKey) : null;
  const restored = saved?.kind === 'drill' && saved.mode === mode ? saved : null;
  const sourceQuestions = restored ? restored.questions : cfg.questions;
  const questions = (restored ? restoreQuestions(sourceQuestions, ctx.getEntry) : (sourceQuestions || []))
    .map((question) => ({ ...question }));

  // Пустая выборка: показываем понятный экран с возвратом, а не пустой shell
  // без кнопок (иначе после «Начать» нельзя было вернуться к лаунчеру).
  if (!questions.length) {
    // Восстанавливать нечего: вопросы отвалились (удалили свою карточку) —
    // сохранённую сессию убираем, иначе «Продолжить» вела в этот же экран.
    if (restored) clearActiveSession(sessionKey);
    setEmptyState();
    return;
  }

  function setEmptyState() {
    root.innerHTML = `<div class="section"><div class="card" style="max-width:520px">
      <h2>Нет вопросов для этой выборки</h2>
      <p class="muted">Снимите часть фильтров или выберите другую тему — по текущим условиям нечего спрашивать.</p>
      <div class="row"><button class="btn primary" id="emptyBackBtn">${esc(backLabel)}</button></div>
    </div></div>`;
    root.querySelector('#emptyBackBtn')?.addEventListener('click', () => {
      if (cfg.onBack) cfg.onBack();
      else ctx.go(mode || 'home');
    });
  }

  // Стабильный идентификатор отделяет исходный вопрос от его одного повтора.
  // Индекс в массиве нельзя использовать: при вставке повтора он сдвигается.
  const usedQuestionIds = new Set();
  questions.forEach((question, index) => {
    let id = String(question.questionId || '');
    if (!id || usedQuestionIds.has(id)) id = `question-${index + 1}`;
    while (usedQuestionIds.has(id)) id += '-x';
    question.questionId = id;
    usedQuestionIds.add(id);
  });

  let idx = restored ? Math.min(restored.idx, questions.length) : 0;
  let correct = restored ? restored.correct : 0;
  let answered = restored ? restored.answered : 0;
  let locked = false;
  // Ответ уже записан в статистику, но пользователь ушёл до кнопки «Дальше»:
  // восстанавливаем тот же разбор, чтобы не терять объяснение и подсказку.
  const restoredAnswer = restored?.locked && restored.lastAnswer
    ? {
      typed: String(restored.lastAnswer.typed || ''),
      ok: Boolean(restored.lastAnswer.ok),
      buildUsedIdx: Array.isArray(restored.buildUsedIdx) ? restored.buildUsedIdx : [],
      buildEndings: Array.isArray(restored.buildEndings) ? restored.buildEndings : [],
    }
    : null;
  // Старые сохранения (без lastAnswer) пропускают уже отвеченный вопрос.
  if (restored?.locked && !restoredAnswer) idx++;
  // Продолжение спринта идёт с уже набранными очками и остатком времени:
  // такой результат нельзя сравнивать с честным рекордом за 60 секунд.
  const resumedTimed = Boolean(restored?.timed);
  let pendingRestore = restoredAnswer;
  // Разбор уже отвеченного вопроса остаётся в lastAnswer, иначе persist()
  // записывал null, и следующее восстановление считало вопрос неотвеченным
  // (idx++ пропускал его, а сохранение оставалось locked без разбора).
  let lastAnswer = restoredAnswer;
  // Черновик «Сборки фразы», не доведённый до «Проверить»: выбранные слова и
  // вписанные окончания тоже нужно вернуть, а не только для отвеченного вопроса.
  const restoredDraft = restored && !restored.locked && Array.isArray(restored.buildUsedIdx) && restored.buildUsedIdx.length
    ? { questionIndex: restored.idx, usedIdx: restored.buildUsedIdx, endings: restored.buildEndings || [] }
    : null;
  let mistakes = restored ? restored.mistakes : [];
  let timeLeft = restored?.timed ? restored.timeLeft : seconds;
  let timer = null, endsAt = 0, finished = false;
  let buildTokens = [], buildUsed = [], buildUsedIdx = [], q = null, isChoice = false, keyHandler = null, typedDraft = String(restored?.typedDraft || '');
  let buildPunctuation = '', buildPunctuationSeparator = '';
  // Разбор токенов на основу и окончание плюс то, что пользователь вписал сам.
  let buildSplits = [], buildEndings = [];
  let buildEvaluation = null;

  function setKeyHandler(fn) {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = fn;
    if (fn) document.addEventListener('keydown', fn);
  }
  ctx.cleanup = () => {
    if (!finished) persist();
    stopTimer();
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  };

  let total = questions.length;
  // Повтор — практика без переоценки: знаменатель итогового раунда остаётся
  // равным числу исходных вопросов, даже если очередь выросла.
  const scoringTotal = Math.max(1, questions.filter((question) => !question.isRetry).length);
  // Старая сохранённая сессия не должна неожиданно изменить правила оценивания
  // после обновления. Новая сессия получает флаг вместе с настройкой раунда.
  const retryBuildOnce = questions.some((question) => question.kind === 'build') && (restored
    ? restored.retryBuildOnce === true
    : cfg.retryBuildOnce === true);
  if (idx >= total) return finish();

  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function persist() {
    if (finished || cfg.persist === false) return;
    if (timed && endsAt) timeLeft = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    saveActiveSession(sessionKey, {
      kind: 'drill', mode, title, subtitle, questions: serializeQuestions(questions),
      idx, correct, answered, mistakes, locked, scheduleSrs, backLabel, retryBuildOnce,
      timed, seconds, timeLeft, lastAnswer, buildUsedIdx, buildEndings, typedDraft,
    });
  }

  function finish() {
    finished = true;
    stopTimer();
    clearActiveSession(sessionKey);
    setKeyHandler(null);
    const acc = answered ? Math.round((correct / answered) * 100) : 0;
    if (timed && !resumedTimed) recordSprint(correct);
    const finishResult = { correct, answered, acc, mistakes };
    const finalTotal = retryBuildOnce ? scoringTotal : total;
    const pct = Math.round((correct / Math.max(1, timed ? answered : finalTotal)) * 100);
    root.innerHTML = `<div class="section">
      <h1>${esc(title)} — итог</h1>
      <div class="card" style="max-width:560px">
        <div class="row between" style="gap:24px">
          <div>
            <div class="stat-num" style="color:var(--accent)">${timed ? correct : `${correct} / ${finalTotal}`}</div>
            <div class="stat-label">${timed ? 'правильных за 60 секунд' : 'правильных ответов'}</div>
            <div class="stat-label" style="margin-top:6px">точность ${pct}%${timed && getState().stats.sprintBest ? ` · рекорд ${getState().stats.sprintBest}` : ''}${resumedTimed ? ' · продолжение сессии: рекорд не обновляется' : ''}</div>
          </div>
          ${ringSVG(pct, 96, 8)}
        </div>
        ${progressBar(pct)}
        ${mistakes.length ? `<div style="margin-top:20px"><h3>Стоит повторить (${mistakes.length})</h3>
          <div class="list">${mistakes.slice(0, 12).map((m) => `<div class="list row between">
            <div><strong>${answerTextHTML(m.label || m.de || m.answer || '')}</strong><div class="small muted">${esc(m.ru || '')}</div></div>
            ${speakBtn(m.speak || m.de || m.answer, ctx)}
          </div>`).join('')}</div></div>` : '<p class="muted" style="margin-top:18px">Ошибок нет — отличная работа!</p>'}
        <div class="row" style="margin-top:22px">
          <button class="btn primary" id="againBtn">Ещё раунд</button>
          <button class="btn" id="backBtn">${esc(backLabel)}</button>
          ${mistakes.some((m) => m.entryId && ctx.getEntry(m.entryId)) ? '<button class="btn" id="retryMissBtn">Разобрать ошибки</button>' : ''}
        </div>
      </div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelector('#againBtn')?.addEventListener('click', () => {
      if (cfg.onRestart) cfg.onRestart();
      else ctx.rerender();
    });
    root.querySelector('#backBtn')?.addEventListener('click', () => {
      if (cfg.onBack) cfg.onBack();
      else ctx.go(mode);
    });
    root.querySelector('#retryMissBtn')?.addEventListener('click', () => {
      const ids = [...new Set(mistakes.map((m) => m.entryId).filter(Boolean))];
      const entries = ids.map((id) => ctx.getEntry(id)).filter(Boolean);
      ctx.startSession('mistakes', entries);
    });
    cfg.onFinish?.(finishResult);
  }

  /** Возвращает пару «индекс плитки — окончание» без сдвига позиций. */
  function restoreBuildDraft(source) {
    if (!source || q?.kind !== 'build') return;
    const clean = sanitizeBuildSelection(source.usedIdx, source.endings, buildTokens.length);
    buildUsedIdx = clean.usedIdx;
    buildEndings = clean.endings;
    buildUsed = buildUsedIdx.map((tokenIndex) => buildTokens[tokenIndex]);
    buildEvaluation = evaluateBuild({
      answer: q.answer, acceptedAnswers: q.acceptedAnswers || q.entry?.buildAlternatives || [], tokens: buildTokens, usedIdx: buildUsedIdx,
      endings: buildEndings, splits: buildSplits,
      punctuation: buildPunctuation, separator: buildPunctuationSeparator,
    });
  }

  /**
   * Избранное доступно прямо в упражнении: id берём у вопроса, а если его нет
   * (старые сохранённые сессии, снимок entry) — ищем слово в корпусе.
   */
  function favoriteEntryId() {
    if (q?.entry?.id) return q.entry.id;
    if (q?.entryId && ctx.getEntry?.(q.entryId)) return q.entryId;
    return '';
  }

  function show() {
    if (timed && endsAt && Date.now() >= endsAt) { timeLeft = 0; return finish(); }
    if (timed && timeLeft <= 0) return finish();
    locked = false;
    lastAnswer = null;
    q = questions[idx];
    isChoice = q.kind === 'choice' || (!q.kind && Array.isArray(q.options));
    const isPlural = q.kind === 'plural' && Boolean(q.entry);
    const buildParts = q.kind === 'build' ? splitBuildText(q.answer) : null;
    buildTokens = q.kind === 'build' ? normalizeBuildTokens(q.tokens, q.answer) : [];
    buildPunctuation = buildParts?.punctuation || '';
    buildPunctuationSeparator = buildParts?.separator || '';
    const buildHint = q.kind === 'build'
      ? grammarHintHTML(q.grammarHintLocked
        ? q.grammarHint
        : (grammarHintFor(q.answer, q.entry) || q.grammarHint), 'buildHintContent')
      : '';
    buildSplits = q.kind === 'build' ? analyzeBuildTokens(buildTokens) : [];
    buildUsed = [];
    buildUsedIdx = [];
    buildEndings = [];
    buildEvaluation = null;
    if (pendingRestore && q.kind === 'build') {
      // Возвращаем уже собранную фразу: разбор должен выглядеть так же, как
      // до ухода из раздела.
      restoreBuildDraft(pendingRestore);
    } else if (restoredDraft && idx === restoredDraft.questionIndex && q.kind === 'build') {
      // Недовведённая сборка: возвращаем черновик, чтобы «Продолжить» не
      // начинало фразу с пустого слота.
      restoreBuildDraft(restoredDraft);
    }

    let body = '';
    if (isChoice) {
      body = `${q.speak ? `<div class="row" style="justify-content:center;margin-bottom:10px">${speakBtn(q.speak, ctx, { slow: true, label: `${icon('volume')} Прослушать ещё раз`, title: 'Повторно прослушать' })}</div>` : ''}
        <div class="options">${q.options.map((o, i) =>
        `<button class="opt" data-opt="${esc(o)}"><span class="kbd">${i + 1}</span><span>${esc(o)}</span></button>`).join('')}</div>`;
    } else if (q.kind === 'build') {
      body = `<div class="answer-slot build-slot" id="slot"></div>
        <div class="tokens" id="tokens">${buildTokens.map((t, i) => {
          const split = buildSplits[i];
          return split
            ? `<button class="token token--verb" data-ti="${i}" aria-label="${esc(split.stem)} — впишите окончание">${esc(split.stem)}<span class="token-ellipsis" aria-hidden="true">…</span></button>`
            : `<button class="token" data-ti="${i}">${esc(t)}</button>`;
        }).join('')}</div>
        <div class="row center" style="justify-content:center">
          <button class="btn sm ghost" id="buildHintBtn" type="button" aria-expanded="false" aria-controls="buildHintBox">${icon('lightbulb')} Подсказка</button>
          <button class="btn sm ghost" id="clearSlot">Очистить</button>
          <button class="btn primary" id="checkBtn">Проверить ↵</button>
        </div>
        <div id="buildHintBox" hidden>${buildHint}</div>`;
    } else {
      const hintBtn = q.hintWord || q.dictation
        ? `<button class="btn sm ghost" id="hintBtn" type="button">Подсказка: ${esc((q.hintWord || q.answer).slice(0, 2))}…</button>` : '';
      const hasRuleHint = isPlural && Boolean(q.ruleHint);
      const ruleHintBlock = hasRuleHint
        ? `<div class="row" style="justify-content:center;margin-bottom:12px"><button class="btn sm ghost" id="ruleHintBtn" type="button" aria-expanded="false">${icon('lightbulb')} Подсказка: сценарий</button></div>
          <div class="rule-hint" id="ruleHintBox" hidden>
            <div class="rule-hint__head">
              <span class="rule-hint__formula">${esc(q.ruleHint.formula)}</span>
              <strong>${esc(q.ruleHint.title)}</strong>
            </div>
            <p class="rule-hint__text">${esc(q.ruleHint.rule)}</p>
          </div>` : '';
      const showUmlauts = q.lang !== 'ru';
      const placeholder = q.dictation
        ? 'Напишите то, что слышите…'
        : isPlural ? 'Введите форму мн. числа…' : 'Введите ответ…';
      body = `${q.speak ? `<div class="row" style="justify-content:center;margin-bottom:10px">${speakBtn(q.speak, ctx, { slow: true, label: `${icon('volume')} Прослушать`, title: 'Прослушать ещё раз' })}</div>` : ''}
        <input id="answerInput" class="answer-input" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Ответ" aria-describedby="qCard" placeholder="${q.strictAnswer ? 'Напишите всё предложение по-немецки…' : placeholder}" value="${esc(q.strictAnswer && restored?.idx === idx ? typedDraft : '')}">
        ${showUmlauts ? `<div class="umlaut-bar">${UMLAUTS.map((c) => `<button class="btn sm" data-ins="${c}">${c}</button>`).join('')}</div>` : ''}
        <div class="row" style="justify-content:center">${hintBtn}<button class="btn primary" id="checkBtn">Проверить ↵</button></div>
        ${ruleHintBlock}`;
    }

    root.innerHTML = `<div class="section">
      <div class="row between" style="margin-bottom:10px">
        <h1 class="page-head__title" style="font-size:20px">${icon(modeIcon, 'head-ico')}<span>${esc(title)}</span></h1>
        <div class="row">
          ${favoriteBtnHTML(favoriteEntryId(), { label: 'это слово' })}
          ${timed ? `<span class="pill warn" id="timerPill">${icon('clock')} <span id="timerVal">${timeLeft}</span> с</span>` : `<span class="pill" aria-label="Вопрос ${idx + 1} из ${total}">${idx + 1} / ${total}</span>`}
          <span class="pill accent" aria-label="Верных ответов: ${correct}">${icon('check')} ${correct}</span>
        </div>
      </div>
      ${total <= 20 && !timed ? `<div class="dot-grid">${questions.map((_, i) =>
        `<span class="dot${i === idx ? ' now' : i < idx ? ' on' : ''}">${i + 1}</span>`).join('')}</div>` : ''}
      ${cfg.note ? `<details class="q-note"${cfg.note.open ? ' open' : ''}>
        <summary>${esc(cfg.note.title || 'Объяснение')}</summary>
        <div class="q-note__body">${cfg.note.html || esc(cfg.note.text || '')}</div>
      </details>` : ''}
      ${progressBar(((idx + (locked ? 1 : 0)) / total) * 100, `Вопрос ${idx + 1} из ${total}`)}
      <div class="card q-card" id="qCard" style="margin-top:16px" tabindex="-1" aria-live="off">
        ${subtitle ? `<div class="small muted" style="margin-bottom:10px">${esc(subtitle)}</div>` : ''}
        ${cfg.showEntryCard && q.entry ? `<div class="q-hint-card" style="margin-bottom:14px">
          <div class="small muted" style="margin-bottom:6px">Слово и пример — подсказка перед вопросом</div>
          ${entryCardHTML(q.entry, ctx, { showTopic: false, favorite: true })}
        </div>` : ''}
        ${q.isRetry ? '<div class="pill accent" style="margin-bottom:10px">Повтор ошибки · без переоценки</div>' : ''}
        <div class="q-prompt">${q.promptHTML || esc(q.prompt)}</div>
        ${q.sub ? `<div class="q-sub">${esc(q.sub)}</div>` : ''}
        ${body}
        <div id="feedbackSlot" role="status" aria-live="polite"></div>
      </div>
      <div class="row small muted" style="margin-top:10px;justify-content:center">
        <span><span class="kbd">Enter</span> проверить / дальше</span>
        <span><span class="kbd">T</span> озвучка</span>
        ${isPlural && q.ruleHint ? '<span><span class="kbd">H</span> правило</span>' : ''}
        ${q.kind === 'build' ? '<span><span class="kbd">H</span> подсказка</span>' : ''}
        ${isChoice ? `<span><span class="kbd">1–${Math.min(9, q.options.length)}</span> выбор</span>` : ''}
      </div>
    </div>`;
    bindSpeak(root, ctx);
    bindFavorites(root, ctx);
    // После звёздочки возвращаем курсор в поле ответа: она не должна отнимать
    // фокус у ввода, иначе следующий символ уходит «в никуда».
    root.querySelectorAll('[data-fav]').forEach((btn) => btn.addEventListener('click', () => {
      if (locked) return;
      const field = root.querySelector('#answerInput');
      if (field && !field.disabled && !('ontouchstart' in window)) field.focus();
    }));
    if (q.kind === 'build') renderSlot();

    if (q.speak && q.kind !== 'build') {
      // Сборка фразы — задание на самостоятельное восстановление порядка слов:
      // озвучивание правильного немецкого ответа до попытки раскрывает решение.
      // Для остальных форматов сохраняем прежнее поведение autoSpeak.
      // Без setTimeout сохраняется мобильный user gesture.
      ctx.autoSpeak(q.speak, q.dictation, q.dictation);
    }

    const toggleRuleHint = () => {
      const box = root.querySelector('#ruleHintBox');
      const btn = root.querySelector('#ruleHintBtn');
      if (!box || !btn || locked) return;
      const willShow = box.hidden;
      box.hidden = !willShow;
      btn.setAttribute('aria-expanded', String(willShow));
      btn.innerHTML = `${icon('lightbulb')} ${willShow ? 'Скрыть подсказку' : 'Подсказка: сценарий'}`;
      const inp = root.querySelector('#answerInput');
      if (inp && !inp.disabled && !('ontouchstart' in window)) inp.focus();
    };
    const toggleBuildHint = () => {
      const box = root.querySelector('#buildHintBox');
      const btn = root.querySelector('#buildHintBtn');
      if (!box || !btn || locked) return;
      const willShow = box.hidden;
      box.hidden = !willShow;
      btn.setAttribute('aria-expanded', String(willShow));
      btn.innerHTML = `${icon('lightbulb')} ${willShow ? 'Скрыть подсказку' : 'Подсказка'}`;
    };

    document.activeElement?.blur?.();
    const autoFocus = root.querySelector('#answerInput');
    if (autoFocus && !('ontouchstart' in window)) autoFocus.focus();
    // Вопрос с вариантами: фокус на карточке вопроса, чтобы скринридер прочитал
    // новый вопрос, а стрелки/Tab вели себя предсказуемо.
    if (isChoice) root.querySelector('#qCard')?.focus?.();

    if (isChoice) {
      root.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => submit(b.dataset.opt)));
    } else if (q.kind === 'build') {
      root.querySelectorAll('[data-ti]').forEach((b) => b.addEventListener('click', () => {
        const i = +b.dataset.ti;
        if (b.classList.contains('used')) return;
        buildUsed.push(buildTokens[i]);
        buildUsedIdx.push(i);
        buildEndings.push('');
        renderSlot();
        // Ставим курсор в поле окончания: так его можно вписать, не целясь мышью.
        if (buildSplits[i]) root.querySelector(`[data-ending-pos="${buildUsed.length - 1}"]`)?.focus();
      }));
      root.querySelector('#clearSlot')?.addEventListener('click', () => {
        buildUsed = [];
        buildUsedIdx = [];
        buildEndings = [];
        root.querySelectorAll('[data-ti]').forEach((b) => b.classList.remove('used'));
        renderSlot();
      });
      root.querySelector('#checkBtn')?.addEventListener('click', submitBuild);
      root.querySelector('#buildHintBtn')?.addEventListener('click', toggleBuildHint);
    } else {
      root.querySelectorAll('[data-ins]').forEach((b) => b.addEventListener('click', () => {
        const inp = root.querySelector('#answerInput');
        if (!inp) return;
        const p = inp.selectionStart ?? inp.value.length;
        inp.value = inp.value.slice(0, p) + b.dataset.ins + inp.value.slice(inp.selectionEnd ?? p);
        inp.focus();
        inp.setSelectionRange(p + b.dataset.ins.length, p + b.dataset.ins.length);
        if (q.strictAnswer) { typedDraft = inp.value; persist(); }
      }));
      root.querySelector('#checkBtn')?.addEventListener('click', () => submit(root.querySelector('#answerInput').value));
      root.querySelector('#answerInput')?.addEventListener('input', (e) => { if (q.strictAnswer) { typedDraft = e.target.value; persist(); } });
      root.querySelector('#hintBtn')?.addEventListener('click', () => {
        const inp = root.querySelector('#answerInput');
        if (inp) { inp.value = (q.hintWord || q.answer.slice(0, 2)); inp.focus(); }
      });
      root.querySelector('#ruleHintBtn')?.addEventListener('click', toggleRuleHint);
      root.querySelector('#answerInput')?.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        // Без stopPropagation тот же Enter долетал до обработчика на document:
        // он видел уже заблокированный вопрос и перелистывал его, не показав
        // разбор. Теперь Enter только проверяет ответ.
        e.preventDefault();
        e.stopPropagation();
        if (!locked) submit(e.target.value);
      });
    }

    setKeyHandler((e) => {
      if (e.repeat || e.defaultPrevented) return;
      // Разметку могли заменить другим экраном: старый обработчик не должен
      // перехватывать клавиши и мешать новому упражнению.
      if (root.isConnected === false) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 't' && q.speak) { e.preventDefault(); ctx.speak(q.speak, true); return; }
      if (e.key.toLowerCase() === 'h' && !locked && (isPlural || q.kind === 'build')) {
        e.preventDefault();
        if (q.kind === 'build') toggleBuildHint();
        else toggleRuleHint();
        return;
      }
      if (isChoice && !locked && /^[1-9]$/.test(e.key)) {
        const o = q.options[+e.key - 1];
        if (o) { e.preventDefault(); submit(o); }
      } else if (e.key === 'Enter' && locked && tag !== 'BUTTON') {
        e.preventDefault(); next();
      }
    });

    if (pendingRestore) {
      const pending = pendingRestore;
      pendingRestore = null;
      // lastAnswer восстанавливаем до persist(): иначе сохранение теряло разбор
      // и следующее «Продолжить» пропускало вопрос.
      lastAnswer = { typed: pending.typed, ok: pending.ok };
      const restoredPlural = q.kind === 'plural' && q.entry ? checkPluralAnswer(pending.typed, q.entry) : null;
      renderAnswerState(pending.typed, pending.ok, restoredPlural);
    }
    persist();
  }

  function renderSlot() {
    const slot = root.querySelector('#slot');
    if (!slot) return;
    root.querySelectorAll('#tokens [data-ti]').forEach((b) => {
      b.classList.toggle('used', buildUsedIdx.includes(+b.dataset.ti));
    });
    const wordsHTML = buildUsed.map((t, pos) => {
      const split = buildSplits[buildUsedIdx[pos]];
      if (!split) {
        return `<button class="token" data-slot-pos="${pos}" title="Убрать слово"${locked ? ' disabled' : ''}>${esc(t)}</button>`;
      }
      const typed = String(buildEndings[pos] || '');
      const mark = locked ? (typed.toLowerCase() === split.ending.toLowerCase() ? ' correct' : ' wrong') : '';
      return `<span class="build-word">
        <button class="token token--stem" data-slot-pos="${pos}" title="Убрать основу"${locked ? ' disabled' : ''}>${esc(split.stem)}</button>
        <span class="ending-field${mark}">
          <input class="ending-input" data-ending-pos="${pos}" type="text" value="${esc(typed)}"
            placeholder="${'·'.repeat(split.ending.length)}" maxlength="${split.ending.length + 2}"
            aria-label="Окончание глагола «${esc(split.stem)}»" autocomplete="off" autocorrect="off"
            autocapitalize="off" spellcheck="false"${locked ? ' disabled' : ''}>
          ${split.suffix ? `<span class="ending-suffix">${esc(split.suffix)}</span>` : ''}
        </span>
      </span>`;
    }).join('');
    const punctuationHTML = buildPunctuation
      ? `<span class="build-punctuation" data-build-punctuation title="Конечный знак уже добавлен" aria-label="Конечный знак препинания: ${esc(buildPunctuation)}">${esc(buildPunctuation)}</span>`
      : '';
    const hints = [];
    if (buildPunctuation) hints.push('конечный знак уже добавлен');
    if (hasVerbEndings(buildSplits)) hints.push('глаголы ставятся без окончания — впишите его');
    const hint = buildUsed.length
      ? ''
      : hints.length
        ? `Соберите слова · ${hints.join(' · ')}`
        : 'Нажимайте на слова по порядку · нажмите на слово выше, чтобы убрать его';
    slot.innerHTML = `${hint ? `<span class="small muted build-slot-hint">${hint}</span>` : ''}
      <div class="build-answer-line">${wordsHTML}${punctuationHTML}</div>`;
    if (locked) return;
    slot.querySelectorAll('[data-slot-pos]').forEach((btn) => btn.addEventListener('click', () => {
      if (locked) return;
      const pos = +btn.dataset.slotPos;
      buildUsed.splice(pos, 1);
      buildUsedIdx.splice(pos, 1);
      buildEndings.splice(pos, 1);
      renderSlot();
    }));
    slot.querySelectorAll('[data-ending-pos]').forEach((inp) => {
      inp.addEventListener('input', () => { buildEndings[+inp.dataset.endingPos] = inp.value; });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          if (!locked) submitBuild();
        }
      });
    });
  }

  function currentBuildEvaluation() {
    return evaluateBuild({
      answer: q.answer, acceptedAnswers: q.acceptedAnswers || q.entry?.buildAlternatives || [], tokens: buildTokens, usedIdx: buildUsedIdx,
      endings: buildEndings, splits: buildSplits,
      punctuation: buildPunctuation, separator: buildPunctuationSeparator,
    });
  }

  /** Слово целиком: основа + вписанное окончание + пунктуация токена. */
  function composeBuildAnswer() {
    return composeBuildSelection({
      tokens: buildTokens, usedIdx: buildUsedIdx, endings: buildEndings, splits: buildSplits,
      punctuation: buildPunctuation, separator: buildPunctuationSeparator,
    });
  }

  /** Возвращаем ошибочную сборку один раз ближе к концу текущего раунда. */
  function scheduleBuildRetry() {
    if (!retryBuildOnce || timed || q.kind !== 'build' || q.isRetry || q.retryScheduled) return;
    if (questions.length >= 200) return; // serializeQuestions хранит не более 200 вопросов
    const originalId = q.questionId;
    let retryId = `${originalId}:retry`;
    while (usedQuestionIds.has(retryId)) retryId += '-x';
    usedQuestionIds.add(retryId);
    const retry = {
      ...q,
      questionId: retryId,
      retryOf: originalId,
      retryCount: 1,
      isRetry: true,
    };
    // Пометка исходного вопроса сохраняется вместе с сессией и является
    // дополнительной защитой от повторной вставки при восстановлении.
    q.retryScheduled = true;
    const insertAt = Math.min(questions.length, Math.max(idx + 1, questions.length - 2));
    questions.splice(insertAt, 0, retry);
    total = questions.length;
  }

  /** Проверка сборки: сначала убеждаемся, что все окончания вписаны. */
  function submitBuild() {
    if (locked) return;
    if (!buildUsed.length) {
      ctx.toast('Добавьте хотя бы одно слово');
      return;
    }
    const missing = buildUsed
      .map((_, pos) => pos)
      .find((pos) => buildSplits[buildUsedIdx[pos]] && !String(buildEndings[pos] || '').trim());
    if (missing !== undefined) {
      ctx.toast('Впишите окончание глагола');
      const input = root.querySelector(`[data-ending-pos="${missing}"]`);
      input?.focus();
      return;
    }
    buildEvaluation = currentBuildEvaluation();
    submit(composeBuildAnswer(), buildEvaluation);
  }

  function submit(typed, buildResult = null) {
    if (locked) return;
    if (timed && endsAt && Date.now() >= endsAt) {
      timeLeft = 0;
      finish();
      return;
    }
    if (q.kind === 'build' && !buildUsed.length) {
      ctx.toast('Добавьте хотя бы одно слово');
      return;
    }
    if (!typed || !String(typed).trim()) {
      ctx.toast('Введите ответ или выберите вариант');
      return;
    }
    if (q.kind === 'build' && !buildResult) {
      buildResult = currentBuildEvaluation();
      buildEvaluation = buildResult;
    }
    locked = true;
    const isRetry = retryBuildOnce && q.kind === 'build' && q.isRetry === true;
    if (!isRetry) answered++;
    const isPlural = q.kind === 'plural' && Boolean(q.entry);
    const pluralRes = isPlural ? checkPluralAnswer(typed, q.entry) : null;
    const ok = isPlural
      ? pluralRes.ok
      : isChoice
        ? norm(typed) === norm(q.answer)
        : q.strictAnswer
          ? strictSentenceKey(typed) === strictSentenceKey(q.answer)
          : buildResult
          ? buildResult.ok
          : checkAnswer(typed, q.answer).ok;

    if (ok) {
      if (!isRetry) {
        correct++;
        if (!timed) {
          recordAnswer(true);
          if (q.entryId) clearMistake(q.entryId);
          // Упражнения ставят полноценные оценки SRS: верный ответ = good,
          // ошибка = again. Оценка фиксируется в момент ответа (Date.now()).
          if (scheduleSrs && q.entryId) schedule(q.entryId, 'good');
          // Грамматика: у вопроса есть правило, но может не быть карточки — журнал правил.
          if (q.ruleId) clearGrammarMistake(q.ruleId, q.prompt);
        }
      }
      beep('ok', ctx.getSettings().beep !== false);
    } else {
      if (!isRetry) {
        if (!timed) {
          recordAnswer(false);
          if (q.entryId) addMistake(q.entryId, mode);
          if (scheduleSrs && q.entryId) schedule(q.entryId, 'again');
          if (q.ruleId) addGrammarMistake(q.ruleId, q.ruleTitle, q);
          // «До правильного ответа»: вопрос возвращается в конец очереди, пока
          // пользователь не ответит верно. Ограничение — предел сохранения.
          if (cfg.repeatUntilCorrect && questions.length < 200) {
            questions.push(q);
            total = questions.length;
          }
        }
        // В timed-режиме локальный список ошибок по-прежнему пополняется,
        // как и раньше; только повтор ошибки не должен этого делать.
        mistakes.push(q.entry
          ? { ...q.entry, label: q.mistakeLabel, speak: q.speakAnswer || q.speak || q.entry.de, answer: q.answer, entryId: q.entryId }
          : { de: q.speak || q.prompt.replace('___', q.answer), ru: q.sub || '', answer: q.answer, entryId: q.entryId });
        // Отдельный режим повтора не заменяет repeatUntilCorrect уроков:
        // здесь вопрос возвращается ровно один раз и только для сборки.
        scheduleBuildRetry();
      }
      beep('bad', ctx.getSettings().beep !== false);
    }

    // Сохраняем и ответ, и флаг locked: после возврата не будет двойного счёта,
    // а экран разбора восстановится по lastAnswer.
    lastAnswer = { typed: String(typed), ok };
    renderAnswerState(String(typed), ok, pluralRes);
    persist();
  }

  /** Единый вид «ответ уже дан»: подсветка, объяснение и кнопка «Дальше». */
  function renderAnswerState(typed, ok, pluralRes = null) {
    if (!locked) locked = true;
    // В сборке слот перерисовывается в «отвеченном» виде: видно, какие
    // окончания вписаны верно, какие нет.
    if (q.kind === 'build') renderSlot();
    const isPlural = q.kind === 'plural' && Boolean(q.entry);

    // Подсветка вариантов
    root.querySelectorAll('[data-opt]').forEach((b) => {
      b.disabled = true;
      if (norm(b.dataset.opt) === norm(q.answer)) b.classList.add('correct');
      else if (norm(b.dataset.opt) === norm(typed)) b.classList.add('wrong');
    });
    const inp = root.querySelector('#answerInput');
    if (inp) {
      inp.disabled = true;
      inp.classList.add(ok ? 'correct' : 'wrong');
    }
    root.querySelectorAll('#checkBtn, [data-ti], [data-slot-pos], [data-ins], #hintBtn, #ruleHintBtn, #buildHintBtn, #clearSlot').forEach((b) => { b.disabled = true; });
    if (q.kind === 'build') {
      const hintBox = root.querySelector('#buildHintBox');
      if (hintBox) hintBox.hidden = true;
      root.querySelector('#buildHintBtn')?.setAttribute('aria-expanded', 'false');
    }

    const checked = isPlural
      ? checkAnswer(String(typed || '').trim().replace(/^die\s+/i, ''), q.entry.plural)
      : q.kind === 'type' ? checkAnswer(typed, q.answer) : null;
    const diffHTML = (!ok && checked?.diff && pluralRes?.reason !== 'umlaut')
      ? `<div class="diff">${checked.diff.map((x) => `<span class="${x.ok ? '' : 'bad'}">${esc(x.ch)}</span>`).join('')}</div>` : '';
    const warnHTML = (!ok && pluralRes?.message)
      ? `<div class="explain" style="color:var(--warn)">${esc(pluralRes.message)}</div>` : '';
    const sentenceIssues = !ok && q.strictAnswer ? strictSentenceIssues(typed, q.answer) : [];
    const sentenceIssuesHTML = sentenceIssues.length ? `<div class="explain" style="color:var(--warn)">Сверьте формы и порядок слов: ${sentenceIssues.map((issue) => `позиция ${issue.position}: «${esc(issue.actual)}» → «${esc(issue.expected)}»`).join('; ')}</div>` : '';
    const buildResult = q.kind === 'build' ? (buildEvaluation || currentBuildEvaluation()) : null;
    const endingIssues = !ok && buildResult ? buildResult.endingIssues : [];
    const endingHTML = endingIssues.length
      ? `<div class="explain" style="color:var(--warn)">Окончание глагола: ${endingIssues
        .map((issue) => `${issue.typed ? `вы вписали «${esc(issue.typed)}», ` : 'поле осталось пустым, '}нужно <strong>${esc(issue.expected)}</strong>`)
        .join('; ')}</div>` : '';
    const orderIssues = !ok && buildResult ? buildResult.orderIssues : [];
    const orderHTML = orderIssues.length
      ? `<div class="explain" style="color:var(--warn)">Порядок слов: ${orderIssues.map((issue) => {
        if (issue.type === 'missing') return `не хватает «${esc(issue.expected)}»`;
        if (issue.type === 'extra') return `лишнее слово «${esc(issue.actual)}»`;
        if (issue.type === 'duplicate') return 'одна плитка использована повторно';
        if (issue.type === 'invalid') return 'черновик содержит некорректную плитку';
        return `позиция ${issue.position + 1}: вместо «${esc(issue.actual)}» нужно «${esc(issue.expected)}»`;
      }).join('; ')}</div>` : '';
    const buildScoreHTML = buildResult
      ? `<div class="explain build-score" data-build-score>Позиций верно: ${buildResult.correctPositions} / ${buildResult.totalPositions} (${buildResult.score}%). Полный ответ засчитывается только при 100%.</div>`
      : '';
    const explainText = q.explain || q.explanation || '';
    const retryNoteHTML = retryBuildOnce && q.isRetry
      ? '<div class="explain">Это повтор ошибки: итоговая оценка и статистика первой попытки не меняются.</div>'
      : '';
    const answerHTML = answerTextHTML(q.answer);
    const correctAnswerHTML = ok ? `<div class="explain">Правильный ответ: <strong>${answerHTML}</strong></div>` : '';
    const explainHTML = explainText ? answerTextHTML(explainText) : '';
    const currentGrammarHint = q.kind === 'build'
      ? (q.grammarHintLocked ? q.grammarHint : (grammarHintFor(q.answer, q.entry) || q.grammarHint))
      : q.grammarHint;
    const buildGrammarHintHTML = q.kind === 'build' || q.strictAnswer
      ? grammarHintHTML(currentGrammarHint)
      : '';
    const exHTML = q.exDe
      ? `<div class="example"><div class="de">${answerTextHTML(q.exDe)}</div><div class="ru">${esc(q.exRu)}</div></div>` : '';
    const feedbackSpeak = q.speakAnswer || q.speak;
    // Полоса прогресса не перерисовывается целиком: после ответа обновляем
    // только её значение, иначе aria-valuenow остаётся на предыдущем вопросе.
    const bar = root.querySelector('.progress');
    if (bar) {
      const w = Math.max(0, Math.min(100, Math.round(((idx + 1) / total) * 100)));
      bar.setAttribute('aria-valuenow', String(w));
      const fill = bar.querySelector('span');
      if (fill) fill.style.width = `${w}%`;
    }
    const nextLabel = idx + 1 < total ? 'Дальше ↵' : 'Завершить ↵';
    root.querySelector('#feedbackSlot').innerHTML = `<div class="feedback ${ok ? 'ok' : 'bad'}">
      <div class="row between"><strong class="row" style="gap:7px">${icon(ok ? 'checkCircle' : 'xCircle')} ${ok ? 'Верно' : 'Не совсем'}</strong>
      ${feedbackSpeak ? speakBtn(feedbackSpeak, ctx, { title: 'Повторить озвучку' }) : ''}</div>
      ${!ok ? `<div class="explain">Правильный ответ: <strong>${answerHTML}</strong></div>${sentenceIssuesHTML}${warnHTML}${orderHTML}${endingHTML}${diffHTML}` : correctAnswerHTML}
      ${buildScoreHTML}
      ${retryNoteHTML}
      ${explainText ? `<div class="explain">${explainHTML}</div>` : ''}
      ${buildGrammarHintHTML}
      ${exHTML}
      <div style="margin-top:10px"><button class="btn primary sm" id="nextBtn">${esc(nextLabel)} ${icon('arrowRight')}</button></div>
    </div>`;
    bindSpeak(root.querySelector('#feedbackSlot'), ctx);
    const nextBtn = root.querySelector('#nextBtn');
    nextBtn.addEventListener('click', next);
    // После ответа фокус уходит на «Дальше»: клавиатура и скринридер
    // продолжают поток одним Enter, не разыскивая кнопку заново.
    nextBtn.focus?.();
  }

  function next() {
    typedDraft = '';
    idx++;
    if (timed && timeLeft <= 0) return finish();
    if (idx >= total) return finish();
    show();
  }

  if (timed) {
    endsAt = Date.now() + timeLeft * 1000;
    timer = setInterval(() => {
      timeLeft = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      const v = root.querySelector('#timerVal');
      if (v) v.textContent = timeLeft;
      if (timeLeft <= 0) finish();
    }, 250);
  }

  show();
}
