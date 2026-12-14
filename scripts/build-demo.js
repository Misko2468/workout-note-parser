#!/usr/bin/env node
// Builds docs/index.html: one self-contained page (no server, no internet needed)
// with the parser inlined, so it opens with a double-click or on GitHub Pages.
//
//   node scripts/build-demo.js

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const order = ['exercises.js', 'lexer.js', 'fuzzy.js', 'parse.js'];

const code = order.map((f) => {
  const src = readFileSync(join(root, 'src', f), 'utf8')
    .replace(/^import .*?;\n/gm, '')
    .replace(/^export (const|function|let|class) /gm, '$1 ');
  return `// ---- src/${f} ----\n${src}`;
}).join('\n');

const count = (f) => JSON.parse(readFileSync(join(root, 'bench', f), 'utf8')).length;
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const template = readFileSync(join(root, 'scripts', 'demo.html'), 'utf8');
const page = template
  .replace('/*PARSER*/', () => `(function () {\n${code}\nwindow.WNP = { parseNote, EXERCISES };\n})();`)
  .replaceAll('{{MAIN}}', String(count('notes.json')))
  .replaceAll('{{HOLDOUT}}', String(count('holdout.json')))
  .replaceAll('{{VERSION}}', version);

writeFileSync(join(root, 'docs', 'index.html'), page);
console.log(`Wrote docs/index.html (${(page.length / 1024).toFixed(0)} KB)`);
