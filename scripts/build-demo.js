#!/usr/bin/env node
// Builds docs/index.html, the test dashboard: one self-contained page (no server,
// no internet needed) with the parser and every example note inlined, so it opens
// with a double-click or on GitHub Pages.
//
//   node scripts/build-demo.js

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { FOODS } from '../src/food/foods.js';
const FOODS_COUNT = FOODS.length;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const order = ['exercises.js', 'spanish.js', 'spoken.js', 'slang.js', 'lexer.js', 'fuzzy.js', 'details.js', 'check.js', 'parse.js'];

const code = order.map((f) => {
  const src = readFileSync(join(root, 'src', f), 'utf8')
    .replace(/^import .*?;\n/gm, '')
    .replace(/^export (const|function|let|class) /gm, '$1 ');
  return `// ---- src/${f} ----\n${src}`;
}).join('\n');

// The program importer has its own scope inside the parser's, since a few of its helper names match the parser's.
const programOrder = ['programNames.js', 'program.js'];
const programCode = programOrder.map((f) => {
  const src = readFileSync(join(root, 'src', f), 'utf8')
    .replace(/^import [\s\S]*?;\n/gm, '')
    .replace(/^export (const|function|let|class) /gm, '$1 ');
  return `// ---- src/${f} ----\n${src}`;
}).join('\n');

const load = (f, set) => JSON.parse(readFileSync(join(root, 'bench', f), 'utf8')).map((t) => ({ ...t, set }));
const main = load('notes.json', 'main');
const holdout = load('holdout.json', 'holdout');
const tests = [...main, ...holdout];
const loadPrograms = (f, set) => JSON.parse(readFileSync(join(root, 'bench', f), 'utf8')).map((p) => ({ ...p, set }));
const progMain = loadPrograms('programs.json', 'main');
const progHoldout = loadPrograms('programs-holdout.json', 'holdout');
const progR3 = loadPrograms('programs-round3.json', 'round3');
const progR4 = loadPrograms('programs-round4.json', 'round4');
const progR5 = loadPrograms('programs-round5.json', 'round5');
const progR6 = loadPrograms('programs-round6.json', 'round6');
const progSweep = loadPrograms('programs-sweep-sample.json', 'sweep');
const programs = [...progMain, ...progHoldout, ...progR3, ...progR4, ...progR5, ...progR6, ...progSweep];
// The meal reader, in its own scope too: its food list and the reader, using the parser's editDistance.
const strip = (f) => readFileSync(join(root, 'src', f), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '')
  .replace(/^export \{[^}]*\};?\n/gm, '')
  .replace(/^export (const|function|let|class) /gm, '$1 ');
// foods-more.js has its own F helper, so it gets its own scope and hands back its list.
const mealCode = `// ---- src/food/foods-more.js ----\nconst MORE_FOODS = (function () {\n${strip('food/foods-more.js')}\nreturn MORE_FOODS;\n})();\n`
  + ['food/foods.js', 'food/names.js', 'food/common-words.js', 'food/readMeal.js'].map((f) => `// ---- src/${f} ----\n${strip(f)}`).join('\n');
const loadMeals = (f, set) => JSON.parse(readFileSync(join(root, 'bench', f), 'utf8')).map((m, i) => ({ ...m, id: `${set}-${i + 1}`, set }));
const mealSets = [1, 2, 3, 4, 5, 6].map((n) => loadMeals(`meals-round${n}.json`, `round${n}`));
const coverage = Array.from({ length: 16 }, (_, k) => k + 1).flatMap((n) => JSON.parse(readFileSync(join(root, 'bench', `coverage-round${n}.json`), 'utf8')).map(([typed, want]) => ({ typed, want, set: `round${n}` })));
const meals = mealSets.flat();
const DIARY_SETS = new Set(['round14', 'round15', 'round16']);
const appNames = JSON.parse(readFileSync(join(root, 'bench', 'aurochs-exercises.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const template = readFileSync(join(root, 'scripts', 'dashboard.html'), 'utf8');
const page = template
  .replace('/*PARSER*/', () => `(function () {\n${code}\nwindow.WNP = { parseNote, chooseLift, EXERCISES };\n(function () {\n${programCode}\nwindow.WNP.readProgram = readProgram;\n})();\n(function () {\n${mealCode}\nwindow.WNP.readMeal = readMeal;\nwindow.WNP.answerAsk = answerAsk;\n})();\n})();`)
  .replace('/*TESTS*/', () => JSON.stringify(tests).replace(/</g, '\\u003c'))
  .replace('/*PROGRAMS*/', () => JSON.stringify(programs).replace(/</g, '\\u003c'))
  .replace('/*APPNAMES*/', () => JSON.stringify(appNames).replace(/</g, '\\u003c'))
  .replace('/*MEALS*/', () => JSON.stringify(meals).replace(/</g, '\\u003c'))
  .replace('/*COVERAGE*/', () => JSON.stringify(coverage).replace(/</g, '\\u003c'))
  .replaceAll('{{CTOTAL}}', String(coverage.length.toLocaleString('en-US')))
  .replaceAll('{{CFRESH}}', String(coverage.filter((c) => DIARY_SETS.has(c.set)).length))
  .replaceAll('{{NFOODS}}', String(FOODS_COUNT))
  .replaceAll('{{MTOTAL}}', String(meals.length))
  .replaceAll('{{MR1}}', String(mealSets[0].length))
  .replaceAll('{{MR2}}', String(mealSets[1].length))
  .replaceAll('{{MR3}}', String(mealSets[2].length))
  .replaceAll('{{MR4}}', String(mealSets[3].length))
  .replaceAll('{{MR5}}', String(mealSets[4].length))
  .replaceAll('{{MR6}}', String(mealSets[5].length))
  .replaceAll('{{PTOTAL}}', String(programs.length))
  .replaceAll('{{PMAIN}}', String(progMain.length))
  .replaceAll('{{PHOLDOUT}}', String(progHoldout.length))
  .replaceAll('{{PR3}}', String(progR3.length))
  .replaceAll('{{PR4}}', String(progR4.length))
  .replaceAll('{{PR5}}', String(progR5.length))
  .replaceAll('{{PR6}}', String(progR6.length))
  .replaceAll('{{PSWEEP}}', String(progSweep.length))
  .replaceAll('{{MAIN}}', String(main.length))
  .replaceAll('{{HOLDOUT}}', String(holdout.length))
  .replaceAll('{{TOTAL}}', String(tests.length))
  .replaceAll('{{VERSION}}', version);

writeFileSync(join(root, 'docs', 'index.html'), page);
console.log(`Wrote docs/index.html (${(page.length / 1024).toFixed(0)} KB, ${tests.length} example notes, ${programs.length} example programs, ${meals.length} example meals)`);
