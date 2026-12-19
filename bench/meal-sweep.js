#!/usr/bin/env node
// The meal sweep: thousands of machine-made meals, from every food and every name in the list.
//
// Hand-written meals find a few weak spots at a time. This writes meals by rule instead, so every food gets the
// same chances: 1 to 4 foods each, joined the ways people join them (", ", " and ", " & ", " + ", new lines),
// each with one of these amounts:
//   none ("banana"), a unit it comes in ("2 slices of bread", "bread 2 slices"), grams ("150g rice",
//   "rice 150 g"), or ounces for solid food ("6 oz steak")
// and about a third of the names misspelled once (a letter dropped, doubled, swapped, or the key next door).
// A misspelling that comes out as close to another food's name as its own is left out: a person couldn't say
// which it meant either.
//
// The answer for each meal is the food it was made from and the grams the amount means in the food list,
// so it checks the reading, not the food numbers. Each different meal is counted once.
//
//   node bench/meal-sweep.js                 2,000 meals, seed 1
//   node bench/meal-sweep.js --seed 2        another set
//   node bench/meal-sweep.js --count 5000
//   node bench/meal-sweep.js --misses        list the meals it got wrong
//   node bench/meal-sweep.js --strict        exit with an error if any meal is wrong

import { readMeal } from '../src/index.js';
import { FOODS } from '../src/food/foods.js';
import { editDistance } from '../src/fuzzy.js';

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(name); return i === -1 ? d : Number(args[i + 1]); };
const SEED = opt('--seed', 1);
const COUNT = opt('--count', 2000);

function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const r = rng(SEED);
const pick = (a) => a[Math.floor(r() * a.length)];

// Names that stand alone well: no unit words, numbers, joining words or brand-only shorthand in them.
const BAD_NAME = /\d|%|&|\b(and|with|on|in|of|a|cup|cups|slice|glass|side|can|bottle|bowl|shot|scoop|piece|bar|stick|packet|pack|box|bag|serving|order|plate|pint|mug|roll|whole|small|medium|large|big|mini|tall|grande|venti|half|no|without|plain|fresh|frozen|cold|hot|leftover|light|lean|cooked|raw|dry|fried|grilled|baked|roasted|boiled|scrambled|steamed|toasted|smoked|sweet|regular|single|double)\b/;
const NUTRIENT_NAMES = new Set(['protein', 'sugar', 'fat', 'fiber', 'carbs']);
const NAMES = [];
const ownerOf = new Map();
for (const f of FOODS) {
  for (const raw of [f.name.toLowerCase(), ...f.aliases]) {
    const a = raw.toLowerCase().replace(/[()]/g, '').trim();
    if (!ownerOf.has(a)) ownerOf.set(a, new Set());
    ownerOf.get(a).add(f.id);
  }
}
for (const f of FOODS) {
  for (const raw of new Set([f.name.toLowerCase(), ...f.aliases])) {
    const a = raw.toLowerCase().replace(/[()]/g, '').trim();
    // Display names with brackets ("Protein shake (whey)") aren't typed that way, and a nutrient word with grams
    // ("30 g protein", "10 g sugar") is how much of that nutrient, not that food.
    if (BAD_NAME.test(a) || a.length < 3 || ownerOf.get(a).size > 1 || /'/.test(a) || /[()]/.test(raw) || NUTRIENT_NAMES.has(a)) continue;
    NAMES.push({ food: f, name: a });
  }
}

const NEAR = {
  q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij', i: 'uok', o: 'ipl', p: 'ol',
  a: 'qsz', s: 'adwz', d: 'sfe', f: 'dgr', g: 'fht', h: 'gjy', j: 'hku', k: 'jli', l: 'ko',
  z: 'asx', x: 'zsc', c: 'xvd', v: 'cbf', b: 'vng', n: 'bmh', m: 'nj',
};
const spots = (s) => [...s].map((c, i) => (/[a-z]/.test(c) ? i : -1)).filter((i) => i > 0);
const TYPOS = [
  (s) => { const i = pick(spots(s)); return s.slice(0, i) + s.slice(i + 1); },
  (s) => { const i = pick(spots(s)); return s.slice(0, i + 1) + s[i] + s.slice(i + 1); },
  (s) => { const ok = spots(s).filter((i) => /[a-z]/.test(s[i + 1] || '') && s[i] !== s[i + 1]); if (!ok.length) return null; const i = pick(ok); return s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2); },
  (s) => { const i = pick(spots(s)); const n = NEAR[s[i]]; if (!n) return null; return s.slice(0, i) + pick([...n]) + s.slice(i + 1); },
];
const flat = (s) => s.replace(/ /g, '');
const ALL = [...ownerOf.keys()];
/** A misspelling is fair when it's closer to its own food's names than to any other food's. */
function fair(typo, food) {
  const own = Math.min(...ALL.filter((a) => ownerOf.get(a).has(food.id)).map((a) => editDistance(flat(typo), flat(a))));
  if (own === 0) return false;
  return !ALL.some((a) => !ownerOf.get(a).has(food.id) && editDistance(flat(typo), flat(a)) <= own);
}

