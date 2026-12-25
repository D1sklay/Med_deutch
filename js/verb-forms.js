import { icon } from './ui/icons.js';
import { getVerbForms, getVerbTranslation, findVerbFormsInText, VERB_PRONOUNS } from './data/verb-forms.js';

// Локальный esc нужен здесь, чтобы не создавать цикл common.js ↔ verb-forms.js.
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const formsFor = (value) => {
  if (value && typeof value === 'object') return getVerbForms(value.infinitive || value.de);
  return getVerbForms(value);
};

export function verbFormsButtonHTML(value) {
  const forms = formsFor(value);
  if (!forms) return '';
  const label = `Формы глагола «${forms.infinitive}»`;
  return `<button type="button" class="icon-btn sm verb-forms-trigger" data-verb-forms="${esc(forms.infinitive)}" title="${esc(label)}" aria-label="${esc(label)}">${icon('forms')}</button>`;
}

/** Экранирует текст и вставляет значок непосредственно после каждого найденного глагола. */
export function answerTextHTML(text) {
  const raw = String(text ?? '');
  if (!raw) return '';
  const matches = findVerbFormsInText(raw);
  if (!matches.length) return esc(raw);
  let html = '';
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) continue;
    html += esc(raw.slice(cursor, match.start));
    html += esc(raw.slice(match.start, match.end));
    html += verbFormsButtonHTML(match.verb);
    cursor = match.end;
  }
  return html + esc(raw.slice(cursor));
}

const baseForms = (forms) => forms?.separable && forms.base
  ? getVerbForms(forms.base) || forms
  : forms;

/** Регулярная модель нужна только для сравнения, а не для генерации ответов. */
const regularThirdForm = (forms) => {
  const base = baseForms(forms);
  const infinitive = base?.infinitive || '';
  if (infinitive === 'sein' || !infinitive.endsWith('en')) return null;
  const stem = infinitive.slice(0, -2);
  return /[td]$/.test(stem) ? `${stem}et` : `${stem}t`;
};

/** True, если 3-е лицо имеет нестандартную форму, а не регулярное -t. */
export function hasNonstandardThirdPerson(forms) {
  const base = baseForms(forms);
  const third = base?.present?.['er/sie/es'];
  if (!third) return false;
  if (base?.infinitive === 'sein') return true;
  const regular = regularThirdForm(base);
  return Boolean(regular && third !== regular);
}

const formRows = (forms, type) => VERB_PRONOUNS.map((pronoun) => {
  const nonstandard = type === 'present' && pronoun === 'er/sie/es' && hasNonstandardThirdPerson(forms);
  return `<tr${nonstandard ? ' class="nonstandard-third" data-nonstandard-third' : ''}><th scope="row">${esc(pronoun)}</th><td>${esc(forms[type][pronoun] || '—')}</td></tr>`;
}).join('');
const firstForm = (forms, type) => VERB_PRONOUNS.map((pronoun) => forms[type][pronoun]).find(Boolean) || '—';

const thirdPersonHTML = (forms) => {
  if (!hasNonstandardThirdPerson(forms)) return '';
  const form = forms.present['er/sie/es'];
  return `<div class="verb-forms-third" data-third-person><span>Präsens · 3-е лицо · er/sie/es:</span> <strong>${esc(form)}</strong> <span>нестандартная форма</span></div>`;
};

const modalHTML = (forms) => `<div class="verb-forms-backdrop" data-verb-forms-close></div>
  <div class="verb-forms-dialog card">
    <div class="row between">
      <div>
        <div class="card-back-label">НЕПРАВИЛЬНЫЙ ГЛАГОЛ</div>
        <h2 id="verbFormsTitle">${esc(forms.infinitive)}</h2>
        <div class="verb-forms-translation">Перевод: <strong>${esc(forms.ru || getVerbTranslation(forms.infinitive) || '—')}</strong></div>
      </div>
      <button type="button" class="icon-btn" data-verb-forms-close aria-label="Закрыть формы">${icon('cross')}</button>
    </div>
    <div class="verb-forms-principal">
      <span>Präteritum: <strong>${esc(firstForm(forms, 'preterite'))}</strong></span>
      <span>Partizip II: <strong>${esc(forms.participle)}</strong></span>
      <span>${perfektLabel(forms)}</span>
    </div>
    ${thirdPersonHTML(forms)}
    <div class="verb-forms-tables">
      <section><h3>Präsens</h3><table><tbody>${formRows(forms, 'present')}</tbody></table></section>
      <section><h3>Präteritum</h3><table><tbody>${formRows(forms, 'preterite')}</tbody></table></section>
    </div>
    ${forms.note ? `<div class="tip">${icon('info', 'tip-ico')} ${esc(forms.note)}</div>` : ''}
  </div>`;

/** Perfekt показывает вспомогательный глагол; у ausziehen их два (ist / hat). */
const perfektLabel = (forms) => {
  const aux = String(forms.auxiliary || 'haben');
  if (!aux.includes('/')) return `Perfekt с <strong>${esc(aux)}</strong>`;
  const variants = aux.split('/').map((a) => `${a === 'sein' ? 'ist' : 'hat'} ${forms.participle}`);
  return `Perfekt: <strong>${esc(variants.join(' / '))}</strong>`;
};

let activeModal = null;
let activeDocument = null;
let lastFocused = null;
const initializedDocuments = new WeakSet();

export function closeVerbForms() {
  if (!activeModal) return;
  const doc = activeModal.ownerDocument || activeDocument;
  activeModal.remove();
  activeModal = null;
  activeDocument = null;
  doc?.body?.classList.remove('verb-forms-open');
  const focusTarget = lastFocused;
  lastFocused = null;
  try { focusTarget?.focus?.(); } catch (_) { /* элемент мог быть удалён при перерисовке */ }
}

export function openVerbForms(value) {
  const doc = globalThis.document;
  if (!doc?.body) return;
  const forms = formsFor(value);
  if (!forms) return;
  initVerbForms(doc);
  closeVerbForms();
  const modal = doc.createElement('div');
  modal.id = 'verbFormsModal';
  modal.className = 'verb-forms-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'verbFormsTitle');
  modal.innerHTML = modalHTML(forms);
  doc.body.appendChild(modal);
  activeModal = modal;
  activeDocument = doc;
  lastFocused = doc.activeElement;
  doc.body.classList.add('verb-forms-open');
  modal.querySelector('button[data-verb-forms-close]')?.focus?.();
}

/** Делегированный обработчик работает и после перерисовки карточек/ответов. */
export function initVerbForms(doc = globalThis.document) {
  if (!doc || initializedDocuments.has(doc)) return;
  initializedDocuments.add(doc);
  doc.addEventListener('click', (event) => {
    const target = event.target;
    const trigger = target?.closest?.('[data-verb-forms]');
    if (trigger) {
      event.preventDefault();
      event.stopPropagation();
      openVerbForms(trigger.getAttribute('data-verb-forms'));
      return;
    }
    if (target?.closest?.('[data-verb-forms-close]')) {
      event.preventDefault();
      event.stopPropagation();
      closeVerbForms();
    }
  }, true);
  doc.addEventListener('keydown', (event) => {
    if (!activeModal) return;
    // Пока открыт dialog, глобальные горячие клавиши карточек и упражнений
    // не должны переворачивать карточку или отправлять ответ.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      closeVerbForms();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...activeModal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const outside = !activeModal.contains(doc.activeElement);
    if (event.shiftKey && (doc.activeElement === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (doc.activeElement === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }, true);
}

if (typeof document !== 'undefined') initVerbForms(document);
