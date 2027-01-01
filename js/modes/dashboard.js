import { allEntries, TOPICS, TRACKS } from '../data/index.js';
import { getState, getStreak, getTodayRounds, listActiveSessions, clearActiveSession } from '../store.js';
import { summarize, isAnchored, isNewCard } from '../srs.js';
import { LESSONS } from '../data/lessons.js';
import { DIALOGUES } from '../data/dialogues.js';
import { esc, progressBar } from '../ui/common.js';
import { icon, ringSVG } from '../ui/icons.js';
import { modeTitle } from '../ui/error-screen.js';
import { NAV, DEFAULT_QUICK } from '../ui/nav-model.js';

const TIPS = [
  'Учите существительное всегда с артиклем: не «Arzt», а «der Arzt».',
  '«Halb acht» — это 7:30, а не 8:30. Немцы считают половину «до» следующего часа.',
  '«Ich verstehe nicht» + «Langsamer bitte» — две фразы, которые спасают любой разговор.',
  'Три короткие сессии по 5 минут эффективнее одного часа раз в неделю.',
  'Произносите вслух даже одиночные слова: язык сначала живёт во рту и на слух.',
  'Ошибки — не провал: очередь «Мои ошибки» существует, чтобы закрыть именно ваши слабые места.',
  'Слово считается закреплённым, когда интервал повторения достиг 21 дня.',
];

/** Подпись прогресса незавершённой тренировки по полям её сессии. */
function sessionProgressLabel(s) {
  const len = (arr) => (Array.isArray(arr) ? arr.length : 0);
  if (s.kind === 'drill') {
    const n = len(s.questions);
    return n ? `Задание ${Math.min((s.idx || 0) + 1, n)} из ${n}` : '';
  }
  if (s.kind === 'cards') {
    const n = len(s.queue);
    return n ? `Карточка ${Math.min((s.i || 0) + 1, n)} из ${n}` : '';
  }
  if (s.kind === 'shadow') {
    const n = len(s.items);
    return n ? `Фраза ${Math.min((s.i || 0) + 1, n)} из ${n}` : '';
  }
  if (s.kind === 'dialogue') {
    const n = s.total || len(s.stream);
    return n ? `Реплика ${Math.min((s.step || 0) + 1, n)} из ${n}` : '';
  }
  if (s.kind === 'reading') {
    const n = s.total || 0;
    return n ? `Вопрос ${Math.min((s.qi || 0) + 1, n)} из ${n}` : '';
  }
  return '';
}

function sessionUpdatedLabel(ts) {
  if (!ts) return '';
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((dayStart(new Date()) - dayStart(new Date(ts))) / 86400000);
  if (diff <= 0) return 'сегодня';
  if (diff === 1) return 'вчера';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(ts));
}

