import { getSettings, setSetting, exportData, importData, resetAll, getState, getStreak, getLastSaveError, hasProgress } from '../store.js';
import { icon } from '../ui/icons.js';
import { allVoicesForUI, ttsAvailable, germanVoices } from '../audio.js';
import { THEMES, resolveTheme } from '../ui/themes.js';
import { esc } from '../ui/common.js';
import { refreshSelectEl } from '../ui/select.js';

export function renderSettings(root, ctx) {
  root.onkeydown = null;
  ctx.cleanup = null;
  const s = getSettings();
  const voices = allVoicesForUI();
  const st = getState();
  const streak = getStreak(st.stats);
  const saveErr = getLastSaveError();
  const activeTheme = resolveTheme(s.theme);
  const themeCards = THEMES.map((t) => `<button class="theme-card${t.id === activeTheme.id ? ' active' : ''}" data-pick-theme="${t.id}" type="button">
    <span class="theme-swatches">${t.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
    <strong>${t.name}</strong><span>${t.note}</span>
  </button>`).join('');

  const voiceNoticeHTML = () => (!ttsAvailable()
    ? '<div class="tip">Этот браузер не поддерживает синтез речи. Откройте сайт в Chrome, Edge или Safari.</div>'
    : !germanVoices().length
      ? '<div class="tip">Немецкий голос пока не загружен. На телефоне он появляется после первого нажатия на экран или в настройках ОС (голос de-DE).</div>'
      : '');

  root.innerHTML = `<div class="section" style="max-width:720px">
    <h1 class="page-head__title">${icon('settings', 'head-ico')}<span>Настройки</span></h1>
    <p class="lead">Всё хранится только в этом браузере. Регулярно делайте экспорт JSON — это ваша единственная копия прогресса.</p>
    ${saveErr ? `<div class="tip" style="margin-bottom:16px">Не удалось сохранить данные в браузере (${esc(saveErr)}). Возможно, хранилище заполнено или отключено — сделайте экспорт JSON.</div>` : ''}

    <div class="card" style="margin-bottom:16px">
      <h2 class="card__title">${icon('palette')} Тема оформления</h2>
      <p class="small muted" style="margin-bottom:12px">Выберите светлую или тёмную тему: обе сохраняют цветовые печати артиклей и контрастность подсказок.</p>
      <div class="theme-grid">${themeCards}</div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h2 class="card__title">${icon('volume')} Произношение и речь</h2>
      <div id="voiceNotice">${voiceNoticeHTML()}</div>
      <div class="grid cols2" style="margin-top:12px">
        <div class="field"><label class="small muted" for="voiceSel">Голос (de-DE)</label>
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
      <p class="tiny muted">Озвучка и распознавание речи используют возможности вашего браузера и операционной системы. Учебный материал не заменяет официальную подготовку к экзаменам (FSP / Kenntnisprüfung).</p>
      <div class="row between" style="margin-top:14px">
        <span class="tiny muted">Сборка: <span class="mono" id="appVersion">${esc(document.querySelector('meta[name="app-version"]')?.content || 'dev')}</span></span>
        <button class="btn sm" id="checkUpdate">Проверить обновление</button>
      </div>
    </div>
  </div>`;

  root.querySelectorAll('[data-pick-theme]').forEach((b) => b.addEventListener('click', () => {
    setSetting('theme', b.dataset.pickTheme);
    ctx.applyTheme();
    ctx.rerender();
    ctx.toast('Тема: ' + resolveTheme(b.dataset.pickTheme).name);
  }));
  root.querySelector('#voiceSel').addEventListener('change', (e) => setSetting('voiceURI', e.target.value));

  // На мобильных браузерах голоса подгружаются асинхронно — обновляем список без перерисовки всей страницы.
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const onVoicesChanged = () => {
    const sel = root.querySelector('#voiceSel');
    const notice = root.querySelector('#voiceNotice');
    if (notice) notice.innerHTML = voiceNoticeHTML();
    if (!sel) return;
    const cur = getSettings().voiceURI;
    const fresh = allVoicesForUI();
    sel.innerHTML = `<option value="">Авто (первый немецкий)</option>`
      + fresh.map((v) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === cur ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    refreshSelectEl(sel);
  };
  if (synth?.addEventListener) {
    synth.addEventListener('voiceschanged', onVoicesChanged);
    ctx.cleanup = () => synth.removeEventListener?.('voiceschanged', onVoicesChanged);
  }
  root.querySelector('#rateRange').addEventListener('input', (e) => {
    setSetting('rate', Number(e.target.value));
    root.querySelector('#rateVal').textContent = Number(e.target.value).toFixed(2).replace('.', ',') + '×';
  });
  root.querySelector('#autoSpeak').addEventListener('change', (e) => setSetting('autoSpeak', e.target.checked));
  root.querySelector('#beepToggle').addEventListener('change', (e) => setSetting('beep', e.target.checked));
  root.querySelector('#showHints').addEventListener('change', (e) => setSetting('showHints', e.target.checked));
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
