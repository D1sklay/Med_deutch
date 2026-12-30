/**
 * Разбор вставленного списка слов для словаря.
 *
 * Пользователь копирует строки из Word, Excel, Google Docs или заметок, а мы
 * разбиваем текст на пары «немецкое слово — перевод». Два независимых
 * разделителя: между термином и переводом (по умолчанию табуляция — так
 * вставляет таблица) и между карточками (по умолчанию перевод строки).
 */

const ARTICLES = new Set(['der', 'die', 'das']);

/** Варианты разделителя «термин ↔ перевод» для интерфейса. */
export const TERM_SEPARATORS = [
  { id: 'tab', label: 'Tab', value: '\t' },
  { id: 'comma', label: 'Запятая', value: ',' },
  { id: 'custom', label: 'На выбор', value: '' },
];

/** Варианты разделителя «карточка ↔ карточка» для интерфейса. */
export const CARD_SEPARATORS = [
  { id: 'newline', label: 'Разрыв строки', value: '\n' },
  { id: 'semicolon', label: 'Точка с запятой', value: ';' },
  { id: 'custom', label: 'На выбор', value: '' },
];

const collapse = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** Артикль из начала немецкой части: «der Befund» → { article: 'der', stem: 'Befund' }. */
export function splitArticle(de) {
  const text = collapse(de);
  const match = text.match(/^(der|die|das)\s+(.+)$/i);
  if (!match || !ARTICLES.has(match[1].toLowerCase())) return { article: '', stem: text };
  return { article: match[1].toLowerCase(), stem: match[2].trim() };
}

/**
 * Разбирает вставленный текст на карточки.
 *
 * @param {string} text — вставленные данные
 * @param {{termSep?: string, cardSep?: string}} options — разделители
 * @returns {{rows: Array<{de: string, ru: string, article: string, stem: string, type: string, line: number}>,
 *            skipped: Array<{text: string, line: number, reason: string}>,
 *            duplicates: Array<{text: string, line: number, reason: string}>}}
 */
export function parseWordList(text, { termSep = '\t', cardSep = '\n' } = {}) {
  const rows = [];
  const skipped = [];
  const duplicates = [];
  const term = typeof termSep === 'string' && termSep ? termSep : '\t';
  // Разрыв строки приходит и как \r\n (Windows, Word): нормализуем заранее,
  // иначе перевод строки остаётся в конце перевода.
  const source = String(text || '').replace(/\r\n?/g, '\n');
  const card = typeof cardSep === 'string' && cardSep ? cardSep : '\n';
  const chunks = source.split(card);
  const seen = new Set();
  chunks.forEach((chunk, index) => {
    const line = index + 1;
    const raw = chunk.trim();
    if (!raw) return;
    const at = raw.indexOf(term);
    if (at < 0) {
      skipped.push({ text: raw.slice(0, 120), line, reason: 'нет разделителя между словом и переводом' });
      return;
    }
    const de = collapse(raw.slice(0, at));
    const ru = collapse(raw.slice(at + term.length).split(term).join(' '));
    if (!de || !ru) {
      skipped.push({ text: raw.slice(0, 120), line, reason: 'пустое слово или перевод' });
      return;
    }
    const key = `${de.toLowerCase()}\u0000${ru.toLowerCase()}`;
    if (seen.has(key)) {
      duplicates.push({ text: raw.slice(0, 120), line, reason: 'повтор внутри списка' });
      return;
    }
    seen.add(key);
    const { article, stem } = splitArticle(de);
    rows.push({
      de: article ? `${article} ${stem}` : de,
      ru,
      article,
      stem,
      // Существительное узнаём по артиклю, фразу — по пробелу: это те же
      // правила, что и в форме «Своя карточка», иначе упражнения ломаются.
      type: article ? 'noun' : (/\s/.test(de) ? 'phrase' : 'word'),
      line,
    });
  });
  return { rows, skipped, duplicates };
}
