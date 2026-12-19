#!/usr/bin/env node
// Scores the meal reader against meals with answers written by hand, before the reader was run on them.
//
//   node bench/meals.js                         the first round (meals-round1.json)
//   node bench/meals.js --file meals-round2.json
//   node bench/meals.js --misses                also show every meal it got wrong
//   node bench/meals.js --strict                exit with an error if any meal is wrong (for CI)
//
// An answer is a list of lines, each [foodId, grams]:
//   grams a number: that many grams (within 1 g or 1%)
//   grams null: no amount was typed, so a normal portion is expected, marked low confidence (0.3)
//   grams "ask": a vague amount ("some", "a bowl of") that should be read AND asked about
//   foodId null: a food the list doesn't have, expected back with needsSearch so the app can look it up
// "fat" is whether the app should ask about cooking oil or butter. A meal counts as right only if every line,
// the number of lines and the oil question are all right.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readMeal } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));

export function scoreMeal(meal, r = readMeal(meal.text)) {
  const why = [];
  if (r.lines.length !== meal.lines.length) why.push(`${r.lines.length} lines, expected ${meal.lines.length}`);
  meal.lines.forEach(([id, grams], i) => {
    const l = r.lines[i];
    if (!l) return;
    if (id === null) { if (!l.needsSearch) why.push(`line ${i + 1}: read as ${l.foodId}, expected a search`); return; }
    if (l.foodId !== id) { why.push(`line ${i + 1}: ${l.foodId} for ${id}`); return; }
    if (grams === null) { if (l.confidence !== 0.3) why.push(`line ${i + 1}: no amount typed, but read ${l.amount} ${l.unit}`); }
    else if (grams === 'ask') { if (!r.asks.some((a) => a.line === i && a.kind === 'amount')) why.push(`line ${i + 1}: should ask how much`); }
    else if (!(Math.abs(l.grams - grams) <= Math.max(1, grams * 0.01))) why.push(`line ${i + 1}: ${l.grams} g, expected ${grams} g`);
  });
  if (meal.fat !== undefined && r.askCookingFat !== meal.fat) why.push(`oil question ${r.askCookingFat ? 'asked' : 'not asked'}`);
  return { right: why.length === 0, why, reading: r };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const fi = args.indexOf('--file');
  const file = fi >= 0 ? args[fi + 1] : 'meals-round1.json';
  const meals = JSON.parse(readFileSync(join(here, file), 'utf8'));
  let right = 0;
  const misses = [];
  for (const m of meals) {
    const s = scoreMeal(m);
    if (s.right) right++; else misses.push({ m, s });
  }
  console.log(`Meal reader (${file}): ${meals.length} hand-checked meals`);
  console.log(`  Meals read exactly right: ${right}/${meals.length} (${((100 * right) / meals.length).toFixed(1)}%)`);
  if (args.includes('--misses')) {
    for (const { m, s } of misses) console.log(`\n  ✗ ${m.text}\n    ${s.why.join('\n    ')}`);
  }
  if (args.includes('--strict') && misses.length) process.exit(1);
}
