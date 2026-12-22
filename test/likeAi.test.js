import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMealLikeAi, APP_UNITS } from '../src/index.js';

const APP_LINE_KEYS = ['id', 'name', 'searchName', 'amount', 'unit', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'confidence', 'needsCookingFat', 'check'];
const APP_REPLY_KEYS = ['mealName', 'lines', 'totals', 'flaggedCount', 'askCookingFat', 'cookingFatLikely', 'notFood', 'cookingFatChoices'];

test('a meal it reads comes back with exactly the fields the app gets from the AI', () => {
  const r = readMealLikeAi('2 eggs, toast with butter, coffee with milk');
  assert.deepEqual(Object.keys(r), APP_REPLY_KEYS);
  assert.equal(r.lines.length, 5);
  for (const l of r.lines) {
    assert.deepEqual(Object.keys(l), APP_LINE_KEYS);
    assert.ok(APP_UNITS.has(l.unit), l.unit);
  }
  assert.equal(r.askCookingFat, true);
});

test('a food it would only stand in for, or doesn\'t know, goes to the AI', () => {
  assert.equal(readMealLikeAi('chapati'), null);
  assert.equal(readMealLikeAi('misir wot'), null);
  assert.equal(readMealLikeAi('kimchi jjigae'), null);
  assert.equal(readMealLikeAi('2 eggs and chapati'), null);
});

test('the same food by another name is read: coke, honey ham', () => {
  assert.equal(readMealLikeAi('coke').lines[0].name.toLowerCase(), 'coke');
  assert.ok(readMealLikeAi('honey ham 3 slices'));
});

test('an app in another language goes to the AI, which writes names in that language', () => {
  assert.equal(readMealLikeAi('2 eggs', { language: 'es' }), null);
  assert.ok(readMealLikeAi('2 eggs', { language: 'en-US' }));
});

test('an amount it isn\'t sure of is a normal portion at low confidence, as the AI is told', () => {
  const r = readMealLikeAi('some rice');
  assert.equal(r.lines[0].confidence, 0.3);
});
