import { GRAMMAR_RULES } from '../data/grammar.js';
import { icon } from '../ui/icons.js';
import { esc, speakBtn, bindSpeak } from '../ui/common.js';
import { runDrill } from './drill.js';

export function renderGrammar(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  function list() {
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('grid', 'head-ico')}<span>Грамматика-тренажёр</span></h1>
      <p class="lead">Правила объясняются по-русски, а упражнения генерируются из слов вашего корпуса. Ошибка сразу показывает причину.</p>
      <button class="btn primary" id="allRules" style="margin-bottom:16px">Смешанная тренировка (10 вопросов)</button>
      <div class="grid cols2">${GRAMMAR_RULES.map((r) => `<div class="card">
        <div class="row between"><span class="pill accent">${r.level}</span><span class="small muted">${r.examples.length} примера</span></div>
        <h3 style="margin-top:10px">${esc(r.title)}</h3>
        <p class="small muted" style="margin:0 0 10px">${esc(r.rule)}</p>
        <div class="tiny">${r.examples.map(([de, ru]) => `<div><strong>${esc(de)}</strong> — ${esc(ru)} ${speakBtn(de, ctx)}</div>`).join('')}</div>
        <button class="btn sm block" data-rule="${r.id}" style="margin-top:14px">Тренировать правило</button>
      </div>`).join('')}</div>
    </div>`;
    bindSpeak(root, ctx);
    root.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => {
      const r = GRAMMAR_RULES.find((x) => x.id === b.dataset.rule);
      const qs = Array.from({ length: 10 }, () => r.gen()).filter(Boolean);
      start(qs, r.title);
    }));
    root.querySelector('#allRules').addEventListener('click', () => {
      const qs = Array.from({ length: 10 }, () => {
        const r = GRAMMAR_RULES[Math.floor(Math.random() * GRAMMAR_RULES.length)];
        return r.gen();
      }).filter(Boolean);
      start(qs, 'Грамматика · смешанно');
    });
  }

  function start(questions, title) {
    runDrill(root, ctx, {
      questions, mode: 'grammar', title,
      subtitle: 'Выберите правильную форму — объяснение появится после ответа',
      scheduleSrs: true,
      backLabel: 'К правилам',
    });
  }

  list();
}
