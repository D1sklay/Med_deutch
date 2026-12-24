/**
 * Анализ сценариев образования множественного числа немецких существительных,
 * проверка введённой формы множественного числа и подсказка-правило по запросу.
 */
import { norm, checkAnswer } from './answer.js';

const stripUmlautChars = (s) => String(s || '')
  .toLowerCase()
  .replace(/äu/g, 'au')
  .replace(/ä/g, 'a')
  .replace(/ö/g, 'o')
  .replace(/ü/g, 'u');

/**
 * Определяет, сдвинулась ли гласная корня по умлауту при переходе от ед. числа к мн. числу.
 * Корректно игнорирует умлауты, уже присутствовавшие в единственном числе (z.B. die Küche → Küchen).
 */
export function detectUmlautShift(stem, plural) {
  const sl = String(stem || '').trim().toLowerCase();
  const pl = String(plural || '').trim().toLowerCase();
  if (!sl || !pl || sl === pl) return [];

  const changes = [];
  const sNoUml = stripUmlautChars(sl);
  const pNoUml = stripUmlautChars(pl);

  // Особый случай: aa → ä (der Saal → die Säle, der Operationssaal → die Operationssäle)
  if (sNoUml.includes('aa') && pl.includes('ä') && !sl.includes('ä')) {
    const collapsed = sNoUml.replace('aa', 'a');
    if (pNoUml.startsWith(collapsed) || pNoUml === collapsed) {
      return ['aa→ä'];
    }
  }

  for (const [plain, uml] of [['au', 'äu'], ['a', 'ä'], ['o', 'ö'], ['u', 'ü']]) {
    const sUmlCount = sl.split(uml).length - 1;
    const pUmlCount = pl.split(uml).length - 1;
    const sPlainCount = sNoUml.split(plain).length - 1;
    if (pUmlCount > sUmlCount && sPlainCount > 0) {
      changes.push(`${plain}→${uml}`);
    }
  }
  return changes;
}

/**
 * Разбирает сценарий образования множественного числа для конкретного существительного.
 * Не раскрывает готовую форму слова — описывает именно механизм / правило.
 */
