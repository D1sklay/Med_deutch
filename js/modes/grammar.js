import { GRAMMAR_RULES } from '../data/grammar.js';
import { icon } from '../ui/icons.js';
import { esc, speakBtn, bindSpeak, answerTextHTML } from '../ui/common.js';
import { runDrill } from './drill.js';
import { getActiveSession, getGrammarMistakes, clearGrammarJournal } from '../store.js';
import { getEntry } from '../data/index.js';
import { makePluralTyping } from '../exercises.js';
import { formatSpan } from '../srs.js';

const grammarSessionKey = (title) => `drill:grammar:${title}`;

// Правило проставляет каждый вопрос само (js/data/grammar.js): ruleId нужен для
// журнала ошибок, entryId — для SRS слова, если вопрос построен на карточке.
const ruleQuestions = (rule, n = 10) => Array.from({ length: n }, () => rule.gen?.()).filter(Boolean);
const mixedQuestions = (n = 10) => Array.from({ length: n }, () => {
  const r = GRAMMAR_RULES[Math.floor(Math.random() * GRAMMAR_RULES.length)];
  return r.gen?.();
}).filter(Boolean);
const journalQuestions = (entries) => entries.flatMap(([ruleId, rec]) => (rec.items || []).map((q) => {
  // Промах по множественному числу хранится без карточки: задание с полем
  // ввода собираем из корпуса заново, иначе повтор упирается в пустой экран.
  const base = q.kind === 'plural'
    ? (q.entryId && getEntry(q.entryId) ? makePluralTyping(getEntry(q.entryId)) : null)
    : q;
  if (!base) return null;
  return { ...base, ruleId, ruleTitle: rec.title || ruleId };
}).filter(Boolean));

const pluralRu = (n, one, few, many) => {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
};

