// Подсказка по роду немецкого существительного по окончанию.
// Показывается после неверного ответа в вопросах на артикль (п.7):
// надёжные правила («почти всегда») — по суффиксам и началу слова,
// иначе — частотные признаки с оговоркой «чаще всего».
const STRONG_DER = ['ismus', 'ling', 'ich', 'ig', 'or', 'us', 'ent', 'ant', 'ast'];
const STRONG_DIE = ['heit', 'keit', 'schaft', 'ung', 'tion', 'tät'];
const STRONG_DAS = ['um', 'ment', 'tum', 'chen', 'lein'];
const WEAK_DER = ['er', 'el', 'en'];
const WEAK_DIE = ['e'];

/**
 * @param {string} stem существительное без артикля
 * @param {string} article правильный артикль: der | die | das
 * @returns {string} текст подсказки (по-русски) или '' если признаков нет
 */
export function articleHintFor(stem, article) {
  if (!stem || !['der', 'die', 'das'].includes(article)) return '';
  const w = stem.toLowerCase();
  const pick = (list) => list.find((suf) => w !== suf && w.endsWith(suf)) || '';
  const strong = article === 'der' ? STRONG_DER : article === 'die' ? STRONG_DIE : STRONG_DAS;
  const sufStrong = pick(strong);
  if (sufStrong) return `Окончание «-${sufStrong}» почти всегда даёт ${article}: ${article} ${stem}.`;
  if (w.startsWith('ge') && article === 'das') return `Слова на «ge-» (имена собирательные и отглагольные) чаще всего среднего рода: das ${stem}.`;
  if (w.startsWith('be') && article === 'die') return `Слова на «be-» чаще всего женского рода: die ${stem}.`;
  if (w.startsWith('er') && article === 'die') return `Слова на «er-» чаще всего женского рода: die ${stem}.`;
  if (w.startsWith('ver') && article === 'die') return `Слова на «ver-» чаще всего женского рода: die ${stem}.`;
  const weak = article === 'der' ? WEAK_DER : article === 'die' ? WEAK_DIE : [];
  const sufWeak = pick(weak);
  if (sufWeak) return `Окончание «-${sufWeak}» чаще всего даёт ${article}: ${article} ${stem}.`;
  return '';
}
