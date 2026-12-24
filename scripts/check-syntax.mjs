/**
 * Проверка синтаксиса всех JS-модулей проекта (раньше `npm run check`
 * смотрел только js/app.js). Запуск: npm run check
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function* walk(dir) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) yield* walk(full);
    else if (name.isFile() && name.name.endsWith('.js')) yield full;
  }
}

const files = [...walk(path.join(ROOT, 'js'))].sort();
let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    failed++;
    console.error(`✕ ${path.relative(ROOT, file)}\n${e.stderr?.toString() || e.message}`);
  }
}
console.log(`Проверено файлов: ${files.length}, ошибок: ${failed}`);
if (failed) process.exitCode = 1;
