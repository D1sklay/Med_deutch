/**
 * Сборка статической PWA для публикации на GitHub Pages / Cloudflare Pages.
 * Запуск: node scripts/build.mjs  (без внешних зависимостей)
 *
 * Что делает:
 *  1. Считает SHA-256 хеш каждого ассета и добавляет ?v=<hash> к ссылкам в index.html и sw.js —
 *     браузер и CDN никогда не покажут старый CSS/JS после обновления репозитория.
 *  2. Формирует версию сборки из git SHA + хеша содержимого и вписывает её в sw.js
 *     и <meta name="app-version"> (видна в Настройках).
 *  3. Собирает dist/ с .nojekyll, _headers и 404.html.
 *  4. Проверяет, что каждый модуль, импортируемый из js/app.js, перечислен в sw.js,
 *     иначе собранный сайт не найдёт файл и покажет белый экран.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

function gitSha() {
  try { return execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch (_) { return 'local'; }
}

const swSource = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const files = [...swSource.matchAll(/'\.\/([^'?]+)'/g)].map((m) => m[1]).filter((f) => f !== '');
const assetPaths = [...new Set([...files, 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js'])];

// Граф импортов от точки входа: всё достижимое из js/app.js обязано попасть в сборку через sw.js.
function reachableJsModules(entryRel) {
  const seen = new Set();
  const queue = [entryRel];
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) throw new Error(`Не найден импортируемый модуль: ${rel}`);
    const src = fs.readFileSync(full, 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\s+)['"](\.[^'"]+)['"]/g)) {
      const abs = path.resolve(path.dirname(full), m[1]);
      queue.push(path.relative(ROOT, abs).split(path.sep).join('/'));
    }
  }
  return seen;
}

const assetSet = new Set(assetPaths);
const missingFromSw = [...reachableJsModules('js/app.js')].filter((r) => !assetSet.has(r)).sort();
if (missingFromSw.length) {
  throw new Error(
    'Модули импортируются из js/app.js, но отсутствуют в FILES в sw.js — сборка их потеряет:\n  ' +
    missingFromSw.join('\n  ') +
    '\nДобавьте файлы в sw.js.'
  );
}

const digests = new Map();
for (const rel of assetPaths) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) throw new Error(`Не найден ассет для сборки: ${rel}`);
  digests.set(rel, hash(fs.readFileSync(full)));
}

const contentHash = hash(Buffer.from([...digests.entries()].map(([k, v]) => `${k}=${v}`).join('|')));
const version = `${gitSha()}-${contentHash.slice(0, 7)}`;
const qs = (rel) => `./${rel}?v=${digests.get(rel)}`;

// index.html: версионируем ссылки и добавляем метку версии
let indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
indexHtml = indexHtml.replace('href="css/app.css"', `href="css/app.css?v=${digests.get('css/app.css')}"`);
indexHtml = indexHtml.replace('src="js/app.js"', `src="js/app.js?v=${digests.get('js/app.js')}"`);
indexHtml = indexHtml.replace('href="manifest.webmanifest"', `href="manifest.webmanifest?v=${digests.get('manifest.webmanifest')}"`);
indexHtml = indexHtml.replace('</title>', `</title>\n  <meta name="app-version" content="${version}">`);

// sw.js: подставляем версию и хеши в список кэшируемых файлов
let sw = swSource.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
sw = sw.replace(/'\.\/([^'?]+)'/g, (match, rel) => {
  if (rel === '' || rel === 'index.html') return match; // навигация и офлайн-фолбэк без query
  return digests.has(rel) ? `'${qs(rel)}'` : match;
});

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const rel of assetPaths) {
  const from = path.join(ROOT, rel);
  const to = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
fs.writeFileSync(path.join(DIST, 'index.html'), indexHtml);
fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
fs.writeFileSync(path.join(DIST, '404.html'), indexHtml);
fs.writeFileSync(path.join(DIST, '_headers'), [
  '/index.html\n  Cache-Control: no-cache, must-revalidate',
  '/sw.js\n  Cache-Control: no-cache, must-revalidate',
  '/manifest.webmanifest\n  Cache-Control: no-cache',
  '/*\n  X-Content-Type-Options: nosniff',
  '',
].join('\n'));

console.log(`Сборка готова: dist/ · версия ${version} · файлов: ${assetPaths.length}`);