export function renderGrammar(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  function list() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('grid', 'head-ico')}<span>Грамматика-тренажёр</span></h1>
      <p class="lead">Правила объясняются по-русски, а упражнения генерируются из слов вашего корпуса. Ошибка сразу показывает причину. Промахи по правилам собираются в журнал ошибок грамматики — это отдельный список, он не засоряет «Мои ошибки» словами, которых вы не учили.</p>
      <button class="btn primary" id="allRules" style="margin-bottom:16px">Смешанная тренировка (10 вопросов)</button>
      ${journalBlock()}
      ${getActiveSession(grammarSessionKey('Грамматика · смешанно')) ? '<button class="btn sm ghost" id="resumeAllRules" style="margin-bottom:16px">Продолжить смешанную тренировку</button>' : ''}
      <div class="grid cols2">${GRAMMAR_RULES.map((r) => `<div class="card">
        <div class="row between"><span class="pill accent">${r.level}</span><span class="small muted">${pluralRu(r.examples.length, 'пример', 'примера', 'примеров')}</span></div>
        <h3 style="margin-top:10px">${esc(r.title)}</h3>
        <p class="small muted" style="margin:0 0 10px">${answerTextHTML(r.rule)}</p>
        <div class="tiny">${r.examples.map(([de, ru]) => `<div><strong>${answerTextHTML(de)}</strong> — ${esc(ru)} ${speakBtn(de, ctx)}</div>`).join('')}</div>
        <button class="btn sm block" data-rule="${r.id}" style="margin-top:14px">Тренировать правило</button>
        ${getActiveSession(grammarSessionKey(r.title)) ? `<button class="btn sm ghost block" data-resume-rule="${r.id}" style="margin-top:8px">Продолжить незавершённое правило</button>` : ''}
      </div>`).join('')}</div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => {
      const r = GRAMMAR_RULES.find((x) => x.id === b.dataset.rule);
      if (r) startGen(() => ruleQuestions(r), r.title, false, r);
    }));
    root.querySelectorAll('[data-resume-rule]').forEach((b) => b.addEventListener('click', () => {
      const r = GRAMMAR_RULES.find((x) => x.id === b.dataset.resumeRule);
      if (r) startGen(() => ruleQuestions(r), r.title, true, r);
    }));
    root.querySelector('#resumeAllRules')?.addEventListener('click', () => {
      startGen(() => mixedQuestions(), 'Грамматика · смешанно', true);
    });
    root.querySelector('#allRules').addEventListener('click', () => {
      startGen(() => mixedQuestions(), 'Грамматика · смешанно');
    });
    root.querySelectorAll('[data-journal-rule]').forEach((b) => b.addEventListener('click', () => {
      const ruleId = b.dataset.journalRule;
      const rec = getGrammarMistakes()[ruleId];
      if (!rec) return;
      const qs = journalQuestions([[ruleId, rec]]);
      if (!qs.length) return;
      startGen(() => qs, `Разбор ошибок: ${rec.title || ruleId}`);
    }));
    root.querySelector('#journalAll')?.addEventListener('click', () => {
      const qs = journalQuestions(Object.entries(getGrammarMistakes()));
      if (!qs.length) return;
      startGen(() => qs, 'Разбор ошибок грамматики');
    });
    root.querySelector('#journalClear')?.addEventListener('click', () => {
      if (!window.confirm('Очистить журнал ошибок грамматики?')) return;
      clearGrammarJournal();
      list();
    });
  }

  function journalBlock() {
    const entries = Object.entries(getGrammarMistakes());
    if (!entries.length) return '';
    const questions = entries.reduce((n, [, rec]) => n + (rec.items || []).length, 0);
    const rows = entries
      .sort((a, b) => (b[1].last || 0) - (a[1].last || 0))
      .map(([ruleId, rec]) => {
        const rule = GRAMMAR_RULES.find((x) => x.id === ruleId);
        const title = rec.title || rule?.title || ruleId;
        const when = rec.last ? ` · ${formatSpan(Math.max(0, Date.now() - rec.last))} назад` : '';
        const count = pluralRu(rec.count, 'промах', 'промаха', 'промахов');
        return `<div class="row between" style="gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">
          <div><div><strong>${esc(title)}</strong></div><div class="tiny muted">${count}${when}</div></div>
          <button class="btn sm" data-journal-rule="${ruleId}">Повторить</button>
        </div>`;
      }).join('');
    return `<div class="card" id="grammarJournal" style="margin-bottom:16px">
      <div class="row between" style="align-items:center"><h3 style="margin:0">Журнал ошибок грамматики</h3><span class="pill">${pluralRu(questions, 'вопрос', 'вопроса', 'вопросов')}</span></div>
      <p class="small muted" style="margin:6px 0 10px">Здесь только правила: слова из этих заданий не попадают в очередь «Мои ошибки».</p>
      ${rows}
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn sm primary" id="journalAll">Разобрать все ошибки</button>
        <button class="btn sm ghost" id="journalClear">Очистить журнал</button>
      </div>
    </div>`;
  }

  // Письменное объяснение правила держим под рукой и во время тренировки:
  // свёрнутый блок можно открыть, не выходя из упражнения.
  function startGen(makeQs, title, resume = false, rule = null) {
    const note = rule
      ? { title: `Правило: ${rule.title}`, html: `${answerTextHTML(rule.rule)}${rule.examples?.length ? `<div class="q-note__examples">${rule.examples.slice(0, 3).map(([de, ru]) => `<div><strong>${answerTextHTML(de)}</strong> — ${esc(ru)}</div>`).join('')}</div>` : ''}` }
      : null;
    const run = () => runDrill(root, ctx, {
      questions: makeQs(),
      mode: 'grammar',
      sessionKey: grammarSessionKey(title),
      resume,
      title,
      note,
      subtitle: 'Выберите правильную форму — объяснение появится после ответа',
      scheduleSrs: true,
      backLabel: 'К правилам',
      onBack: list,
      onRestart: run,
    });
    run();
  }

  list();
}
