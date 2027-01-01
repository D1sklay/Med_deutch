import { TEXTS } from '../data/texts.js';
import { icon } from '../ui/icons.js';
import { allEntries } from '../data/index.js';
import { norm } from '../answer.js';
import { getState, enrollCard, markDone, isDone, recordAnswer, addMistake, clearMistake, getActiveSession, saveActiveSession, clearActiveSession, getCustomText, listCustomTexts, addCustomText, deleteCustomText } from '../store.js';
import { esc, entryWordHTML, answerTextHTML, speakBtn, bindSpeak, bindClickable } from '../ui/common.js';
import { syncHash, bindDeepLinkButtons, deepLinkButtonHTML } from '../ui/deep-link.js';

export function buildLookup(entries, text) {
  const map = {};
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const e of entries) {
    const keys = [e.stem || e.de, e.de];
    for (const k of keys) {
      const nk = norm(k);
      if (nk && !map[nk]) map[nk] = e;
    }
  }
  // Формы множественного числа добавляем после базовых, чтобы не перекрывать омонимы ед. числа
  for (const e of entries) {
    if (e.plural && e.plural !== '-') {
      const nk = norm(e.plural);
      if (nk && !map[nk]) map[nk] = e;
    }
  }
  return {
    byId,
    find: (token) => {
      const key = norm(token.replace(/^[^a-zA-ZäöüßÄÖÜ0-9]+|[^a-zA-ZäöüßÄÖÜ0-9]+$/g, ''));
      if (text.extra && Object.prototype.hasOwnProperty.call(text.extra, token.toLowerCase())) {
        const id = text.extra[token.toLowerCase()];
        if (!id) return null;
        return byId.get(id) || map[key] || null;
      }
      return map[key] || null;
    },
    // Вопрос на понимание — про текст, а не про отдельную карточку. Раньше здесь
    // угадывали слово по подстроке в формулировке и вопроса, и вариантов ответа:
    // «Где болит?» цеплялось за случайное слово из подсветки, и в «Мои ошибки»
    // попадала карточка, которую пользователь не путал. Теперь связь только явная:
    // question.entryId в данных текста.
    questionEntry: (q) => (q && typeof q.entryId === 'string' ? byId.get(q.entryId) || null : null),
  };
}

