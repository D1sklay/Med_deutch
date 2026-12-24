/**
 * Микротексты для чтения с кликабескими словами и вопросами на понимание.
 * Слова подсвечиваются, если совпадают с корпусом словаря; нажатие показывает перевод и артикль.
 */
export const TEXTS = [
  {
    id: 't01', level: 'A0', track: 'basis',
    title: 'Mein erster Tag im Krankenhaus',
    ruTitle: 'Мой первый день в больнице',
    body: 'Guten Tag. Mein Name ist Anna. Ich bin Ärztin. Ich arbeite im Krankenhaus. Ich spreche kaum Deutsch, aber ich lerne jeden Tag. Der Arzt ist freundlich. Die Schwester hilft mir. Ich verstehe nicht alles, ich frage noch einmal.',
    translation: 'Добрый день. Меня зовут Анна. Я врач (женщина). Я работаю в больнице. Я почти не говорю по-немецки, но учусь каждый день. Врач дружелюбен. Медсестра мне помогает. Я понимаю не всё, я переспрашиваю.',
    extra: { 'ärztin': 'klinik_personen__die_aerztin', 'freundlich': null, 'alles': null, 'jeden': null, 'tag': 'basis__der_tag', 'noch': null, 'einmal': null },
    questions: [
      { q: 'Кем работает Анна?', options: ['Врачом', 'Медсестрой', 'Администратором'], correct: 0 },
      { q: 'Что она делает, если не понимает?', options: ['Уходит', 'Переспрашивает', 'Молчит'], correct: 1 },
    ],
  },
  {
    id: 't02', level: 'A1', track: 'alltag',
    title: 'Ein Termin beim Hausarzt',
    ruTitle: 'Запись к терапевту',
    body: 'Heute habe ich einen Termin um zehn Uhr. Ich nehme meine Versicherungskarte und meinen Ausweis mit. Im Wartezimmer warte ich zehn Minuten. Die Anmeldung fragt: „Haben Sie einen Termin?“ Ich antworte: „Ja, um zehn Uhr.“ Dann gehe ich ins Behandlungszimmer.',
    translation: 'Сегодня у меня запись на десять часов. Я беру с собой карту медстраховки и удостоверение. В зале ожидания я жду десять минут. Регистратура спрашивает: «У вас есть запись?» Я отвечаю: «Да, на десять часов». Потом я иду в кабинет.',
    extra: { 'habe': 'alltag_kommunikation__haben', 'nehme': 'alltag_kommunikation__nehmen', 'warte': 'alltag_kommunikation__warten', 'antworte': 'alltag_kommunikation__antworten', 'gehe': 'alltag_transport__gehen', 'ins': null, 'behandlungszimmer': null, 'mit': 'basis__mit' },
    questions: [
      { q: 'Во сколько запись?', options: ['В 8:00', 'В 10:00', 'В 12:00'], correct: 1 },
      { q: 'Что берёт с собой герой?', options: ['Карту страховки и паспорт', 'Только рецепт', 'Лекарства'], correct: 0 },
    ],
  },
  {
    id: 't03', level: 'A1', track: 'alltag',
    title: 'In der Apotheke',
    ruTitle: 'В аптеке',
    body: 'Ich habe Kopfschmerzen und Husten. In der Apotheke frage ich: „Was können Sie gegen Kopfschmerzen empfehlen?“ Der Apotheker gibt mir eine Packung Tabletten. Er sagt: „Nehmen Sie eine Tablette zweimal täglich nach dem Essen, immer mit Wasser.“ Ich bezahle und danke ihm.',
    translation: 'У меня головная боль и кашель. В аптеке я спрашиваю: «Что вы можете порекомендовать от головной боли?» Фармацевт даёт мне упаковку таблеток. Он говорит: «Принимайте по одной таблетке два раза в день после еды, всегда с водой». Я плачу и благодарю его.',
    extra: { 'empfehlen': null, 'apotheker': null, 'gibt': 'alltag_kommunikation__geben', 'sagt': 'alltag_kommunikation__sagen', 'bezahle': 'alltag_behoerden__bezahlen', 'danke': 'basis__danke', 'ihm': null, 'gegen': null },
    questions: [
      { q: 'Как принимать таблетки?', options: ['До еды, три раза', 'После еды, два раза в день', 'Только перед сном'], correct: 1 },
      { q: 'Какие жалобы у героя?', options: ['Головная боль и кашель', 'Температура и боль в спине', 'Тошнота'], correct: 0 },
    ],
  },
  {
    id: 't04', level: 'A2', track: 'klinik',
    title: 'Anamnese: Bauchschmerzen',
    ruTitle: 'Анамнез: боль в животе',
    body: 'Der Patient kommt in die Ambulanz. Er hat seit zwei Tagen starke Bauchschmerzen rechts unten. Der Arzt fragt: „Seit wann haben Sie die Schmerzen?“ Der Patient antwortet: „Seit vorgestern. Erbrechen habe ich nicht, aber mir ist schlecht und ich habe leichtes Fieber.“ Der Arzt fragt nach Allergien und Medikamenten. Danach untersucht er den Bauch und ordnet ein Blutbild an.',
    translation: 'Пациент приходит в приёмное отделение. У него уже два дня сильная боль внизу справа в животе. Врач спрашивает: «С каких пор у вас эта боль?» Пациент отвечает: «С позавчера. Рвоты нет, но тошнит и есть небольшая температура». Врач спрашивает об аллергиях и лекарствах. Затем он осматривает живот и назначает общий анализ крови.',
    extra: { 'kommt': 'alltag_kommunikation__kommen', 'unten': 'klinik_anamnese__unten', 'vorgestern': null, 'ordnet': null, 'an': null, 'danach': null, 'untersucht': 'klinik_untersuchung__untersuchen', 'leichtes': null, 'stark': 'klinik_anamnese__stark' },
    questions: [
      { q: 'Где болит?', options: ['Слева вверху', 'Справа внизу', 'В спине'], correct: 1 },
      { q: 'Что назначил врач?', options: ['Общий анализ крови', 'Операцию сразу', 'Физиотерапию'], correct: 0 },
      { q: 'Есть ли у пациента рвота?', options: ['Да', 'Нет', 'Не указано'], correct: 1 },
    ],
  },
  {
    id: 't05', level: 'A2', track: 'klinik',
    title: 'Arztbrief (Auszug)',
    ruTitle: 'Выписной эпикриз (отрывок)',
    body: 'Aufnahme am 20.12.2026. Diagnose: Pneumonie rechts. Anamnese: Herr K., 58 Jahre, Fieber bis 39,2 Grad, Husten und Atemnot seit vier Tagen. Befund: Auskultation rechts basal abgeschwächt, CRP deutlich erhöht. Therapie: Antibiotikum 1-0-1, Infusion, Bettruhe. Verlauf: komplikationslos, Temperaturen normalisiert. Entlassung am 24.12.2026. Kontrolle beim Hausarzt in sieben Tagen.',
    translation: 'Госпитализация 20.12.2026. Диагноз: пневмония справа. Анамнез: господин К., 58 лет, температура до 39,2, кашель и одышка четыре дня. Заключение: аускультация справа внизу ослаблена, СРБ заметно повышено. Лечение: антибиотик 1-0-1, капельница, постельный режим. Динамика: без осложнений, температура нормализовалась. Выписка 24.12.2026. Контроль у терапевта через семь дней.',
    extra: { 'abgeschwächt': null, 'deutlich': null, ' basal': null, 'normalisiert': null, 'jahre': null, 'grad': null, 'seit': 'klinik_anamnese__seit', 'beim': null, 'herr': null },
    questions: [
      { q: 'Какой диагноз?', options: ['Бронхит', 'Пневмония справа', 'Астма'], correct: 1 },
      { q: 'Какой был ход лечения?', options: ['Без осложнений', 'С осложнениями', 'Лечение не проводилось'], correct: 0 },
      { q: 'Когда контроль?', options: ['Через 7 дней', 'Через 2 недели', 'Не нужен'], correct: 0 },
    ],
  },
  {
    id: 't06', level: 'A2', track: 'klinik',
    title: 'Übergabe auf der Station',
    ruTitle: 'Передача смены в отделении',
    body: 'Ich übernehme die Übergabe von Frau Doktor Weber. Auf Zimmer 12, Bett 1 liegt ein 72-jähriger Patient mit Verdacht auf Herzinfarkt. Das EKG ist geschrieben, die Laborbefunde kommen noch. Blutdruck 160/95, Puls 88, Sauerstoffsättigung 96 Prozent. Angeordnet: Bettruhe, Blutdruck alle zwei Stunden kontrollieren, bei Brustschmerzen sofort EKG wiederholen und mich rufen.',
    translation: 'Я принимаю смену у госпожи доктора Вебер. В палате 12, койка 1 лежит пациент 72 лет с подозрением на инфаркт. ЭКГ сделано, результаты анализов ещё ожидаются. Давление 160/95, пульс 88, сатурация 96%. Назначено: постельный режим, давление каждые два часа, при боли в груди немедленно повторить ЭКГ и позвать меня.',
    extra: { 'übernehme': 'klinik_station__uebernehmen', 'liegt': null, 'geschrieben': null, 'kommen': 'alltag_kommunikation__kommen', 'noch': null, 'prozent': null, 'angeordnet': null, 'wiederholen': 'alltag_kommunikation__wiederholen', 'rufen': 'klinik_station__rufen', 'alle': null, 'zwei': 'basis__zwei' },
    questions: [
      { q: 'Какой подозрительный диагноз?', options: ['Пневмония', 'Инфаркт', 'Гастрит'], correct: 1 },
      { q: 'Что делать при боли в груди?', options: ['Повторить ЭКГ и позвать врача', 'Дать таблетку и подождать', 'Выписать домой'], correct: 0 },
    ],
  },
  {
    id: 't07', level: 'A1', track: 'alltag',
    title: 'Ein Zimmer in Frankfurt',
    ruTitle: 'Комната во Франкфурте',
    body: 'Ich wohne seit einem Monat in Frankfurt. Meine Wohnung ist klein, aber hell. Es gibt ein Zimmer, eine Küche und ein Bad. Die Heizung funktioniert gut. Die Haltestelle ist nur fünf Minuten zu Fuß entfernt. Der Vermieter ist freundlich. Ich fahre jeden Tag mit der U-Bahn ins Krankenhaus.',
    translation: 'Я живу во Франкфурте уже месяц. Моя квартира маленькая, но светлая. Есть комната, кухня и ванная. Отопление работает хорошо. Остановка всего в пяти минутах пешком. Арендодатель дружелюбен. Каждый день я еду на метро в больницу.',
    extra: { 'hell': null, 'gibt': 'alltag_kommunikation__geben', 'funktioniert': null, 'entfernt': null, 'fuß': 'klinik_koerper__der_fuss', 'vermieter': 'alltag_wohnen__der_vermieter', 'freundlich': null, 'monat': 'basis__der_monat' },
    questions: [
      { q: 'Как герой добирается до больницы?', options: ['Пешком', 'На метро', 'На такси'], correct: 1 },
      { q: 'Где остановка?', options: ['В пяти минутах пешком', 'В двадцати минутах', 'Перед домом'], correct: 0 },
    ],
  },
];
