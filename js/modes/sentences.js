import { buildQuestions, buildTextFor, canAskBuild } from '../exercises.js';
import { allEntries } from '../data/index.js';
import { getActiveSession, saveActiveSession, clearActiveSession, setSetting } from '../store.js';
import { SATZBAU_VERBS } from '../data/satzbau.js';
import { makeSatzbauQuestions } from '../satzbau.js';
import { shuffle } from '../answer.js';
import { esc } from '../ui/common.js';
import { icon } from '../ui/icons.js';
import { runDrill } from './drill.js';
import { syncHash } from '../ui/deep-link.js';

const SESSION_KEY = 'drill:sentences';
const ROUND_SIZE = 12;

export const SENTENCE_LEVELS = Object.freeze({
  easy: { label: 'Легко', minWords: 3, maxWords: 5, buildCount: 9, transformCount: 3, traps: false },
  normal: { label: 'Обычно', minWords: 3, maxWords: 9, buildCount: 8, transformCount: 4, traps: false },
  hard: { label: 'Сложнее', minWords: 5, maxWords: 16, buildCount: 6, transformCount: 6, traps: true },
});

const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

/**
 * Builds a balanced round from ordinary sentence cards and curated,
 * grammatically verified transformations. Every generated item still uses
 * the existing strict build evaluator and session serializer.
 */
export function buildSentenceRound(entries, level = 'normal', track = 'all') {
  const config = Object.prototype.hasOwnProperty.call(SENTENCE_LEVELS, level)
    ? SENTENCE_LEVELS[level]
    : SENTENCE_LEVELS.normal;
  const source = (Array.isArray(entries) ? entries : []).filter((entry) => {
    if (track === 'klinik') return entry.track === 'klinik';
    if (track === 'alltag') return entry.track === 'alltag' || entry.track === 'basis';
    return true;
  });
  const candidates = source.filter((entry) => {
    if (!canAskBuild(entry)) return false;
    const sentence = buildTextFor(entry);
    const length = wordCount(sentence);
    if (length < config.minWords || length > config.maxWords) return false;
    if (level === 'easy' && (
      /[?!,;]/.test(sentence)
      || /\b(?:kann|kannst|können|könnt|muss|musst|müssen|müsst|darf|darfst|dürfen|soll|sollst|sollen|will|willst|wollen|möchte|möchten)\b/i.test(sentence)
      || /\b(?:nicht|kein|keine|keinen|keinem|keiner)\b/i.test(sentence)
      || /\b(?:weil|dass|ob|wenn|obwohl|damit|falls|bevor|nachdem|sobald|da)\b/i.test(sentence)
      || /\b(?:und|oder|aber)\b/i.test(sentence)
    )) return false;
    return true;
  });
  const buildTargetCount = track === 'alltag' ? ROUND_SIZE : config.buildCount;
  const transformTargetCount = track === 'alltag' ? 0 : config.transformCount;
  const build = buildQuestions('build', candidates, buildTargetCount, {
    withTraps: config.traps,
  });

  const transformations = [];
  for (const verb of (track === 'alltag' ? [] : SATZBAU_VERBS)) {
    if (level === 'easy') {
      const questions = makeSatzbauQuestions({ verbId: verb.id });
      transformations.push(...questions.filter((question) => question.grammarHint?.title === 'Порядок слов в утверждении'));
    } else {
      transformations.push(...makeSatzbauQuestions({ verbId: verb.id }));
    }
  }

  const selectedBuild = shuffle(build).slice(0, buildTargetCount);
  const buildAnswers = new Set(selectedBuild.map((question) => question.answer));
  const availableTransforms = transformations.filter((question) => !buildAnswers.has(question.answer));
  const selectedTransforms = [];
  if (level === 'easy') {
    selectedTransforms.push(...shuffle(availableTransforms).slice(0, transformTargetCount));
  } else {
    // Every standard round deliberately touches the four core patterns;
    // the harder level adds two extra mixed transformations.
    const coreForms = [
      'Порядок слов в утверждении',
      'Порядок слов в вопросе да / нет',
      'Отрицание существительного',
      'Конструкция с модальным глаголом',
    ];
    for (const title of coreForms) {
      const candidatesForForm = availableTransforms.filter((question) => question.grammarHint?.title === title);
      const picked = shuffle(candidatesForForm).find((question) =>
        !selectedTransforms.some((item) => item.answer === question.answer));
      if (picked) selectedTransforms.push(picked);
    }
    const usedAnswers = new Set(selectedTransforms.map((question) => question.answer));
    const remaining = shuffle(availableTransforms.filter((question) => !usedAnswers.has(question.answer)));
    selectedTransforms.push(...remaining.slice(0, transformTargetCount - selectedTransforms.length));
  }
  let questions = [];
  while (selectedBuild.length || selectedTransforms.length) {
    if (selectedBuild.length) questions.push(selectedBuild.shift());
    if (selectedTransforms.length) questions.push(selectedTransforms.shift());
  }
  questions.splice(ROUND_SIZE);

  // Small custom vocabularies may not contain enough sentences at the chosen
  // level. Fill the round with verified transformations instead of failing.
  if (questions.length < ROUND_SIZE) {
    const used = new Set(questions.map((question) => question.answer));
    const fallback = shuffle(availableTransforms.filter((question) => !used.has(question.answer)));
    questions = [...questions, ...fallback.slice(0, ROUND_SIZE - questions.length)];
  }
  return questions;
}