export function renderReading(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;

  function resolveText(id) {
    const built = TEXTS.find((x) => x.id === id);
    if (built) return built;
    const custom = getCustomText(id);
    if (!custom) return null;
    return { ...custom, ruTitle: '', level: 'Мой текст', track: 'custom', translation: '', questions: [], custom: true };
  }

  function list() {
    ctx.cleanup?.();
    ctx.cleanup = null;
    root.onkeydown = null;
    syncHash('reading');
    ctx.setSubLabel?.('');
    const savedRead = getActiveSession('reading');
    const mine = listCustomTexts();
    const myTextsHTML = `<div class="row between" style="margin-top:24px;align-items:center">
        <h2 style="margin:0">Мои тексты</h2>
        <button class="btn sm primary" id="addTextBtn" type="button">+ Добавить текст</button>
      </div>
      <div class="card" id="customTextForm" hidden style="margin-top:12px">
        <label class="small muted">Название (необязательно)
          <input class="field" id="customTextTitle" style="margin-top:6px;width:100%" maxlength="120" placeholder="Например, Mein Tag im Krankenhaus">
        </label>
        <label class="small muted" style="display:block;margin-top:12px">Немецкий текст
          <textarea class="field" id="customTextBody" rows="8" style="margin-top:6px;width:100%" placeholder="Вставьте сюда немецкий текст…"></textarea>
        </label>
        <div class="row" style="margin-top:12px">
          <button class="btn primary sm" id="customTextSubmit" type="button">Сохранить и открыть</button>
          <button class="btn sm ghost" id="customTextCancel" type="button">Отмена</button>
        </div>
        <p class="small muted" style="margin-top:10px">Текст подсветится по словарю (в т.ч. по вашим карточкам) и сохранится на этом устройстве, как свои карточки. Вопросов к нему не будет — только чтение и добавление слов в повторение.</p>
      </div>
      ${mine.length ? `<div class="grid cols2" style="margin-top:12px">${mine.map((t) => {
        const words = t.body.split(/\s+/).filter(Boolean).length;
        return `<div class="card clickable read-tile" data-id="${t.id}" tabindex="0" role="button">
          <div class="row between"><span class="pill accent">Мой текст</span>
            <button class="btn sm ghost" type="button" data-del-text="${t.id}" title="Удалить текст" aria-label="Удалить текст">${icon('trash')}</button></div>
          <h3 style="margin-top:10px">${esc(t.title)}</h3>
          <div class="small muted">${words} слов · без вопросов</div>
          ${savedRead?.entityId === t.id ? '<div class="tiny" style="margin-top:8px">↩ есть незавершённое чтение</div>' : ''}
        </div>`;
      }).join('')}</div>` : '<p class="small muted" style="margin-top:12px">Пока нет своих текстов. Вставьте любой немецкий текст — например, из рабочей тетради или выписки, — и он появится здесь.</p>'}`;
    root.innerHTML = `<div class="section">
      <h1 class="page-head__title">${icon('reading', 'head-ico')}<span>Чтение с подсказкой</span></h1>
      <p class="lead">Короткие тексты из реальной жизни и клиники. Нажмите на любое подчёркнутое слово, чтобы увидеть перевод, артикль и добавить его в повторение. Свои тексты можно добавить прямо здесь — они хранятся только на этом устройстве и подсвечиваются по словарю.</p>
      <div class="grid cols2">${TEXTS.map((t) => `<div class="card clickable read-tile" data-id="${t.id}" tabindex="0" role="button">
        <div class="row between"><span class="pill ${t.track === 'klinik' ? 'accent' : ''}">${t.track === 'klinik' ? 'Клиника' : 'Быт'}</span>
          <span class="pill ${isDone('doneTexts', t.id) ? 'ok' : ''}">${isDone('doneTexts', t.id) ? '✓ прочитано' : t.level}</span></div>
        <h3 style="margin-top:10px">${esc(t.title)}</h3>
        <div class="small muted">${esc(t.ruTitle)} · ${t.questions.length} вопроса</div>
        ${savedRead?.entityId === t.id ? '<div class="tiny" style="margin-top:8px">↩ есть незавершённое чтение</div>' : ''}
      </div>`).join('')}</div>
      ${myTextsHTML}
    </div>`;
    root.querySelectorAll('.read-tile').forEach((t) => bindClickable(t, () => open(t.dataset.id)));
    root.querySelectorAll('[data-del-text]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mineText = getCustomText(btn.dataset.delText);
      if (!mineText) return;
      if (!confirm(`Удалить свой текст «${mineText.title}»?`)) return;
      deleteCustomText(mineText.id);
      ctx.toast('Текст удалён');
      list();
    }));
    const textForm = root.querySelector('#customTextForm');
    root.querySelector('#addTextBtn')?.addEventListener('click', () => {
      if (!textForm) return;
      textForm.hidden = !textForm.hidden;
      if (!textForm.hidden) root.querySelector('#customTextBody')?.focus();
    });
    root.querySelector('#customTextCancel')?.addEventListener('click', () => {
      if (textForm) textForm.hidden = true;
      const bodyEl = root.querySelector('#customTextBody');
      const titleEl = root.querySelector('#customTextTitle');
      if (bodyEl) bodyEl.value = '';
      if (titleEl) titleEl.value = '';
    });
    root.querySelector('#customTextSubmit')?.addEventListener('click', () => {
      const body = root.querySelector('#customTextBody')?.value || '';
      const title = root.querySelector('#customTextTitle')?.value || '';
      try {
        const created = addCustomText({ title, body });
        ctx.toast('Текст добавлен');
        open(created.id);
      } catch (err) {
        ctx.toast(err?.message || 'Не удалось добавить текст');
      }
    });
    if (ctx.pendingTileId) {
      const id = ctx.pendingTileId;
      ctx.pendingTileId = null;
      if (TEXTS.some((x) => x.id === id) || getCustomText(id)) open(id);
    }
  }

  function open(id) {
    const t = resolveText(id);
    if (!t) { list(); return; }
    syncHash('reading', t.id);
    ctx.setSubLabel?.(t.title);
    const entries = allEntries(getState().custom);
    const lookup = buildLookup(entries, t);
    const tokens = t.body.split(/\s+/).map((raw) => {
      const clean = raw.replace(/^[^a-zA-ZäöüßÄÖÜ0-9„"]+|[^a-zA-ZäöüßÄÖÜ0-9.,!?;:"“]+$/g, '');
      return { raw, entry: lookup.find(clean) };
    });
    let showTranslation = false, qi = 0, qCorrect = 0, qAnswered = false, qPicked = null, qMistakeId = null;
    // Восстановление незавершённого разбора этого же текста: номер вопроса,
    // счёт и — если ответ уже показан — сама обратная связь, чтобы ответ не
    // засчитывался повторно при возврате.
    const savedSession = getActiveSession('reading');
    if (savedSession?.entityId === t.id && savedSession.qi < t.questions.length) {
      qi = savedSession.qi || 0;
      qCorrect = Math.min(savedSession.qCorrect || 0, qi + (savedSession.qAnswered ? 1 : 0));
      showTranslation = Boolean(savedSession.showTranslation);
      const sp = savedSession.qPicked;
      if (savedSession.qAnswered && Number.isInteger(sp) && sp >= 0 && sp < t.questions[qi].options.length) {
        qAnswered = true;
        qPicked = sp;
      }
    }

    function persist() {
      saveActiveSession('reading', {
        kind: 'reading', mode: 'reading', title: t.title, entityId: t.id,
        qi, total: t.questions.length, qCorrect, showTranslation, qAnswered, qPicked,
      });
    }

    // Массовое добавление слов текста: сначала предпросмотр (что новое, что
    // уже в повторении), добавление — только по явному подтверждению.
    let bulkPreview = false;
    const textEntries = () => [...new Map(tokens.filter((x) => x.entry).map((x) => [x.entry.id, x.entry])).values()];
    const isEnrolled = (id) => {
      const s = getState().srs[id];
      return Boolean(s && s.state !== 'new');
    };

    function answerQuestion(idx) {
      if (qAnswered) return;
      const q = t.questions[qi];
      if (!q) return;
      qAnswered = true;
      qPicked = idx;
      const ok = idx === q.correct;
      recordAnswer(ok);
      const matched = lookup.questionEntry(q);
      qMistakeId = matched?.id || null;
      if (ok) {
        qCorrect++;
        if (qMistakeId) clearMistake(qMistakeId);
      } else if (qMistakeId) {
        addMistake(qMistakeId, 'reading');
      }
      persist();
      render();
    }

    function advanceQuestion() {
      if (!qAnswered) return;
      qi++;
      qAnswered = false;
      qPicked = null;
      qMistakeId = null;
      if (qi >= t.questions.length) {
        markDone('doneTexts', t.id);
        if (getActiveSession('reading')?.entityId === t.id) clearActiveSession('reading');
      } else {
        persist();
      }
      render();
    }

    function render(glossEntry = null) {
      const q = t.questions[qi];
      const optsHTML = q ? q.options.map((o, i) => {
        let extra = '';
        if (qAnswered) {
          if (i === q.correct) extra = ' correct';
          else if (i === qPicked) extra = ' wrong';
        }
        return `<button class="opt${extra}" data-qo="${i}"${qAnswered ? ' disabled' : ''}><span class="kbd">${i + 1}</span> &nbsp;${esc(o)}</button>`;
      }).join('') : '';
      const qFbHTML = (q && qAnswered) ? `<div class="feedback ${qPicked === q.correct ? 'ok' : 'bad'}">
        <strong>${qPicked === q.correct ? `✓ Верно: ${answerTextHTML(q.options[q.correct])}` : `✕ Правильно: ${answerTextHTML(q.options[q.correct])}`}</strong>
        <div style="margin-top:10px"><button class="btn primary sm" id="qNext">${qi + 1 < t.questions.length ? 'Следующий вопрос ↵' : 'Завершить ↵'}</button></div>
      </div>` : '';

      const bulkHTML = (() => {
        if (!bulkPreview) return '';
        const uniq = textEntries();
        const fresh = uniq.filter((e) => !isEnrolled(e.id));
        const known = uniq.filter((e) => isEnrolled(e.id));
        return `<div class="card" style="margin-top:14px" id="bulkCard">
          <div class="row between"><h3 style="margin:0">Слова текста в повторение</h3><span class="pill">${uniq.length} слов</span></div>
          <p class="small muted" style="margin-top:8px">Будут добавлены (${fresh.length}): ${fresh.length ? esc(fresh.map((e) => e.de).join(', ')) : 'нет новых — все уже в повторении'}</p>
          ${known.length ? `<p class="small muted" style="margin-top:8px">Уже в повторении (${known.length}): ${esc(known.map((e) => e.de).join(', '))}</p>` : ''}
          <div class="row" style="margin-top:12px">
            <button class="btn primary sm" id="bulkConfirm" type="button"${fresh.length ? '' : ' disabled'}>Добавить новые (${fresh.length})</button>
            <button class="btn sm ghost" id="bulkCancel" type="button">Отмена</button>
          </div>
        </div>`;
      })();

      root.innerHTML = `<div class="section" style="max-width:780px;margin:0 auto">
        <div class="row between" style="gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn sm ghost" id="backRead">← Все тексты</button>
          ${t.custom ? '<button class="btn sm ghost" id="delTextBtn" type="button">Удалить текст</button>' : ''}
          ${deepLinkButtonHTML('Ссылка на текст')}
        </div>
        <div style="margin-top:14px" class="row between">
          <div><div class="row"><span class="pill accent">${t.level}</span></div><h1 style="margin-top:8px">${esc(t.title)}</h1>${t.ruTitle ? `<div class="small muted">${esc(t.ruTitle)}</div>` : ''}</div>
          ${speakBtn(t.body, ctx, { label: `${icon('volume')} Озвучить текст`, title: 'Озвучить весь текст' })}
        </div>
        <div class="card" style="margin-top:16px">
          <div class="text-body">${tokens.map((tk) => tk.entry
            ? `<span class="hit" tabindex="0" role="button" data-gloss="${esc(tk.entry.id)}" title="${esc(tk.entry.ru)}">${esc(tk.raw)}</span>`
            : esc(tk.raw)).join(' ')}</div>
          <div class="row" style="margin-top:16px">${t.translation ? `<button class="btn sm" id="transBtn">${showTranslation ? 'Скрыть перевод' : 'Показать перевод'}</button>` : ''}<button class="btn sm ghost" id="bulkOpenBtn" type="button">Добавить слова в повторение</button>
          <span class="small muted">Нажимайте на подчёркнутые слова</span></div>
          ${showTranslation && t.translation ? `<div class="example" style="margin-top:14px"><div class="ru" style="font-size:14px">${esc(t.translation)}</div></div>` : ''}
        </div>
        ${bulkHTML}
        ${glossEntry ? `<div class="gloss" style="margin-top:14px">
          <div class="row between"><div>
            <div class="word-de">${entryWordHTML(glossEntry)}</div>
            <div class="word-ru">${esc(glossEntry.ru)}</div>
            ${glossEntry.plural && glossEntry.plural !== '-' ? `<div class="small muted">мн.: die ${esc(glossEntry.plural)}</div>` : ''}
          </div><div class="row">${speakBtn(glossEntry.de, ctx)}<button class="btn sm primary" id="addCardBtn">+ В повторение</button></div></div>
          ${glossEntry.tip ? `<div class="tip">${icon('lightbulb', 'tip-ico')} ${answerTextHTML(glossEntry.tip)}</div>` : ''}
        </div>` : ''}
        ${!t.questions.length ? '' : q ? `<div class="card" style="margin-top:16px">
          <div class="row between"><strong>Вопрос ${qi + 1} из ${t.questions.length}</strong><span class="pill">${qCorrect} ✓</span></div>
          <h3 style="margin-top:10px">${esc(q.q)}</h3>
          <div class="options">${optsHTML}</div>
          <div id="qFeedback">${qFbHTML}</div>
        </div>` : `<div class="card" style="margin-top:16px" id="readDone">
          <h3>Текст разобран ✓</h3>
          <p class="small muted">Правильных ответов: ${qCorrect} из ${t.questions.length}</p>
          <div class="row"><button class="btn primary" id="addAllBtn">Добавить слова текста в повторение</button><button class="btn" id="toListBtn">К списку текстов</button></div>
        </div>`}
      </div>`;
      bindSpeak(root, ctx);
      root.querySelector('#backRead').addEventListener('click', list);
      root.querySelector('#delTextBtn')?.addEventListener('click', () => {
        if (!confirm(`Удалить свой текст «${t.title}»?`)) return;
        deleteCustomText(t.id);
        ctx.toast('Текст удалён');
        list();
      });
      bindDeepLinkButtons(root, ctx, 'reading', t.id);
      root.querySelector('#transBtn')?.addEventListener('click', () => {
        showTranslation = !showTranslation;
        if (getActiveSession('reading')?.entityId === t.id) persist();
        render(glossEntry);
      });
      root.querySelectorAll('[data-gloss]').forEach((h) => bindClickable(h, () => {
        const e = lookup.byId.get(h.dataset.gloss);
        render(e);
      }));
      root.querySelector('#addCardBtn')?.addEventListener('click', () => {
        const res = enrollCard(glossEntry.id);
        if (res.status === 'scheduled') ctx.toast(`«${glossEntry.de}» уже в расписании повторения`);
        else if (res.status === 'already_due') ctx.toast(`«${glossEntry.de}» уже готово к повторению`);
        else ctx.toast(`«${glossEntry.de}» добавлено в повторение`);
      });
      root.querySelectorAll('[data-qo]').forEach((b) => b.addEventListener('click', () => answerQuestion(+b.dataset.qo)));
      root.querySelector('#qNext')?.addEventListener('click', advanceQuestion);
      root.querySelector('#bulkOpenBtn')?.addEventListener('click', () => { bulkPreview = true; render(glossEntry); });
      root.querySelector('#addAllBtn')?.addEventListener('click', () => { bulkPreview = true; render(); });
      root.querySelector('#bulkCancel')?.addEventListener('click', () => { bulkPreview = false; render(glossEntry); });
      root.querySelector('#bulkConfirm')?.addEventListener('click', () => {
        let added = 0;
        for (const e of textEntries()) {
          if (!isEnrolled(e.id) && enrollCard(e.id).status === 'enrolled') added++;
        }
        ctx.toast(added ? `Добавлено новых карточек: ${added}` : 'Все слова уже в повторении');
        render(glossEntry);
      });
      root.querySelector('#toListBtn')?.addEventListener('click', list);

      root.onkeydown = (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (!q) return;
        if (!qAnswered && /^[1-9]$/.test(e.key)) {
          const idx = +e.key - 1;
          if (idx < q.options.length) { e.preventDefault(); answerQuestion(idx); }
        } else if (qAnswered && e.key === 'Enter' && tag !== 'BUTTON') {
          e.preventDefault(); advanceQuestion();
        }
      };
    }
    render();
  }

  list();
}
