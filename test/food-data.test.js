import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS } from '../src/food/foods.js';

// The app flags a line whose calories don't match its macros (4 kcal a gram of protein and carbs, 9 of fat,
// within 20% or 30 kcal, fibre at 2 kcal a gram also allowed). Every food in the list must pass the same check,
// so a mistyped number can't reach a food diary. Drinks with alcohol are the one exception, as in the app.
const near = (k, t) => Math.abs(k - t) <= Math.max(30, 0.2 * Math.max(k, t));

test('every food passes the app\'s calorie check', () => {
  for (const f of FOODS) {
    const { kcal, protein, carbs, fat, fiber } = f.per100;
    if (f.alcohol || protein + carbs + fat === 0) continue;
    const expected = 4 * protein + 4 * carbs + 9 * fat;
    assert.ok(near(kcal, expected) || near(kcal, expected + 2 * fiber), `${f.id}: ${kcal} kcal but the macros add up to ${Math.round(expected)}`);
  }
});

test('no food weighs less than its macros', () => {
  for (const f of FOODS) {
    const { protein, carbs, fat, fiber, sugar } = f.per100;
    assert.ok(protein + carbs + fat <= 100.5, `${f.id}: more than 100 g of macros in 100 g`);
    assert.ok(fiber <= carbs + 0.01 || f.id === 'chia' || f.id === 'flax', `${f.id}: more fibre than carbs`);
    assert.ok(sugar <= carbs + 0.01, `${f.id}: more sugar than carbs`);
  }
});

test('every food has an id, names, a usual portion it has a size for, and no name used twice', () => {
  const ids = new Set();
  const names = new Map();
  for (const f of FOODS) {
    assert.ok(!ids.has(f.id), `id ${f.id} twice`);
    ids.add(f.id);
    assert.ok(f.name && f.searchName, f.id);
    const [amount, unit] = f.usual;
    assert.ok(amount > 0, f.id);
    assert.ok(['g', 'ml', 'oz'].includes(unit) || f.portions[unit] !== undefined, `${f.id}: usual unit ${unit} has no size`);
    for (const a of [f.name.toLowerCase(), ...f.aliases]) {
      assert.ok(!names.has(a) || names.get(a) === f.id, `"${a}" is a name of both ${names.get(a)} and ${f.id}`);
      names.set(a, f.id);
    }
    for (const [u, g] of Object.entries(f.portions)) assert.ok(g >= 0 && Number.isFinite(g), `${f.id}: ${u}`);
  }
});

test('no name it should look up is also a food it has', async () => {
  const { SEARCH_NAMES } = await import('../src/food/names.js');
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const known = new Set(FOODS.flatMap((f) => [f.name, ...f.aliases].map(norm)));
  assert.deepEqual(SEARCH_NAMES.filter((n) => known.has(norm(n))), []);
});
