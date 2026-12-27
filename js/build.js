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

/**
 * Безопасно возвращает черновик сборки после загрузки localStorage.
 *
 * Индекс и окончание — одна пара: нельзя сначала удалить повреждённый индекс,
 * а затем взять окончание по новому (сдвинутому) номеру позиции. Повторный
 * индекс также отбрасывается, потому что одна плитка не может использоваться
 * дважды в одном ответе.
 */
export function sanitizeBuildSelection(usedIdx, endings = [], tokenCount = 0) {
  const sourceIndices = Array.isArray(usedIdx) ? usedIdx : [];
  const sourceEndings = Array.isArray(endings) ? endings : [];
  const limit = Number.isInteger(tokenCount) && tokenCount >= 0 ? tokenCount : 0;
  const seen = new Set();
  const cleanIndices = [];
  const cleanEndings = [];
  for (let pos = 0; pos < sourceIndices.length; pos++) {
    const tokenIndex = sourceIndices[pos];
    if (!Number.isInteger(tokenIndex) || tokenIndex < 0 || tokenIndex >= limit || seen.has(tokenIndex)) continue;
    seen.add(tokenIndex);
    cleanIndices.push(tokenIndex);
    cleanEndings.push(String(sourceEndings[pos] ?? '').slice(0, 32));
  }
  return { usedIdx: cleanIndices, endings: cleanEndings };
}

/** Собирает текст из уже выбранных плиток, не завися от DOM. */
export function composeBuildSelection({
  tokens = [], usedIdx = [], endings = [], splits = [], punctuation = '', separator = '',
} = {}) {
  const sourceTokens = Array.isArray(tokens) ? tokens : [];
  const sourceIndices = Array.isArray(usedIdx) ? usedIdx : [];
  const sourceEndings = Array.isArray(endings) ? endings : [];
  const sourceSplits = Array.isArray(splits) ? splits : [];
  const words = sourceIndices.map((tokenIndex, pos) => {
    const token = sourceTokens[tokenIndex];
    if (typeof token !== 'string') return '';
    const split = sourceSplits[tokenIndex];
    return split
      ? `${split.stem}${String(sourceEndings[pos] ?? '').trim()}${split.suffix || ''}`
      : token;
  });
  return composeBuildText(words, punctuation, separator);
}

/**
 * Проверяет сборку по плиткам, а не только по нормализованной строке.
 *
 * `checkAnswer()` намеренно прощает одну опечатку в длинном слове. Для
 * «Сборки фразы» этого недостаточно: плитки уже дают написание, а задача —
 * именно порядок и окончание. Поэтому здесь сравниваются последовательность
 * исходных токенов, их использование и вписанные окончания. `splits` — результат
 * analyzeBuildTokens(tokens), чтобы не дублировать грамматический разбор.
 *
 * score — процент позиций, где одновременно совпали токен и окончание. Он является
 * обратной связью, а не заменой бинарной отметки «Верно» в общей статистике.
 */
