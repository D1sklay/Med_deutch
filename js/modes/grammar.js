import { GRAMMAR_RULES } from '../data/grammar.js';
import { icon } from '../ui/icons.js';
import { esc, speakBtn, bindSpeak, answerTextHTML } from '../ui/common.js';
import { runDrill } from './drill.js';
import { getActiveSession } from '../store.js';

const grammarSessionKey = (title) => `drill:grammar:${title}`;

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
      <p class="lead">Правила объясняются по-русски, а упражнения генерируются из слов вашего корпуса. Ошибка сразу показывает причину.</p>
      <button class="btn primary" id="allRules" style="margin-bottom:16px">Смешанная тренировка (10 вопросов)</button>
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
      startGen(() => Array.from({ length: 10 }, () => r.gen()).filter(Boolean), r.title);
    }));
    root.querySelectorAll('[data-resume-rule]').forEach((b) => b.addEventListener('click', () => {
      const r = GRAMMAR_RULES.find((x) => x.id === b.dataset.resumeRule);
      if (r) startGen(() => Array.from({ length: 10 }, () => r.gen()).filter(Boolean), r.title, true);
    }));
    root.querySelector('#resumeAllRules')?.addEventListener('click', () => {
      startGen(() => Array.from({ length: 10 }, () => {
        const r = GRAMMAR_RULES[Math.floor(Math.random() * GRAMMAR_RULES.length)];
        return r.gen();
      }).filter(Boolean), 'Грамматика · смешанно', true);
    });
    root.querySelector('#allRules').addEventListener('click', () => {
      startGen(() => Array.from({ length: 10 }, () => {
        const r = GRAMMAR_RULES[Math.floor(Math.random() * GRAMMAR_RULES.length)];
        return r.gen();
      }).filter(Boolean), 'Грамматика · смешанно');
    });
  }

  function startGen(makeQs, title, resume = false) {
    const run = () => runDrill(root, ctx, {
      questions: makeQs(),
      mode: 'grammar',
      sessionKey: grammarSessionKey(title),
      resume,
      title,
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
