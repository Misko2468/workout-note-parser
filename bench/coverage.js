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
// Round 5 (1,276 everyday foods, none from rounds 1-4, to make 2,500 in all) was written after round 4 was fixed:
// 1,053/1,276 (82.5%) on the first run; all five rounds together 2,229/2,500 (89.2%). After fixes: 2,500/2,500.
// Round 6 (302 foods, none from rounds 1-5) was written before rounds 1-5 reached 2,500 and kept back as a fresh
// check: it was scored once, after those fixes, and nothing was fixed for it: 252/302 (83.4%). The first reader
// (254 foods) gets 179/302 (59.3%) on it. It was later made part of the 5,000 below.
// Round 7 (2,198 everyday foods, none from rounds 1-6, to make 5,000 with rounds 1-6) was written by four helpers that
// never saw the reader's code: 1,500/2,198 (68.2%) on the first run; all seven rounds together 4,252/5,000 (85.0%).
// The first reader (254 foods) gets 982/2,198 (44.7%) of round 7.
// After fixes all 5,000 are right.
// Round 8 (319 foods, none from rounds 1-7) was written with round 7 and kept back as a fresh check: scored once,
// after round 7's fixes and before any fix for it: 236/319 (74.0%). The reader before round 7's fixes gets 219
// (68.7%), the first reader 168 (52.7%). It was then fixed and folded in (15 answers changed to the rules the
// other rounds use, each listed in that GitHub change).
// Rounds 9 and 10 were each written after the round before was folded in, by helpers that never saw the reader's
// code, and scored once before any fix for them:
//   round 9 (434 foods): 356 (82.0%); then fixed and folded in, 12 answers changed.
//   round 10 (454 foods): 378 (83.3%); then fixed and folded in, 12 answers changed.
// Round 11 (2,045 foods) is a practice round written by four helpers from four angles, to teach the reader more
// names and dishes: 1,624 (79.4%) on the first run, then fixed and folded in (67 answers changed, 63 of them its
// own, each listed in that GitHub change).
// Round 12 (482 fresh foods) was written after round 11 was folded in and scored once: 395 (82.0%); the version
// before round 11 gets 384. Then fixed and folded in: 24 of its answers changed, as they broke the answer rules or
// matched other rounds' answers for the same food. Three of its foods are still read wrong.
// Rounds 1 to 12: 8,731 of 8,734 right.
//
//   node bench/coverage.js --all                    all 8,734
//   node bench/coverage.js --file coverage-round10.json --misses   one round

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readMeal } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const fi = args.indexOf('--file');
// --all scores every round together (rounds 1 to 12, 8,734 foods).
const files = args.includes('--all') ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `coverage-round${n}.json`) : [fi >= 0 ? args[fi + 1] : 'coverage-round1.json'];
const file = files.length > 1 ? 'all rounds' : files[0];
const list = files.flatMap((f) => JSON.parse(readFileSync(join(here, f), 'utf8')));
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
