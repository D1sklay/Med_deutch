import { TEXTS } from '../data/texts.js';
import { icon } from '../ui/icons.js';
import { allEntries } from '../data/index.js';
import { norm } from '../answer.js';
import { getState, scheduleNew, markDone, isDone, recordAnswer } from '../store.js';
import { esc, deHTML, speakBtn, bindSpeak, progressBar } from '../ui/common.js';

function buildLookup(entries, text) {
  const map = {};
  for (const e of entries) {
    const keys = [e.stem || e.de, e.de];
    for (const k of keys) {
      const nk = norm(k);
      if (nk && !map[nk]) map[nk] = e;
    }
  }
  return (token) => {
    const key = norm(token.replace(/^[^a-zA-ZäöüßÄÖÜ0-9]+|[^a-zA-ZäöüßÄÖÜ0-9]+$/g, ''));
    if (text.extra && Object.prototype.hasOwnProperty.call(text.extra, token.toLowerCase())) {
      const id = text.extra[token.toLowerCase()];
      if (!id) return null;
      return entries.find((e) => e.id === id) || map[key] || null;
    }
    return map[key] || null;
  };
}

export function renderReading(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  const done = getState().doneTexts;

  function list() {
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('reading', 'head-ico')}<span>Чтение с подсказкой</span></h1>
      <p class="lead">Короткие тексты из реальной жизни и клиники. Нажмите на любое подчёркнутое слово, чтобы увидеть перевод, артикль и добавить его в повторение.</p>
      <div class="grid cols2">${TEXTS.map((t) => `<div class="card clickable read-tile" data-id="${t.id}" tabindex="0" role="button">
        <div class="row between"><span class="pill ${t.track === 'klinik' ? 'accent' : ''}">${t.track === 'klinik' ? 'Клиника' : 'Быт'}</span>
          <span class="pill ${isDone('doneTexts', t.id) ? 'ok' : ''}">${isDone('doneTexts', t.id) ? '✓ прочитано' : t.level}</span></div>
        <h3 style="margin-top:10px">${esc(t.title)}</h3>
        <div class="small muted">${esc(t.ruTitle)} · ${t.questions.length} вопроса</div>
      </div>`).join('')}</div>
    </div>`;
    root.querySelectorAll('.read-tile').forEach((t) => {
      t.addEventListener('click', () => open(t.dataset.id));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t.dataset.id); }
      });
    });
  }

  function open(id) {
    const t = TEXTS.find((x) => x.id === id);
    const entries = allEntries(getState().custom);
    const lookup = buildLookup(entries, t);
    const tokens = t.body.split(/\s+/).map((raw) => {
      const clean = raw.replace(/^[^a-zA-ZäöüßÄÖÜ0-9„"]+|[^a-zA-ZäöüßÄÖÜ0-9.,!?;:"“]+$/g, '');
      return { raw, entry: lookup(clean) };
    });
    let showTranslation = false, qi = 0, qCorrect = 0;

    function render(glossEntry = null) {
      const q = t.questions[qi];
      root.innerHTML = `<div class="section" style="max-width:780px;margin:0 auto">
        <button class="btn sm ghost" id="backRead">← Все тексты</button>
        <div style="margin-top:14px" class="row between">
          <div><div class="row"><span class="pill accent">${t.level}</span></div><h1 style="margin-top:8px">${esc(t.title)}</h1><div class="small muted">${esc(t.ruTitle)}</div></div>
          ${speakBtn(t.body, ctx, { label: `${icon('volume')} Озвучить текст`, title: 'Озвучить весь текст' })}
        </div>
        <div class="card" style="margin-top:16px">
          <div class="text-body">${tokens.map((tk) => tk.entry
            ? `<span class="hit" tabindex="0" role="button" data-gloss="${esc(tk.entry.id)}" title="${esc(tk.entry.ru)}">${esc(tk.raw)}</span>`
            : esc(tk.raw)).join(' ')}</div>
          <div class="row" style="margin-top:16px"><button class="btn sm" id="transBtn">${showTranslation ? 'Скрыть перевод' : 'Показать перевод'}</button>
          <span class="small muted">Нажимайте на подчёркнутые слова</span></div>
          ${showTranslation ? `<div class="example" style="margin-top:14px"><div class="ru" style="font-size:14px">${esc(t.translation)}</div></div>` : ''}
        </div>
        ${glossEntry ? `<div class="gloss" style="margin-top:14px">
          <div class="row between"><div>
            <div class="word-de">${deHTML(glossEntry)}</div>
            <div class="word-ru">${esc(glossEntry.ru)}</div>
            ${glossEntry.plural && glossEntry.plural !== '-' ? `<div class="small muted">мн.: die ${esc(glossEntry.plural)}</div>` : ''}
          </div><div class="row">${speakBtn(glossEntry.de, ctx)}<button class="btn sm primary" id="addCardBtn">+ В повторение</button></div></div>
          ${glossEntry.tip ? `<div class="tip">${icon('lightbulb', 'tip-ico')} ${esc(glossEntry.tip)}</div>` : ''}
        </div>` : ''}
        ${q ? `<div class="card" style="margin-top:16px">
          <div class="row between"><strong>Вопрос ${qi + 1} из ${t.questions.length}</strong><span class="pill">${qCorrect} ✓</span></div>
          <h3 style="margin-top:10px">${esc(q.q)}</h3>
          <div class="options">${q.options.map((o, i) => `<button class="opt" data-qo="${i}"><span class="kbd">${i + 1}</span> &nbsp;${esc(o)}</button>`).join('')}</div>
          <div id="qFeedback"></div>
        </div>` : `<div class="card" style="margin-top:16px" id="readDone">
          <h3>Текст разобран ✓</h3>
          <p class="small muted">Правильных ответов: ${qCorrect} из ${t.questions.length}</p>
          <div class="row"><button class="btn primary" id="addAllBtn">Добавить все слова текста в повторение</button><button class="btn" id="toListBtn">К списку текстов</button></div>
        </div>`}
      </div>`;
      bindSpeak(root, ctx);
      root.querySelector('#backRead').addEventListener('click', list);
      root.querySelector('#transBtn').addEventListener('click', () => { showTranslation = !showTranslation; render(glossEntry); });
      root.querySelectorAll('[data-gloss]').forEach((h) => {
        const show = () => render(entries.find((x) => x.id === h.dataset.gloss));
        h.addEventListener('click', show);
        h.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); }
        });
      });
      root.querySelector('#addCardBtn')?.addEventListener('click', () => {
        const added = scheduleNew(glossEntry.id);
        ctx.toast(added ? `«${glossEntry.de}» добавлено в повторение` : `«${glossEntry.de}» уже в повторении`);
      });
      root.querySelectorAll('[data-qo]').forEach((b) => b.addEventListener('click', () => {
        const ok = +b.dataset.qo === q.correct;
        recordAnswer(ok);
        if (ok) qCorrect++;
        root.querySelectorAll('[data-qo]').forEach((x) => { x.disabled = true; });
        b.classList.add(ok ? 'correct' : 'wrong');
        root.querySelector('#qFeedback').innerHTML = `<div class="feedback ${ok ? 'ok' : 'bad'}">
          <strong>${ok ? '✓ Верно' : `✕ Правильно: ${esc(q.options[q.correct])}`}</strong>
          <div style="margin-top:10px"><button class="btn primary sm" id="qNext">${qi + 1 < t.questions.length ? 'Следующий вопрос ↵' : 'Завершить'}</button></div>
        </div>`;
        root.querySelector('#qNext').addEventListener('click', () => {
          qi++;
          if (qi >= t.questions.length) markDone('doneTexts', t.id);
          render(glossEntry);
        });
      }));
      root.querySelector('#addAllBtn')?.addEventListener('click', () => {
        const uniq = [...new Map(tokens.filter((x) => x.entry).map((x) => [x.entry.id, x.entry])).values()];
        const added = uniq.filter((e) => scheduleNew(e.id)).length;
        ctx.toast(added ? `Добавлено карточек: ${added}` : 'Все слова этого текста уже в повторении');
      });
      root.querySelector('#toListBtn')?.addEventListener('click', list);
    }
    render();
  }

  list();
}