export function pluralHintFor(entry) {
  const stem = String(entry?.stem || '').trim();
  const plural = String(entry?.plural || '').trim();
  const article = entry?.article || 'der';
  if (!stem || !plural || plural === '-') {
    return {
      kind: 'unknown',
      formula: '—',
      title: 'Особая форма',
      rule: 'У этого слова особая форма множественного числа — запомните её вместе с артиклем die.',
      multiHead: false,
      headWord: stem,
      umlauts: [],
    };
  }

  // Для составных и многословных существительных находим изменяемое главное слово
  const sw = stem.split(/\s+/);
  const pw = plural.split(/\s+/);
  let sHead = stem, pHead = plural, multiHead = false;
  if (sw.length > 1) {
    multiHead = true;
    if (sw.length === pw.length) {
      // Ищем последнее слово, изменившееся между ед. и мн. числом (учитывая склонение определения на -e → -en)
      let changedIdx = -1;
      for (let i = sw.length - 1; i >= 0; i--) {
        if (sw[i].toLowerCase() !== pw[i].toLowerCase()) {
          changedIdx = i;
          break;
        }
      }
      if (changedIdx >= 0) {
        sHead = sw[changedIdx];
        pHead = pw[changedIdx];
      }
    } else if (pw.length) {
      sHead = sw[sw.length - 1];
      pHead = pw[pw.length - 1];
    }
  }

  const sl = sHead.toLowerCase();
  const pl = pHead.toLowerCase();
  const uml = detectUmlautShift(sHead, pHead);
  const umlStr = uml.join(', ');
  const sNorm = stripUmlautChars(sl);
  const sBase = uml.includes('aa→ä') ? sNorm.replace('aa', 'a') : sNorm;
  const pNorm = stripUmlautChars(pl);

  const withMultiNote = (baseRule) =>
    multiHead ? `${baseRule} В составном существительном меняется только главное слово.` : baseRule;

  const genderNote = (forE, forEn, forEr) => {
    if (article === 'die') return ' Характерно для части существительных женского рода.';
    if (article === 'das') return forEr;
    return forE || forEn;
  };

  if (sl === pl) {
    const isDiminutive = /(chen|lein)$/.test(sl);
    const isElErEn = /(el|er|en)$/.test(sl);
    const why = isDiminutive
      ? 'Типично для уменьшительных слов на -chen и -lein.'
      : isElErEn
        ? 'Частый сценарий для слов на -el, -er и -en.'
        : 'Меняется только артикль на «die», само слово остаётся прежним.';
    return {
      kind: 'zero', suffix: '', umlauts: uml, headWord: sHead, multiHead,
      formula: 'без изменений',
      title: 'Нулевое окончание (форма не меняется)',
      rule: withMultiNote(`Во множественном числе слово не получает ни окончания, ни умлаута. ${why}`),
    };
  }

  if (uml.length && sBase === pNorm) {
    const endingHint = /(el|er|en)$/.test(sl)
      ? ' (типично для слов на -el, -er, -en, а также Vater, Mutter, Bruder)'
      : '';
    return {
      kind: 'umlaut_only', suffix: '', umlauts: uml, headWord: sHead, multiHead,
      formula: umlStr,
      title: `Только умлаут (${umlStr}), без окончания`,
      rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}), а новое окончание не добавляется${endingHint}.`),
    };
  }

  if (pNorm === sBase + 'e') {
    if (uml.length) {
      return {
        kind: 'umlaut_e', suffix: '-e', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -e`,
        title: `Умлаут (${umlStr}) + окончание -e`,
        rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}) и добавляется окончание «-e».${genderNote(' Частый сценарий для существительных мужского рода.', '', ' Встречается и у некоторых слов среднего рода.')}`),
      };
    }
    return {
      kind: 'e', suffix: '-e', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -e',
      title: 'Окончание -e (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-e», гласная в корне остаётся без изменений. Частый сценарий для существительных мужского и среднего рода.`),
    };
  }

  if (pNorm === sBase + 'er') {
    if (uml.length) {
      return {
        kind: 'umlaut_er', suffix: '-er', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -er`,
        title: `Умлаут (${umlStr}) + окончание -er`,
        rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}) и добавляется окончание «-er».${article === 'das' ? ' Типичный сценарий для среднего рода.' : ''}`),
      };
    }
    return {
      kind: 'er', suffix: '-er', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -er',
      title: 'Окончание -er (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-er», гласная в корне не меняется. Типично для существительных среднего рода.`),
    };
  }

  if (pNorm === sBase + 'en') {
    if (uml.length) {
      return {
        kind: 'umlaut_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -en`,
        title: `Умлаут (${umlStr}) + окончание -en`,
        rule: withMultiNote(`В корне меняется гласная (${umlStr}) и добавляется окончание «-en».`),
      };
    }
    const isUng = /(ung|heit|keit|schaft|ion|tät)$/.test(sl);
    const isWeakPerson = entry.weak || /(ist|ent|at|oge|urg|ant|eut|graf|nom)$/.test(sl);
    const detail = isUng
      ? ' Стандартный сценарий для слов на -ung, -heit, -keit, -schaft, -ion.'
      : isWeakPerson
        ? ' Типично для одушевлённых существительных мужского рода со слабым склонением.'
        : article === 'die'
          ? ' Основной сценарий для существительных женского рода.'
          : ' Гласная в корне не меняется.';
    return {
      kind: 'en', suffix: '-en', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -en',
      title: 'Окончание -en (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-en», гласная в корне не меняется.${detail}`),
    };
  }

  if (pNorm === sBase + 'n') {
    const endMatch = sl.match(/(el|er|e)$/)?.[1];
    const why = endMatch
      ? `Слово уже оканчивается на «-${endMatch}», поэтому добавляется только «-n», без умлаута.`
      : 'Добавляется окончание «-n», гласная в корне не меняется.';
    return {
      kind: 'n', suffix: '-n', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -n',
      title: 'Окончание -n (без умлаута)',
      rule: withMultiNote(why),
    };
  }

  if (pNorm === sBase + 'nen' || (sl.endsWith('in') && pl.endsWith('innen'))) {
    return {
      kind: 'nen', suffix: '-nen', umlauts: uml, headWord: sHead, multiHead,
      formula: '-in + -nen',
      title: 'Окончание -nen (слова на -in)',
      rule: withMultiNote('Существительные женского рода на «-in» во множественном числе всегда получают окончание «-nen» (с удвоенной n).'),
    };
  }

  if (pNorm === sBase + 's') {
    const endsVowel = /[aeiouäöü]$/i.test(sHead);
    const isAbbr = /^[A-ZÄÖÜ]{2,}$/.test(sHead);
    const why = isAbbr
      ? 'Аббревиатуры и короткие заимствования обычно образуют множественное число простым добавлением «-s».'
      : endsVowel
        ? 'Слова, оканчивающиеся на гласную, а также многие заимствования образуют множественное число добавлением «-s».'
        : 'Заимствованные слова (часто из английского или французского) образуют множественное число простым добавлением «-s».';
    return {
      kind: 's', suffix: '-s', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -s',
      title: 'Окончание -s',
      rule: withMultiNote(why),
    };
  }

  if (pNorm === sBase + 'se' || (sl.endsWith('nis') && pl.endsWith('nisse'))) {
    const why = sl.endsWith('nis')
      ? 'Существительные на «-nis» во множественном числе меняют «-nis» на «-nse».'
      : 'После краткого ударного гласного согласный «s» удваивается и добавляется «-e» (окончание «-se»).';
    return {
      kind: 'se', suffix: '-se', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -se',
      title: 'Окончание -se',
      rule: withMultiNote(why),
    };
  }

  if (sl.endsWith('um') && pl.endsWith('a')) {
    return {
      kind: 'um_a', suffix: '-a', umlauts: uml, headWord: sHead, multiHead,
      formula: '-um → -a',
      title: 'Латинское окончание -um → -a',
      rule: withMultiNote('Греко-латинские медицинские и научные заимствования среднего рода на «-um» часто принимают окончание «-a».'),
    };
  }

  if ((sl.endsWith('um') && pl.endsWith('en')) || (sl.endsWith('o') && pl.endsWith('en'))) {
    const from = sl.endsWith('um') ? '-um' : '-o';
    return {
      kind: sl.endsWith('um') ? 'um_en' : 'o_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
      formula: `${from} → -en`,
      title: `Окончание ${from} → -en`,
      rule: withMultiNote(`Заимствованные слова среднего рода на «${from}» во множественном числе принимают окончание «-en».`),
    };
  }

  if (sl.endsWith('is') && pl.endsWith('iden')) {
    return {
      kind: 'is_iden', suffix: '-iden', umlauts: uml, headWord: sHead, multiHead,
      formula: '-is → -iden',
      title: 'Медицинское окончание -is → -iden',
      rule: withMultiNote('Медицинские термины на «-is» (особенно названия воспалений на «-itis») во множественном числе получают окончание «-iden».'),
    };
  }

  if (sl.endsWith('is') && pl.endsWith('en')) {
    return {
      kind: 'is_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
      formula: '-is → -en',
      title: 'Окончание -is → -en',
      rule: withMultiNote('Греческие существительные женского рода на «-is» (например, die Praxis, die Dosis) теряют «-is» и получают окончание «-en».'),
    };
  }

  return {
    kind: 'special', suffix: '', umlauts: uml, headWord: sHead, multiHead,
    formula: `${article} … → die …`,
    title: 'Особый сценарий',
    rule: withMultiNote('Это слово образует множественное число по особому образцу — запомните его вместе с артиклем «die».'),
  };
}

