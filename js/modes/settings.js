import { getSettings, setSetting, exportData, importData, resetAll, getState, getStreak, getLastSaveError, hasProgress } from '../store.js';
import { icon } from '../ui/icons.js';
import { allVoicesForUI, ttsAvailable, germanVoices, getTTSStatus, stopSpeaking } from '../audio.js';
import { esc } from '../ui/common.js';
import { refreshSelectEl } from '../ui/select.js';
import { NAV, NAV_IDS, DEFAULT_BOTTOM, DEFAULT_QUICK } from '../ui/nav-model.js';

export function renderSettings(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  const s = getSettings();
  const voices = allVoicesForUI();
  const st = getState();
  const streak = getStreak(st.stats);
  const saveErr = getLastSaveError();
  const savedBottom = (Array.isArray(s.bottomNav) ? s.bottomNav : []).filter((id) => NAV_IDS.has(id));
  const bottomCurrent = savedBottom.length >= 3 ? savedBottom : DEFAULT_BOTTOM;
  const savedQuick = (Array.isArray(s.quickAccess) ? s.quickAccess : []).filter((id) => NAV_IDS.has(id));
  const quickCurrent = savedQuick.length ? savedQuick : DEFAULT_QUICK;

  const currentEngine = () => getSettings().ttsEngine || 'auto';
  const voiceNoticeHTML = () => {
    const status = getTTSStatus();
    if (status.state === 'error' && status.message) {
      return `<div class="tip">${esc(status.message)}</div>`;
    }
    if (!ttsAvailable(currentEngine())) {
      return '<div class="tip">В этом браузере нет доступного канала озвучки. Откройте сайт в Chrome, Edge или Safari.</div>';
    }
    if (!germanVoices().length) {
      return currentEngine() === 'system'
        ? '<div class="tip">Системный немецкий голос не найден. Выберите «Авто» или «Интернет-MP3», либо установите German (Germany / de-DE) в настройках синтеза речи ОС.</div>'
        : '<div class="tip">Системный немецкий голос не найден. На Android «Авто» использует интернет-MP3; для офлайн-занятий установите German (Germany / de-DE) в настройках синтеза речи ОС.</div>';
    }
    return '';
  };
  const engineStatusHTML = () => {
    const status = getTTSStatus();
    const engine = status.engine === 'system' ? 'системный голос' : status.engine === 'online' ? 'интернет-MP3' : '';
    if (status.state === 'waiting') return status.message;
    if (status.state === 'error') return status.message || 'Озвучка не запустилась';
    if (status.state === 'loading') return `Сейчас: ${engine || 'подготовка озвучки'}…`;
    if (status.state === 'playing') return `Сейчас играет: ${engine}`;
    if (status.state === 'ready') return `Последний канал: ${engine || 'озвучка'}`;
    return 'Авто: сначала системный голос, при сбое — интернет-MP3. Интернет-MP3 нужен для работы без системного TTS.';
  };

  root.innerHTML = `<div class="section" style="max-width:720px">
    <h1 class="page-head__title">${icon('settings', 'head-ico')}<span>Настройки</span></h1>
    <p class="lead">Всё хранится только в этом браузере. Регулярно делайте экспорт JSON — это ваша единственная копия прогресса.</p>
    ${saveErr ? `<div class="tip" style="margin-bottom:16px">Не удалось сохранить данные в браузере (${esc(saveErr)}). Возможно, хранилище заполнено или отключено — сделайте экспорт JSON.</div>` : ''}

    <div class="card" style="margin-bottom:16px">
      <h2 class="card__title">${icon('volume')} Произношение и речь</h2>
      <div id="voiceNotice">${voiceNoticeHTML()}</div>
      <div class="field" style="margin-top:12px">
        <label class="small muted" for="ttsEngine">Источник озвучки</label>
        <select id="ttsEngine" style="width:100%;margin-top:4px">
          <option value="auto"${currentEngine() === 'auto' ? ' selected' : ''}>Авто: системный голос + интернет-MP3</option>
          <option value="system"${currentEngine() === 'system' ? ' selected' : ''}>Только системный голос</option>
          <option value="online"${currentEngine() === 'online' ? ' selected' : ''}>Только интернет-MP3</option>
        </select>
        <div class="tiny muted" style="margin-top:6px">Интернет-MP3 работает и там, где на Android нет немецкого системного голоса. При нём фраза отправляется на внешний Google TTS; для офлайн-режима и приватности нужен установленный de-DE.</div>
        <div id="ttsEngineStatus" class="tiny muted" role="status" aria-live="polite" style="margin-top:6px">${esc(engineStatusHTML())}</div>
      </div>
      <div class="grid cols2" style="margin-top:12px">
        <div class="field"><label class="small muted" for="voiceSel">Системный голос (de-DE)</label>
          <select id="voiceSel" style="width:100%;margin-top:4px">
            <option value="">Авто (первый немецкий)</option>
            ${voices.map((v) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === s.voiceURI ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="small muted" for="rateRange">Скорость речи: <span id="rateVal">${esc(Number(s.rate).toFixed(2).replace('.', ','))}×</span></label>
          <input id="rateRange" type="range" min="0.55" max="1.25" step="0.05" value="${esc(s.rate)}" style="width:100%;margin-top:12px">
        </div>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn" id="testVoice">Проверить звук: „Guten Tag, ich bin Arzt“</button>
        <label class="small muted" for="autoSpeak"><input type="checkbox" id="autoSpeak" ${s.autoSpeak ? 'checked' : ''}> автозвук в упражнениях</label>
        <label class="small muted" for="beepToggle"><input type="checkbox" id="beepToggle" ${s.beep !== false ? 'checked' : ''}> звуковой сигнал при ответах</label>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2 class="card__title">${icon('target')} Сессии</h2>
      <div class="grid cols2">
        <div class="field"><label class="small muted" for="newPerSession">Новых карточек за сессию</label>
          <input id="newPerSession" type="number" min="1" max="60" value="${esc(s.newPerSession)}" style="width:100%;margin-top:4px">
          <div class="tiny muted">Сколько новых слов добавлять в один подход</div>
        </div>
        <div class="field"><label class="small muted" for="reviewPerSession">Повторений за сессию</label>
          <input id="reviewPerSession" type="number" min="1" max="100" value="${esc(s.reviewPerSession)}" style="width:100%;margin-top:4px">
          <div class="tiny muted">Максимум карточек к повторению за один подход</div>
        </div>
      </div>
      <div class="field" style="margin-top:10px">
        <label class="small muted" for="showHints"><input type="checkbox" id="showHints" ${s.showHints ? 'checked' : ''}> показывать первую букву по кнопке при вводе</label>
      </div>
      <div class="field" style="margin-top:10px">
        <label class="small muted" for="dailyGoalSel">Дневная цель занятий</label>
        <select id="dailyGoalSel" style="width:100%;margin-top:4px">
          ${[0, 1, 2, 3, 5, 10].map((v) => `<option value="${v}"${Number(s.dailyGoal) === v ? ' selected' : ''}>${v ? `${v} ${v === 1 ? 'занятие' : v < 5 ? 'занятия' : 'занятий'} в день` : 'Выключена'}</option>`).join('')}
        </select>
        <div class="tiny muted">Сколько раундов упражнений завершать в день; выполненные засчитываются на обзоре</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="row between" style="align-items:center">
        <h2 class="card__title" style="margin:0">${icon('grid')} Панель разделов</h2>
        <span class="row" style="gap:8px;align-items:center"><span class="pill" id="bottomCount">выбрано: ${bottomCurrent.length}</span>
        <button class="btn sm ghost" id="toggleBottomPanel" type="button" aria-expanded="false">Настроить</button></span>
      </div>
      <div id="bottomPanelBody" hidden>
        <p class="small muted" style="margin-top:10px">Кнопки внизу экрана на телефоне: выберите от 3 до 7 разделов. Кнопка «Ещё» в конце открывает полное меню и не отключается.</p>
        <div class="bottom-pick" style="margin-top:12px">
          ${NAV.flatMap((g) => g.items).map(([id, ico, label]) => `<label class="bottom-pick__item"><input type="checkbox" data-bottom-id="${id}"${bottomCurrent.includes(id) ? ' checked' : ''}><span class="ico">${icon(ico)}</span><span>${esc(label)}</span></label>`).join('')}
        </div>
        <div class="row" style="margin-top:12px"><button class="btn sm ghost" id="resetBottomBtn">Вернуть панель по умолчанию</button></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="row between" style="align-items:center">
        <h2 class="card__title" style="margin:0">${icon('zap')} Быстрый доступ на главной</h2>
        <span class="row" style="gap:8px;align-items:center"><span class="pill" id="quickCount">выбрано: ${quickCurrent.length}</span>
        <button class="btn sm ghost" id="toggleQuickPanel" type="button" aria-expanded="false">Настроить</button></span>
      </div>
      <div id="quickPanelBody" hidden>
        <p class="small muted" style="margin-top:10px">Плитки «Быстрый старт» на главном экране: выберите от 1 до 12 разделов. Порядок плиток — как в полном меню ниже.</p>
        <div class="bottom-pick" style="margin-top:12px">
          ${NAV.flatMap((g) => g.items).map(([id, ico, label]) => `<label class="bottom-pick__item"><input type="checkbox" data-quick-id="${id}"${quickCurrent.includes(id) ? ' checked' : ''}><span class="ico">${icon(ico)}</span><span>${esc(label)}</span></label>`).join('')}
        </div>
        <div class="row" style="margin-top:12px"><button class="btn sm ghost" id="resetQuickBtn">Вернуть плитки по умолчанию</button></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2 class="card__title">${icon('download')} Данные и перенос</h2>
      <p class="small muted">Прогресс: ${esc(st.stats.totalAnswers)} ответов, ${esc(Object.keys(st.srs).length)} карточек в расписании, ${esc(st.custom.length)} своих слов, серия ${esc(streak)} дн.</p>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="exportBtn">${icon('download')} Экспорт прогресса (JSON)</button>
        <button class="btn" id="importBtn">${icon('upload')} Импорт JSON</button>
        <input type="file" id="importFile" accept=".json,application/json" hidden>
        <button class="btn danger" id="resetBtn">Сбросить весь прогресс</button>
      </div>
      <div class="tiny muted" style="margin-top:10px">Импорт на другом устройстве перенесёт интервалы, ошибки, свои карточки и статистику.</div>
    </div>

    <div class="card">
      <h2 class="card__title">${icon('info')} О приложении</h2>
      <p class="small muted">Deutsch Klinik — личный офлайн-тренажёр немецкого для врача уровня A0–A2: бытовой и клинический язык в одном месте, без аккаунта, без сервера и без рекламы. Работает как установленное приложение (PWA) на телефоне и в браузере на компьютере.</p>
      <p class="tiny muted">Озвучка использует системный голос или интернет-MP3; распознавание речи зависит от браузера и ОС. Учебный материал не заменяет официальную подготовку к экзаменам (FSP / Kenntnisprüfung).</p>
      <div class="row between" style="margin-top:14px">
        <span class="tiny muted">Сборка: <span class="mono" id="appVersion">${esc(document.querySelector('meta[name="app-version"]')?.content || 'dev')}</span></span>
        <button class="btn sm" id="checkUpdate">Проверить обновление</button>
      </div>
    </div>
  </div>`;

  root.querySelector('#ttsEngine').addEventListener('change', (e) => {
    stopSpeaking();
    setSetting('ttsEngine', e.target.value);
    refreshSelectEl(e.target);
    const notice = root.querySelector('#voiceNotice');
    if (notice) notice.innerHTML = voiceNoticeHTML();
    const status = root.querySelector('#ttsEngineStatus');
    if (status) status.textContent = engineStatusHTML();
  });
  root.querySelector('#voiceSel').addEventListener('change', (e) => {
    stopSpeaking();
    setSetting('voiceURI', e.target.value);
  });

  // На мобильных браузерах голоса подгружаются асинхронно — обновляем список
  // и статус без перерисовки всей страницы.
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const refreshVoiceUI = () => {
    const sel = root.querySelector('#voiceSel');
    const notice = root.querySelector('#voiceNotice');
    const status = root.querySelector('#ttsEngineStatus');
    if (notice) notice.innerHTML = voiceNoticeHTML();
    if (status) status.textContent = engineStatusHTML();
    if (!sel) return;
    const cur = getSettings().voiceURI;
    const fresh = allVoicesForUI();
    sel.innerHTML = `<option value="">Авто (первый немецкий)</option>`
      + fresh.map((v) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === cur ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    refreshSelectEl(sel);
  };
  const onTTSStatus = () => {
    const notice = root.querySelector('#voiceNotice');
    const status = root.querySelector('#ttsEngineStatus');
    if (notice) notice.innerHTML = voiceNoticeHTML();
    if (status) status.textContent = engineStatusHTML();
  };
  if (synth?.addEventListener) synth.addEventListener('voiceschanged', refreshVoiceUI);
  window.addEventListener('dk:tts-status', onTTSStatus);
  ctx.cleanup = () => {
    synth?.removeEventListener?.('voiceschanged', refreshVoiceUI);
    window.removeEventListener?.('dk:tts-status', onTTSStatus);
  };
  root.querySelector('#rateRange').addEventListener('input', (e) => {
    setSetting('rate', Number(e.target.value));
    root.querySelector('#rateVal').textContent = Number(e.target.value).toFixed(2).replace('.', ',') + '×';
  });
  root.querySelector('#autoSpeak').addEventListener('change', (e) => setSetting('autoSpeak', e.target.checked));
  root.querySelector('#beepToggle').addEventListener('change', (e) => setSetting('beep', e.target.checked));
  root.querySelector('#showHints').addEventListener('change', (e) => setSetting('showHints', e.target.checked));
  root.querySelector('#dailyGoalSel').addEventListener('change', (e) => {
    setSetting('dailyGoal', Number(e.target.value));
    refreshSelectEl(e.target);
  });
  root.querySelector('#newPerSession').addEventListener('change', (e) => setSetting('newPerSession', Math.max(1, Math.min(60, Number(e.target.value) || 12))));
  root.querySelector('#reviewPerSession').addEventListener('change', (e) => setSetting('reviewPerSession', Math.max(1, Math.min(100, Number(e.target.value) || 30))));
  root.querySelector('#testVoice').addEventListener('click', () => ctx.speak('Guten Tag, ich bin Arzt. Ich arbeite im Krankenhaus.', false));

  root.querySelector('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deutsch-klinik-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ctx.toast('Файл прогресса скачан');
  });
  root.querySelector('#importBtn').addEventListener('click', () => root.querySelector('#importFile').click());
  root.querySelector('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (hasProgress(st) && !confirm('Импорт заменит текущий прогресс, ошибки и свои карточки. Продолжить?')) {
      e.target.value = '';
      return;
    }
    try {
      importData(await file.text());
      ctx.refreshKnownWords?.();
      ctx.toast(getLastSaveError() ? 'Прогресс загружен, но не сохранился в браузере' : 'Прогресс восстановлен');
      ctx.go('home');
    } catch (err) {
      ctx.toast('Ошибка импорта: ' + err.message);
    } finally {
      e.target.value = '';
    }
  });
  root.querySelector('#checkUpdate').addEventListener('click', async () => {
    const nav = globalThis.navigator || window.navigator;
    if (!nav || !('serviceWorker' in nav)) { ctx.toast('Офлайн-режим недоступен в этом браузере'); return; }
    try {
      if (ctx.checkForUpdate) {
        const res = await ctx.checkForUpdate();
        if (res.status === 'unregistered') { ctx.toast('Приложение ещё не зарегистрировано как PWA'); return; }
        if (res.status === 'ready') {
          if (confirm('Найдена новая версия. Применить обновление и перезагрузить страницу сейчас?')) {
            if (!ctx.applyUpdate?.()) window.location.reload();
          }
          return;
        }
        ctx.toast('У вас актуальная версия');
        return;
      }
      const reg = await nav.serviceWorker.getRegistration();
      if (!reg) { ctx.toast('Приложение не установлено как PWA'); return; }
      await reg.update();
      ctx.toast(reg.waiting ? 'Найдена новая версия — перезагрузите страницу' : 'У вас актуальная версия');
    } catch (_) { ctx.toast('Не удалось проверить обновление'); }
  });
  const notifyBottomChanged = () => {
    try { window.dispatchEvent(new (window.CustomEvent || globalThis.CustomEvent)('dk:bottomnav-changed')); } catch (_) {}
  };
  // Обе настройки панелей свёрнуты по умолчанию, чтобы не занимали пол-экрана:
  // в шапке карточки остаются заголовок, счётчик выбранного и кнопка разворота.
  const paintCounts = () => {
    const bc = root.querySelector('#bottomCount');
    if (bc) bc.textContent = `выбрано: ${root.querySelectorAll('[data-bottom-id]').filter((x) => x.checked).length}`;
    const qc = root.querySelector('#quickCount');
    if (qc) qc.textContent = `выбрано: ${root.querySelectorAll('[data-quick-id]').filter((x) => x.checked).length}`;
  };
  const bindPanelToggle = (btnSel, bodySel) => {
    const btn = root.querySelector(btnSel);
    const body = root.querySelector(bodySel);
    btn?.addEventListener('click', () => {
      if (!body) return;
      body.hidden = !body.hidden;
      btn.setAttribute('aria-expanded', String(!body.hidden));
      btn.textContent = body.hidden ? 'Настроить' : 'Свернуть';
    });
  };
  bindPanelToggle('#toggleBottomPanel', '#bottomPanelBody');
  bindPanelToggle('#toggleQuickPanel', '#quickPanelBody');
  root.querySelectorAll('[data-bottom-id]').forEach((cb) => cb.addEventListener('change', () => {
    const checked = [...root.querySelectorAll('[data-bottom-id]')].filter((x) => x.checked).map((x) => x.dataset.bottomId);
    if (cb.checked && checked.length > 7) {
      cb.checked = false;
      ctx.toast('На панели помещается не больше 7 кнопок');
      return;
    }
    if (!cb.checked && checked.length < 3) {
      cb.checked = true;
      ctx.toast('На панели должно остаться минимум 3 кнопки');
      return;
    }
    setSetting('bottomNav', checked);
    paintCounts();
    notifyBottomChanged();
  }));
  root.querySelector('#resetBottomBtn')?.addEventListener('click', () => {
    setSetting('bottomNav', null);
    root.querySelectorAll('[data-bottom-id]').forEach((cb) => { cb.checked = DEFAULT_BOTTOM.includes(cb.dataset.bottomId); });
    paintCounts();
    notifyBottomChanged();
    ctx.toast('Панель разделов сброшена к обычной');
  });
  root.querySelectorAll('[data-quick-id]').forEach((cb) => cb.addEventListener('change', () => {
    const checked = [...root.querySelectorAll('[data-quick-id]')].filter((x) => x.checked).map((x) => x.dataset.quickId);
    if (cb.checked && checked.length > 12) {
      cb.checked = false;
      ctx.toast('На панели помещается не больше 12 плиток');
      return;
    }
    if (!cb.checked && checked.length < 1) {
      cb.checked = true;
      ctx.toast('Нужна хотя бы одна плитка');
      return;
    }
    setSetting('quickAccess', checked);
    paintCounts();
  }));
  root.querySelector('#resetQuickBtn')?.addEventListener('click', () => {
    setSetting('quickAccess', null);
    root.querySelectorAll('[data-quick-id]').forEach((cb) => { cb.checked = DEFAULT_QUICK.includes(cb.dataset.quickId); });
    paintCounts();
    ctx.toast('Плитки быстрого доступа сброшены к обычным');
  });

  root.querySelector('#resetBtn').addEventListener('click', () => {
    if (confirm('Удалить весь прогресс, ошибки и свои карточки? Это нельзя отменить.')) {
      resetAll();
      ctx.refreshKnownWords?.();
      ctx.applyTheme();
      ctx.toast('Прогресс сброшен');
      ctx.go('home');
    }
  });
}
