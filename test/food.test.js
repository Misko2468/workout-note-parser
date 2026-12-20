import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMeal, answerAsk } from '../src/index.js';

const LINE_KEYS = ['id', 'name', 'searchName', 'amount', 'unit', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'confidence', 'needsCookingFat', 'check'];
const APP_UNITS = new Set(['g', 'ml', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'serving', 'oz', 'handful', 'bowl', 'glass', 'can', 'bar', 'egg']);
const foods = (r) => r.lines.map((l) => l.foodId);

test('a typed meal comes back in the shape the Aurochs app saves from the AI', () => {
  const r = readMeal('2 eggs, toast with butter, coffee with milk');
  for (const k of ['mealName', 'lines', 'totals', 'flaggedCount', 'askCookingFat', 'cookingFatLikely', 'notFood', 'cookingFatChoices']) assert.ok(k in r, k);
  assert.deepEqual(foods(r), ['egg', 'bread', 'butter', 'coffee', 'milk']);
  for (const l of r.lines) {
    for (const k of LINE_KEYS) assert.ok(k in l, `${l.name}: ${k}`);
    assert.ok(APP_UNITS.has(l.unit), `${l.name}: ${l.unit}`);
    assert.ok([0.3, 0.6, 0.9].includes(l.confidence));
  }
  assert.deepEqual(r.lines.map((l) => l.id), ['l1', 'l2', 'l3', 'l4', 'l5']);
  assert.equal(r.totals.kcal, r.lines.reduce((s, l) => s + l.kcal, 0));
  assert.equal(r.cookingFatChoices.length, 2);
  assert.equal(r.notFood, false);
});

test('amounts typed are used; with none, a normal portion at low confidence', () => {
  const r = readMeal('2 eggs and toast');
  assert.equal(r.lines[0].amount, 2);
  assert.equal(r.lines[0].grams, 100);
  assert.equal(r.lines[0].confidence, 0.9);
  assert.equal(r.lines[1].confidence, 0.3);
  assert.equal(r.lines[1].name, 'Toast');
});

test('weights, cups and spoons', () => {
  const r = readMeal('chicken breast 200g, 1 1/2 cups rice, 2 tbsp peanut butter, 8oz steak, half an avocado');
  assert.deepEqual(foods(r), ['chicken-breast', 'white-rice', 'peanut-butter', 'steak', 'avocado']);
  assert.deepEqual(r.lines.map((l) => l.grams), [200, 237, 32, 226.8, 75]);
  assert.equal(r.lines[0].kcal, 330);
  assert.equal(r.sure, true);
});

test('an ounce of a drink is a fluid ounce', () => {
  const [latte] = readMeal('16 oz latte').lines;
  assert.equal(latte.unit, 'oz');
  assert.ok(latte.grams > 480 && latte.grams < 495);
});

test('butter, milk and sugar that were added are their own lines, at the amount added', () => {
  const r = readMeal('coffee with milk and sugar, cereal with milk, protein shake with milk');
  const milk = r.lines.filter((l) => l.foodId === 'milk');
  assert.deepEqual(milk.map((l) => `${l.amount} ${l.unit}`), ['30 ml', '0.5 cup', '1 cup']);
  assert.equal(r.lines.find((l) => l.foodId === 'sugar').unit, 'tsp');
});

test('the oil or butter question: asked for fried things, not when it was named or the food is never fried', () => {
  assert.equal(readMeal('3 fried eggs').askCookingFat, true);
  assert.equal(readMeal('3 boiled eggs').askCookingFat, false);
  assert.equal(readMeal('3 boiled eggs').lines[0].foodId, 'hard-boiled-egg');
  const inButter = readMeal('2 eggs fried in butter');
  assert.equal(inButter.askCookingFat, false);
  assert.deepEqual(foods(inButter), ['egg', 'butter']);
  assert.equal(readMeal('banana and a coffee').askCookingFat, false);
  assert.equal(readMeal('stir fry').askCookingFat, true);
});

