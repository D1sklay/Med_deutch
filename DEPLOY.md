# Выкладка и обновления Deutsch Klinik

## Текущее состояние

- Реальный сайт: **https://d1sklay.github.io/Med_deutch/**
- Источник публикации проверяется в Settings → Pages → Build and deployment → Source. Если выбран GitHub Actions, сайт собирается из `dist/` workflow (при пуше в `main` или ручном запуске для деплоя; на PR — только тесты с правами только на чтение). Если выбран legacy «Deploy from a branch», Pages публикует корень `main` как есть: обновление при пуше в `main` всё равно произойдёт, но без версионирования ассетов и без тестов перед публикацией. Ниже описана рекомендуемая конфигурация (Actions).

## Как теперь гарантируется новая версия

1. **Версионирование ассетов (`scripts/build.mjs`).** Считается SHA-256 каждого файла; в `index.html` и список кэша `sw.js` подставляются URL вида `css/app.css?v=0f1402a6bb`. Изменился файл → изменился URL → старый кэш физически не может быть использован.
2. **Версия сборки.** Хеш содержимого + короткий git SHA записываются в `const VERSION` в `sw.js` и в `<meta name="app-version">`. Ключ кэша становится `deutsch-klinik-<версия>`, при активации все старые кэши удаляются. Версию видно в **Настройки → О приложении**, там же есть кнопка «Проверить обновление».
3. **Умный Service Worker (`sw.js`).** Для навигации, `index.html` и `sw.js` — *network-first* (свежая версия сразу после выкладки, офлайн-фолбэк на кэш); для остальных файлов — *stale-while-revalidate* с оборачиванием `cache.put` в `event.waitUntil(...)`. Активация вызывает `clients.claim()`.
4. **Бережное обновление без сброса сессии (`js/app.js`).** При появлении новой версии приложение показывает ненавязчивое уведомление и предлагает применить обновление по явному подтверждению в **Настройки → Проверить обновление** — без принудительной перезагрузки посреди занятия. Прогресс хранится в `localStorage` и не теряется.
5. **Заголовки кэша (`dist/_headers`) и `404.html`.** `index.html`, `sw.js`, `manifest.webmanifest` — `no-cache` (для Cloudflare Pages / Netlify). Для GitHub Pages при необходимости можно передать `BASE_PATH=/Med_deutsch/ node scripts/build.mjs`, чтобы в `dist/404.html` добавился `<base href="/Med_deutsch/">`.

## Включение автоматической сборки на GitHub Pages

Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) уже настроен с раздельными правами по принципу наименьших привилегий:
- на `pull_request` и `push` в `main` job `test` запускает `npm ci`, `npm run check`, `npm test`, `npm run build` с `permissions: contents: read`;
- job `deploy` запускается только при `push` в `main` или `workflow_dispatch` с `permissions: pages: write, id-token: write` и публикует `dist/` через `actions/deploy-pages`.

Один раз включите источник сборки в настройках GitHub:

1. **Settings → Pages → Build and deployment → Source → GitHub Actions**.
2. После этого каждый смерженый PR в `main` автоматически собирает версионированную `dist/` и выкладывает её. До переключения legacy Pages продолжает публиковать корень `main` — обновление после мержа всё равно произойдёт, но без хешей в URL и без прогона тестов перед публикацией.

Проверить выкладку можно в **Actions → Deploy to GitHub Pages** и на **https://d1sklay.github.io/Med_deutch/**; актуальная версия отображается в Настройках приложения.

## Локальная сборка и проверка

```bash
npm ci               # воспроизводимая установка зависимостей по package-lock.json
npm run check        # синтаксис всех JS/MJS файлов
npm run validate     # проверка учебного корпуса
npm test             # модульные и DOM smoke-тесты + валидация корпуса
npm run build        # собирает версионированную dist/
npm start -- --dir dist   # локальный просмотр собранной dist/
```

Откройте `http://localhost:8080`, зайдите в **Настройки → О приложении** и сверьте версию с `dist/index.html`. Для принудительного сброса кэша в браузере: DevTools → Application → Storage → Clear site data (или «Обновить» при удерживании Ctrl/Cmd+F5).

## Альтернатива: Cloudflare Pages (рекомендуется при добавлении синхронизации)

Если позже платформой синхронизации станет Cloudflare (см. [SYNC.md](SYNC.md)), имеет смысл перенести статический хостинг туда же:

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Root directory:** `/`
- Автодеплой от ветки `main` при каждом мерже PR, HTTPS и собственный домен бесплатно, поддержка `_headers` из корня `dist/`.

Откат: в Cloudflare Pages → *Deployments* → «Rollback to this deployment»; на GitHub Pages → откат коммита на `main` или повторный запуск нужного workflow run.