export function evaluateBuild({
  answer = '', acceptedAnswers = [], tokens = [], usedIdx = [], endings = [], splits = [], punctuation = '', separator = '',
} = {}) {
  const sourceTokens = Array.isArray(tokens) ? tokens : [];
  const sourceIndices = Array.isArray(usedIdx) ? usedIdx : [];
  const sourceEndings = Array.isArray(endings) ? endings : [];
  const sourceSplits = Array.isArray(splits) ? splits : [];
  const expected = splitBuildText(answer).words;
  const selected = sourceIndices.map((tokenIndex, pos) => ({
    tokenIndex,
    pos,
    token: Number.isInteger(tokenIndex) ? sourceTokens[tokenIndex] : undefined,
    split: Number.isInteger(tokenIndex) ? sourceSplits[tokenIndex] : null,
    ending: String(sourceEndings[pos] ?? '').trim(),
  }));
  const orderIssues = [];
  const endingIssues = [];
  const seen = new Set();
  let correctPositions = 0;

  for (const item of selected) {
    if (!Number.isInteger(item.tokenIndex) || item.tokenIndex < 0 || item.tokenIndex >= sourceTokens.length) {
      orderIssues.push({ type: 'invalid', position: item.pos, tokenIndex: item.tokenIndex });
      continue;
    }
    if (seen.has(item.tokenIndex)) {
      orderIssues.push({ type: 'duplicate', position: item.pos, tokenIndex: item.tokenIndex });
    }
    seen.add(item.tokenIndex);
  }

  // Окончание привязано к плитке, а не к позиции: проверяем его даже при
  // допустимом альтернативном порядке слов.
  for (const item of selected) {
    if (!item.split) continue;
    if (item.ending.toLowerCase() !== String(item.split.ending || '').toLowerCase()) {
      endingIssues.push({
        type: 'ending', position: item.pos, tokenIndex: item.tokenIndex,
        typed: item.ending, expected: `${item.split.stem}${item.split.ending}${item.split.suffix || ''}`,
      });
    }
  }

  const length = Math.max(expected.length, selected.length);
  for (let pos = 0; pos < length; pos++) {
    const expectedToken = expected[pos];
    const item = selected[pos];
    if (expectedToken === undefined) {
      if (item?.token !== undefined) orderIssues.push({ type: 'extra', position: pos, actual: item.token });
      continue;
    }
    if (!item || item.token === undefined) {
      orderIssues.push({ type: 'missing', position: pos, expected: expectedToken });
      continue;
    }
    if (item.token !== expectedToken) {
      orderIssues.push({ type: 'order', position: pos, expected: expectedToken, actual: item.token });
      continue;
    }

    const split = item.split;
    const endingOK = !split || item.ending.toLowerCase() === String(split.ending || '').toLowerCase();
    if (endingOK && !orderIssues.some((issue) => issue.position === pos && issue.type === 'duplicate')) {
      correctPositions++;
    }
  }

  const complete = expected.length > 0
    && selected.length === expected.length
    && selected.every((item) => Number.isInteger(item.tokenIndex)
      && item.tokenIndex >= 0 && item.tokenIndex < sourceTokens.length)
    && seen.size === selected.length;
  const typed = composeBuildSelection({
    tokens: sourceTokens, usedIdx: sourceIndices, endings: sourceEndings, splits: sourceSplits,
    punctuation, separator,
  });
  // Альтернативный порядок принимается только если он явно внесён в корпус,
  // содержит тот же набор слов и совпадает целиком. Произвольные перестановки
  // не считаются правильными: они могут менять смысл или нарушать грамматику.
  const normalizeSentence = (value) => String(value || '').trim().replace(/\\s+/g, ' ').toLocaleLowerCase('de');
  const sameWords = (left, right) => {
    if (left.length !== right.length) return false;
    const remaining = [...right];
    return left.every((word) => {
      const index = remaining.indexOf(word);
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    });
  };
  const alternativeMatch = complete && endingIssues.length === 0
    && Array.isArray(acceptedAnswers)
    && acceptedAnswers.some((candidate) => {
      const candidateParts = splitBuildText(candidate);
      return sameWords(expected, candidateParts.words)
        && normalizeSentence(typed) === normalizeSentence(candidate);
    });
  const ok = alternativeMatch || (complete && orderIssues.length === 0 && endingIssues.length === 0
    && correctPositions === expected.length);
  if (alternativeMatch) {
    orderIssues.length = 0;
    correctPositions = expected.length;
  }
  return {
    ok,
    acceptedAlternative: Boolean(alternativeMatch),
    complete,
    // Лишняя плитка — тоже позиция ответа. Если считать только ожидаемую
    // длину, правильный префикс плюс лишнее слово могло бы показать 100%
    // при неверном результате.
    score: length ? Math.round((correctPositions / length) * 100) : 0,
    correctPositions,
    totalPositions: length,
    typed,
    orderIssues,
    endingIssues,
  };
}
