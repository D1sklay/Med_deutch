/**
 * Проверка синтаксиса всех JS/MJS файлов проекта через `node --check`.
 * Запуск: npm run check
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['js', 'js/data', 'js/modes', 'js/ui', 'scripts', 'tests'];
const files = [];

for (const dir of DIRS) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) continue;
  for (const name of fs.readdirSync(full)) {
    if (name.endsWith('.js') || name.endsWith('.mjs')) files.push(path.join(dir, name));
  }
}

let ok = 0;
for (const rel of files) {
  execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'inherit' });
  ok++;
}
console.log(`Синтаксис проверен: ${ok} файлов, ошибок нет.`);