const SKIP_UNITS = new Set(['small', 'medium', 'large', 'xl', 'jumbo', 'mini', 'tall', 'grande', 'venti', 'half', 'pie', 'splash', 'drizzle', 'pinch', 'dash', 'spray', 'second', 'drop', 'dollop', 'squeeze', 'g', 'oz', 'lb', 'egg', 'shake', 'toast', 'liter', 'gallon', 'jug', 'loaf', 'entree', 'cherry', 'side', 'pastry', 'mushroom', 'meatball', 'nugget', 'shrimp', 'wing', 'thigh', 'breast', 'banana', 'apple', 'orange', 'potato', 'carrot', 'avocado', 'mango', 'almond', 'date', 'grape', 'berry', 'cookie', 'cracker', 'pancake', 'waffle', 'tortilla', 'muffin', 'donut', 'bagel', 'bun', 'burger', 'sandwich', 'burrito', 'taco', 'quesadilla', 'steak', 'fillet', 'chop', 'cake', 'cupcake', 'floret', 'sprout', 'leaf', 'head', 'block', 'clove', 'ear', 'cob', 'wedge', 'roll', 'strip', 'link', 'patty', 'spear', 'stalk', 'square', 'stack', 'sleeve', 'tallboy', 'pitcher', 'cone', 'basket', 'plate', 'bowl', 'handful', 'order', 'serving', 'cube', 'spoon', 'pouch', 'jar', 'carton', 'stick', 'bar', 'pat', 'mug', 'pint', 'shot']);
const UNIT_WORDS = { piece: ['piece', 'pieces'], slice: ['slice', 'slices'], cup: ['cup', 'cups'], tbsp: ['tbsp', 'tbsp'], tsp: ['tsp', 'tsp'], scoop: ['scoop', 'scoops'], can: ['can', 'cans'], bottle: ['bottle', 'bottles'], glass: ['glass', 'glasses'], container: ['container', 'containers'], packet: ['packet', 'packets'], box: ['box', 'boxes'], bag: ['bag', 'bags'], serving: ['serving', 'servings'] };
const AMOUNTS = [1, 2, 3, 0.5, 1.5];
const SAY = { 0.5: '1/2', 1.5: '1 1/2' };
const say = (n) => SAY[n] || String(n);
const LIQUID = (f) => f.ml !== undefined || ['glass', 'can', 'mug', 'shot', 'pint'].some((k) => f.portions[k] !== undefined && !f.portions.slice) || ['milkshake', 'soup', 'smoothie', 'protein-drink', 'chocolate-milk', 'coconut-water', 'kombucha'].includes(f.id);