/**
 * Проверяет введённую пользователем форму множественного числа.
 * Принимает ввод как с «die», так и без него, а также раскладку ae/oe/ue/ss.
 * Отдельно ловит забытый умлаут и неверный артикль (der/das вместо die).
 */
export function checkPluralAnswer(typed, entry) {
  const raw = String(typed || '').trim();
  if (!raw) return { ok: false, status: 'empty', reason: 'empty', message: '' };

  const artMatch = raw.match(/^(der|das)\s+/i);
  if (artMatch) {
    return {
      ok: false,
      status: 'wrong',
      reason: 'article',
      message: 'Во множественном числе артикль всегда «die» (или можно ввести слово без артикля).',
    };
  }

  const hasDie = /^die\s+/i.test(raw);
  const core = hasDie ? raw.replace(/^die\s+/i, '').trim() : raw;
  if (!core) {
    return { ok: false, status: 'empty', reason: 'empty', message: 'Введите слово во множественном числе.' };
  }

  const target = String(entry?.plural || '').trim();
  if (!target || target === '-') return { ok: false, status: 'wrong', reason: 'other', message: '' };

  const candidates = [target];
  // Для существительных с прилагательным (напр. der behandelnde Arzt) принимаем и форму «die behandelnden Ärzte»
  if (entry.hasAdj) {
    if (/^[a-zäöüß]+e\s+/i.test(target)) {
      candidates.push(target.replace(/^([a-zäöüß]+)e\s+/i, '$1en '));
    }
    if (/lichen\s+/i.test(target)) {
      candidates.push(target.replace(/lichen\s+/i, 'liche '));
    }
  }

  const uNorm = norm(core);
  for (const cand of candidates) {
    if (uNorm === norm(cand)) return { ok: true, status: 'exact', reason: null, message: '' };
  }

  // Проверяем, не забыл ли пользователь умлаут (напр. «Arzte» вместо «Ärzte»)
  for (const cand of candidates) {
    const candNoUmlaut = cand.replace(/[äÄ]/g, 'a').replace(/[öÖ]/g, 'o').replace(/[üÜ]/g, 'u');
    if (candNoUmlaut !== cand && uNorm === norm(candNoUmlaut)) {
      return {
        ok: false,
        status: 'wrong',
        reason: 'umlaut',
        message: `Почти! Проверьте умлаут в корне (можно вводить ae/oe/ue вместо ä/ö/ü).`,
      };
    }
  }

  // Лояльный допуск опечаток для длинных слов (если не нарушен умлаут)
  for (const cand of candidates) {
    const res = checkAnswer(core, cand);
    if (res.ok) return { ok: true, status: res.status, reason: null, message: '' };
  }

  return { ok: false, status: 'wrong', reason: 'other', message: '' };
}
