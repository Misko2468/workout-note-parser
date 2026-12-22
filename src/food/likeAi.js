// The meal reader as a drop-in for the Aurochs app's "describe what you ate" AI call.
//
// readMealLikeAi(text) gives back exactly what the app's server sends for kind 'describe' (the fields made by
// sanitisePlateReply in the app's functions/nutritionP2.js), or null when the meal should go to the AI as it
// does today. The app shows the lines the same way and logs them the same way (linesToFoods, source QuickAdd),
// so nothing about the app's data changes: only who wrote the lines.
//
// It hands the meal to the AI (null) when:
//   - any food isn't one of its foods (the AI would estimate it; the reader won't make numbers up),
//   - any food was typed by a name the list only treats as close ("chapati" read as naan), so its numbers could
//     differ from the AI's,
//   - it isn't sure which food was meant ("Which food is ...?"),
//   - the app isn't in English (the AI writes names in the person's language),
//   - nothing in it reads as food.
// An amount it isn't sure of ("some rice") gets a normal portion at low confidence, as the AI is told to do.

import { readMeal, COOKING_FAT_CHOICES } from './readMeal.js';
import { FOODS } from './foods.js';
import { FIRST_NAMES } from './first-names.js';

const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]));
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
const wordsOf = (t) => norm(t).split(' ').filter((w) => w.length >= 3).map(stem);

/**
 * Is the food typed the list food itself, and not a close stand-in? True when what they typed shares a word with
 * the food's own name ("honey ham" and ham, "kerrygold butter" and butter), or is one of the names the food had in
 * the first hand-written list ("coke" for soda). "chapati" read as naan, or "misir wot" read as lentils, is not.
 */
export function isSameFood(line) {
  const food = FOOD_BY_ID.get(line.foodId);
  if (!food) return false;
  const typed = norm(line.typed);
  if ((FIRST_NAMES[food.id] || []).map(norm).includes(typed)) return true;
  const own = new Set([food.name, food.searchName, food.id.replace(/-/g, ' ')].flatMap(wordsOf));
  return wordsOf(typed).some((w) => own.has(w));
}

/** The units the app keeps on a line (LINE_UNITS in the app's functions/nutritionP2.js). */
export const APP_UNITS = new Set(['g', 'ml', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'serving', 'oz', 'handful', 'bowl', 'glass', 'can', 'bar', 'egg']);
const COUNT_UNITS = new Set(['link', 'patty', 'strip', 'fillet', 'spear', 'stalk', 'ear', 'cob', 'wedge', 'square', 'breast', 'thigh', 'wing',
  'nugget', 'sprout', 'berry', 'cake', 'floret', 'clove', 'leaf', 'head', 'block', 'chop', 'stick', 'cube', 'whole', 'tender', 'roll', 'shot']);

/** One reader line -> the app's line fields, in the app's order, and nothing else. */
function appLine(l, i) {
  let unit = String(l.unit || '').toLowerCase();
  let amount = l.amount;
  if (unit === 'floz' || unit === 'fl oz') { amount = Math.round(amount * 29.57); unit = 'ml'; }
  else if (unit === 'lb') { amount = l.grams; unit = 'g'; }
  else if (unit === 'kg') { amount = l.grams; unit = 'g'; }
  else if (!APP_UNITS.has(unit)) unit = COUNT_UNITS.has(unit) ? 'piece' : 'serving';
  return {
    id: `l${i + 1}`,
    name: l.name,
    searchName: l.searchName,
    amount,
    unit,
    grams: l.grams,
    kcal: l.kcal,
    protein: l.protein,
    carbs: l.carbs,
    fat: l.fat,
    fiber: l.fiber,
    sugar: l.sugar,
    sodium: l.sodium,
    confidence: l.confidence,
    needsCookingFat: l.needsCookingFat,
    check: l.check,
  };
}

/**
 * @param {string} text what they typed
 * @param {{ language?: string }} [opts] the app's language code ('en' by default)
 * @returns {null | { mealName, lines, totals, flaggedCount, askCookingFat, cookingFatLikely, notFood, cookingFatChoices }}
 */
export function readMealLikeAi(text, opts = {}) {
  const lang = String(opts.language || 'en').toLowerCase();
  if (!lang.startsWith('en')) return null;
  const r = readMeal(text);
  if (r.notFood || !r.lines.length) return null;
  if (r.lines.some((l) => l.needsSearch || !l.foodId)) return null;
  if (r.asks.some((a) => a.kind !== 'amount')) return null;
  if (!r.lines.every(isSameFood)) return null;
  const lines = r.lines.map(appLine);
  const anyCooked = lines.some((l) => l.needsCookingFat);
  return {
    mealName: r.mealName,
    lines,
    totals: r.totals,
    flaggedCount: lines.filter((l) => l.check.flagged).length,
    askCookingFat: anyCooked,
    cookingFatLikely: anyCooked,
    notFood: false,
    cookingFatChoices: COOKING_FAT_CHOICES,
  };
}