function oneFood(used) {
  let n;
  for (let tries = 0; tries < 20; tries++) { n = pick(NAMES); if (!used.has(n.food.id)) break; }
  used.add(n.food.id);
  let name = n.name;
  if (r() < 0.33 && flat(name).length >= 5) {
    const t = pick(TYPOS)(name);
    if (t && t !== name && fair(t, n.food)) name = t;
  }
  const f = n.food;
  const units = Object.keys(f.portions).filter((u) => UNIT_WORDS[u] && f.portions[u] > 0);
  const kind = pick(['none', 'unit', 'unit', 'grams', 'ounces']);
  if (kind === 'unit' && units.length) {
    const u = pick(units);
    const a = pick(AMOUNTS);
    const word = UNIT_WORDS[u][a > 1 ? 1 : 0];
    const text = pick([`${say(a)} ${word} of ${name}`, `${say(a)} ${word} ${name}`, `${name} ${say(a)} ${word}`]);
    return { text, food: f.id, grams: Math.round(a * f.portions[u] * 10) / 10 };
  }
  if (kind === 'grams') {
    const g = pick([30, 50, 100, 150, 200, 250, 300]);
    return { text: pick([`${g}g ${name}`, `${g} g ${name}`, `${name} ${g}g`, `${g} grams of ${name}`]), food: f.id, grams: g };
  }
  if (kind === 'ounces' && !LIQUID(f)) {
    const oz = pick([2, 4, 6, 8]);
    return { text: pick([`${oz}oz ${name}`, `${oz} oz ${name}`, `${name} ${oz} oz`]), food: f.id, grams: Math.round(oz * 28.35 * 10) / 10 };
  }
  return { text: name, food: f.id, grams: null };
}

const JOIN = [', ', ', ', ' and ', ' & ', ' + ', '\n', ', '];
const meals = new Map();
for (let tries = 0; meals.size < COUNT && tries < COUNT * 20; tries++) {
  const used = new Set();
  const parts = Array.from({ length: 1 + Math.floor(r() * 4) }, () => oneFood(used));
  let text = parts[0].text;
  for (let i = 1; i < parts.length; i++) text += pick(JOIN) + parts[i].text;
  if (!meals.has(text)) meals.set(text, parts);
}

let right = 0;
let oneTap = 0;
const misses = [];
for (const [text, parts] of meals) {
  const res = readMeal(text);
  const why = [];
  if (res.lines.length !== parts.length) why.push(`${res.lines.length} lines for ${parts.length}`);
  let tappable = why.length === 0;
  parts.forEach((p, i) => {
    const l = res.lines[i];
    if (!l) return;
    if (l.foodId !== p.food) {
      why.push(`${l.foodId} for ${p.food}`);
      const ask = res.asks.find((a) => a.line === i && a.kind === 'food');
      if (!ask || !ask.choices.some((c) => c.foodId === p.food)) tappable = false;
      return;
    }
    if (p.grams === null ? l.confidence !== 0.3 : !(Math.abs(l.grams - p.grams) <= Math.max(1, p.grams * 0.01))) {
      why.push(`${p.food}: ${l.grams} g for ${p.grams === null ? 'a normal portion' : `${p.grams} g`}`);
      tappable = false;
    }
  });
  if (!why.length) right++;
  else { if (tappable) oneTap++; misses.push({ text, why }); }
}

const n = meals.size;
console.log(`Meal sweep (seed ${SEED}): ${n} different machine-made meals, ${[...meals.values()].reduce((s, p) => s + p.length, 0)} foods`);
console.log(`  Meals read exactly right: ${right}/${n} (${((100 * right) / n).toFixed(1)}%)`);
console.log(`  Right or one tap away (the right food is in its "Which food is...?" choices): ${right + oneTap}/${n} (${((100 * (right + oneTap)) / n).toFixed(1)}%)`);
if (args.includes('--misses')) for (const m of misses) console.log(`\n  ✗ ${JSON.stringify(m.text)}\n    ${m.why.join('\n    ')}`);
if (args.includes('--strict') && misses.length) process.exit(1);
