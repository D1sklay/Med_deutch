/**
 * Анализ сценариев образования множественного числа немецких существительных,
 * проверка введённой формы множественного числа и подсказка-правило по запросу.
 */
import { norm, checkAnswer } from './answer.js';

/**
 * «Профиль умлаутов»: какие умлауты есть в слове, с учётом записи ae/oe/ue.
 * Нужен, чтобы лояльная проверка опечаток не прощала чужой умлаут
 * (Kächen вместо Küchen, Bäche вместо Bäuche).
 */
function umlautProfile(value) {
  const text = String(value || '').toLowerCase();
  const found = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === 'ä' || ch === 'ö' || ch === 'ü') {
      found.push(ch);
      continue;
    }
    const pair = `${ch}${text[i + 1] || ''}`;
    if (pair === 'ae') { found.push('ä'); i++; }
    else if (pair === 'oe') { found.push('ö'); i++; }
    else if (pair === 'ue') { found.push('ü'); i++; }
  }
  return found.join('');
}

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

  const count = (text, part) => (part ? text.split(part).length - 1 : 0);
  for (const [plain, uml] of [['au', 'äu'], ['a', 'ä'], ['o', 'ö'], ['u', 'ü']]) {
    let added = count(pl, uml) - count(sl, uml);
    let available = count(sNoUml, plain) - count(sl, uml);
    // au→äu уже учёл первую гласную дифтонга: не выдаём её второй раз как a→ä.
    if (plain === 'a' && changes.includes('au→äu')) {
      added -= count(pl, 'äu') - count(sl, 'äu');
      available -= count(sNoUml, 'au');
    }
    if (added > 0 && available > 0) changes.push(`${plain}→${uml}`);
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
  let sHead = stem, pHead = plural, multiHead = false, headIdx = 0;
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
        headIdx = changedIdx;
        sHead = sw[changedIdx];
        pHead = pw[changedIdx];
      }
    } else if (pw.length) {
      headIdx = pw.length - 1;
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

  const mkHint = (obj) => ({ ...obj, headIdx });

  if (sl === pl) {
    const isDiminutive = /(chen|lein)$/.test(sl);
    const isElErEn = /(el|er|en)$/.test(sl);
    const why = isDiminutive
      ? 'Типично для уменьшительных слов на -chen и -lein.'
      : isElErEn
        ? 'Частый сценарий для слов на -el, -er и -en.'
        : 'Меняется только артикль на «die», само слово остаётся прежним.';
    return mkHint({
      kind: 'zero', suffix: '', umlauts: uml, headWord: sHead, multiHead,
      formula: 'без изменений',
      title: 'Нулевое окончание (форма не меняется)',
      rule: withMultiNote(`Во множественном числе слово не получает ни окончания, ни умлаута. ${why}`),
    });
  }

  if (uml.length && sBase === pNorm) {
    const endingHint = /(el|er|en)$/.test(sl)
      ? ' (типично для слов на -el, -er, -en, а также Vater, Mutter, Bruder)'
      : '';
    return mkHint({
      kind: 'umlaut_only', suffix: '', umlauts: uml, headWord: sHead, multiHead,
      formula: umlStr,
      title: `Только умлаут (${umlStr}), без окончания`,
      rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}), а новое окончание не добавляется${endingHint}.`),
    });
  }

  if (pNorm === sBase + 'e') {
    if (uml.length) {
      return mkHint({
        kind: 'umlaut_e', suffix: '-e', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -e`,
        title: `Умлаут (${umlStr}) + окончание -e`,
        rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}) и добавляется окончание «-e».${genderNote(' Частый сценарий для существительных мужского рода.', '', ' Встречается и у некоторых слов среднего рода.')}`),
      });
    }
    return mkHint({
      kind: 'e', suffix: '-e', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -e',
      title: 'Окончание -e (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-e», гласная в корне остаётся без изменений. Частый сценарий для существительных мужского и среднего рода.`),
    });
  }

  if (pNorm === sBase + 'er') {
    if (uml.length) {
      return mkHint({
        kind: 'umlaut_er', suffix: '-er', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -er`,
        title: `Умлаут (${umlStr}) + окончание -er`,
        rule: withMultiNote(`В корне гласная меняется по умлауту (${umlStr}) и добавляется окончание «-er».${article === 'das' ? ' Типичный сценарий для среднего рода.' : ''}`),
      });
    }
    return mkHint({
      kind: 'er', suffix: '-er', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -er',
      title: 'Окончание -er (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-er», гласная в корне не меняется. Типично для существительных среднего рода.`),
    });
  }

  if (pNorm === sBase + 'en') {
    if (uml.length) {
      return mkHint({
        kind: 'umlaut_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
        formula: `${umlStr} + -en`,
        title: `Умлаут (${umlStr}) + окончание -en`,
        rule: withMultiNote(`В корне меняется гласная (${umlStr}) и добавляется окончание «-en».`),
      });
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
    return mkHint({
      kind: 'en', suffix: '-en', umlauts: [], headWord: sHead, multiHead,
      formula: '+ -en',
      title: 'Окончание -en (без умлаута)',
      rule: withMultiNote(`К слову добавляется окончание «-en», гласная в корне не меняется.${detail}`),
    });
  }

  if (pNorm === sBase + 'n') {
    const endMatch = sl.match(/(el|er|e)$/)?.[1];
    const why = endMatch
      ? `Слово уже оканчивается на «-${endMatch}», поэтому добавляется только «-n», без умлаута.`
      : 'Добавляется окончание «-n», гласная в корне не меняется.';
    return mkHint({
      kind: 'n', suffix: '-n', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -n',
      title: 'Окончание -n (без умлаута)',
      rule: withMultiNote(why),
    });
  }

  if (pNorm === sBase + 'nen' || (sl.endsWith('in') && pl.endsWith('innen'))) {
    return mkHint({
      kind: 'nen', suffix: '-nen', umlauts: uml, headWord: sHead, multiHead,
      formula: '-in + -nen',
      title: 'Окончание -nen (слова на -in)',
      rule: withMultiNote('Существительные женского рода на «-in» во множественном числе всегда получают окончание «-nen» (с удвоенной n).'),
    });
  }

  if (pNorm === sBase + 's') {
    const endsVowel = /[aeiouäöü]$/i.test(sHead);
    const isAbbr = /^[A-ZÄÖÜ]{2,}$/.test(sHead);
    const why = isAbbr
      ? 'Аббревиатуры и короткие заимствования обычно образуют множественное число простым добавлением «-s».'
      : endsVowel
        ? 'Слова, оканчивающиеся на гласную, а также многие заимствования образуют множественное число добавлением «-s».'
        : 'Заимствованные слова (часто из английского или французского) образуют множественное число простым добавлением «-s».';
    return mkHint({
      kind: 's', suffix: '-s', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -s',
      title: 'Окончание -s',
      rule: withMultiNote(why),
    });
  }

  if (pNorm === sBase + 'se' || (sl.endsWith('nis') && pl.endsWith('nisse'))) {
    const why = sl.endsWith('nis')
      ? 'Существительные на «-nis» во множественном числе меняют «-nis» на «-nse».'
      : 'После краткого ударного гласного согласный «s» удваивается и добавляется «-e» (окончание «-se»).';
    return mkHint({
      kind: 'se', suffix: '-se', umlauts: uml, headWord: sHead, multiHead,
      formula: '+ -se',
      title: 'Окончание -se',
      rule: withMultiNote(why),
    });
  }

  if (sl.endsWith('um') && pl.endsWith('a')) {
    return mkHint({
      kind: 'um_a', suffix: '-a', umlauts: uml, headWord: sHead, multiHead,
      formula: '-um → -a',
      title: 'Латинское окончание -um → -a',
      rule: withMultiNote('Греко-латинские медицинские и научные заимствования среднего рода на «-um» часто принимают окончание «-a».'),
    });
  }

  if ((sl.endsWith('um') && pl.endsWith('en')) || (sl.endsWith('o') && pl.endsWith('en'))) {
    const from = sl.endsWith('um') ? '-um' : '-o';
    return mkHint({
      kind: sl.endsWith('um') ? 'um_en' : 'o_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
      formula: `${from} → -en`,
      title: `Окончание ${from} → -en`,
      rule: withMultiNote(`Заимствованные слова среднего рода на «${from}» во множественном числе принимают окончание «-en».`),
    });
  }

  if (sl.endsWith('is') && pl.endsWith('iden')) {
    return mkHint({
      kind: 'is_iden', suffix: '-iden', umlauts: uml, headWord: sHead, multiHead,
      formula: '-is → -iden',
      title: 'Медицинское окончание -is → -iden',
      rule: withMultiNote('Медицинские термины на «-is» (особенно названия воспалений на «-itis») во множественном числе получают окончание «-iden».'),
    });
  }

  if (sl.endsWith('is') && pl.endsWith('en')) {
    return mkHint({
      kind: 'is_en', suffix: '-en', umlauts: uml, headWord: sHead, multiHead,
      formula: '-is → -en',
      title: 'Окончание -is → -en',
      rule: withMultiNote('Греческие существительные женского рода на «-is» (например, die Praxis, die Dosis) теряют «-is» и получают окончание «-en».'),
    });
  }

  return mkHint({
    kind: 'special', suffix: '', umlauts: uml, headWord: sHead, multiHead,
    formula: `${article} … → die …`,
    title: 'Особый сценарий',
    rule: withMultiNote('Это слово образует множественное число по особому образцу — запомните его вместе с артиклем «die».'),
  });
}