export function renderDashboard(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  const st = getState();
  const entries = allEntries(st.custom);
  const s = summarize(st.srs, entries);
  const acc = st.stats.totalAnswers ? Math.round((st.stats.totalCorrect / st.stats.totalAnswers) * 100) : 0;
  const anchoredPct = entries.length ? (s.anchored / entries.length) * 100 : 0;
  const nextLesson = LESSONS.find((l) => !st.doneLessons.includes(l.id)) || LESSONS[0];
  const nextDialogue = DIALOGUES.find((d) => !st.doneDialogues.includes(d.id)) || DIALOGUES[0];
  const mistakeIds = Object.keys(st.mistakes);
  const tip = TIPS[new Date().getDate() % TIPS.length];
  const sessions = listActiveSessions();
  const shownSessions = sessions.slice(0, 5);
  const dailyGoal = st.settings.dailyGoal || 0;
  const todayRounds = getTodayRounds();

  // Панель быстрого доступа настраивается в Настройках (quickAccess);
  // неизвестные id отсекаются, пустой список откатывается к умолчанию.
  const NAV_META = new Map(NAV.flatMap((g) => g.items).map(([id, ico, label]) => [id, { ico, label }]));
  const savedQuick = (Array.isArray(st.settings.quickAccess) ? st.settings.quickAccess : []).filter((id) => NAV_META.has(id));
  const quickList = savedQuick.length ? savedQuick : DEFAULT_QUICK;
  const quickSub = (id) => {
    switch (id) {
      case 'cards': return `${s.due} готовы сейчас`;
      case 'quiz': return 'выбор, артикль, мн.ч.';
      case 'shadow': return 'произношение вслух';
      case 'dialogues': return `${st.doneDialogues.length} / ${DIALOGUES.length} пройдено`;
      case 'lessons': return 'путь A0–A2 по шагам';
      case 'reading': return 'тексты с подсветкой слов';
      case 'dictionary': return 'все слова с переводами';
      case 'mistakes': return mistakeIds.length ? `${mistakeIds.length} к повторению` : 'очередь пуста';
      case 'typing': return 'ввод по-немецки';
      case 'sentences': return 'порядок слов в фразе';
      case 'tenses': return 'sein, haben, Perfekt…';
      case 'dictation': return 'слушай и записывай';
      case 'article': return 'der / die / das';
      case 'plural': return 'die + окончание';
      case 'numbers': return 'числа, даты, время';
      case 'grammar': return 'правила и падежи';
      case 'sprint': return '60 секунд на скорость';
      case 'home': return 'обзор и статистика';
      case 'settings': return 'панели и озвучка';
      default: return '';
    }
  };

  // Определяем текущий уровень для индикатора A0 / A1 / A2 / KLINIK
  const doneSet = new Set(st.doneLessons);
  const levelDone = (lv) => {
    const list = LESSONS.filter((l) => l.level === lv);
    return list.length > 0 && list.every((l) => doneSet.has(l.id));
  };
  const hasKlinik = st.doneDialogues.some((id) => DIALOGUES.find((d) => d.id === id)?.track === 'klinik')
    || entries.some((e) => e.track === 'klinik' && !isNewCard(st.srs[e.id]));
  let activeLevel = 'A0';
  if (levelDone('A0')) activeLevel = 'A1';
  if (levelDone('A0') && levelDone('A1')) activeLevel = 'A2';

  const byTopic = {};
  for (const e of entries) {
    const t = byTopic[e.topic] || (byTopic[e.topic] = { total: 0, started: 0, anchored: 0, mistakes: 0 });
    t.total++;
    const cs = st.srs[e.id];
    if (!isNewCard(cs)) t.started++;
    if (isAnchored(cs)) t.anchored++;
    if (st.mistakes[e.id]) t.mistakes++;
  }
  const startedTopics = Object.entries(byTopic)
    .filter(([, v]) => v.started > 0 || v.mistakes > 0)
    .sort((a, b) => {
      const scoreA = (a[1].anchored / a[1].total) - a[1].mistakes * 0.1;
      const scoreB = (b[1].anchored / b[1].total) - b[1].mistakes * 0.1;
      return scoreA - scoreB;
    })
    .slice(0, 4);
  // Ключи должны существовать в TOPICS: раньше здесь стояли a0_core,
  // klinik_staff и klinik_symptoms, которых нет, и новичок видел одну плитку.
  const starterTopics = ['basis', 'klinik_personen', 'klinik_symptome', 'klinik_anamnese']
    .filter((k) => byTopic[k])
    .map((k) => [k, byTopic[k]]);
  const topicRows = startedTopics.length ? startedTopics : starterTopics;
  const topicHeading = startedTopics.length ? 'Темы, которые стоит укрепить' : 'С чего начать (ключевые темы)';

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { label: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getDay()], ...(st.stats.days[key] || { answers: 0, correct: 0 }) };
  });
  const maxDay = Math.max(1, ...last7.map((d) => d.answers));

  const dateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date());
  const stripHTML = ['A0', 'A1', 'A2', 'KLINIK'].map((tag) => {
    const isOn = tag === activeLevel || (tag === 'KLINIK' && hasKlinik);
    return `<span class="${isOn ? 'on' : ''}">${tag}</span>`;
  }).join('');

  root.innerHTML = `<div class="section">
    <div class="hero">
      <div>
        <div class="hero-kicker"><span class="rule"></span><span class="eyebrow">Лист дня · ${esc(dateLabel)}</span></div>
        <h1>Deutsch Klinik</h1>
        <p class="lead">Бытовой и медицинский немецкий с самого нуля. Занимайтесь в любом порядке — жёсткого плана нет.</p>
        <div class="level-strip" aria-label="Уровни и треки">${stripHTML}</div>
        <div class="hero-actions">
          <button class="btn primary" data-go="cards">${icon('cards')} Повторить · ${s.due}</button>
          <button class="btn ghost" id="nextLessonBtn">${icon('arrowRight')} Следующий урок</button>
        </div>
      </div>
      <div class="hero-aside">
        ${ringSVG(anchoredPct, 112, 9)}
        <div class="hero-note">${s.anchored} из ${entries.length} слов закреплено</div>
      </div>
    </div>

    <div class="grid cols4" style="margin-bottom:18px">
      <div class="card metric accent"><div class="row between"><div class="stat-num">${s.due}</div><span class="metric-ico">${icon('clock')}</span></div><div class="stat-label">повторить</div></div>
      <div class="card metric ok"><div class="row between"><div class="stat-num">${s.anchored}</div><span class="metric-ico">${icon('checkCircle')}</span></div><div class="stat-label">закреплено</div></div>
      <div class="card metric"><div class="row between"><div class="stat-num">${esc(getStreak(st.stats))}</div><span class="metric-ico">${icon('flame')}</span></div><div class="stat-label">дней подряд</div></div>
      <div class="card metric"><div class="row between"><div class="stat-num">${esc(acc)}%</div><span class="metric-ico">${icon('target')}</span></div><div class="stat-label">точность</div></div>
    </div>

    ${dailyGoal ? `<div class="card" style="margin-bottom:18px">
      <div class="row between"><h3 class="card__title" style="margin:0">${icon('target')} Цель дня</h3><span class="pill ${todayRounds >= dailyGoal ? 'ok' : ''}">${todayRounds} из ${dailyGoal}</span></div>
      <div style="margin-top:12px">${progressBar(Math.min(100, (todayRounds / dailyGoal) * 100))}</div>
      <p class="small muted" style="margin-top:8px">${todayRounds >= dailyGoal ? 'Дневная цель выполнена ✓ Можно остановиться — регулярность важнее объёма.' : `Осталось завершить раундов: ${dailyGoal - todayRounds}`}</p>
    </div>` : ''}

    ${shownSessions.length ? `<div class="card" style="margin-bottom:18px">
      <h3 class="card__title">${icon('repeat')} Продолжить занятие</h3>
      <div style="display:grid;gap:10px;margin-top:12px">
        ${shownSessions.map((s) => {
          const meta = [sessionProgressLabel(s), sessionUpdatedLabel(s.updatedAt)].filter(Boolean).join(' · ');
          return `<div class="list-row">
            <span class="pill">${esc(modeTitle(s.mode))}</span>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700">${esc(s.title || modeTitle(s.mode))}</div>
              ${meta ? `<div class="small muted">${esc(meta)}</div>` : ''}
            </div>
            <button class="btn primary sm" data-resume="${esc(s.key)}">${icon('play')} Продолжить</button>
            <button class="btn sm ghost" data-drop="${esc(s.key)}" aria-label="Убрать тренировку из списка" title="Убрать из списка">${icon('xCircle')}</button>
          </div>`;
        }).join('')}
      </div>
      ${sessions.length > shownSessions.length ? `<p class="small muted" style="margin-top:10px">Показаны 5 последних; ещё ${sessions.length - shownSessions.length} можно продолжить из их разделов.</p>` : ''}
    </div>` : ''}

    <div class="tip-note" style="margin-bottom:26px">
      <span class="tip-mark">${icon('lightbulb')}</span>
      <div><div class="eyebrow" style="margin-bottom:4px">Совет дня</div><p>${esc(tip)}</p></div>
    </div>

    <div class="row between" style="align-items:center"><h2 style="margin:0">Быстрый старт</h2><button class="btn sm ghost" data-go="settings">Настроить панели</button></div>
    <div class="grid cols4" style="margin-bottom:22px">
      ${quickList.map((id) => { const m = NAV_META.get(id); return `<button class="card clickable mode-tile" data-go="${id}"><span class="ico">${icon(m.ico)}</span><strong>${esc(m.label)}</strong><span>${esc(quickSub(id))}</span></button>`; }).join('')}
    </div>

    <div class="grid cols2" style="margin-bottom:22px">
      <div class="card">
        <div class="row between"><h3 class="card__title" style="margin:0">${icon('map')} Следующий урок пути</h3><span class="pill accent">${nextLesson.level}</span></div>
        <p style="margin:10px 0 4px;font-weight:700">${esc(nextLesson.title)}</p>
        <p class="small muted" style="margin:0 0 14px">${esc(nextLesson.intro.slice(0, 130))}…</p>
        <button class="btn primary sm" id="nextLessonBtn2">Открыть урок ${icon('arrowRight')}</button>
      </div>
      <div class="card">
        <div class="row between"><h3 class="card__title" style="margin:0">${icon('chat')} Следующий диалог</h3><span class="pill">${nextDialogue.level}</span></div>
        <p style="margin:10px 0 4px;font-weight:700">${esc(nextDialogue.title)}</p>
        <p class="small muted" style="margin:0 0 14px">${esc(nextDialogue.situation)}</p>
        <button class="btn sm" id="nextDlgBtn">Начать сценарий ${icon('arrowRight')}</button>
      </div>
    </div>

    <div class="grid cols2">
      <div class="card">
        <h3 class="card__title">${icon('chart')} Прогресс по дорожкам</h3>
        ${Object.entries(TRACKS).map(([key, label]) => {
          const items = entries.filter((e) => e.track === key);
          const anch = items.filter((e) => isAnchored(st.srs[e.id])).length;
          const pct = items.length ? (anch / items.length) * 100 : 0;
          return `<div style="margin-top:13px"><div class="row between small"><span>${esc(label)}</span><span class="pill">${anch} / ${items.length} · ${Math.round(pct)}%</span></div>${progressBar(pct)}</div>`;
        }).join('')}
        <p class="tiny muted" style="margin-top:12px">Слово закреплено, когда интервал повторения ≥ 21 дня.</p>
      </div>
      <div class="card">
        <h3 class="card__title">${icon('calendar')} Активность за 7 дней</h3>
        <div class="activity-chart" role="img" aria-label="Активность за последние семь дней">
          ${last7.map((d) => `<div class="activity-col">
            <div class="activity-bar${d.answers ? ' on' : ''}" style="--bar:${Math.max(4, Math.round((d.answers / maxDay) * 62))}px" title="${d.answers} ответов"></div>
            <div class="tiny muted activity-day">${d.label}</div>
          </div>`).join('')}
        </div>
        <div class="row small" style="margin-top:12px">
          <span class="pill ${mistakeIds.length ? 'warn' : 'ok'}">${icon('bandage')} Ошибок: ${mistakeIds.length}</span>
          <span class="pill">${icon('zap')} Рекорд спринта: ${st.stats.sprintBest || 0}</span>
        </div>
      </div>
    </div>

    ${topicRows.length ? `<div class="card" style="margin-top:18px">
      <h3 class="card__title">${icon('sparkles')} ${esc(topicHeading)}</h3>
      <div class="row" style="margin-top:10px">${topicRows.map(([k, v]) => {
        const badge = startedTopics.length
          ? `${Math.round((v.anchored / v.total) * 100)}%${v.mistakes ? ` · ✕${v.mistakes}` : ''}`
          : `${v.total} слов`;
        return `<button class="btn sm" data-topic="${esc(k)}">${esc(TOPICS[k]?.label || k)} · ${badge}</button>`;
      }).join('')}</div>
    </div>` : ''}
  </div>`;

  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => ctx.go(b.dataset.go)));
  const openNextLesson = () => {
    ctx.pendingTileId = nextLesson.id;
    ctx.go('lessons');
  };
  root.querySelector('#nextLessonBtn').addEventListener('click', openNextLesson);
  root.querySelector('#nextLessonBtn2').addEventListener('click', openNextLesson);
  root.querySelector('#nextDlgBtn').addEventListener('click', () => {
    ctx.pendingTileId = nextDialogue.id;
    ctx.go('dialogues');
  });
  root.querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => {
    if (ctx.setFilter) ctx.setFilter({ track: 'all', level: 'all', topic: b.dataset.topic, query: '' }, 'quiz');
    else ctx.filter = { track: 'all', level: 'all', topic: b.dataset.topic, query: '' };
    ctx.go('quiz');
  }));
  const sessionByKey = new Map(sessions.map((s) => [s.key, s]));
  root.querySelectorAll('[data-resume]').forEach((b) => b.addEventListener('click', () => {
    const s = sessionByKey.get(b.dataset.resume);
    if (!s?.mode) return;
    // Диалог и чтение открываем сразу по глубокой ссылке на сущность;
    // тренировки — через #режим/resume: лаунчер сам продолжит раунд.
    if ((s.kind === 'dialogue' || s.kind === 'reading') && s.entityId) ctx.go(s.mode, s.entityId);
    else ctx.go(s.mode, 'resume');
  }));
  root.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => {
    clearActiveSession(b.dataset.drop);
    ctx.rerender();
  }));
}