test('"some", "a bowl of" and "a few" read a normal portion and ask how much', () => {
  const r = readMeal('some rice');
  assert.equal(r.sure, false);
  assert.equal(r.asks.length, 1);
  assert.equal(r.asks[0].kind, 'amount');
  assert.equal(r.asks[0].choices.length, 3);
  const answered = answerAsk(r, 0, 2);
  assert.equal(answered.asks.length, 0);
  assert.equal(answered.lines[0].grams, r.asks[0].choices[2].grams);
  assert.ok(answered.lines[0].kcal > r.lines[0].kcal);
  assert.equal(answered.sure, true);
  // A handful of nuts has a set size, so it doesn't ask.
  assert.equal(readMeal('a handful of almonds').asks.length, 0);
});

test('misspelled foods are read, and a food it does not know asks and can be searched for', () => {
  assert.deepEqual(foods(readMeal('chikn nugets x6, brocoli, banna')), ['chicken-nuggets', 'broccoli', 'banana']);
  const r = readMeal('tteokbokki');
  assert.equal(r.lines[0].foodId, null);
  assert.equal(r.lines[0].needsSearch, true);
  assert.equal(r.lines[0].searchName, 'tteokbokki');
  assert.equal(r.notFood, true);
  assert.equal(r.asks[0].kind, 'food');
});

test('nothing that is food is notFood, like the AI\'s answer', () => {
  assert.equal(readMeal('').notFood, true);
  assert.equal(readMeal('went for a run').notFood, true);
  assert.equal(readMeal('went for a run').lines.length, 0);
  assert.equal(readMeal('chicken caesar wrap').notFood, false);
});

test('food that was not eaten is left out', () => {
  assert.deepEqual(foods(readMeal('coffee no sugar')), ['coffee']);
  assert.deepEqual(foods(readMeal('burger without the bun')), ['hamburger']);
});

test('calories typed for a food win', () => {
  const [bar] = readMeal('protein bar (210 cal, 20g protein)').lines;
  assert.equal(bar.kcal, 210);
  assert.equal(bar.protein, 20);
});

test('names with "and" in them stay one food', () => {
  assert.deepEqual(foods(readMeal('mac and cheese and a pb&j')), ['mac-and-cheese', 'pbj']);
  assert.deepEqual(foods(readMeal('coffee with half and half')), ['coffee', 'half-and-half']);
});

test('the meal name says what it is', () => {
  assert.equal(readMeal('for breakfast i had 3 eggs and 2 slices of bacon').mealName, 'Breakfast: eggs and bacon');
});

test('every line passes the app\'s own check', () => {
  const r = readMeal('2 eggs, 2 toast, 1 cup oatmeal, banana, 2 tbsp pb, greek yogurt, 6oz chicken, 1 cup rice, broccoli, 2 slices pizza');
  assert.equal(r.flaggedCount, 0);
});

test('maker names, flavors and dishes it should look up', () => {
  const ids = (t) => readMeal(t).lines.map((l) => l.foodId || 'search');
  assert.deepEqual(ids('land o lakes butter'), ['butter']);
  assert.deepEqual(ids('lays sour cream and onion'), ['potato-chips']);
  assert.deepEqual(ids('premier protein chocolate'), ['protein-drink']);
  assert.deepEqual(ids('onion bagel'), ['bagel']);
  assert.deepEqual(ids('egg and potato burrito'), ['burrito']);
  assert.deepEqual(ids('ham and swiss sandwich'), ['sandwich']);
  assert.deepEqual(ids('chapati'), ['naan']);
  assert.deepEqual(ids('pea milk'), ['search']);
  assert.deepEqual(ids('chicken adobo with rice'), ['search', 'white-rice']);
  assert.deepEqual(ids('100 g deli chicken and a burrito'), ['deli-turkey', 'burrito']);
});

test('each line says what to look up for full database numbers', () => {
  const [egg] = readMeal('2 eggs').lines;
  assert.deepEqual(egg.lookup, [egg.searchName]);
  assert.equal(egg.standIn, false);
  const [chapati] = readMeal('chapati').lines;
  assert.equal(chapati.standIn, true);
  assert.deepEqual(chapati.lookup, ['chapati', chapati.searchName]);
  const [typo] = readMeal('chiken breast').lines;
  assert.deepEqual(typo.lookup, [typo.searchName]);
});
