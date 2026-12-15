#!/usr/bin/env node
// Builds docs/index.html, the test dashboard: one self-contained page (no server,
// no internet needed) with the parser and every example note inlined, so it opens
// with a double-click or on GitHub Pages.
//
//   node scripts/build-demo.js

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const order = ['exercises.js', 'spanish.js', 'spoken.js', 'slang.js', 'lexer.js', 'fuzzy.js', 'details.js', 'check.js', 'parse.js'];

const code = order.map((f) => {
  const src = readFileSync(join(root, 'src', f), 'utf8')
    .replace(/^import .*?;\n/gm, '')
    .replace(/^export (const|function|let|class) /gm, '$1 ');
  return `// ---- src/${f} ----\n${src}`;
}).join('\n');

const load = (f, set) => JSON.parse(readFileSync(join(root, 'bench', f), 'utf8')).map((t) => ({ ...t, set }));
const main = load('notes.json', 'main');
const holdout = load('holdout.json', 'holdout');
const tests = [...main, ...holdout];
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const template = readFileSync(join(root, 'scripts', 'dashboard.html'), 'utf8');
const page = template
  .replace('/*PARSER*/', () => `(function () {\n${code}\nwindow.WNP = { parseNote, chooseLift, EXERCISES };\n})();`)
  .replace('/*TESTS*/', () => JSON.stringify(tests).replace(/</g, '\\u003c'))
  .replaceAll('{{MAIN}}', String(main.length))
  .replaceAll('{{HOLDOUT}}', String(holdout.length))
  .replaceAll('{{TOTAL}}', String(tests.length))
  .replaceAll('{{VERSION}}', version);

writeFileSync(join(root, 'docs', 'index.html'), page);
console.log(`Wrote docs/index.html (${(page.length / 1024).toFixed(0)} KB, ${tests.length} example notes)`);
