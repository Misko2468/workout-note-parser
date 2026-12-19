#!/usr/bin/env node
// Food coverage: does the meal reader know the foods people actually log?
//
// Each line is a food typed the way people type it, with the food it should be read as. A food read as the right
// food counts; a food it sends to search, or reads as another food, doesn't. The lists were written first,
// before foods were added for them, so the first run shows how much of real life the food list covered.
//
//   node bench/coverage.js                          coverage-round1.json
//   node bench/coverage.js --file coverage-round2.json --misses
//
// Round 2 (357 foods, none from round 1) was written after round 1 was fixed: 216/357 (60.5%) on the first run.
// Round 3 (322 foods, none from rounds 1-2) was written after round 2 was fixed: 207/322 (64.3%) on the first run.
// Round 4 (235 foods, none from rounds 1-3) was written after round 3 was fixed: 146/235 (62.1%) on the first run.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readMeal } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const fi = args.indexOf('--file');
const file = fi >= 0 ? args[fi + 1] : 'coverage-round1.json';
const list = JSON.parse(readFileSync(join(here, file), 'utf8'));
let right = 0, search = 0;
const misses = [];
for (const [typed, id] of list) {
  const r = readMeal(typed);
  // An answer is one food id, or a list of ids for a phrase that really is more than one food ("chips and salsa").
  const want = Array.isArray(id) ? id : [id];
  const got = r.lines.length === 1 ? r.lines[0] : null;
  if (r.lines.length === want.length && r.lines.every((l, i) => l.foodId === want[i])) right++;
  else {
    if (got?.needsSearch) search++;
    misses.push(`${typed}: ${r.lines.map((l) => l.foodId ?? 'search').join(' + ') || 'nothing'} (expected ${id})`);
  }
}
console.log(`Food coverage (${file}): ${list.length} foods as people type them`);
console.log(`  Read as the right food: ${right}/${list.length} (${((100 * right) / list.length).toFixed(1)}%)`);
console.log(`  Sent to search: ${search}; read as another food: ${list.length - right - search}`);
if (args.includes('--misses')) for (const m of misses) console.log(`  ✗ ${m}`);
if (args.includes('--strict') && misses.length) process.exit(1);
