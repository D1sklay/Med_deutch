/**
 * Разбор фразы для упражнения «Соберите фразу из слов».
 *
 * Конечный знак хранится отдельно от перемешанных слов. При этом внутренняя
 * пунктуация (запятые, многоточия перед вопросительным знаком и т. п.)
 * остаётся частью соответствующего токена.
 */

const CLOSING_QUOTES = '"\'„“»”)]';

/**
 * Делит текст на слова и конечную пунктуацию.
 * `separator` сохраняет пробел перед знаком: «ist ...» и «ist...» разные.
 */
export function splitBuildText(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { words: [], punctuation: '', separator: '', finalToken: '' };

  const rawTokens = raw.split(/\s+/).filter(Boolean);
  const finalToken = rawTokens.at(-1) || '';
  let end = raw.length;
  let closing = '';

  // Кавычки и скобки после знака относятся к конечной пунктуации, а не к
  // последнему слову. Открывающие кавычки при этом остаются в слове.
  while (end > 0 && CLOSING_QUOTES.includes(raw[end - 1])) {
    closing = raw[end - 1] + closing;
    end--;
  }

  let punctuationStart = end;
  while (punctuationStart > 0 && /[.!?…]/.test(raw[punctuationStart - 1])) {
    punctuationStart--;
  }

  if (punctuationStart === end) {
    return { words: rawTokens, punctuation: '', separator: '', finalToken };
  }

  let punctuation = raw.slice(punctuationStart, end) + closing;
  // В «Haben Sie ...?» многоточие — внутренняя пунктуация, а конечный
  // знак — только «?». В «Mein Name ist ...» всё многоточие конечное.
  if (/^\.\.\.[.!?…]+$/.test(raw.slice(punctuationStart, end))) {
    punctuationStart += 3;
    punctuation = raw.slice(punctuationStart, end) + closing;
  }

  const before = raw.slice(0, punctuationStart);
  const separator = /\s$/.test(before) ? ' ' : '';
  const body = before.trim();
  const words = body ? body.split(/\s+/).filter(Boolean) : [];
  return { words, punctuation, separator, finalToken };
}

/** Собирает ответ из выбранных слов и уже находящегося в поле знака. */
export function composeBuildText(words, punctuation = '', separator = '') {
  const body = (Array.isArray(words) ? words : []).filter(Boolean).join(' ');
  if (!punctuation) return body;
  return `${body}${separator}${punctuation}`;
}

/**
 * Поддерживает старые сохранённые вопросы, где конечный знак ещё был
 * приклеен к последнему токену. Новые вопросы уже не содержат его в tokens.
 */
export function normalizeBuildTokens(tokens, answer) {
  const source = Array.isArray(tokens) ? tokens : [];
  const parts = splitBuildText(answer);
  const { punctuation, finalToken, words } = parts;
  if (!punctuation || !finalToken) return [...source];

  const sameMultiset = (left, right) => {
    if (left.length !== right.length) return false;
    const remaining = [...right];
    return left.every((token) => {
      const index = remaining.indexOf(token);
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    });
  };

  // Новые вопросы уже хранят очищенные слова. Важно не трогать их повторно:
  // внутренний знак может совпадать с конечным, например «Hallo? Hallo?».
  if (sameMultiset(source, words)) return [...source];

  const rawTokens = String(answer ?? '').trim().split(/\s+/).filter(Boolean);
  // Старый вопрос хранил все токены как есть, включая конечный знак. Только
  // такое точное совпадение позволяет безопасно найти изменённый токен.
  if (!sameMultiset(source, rawTokens)) return [...source];

  let normalized = false;
  // Если знак стоял через пробел, он был отдельным токеном и просто
  // удаляется. Иначе очищаем именно последний сырой токен, а не последнее слово.
  const cleanFinal = parts.separator ? '' : words.at(-1);
  const result = [];
  for (const token of source) {
    if (!normalized && token === finalToken) {
      normalized = true;
      // При конечном многоточии отдельным токеном был только знак; при
      // внутреннем многоточии перед «?» остаётся слово «...».
      if (cleanFinal && cleanFinal !== finalToken) result.push(cleanFinal);
    } else {
      result.push(token);
    }
  }
  return normalized ? result : [...source];
}
