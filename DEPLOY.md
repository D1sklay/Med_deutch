# Выкладка и обновления Deutsch Klinik

## Текущее состояние

- Реальный сайт: **https://d1sklay.github.io/Med_deutch/**
- Источник: GitHub Pages (`main`, корень репозитория, legacy-сборка), деплоится при каждом пуше в `main`, то есть **сразу после мержа PR**.
- Проблема, которая была: старый Service Worker (`deutsch-klinik-v1`) работал по принципу «только кэш», поэтому даже после обновления файлов на сервере браузер мог неделями отдавать старый HTML/CSS/JS.

## Как теперь гарантируется новая версия

1. **Версионирование ассетов (`scripts/build.mjs`).** Считается SHA-256 каждого файла; в `index.html` и список кэша `sw.js` подставляются URL вида `css/app.css?v=0f1402a6bb`. Изменился файл → изменился URL → старый кэш физически не может быть использован.
2. **Версия сборки.** Хеш содержимого + короткий git SHA записываются в `const VERSION` в `sw.js` и в `<meta name="app-version">`. Ключ кэша становится `deutsch-klinik-<версия>`, при активации все старые кэши удаляются. Версию видно в **Настройки → О приложении**, там же есть кнопка «Проверить обновление».
3. **Умный Service Worker (`sw.js`).** Для навигации, `index.html` и `sw.js` — *network-first* (свежая версия сразу после выкладки, офлайн-фолбэк на кэш); для остальных файлов — *stale-while-revalidate*. Установка вызывает `skipWaiting()`, активация — `clients.claim()`.
4. **Автообновление вкладки (`js/app.js`).** Когда новый SW берёт управление, приложение один раз за сессию перезагружает страницу с тостом «Установлена новая версия». Прогресс лежит в `localStorage`, поэтому ответы не теряются.
5. **Заголовки кэша (`dist/_headers`).** `index.html`, `sw.js`, `manifest.webmanifest` — `no-cache`; это учитывается на Cloudflare Pages / Netlify. На GitHub Pages пользовательские заголовки не поддерживаются, но версионирование URL + логика SW решают задачу и без них.

## Включение автоматической сборки на GitHub Pages

Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) уже лежит в репозитории: на пуш в `main` он гоняет `npm test`, запускает `node scripts/build.mjs` и публикует `dist/` через `actions/deploy-pages`.

Один раз включите источник сборки в настройках GitHub:

1. **Settings → Pages → Build and deployment → Source → GitHub Actions**.
2. После этого каждый мerged PR в `main` автоматически собирает версионированную `dist/` и выкладывает её. До переключения legacy Pages продолжает публиковать корень `main` — обновление после мержа всё равно произойдёт, но без хешей в URL и без прогона тестов перед публикацией.

Проверить выкладку можно в **Actions → Build & Deploy (GitHub Pages)** и на **https://d1sklay.github.io/Med_deutch/**; актуальная версия отображается в Настройках приложения.

## Локальная сборка и проверка

```bash
npm install --no-package-lock
npm test              # 43 проверки режимов, дизайн-системы и ассетов
node scripts/build.mjs # собирает dist/
python3 -m http.server 8080 --directory dist --bind 0.0.0.0
```

Откройте `http://localhost:8080`, зайдите в **Настройки → О приложении** и сверьте версию с `dist/index.html`. Для принудительного сброса кэша в браузере: DevTools → Application → Storage → Clear site data (или «Обновить» при удерживании Ctrl/Cmd+F5).

## Альтернатива: Cloudflare Pages (рекомендуется при добавлении синхронизации)

Если позже платформой синхронизации станет Cloudflare (см. [SYNC.md](SYNC.md)), имеет смысл перенести статический хостинг туда же:

- **Build command:** `node scripts/build.mjs`
- **Build output directory:** `dist`
- **Root directory:** `/`
- Автодеплой от ветки `main` при каждом мерже PR, HTTPS и собственный домен бесплатно, поддержка `_headers` из корня `dist/`.

Откат: в Cloudflare Pages → *Deployments* → «Rollback to this deployment»; на GitHub Pages → откат коммита на `main` или повторный запуск нужного workflow run.