export function renderSentenceLauncher(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup?.();
  ctx.cleanup = null;
  const savedLevel = ctx.getSettings().sentenceLevel;
  let level = Object.prototype.hasOwnProperty.call(SENTENCE_LEVELS, savedLevel) ? savedLevel : 'normal';
  let track = ['alltag', 'klinik', 'all'].includes(ctx.getSettings().sentenceTrack) ? ctx.getSettings().sentenceTrack : 'alltag';

  const render = () => {
    let saved = getActiveSession(SESSION_KEY);
    // Migrate old unfinished rounds without discarding their answers or position.
    if (!saved) {
      for (const legacyKey of ['drill:build', 'drill:satzbau']) {
        const legacy = getActiveSession(legacyKey);
        if (legacy?.kind === 'drill' && ['build', 'satzbau'].includes(legacy.mode)) {
          const migrated = { ...legacy, mode: 'sentences' };
          if (saveActiveSession(SESSION_KEY, migrated)) {
            clearActiveSession(legacyKey);
            saved = getActiveSession(SESSION_KEY);
            break;
          }
        }
      }
    }
    const canResume = saved?.kind === 'drill' && saved.mode === 'sentences';
    const config = SENTENCE_LEVELS[level];
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('blocks', 'head-ico')}<span>Построение фраз</span></h1>
      <p class="lead">Собирайте немецкие предложения и тренируйте порядок слов. Типы заданий чередуются автоматически.</p>
      <div class="card" style="max-width:680px">
        <div class="small muted" style="margin-bottom:8px">Направление</div>
        <div class="row" style="gap:8px;flex-wrap:wrap" role="group" aria-label="Направление фраз">
          <button type="button" class="btn sm ${track === 'alltag' ? 'primary' : 'ghost'}" data-track="alltag" aria-pressed="${track === 'alltag'}">Повседневные</button>
          <button type="button" class="btn sm ${track === 'klinik' ? 'primary' : 'ghost'}" data-track="klinik" aria-pressed="${track === 'klinik'}">Медицинские</button>
          <button type="button" class="btn sm ${track === 'all' ? 'primary' : 'ghost'}" data-track="all" aria-pressed="${track === 'all'}">Все вперемешку</button>
        </div>
        <div class="small muted" style="margin:18px 0 8px">Сложность</div>
        <div class="row" style="gap:8px;flex-wrap:wrap" role="group" aria-label="Сложность тренировки">
          ${Object.entries(SENTENCE_LEVELS).map(([id, item]) => `<button type="button" class="btn sm ${id === level ? 'primary' : 'ghost'}" data-level="${id}" aria-pressed="${id === level}">${esc(item.label)}</button>`).join('')}
        </div>
        <p class="small muted" style="margin:12px 0 0">${level === 'easy'
          ? 'Короткие предложения и базовый порядок слов.'
          : level === 'hard'
            ? 'Более длинные предложения, преобразования и дополнительные плитки.'
            : 'Короткие и средние предложения, вопросы, отрицания и модальные глаголы.'}</p>
        <div class="row" style="margin-top:18px;gap:10px;flex-wrap:wrap;align-items:center">
          <button type="button" class="btn primary" id="startBtn">${icon('play')} Начать · 12 заданий</button>
          ${canResume ? '<button type="button" class="btn sm ghost" id="resumeBtn">Продолжить тренировку</button>' : ''}
        </div>
      </div>
      <p class="small muted" style="margin-top:12px">После каждого ответа вы увидите правильный вариант и объяснение. Сложность можно менять перед следующим раундом.</p>
    </div>`;

    root.querySelectorAll('[data-track]').forEach((button) => button.addEventListener('click', () => {
      track = ['alltag', 'klinik', 'all'].includes(button.dataset.track) ? button.dataset.track : 'alltag';
      setSetting('sentenceTrack', track);
      render();
    }));
    root.querySelectorAll('[data-level]').forEach((button) => button.addEventListener('click', () => {
      level = Object.prototype.hasOwnProperty.call(SENTENCE_LEVELS, button.dataset.level)
        ? button.dataset.level
        : 'normal';
      setSetting('sentenceLevel', level);
      setSetting('sentenceStreak', 0);
      render();
    }));
    root.querySelector('#startBtn')?.addEventListener('click', () => start(false));
    root.querySelector('#resumeBtn')?.addEventListener('click', () => start(true));
    // Пришли по «Продолжить» с дашборда (#sentences/resume): сразу в раунд.
    if (canResume && typeof location !== 'undefined' && location.hash.split('/')[1] === 'resume') {
      syncHash('sentences');
      root.querySelector('#resumeBtn')?.click();
    }
  };

  const start = (resume) => {
    const questions = resume ? [] : buildSentenceRound(allEntries(ctx.getState().custom), level, track);
    if (!resume && !questions.length) {
      ctx.toast('Пока нет подходящих фраз. Добавьте карточки с примерами из трёх и более слов.');
      return;
    }
    runDrill(root, ctx, {
      questions,
      mode: 'sentences',
      sessionKey: SESSION_KEY,
      resume,
      title: 'Построение фраз',
      subtitle: 'Сборка предложений и порядок слов',
      icon: 'blocks',
      scheduleSrs: false,
      retryBuildOnce: true,
      onFinish: ({ acc }) => {
        const levels = Object.keys(SENTENCE_LEVELS);
        let streak = Number(ctx.getSettings().sentenceStreak) || 0;
        if (acc >= 85) {
          streak++;
          if (streak >= 2) {
            if (level !== 'hard') {
              level = levels[Math.min(levels.indexOf(level) + 1, levels.length - 1)];
              ctx.toast(`Отличный результат — следующий раунд: «${SENTENCE_LEVELS[level].label.toLowerCase()}»`);
            } else {
              ctx.toast('Отлично! Вы уже на максимальном уровне сложности');
            }
            streak = 0;
          } else {
            ctx.toast(`Хороший результат · ${streak}/2 раунда до повышения сложности`);
          }
        } else if (acc < 50) {
          if (level !== 'easy') {
            level = levels[Math.max(0, levels.indexOf(level) - 1)];
            ctx.toast(`Упростили следующий раунд: «${SENTENCE_LEVELS[level].label.toLowerCase()}»`);
          } else {
            ctx.toast('Оставили лёгкий уровень — закрепим основу');
          }
          streak = 0;
        } else {
          streak = 0;
          ctx.toast('Сложность оставили без изменений');
        }
        setSetting('sentenceLevel', level);
        setSetting('sentenceStreak', streak);
      },
      backLabel: 'К режиму',
      onBack: render,
      onRestart: () => start(false),
    });
  };

  render();
}