/**
 * Проверяет введённую пользователем форму множественного числа.
 * Принимает ввод как с «die», так и без него, а также раскладку ae/oe/ue/ss.
 * Отдельно ловит форму единственного числа, пропущенное окончание,
 * забытый умлаут и неверный артикль (der/das/ein/eine вместо die).
 */
export function checkPluralAnswer(typed, entry) {
  const raw = String(typed || '').trim();
  if (!raw) return { ok: false, status: 'empty', reason: 'empty', message: '' };

  if (/^die\s+(der|das|ein|eine)\s+/i.test(raw) || /^(der|das|ein|eine)\s+/i.test(raw)) {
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
  // 1. Точное совпадение (в т.ч. для нулевого мн. числа, где ед. число == мн. числу)
  for (const cand of candidates) {
    if (uNorm === norm(cand)) return { ok: true, status: 'exact', reason: null, message: '' };
  }

  const stem = String(entry?.stem || '').trim();
  const hint = pluralHintFor(entry);

  // 2. Запрещаем принимать единственное число (напр. «Tisch» вместо «Tische», «Arzt» вместо «Ärzte»)
  if (stem && hint.kind !== 'zero' && candidates.every((c) => norm(c) !== norm(stem))) {
    const stemNorm = norm(stem);
    const uWords = uNorm.split(' ');
    const stemWords = stemNorm.split(' ');
    const targetWords = norm(target).split(' ');
    const headS = norm(hint.headWord);
    const targetHead = targetWords[hint.headIdx] || targetWords[targetWords.length - 1];
    const stemEndsWithReq = hint.suffix && headS.endsWith(norm(hint.suffix.replace(/^-/, '')));
    const typedHead = hint.multiHead ? (uWords[hint.headIdx] || uWords[uWords.length - 1]) : uWords[uWords.length - 1];
    if (uNorm === stemNorm || (uWords.length === targetWords.length && typedHead === headS && headS !== targetHead && !stemEndsWithReq)) {
      return {
        ok: false,
        status: 'wrong',
        reason: 'singular',
        message: 'Это форма единственного числа! Во множественном числе слово нужно изменить.',
      };
    }
  }

  // 3. Проверяем обязательное окончание множественного числа на изменяемом слове
  const reqSuffix = hint.suffix ? norm(hint.suffix.replace(/^-/, '')) : '';
  if (reqSuffix && hint.kind !== 'zero' && hint.kind !== 'umlaut_only') {
    const uWords = uNorm.split(' ');
    const uHeadWord = hint.multiHead ? (uWords[hint.headIdx] || uWords[uWords.length - 1]) : uWords[uWords.length - 1];
    if (!uHeadWord.endsWith(reqSuffix)) {
      return {
        ok: false,
        status: 'wrong',
        reason: 'suffix',
        message: 'Не хватает окончания множественного числа.',
      };
    }
  }

  // 4. Проверяем, не забыл ли пользователь умлаут (напр. «Arzte» вместо «Ärzte», «Saale» вместо «Säle»)
  for (const cand of candidates) {
    const candNoUmlaut = cand.replace(/[äÄ]/g, 'a').replace(/[öÖ]/g, 'o').replace(/[üÜ]/g, 'u');
    if (candNoUmlaut !== cand && uNorm === norm(candNoUmlaut)) {
      return {
        ok: false,
        status: 'wrong',
        reason: 'umlaut',
        message: 'Почти! Проверьте умлаут в корне (можно вводить ae/oe/ue вместо ä/ö/ü).',
      };
    }
    if (hint.umlauts.includes('aa→ä')) {
      const candNoUmlaut = cand.replace(/ä/g, 'a').replace(/Ä/g, 'A');
      if (uNorm === norm(candNoUmlaut)) {
        return {
          ok: false,
          status: 'wrong',
          reason: 'umlaut',
          message: 'Почти! Проверьте умлаут в корне (aa → ä, можно вводить ae).',
        };
      }
    }
  }

  // 5. Лояльный допуск опечаток для длинных слов (только если сохранены обязательное окончание и умлаут)
  const needsUmlaut = hint.umlauts.length > 0;
  const requiredUmlauts = hint.umlauts.map((u) => norm(u.split('→')[1]));
  if (needsUmlaut && requiredUmlauts.length > 0 && !requiredUmlauts.some((u) => uNorm.includes(u))) {
    return { ok: false, status: 'wrong', reason: 'umlaut', message: 'Проверьте умлаут в корне.' };
  }

  // Подмена умлаута — не опечатка, а другая форма: сравниваем профили строго.
  // ae/oe/ue при этом остаются равнозначной записью ä/ö/ü.
  const typedProfile = umlautProfile(core);
  const candidateProfiles = candidates.map((cand) => umlautProfile(cand));
  if (!candidateProfiles.includes(typedProfile)) {
    return {
      ok: false,
      status: 'wrong',
      reason: 'umlaut',
      message: 'Проверьте умлаут в корне: ä/ö/ü можно писать как ae/oe/ue, но не заменять другим умлаутом.',
    };
  }

  for (let i = 0; i < candidates.length; i++) {
    if (candidateProfiles[i] !== typedProfile) continue;
    const res = checkAnswer(core, candidates[i]);
    if (res.ok) return { ok: true, status: res.status, reason: null, message: '' };
  }

  return { ok: false, status: 'wrong', reason: 'other', message: '' };
}
