/**
 * Сборка статической PWA для публикации на GitHub Pages / Cloudflare Pages.
 * Запуск: node scripts/build.mjs  (без внешних зависимостей)
 *
 * Что делает:
 *  1. Автоматически находит все ES-модули по графу импортов от js/app.js и проверяет,
 *     что каждый файл существует на диске.
 *  2. Считает SHA-256 хеш каждого ассета и добавляет ?v=<hash> к точкам входа в index.html
 *     (css/app.css, js/app.js, manifest.webmanifest) для сброса HTTP-кэша.
 *  3. Подставляет версию сборки и полный список файлов в sw.js (чистые пути для офлайн-импортов
 *     ES-модулей + ignoreSearch в sw.js) и собирает dist/ с .nojekyll, _headers и 404.html.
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

/** Рекурсивно собирает все ES-модули, достижимые из entryRel. */
function discoverModules(entryRel) {
  const visited = new Set();
  const queue = [entryRel];
  const importRe = /(?:import|export)\s+(?:[^'"`]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  while (queue.length) {
    const rel = queue.shift().replace(/\\/g, '/');
    if (visited.has(rel)) continue;
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) throw new Error(`Не найден ES-модуль: ${rel}`);
    visited.add(rel);
    const src = fs.readFileSync(full, 'utf8');
    for (const m of src.matchAll(importRe)) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      if (!visited.has(resolved)) queue.push(resolved);
    }
  }
  return [...visited];
}

const swSource = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const swFiles = [...swSource.matchAll(/'\.\/([^'?]+)'/g)].map((m) => m[1]).filter((f) => f !== '');
const discoveredJs = discoverModules('js/app.js');
const coreAssets = [
  'index.html',
  'manifest.webmanifest',
  'manifest-paper.webmanifest',
  'css/app.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];
const assetPaths = [...new Set([...coreAssets, ...discoveredJs, ...swFiles])];

const manifestJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
for (const ic of manifestJson.icons || []) {
  if (ic.src && !ic.src.startsWith('data:')) {
    const rel = ic.src.replace(/^\.\//, '');
    if (!assetPaths.includes(rel)) assetPaths.push(rel);
  }
}

const digests = new Map();
for (const rel of assetPaths) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) throw new Error(`Не найден ассет для сборки: ${rel}`);
  digests.set(rel, hash(fs.readFileSync(full)));
}

const contentHash = hash(Buffer.from([...digests.entries()].map(([k, v]) => `${k}=${v}`).join('|')));
const version = `${gitSha()}-${contentHash.slice(0, 7)}`;

// index.html: версионируем точки входа и добавляем метку версии
let indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
indexHtml = indexHtml.replace('href="css/app.css"', `href="css/app.css?v=${digests.get('css/app.css')}"`);
indexHtml = indexHtml.replace('src="js/app.js"', `src="js/app.js?v=${digests.get('js/app.js')}"`);
indexHtml = indexHtml.replace('href="manifest.webmanifest"', `href="manifest.webmanifest?v=${digests.get('manifest.webmanifest')}"`);
indexHtml = indexHtml.replace('</title>', `</title>\n  <meta name="app-version" content="${version}">`);

// 404.html: при заданном BASE_PATH (например /Med_deutsch/ для GitHub Pages) добавляем <base href>
const basePath = (process.env.BASE_PATH || '').trim();
let notFoundHtml = indexHtml;
if (basePath) {
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  notFoundHtml = indexHtml.replace('<head>', `<head>\n  <base href="${normalizedBase}">`);
}

// sw.js: подставляем версию и полный список файлов (чистые пути + версионированные точки входа)
let sw = swSource.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
const precacheList = [
  './', './index.html', './manifest.webmanifest', './manifest-paper.webmanifest', './css/app.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  ...discoveredJs.map((f) => `./${f}`),
];
const precacheUnique = [...new Set(precacheList)];
const filesBlock = `const FILES = [\n  ${precacheUnique.map((f) => `'${f}'`).join(',\n  ')},\n];`;
sw = sw.replace(/const FILES = \[[\s\S]*?\];/, filesBlock);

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
fs.writeFileSync(path.join(DIST, '404.html'), notFoundHtml);
fs.writeFileSync(path.join(DIST, '_headers'), [
  '/index.html\n  Cache-Control: no-cache, must-revalidate',
  '/sw.js\n  Cache-Control: no-cache, must-revalidate',
  '/manifest.webmanifest\n  Cache-Control: no-cache',
  '/manifest-paper.webmanifest\n  Cache-Control: no-cache',
  '/*\n  X-Content-Type-Options: nosniff',
  '',
].join('\n'));

console.log(`Сборка готова: dist/ · версия ${version} · файлов: ${assetPaths.length} (ES-модулей: ${discoveredJs.length})`);
