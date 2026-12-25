/**
 * Ролевые диалоги. Реплики NPC озвучиваются браузерным TTS; на репликах «ich» пользователь
 * выбирает вариант (или печатает свой) и получает разбор на русском.
 */
export const DIALOGUES = [
  {
    id: 'd01', level: 'A0', track: 'alltag',
    role: 'Вы — пациент',
    title: 'Регистратура: я на приём',
    situation: 'Вы впервые пришли в поликлинику. У вас запись на 10:00 и карта медстраховки.',
    lines: [
      { who: 'rezeption', de: 'Guten Tag! Haben Sie einen Termin?', ru: 'Добрый день! У вас есть запись?' },
      { who: 'ich', choices: [
        { de: 'Ja, ich habe einen Termin um zehn Uhr.', ru: 'Да, у меня запись на десять часов.', ok: true },
        { de: 'Nein, ich bin Arzt.', ru: 'Нет, я врач.', ok: false, why: 'Это не ответ на вопрос о записи.' },
        { de: 'Ich verstehe nicht.', ru: 'Я не понимаю.', ok: false, why: 'Фраза-спасатель подойдёт, если вы реально не поняли; здесь вопрос простой.' },
      ] },
      { who: 'rezeption', de: 'Wie heißen Sie, bitte?', ru: 'Как вас зовут, пожалуйста?' },
      { who: 'ich', choices: [
        { de: 'Ich habe Fieber.', ru: 'У меня температура.', ok: false, why: 'Спросили имя, а не жалобы.' },
        { de: 'Bis morgen.', ru: 'До завтра.', ok: false, why: 'Это прощание.' },
        { de: 'Mein Name ist Müller. Ich bin Arzt.', ru: 'Меня зовут Мюллер. Я врач.', ok: true },
      ] },
      { who: 'rezeption', de: 'Haben Sie Ihre Versicherungskarte dabei?', ru: 'У вас с собой карта медстраховки?' },
      { who: 'ich', choices: [
        { de: 'Ein Moment bitte, ich suche das Rezept.', ru: 'Минуточку, я ищу рецепт.', ok: false, why: 'Просят карту страховки, а не рецепт.' },
        { de: 'Ja, hier ist meine Versicherungskarte.', ru: 'Да, вот моя карта страховки.', ok: true },
        { de: 'Wo ist die Apotheke?', ru: 'Где аптека?', ok: false, why: 'Другой вопрос.' },
      ] },
      { who: 'rezeption', de: 'Danke. Bitte warten Sie zehn Minuten im Wartezimmer.', ru: 'Спасибо. Подождите десять минут в зале ожидания.' },
      { who: 'ich', choices: [
        { de: 'Kein Problem, ich warte im Auto.', ru: 'Без проблем, подожду в машине.', ok: false, why: 'Вы не узнали, где ждать.' },
        { de: 'Vielen Dank. Wo ist das Wartezimmer?', ru: 'Большое спасибо. Где зал ожидания?', ok: true },
      ] },
    ],
  },
  {
    id: 'd02', level: 'A1', track: 'alltag',
    role: 'Вы — пациент',
    title: 'Аптека: что-то от головной боли',
    situation: 'У вас головная боль. Вы зашли в аптеку и хотите спросить средство и дозировку.',
    lines: [
      { who: 'apotheker', de: 'Guten Tag! Was kann ich für Sie tun?', ru: 'Добрый день! Чем могу помочь?' },
      { who: 'ich', choices: [
        { de: 'Ich habe einen Termin.', ru: 'У меня запись.', ok: false, why: 'Это про приём, а не про покупку.' },
        { de: 'Die Rechnung, bitte.', ru: 'Счёт, пожалуйста.', ok: false, why: 'Счёт просят после покупки.' },
        { de: 'Ich habe Kopfschmerzen. Haben Sie ein Schmerzmittel?', ru: 'У меня головная боль. Есть ли обезболивающее?', ok: true },
      ] },
      { who: 'apotheker', de: 'Ja, diese Tabletten helfen gut. Nehmen Sie eine Tablette bei Bedarf.', ru: 'Да, эти таблетки хорошо помогают. Принимайте одну таблетку по необходимости.' },
      { who: 'ich', choices: [
        { de: 'Ich bin kein Arzt.', ru: 'Я не врач.', ok: false, why: 'Вежливее уточнить дозировку.' },
        { de: 'Wie oft darf ich sie einnehmen?', ru: 'Как часто я могу их принимать?', ok: true },
        { de: 'Sind Sie gegen Penicillin allergisch?', ru: 'У вас аллергия на пенициллин?', ok: false, why: 'Это вопрос врача пациенту, не покупателя фармацевту.' },
      ] },
      { who: 'apotheker', de: 'Maximal dreimal täglich, immer mit Wasser und nach dem Essen.', ru: 'Максимум три раза в день, всегда с водой и после еды.' },
      { who: 'ich', choices: [
        { de: 'Vielen Dank! Ich nehme eine Packung.', ru: 'Большое спасибо! Возьму одну упаковку.', ok: true },
        { de: 'Bitte rufen Sie den Notarzt.', ru: 'Пожалуйста, вызовите врача скорой.', ok: false, why: 'При головной боли без тревожных признаков это не нужно.' },
      ] },
    ],
  },
  {
    id: 'd03', level: 'A1', track: 'alltag',
    role: 'Вы — жилец',
    title: 'Квартира: не работает отопление',
    situation: 'Вы снимаете квартиру, в комнате холодно. Звоните арендодателю.',
    lines: [
      { who: 'vermieter', de: 'Hallo, hier ist Herr Weber. Was ist passiert?', ru: 'Алло, это господин Вебер. Что случилось?' },
      { who: 'ich', choices: [
        { de: 'Guten Tag, ich habe einen Termin beim Arzt.', ru: 'Добрый день, у меня запись к врачу.', ok: false, why: 'Не относится к отоплению.' },
        { de: 'Wo ist die Haltestelle?', ru: 'Где остановка?', ok: false, why: 'Не по теме.' },
        { de: 'Guten Tag, die Heizung im Zimmer funktioniert nicht.', ru: 'Добрый день, отопление в комнате не работает.', ok: true },
      ] },
      { who: 'vermieter', de: 'Seit wann ist die Heizung kaputt?', ru: 'С какого времени не работает отопление?' },
      { who: 'ich', choices: [
        { de: 'Ich zahle die Miete morgen.', ru: 'Я заплачу аренду завтра.', ok: false, why: 'Речь не об оплате.' },
        { de: 'Seit gestern Abend. Es ist sehr kalt.', ru: 'С вечера вчерашнего дня. Очень холодно.', ok: true },
        { de: 'Drei Zimmer, im zweiten Stock.', ru: 'Три комнаты, на втором этаже.', ok: false, why: 'Спросили «с какого времени», а не про квартиру.' },
      ] },
      { who: 'vermieter', de: 'Okay, ich schicke morgen einen Handwerker. Passt das?', ru: 'Хорошо, завтра пришлю мастера. Подходит?' },
      { who: 'ich', choices: [
        { de: 'Nein, ich brauche Hilfe.', ru: 'Нет, мне нужна помощь.', ok: false, why: 'Вы не предложили альтернативу и отказались от решения.' },
        { de: 'Ja, das passt. Vielen Dank!', ru: 'Да, подходит. Большое спасибо!', ok: true },
      ] },
    ],
  },
  {
    id: 'd04', level: 'A1', track: 'klinik',
    role: 'Вы — врач',
    title: 'Анамнез 1: боль в груди',
    situation: 'Вы врач. Пациент жалуется на боль в груди. Нужно уточнить начало, локализацию и характер.',
    lines: [
      { who: 'patient', de: 'Guten Tag, ich habe Schmerzen in der Brust.', ru: 'Добрый день, у меня боль в груди.' },
      { who: 'ich', choices: [
        { de: 'Haben Sie einen Termin?', ru: 'У вас есть запись?', ok: false, why: 'Пациент уже назвал жалобу — важен анамнез.' },
        { de: 'Was kostet das?', ru: 'Сколько это стоит?', ok: false, why: 'Не подходит в клиническом диалоге.' },
        { de: 'Seit wann haben Sie die Schmerzen?', ru: 'С какого времени у вас эта боль?', ok: true },
      ] },
      { who: 'patient', de: 'Seit etwa zwei Stunden. Die Schmerzen strahlen in den linken Arm aus.', ru: 'Примерно два часа. Боль отдаёт в левую руку.' },
      { who: 'ich', choices: [
        { de: 'Bitte gehen Sie nach Hause und ruhen Sie sich aus.', ru: 'Пожалуйста, идите домой и отдыхайте.', ok: false, why: 'Опасно при подозрении на кардиальный симптом.' },
        { de: 'Wird es schlimmer, wenn Sie sich bewegen? Und haben Sie Atemnot?', ru: 'Усиливается ли боль при движении? Есть ли одышка?', ok: true, why: 'Уточняем провоцирующие факторы и сопутствующие симптомы.' },
        { de: 'Haben Sie Allergien gegen Obst?', ru: 'Есть ли аллергия на фрукты?', ok: false, why: 'Сейчас приоритет — исключить инфаркт.' },
      ] },
      { who: 'patient', de: 'Ja, ich bin etwas kurzatmig und mir ist schlecht.', ru: 'Да, мне немного не хватает воздуха и тошнит.' },
      { who: 'ich', choices: [
        { de: 'Das nehmen wir ernst. Wir machen sofort ein EKG und messen den Blutdruck.', ru: 'Мы относимся к этому серьёзно. Сейчас сделаем ЭКГ и измерим давление.', ok: true },
        { de: 'Das ist sicher nur eine Erkältung.', ru: 'Это наверняка просто простуда.', ok: false, why: 'Нельзя делать выводы без обследования.' },
        { de: 'Nehmen Sie bitte eine Tablette gegen Kopfschmerzen.', ru: 'Примите таблетку от головной боли.', ok: false, why: 'Не соответствует жалобам.' },
      ] },
      { who: 'patient', de: 'Verstehe. Was muss ich jetzt tun?', ru: 'Понятно. Что мне сейчас делать?' },
      { who: 'ich', choices: [
        { de: 'Bitte fahren Sie selbst in die Apotheke.', ru: 'Пожалуйста, сами съездите в аптеку.', ok: false, why: 'Недопустимо при подозрении на неотложное состояние.' },
        { de: 'Bitte setzen oder legen Sie sich. Ich rufe sofort den Oberarzt.', ru: 'Пожалуйста, сядьте или лягте. Я сразу вызываю старшего врача.', ok: true },
      ] },
    ],
  },
  {
    id: 'd05', level: 'A2', track: 'klinik',
    role: 'Вы — пациент',
    title: 'Анамнез 2: лекарства и аллергии',
    situation: 'Вы на приёме у врача. Отвечаете на вопросы о регулярных лекарствах, аллергиях и перенесённых операциях.',
    lines: [
      { who: 'arzt', de: 'Nehmen Sie regelmäßig Medikamente?', ru: 'Вы регулярно принимаете лекарства?' },
      { who: 'ich', choices: [
        { de: 'Ja, ich nehme morgens eine Tablette gegen Bluthochdruck.', ru: 'Да, по утрам принимаю таблетку от давления.', ok: true },
        { de: 'Ich hatte vor drei Tagen Bauchschmerzen.', ru: 'Три дня назад у меня болел живот.', ok: false, why: 'Спросили про регулярный приём лекарств.' },
      ] },
      { who: 'arzt', de: 'Haben Sie Allergien oder Nebenwirkungen bemerkt?', ru: 'Есть ли аллергии или вы замечали побочные эффекты?' },
      { who: 'ich', choices: [
        { de: 'Nein, ich bin nicht schwanger.', ru: 'Нет, я не беременна.', ok: false, why: 'Не ответ на вопрос об аллергиях.' },
        { de: 'Ja, ich bin gegen Penicillin allergisch. Sonst vertrage ich alles gut.', ru: 'Да, у меня аллергия на пенициллин. Остальное переношу хорошо.', ok: true },
      ] },
      { who: 'arzt', de: 'Wurden Sie schon einmal operiert?', ru: 'Вас уже оперировали?' },
      { who: 'ich', choices: [
        { de: 'Ja, 2019 wurde ich an der Blase operiert.', ru: 'Да, в 2019 году мне оперировали мочевой пузырь.', ok: true },
        { de: 'Ich rauche nicht und trinke keinen Alkohol.', ru: 'Я не курю и не пью алкоголь.', ok: false, why: 'Полезная информация, но не ответ на вопрос об операциях.' },
      ] },
      { who: 'arzt', de: 'Vielen Dank, das notiere ich in der Anamnese.', ru: 'Спасибо, я занесу это в анамнез.' },
      { who: 'ich', choices: [
        { de: 'Die Rechnung, bitte.', ru: 'Счёт, пожалуйста.', ok: false, why: 'Неуместно в середине сбора анамнеза.' },
        { de: 'Bitte sagen Sie Bescheid, wenn ich etwas vergessen habe.', ru: 'Пожалуйста, скажите, если я что-то забыл(а).', ok: true },
      ] },
    ],
  },
  {
    id: 'd06', level: 'A1', track: 'klinik',
    role: 'Вы — врач',
    title: 'Осмотр: команды врача',
    situation: 'Вы врач и осматриваете пациента. Он не говорит по-немецки хорошо — ваши команды должны быть короткими и ясными.',
    lines: [
      { who: 'patient', de: 'Guten Tag, mir ist seit gestern schlecht und ich habe Husten.', ru: 'Добрый день, мне со вчерашнего дня нехорошо, и я кашляю.' },
      { who: 'ich', choices: [
        { de: 'Guten Tag. Darf ich Sie kurz untersuchen?', ru: 'Добрый день. Можно я вас коротко осмотрю?', ok: true, why: 'Вежливо получите согласие и обозначьте осмотр простой фразой.' },
        { de: 'Wo ist der Notarzt?', ru: 'Где врач скорой?', ok: false, why: 'Пациент ждёт от вас осмотра, а не вопроса о скорой.' },
        { de: 'Bitte kommen Sie morgen wieder.', ru: 'Пожалуйста, приходите завтра снова.', ok: false, why: 'Сначала нужно осмотреть пациента с жалобами.' },
      ] },
      { who: 'patient', de: 'Ja, natürlich.', ru: 'Да, конечно.' },
      { who: 'ich', choices: [
        { de: 'Haben Sie heute gut geschlafen?', ru: 'Вы сегодня хорошо спали?', ok: false, why: 'Вы уже получили согласие — переходите к осмотру.' },
        { de: 'Nehmen Sie drei Tabletten auf einmal.', ru: 'Примите три таблетки сразу.', ok: false, why: 'Нельзя назначать лечение без осмотра.' },
        { de: 'Bitte atmen Sie tief durch und husten Sie einmal.', ru: 'Пожалуйста, глубоко вдохните и один раз кашляните.', ok: true, why: 'Чёткая и понятная команда для аускультации лёгких.' },
      ] },
      { who: 'patient', de: 'So, ist das richtig?', ru: 'Вот так, правильно?' },
      { who: 'ich', choices: [
        { de: 'Sehr gut. Jetzt messe ich Ihren Blutdruck — bitte halten Sie den Arm still.', ru: 'Очень хорошо. Сейчас измерю давление — пожалуйста, держите руку неподвижно.', ok: true, why: 'Похвалите пациента и заранее предупредите о следующем действии.' },
        { de: 'Bitte stehen Sie sofort auf und gehen Sie nach Hause.', ru: 'Пожалуйста, сразу встаньте и идите домой.', ok: false, why: 'Осмотр ещё не завершён и давление не измерено.' },
      ] },
      { who: 'patient', de: 'Ist der Blutdruck zu hoch?', ru: 'Давление слишком высокое?' },
      { who: 'ich', choices: [
        { de: 'Keine Ahnung, ich messe nie den Blutdruck.', ru: 'Понятия не имею, я никогда не измеряю давление.', ok: false, why: 'Врач должен объяснить результат и план контроля.' },
        { de: 'Der Wert ist leicht erhöht. Bitte ruhen Sie sich kurz aus, wir kontrollieren ihn später noch einmal.', ru: 'Показатель слегка повышен. Пожалуйста, немного отдохните, мы проверим его ещё раз позже.', ok: true, why: 'Спокойно назовите результат и объясните дальнейший шаг.' },
      ] },
    ],
  },
  {
    id: 'd07', level: 'A2', track: 'klinik',
    role: 'Вы — врач',
    title: 'Назначение: объясняем схему приёма',
    situation: 'Вы выписываете антибиотик и объясняете пациенту, как его принимать.',
    lines: [
      { who: 'patient', de: 'Was muss ich mit dem Rezept machen?', ru: 'Что мне делать с рецептом?' },
      { who: 'ich', choices: [
        { de: 'Sie können das Medikament in jeder Apotheke abholen.', ru: 'Вы можете получить препарат в любой аптеке.', ok: true },
        { de: 'Sie müssen sofort zur Notaufnahme.', ru: 'Вам нужно немедленно в приёмное отделение.', ok: false, why: 'Речь о получении лекарства по рецепту.' },
      ] },
      { who: 'patient', de: 'Und wie oft soll ich die Tabletten einnehmen?', ru: 'И как часто принимать таблетки?' },
      { who: 'ich', choices: [
        { de: 'Drei Tabletten auf einmal vor dem Schlafen.', ru: 'Три таблетки сразу перед сном.', ok: false, why: 'Опасная дозировка и неверный режим.' },
        { de: 'Eine Tablette zweimal täglich, morgens und abends, nach dem Essen.', ru: 'По одной таблетке два раза в день, утром и вечером, после еды.', ok: true },
      ] },
      { who: 'patient', de: 'Was ist, wenn ich Nebenwirkungen bekomme?', ru: 'Что, если появятся побочные эффекты?' },
      { who: 'ich', choices: [
        { de: 'Bitte melden Sie sich sofort bei uns, dann passen wir die Therapie an.', ru: 'Пожалуйста, сразу сообщите нам — мы скорректируем лечение.', ok: true },
        { de: 'Dann nehmen Sie einfach mehr Wasser.', ru: 'Тогда просто выпейте больше воды.', ok: false, why: 'При побочных эффектах нужно сразу связаться с врачом.' },
      ] },
      { who: 'patient', de: 'Muss ich zur Kontrolle kommen?', ru: 'Нужно ли прийти на контроль?' },
      { who: 'ich', choices: [
        { de: 'Nein, Sie brauchen nie wieder einen Arzt.', ru: 'Нет, вам больше никогда не нужен врач.', ok: false, why: 'Неверно и непрофессионально.' },
        { de: 'Ja, bitte kommen Sie in sieben Tagen zur Kontrolle.', ru: 'Да, пожалуйста, придите на контроль через семь дней.', ok: true },
      ] },
    ],
  },
  {
    id: 'd08', level: 'A2', track: 'klinik',
    role: 'Вы — врач',
    title: 'Передача смены: сообщаем о пациенте',
    situation: 'Вы передаёте смену коллеге. Кратко и по фактам: кто, диагноз, что сделано, что ждёт.',
    lines: [
      { who: 'kollege', de: 'Ich übernehme die Übergabe. Wie ist die Situation auf Zimmer 12, Bett 2?', ru: 'Я принимаю смену. Какая обстановка в палате 12, койка 2?' },
      { who: 'ich', choices: [
        { de: 'Frau Meyer, 64 Jahre, Aufnahme wegen Brustschmerzen. Verdacht auf Angina pectoris.', ru: 'Госпожа Майер, 64 года, госпитализация из-за боли в груди. Подозрение на стенокардию.', ok: true },
        { de: 'Die Heizung im Zimmer ist kaputt.', ru: 'В палате сломано отопление.', ok: false, why: 'Передача смены начинается с пациента и его состояния.' },
      ] },
      { who: 'kollege', de: 'Welche Befunde liegen vor?', ru: 'Какие результаты есть?' },
      { who: 'ich', choices: [
        { de: 'Sie hat keine Allergien und ist ledig.', ru: 'У неё нет аллергий, она не замужем.', ok: false, why: 'Спросили про результаты обследований.' },
        { de: 'EKG unauffällig, Troponin noch ausstehend, Blutdruck 145/90.', ru: 'ЭКГ без отклонений, тропонин ещё ожидается, давление 145/90.', ok: true },
      ] },
      { who: 'kollege', de: 'Und was ist für die Nacht angeordnet?', ru: 'Что назначено на ночь?' },
      { who: 'ich', choices: [
        { de: 'Bettruhe, Blutdruck alle zwei Stunden kontrollieren, bei Verschlechterung sofort rufen.', ru: 'Постельный режим, давление каждые два часа, при ухудшении сразу звать.', ok: true },
        { de: 'Sie kann morgen früh nach Hause gehen.', ru: 'Завтра утром она может пойти домой.', ok: false, why: 'Анализы ещё не готовы.' },
      ] },
      { who: 'kollege', de: 'Alles klar, danke für die Übergabe.', ru: 'Всё понятно, спасибо за передачу смены.' },
      { who: 'ich', choices: [
        { de: 'Das ist nicht mein Problem.', ru: 'Это не моя проблема.', ok: false, why: 'Профессиональная передача смены включает доступность для уточнений.' },
        { de: 'Gern. Bei Fragen bin ich noch kurz erreichbar.', ru: 'Пожалуйста. Если будут вопросы, я ещё на связи.', ok: true },
      ] },
    ],
  },
  {
    id: 'd09', level: 'A2', track: 'klinik',
    role: 'Вы — врач',
    title: 'Неотложная помощь: первые минуты',
    situation: 'В отделении пациент внезапно теряет сознание. Вы координируете действия.',
    lines: [
      { who: 'pflege', de: 'Der Patient ist plötzlich bewusstlos!', ru: 'Пациент внезапно потерял сознание!' },
      { who: 'ich', choices: [
        { de: 'Puls und Atmung prüfen, Notruf auf der Station auslösen!', ru: 'Проверить пульс и дыхание, вызвать тревогу по отделению!', ok: true },
        { de: 'Bitte warten wir zehn Minuten ab.', ru: 'Подождём десять минут.', ok: false, why: 'При потере сознания счёт идёт на секунды.' },
      ] },
      { who: 'pflege', de: 'Kein Puls tastbar, keine normale Atmung.', ru: 'Пульс не прощупывается, нормального дыхания нет.' },
      { who: 'ich', choices: [
        { de: 'Ich verschreibe ihm erst einmal Tabletten.', ru: 'Сначала назначу ему таблетки.', ok: false, why: 'При остановке кровообращения нужна реанимация.' },
        { de: 'Sofort mit der Reanimation beginnen und den Defibrillator holen!', ru: 'Немедленно начать реанимацию и принести дефибриллятор!', ok: true },
      ] },
      { who: 'pflege', de: 'Der Notarzt ist unterwegs. Was noch?', ru: 'Врач скорой в пути. Что ещё?' },
      { who: 'ich', choices: [
        { de: 'Sauerstoff anschließen, Vitalparameter dokumentieren und Angehörige benachrichtigen.', ru: 'Подключить кислород, зафиксировать показатели и уведомить родственников.', ok: true },
        { de: 'Den Patienten allein auf dem Flur lagern.', ru: 'Оставить пациента одного в коридоре.', ok: false, why: 'Пациент нуждается в непрерывном наблюдении.' },
      ] },
    ],
  },
  {
    id: 'd10', level: 'A2', track: 'klinik',
    role: 'Вы — врач',
    title: 'Выписка из стационара',
    situation: 'Пациент выздоравливает. Вы объясняете выписку, рекомендации и контроль.',
    lines: [
      { who: 'patient', de: 'Wann kann ich nach Hause gehen?', ru: 'Когда я смогу пойти домой?' },
      { who: 'ich', choices: [
        { de: 'Sie bleiben noch drei Wochen zur Beobachtung.', ru: 'Вы останетесь ещё на три недели под наблюдением.', ok: false, why: 'Противоречит ситуации: пациент выздоравливает.' },
        { de: 'Heute Nachmittag. Der Entlassbrief ist schon vorbereitet.', ru: 'Сегодня после обеда. Выписной эпикриз уже готов.', ok: true },
      ] },
      { who: 'patient', de: 'Muss ich die Medikamente weiternehmen?', ru: 'Нужно ли продолжать принимать лекарства?' },
      { who: 'ich', choices: [
        { de: 'Ja, die Medikation fortsetzen, bis zum Kontrolltermin beim Hausarzt.', ru: 'Да, продолжить приём до контрольного визита к терапевту.', ok: true },
        { de: 'Nein, sofort alle Tabletten absetzen.', ru: 'Нет, сразу отменить все таблетки.', ok: false, why: 'Самовольная отмена может быть опасна.' },
      ] },
      { who: 'patient', de: 'Wann soll ich zur Kontrolle kommen?', ru: 'Когда прийти на контроль?' },
      { who: 'ich', choices: [
        { de: 'Nie wieder, Sie sind jetzt völlig gesund.', ru: 'Никогда, вы теперь полностью здоровы.', ok: false, why: 'После стационара нужен контроль.' },
        { de: 'In sieben Tagen beim Hausarzt. Bei Verschlechterung sofort melden.', ru: 'Через семь дней к терапевту. При ухудшении — сразу сообщить.', ok: true },
      ] },
      { who: 'patient', de: 'Vielen Dank für alles!', ru: 'Большое спасибо за всё!' },
      { who: 'ich', choices: [
        { de: 'Gern geschehen. Gute Besserung und alles Gute!', ru: 'Пожалуйста. Выздоравливайте и всего хорошего!', ok: true },
        { de: 'Bis morgen auf der Station.', ru: 'До завтра в отделении.', ok: false, why: 'Пациента выписывают.' },
      ] },
    ],
  },
];

export const DIALOGUE_BY_ID = Object.fromEntries(DIALOGUES.map((d) => [d.id, d]));
