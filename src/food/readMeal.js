/**
 * Turns what someone typed they ate ("2 eggs, toast with butter, coffee with milk") into food diary lines,
 * with no AI. It gives back the same shape the Aurochs app makes from the AI's answer for "Describe what you
 * ate", so the app can show it in the same editable lines:
 *
 *   { mealName, lines: [{ id, name, searchName, amount, unit, grams, kcal, protein, carbs, fat, fiber, sugar,
 *     sodium, confidence, needsCookingFat, check }], totals, flaggedCount, askCookingFat, cookingFatLikely,
 *     notFood, cookingFatChoices }
 *
 * plus what the AI never said:
 *   - foodId on every line it knows (null when it doesn't, with needsSearch: true and the words to look up)
 *   - asks: the questions it would rather ask than guess. "Which food is 'chikn nugs'?" with the closest foods,
 *     and "How much rice?" for an amount like "some" or "a bowl of" that a food has no set size for.
 *   - sure: true when every food and every amount was read without a guess.
 *
 * The rules the AI was given are kept: amounts typed are used; with none, a normal single portion is used and
 * the line says so (confidence 0.3). Butter, oil, sugar or milk that was added ("toast with butter", "coffee with
 * milk") is a line of its own. Oil or butter for cooking that wasn't typed is never added: a line that is usually
 * cooked in it (fried eggs, stir fry, an omelette) is marked needsCookingFat, and the app asks how much.
 */
import { FOODS, FOOD_BY_ID, COOKING_FATS } from './foods.js';
import { COMMON_WORDS } from './common-words.js';
import { editDistance } from '../fuzzy.js';
import { BRAND_NAMES, SEARCH_NAMES } from './names.js';

/** The units the app's lines can show (functions/nutritionP2.js LINE_UNITS). */
export const LINE_UNITS = new Set(['g', 'ml', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'serving', 'oz', 'handful', 'bowl', 'glass', 'can', 'bar', 'egg']);

/** Oil or butter per level spoon, the same numbers the app's server sends (cookingFatChoices). */
export const COOKING_FAT_CHOICES = [
  { id: 'oil', searchName: 'olive oil', gramsPerTbsp: 13.5, gramsPerTsp: 4.5, per100: { kcal: 884, protein: 0, carbs: 0, fat: 100 } },
  { id: 'butter', searchName: 'butter, salted', gramsPerTbsp: 14.2, gramsPerTsp: 4.7, per100: { kcal: 717, protein: 0.9, carbs: 0.1, fat: 81.1 } },
];

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** One spelling for singular and plural: "berries" and "berry" -> "berri", "eggs" -> "egg", "cookies" -> "cooki". */
export function canon(w) {
  if (!w || /\d/.test(w)) return w;
  let x = w;
  if (x.length > 3 && /ies$/.test(x)) x = x.slice(0, -3) + 'i';
  else if (x.length > 3 && /(ch|sh|x|ss|z)es$/.test(x)) x = x.slice(0, -2);
  else if (x.length > 3 && /oes$/.test(x)) x = x.slice(0, -2);
  else if (x.length > 3 && /s$/.test(x) && !/(ss|us|is)$/.test(x)) x = x.slice(0, -1);
  if (/y$/.test(x) && x.length > 2) x = x.slice(0, -1) + 'i';
  else if (/ie$/.test(x)) x = x.slice(0, -1);
  return x;
}

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  couple: 2, dozen: 12, single: 1, double: 2, triple: 3, pair: 2,
};
const TENS = new Set(['twenty', 'thirty', 'forty', 'fourty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);

/** "few", "some", "a bit": a vague amount. The level is how much it says, against a normal portion. */
const VAGUE = {
  some: 1, few: 1, several: 1.5, bunch: 1.5, little: 0.5, bit: 0.5, bite: 0.25, sip: 0.25, taste: 0.25, smidge: 0.25,
  touch: 0.25, lot: 2, lots: 2, plenty: 2, ton: 2, tons: 2, load: 2, loads: 2, heap: 2, more: 1, extra: 1, enough: 1,
  any: 1, portion: 1, abit: 0.5, alittle: 0.5, alot: 2, coupla: 1, handfull: 1,
};

const VAGUE_C = Object.fromEntries(Object.entries(VAGUE).map(([k, v]) => [canon(k), v]));

/** Unit words (in their canon spelling) -> the unit. */
const UNIT_WORDS = {
  g: 'g', gram: 'g', gramm: 'g', gr: 'g', grm: 'g', grams: 'g', gms: 'g', gm: 'g',
  kg: 'kg', kilo: 'kg', kilogram: 'kg', kgs: 'kg',
  oz: 'oz', ounce: 'oz', ozs: 'oz', onz: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb',
  ml: 'ml', mls: 'ml', milliliter: 'ml', millilitre: 'ml',
  l: 'l', liter: 'l', litre: 'l', ltr: 'l',
  cup: 'cup', c: 'cup', cupful: 'cup',
  tbsp: 'tbsp', tablespoon: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', tbsps: 'tbsp', tblsp: 'tbsp', tbspn: 'tbsp', tbsp_: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', tsps: 'tsp', tspn: 'tsp',
  scoop: 'scoop', scoopful: 'scoop', scoopfull: 'scoop', scop: 'scoop',
  slice: 'slice', slc: 'slice', sliceof: 'slice',
  piece: 'piece', pc: 'piece', pcs: 'piece', count: 'piece', ct: 'piece', cnt: 'piece', pce: 'piece', peice: 'piece', item: 'piece', whole: 'whole', entire: 'whole',
  can: 'can', tin: 'can',
  bottle: 'bottle', btl: 'bottle',
  glass: 'glass',
  bowl: 'bowl', bowlful: 'bowl',
  plate: 'plate', plateful: 'plate',
  handful: 'handful', handfull: 'handful', hand: 'handful',
  bar: 'bar',
  packet: 'packet', pkt: 'packet', sachet: 'packet', pack: 'pack', package: 'pack', pkg: 'pack',
  container: 'container', tub: 'container', cup_: 'container',
  serving: 'serving', serve: 'serving', svg: 'serving', portion: 'serving',
  splash: 'splash', dash: 'dash', drizzle: 'drizzle', pinch: 'pinch', dollop: 'dollop', squeeze: 'squeeze', spray: 'spray', squirt: 'squeeze', drop: 'drop',
  spoon: 'spoon', spoonful: 'spoon', spoonfull: 'spoon',
  pint: 'pint', pt: 'pint', shot: 'shot', mug: 'mug', pat: 'pat', stick: 'stick', link: 'link', patti: 'patty', patty: 'patty',
  strip: 'strip', fillet: 'fillet', filet: 'fillet', spear: 'spear', stalk: 'stalk', ear: 'ear', cob: 'cob', wedge: 'wedge',
  square: 'square', sleeve: 'sleeve', box: 'box', bag: 'bag', pouch: 'pouch', jar: 'jar', carton: 'carton', order: 'order',
  side: 'side', stack: 'stack', cube: 'cube', gallon: 'gallon', gal: 'gallon', head: 'head', block: 'block', clove: 'clove',
  leaf: 'leaf', cone: 'cone', floret: 'floret', tallboy: 'tallboy', pitcher: 'pitcher', chop: 'chop', fl: 'fl', lit: 'l',
};

/** Size words -> a size key a food's portions may have, and the factor used when it has none. */
const SIZE_WORDS = {
  small: ['small', 0.75], sm: ['small', 0.75], smal: ['small', 0.75], mini: ['mini', 0.5], little: null,
  medium: ['medium', 1], med: ['medium', 1], regular: ['medium', 1], reg: ['medium', 1], normal: ['medium', 1], average: ['medium', 1], avg: ['medium', 1],
  large: ['large', 1.5], lg: ['large', 1.5], big: ['large', 1.5], larg: ['large', 1.5], huge: ['large', 2], giant: ['large', 2], massive: ['large', 2],
  jumbo: ['jumbo', 1.5], xl: ['xl', 1.3], xxl: ['xl', 1.5], tall: ['tall', 1], grande: ['grande', 1], venti: ['venti', 1],
};

/** How it was cooked. yes: usually in oil or butter (the app asks how much). no: never. */
const METHODS = {
  fried: 'yes', fry: 'yes', pan: 'yes', panfried: 'yes', sauteed: 'yes', saute: 'yes', sauted: 'yes', scrambled: 'yes', scramble: 'yes',
  seared: 'yes', stirfried: 'yes', stir: 'yes', fried_: 'yes', sunnyside: 'yes', overeasy: 'yes', easy: 'yes',
  boiled: 'no', poached: 'no', steamed: 'no', grilled: 'no', baked: 'no', broiled: 'no', microwaved: 'no', nuked: 'no',
  raw: 'no', smoked: 'no', air: 'no', airfried: 'no', airfryer: 'no', dry: 'no', nonstick: 'no', bbq: 'neutral', roasted: 'neutral',
  toasted: 'neutral', cooked: 'neutral', blackened: 'neutral', softboiled: 'no', hardboiled: 'no', uncooked: 'no',
};
const METHOD_NAME = { fried: 'Fried', scrambled: 'Scrambled', poached: 'Poached', boiled: 'Boiled', grilled: 'Grilled', baked: 'Baked', steamed: 'Steamed', roasted: 'Roasted', sauteed: 'Sauteed', seared: 'Seared', smoked: 'Smoked', broiled: 'Broiled' };

/** Another food when cooked this way: "boiled eggs" are hard-boiled eggs, "dry rice" is rice weighed dry. */
const METHOD_FOOD = {
  egg: { boiled: 'hard-boiled-egg', hardboiled: 'hard-boiled-egg', softboiled: 'hard-boiled-egg', poached: 'hard-boiled-egg' },
  'white-rice': { raw: 'white-rice-dry', dry: 'white-rice-dry', uncooked: 'white-rice-dry' },
  pasta: { raw: 'pasta-dry', dry: 'pasta-dry', uncooked: 'pasta-dry' },
};

const MEAL_WORDS = { breakfast: 'Breakfast', brekkie: 'Breakfast', brekky: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', supper: 'Dinner', brunch: 'Brunch', snack: 'Snack', dessert: 'Dessert', desert: 'Dessert', preworkout_meal: 'Pre-workout', postworkout_meal: 'Post-workout' };

/** Words that carry nothing for the food diary. */
const FILLER = new Set(('shaker shreds bulk bottomless stadium ballpark thin crust shoestring creamey crunchey halfs stuf steamfresh folded seedless chunks chunk sheets sheet double scratch appetizer appetizers monday tuesday wednesday thursday friday saturday sunday browned drained flavor flavored mens womens tri color aluminum rich jumbo crumbled shredded grated melted toasted warmed reheated minced unsweet pearls prep ripe overripe freezer sparkling i ive im me we my our had have has having ate eaten eat eating drank drink drinking got grabbed grab made make ordered ' +
  'snacked snacking finished for the a an of today tonight yesterday this that morning afternoon evening night then also just only too as ' +
  'well like about around approx approximately roughly maybe probably prob ish kinda sorta at pm am noon oclock time before after during ' +
  'meal breakfast brekkie brekky lunch dinner supper brunch snack dessert desert pre post workout gym training session ' +
  'plain fresh homemade organic leftover leftovers frozen cold hot warm nice delicious yummy tasty healthy sliced chopped diced cubed ' +
  'cooked lean skinless boneless crispy crunchy creamy spicy mild unsweetened sweetened salted unsalted lightly heavily light ' +
  'glutenfree fatfree lowfat reducedfat nosugaradded zerocalorie vegetarian protein_ high low reduced zero calorie calories cal cals kcal ' +
  'starbucks dunkin mcdonald mcdonalds wendi wendys chipotle panera costco kirkland trader joe joes walmart great value brand ' +
  'pan skillet oven microwave airfryer grill stove bowl_ quick some_ from out home work office car my_ mom moms dad dads ' +
  'it its was were is are be been with_ to into up down off over left right fast quickly slowly another other each per every ' +
  'usual normal regular typical same again second seconds thirds cup_ serving_ plus_ total all both ok okay yeah yes lol haha ' +
  'mixed_ topped toppings topping side_ kind sort type little_ big_ couple_ fruit_ thing things stuff food foods meal_ ate_ ' +
  'just_ around_ roughly_ breakfast_ in_ on_ by while watching after_ before_ nothing_ cheat day').split(/\s+/).map(canon));

/** A chunk that is only about not eating: "fasted", "nothing yet". */
const NOT_FOOD_WORDS = new Set(['nothing', 'none', 'fasted', 'fasting', 'fast', 'skipped', 'skip', 'na', 'n/a', 'nada', 'zilch', 'ran', 'run', 'walked', 'walk', 'slept', 'lifted', 'went', 'go', 'going', 'did', 'done', 'felt', 'feel', 'feeling', 'good', 'bad', 'great', 'hungry', 'full', 'tired', 'stuffed', 'yet', 'anything', 'something', 'idk', 'dunno', 'forgot', 'remember', 'think', 'eaten', 'jog', 'jogged', 'swim', 'lift', 'cardio', 'run_'].map(canon));

/** Join words. Hard: a comma, a full stop, a new line (resets what "with" was attached to). Soft: and / with / on / in. */
const SOFT = { and: 'and', with: 'with', w: 'with', plus: 'and', or: 'and', then: 'then', also: 'then', on: 'on', in: 'in', topped: 'with', alongside: 'and', along: 'and', inside: 'in', into: 'in', over: 'on', atop: 'on' };
const NEGATE = new Set(['no', 'without', 'minus', 'hold', 'nix', 'skip', 'skipped', 'not', 'zero_']);

// ---------------------------------------------------------------------------
// The food index
// ---------------------------------------------------------------------------

/** A name's key: the same words, joined and spelled the way a typed meal's are ("fat free milk" -> "fatfree milk"). */
function keyOf(s) {
  const toks = tidy(s).split(/\s+/).filter(Boolean).map((r) => ({ r, w: r, c: canon(r) }));
  joinPhrases(toks);
  return toks.map((t) => t.c).join(' ');
}
const rawOf = (s) => tidy(s).replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

function buildFoodIndex(foods) {
  const exact = new Map();       // canon words joined -> { food, alias }
  const entries = [];            // for close matches
  let longest = 1;
  for (const food of foods) {
    const names = [food.name, ...food.aliases];
    for (const raw of names) {
      const key = keyOf(raw);
      if (!key) continue;
      const n = key.split(' ').length;
      longest = Math.max(longest, n);
      if (!exact.has(key)) exact.set(key, { food, alias: raw });
      const raw0 = rawOf(raw);
      entries.push({ key, flat: key.replace(/ /g, ''), raw: raw0.replace(/ /g, ''), rawWords: raw0.split(' '), words: n, food });
      // The same name with its joined words apart ("sugar free red bull"), for close matches of a misspelled join.
      const apart = tidy(raw).split(/\s+/).filter(Boolean).map(canon).join(' ');
      if (apart !== key) entries.push({ key: apart, flat: apart.replace(/ /g, ''), raw: raw0.replace(/ /g, ''), rawWords: raw0.split(' '), words: apart.split(' ').length, food });
    }
  }
  return { exact, entries, longest };
}

let DEFAULT_INDEX = null;
/** Foods it knows it doesn't have: read as a name, then sent to search. */
const SEARCH_FOODS = SEARCH_NAMES.map((n) => ({ id: `search:${n}`, name: n, aliases: [], search: true }));
const defaultIndex = () => (DEFAULT_INDEX ||= buildFoodIndex([...FOODS, ...SEARCH_FOODS]));

// ---------------------------------------------------------------------------
// Cleaning and splitting the text
// ---------------------------------------------------------------------------

const FRACTIONS = { '½': ' 1/2', '¼': ' 1/4', '¾': ' 3/4', '⅓': ' 1/3', '⅔': ' 2/3', '⅛': ' 1/8' };

/** Lower case, plain letters, numbers apart from their units ("200g" -> "200 g"), and separators made tokens. */
function tidy(text) {
  let t = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  t = t.replace(/[½¼¾⅓⅔⅛]/g, (m) => FRACTIONS[m]);
  t = t.replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"').replace(/×/g, 'x').replace(/[–—]/g, '-');
  t = t.replace(/\bw\/o\b/g, ' without ').replace(/\bw\//g, ' with ').replace(/\bn'\b/g, ' and ').replace(/'n'/g, ' and ');
  t = t.replace(/(\w)'(s|ll|ve|re|d|t|m)\b/g, '$1$2').replace(/'/g, '');
  t = t.replace(/&/g, ' and ').replace(/\+/g, ' plus ');
  t = t.replace(/(\d),(\d{3})\b/g, '$1$2');                      // 1,000 ml
  t = t.replace(/(\d)\s*%/g, '$1%');
  t = t.replace(/([a-z])-([a-z])/g, '$1 $2').replace(/([a-z])-([a-z])/g, '$1 $2');
  t = t.replace(/(\d)-(?=[a-z])/g, '$1 ').replace(/([a-z])-(?=\d)/g, '$1 ');
  t = t.replace(/~/g, ' about ');
  t = t.replace(/(\d)(?=(?:g|gr|grams?|gms?|kgs?|kilos?|oz|ozs|lbs?|ml|mls|l|ltr|liters?|litres?|cups?|tbsps?|tsps?|tbs|pcs?|slices?|scoops?|x|cal|cals|kcal|calories|servings?|pieces?|eggs?|shots?|cans?|bottles?|glass(?:es)?|bars?|s)\b)/g, '$1 ');
  t = t.replace(/\bx(\d)/g, 'x $1');
  t = t.replace(/(\d+)\s*(am|pm)\b/g, ' ');                         // times of day
  t = t.replace(/\b\d{1,2}:\d{2}\b/g, ' ');
  t = t.replace(/(\d)\.(\d)/g, '$1§$2');                             // keep decimals through the next line
  t = t.replace(/[.,;:!?()[\]{}|\n\r\t"•*#]+/g, ' , ').replace(/§/g, '.');
  t = t.replace(/(^|\s)\/(\s|$)/g, ' , ').replace(/([a-z])\/([a-z])/g, '$1 , $2');
  t = t.replace(/(^|\s)-+(\s|$)/g, ' , ');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Dishes whose name says two foods, or a food with a part it already has, written out the way the rest of the
 * reader reads them: "chicken and waffles" is fried chicken and waffles, "a chili dog" is a hot dog with chili,
 * "fried rice with egg" is fried rice (the egg is in it), "buttered toast" is toast with butter.
 */
const REWRITES = [
  [/\b(?<!fried )chicken (and|n) waffles?\b/g, 'fried chicken and waffles'],
  [/\bfish (and|n) chips\b/g, 'fried fish and fries'],
  [/\bchili ?dogs\b/g, 'hot dogs with chili'],
  [/\bchili ?dog\b/g, 'hot dog with chili'],
  [/\b(peanut butter|pb|almond butter|nutella) sandwich(es)?\b/g, '$1 on bread'],
  [/\b(?<!(?:turkey|salmon|veggie|bison|elk|beyond|impossible|black bean|chicken) )(sloppy joes?|hot ?dogs?|hamburgers?|cheeseburgers?|burgers?|brats?|bratwursts?) (with|on) (an? )?(hot dog |hamburger |burger |brioche |potato )?buns?\b/g, '$1'],
  [/\b(fried rice|mcmuffins?|egg mcmuffins?|sausage mcmuffins?) with (an? |1 )?eggs?\b/g, '$1'],
  // A flavored oatmeal is the instant kind ("peaches and cream oatmeal", "apples and cinnamon oatmeal").
  [/\b(?:map\w* (?:and|n|&) brown sugar|apples? (?:and|n|&) cinnamon|peach(?:es)? (?:and|n|&) cream|strawberr\w* (?:and|n|&) cream|cinnamon (?:and|n|&) spice|blueberr\w* (?:and|n|&) cream) (?:instant )?oatmeal\b/g, 'instant oatmeal'],
  // Flavor names with "and" in them say which kind, not more foods ("lays sour cream and onion", "cookies and cream
  // protein shake"), so they're dropped next to the food.
  [/\b(sour cream (and|n) onion|salt (and|n) vinegar|sweet (and|n) salty|cheddar (and|n) sour cream|cinnamon sugar|salt (and|n) pepper(?= (chips|pistachios|cashews|almonds|kettle))|map\w* (?:and|n|&) brown sugar|apples? (?:and|n|&) cinnamon|peach(?:es)? (?:and|n|&) cream|strawberr\w* (?:and|n|&) cream|cinnamon (?:and|n|&) spice|oats (?:and|n|&) (?:honey|dark chocolate)|sweet (?:and|n|&) creamy|spic\w* sweet chili|flamin\w* hot(?: nacho)?|honey mustard (?:and|n|&) onion|(?:dark chocolate )?nuts (?:and|n|&) sea salt|honey roasted|sea salt(?: (?:and|n|&) vinegar)?(?= (?:chips|kettle|pringles|popchips|almonds|cashews|pistachios|crackers|caramel|dark chocolate|peanuts|nuts|popcorn))|(?<=(?:chips|popchips|pringles|kettle|almonds|crackers|nuts|popcorn) )sea salt(?: (?:and|n|&) vinegar)?|cool ranch|nacho cheese(?= (?:doritos|chips|tortilla chips|pringles|cheetos)))\b/g, (m, ...a) => (a[a.length - 1].replace(m, '').trim() ? ' ' : m)],
  [/\b((?:hamburger |hot dog |burger |slider )?buns?|pitas?|pita bread|naan|bagels?|tortillas?|wraps?|english muffins?|pasta|crackers?|couscous) (whole wheat|wheat|whole grain|multigrain)\b/g, '$2 $1'],
  [/\beggs? in (a|the) (hole|basket)\b/g, 'egg and toast'],
  [/\b(\d+|two|three|four|2|3) eggs? ((?:cheese |ham |veggie |western |denver |spinach |mushroom )?(omelet|omelette|omlet|omelets|omelettes))\b/g, '$2'],
  [/\b(pb|peanut butter|almond butter) (and|n) (honey|banana|bananas|nutella) sandwich(es)?\b/g, '$1 and $3 on bread'],
  [/\ba la mode\b/g, 'with ice cream'],
  [/\b(?:fettuccine |fettucine )?alfredo (?:with|w) chicken\b/g, 'chicken alfredo'],
  [/\b(burgers?|hamburgers?|cheeseburgers?) (no|without) buns?\b/g, 'burger patty'],
  [/\bon the rocks\b/g, ' '],
  [/\b(margaritas?|whiskey|bourbon|scotch|vodka|tequila|old fashioned)((?: [a-z]+)?) rocks\b/g, '$1$2'],
  [/\btaco tuesday\b(?= (?!plate|platter|combo|meal|dinner)[a-z])/g, ' '],
  [/\b(oreos?|fig newtons?|nutter butters?|chips ahoy|biscoff)((?: [a-z]+){0,2}) (\d+) cookies?\b/g, '$3 $1$2'],
  [/\bsilk (?:(?:unsweetened|original|vanilla|light|plain) )*(almond|oat|soy|cashew|coconut)\b(?=$|[,.]| (?:and|with|w|plus|&|n|in|for|unsweetened|original|vanilla|\d)\b)/g, 'silk $1 milk'],
  [/\bspa?g+h?e+t+i+\b/g, 'spaghetti'],
  [/\b(meatballs?|pasta|spaghetti|noodles|ravioli|penne|ziti) (and|with|w|in|n) sauce\b/g, '$1 $2 marinara'],
  [/\bpickled (okra|beets|onions|red onions|carrots|cucumbers?|jalapenos)\b/g, '$1'],
  [/\bhot water cornbread\b/g, 'cornbread'],
  [/\b(?:honey|maple|brown sugar|miso|teriyaki|balsamic|bourbon) glazed\b(?= [a-z])|(?<=[a-z] )(?:honey|maple|brown sugar|miso|balsamic) glazed\b/g, ' '],
  [/\b([a-z]+) de (?:pollo|res|carne|queso|cerdo|pescado|camaron|camarones|frijol|lengua|asada|papa|harina|maiz)\b/g, (m, w) => (/^(tortillas?|caldo|torta|sopa|tacos?|empanadas?|tamales?|tostadas?|enchiladas?|quesadillas?|burritos?|flautas?|gorditas?|sopes?|pupusas?)$/.test(w) ? w : m)],
  [/\b(\d+) balls\b/g, '$1 piece'],
  [/\bfoot ?long (hot ?dogs?|coneys?|chili dogs?|corn dogs?)\b/g, '$1'],
  [/\bbig as (?:yo|your|ur) face\b/g, ' '],
  [/\b(?:whiz|wiz) (?:wit|witout|without|with)\b|\bwit(?:out)?$/g, ' '],
  [/\b(?:ny|new york) style (cheese |pepperoni )?(?:slice|pizza)\b/g, 'ny style $1pizza'],
  [/\bpep+er+on+i slice\b/g, 'pepperoni pizza slice'],
  [/\b(\d+) fingers?\b(?! (?:of|lime|sandwich))/g, '$1 chicken fingers'],
  [/\bfor (?:tacos|chili|spaghetti|burgers?|lasagna|meatloaf|the tacos|taco night)\b/g, ' '],
  [/\b(pretzels?|nachos|fries|tots|tater tots|chips) (with|w|and|n|&) cheese\b(?! ?(?:burger|steak|sticks?|curds|crackers))/g, '$1 $2 cheese sauce'],
  [/\btaco tuesday (plate|platter|combo|dinner)\b/g, 'taco $1'],
  [/\bwings (?:and|n|&) things\b/g, 'wings and things combo'],
  [/\b(?:drive ?thru|drive ?through)\b|\bon (?:the|my) way (?:home|to work|to school|back)\b|\bduring lent\b|\bbefore (?:bed|bedtime|sleep|my run|the gym|work|class)\b|\bsplit (?:\d+|two|three|four) ways\b/g, ' '],
  [/\b(?:snack|fun|family|party|share|sharing|king|travel) size\b/g, ' '],
  [/\b7 ?(?:eleven|11)\b/g, ' '],
  [/\bsprouts (?:bulk|market|farmers market)\b/g, ' '],
  [/\bslices? of (?:plain )?(cheese|pepperoni)(?= from)/g, 'slice of $1 pizza'],
  [/\bhouse (red|white)\b/g, '$1 wine'],
  [/\b(hot pockets?) [a-z]+(?: (?:and|n|&) (?!(?:a|an|the|some|my|2|two)\b)[a-z]+)?\b/g, '$1'],
  [/\b(weetabix|biscoff|graham crackers?) (\d+) (?:biscuits?|crackers?|cookies?|sheets?)\b/g, '$2 $1'],
  [/\bpanda(?: express)? (?:\d|one|two|three) entree (?:plate|bowl)\b|\b(?:\d|one|two|three) entree (?:plate|bowl)(?: (?:from )?panda(?: express)?)?\b/g, 'panda entree plate'],
  [/\bno shells?\b|\bshelled\b|\bin (?:the )?shell\b/g, ' '],
  [/\b(tortillas?) soft taco(?: size)?\b/g, '$1'],
  [/\bchili (?:with|w|no|without) beans\b/g, 'chili'],
  [/\bgreens (?:and|n|&) superfoods\b/g, 'greens'],
  [/\b(bagels?|toast|crackers|celery)((?: (?:w|with|and|&|n))?) philly\b(?! cheese ?steak)/g, '$1$2 cream cheese'],
  [/\b(heineken|beer|athletic) 0\.0\b/g, '$1 zero'],
  [/\b(?:chx|chkn)\b/g, 'chicken'],
  [/\bchik ?fil ?a\b/g, 'chick fil a'],
  [/\b(?:slow cooker|crock ?pot|instant pot|pressure cooker|sheet pan|one pot|oven fried|oven baked|cast iron)\b/g, ' '],
  [/\b(?:soul food|diner|cafeteria|southern|restaurant|state fair|county fair|food truck|taco truck|break ?room|office|work)(?: style)?\b(?= [a-z])/g, ' '],
  [/\b(?:at|from) (?:the |a )?(?:state fair|county fair|fair|diner|cafeteria|food court|mall|airport|office|work|break ?room|bbq joint|bbq place|ballgame|concession stand)\b/g, ' '],
  [/\bpre ?gym\b/g, ' '],
  [/\bhalf (?:a )?rack\b/g, ' '],
  [/\bbone ?in\b/g, ' '],
  [/\bfrom (?:the |a )?(?:hibachi|steakhouse|chinese|mexican|thai|indian|japanese|italian|greek|sushi)(?: place| restaurant| spot| buffet)?\b/g, ' '],
  [/\bpizza hut wingstreet\b/g, 'wingstreet'],
  [/\b(?:zero sugar|diet|sugar free) (baja blast|mountain dew|mtn dew|dew|dr ?pepper|sprite|pepsi|coke|root beer|ginger ale|fanta|sunkist|squirt|cherry coke|vanilla coke|cherry pepsi|7 ?up|orange soda|soda|pop)\b/g, 'diet soda'],
  [/\b(baja blast|mountain dew|mtn dew|dr ?pepper|root beer|ginger ale|fanta|sunkist|squirt|cherry coke|vanilla coke|cherry pepsi|7 ?up|orange soda) (?:zero sugar|zero|diet|sugar free)\b/g, 'diet soda'],
  [/\bfrom scratch\b/g, ' '],
  [/\bat (?:the |a )?(?!mexican\b)(?:[a-z]+ )?(?:game|ballpark|ball park|stadium|fair|movies|movie theater|theater|bar|beach|carnival|restaurant|rink|arena|cafe|cafeteria|office|work|park|airport|hospital|station|brewery|lecture|meeting|church|party)\b/g, ' '],
  [/\b(?:skin on|skin off|skin-on|skin-off|off the (?:flat ?top|grill|griddle|smoker)|(?:that )?the kids? (?:didnt|didn't|did not) (?:finish|eat)|lol|lmao)\b/g, ' '],
  [/\bslivers? of\b/g, 'slice of'],
  [/\bschool lunch\b/g, ' '],
  [/\b(?:before|after|during|mid) (?:my |the |a |an )?(?:[a-z]+ ){0,2}(?:run|ride|lift|lifting|workout|practice|game|class|training|session|shift|swim|hike|race|match)\b/g, ' '],
  [/\b(?:medium rare|medium well|well done|med rare|med well)\b/g, ' '],
  [/\bhuevos? fritos?\b/g, 'fried eggs'],
  [/\bsalad bar salad\b/g, 'salad'],
  [/\bbroc(?= cheddar)\b/g, 'broccoli'],
  [/\b(burrito|burito|bowl)(?: \d+| double| dbl| extra) (?:chicken|steak|carnitas|barbacoa|sofritas|meat|protein)\b/g, '$1'],
  [/\b(?:lunch|dinner) specials?\b/g, ' plate '],
  [/\bdry ?scoop(?:ed|ing)?\b/g, ' '],
  [/\bhappy meal size\b/g, ' '],
  [/\broute 44\b/g, 'large'],
  [/(?<![\d.] ?|gatorade )\bg zero\b/g, 'gatorade zero'],
  [/\b(lunchables?) (?!(?:and|n|with|plus|w|on|in|or|then)\b)[a-z]+(?: (?:and|n|&) (?!(?:a|an|the|some|my|2|two)\b)[a-z]+)?\b/g, '$1'],
  [/\b(pb ?(?:and|n|&) ?j|pbj|pb&j|sandwich(?:es)?|subs?|blts?|grilled cheese|melts?|reubens?|clubs?|club sandwich) on (?:white|wheat|(?:marble |light |dark )?rye|sourdough|whole wheat|multigrain|whole grain|challah|ciabatta|kaiser|brioche|texas toast|french bread|a roll|a kaiser|a hoagie roll|hoagie roll)(?: bread| roll)?\b/g, '$1'],
  [/\b(pork roll|taylor ham|sausage|bacon|ham|turkey sausage|chorizo|bagel|croissant|biscuit|english muffin|everything bagel) egg (?:and|n|&) cheese\b(?! (?:omelet|omelette|scramble|bites))/g, 'breakfast sandwich'],
  [/\bfrom (?:the|a|an|my) (?:[a-z]+ ){0,3}(?:place|shop|spot|truck|joint|restaurant|cafe|deli|bakery|stand|cart|store|market|gas station|machine|stadium|ballpark|buffet|carnival|fish fry|salad bar|hot bar|pilot|loves|flying j|case|cooler|fridge|vending machine)\b/g, ' '],
  [/\b(boiled|cooked|steamed|baked|fried|grilled|roasted|simmered|poached) (?:for )?\d+ ?(?:min|mins|minutes|hours?|hrs?)\b/g, '$1'],
  [/\bon top\b/g, ' '],
  [/\b(\d+(?:\.\d+)?|\d+\/\d+|\d+ \d+\/\d+|a|one|half|two) (cups?) of noodles\b/g, '$1 $2 of pasta'],
  [/\b(?:6|six|12|twelve|8|eight) ?(?:inch|in)\b/g, ' '],
  [/\btall ?boys?\b/g, 'tallboy'],
  [/\b\d+(?:\.\d+)? ?(?:iu|mcg|mg)\b/g, ' '],
  [/\b\d+ ?% (?:sugar|sweet|sweetness|ice)\b/g, ' '],
  [/\b(\d+(?:\.\d+)?) ?(softgels?|capsules?|caps|tablets?|tabs|gummies|pills?|halves|clusters?)\b/g, (m, n, u) => (/gumm/.test(u) ? m : `${n} piece`)],
  [/^on (gold standard|optimum)/g, '$1'],
  [/\b(kfc|popeyes|churchs|bojangles)(?: chicken)? (\d+) ?(?:pc|pcs|piece|pieces)(?: (?:dark|white|mixed)(?: meat)?)?\b(?! (?:fried |spicy |original )?(?:chicken|tenders|strips|wings|nuggets|thighs?|drumsticks?|breasts?|legs?|meals?|combos?))/g, '$1 $2 piece fried chicken'],
  [/\b(jersey mikes?|subway|jimmy johns) #? ?\d+\b/g, '$1'],
  [/\b(whey|protein|shake|ice cream|protein powder) cereal milk\b/g, '$1'],
  [/\b(quarter po\w{0,3}ders?) (?:with|w) ch\w{0,2}e?se\b/g, 'quarter pounder with cheese'],
  [/\b(?:number|no) ?\d+ (combo|meal)\b/g, '$1'],
  [/\bw (?=[a-z])/g, 'with '],
  [/\bants on a log\b/g, 'celery with peanut butter and raisins'],
  [/\bbacon ?wrapped (\w+)/g, 'bacon and $1'],
  [/\b(beer|beers) (and|n|with|plus) (a|one|1) shot\b(?! of)/g, '$1 and a shot of liquor'],
  [/\b(milk|creamer|half and half) for (?:my |the )?(cereal|coffee|oatmeal|tea)\b/g, '$1'],
  [/\b(tuna|chicken|salmon|sardines)((?: \w+)?) in (water|oil|olive oil|brine)\b/g, '$1$2'],
  [/\bchips at (an? |the )?mexican( restaurant)?\b/g, 'tortilla chips'],
  [/\b((?:cup)?cakes?|cupcakes?|brownies?|cookies?) with (frosting|icing)\b/g, '$1'],
  [/\b(milk tea|bubble tea|boba tea|thai tea|boba) with (?:extra )?(boba|tapioca|pearls)\b/g, '$1'],
  [/\bvitamin d ((?:whole|2%|skim) milk)\b/g, '$1'],
  [/\bdouble shot of\b/g, '2 shots of'],
  [/\b(ham|turkey|cheese|salami|pepperoni|deli)((?: (?:and|n) (?:cheese|swiss|cheddar|provolone))?) roll ups?\b/g, '$1$2'],
  [/\b\d+ ?(minute|min) eggs?\b/g, 'soft boiled eggs'],
  [/\b(benedict|bennies|benny) with hollandaise\b/g, '$1'],
  [/\b(breakfast sandwich|bacon egg (and|n) cheese|sausage egg (and|n) cheese|bec|sec|egg (and|n) cheese) on (an? |the )?(roll|kaiser|hard roll|bagel|croissant|biscuit|english muffin|toast|bun)\b/g, '$1'],
  [/\b(\d+(?:\.\d+)?) ?percent\b/g, '$1%'],
  [/\bcookies (and|n) (cream|creme)\b(?= (?!and\b|n\b|with\b|plus\b)[a-z])/g, 'oreo'],
  [/\bbuttered ((?:rye|wheat|sourdough|white|whole wheat|multigrain|cinnamon) toast|toast|bread|bagels?|english muffins?|rolls?|biscuits?|corn|popcorn|noodles|pasta|rice|sourdough|rye|grits|oatmeal|potatoes|carrots|peas)\b/g, '$1 with butter'],
];
function rewrite(t) {
  for (const [re, to] of REWRITES) t = t.replace(re, to);
  return t;
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

const isNumTok = (w) => /^\d+(\.\d+)?$/.test(w) || /^\d+\/\d+$/.test(w) || /^\.\d+$/.test(w) || /^\d+(\.\d+)?-\d+(\.\d+)?$/.test(w);
function numValue(w) {
  if (/^\d+\/\d+$/.test(w)) { const [a, b] = w.split('/').map(Number); return b ? a / b : null; }
  if (/^\d+(\.\d+)?-\d+(\.\d+)?$/.test(w)) { const [a, b] = w.split('-').map(Number); return (a + b) / 2; }
  return Number(w);
}

/**
 * A quantity starting at token i: "2", "1 1/2", "1.5", "2-3", "two", "twenty five", "a", "an", "half a",
 * "a couple of", "a few", "some", "a bit of", "one and a half". Returns { value, vague, range, end } or null.
 */
function readQuantity(toks, i) {
  let j = i;
  let value = null;
  let vague = null;
  let range = false;
  const w = (k) => toks[k]?.w;
  const take = () => toks[j++].w;
  while (['about', 'around', 'approx', 'approximately', 'roughly', 'like', 'maybe', 'probably', 'prob', 'just', 'only', 'almost', 'nearly', 'over', 'under', 'atleast', 'least'].includes(w(j)) && j < toks.length - 1) j++;
  if (w(j) === 'at' && w(j + 1) === 'least') j += 2;
  const start = j;
  if (w(j) === 'a' || w(j) === 'an' || w(j) === 'one') {
    const nx = w(j + 1);
    if (nx === 'half') { value = 0.5; j += 2; if (w(j) === 'of') j++; }
    else if (nx === 'quarter') { value = 0.25; j += 2; if (w(j) === 'of') j++; }
    else if (nx === 'third') { value = 1 / 3; j += 2; if (w(j) === 'of') j++; }
    else if (nx === 'couple' || nx === 'pair') { value = 2; j += 2; if (w(j) === 'of') j++; }
    else if (nx === 'dozen') { value = 12; j += 2; }
    else if (nx === 'few') { value = 3; vague = 1; j += 2; }
    else if (nx && VAGUE_C[canon(nx)] !== undefined && ['bit', 'little', 'lot', 'ton', 'bunch', 'load', 'heap', 'bite', 'sip', 'taste', 'smidge', 'touch', 'handfull'].includes(canon(nx))) {
      vague = VAGUE_C[canon(nx)]; j += 2; if (w(j) === 'of') j++; if (w(j) === 'more') j++;
    } else if (w(j) === 'one' && nx === 'and' && w(j + 2) === 'a' && w(j + 3) === 'half') { value = 1.5; j += 4; }
    else { value = 1; j += 1; if (w(j - 1) !== 'one') return { value, vague, range, article: true, end: j }; }
  } else if (w(j) === 'half') {
    value = 0.5; j++;
    if (w(j) === 'a' || w(j) === 'an' || w(j) === 'of') { j++; if (w(j) === 'a' || w(j) === 'an' || w(j) === 'the') j++; return { value, vague, range, halfOf: true, end: j }; }
    if (w(j) === 'dozen') { value = 6; j++; }
    if (w(j) === 'of') { j++; if (w(j) === 'a' || w(j) === 'an' || w(j) === 'the') j++; }
  } else if (w(j) === 'quarter') { value = 0.25; j++; if (w(j) === 'of') j++; if (w(j) === 'a') j++; }
  else if (isNumTok(w(j) || '')) {
    value = numValue(take());
    if (/-/.test(toks[j - 1].w)) range = true;
    if (isNumTok(w(j) || '') && /^\d+\/\d+$/.test(w(j)) && Number.isInteger(value)) value += numValue(take());
    else if ((w(j) === 'to' || w(j) === 'or') && isNumTok(w(j + 1) || '') && !/\//.test(w(j + 1))) {
      const b = numValue(w(j + 1)); if (b > value && b <= value * 4 + 2) { value = (value + b) / 2; range = true; j += 2; }
    } else if (w(j) === 'and' && w(j + 1) === 'a' && w(j + 2) === 'half') { value += 0.5; j += 3; }
    else if (w(j) === 'and' && /^\d+\/\d+$/.test(w(j + 1) || '')) { value += numValue(w(j + 1)); j += 2; }
    else if (w(j) === 'and' && w(j + 1) === 'half') { value += 0.5; j += 2; }
    if (w(j) === 'dozen') { value *= 12; j++; }
  } else if (NUMBER_WORDS[w(j)] !== undefined && !(w(j) === 'single' || w(j) === 'double' || w(j) === 'triple') ) {
    value = NUMBER_WORDS[take()];
    if (TENS.has(toks[j - 1].w) && NUMBER_WORDS[w(j)] !== undefined && NUMBER_WORDS[w(j)] < 10) value += NUMBER_WORDS[take()];
    if (w(j) === 'hundred') { value *= 100; j++; if (w(j) === 'and') j++; if (NUMBER_WORDS[w(j)] !== undefined) value += NUMBER_WORDS[take()]; }
    if (w(j) === 'and' && w(j + 1) === 'a' && w(j + 2) === 'half') { value += 0.5; j += 3; }
    if ((w(j) === 'to' || w(j) === 'or') && NUMBER_WORDS[w(j + 1)] !== undefined) { const b = NUMBER_WORDS[w(j + 1)]; if (b > value) { value = (value + b) / 2; range = true; j += 2; } }
    if (w(j) === 'of') j++;
  } else if (w(j) && (w(j) === 'few' || w(j) === 'several' || w(j) === 'couple')) {
    value = w(j) === 'couple' ? 2 : 3; vague = w(j) === 'couple' ? null : VAGUE[w(j)]; j++; if (w(j) === 'of') j++;
  } else if (w(j) && VAGUE_C[canon(w(j))] !== undefined && !['more', 'extra', 'portion'].includes(w(j))) {
    vague = VAGUE_C[canon(w(j))]; j++;
    if (w(j) === 'of') j++;
    if (w(j) === 'more') j++;
  } else return null;
  if (j === start) return null;
  // "2 x eggs", "2x"
  if (w(j) === 'x' && value !== null) j++;
  return { value, vague, range, end: j };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/**
 * @param {string} text what they typed
 * @param {{ foods?: Array }} options  foods: extra foods (same shape as src/food/foods.js), matched before the built-in ones
 */
export function readMeal(text, options = {}) {
  const index = options.foods?.length ? buildFoodIndex([...options.foods, ...FOODS, ...SEARCH_FOODS]) : defaultIndex();
  const byId = options.foods?.length ? new Map([...FOODS, ...options.foods].map((f) => [f.id, f])) : FOOD_BY_ID;
  const cleaned = rewrite(tidy(text));
  const raw = cleaned.split(' ').filter(Boolean);
  const toks = raw.map((r) => ({ r, w: r === ',' ? ',' : r, c: r === ',' ? ',' : canon(r) }));

  // Joined words that mean one thing, and numbers they typed for a food ("210 cal", "20g protein").
  joinPhrases(toks);
  joinStated(toks, index);

  // 1. Exact names first, over the whole text, so "mac and cheese" or "salt and pepper" isn't split at "and".
  //    Where names overlap ("chipotle burrito bowl"), the reading that names the most food words wins, with
  //    fewer foods, and then the name further right: in English the last word is the thing itself.
  const spans = exactSpans(toks, index);

  // 1b. A one-word name next to a misspelled word may be part of a longer name: "chikn nugets" is chicken nuggets,
  //     not chicken and something else.
  extendSpans(toks, spans, index);

  // 1c. "meatloaf dinner", "hummus plate", "egg mcmuffin meal": a whole plate or combo built around the food, not
  //     the food alone, so it's looked up rather than read as just that food.
  for (let i = 1; i < toks.length; i++) {
    const sp = spans[i - 1];
    if (!PLATE_WORDS.has(toks[i].c) || !sp || spans[i] || sp.end !== i) continue;
    const next = toks[i + 1];
    if (next && next.w !== ',' && !SOFT[next.w]) continue;
    sp.suffix = toks[i].r;
    toks[i] = { ...toks[i], w: 'the', c: 'the' };
  }

  // 1d. "egg and potato burrito", "ham and swiss sandwich": fillings joined by "and" right before the dish they're in
  //     are that dish's fillings, not foods of their own.
  for (let i = 1; i < toks.length; i++) {
    if (!['and', 'n'].includes(toks[i].w) || !spans[i - 1]?.food || !FILLINGS.has(spans[i - 1].food.id)) continue;
    // Not when an amount comes first ("100 g deli chicken and a burrito" is two foods).
    let k = spans[i - 1].start;
    while (k > 0 && spans[k - 1]?.food && FILLINGS.has(spans[k - 1].food.id)) k = spans[k - 1].start;
    if (k > 0 && (isNumTok(toks[k - 1].w) || UNIT_WORDS[toks[k - 1].c] || NUMBER_WORDS[toks[k - 1].w])) continue;
    let j = i + 1;
    let dish = false;
    while (spans[j]?.food && spans[j].start === j) {
      if (HOLDERS.has(spans[j].food.id)) { const after = toks[spans[j].end]; dish = !(after && (isNumTok(after.w) || NUMBER_WORDS[after.w])); break; }
      if (!FILLINGS.has(spans[j].food.id)) break;
      j = spans[j].end;
    }
    if (dish) toks[i] = { ...toks[i], w: 'the', c: 'the', skip: true };
  }

  // 2. Split into chunks at commas and joining words, remembering how each chunk joins the one before.
  const chunks = [];
  let cur = { toks: [], join: 'start', hard: true };
  const push = () => { if (cur.toks.length) chunks.push(cur); };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (spans[i]) { cur.toks.push({ ...t, i }); continue; }
    if (t.w === ',') { push(); cur = { toks: [], join: 'hard', hard: true }; continue; }
    const soft = SOFT[t.w];
    if (soft && !numberAnd(toks, i) && !(t.w === 'with' && /^(no|out)$/.test(toks[i + 1]?.w || '') === false && false)) {
      // "with no butter" stays together for the "no"; "on the side" isn't a join.
      if (t.w === 'on' && toks[i + 1]?.w === 'the' && /^side/.test(toks[i + 2]?.w || '')) { cur.toks.push({ ...t, i, skip: true }); continue; }
      if (t.w === 'topped' && toks[i + 1]?.w === 'with') i++;
      if (t.w === 'along' && toks[i + 1]?.w === 'with') i++;
      push();
      cur = { toks: [], join: soft, hard: false };
      continue;
    }
    cur.toks.push({ ...t, i });
  }
  push();

  // 3. Read each chunk.
  const items = [];
  const notes = { mealWord: null, approx: false };
  let groupStart = 0;
  let lastBase = null;      // the item "with" adds to
  let pendingOn = [];        // items before an "on": they top what comes after
  for (let ci = 0; ci < chunks.length; ci++) {
    const ch = chunks[ci];
    if (ch.hard || ch.join === 'then') { groupStart = items.length; lastBase = null; pendingOn = []; }
    const got = readChunk(ch, spans, index, byId, notes);
    for (const it of got) {
      it.group = groupStart;
      it.join = ch.join;
      it.chunk = ci;
    }
    // How this chunk relates to the one before.
    if (got.length) {
      if (ch.join === 'with') { for (const it of got) { it.topOf = lastBase; } }
      else if (ch.join === 'and' && items.length && items[items.length - 1].topOf !== undefined && items[items.length - 1].topOf !== null && items[items.length - 1].chunk === ci - 1) {
        for (const it of got) it.topOf = items[items.length - 1].topOf;
      } else if (ch.join === 'in') { for (const it of got) it.cookIn = true; }
      if (pendingOn.length) { for (const p of pendingOn) p.topOf = got[0]; pendingOn = []; }
      if (chunks[ci + 1] && chunks[ci + 1].join === 'on') pendingOn = got.slice();
      if (ch.join !== 'with' && !(ch.join === 'and' && got[0].topOf != null) && ch.join !== 'in') lastBase = got[got.length - 1];
      items.push(...got);
    } else if (ch.quantityOnly && items.length) {
      // "eggs (3)", "chicken - 200g": an amount on its own goes with the food before it.
      const prev = items[items.length - 1];
      if (!prev.qty && !prev.unknown) { prev.qty = ch.quantityOnly.qty; prev.unit = ch.quantityOnly.unit; prev.size = prev.size || ch.quantityOnly.size; }
    }
    if (!got.length && ch.stats && items.length) items[items.length - 1].stated = { ...items[items.length - 1].stated, ...ch.stats };
  }

  // 4. Drop what was said not to be eaten, and read "in butter" as cooking fat.
  const kept = items.filter((it) => !it.negated);
  // "A smoothie with banana, berries and protein": what's in it is the meal, not the smoothie as well.
  for (const it of kept) {
    if (!it.food || !CONTAINERS.has(it.food.id) || it.qty) continue;
    // What's listed after "with" is in it, also past commas ("with banana, strawberries and almond milk").
    const at = kept.indexOf(it);
    const first = kept.findIndex((o, k) => k > at && o.topOf === it);
    if (first < 0) continue;
    const inside = kept.slice(first).filter((o) => o.food && !o.unknown);
    if (inside.length >= 2) {
      it.negated = true;
      // "a chicken burrito bowl with rice, beans and salsa": the chicken is still part of the meal.
      for (const w of it.typed.toLowerCase().split(/\s+/)) {
        const id = CONTAINER_FILLINGS[w];
        const food = id && byId.get(id);
        if (food && !inside.some((o) => o.food.id === id)) {
          kept.splice(kept.indexOf(it) + 1, 0, { food, typed: w, exact: true, topOf: it.topOf });
          break;
        }
      }
    }
  }
  // "number 3 combo w coke", "big mac meal with a sprite": the combo's drink is part of the combo.
  for (const it of kept) {
    if (!it.food || it.qty || !['soda', 'diet-soda', 'sweet-tea', 'lemonade', 'iced-tea', 'water', 'sports-drink'].includes(it.food.id)) continue;
    const base = it.topOf;
    if (base && base.unknown && /\b(combo|meal|value meal)\b/.test((base.typed || '').toLowerCase())) it.negated = true;
  }
  for (const it of kept) {
    // "an iced latte with oat milk": the milk is the latte's own.
    if (it.food && isMilk(it.food) && !it.qty && it.topOf?.food && ['latte', 'cappuccino'].includes(it.topOf.food.id)) it.negated = true;
    // "a turkey sandwich on wheat": the bread is the sandwich's own.
    const on = kept.find((o) => o.topOf === it);
    if (it.food && BREADS.has(it.food.id) && !it.qty && on?.food && SANDWICHES.has(on.food.id)) it.negated = true;
    // "an omelet with 3 eggs": the eggs are how big the omelette is.
    if (it.food?.id === 'egg' && it.qty && it.topOf?.food?.id === 'omelette' && !it.topOf.qty) {
      it.topOf.qty = it.qty; it.topOf.unit = 'egg'; it.negated = true;
    }
  }
  for (let k = kept.length - 1; k >= 0; k--) if (kept[k].negated) kept.splice(k, 1);
  // At a pizza place a topping or "cheese" is that pizza; at a fried chicken place a piece of chicken is fried chicken.
  if (/\b(dominos|domino s|pizza ?hut|papa ?johns|little ?caesars|costco|marcos|sbarro|ny style|new york style)\b/.test(cleaned)) {
    for (const it of kept) if (PIZZA_KIND[it.food?.id] && /(^|\s)(pepp?eroni|cheese|sausage|veggie|mozzarella|mozz)$/.test((it.typed || '').trim().toLowerCase()) && !kept.some((o) => /pizza/.test(o.food?.id || ''))) it.food = byId.get(PIZZA_KIND[it.food.id]);
  }
  if (/\b(kfc|popeyes|churchs|church s|bojangles|lees famous|zaxbys|canes|raising ?canes)\b/.test(cleaned)) {
    for (const it of kept) if (['chicken-thigh', 'chicken-drumstick', 'chicken-breast', 'chicken-wings'].includes(it.food?.id) && !/grilled/.test(it.typed) && /\b(kfc|popeyes|churchs|bojangles|zaxbys|canes)\b/.test(it.typed)) it.food = byId.get('fried-chicken');
  }
  // "Turkey" with rice, pasta or potatoes is ground turkey, the meal-prep kind, not deli slices.
  if (kept.some((it) => ['white-rice', 'brown-rice', 'pasta', 'potato', 'sweet-potato', 'quinoa', 'mixed-vegetables', 'broccoli'].includes(it.food?.id))) {
    for (const it of kept) if (it.food?.id === 'deli-turkey' && /^turkey$/.test(it.typed.trim()) && !it.unit) it.food = byId.get('ground-turkey');
  }
  // A "shake" with fast food, or from a burger place, is a milkshake, not a protein shake.
  const FAST = ['fries', 'hamburger', 'cheeseburger', 'big-mac', 'chicken-nuggets', 'chicken-sandwich', 'hot-dog', 'onion-rings', 'chicken-tenders', 'fried-chicken'];
  const fastMeal = kept.some((it) => FAST.includes(it.food?.id));
  for (const it of kept) {
    if (it.food?.id !== 'whey') continue;
    const t = it.typed.toLowerCase();
    if (/\bshakes?$/.test(t) && !/protein|whey|casein/.test(t) && (fastMeal || /mcdonald|wendy|burger|sonic|innout|shakeshack|fiveguys|chickfila|culver|whataburger|dairyqueen/.test(t.replace(/[^a-z]/g, '')))) it.food = byId.get('milkshake');
  }
  // Blue cheese with wings or celery is the dressing they come with.
  if (kept.some((it) => ['chicken-wings', 'celery'].includes(it.food?.id))) {
    for (const it of kept) if (it.food?.id === 'blue-cheese' && !/crumbl/.test(it.typed)) it.food = byId.get('ranch');
  }
  // "Chips" with salsa or tacos are tortilla chips.
  if (kept.some((it) => it.food && MEXICAN.has(it.food.id))) {
    for (const it of kept) if (it.food?.id === 'potato-chips' && /^chips?$/.test(it.typed.trim())) it.food = byId.get('tortilla-chips');
  }
  const fatNamedFor = new Set();
  for (const it of kept) {
    if (!it.food || !COOKING_FATS.has(it.food.id)) continue;
    if (it.cookIn) { for (const o of kept) if (o.group === it.group && o.chunk < it.chunk) fatNamedFor.add(o); it.asCookingFat = true; }
    else if (it.topOf) fatNamedFor.add(it.topOf);
  }
  const noFatGroups = new Set(items.filter((it) => it.negated && it.food && COOKING_FATS.has(it.food.id)).map((it) => it.group));

  // 5. Lines.
  const lines = [];
  const asks = [];
  for (const it of kept) {
    const line = buildLine(it, byId);
    if (!line) continue;
    if (line.needsCookingFat && (fatNamedFor.has(it) || noFatGroups.has(it.group) || it.noFat)) line.needsCookingFat = false;
    line.id = `l${lines.length + 1}`;
    for (const a of line._asks || []) asks.push({ ...a, line: lines.length });
    delete line._asks;
    lines.push(line);
  }
  return finish(lines, asks, notes, index);
}

/** Food words a name covers: unit, size, cooking and filler words don't count ("pizza slice" covers one). */
const isContent = (t) => t.w !== ',' && !UNIT_WORDS[t.c] && !SIZE_WORDS[t.c] && !METHODS[t.c] && !FILLER.has(t.c) && !SOFT[t.w];

function exactSpans(toks, index) {
  const n = toks.length;
  const options = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    if (toks[i].w === ',') continue;
    for (let len = Math.min(index.longest, n - i); len >= 1; len--) {
      const part = toks.slice(i, i + len);
      if (part.some((t) => t.w === ',' || t.stat)) continue;
      const hit = index.exact.get(part.map((t) => t.c).join(' '));
      if (!hit) continue;
      // A bare unit or size word is not a food here ("a cup of rice", "a shot of vodka").
      if (len === 1 && isUnitLike(toks, i)) continue;
      // "2 egg omelette": the egg is how big the omelette is.
      if (len === 1 && toks[i].c === 'egg' && /^omel/.test(toks[i + 1]?.c || '')) continue;
      options[i].push({ len, food: hit.food, cover: Math.max(1, part.filter((t) => isContent(t) || index.exact.has(t.c)).length) });
    }
  }
  // best[i] from i on: most food words named, then fewest foods, then most words named; skipping a word wins a
  // full tie, so the name further right wins.
  const best = new Array(n + 1).fill(null);
  best[n] = { cover: 0, count: 0, all: 0, pick: null };
  const better = (a, b) => (a.cover !== b.cover ? a.cover > b.cover : a.count !== b.count ? a.count < b.count : a.all > b.all);
  for (let i = n - 1; i >= 0; i--) {
    let b = { cover: best[i + 1].cover, count: best[i + 1].count, all: best[i + 1].all, pick: null };
    for (const o of options[i]) {
      const c = { cover: o.cover + best[i + o.len].cover, count: 1 + best[i + o.len].count, all: o.len + best[i + o.len].all, pick: o };
      if (better(c, b)) b = c;
    }
    best[i] = b;
  }
  const spans = new Array(n).fill(null);
  for (let i = 0; i < n;) {
    const o = best[i].pick;
    if (!o) { i++; continue; }
    const span = { food: o.food, start: i, end: i + o.len, exact: true, typed: toks.slice(i, i + o.len).map((t) => t.r).join(' ') };
    for (let k = i; k < i + o.len; k++) spans[k] = span;
    i += o.len;
  }
  return spans;
}

/**
 * Misspelled names of two to four words: "peanut bttr", "olve oil spray", "ground urkey", "crispy chiken sandwich".
 * A stretch of words is read as one close name when every word is close to that name's word in the same place,
 * replacing what the exact pass made of its parts (peanut and an unknown word, or chicken and a sandwich).
 * A filler word in it ("high" in "chicken highs") may be at most one letter off, so "chicken the" is never a thigh.
 */
function extendSpans(toks, spans, index) {
  // A meal word can be part of a name ("breakfast sandwhich", "dinner rols", "trkey dinner").
  const usable = (t) => t && t.w !== ',' && !t.stat && !isNumTok(t.w) && !SOFT[t.w] && !NEGATE.has(t.w)
    && !['of', 'a', 'an', 'x'].includes(t.w);
  const fuzzy = new Array(toks.length).fill(false);
  for (let len = 5; len >= 2; len--) {
    for (let i = 0; i + len <= toks.length; i++) {
      const part = toks.slice(i, i + len);
      if (!part.every(usable)) continue;
      // "150 g yogurt": the g is how much, not the start of a name.
      if (UNIT_WORDS[part[0].c] && i > 0 && isNumTok(toks[i - 1].w)) continue;
      let touched = false;
      const inside = new Set();
      let open = 0;
      for (let k = i; k < i + len; k++) {
        if (fuzzy[k]) touched = true;
        const sp = spans[k];
        if (sp) { inside.add(sp); if (sp.start < i || sp.end > i + len) touched = true; } else open++;
      }
      if (touched || (inside.size === 1 && open === 0)) continue;
      const fillers = part.map((t, k) => !spans[i + k] && (FILLER.has(t.c) || !!UNIT_WORDS[t.c] || !!SIZE_WORDS[t.c] || !!METHODS[t.c]));
      const m = closeFood(part.map((t) => t.c).join(' '), index, part.map((t) => t.w).join(' '), { sameWords: true, fillers, wordMax: open === 0 ? 1 : 9 });
      if (!m || m.ties) continue;
      // Two exact names side by side ("rye tost", "pita bred", "beer steak") are one name one letter off, when there is one.
      if (open === 0 && inside.size < 2) continue;
      const span = { food: m.food, start: i, end: i + len, exact: false, guessed: true, typed: part.map((t) => t.r).join(' ') };
      for (let k = i; k < i + len; k++) { spans[k] = span; fuzzy[k] = true; }
    }
  }
}

const NUTRIENT_WORDS = { cal: 'kcal', cali: 'kcal', calori: 'kcal', calorie: 'kcal', kcal: 'kcal', cals: 'kcal', kcals: 'kcal', protein: 'protein', prot: 'protein', carb: 'carbs', carbohydrate: 'carbs', fat: 'fat', fiber: 'fiber', fibre: 'fiber', sugar: 'sugar' };

/** "210 cal", "20g protein", "20 grams of protein": one token holding the number, so it isn't read as food. */
function joinStated(toks, index) {
  for (let i = 0; i < toks.length; i++) {
    const after = (j) => toks[j + 1];
    if (!isNumTok(toks[i].w) || /[/-]/.test(toks[i].w)) continue;
    let j = i + 1;
    if (UNIT_WORDS[toks[j]?.c] === 'g') { j++; if (toks[j]?.w === 'of') j++; }
    const nut = NUTRIENT_WORDS[toks[j]?.c];
    if (!nut || (nut !== 'kcal' && j === i + 1)) continue;
    // "250 grams of protein powder", "a protein drink": a food, not how much protein.
    const nx = after(j);
    if (nx && nx.w !== ',' && !SOFT[nx.w] && !isNumTok(nx.w) && !NUTRIENT_WORDS[nx.c] && (!FILLER.has(nx.c) || index.exact.has(`${toks[j].c} ${nx.c}`))) continue;
    toks.splice(i, j - i + 1, { r: toks.slice(i, j + 1).map((t) => t.r).join(' '), w: '§', c: '§', stat: { [nut]: numValue(toks[i].w) } });
  }
}

const CONTAINERS = new Set(['smoothie', 'burrito-bowl']);
const CONTAINER_FILLINGS = { chicken: 'chicken-breast', steak: 'steak', beef: 'ground-beef', carnitas: 'pulled-pork', barbacoa: 'pulled-pork', pork: 'pulled-pork', shrimp: 'shrimp', tofu: 'tofu', sofritas: 'tofu', salmon: 'salmon', turkey: 'ground-turkey', fish: 'white-fish' };
const SANDWICHES = new Set(['sandwich', 'hamburger', 'cheeseburger', 'chicken-sandwich', 'hot-dog', 'pbj', 'grilled-cheese', 'big-mac']);
const BREADS = new Set(['bread', 'wheat-bread', 'sourdough', 'bun', 'tortilla', 'dinner-roll']);
const MEXICAN = new Set(['processed-cheese', 'salsa', 'guacamole', 'taco', 'burrito', 'burrito-bowl', 'quesadilla', 'nachos', 'alfredo']);

/** Single tokens for words that go together: "sugar free", "air fried", "sunny side up". */
// Makers' names of more than one word, read as one word ("land o lakes" -> "landolakes"), longest first.
const brandWords = (n) => n.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/ s\b/g, 's').replace(/\s+/g, ' ').trim();
// A maker's line that is itself a kind to look up ("mission carb balance") isn't read as a maker.
const LOOKUP_KIND = /\b(keto|carb|carbs|sugar free|low carb|zero sugar|vegan|dairy free|gluten free)\b/;
const BRAND_JOINS = [...new Set(BRAND_NAMES.filter((n) => !LOOKUP_KIND.test(n)).map(brandWords))]
  .filter((n) => n.includes(' ')).sort((a, b) => b.split(' ').length - a.split(' ').length).map((n) => [n.split(' '), n.replace(/ /g, '')]);
function joinPhrases(toks) {
  const pairs = [
    [['sugar', 'free'], 'sugarfree'], [['fat', 'free'], 'fatfree'], [['low', 'fat'], 'lowfat'], [['gluten', 'free'], 'glutenfree'],
    [['dairy', 'free'], 'dairyfree'], [['no', 'sugar', 'added'], 'nosugaradded'], [['air', 'fried'], 'airfried'], [['air', 'fryer'], 'airfryer'],
    [['air', 'fry'], 'airfried'], [['pan', 'fried'], 'panfried'], [['stir', 'fried'], 'stirfried'], [['sunny', 'side', 'up'], 'sunnyside'],
    [['sunny', 'side'], 'sunnyside'], [['over', 'easy'], 'overeasy'], [['over', 'medium'], 'overeasy'], [['over', 'hard'], 'overeasy'],
    [['soft', 'boiled'], 'softboiled'], [['hard', 'boiled'], 'hardboiled'], [['fl', 'oz'], 'floz'], [['fluid', 'ounce'], 'floz'],
    [['fluid', 'ounces'], 'floz'], [['a', 'bit'], 'abit'], [['a', 'little'], 'alittle'], [['a', 'lot'], 'alot'],
    [['extra', 'large'], 'xl'], [['x', 'large'], 'xl'], [['zero', 'calorie'], 'zerocalorie'], [['reduced', 'fat'], 'reducedfat'],
    [['pre', 'workout', 'meal'], 'preworkout_meal'], [['post', 'workout', 'meal'], 'postworkout_meal'],
    [['low', 'carb'], 'lowcarb'], [['zero', 'sugar'], 'zerosugar'], [['carb', 'balance'], 'carbbalance'], [['cauliflower', 'crust'], 'cauliflowercrust'],
    // Restaurant and shop names of more than one word, so they can be read as a name ("Burger King fries").
    [['burger', 'king'], 'burgerking'], [['olive', 'garden'], 'olivegarden'], [['texas', 'roadhouse'], 'texasroadhouse'],
    [['cheesecake', 'factory'], 'cheesecakefactory'], [['five', 'guys'], 'fiveguys'], [['panda', 'express'], 'pandaexpress'],
    [['jersey', 'mikes'], 'jerseymikes'], [['jimmy', 'johns'], 'jimmyjohns'], [['dairy', 'queen'], 'dairyqueen'],
    [['in', 'n', 'out'], 'innout'], [['little', 'caesars'], 'littlecaesars'], [['papa', 'johns'], 'papajohns'],
    [['pizza', 'hut'], 'pizzahut'], [['trader', 'joes'], 'traderjoes'], [['whole', 'foods'], 'wholefoods'],
    [['shake', 'shack'], 'shakeshack'], [['raising', 'canes'], 'raisingcanes'], [['red', 'robin'], 'redrobin'],
    [['buffalo', 'wild', 'wings'], 'buffalowildwings'], [['waffle', 'house'], 'wafflehouse'], [['cracker', 'barrel'], 'crackerbarrel'],
    [['krispy', 'kreme'], 'krispykreme'], [['tim', 'hortons'], 'timhortons'], [['great', 'value'], 'greatvalue'],
    [['chick', 'fil', 'a'], 'chickfila'], [['taco', 'bell'], 'tacobell'], [['dunkin', 'donuts'], 'dunkindonuts'],
    [['smoothie', 'king'], 'smoothieking'], [['jamba', 'juice'], 'jambajuice'], [['tropical', 'smoothie'], 'tropicalsmoothie'],
    [['wendys'], 'wendys'], [['mcdonalds'], 'mcdonalds'],
    [['lean', 'cuisine'], 'leancuisine'], [['healthy', 'choice'], 'healthychoice'], [['smart', 'ones'], 'smartones'], [['weight', 'watchers'], 'weightwatchers'],
    ...BRAND_JOINS,
  ];
  for (let i = 0; i < toks.length; i++) {
    for (const [ws, rep] of pairs) {
      if (ws.every((w, k) => toks[i + k]?.w === w)) {
        // Don't eat a food's own name: "hard boiled egg" and "air fried" are fine joined; "fat free milk" is an alias of its own.
        toks.splice(i, ws.length, { r: ws.join(' '), w: rep, c: rep, joined: true });
        break;
      }
    }
  }
  // "a bit", "a little", "a lot": the joined token reads as a vague amount.
  for (const t of toks) {
    if (t.w === 'abit') { t.w = 'bit'; t.c = 'bit'; t.vagueJoined = 'a'; }
    if (t.w === 'alittle') { t.w = 'little'; t.c = 'little'; t.vagueJoined = 'a'; }
    if (t.w === 'alot') { t.w = 'lot'; t.c = 'lot'; t.vagueJoined = 'a'; }
  }
}

/** Is the word at i a unit or size word here rather than a food ("a shot of", "2 cups", "a cup of joe" is still coffee)? */
function isUnitLike(toks, i) {
  const c = toks[i].c;
  if (!UNIT_WORDS[c] && !SIZE_WORDS[c]) return false;
  const next = toks[i + 1]?.w;
  if (next === 'of') return true;
  const prev = toks[i - 1]?.w;
  return !!(prev && (isNumTok(prev) || prev === 'a' || prev === 'an' || NUMBER_WORDS[prev] !== undefined)) && !!next && next !== ',' && !SOFT[next];
}

/** "1 and a half", "2 and 1/2": not a join. */
function numberAnd(toks, i) {
  if (toks[i].w !== 'and') return false;
  const prev = toks[i - 1]?.w || '';
  const next = toks[i + 1]?.w || '';
  return (isNumTok(prev) || NUMBER_WORDS[prev] !== undefined) && (next === 'a' && toks[i + 2]?.w === 'half' || /^\d+\/\d+$/.test(next) || next === 'half');
}

/**
 * One chunk ("2 large scrambled eggs", "a splash of milk", "chicken 200g") -> items:
 * { food | unknown words, qty: { value, vague, range }, unit, size, method, negated }.
 */
function readChunk(ch, spans, index, byId, notes) {
  const t = ch.toks;
  const out = [];
  let pendingQty = null;
  let pendingUnit = null;
  let pendingSize = null;
  let negate = false;
  let method = null;
  let noFat = false;
  let words = [];             // content words not yet matched
  let lastItem = null;
  let firstHadPrefix = null;
  let unitOnly = null;
  let gap = false;            // something other than food words since the last food: an amount, a unit, "no"

  const flushWords = () => {
    if (!words.length) return;
    const found = closeMatches(words, index);
    for (const f of found) {
      const it = { food: f.food, typed: f.typed, guessed: f.guessed, choices: f.choices, unknown: f.unknown, words: f.unknownWords, distance: f.distance };
      attach(it);
    }
    words = [];
  };
  const attach = (it) => {
    if (it.food?.search) {
      // A food it knows it doesn't have ("chapati", "pea milk"): look it up, offering the nearest foods.
      it.choices = closestFoods(keyOf(it.typed), index, 6).map((e) => e.food).filter((f) => !f.search).slice(0, 3);
      it.searchName = !it.guessed; it.food = null; it.unknown = true; it.guessed = false;
    }
    if (it.choices) it.choices = it.choices.filter((f) => !f.search);
    if (pendingQty || pendingUnit || pendingSize) {
      it.qty = pendingQty; it.unit = pendingUnit; it.size = pendingSize;
      if (firstHadPrefix === null) firstHadPrefix = true;
    } else if (firstHadPrefix === null) firstHadPrefix = false;
    if (negate) it.negated = true;
    if (method) it.method = method;
    it.adjacent = !!lastItem && !gap && !it.qty && !it.unit;
    gap = false;
    pendingQty = null; pendingUnit = null; pendingSize = null;
    negate = false;
    out.push(it);
    lastItem = it;
  };

  for (let k = 0; k < t.length; k++) {
    const tok = t[k];
    const span = spans[tok.i];
    if (tok.skip) continue;
    if (span) {
      flushWords();
      if (span.start === tok.i && span.suffix) attach({ food: null, unknown: true, searchName: true, typed: `${span.typed} ${span.suffix}`, choices: [span.food] });
      else if (span.start === tok.i) attach({ food: span.food, typed: span.typed, exact: span.exact, guessed: span.guessed });
      continue;
    }
    const w = tok.w;
    const c = tok.c;
    if (tok.stat) {
      gap = true;
      if (lastItem) lastItem.stated = { ...lastItem.stated, ...tok.stat };
      else ch.stats = { ...ch.stats, ...tok.stat };
      continue;
    }
    // Meal words: "breakfast", "for lunch", "post workout meal".
    if (MEAL_WORDS[w] || MEAL_WORDS[c]) { if (!notes.mealWord) notes.mealWord = MEAL_WORDS[w] || MEAL_WORDS[c]; continue; }
    if (NEGATE.has(w)) { flushWords(); negate = true; gap = true; if (w === 'no' && t[k + 1]?.w === 'oil') { /* "no oil" */ } continue; }
    // A quantity: before the food it belongs to, or after it ("eggs x3", "chicken 200g").
    const q = readQuantity(t.map((x) => ({ w: x.w })), k);
    if (q && !(spans[t[k]?.i]) && !(q.end > k && t.slice(k, q.end).some((x) => spans[x.i]))) {
      flushWords();
      gap = true;
      // What follows the number: a size and/or a unit.
      let j = q.end;
      let unit = null;
      let size = null;
      for (let guard = 0; guard < 4 && j < t.length; guard++) {
        const tc = t[j].c;
        const tw = t[j].w;
        if (spans[t[j].i]) break;
        if (unit && (UNIT_WORDS[tc] || UNIT_WORDS[tw]) && !spans[t[j].i]) { j++; if (t[j]?.w === 'of') j++; continue; }
        if (!unit && (UNIT_WORDS[tc] || UNIT_WORDS[tw] || tw === 'floz')) {
          // "egg" before "omelette" is the omelette's size.
          unit = tw === 'floz' ? 'floz' : (UNIT_WORDS[tw] || UNIT_WORDS[tc]);
          j++;
          if (t[j]?.w === 'of') j++;
          continue;
        }
        if (tc === 'egg' && /^omel/.test(t[j + 1]?.c || '')) { unit = 'egg'; j++; continue; }
        if (!size && SIZE_WORDS[tc]) { size = SIZE_WORDS[tc]; j++; if (t[j]?.w === 'of') j++; continue; }
        if (METHODS[tc] && !method) { method = tc; j++; continue; }
        if (FILLER.has(tc) && !['in', 'on'].includes(tw)) { j++; continue; }
        break;
      }
      const qty = { value: q.value, vague: q.vague, range: q.range, article: q.article && !unit && !size, halfOf: q.halfOf && !unit };
      // After a food that has no amount yet: "eggs 3, toast 2" or "chicken 200g" (unless the chunk is written amount-first).
      const nextIsFood = j < t.length && (spans[t[j].i] || (!FILLER.has(t[j].c) && !METHODS[t[j].c] && !NEGATE.has(t[j].w) && t[j].w !== ','));
      if (lastItem && !lastItem.qty && !lastItem.unit && (!nextIsFood || firstHadPrefix === false)) {
        lastItem.qty = qty; lastItem.unit = unit; lastItem.size = lastItem.size || size;
      } else if (!nextIsFood && !lastItem) {
        unitOnly = { qty, unit, size };
      } else {
        pendingQty = qty; pendingUnit = unit; pendingSize = size;
      }
      k = j - 1;
      continue;
    }
    // A unit with no number: "a cup of" is read above; "cup of rice", "slice of pizza", "bowl of cereal".
    if ((UNIT_WORDS[c] || UNIT_WORDS[w]) && (t[k + 1]?.w === 'of' || (!words.length && k + 1 < t.length && !FILLER.has(t[k + 1].c)))) {
      flushWords();
      gap = true;
      pendingUnit = UNIT_WORDS[w] || UNIT_WORDS[c];
      if (t[k + 1]?.w === 'of') k++;
      continue;
    }
    if (SIZE_WORDS[c] && SIZE_WORDS[c] !== null) {
      flushWords();
      gap = true;
      if (lastItem && !lastItem.size && k === t.length - 1) lastItem.size = SIZE_WORDS[c];
      else pendingSize = SIZE_WORDS[c];
      continue;
    }
    if (METHODS[c] || METHODS[w]) {
      const m = METHODS[c] ? c : w;
      flushWords();
      if (lastItem && !lastItem.method && (out.length && k > 0 && !pendingQty && !pendingUnit && k === t.length - 1)) lastItem.method = m;
      else method = m;
      if (m === 'dry' || m === 'nonstick') noFat = true;
      continue;
    }
    if (w === 'x' && lastItem && isNumTok(t[k + 1]?.w || '')) {
      lastItem.qty = { value: numValue(t[k + 1].w) }; k++; continue;
    }
    if (FILLER.has(c) || FILLER.has(w)) { flushWords(); continue; }
    // A unit word after its food ("pizza slice", "rice cup"): the food's unit. Never a misspelled food ("slice" is not "spice").
    if (UNIT_WORDS[c] || UNIT_WORDS[w]) {
      flushWords();
      if (lastItem && !lastItem.unit) lastItem.unit = UNIT_WORDS[c] || UNIT_WORDS[w];
      continue;
    }
    words.push(tok);
  }
  flushWords();
  if (pendingUnit && lastItem && !lastItem.unit && !lastItem.qty) { lastItem.unit = pendingUnit; lastItem.qty = pendingQty; }
  if (!out.length && unitOnly) ch.quantityOnly = unitOnly;
  if (!out.length && (pendingQty || pendingUnit)) ch.quantityOnly = { qty: pendingQty, unit: pendingUnit, size: pendingSize };
  joinDishes(out);
  // A method at the end of a chunk ("eggs scrambled") or before ("scrambled eggs") goes to its foods.
  if (method) for (const it of out) if (!it.method) it.method = method;
  if (noFat) for (const it of out) it.noFat = true;
  // "in the pan", "a hurry": a chunk after "in" that names no food is dropped, not asked about.
  if (ch.join === 'in') return out.filter((it) => !it.unknown);
  // "chicken thighs on the traeger", "shrimp on the barbie": after "on", words that only say where it was cooked or eaten.
  if (ch.join === 'on') return out.filter((it) => !(it.unknown && !it.searchName && it.typed.toLowerCase().split(/\s+/).every((w) => PLACE_WORDS.has(w) || COMMON_SET.has(w))));
  return out;
}

/** Dishes a food can be the filling of: "shrimp stir fry", "steak tacos", "egg sandwich". */
const DISHES = new Set(['egg-roll', 'spring-roll', 'dumplings', 'stir-fry', 'burrito', 'taco', 'quesadilla', 'burrito-bowl', 'fried-rice', 'curry', 'sandwich', 'pad-thai', 'soup', 'pizza', 'ramen', 'sushi', 'nachos', 'chili', 'pepperoni-pizza',
  'kebab', 'gyro', 'shawarma', 'biryani', 'meatballs', 'chicken-wrap', 'fajitas', 'enchiladas', 'tamales', 'dumplings', 'poke-bowl', 'lo-mein', 'pho', 'teriyaki-bowl', 'lasagna', 'omelette-dish', 'quiche', 'breakfast-sandwich', 'crunchwrap', 'enchiladas', 'udon', 'banh-mi', 'pad-see-ew']);
const FILLINGS = new Set(['lobster', 'crab', 'corned-beef', 'meatloaf', 'chicken-katsu', 'chicken-breast', 'chicken-thigh', 'rotisserie-chicken', 'steak', 'ribeye', 'ground-beef', 'ground-beef-80', 'ground-beef-90', 'ground-beef-93', 'ground-turkey', 'shrimp', 'white-fish', 'salmon', 'tuna', 'pork-chop', 'pulled-pork', 'tofu', 'egg', 'ham', 'deli-turkey', 'bacon', 'sausage', 'chicken-sausage', 'black-beans', 'pinto-beans', 'mixed-vegetables', 'broccoli', 'spinach', 'mushrooms', 'bell-pepper', 'onion', 'cheddar', 'mozzarella', 'meatballs', 'chicken-tenders', 'fried-chicken', 'pepperoni', 'hard-boiled-egg', 'egg-white', 'avocado', 'lentils', 'chickpeas', 'chicken-salad', 'lamb', 'brisket', 'ground-chicken', 'kimchi', 'potato', 'hash-browns', 'swiss-cheese', 'provolone', 'american-cheese', 'pepper-jack', 'turkey-bacon', 'white-rice', 'brown-rice', 'processed-cheese', 'roast-beef', 'pastrami', 'salami', 'feta', 'goat-cheese', 'tomato', 'jalapeno', 'ranch', 'teriyaki-chicken', 'chicken-parm', 'cheesesteak']);

/**
 * Foods written next to each other with nothing between them:
 *   - a filling and a dish are one dish ("shrimp stir fry", "steak tacos")
 *   - two or more foods with a word it doesn't know between them are one food it doesn't know ("chicken caesar
 *     wrap"): reading it as chicken and a tortilla would be a confident wrong answer, so it's searched for instead.
 */
/** Words that say which kind of the next food it is ("honey ham", "turkey pepperoni", "oat milk latte", "protein
 * pancakes"): one food, not two. Each describing food maps the foods it describes to the food the pair is. */
const SAME = (ids) => Object.fromEntries(ids.map((id) => [id, id]));
const MILK_DRINKS = SAME(['protein-drink', 'creamer', 'whole-milk', 'skim-milk', 'chocolate-milk', 'latte', 'cappuccino', 'mocha', 'chai-latte', 'matcha-latte', 'hot-chocolate', 'flavored-latte', 'frappuccino', 'coffee']);
const FRUITS = ['banana', 'apple', 'orange', 'clementine', 'strawberries', 'blueberries', 'raspberries', 'mixed-berries', 'grapes', 'watermelon', 'melon', 'pineapple', 'mango', 'peach', 'pear', 'cherries', 'kiwi', 'raisins', 'dates', 'coconut', 'papaya', 'pomegranate', 'figs', 'apricot', 'grapefruit', 'lemonade'];
const FRUIT_YOGURT = { yogurt: 'fruit-yogurt' };
const DESCRIBES = {
  ...Object.fromEntries(FRUITS.filter((f) => f !== 'lemonade').map((f) => [f, FRUIT_YOGURT])),
  'fried-chicken': { 'chicken-drumstick': 'fried-chicken', 'chicken-thigh': 'fried-chicken', 'chicken-breast': 'fried-chicken', 'chicken-wings': 'chicken-wings' },
  tea: { 'matcha-latte': 'matcha-latte', 'chai-latte': 'chai-latte', 'bubble-tea': 'bubble-tea', 'sweet-tea': 'sweet-tea' },
  'mixed-vegetables': SAME(['egg-roll', 'spring-roll', 'samosa', 'dumplings', 'fried-rice', 'lo-mein', 'stir-fry', 'pizza', 'soup', 'burrito', 'quiche']),
  egg: { omelette: 'omelette', 'egg-white': 'egg-white' },
  'egg-white': { omelette: 'omelette' },
  pbj: { sandwich: 'pbj' },
  ghee: { butter: 'ghee' },
  yogurt: { 'fruit-yogurt': 'fruit-yogurt', 'greek-yogurt': 'greek-yogurt', 'plant-yogurt': 'plant-yogurt', 'greek-yogurt-full': 'greek-yogurt-full' },
  'greek-yogurt': { 'protein-drink': 'protein-drink', creamer: 'creamer', yogurt: 'greek-yogurt' },
  'ice-cream': { whey: 'milkshake', 'protein-drink': 'milkshake' },
  wine: { vinaigrette: 'vinaigrette' },
  coconut: { sugar: 'sugar', water: 'coconut-water', 'coconut-milk': 'coconut-milk' },
  mocha: { frappuccino: 'frappuccino' },
  'game-meat': { 'beef-jerky': 'beef-jerky', hamburger: 'game-meat', steak: 'game-meat', sausage: 'sausage', 'ground-beef': 'game-meat' },
  honey: { ...SAME(['ham', 'deli-turkey', 'roast-turkey', 'peanuts', 'almonds', 'cashews', 'mixed-nuts', 'chicken-wings', 'salmon', 'granola', 'cheerios', 'oats', 'greek-yogurt', 'bbq-sauce', 'walnuts', 'pecans']), mustard: 'honey-mustard' },
  'deli-turkey': { ...SAME(['pepperoni', 'chili', 'meatballs', 'hot-dog', 'turkey-bacon', 'ground-turkey', 'chicken-sausage', 'beef-jerky']), sausage: 'chicken-sausage', bacon: 'turkey-bacon', 'ground-beef': 'ground-turkey', hamburger: 'ground-turkey' },
  'roast-turkey': { sausage: 'chicken-sausage', bacon: 'turkey-bacon', 'ground-beef': 'ground-turkey' },
  ham: { steak: 'ham' },
  steak: SAME(['hot-dog', 'beef-jerky', 'ribs', 'sausage', 'meatballs']),
  pizza: { pepperoni: 'pepperoni-pizza', sausage: 'meat-pizza', bacon: 'meat-pizza' },
  bun: { 'french-toast': 'french-toast', 'cinnamon-roll': 'cinnamon-roll' },
  'wheat-bread': SAME(['cheerios', 'cereal', 'crackers', 'bagel', 'english-muffin', 'tortilla', 'pancakes', 'waffles', 'pasta', 'bun', 'pita', 'naan', 'dinner-roll', 'couscous']),
  'breakfast-sandwich': { burrito: 'burrito', taco: 'taco', quesadilla: 'quesadilla', crunchwrap: 'crunchwrap', biscuit: 'breakfast-sandwich', croissant: 'breakfast-sandwich', bagel: 'breakfast-sandwich', 'english-muffin': 'breakfast-sandwich', sandwich: 'breakfast-sandwich', bun: 'breakfast-sandwich', tortilla: 'breakfast-sandwich' },
  'rotisserie-chicken': { 'chicken-thigh': 'rotisserie-chicken', 'chicken-breast': 'rotisserie-chicken', 'chicken-drumstick': 'rotisserie-chicken', 'chicken-wings': 'rotisserie-chicken' },
  tuna: { steak: 'tuna' },
  salmon: { steak: 'salmon' },
  'pork-chop': { ...SAME(['pulled-pork', 'sausage', 'ribs', 'pork-belly', 'dumplings', 'tamales', 'egg-roll', 'spring-roll', 'banh-mi', 'fried-rice', 'lo-mein']) },
  'chicken-breast': { ...SAME(['chicken-sausage', 'chicken-nuggets', 'chicken-tenders', 'chicken-wings', 'chicken-wrap', 'chicken-sandwich', 'chicken-parm', 'chicken-alfredo', 'chicken-katsu', 'chicken-drumstick', 'teriyaki-chicken', 'fried-chicken', 'fried-food-misc', 'lo-mein', 'chicken-salad']), sausage: 'chicken-sausage', 'hot-dog': 'chicken-sausage' },
  milk: MILK_DRINKS, 'whole-milk': MILK_DRINKS, 'skim-milk': MILK_DRINKS, 'oat-milk': MILK_DRINKS, 'almond-milk': MILK_DRINKS, 'soy-milk': MILK_DRINKS, 'coconut-milk': MILK_DRINKS,
  sugar: SAME(['latte', 'cappuccino', 'mocha', 'chai-latte', 'flavored-latte', 'coffee', 'oatmeal', 'oats']),
  water: { 'hard-seltzer': 'hard-seltzer', 'diet-soda': 'diet-soda' },
  coffee: SAME(['latte', 'cappuccino', 'mocha', 'flavored-latte', 'frappuccino', 'cake', 'ice-cream', 'whey', 'protein-drink']),
  whey: SAME(['smoothie', 'acai-bowl', 'pasta', 'pancakes', 'waffles', 'cookie', 'brownie', 'cereal', 'ice-cream', 'light-ice-cream', 'donut', 'muffin', 'bread', 'pizza', 'granola', 'mac-and-cheese', 'popcorn', 'pudding', 'french-toast', 'crepe', 'chia-pudding', 'hot-chocolate', 'chips', 'potato-chips', 'tortilla-chips', 'cheerios']),
};
// A plain milk word before a yogurt, and a milk maker's name before another milk: "whole milk greek yogurt", "silk almond milk".
Object.assign(DESCRIBES['whole-milk'] = { ...DESCRIBES['whole-milk'] }, { 'greek-yogurt': 'greek-yogurt-full', yogurt: 'yogurt', 'fruit-yogurt': 'fruit-yogurt' });
Object.assign(DESCRIBES['soy-milk'] = { ...DESCRIBES['soy-milk'] }, { 'almond-milk': 'almond-milk', 'oat-milk': 'oat-milk', 'plant-yogurt': 'plant-yogurt', 'coconut-milk': 'coconut-milk' });
// "blueberry munchkins", "banana pancakes": the fruit says which kind of baked thing.
for (const f of FRUITS) if (f !== 'lemonade') DESCRIBES[f] = { ...DESCRIBES[f], 'chocolate-milk': 'chocolate-milk', 'donut-holes': 'donut-holes', donut: 'donut', muffin: 'muffin', pancakes: 'pancakes', waffles: 'waffles', scone: 'scone', crepe: 'crepe', cheesecake: 'cheesecake', pie: 'pie' };
// A dish and what's in it, said after it: "pad thai chicken", "banh mi pork", "gyro pita".
for (const d of ['poke-bowl', 'burrito-bowl', 'biryani', 'breakfast-sandwich', 'pot-pie', 'pad-thai', 'banh-mi', 'fajitas', 'curry', 'udon', 'lo-mein', 'fried-rice', 'stir-fry', 'ramen', 'pho', 'burrito', 'taco', 'quesadilla', 'sandwich', 'gyro', 'shawarma', 'kebab'])
  DESCRIBES[d] = { ...Object.fromEntries([...FILLINGS].map((f) => [f, d])), pita: d, tortilla: d, bun: d, ...DESCRIBES[d] };
DESCRIBES['white-rice'] = { ...DESCRIBES['white-rice'], 'spanish-rice': 'spanish-rice' };
// "oreo double stuf 3 cookies", "fig newtons 2 cookies": the cookie it is, said again.
DESCRIBES.oreo = { ...DESCRIBES.oreo, cookie: 'oreo' };
DESCRIBES.salmon = { ...DESCRIBES.salmon, 'teriyaki-chicken': 'salmon' };
DESCRIBES['sugar-free-energy'] = { ...DESCRIBES['sugar-free-energy'], preworkout: 'preworkout' };
DESCRIBES['energy-drink'] = { ...DESCRIBES['energy-drink'], preworkout: 'preworkout' };
DESCRIBES['fish-sticks'] = { ...DESCRIBES['fish-sticks'], 'chicken-nuggets': 'fish-sticks' };
DESCRIBES['cinnamon-roll'] = { ...DESCRIBES['cinnamon-roll'], 'dinner-roll': 'cinnamon-roll' };
DESCRIBES['meat-pizza'] = { ...DESCRIBES['meat-pizza'], omelette: 'omelette' };
DESCRIBES.oatmeal = { ...DESCRIBES.oatmeal, cookie: 'cookie' };
DESCRIBES.oats = { ...DESCRIBES.oats, cookie: 'cookie' };
DESCRIBES.ramen = { ...DESCRIBES.ramen, pasta: 'ramen' };
DESCRIBES['korean-bbq'] = { ...DESCRIBES['korean-bbq'], 'pork-belly': 'pork-belly' };
DESCRIBES.mcflurry = { ...DESCRIBES.mcflurry, oreo: 'mcflurry', 'candy-bar': 'mcflurry', reeses: 'mcflurry', mms: 'mcflurry', cookie: 'mcflurry', brownie: 'mcflurry', cheesecake: 'mcflurry' };
DESCRIBES.pizza = { ...DESCRIBES.pizza, 'mixed-vegetables': 'pizza' };
for (const c of ['cheddar', 'american-cheese', 'mozzarella', 'pepper-jack', 'swiss-cheese', 'provolone']) DESCRIBES[c] = { ...DESCRIBES[c], 'string-cheese': 'string-cheese' };
DESCRIBES.croissant = { ...DESCRIBES.croissant, 'breakfast-sandwich': 'breakfast-sandwich' };
DESCRIBES.cheeseburger = { ...DESCRIBES.cheeseburger, hamburger: 'cheeseburger' };
DESCRIBES.preworkout = { ...DESCRIBES.preworkout, 'sugar-free-energy': 'preworkout', gummies: 'preworkout', 'chewy-candy': 'preworkout' };
for (const m of ['almond-milk', 'oat-milk', 'soy-milk', 'coconut-milk']) DESCRIBES[m] = { ...DESCRIBES[m], milk: m };
DESCRIBES.multivitamin = { ...DESCRIBES.multivitamin, gummies: 'multivitamin' };
DESCRIBES['deli-turkey'] = { ...DESCRIBES['deli-turkey'], meatloaf: 'meatloaf' };
DESCRIBES['ground-turkey'] = { ...DESCRIBES['ground-turkey'], meatloaf: 'meatloaf' };
DESCRIBES['korean-bbq'] = { ...DESCRIBES['korean-bbq'], ribs: 'korean-bbq' };
DESCRIBES.pasta = { ...DESCRIBES.pasta, 'spaghetti-meat-sauce': 'spaghetti-meat-sauce' };
DESCRIBES['sour-cream'] = { ...DESCRIBES['sour-cream'], enchiladas: 'enchiladas' };
DESCRIBES['fig-bar'] = { ...DESCRIBES['fig-bar'], cookie: 'fig-bar' };
DESCRIBES.honey = { ...DESCRIBES.honey, 'peanut-butter': 'peanut-butter', 'almond-butter': 'almond-butter' };
DESCRIBES.yogurt = { ...DESCRIBES.yogurt, ...Object.fromEntries(FRUITS.filter((f) => f !== 'lemonade').map((f) => [f, 'fruit-yogurt'])) };
// "taco soup", "tortellini soup", "spam fried rice", "chicken broccoli rice casserole": what's in it, said before it.
for (const f of FOODS) {
  DESCRIBES[f.id] = { soup: 'soup', 'cream-soup': 'cream-soup', 'green-bean-casserole': 'green-bean-casserole', ...DESCRIBES[f.id] };
  if (FILLINGS.has(f.id) || ['spam', 'mixed-vegetables', 'kimchi', 'pineapple'].includes(f.id)) DESCRIBES[f.id] = { 'fried-rice': 'fried-rice', ...DESCRIBES[f.id] };
}
DESCRIBES.butter = { ...DESCRIBES.butter, croissant: 'croissant', popcorn: 'popcorn' };
DESCRIBES.pizza = { ...DESCRIBES.pizza, cheddar: 'pizza', mozzarella: 'pizza' };
DESCRIBES.honey = { ...DESCRIBES.honey, 'wheat-bread': 'wheat-bread', bread: 'bread', 'english-muffin': 'english-muffin' };
for (const d of ['chai-latte', 'latte', 'matcha-latte', 'cappuccino', 'mocha', 'flavored-latte', 'frappuccino', 'cold-brew', 'coffee', 'bubble-tea'])
  if (d !== 'coffee') DESCRIBES[d] = { ...DESCRIBES[d], oats: d, 'oat-milk': d, 'almond-milk': d, 'soy-milk': d, 'coconut-milk': d, 'skim-milk': d, 'whole-milk': d };
// "spinach salad", "cucumber tomato salad": a salad of it.
DESCRIBES.sourdough = { ...DESCRIBES.sourdough, pancakes: 'pancakes', waffles: 'waffles' };
DESCRIBES.onion = { ...DESCRIBES.onion, 'cream-cheese': 'cream-cheese' };
for (const v of ['cucumber', 'tomato', 'kale', 'spinach', 'broccoli', 'carrots', 'beets', 'cabbage', 'onion', 'bell-pepper', 'corn', 'black-beans', 'chickpeas', 'quinoa', 'avocado', 'strawberries', 'apple', 'arugula']) DESCRIBES[v] = { ...DESCRIBES[v], salad: 'salad' };
/** Restaurant and shop names: next to a food they only say where it came from ("Chick-fil-A nuggets"). */
const BRANDS = new Set(['burgerking', 'olivegarden', 'texasroadhouse', 'cheesecakefactory', 'fiveguys', 'pandaexpress', 'jerseymikes', 'jimmyjohns', 'dairyqueen', 'innout', 'littlecaesars', 'papajohns', 'pizzahut', 'traderjoes', 'wholefoods', 'shakeshack', 'raisingcanes', 'redrobin', 'buffalowildwings', 'wafflehouse', 'crackerbarrel', 'krispykreme', 'timhortons', 'greatvalue', 'tacobell', 'dunkindonuts', 'smoothieking', 'jambajuice', 'tropicalsmoothie', 'outback', 'longhorn', 'ihop', 'dennys', 'bojangles', 'zaxbys', 'culvers', 'chickfila', 'chickfilla', 'mcdonalds', 'mcdonald', 'pandaexpress', 'panda', 'subway', 'tacobell', 'chipotle', 'wendys', 'burgerking', 'dunkin', 'dunkindonuts', 'starbucks', 'jerseymikes', 'jerseymike', 'popeyes', 'kfc', 'dominos', 'pizzahut', 'papajohns', 'fiveguys', 'innout', 'sonic', 'arbys', 'smoothieking', 'totinos', 'kirkland', 'traderjoes', 'costco', 'wawa', 'sheetz', 'canes', 'raisingcanes', 'wingstop', 'jimmyjohns', 'firehouse', 'panera', 'olivegarden', 'applebees', 'chilis', 'dq', 'dairyqueen', 'jackinthebox', 'whataburger', 'culvers', 'shakeshack', 'qdoba', 'moes', 'cava', 'sweetgreen', 'tropicalsmoothie', 'jambajuice', 'jamba', 'krispykreme', 'timhortons', 'greatvalue', 'kraft', 'quaker', 'kelloggs', 'generalmills']);
/**
 * A flavor in front of a food that comes in flavors is that food ("strawberry protein shake", "berry smoothie",
 * "blueberry scone", "decaf latte"), and a sauce or seasoning in front of a meat or fish is that meat or fish
 * ("bbq chicken", "teriyaki salmon"). Works for any pair of the two kinds, not a list of pairs.
 */
const FLAVORS = new Set([...FRUITS, 'milk-chocolate', 'dark-chocolate', 'nutella', 'jam', 'bell-pepper', 'jalapeno', 'peanut-butter', 'almond-butter', 'cashew-butter', 'pb2', 'cookie', 'oreo', 'honey', 'syrup', 'sugar', 'spices', 'heavy-cream', 'whipped-cream', 'oats', 'almonds', 'pecans', 'walnuts', 'mixed-nuts', 'peanuts', 'macadamia', 'butternut-squash', 'collard-greens', 'salad', 'spinach', 'kale', 'cheesecake', 'brownie', 'marshmallows', 'reeses', 'candy-bar', 'mms', 'cinnamon-roll', 'matcha-latte', 'carrots']);
const FLAVORED = new Set(['whey', 'protein-drink', 'protein-bar', 'granola-bar', 'smoothie', 'acai-bowl', 'bagel', 'scone', 'muffin', 'pancakes', 'waffles', 'oatmeal', 'instant-oatmeal', 'greek-yogurt', 'yogurt', 'fruit-yogurt', 'ice-cream', 'light-ice-cream', 'frozen-yogurt', 'milkshake', 'latte', 'cappuccino', 'mocha', 'chai-latte', 'matcha-latte', 'flavored-latte', 'frappuccino', 'cake', 'donut', 'pie', 'cheesecake', 'cereal', 'crepe', 'french-toast', 'brownie', 'pop-tart', 'chia-pudding', 'pudding', 'kefir', 'mcflurry', 'bubble-tea', 'sweet-tea', 'lemonade', 'energy-drink', 'sugar-free-energy', 'hard-seltzer', 'cinnamon-roll', 'pastry-dessert', 'cookie', 'bakery-cookie', 'creamer', 'hot-chocolate', 'mixed-drink', 'margarita', 'popsicle', 'cobbler', 'jam', 'cream-cheese', 'croissant', 'hummus', 'yogurt-parfait']);
const SAUCES = new Set(['bbq-sauce', 'teriyaki-sauce', 'teriyaki-chicken', 'hot-sauce', 'honey', 'honey-mustard', 'spices', 'soy-sauce', 'ranch', 'mustard', 'garlic', 'salsa', 'chick-fil-a-sauce', 'alfredo', 'marinara', 'curry']);
const SAUCED = new Set(['chicken-breast', 'chicken-thigh', 'chicken-wings', 'chicken-drumstick', 'salmon', 'shrimp', 'steak', 'pork-chop', 'tofu', 'tempeh', 'ribs', 'meatballs', 'white-fish', 'chicken-tenders', 'chicken-nuggets', 'scallops', 'pulled-pork', 'ground-turkey', 'ground-beef', 'rotisserie-chicken', 'lamb', 'fries', 'potato', 'sweet-potato', 'cauliflower', 'brussels-sprouts', 'tuna']);
/** Things that come in kinds and flavors: a food word next to one says which kind ("onion bagel", "bbq lays",
 *  "premier protein chocolate", "butter pecan ice cream"), not another food. */
const ABSORB = new Set(['potato-chips', 'tortilla-chips', 'pita-chips', 'sun-chips', 'veggie-straws', 'popcorn', 'pretzels', 'soft-pretzel',
  'crackers', 'rice-cake', 'protein-bar', 'granola-bar', 'candy-bar', 'protein-drink', 'whey', 'meal-replacement', 'mass-gainer', 'preworkout',
  'electrolytes', 'ice-cream', 'light-ice-cream', 'frozen-yogurt', 'mcflurry', 'milkshake', 'cereal', 'cheerios', 'granola', 'instant-oatmeal',
  'greek-yogurt', 'greek-yogurt-full', 'yogurt', 'fruit-yogurt', 'plant-yogurt', 'kefir', 'gummies', 'chewy-candy', 'mms', 'string-cheese', 'mustard', 'mayo',
  'salsa', 'vinaigrette', 'syrup', 'gravy', 'hummus', 'bagel', 'bun', 'english-muffin', 'naan', 'pita', 'dinner-roll', 'creamer', 'sports-drink',
  'zero-sports-drink', 'soda', 'diet-soda', 'sweet-tea', 'bubble-tea', 'lemonade', 'energy-drink', 'sugar-free-energy', 'hard-seltzer', 'pb2',
  'cookie', 'bakery-cookie', 'donut', 'muffin', 'cake', 'pie', 'cheesecake', 'pudding', 'popsicle', 'cupcake', 'rice-krispie-treat', 'pop-tart',
  'fruit-snacks', 'trail-mix', 'jerky', 'beef-jerky', 'pork-rinds', 'hot-pocket', 'soup', 'cream-soup', 'seeds', 'quinoa', 'kombucha', 'sparkling-water', 'flavored-water', 'vitamin-water', 'cobbler']);
/** Main foods: next to a thing that comes in kinds they're a food of their own ("chicken and salsa" aside). */
const NOT_FLAVOR = new Set(['chicken-breast', 'chicken-thigh', 'chicken-wings', 'chicken-drumstick', 'rotisserie-chicken', 'fried-chicken', 'chicken-tenders',
  'chicken-nuggets', 'steak', 'ribeye', 'ground-beef', 'ground-beef-80', 'ground-beef-90', 'ground-beef-93', 'ground-turkey', 'ground-chicken', 'pork-chop', 'pulled-pork',
  'salmon', 'tuna', 'shrimp', 'white-fish', 'tofu', 'egg', 'egg-white', 'white-rice', 'brown-rice', 'pasta', 'potato', 'sweet-potato', 'fries', 'bread',
  'hamburger', 'cheeseburger', 'pizza', 'sandwich', 'burrito', 'taco', 'salad', 'soup', 'milk', 'whole-milk', 'skim-milk', 'oat-milk', 'almond-milk', 'soy-milk',
  'coconut-milk', 'water', 'coffee', 'tea', 'beer', 'wine', 'liquor', 'oatmeal', 'oats', ...DISHES]);
const PRODUCTS = new Set(['protein-bar', 'granola-bar', 'protein-drink', 'whey', 'meal-replacement', 'ice-cream', 'light-ice-cream', 'frozen-yogurt', 'popcorn', 'pb2',
  'cereal', 'greek-yogurt', 'yogurt', 'fruit-yogurt', 'creamer', 'milkshake', 'mcflurry', 'flavored-latte', 'frappuccino', 'coffee']);
const SWEETS = new Set(['cake', 'cookie', 'bakery-cookie', 'donut', 'brownie', 'cheesecake', 'pie', 'muffin', 'cinnamon-roll', 'cookie-dough', 'oreo', 'candy-bar', 'reeses',
  'mms', 'pop-tart', 'cake-pop', 'smores', 'churros', 'cobbler']);
const JUICES = new Set(['grape-juice', 'orange-juice', 'apple-juice', 'lemonade', 'cranberry-juice', 'fruit-punch']);
const AFTER_FLAVOR = new Set(['energy-drink', 'sugar-free-energy', 'hard-seltzer', 'sports-drink', 'zero-sports-drink', 'whey', 'protein-drink', 'protein-bar', 'electrolytes', 'preworkout', 'bcaa', 'kombucha', 'diet-soda', 'soda', 'water', 'collagen', 'greens-powder']);
const CHEESES = new Set(['cheddar', 'american-cheese', 'mozzarella', 'parmesan', 'feta', 'swiss-cheese', 'provolone', 'pepper-jack', 'goat-cheese', 'brie', 'babybel', 'ricotta', 'string-cheese', 'cottage-cheese']);
const BREADY = new Set(['naan', 'pita', 'french-bread', 'sourdough', 'wheat-bread', 'banana-bread', 'cornbread', 'texas-toast', 'bagel', 'tortilla', 'corn-tortilla', 'english-muffin']);
/** Words after a food that make it a whole plate or combo ("fried chicken dinner", "hummus plate"). */
const PLATE_WORDS = new Set(['plate', 'platter', 'combo', 'meal', 'dinner', 'basket', 'slam', 'buffet', 'special', 'specials', 'plates', 'platters', 'combos', 'meals', 'dinners', 'baskets'].map(canon));
/** Words in front of a food that change it too much to use the plain food's numbers ("keto bread"). */
const SEARCH_WORDS = new Set(['zerosugar', 'gardein', 'egglife', 'caulipower', 'smartsweets', 'leancuisine', 'healthychoice', 'smartones', 'weightwatchers', 'keto', 'lowcarb', 'carbbalance', 'sugarfree', 'dairyfree', 'vegan', 'cauliflowercrust', 'sugar free', 'low carb', 'dairy free', 'carb balance', 'cauliflower crust', 'zerocarb', 'nocarb'].map((w) => w.replace(/[^a-z]/g, '')));
const brandKey = (typed) => (typed || '').toLowerCase().replace(/[^a-z]/g, '');
for (const n of BRAND_NAMES.filter((b) => !LOOKUP_KIND.test(b))) {
  // A maker whose name is also a food's name ("nutella") is read as that food.
  if (!defaultIndex().exact.has(keyOf(brandWords(n)))) BRANDS.add(brandKey(n));
}

const SMOOTHIE_SHOPS = new Set(['jambajuice', 'jamba', 'smoothieking', 'tropicalsmoothie']);
const PIZZA_SHOPS = new Set(['dominos', 'pizzahut', 'papajohns', 'littlecaesars', 'marcos', 'costco', 'tombstone', 'digiorno', 'redbaron', 'totinos', 'freschetta']);
const MEX_SHOPS = new Set(['tacobell', 'chipotle', 'qdoba', 'moes', 'rubios', 'tacocabana', 'deltaco', 'chuys', 'tacobueno']);
const SHOP_FOODS = new Set(['hamburger', 'cheeseburger', 'chicken-sandwich', 'fried-chicken', 'chicken-tenders', 'pizza', 'sandwich', 'burrito', 'taco', 'donut', 'coffee']);
const BRAND_NAME_KEYS = new Set(BRAND_NAMES.map((n) => n.toLowerCase().replace(/[^a-z]/g, '')));
const SUB_SHOPS = new Set(['subway', 'jerseymikes', 'jerseymike', 'jimmyjohns', 'firehouse', 'firehousesubs', 'potbelly', 'jasonsdeli', 'whichwich', 'sheetz', 'wawa']);
const SHAKE_MAKERS = new Set(['fairlife', 'premier', 'premierprotein', 'corepower', 'musclemilk', 'orgain', 'ensure']);
const PIZZA_KIND = { 'mixed-vegetables': 'pizza', pepperoni: 'pepperoni-pizza', sausage: 'meat-pizza', cheddar: 'pizza', mozzarella: 'pizza' };
const SEARCH_HEADS = new Set(['burrito', 'taco', 'quesadilla', 'sandwich', 'chicken-wrap', 'crunchwrap', 'enchiladas', 'tamales', 'pasta', 'fried-rice', 'pizza', 'salad', 'soup', 'curry', 'gyro', 'fruit-cup', 'ramen', 'pho', 'lo-mein', 'stir-fry', 'burrito-bowl', 'smoothie', 'omelette']);
const HOLDERS = new Set(['soup', 'cream-soup', 'green-bean-casserole', 'fried-rice', 'burrito', 'taco', 'quesadilla', 'sandwich', 'chicken-wrap', 'quiche', 'breakfast-sandwich', 'crunchwrap', 'enchiladas', 'omelette-dish', 'tamales']);
const DIPS = new Set(['salsa', 'guacamole', 'processed-cheese', 'dip', 'hummus', 'ranch', 'sour-cream', 'queso', 'french-onion-dip']);
const FLAVOR_TAKERS = new Set(['bcaa', 'mcflurry', 'waffles', 'applesauce', 'cranberry-juice', 'chocolate-milk', 'crackers', 'granola', 'fig-bar', 'popsicle', 'cheetos', 'pbj', 'fruit-cup', 'sun-chips', 'donut-holes', 'donut', 'whey', 'protein-drink', 'protein-bar', 'granola-bar', 'meal-replacement', 'mass-gainer', 'preworkout', 'ice-cream', 'light-ice-cream',
  'frozen-yogurt', 'milkshake', 'sports-drink', 'zero-sports-drink', 'energy-drink', 'sugar-free-energy', 'hard-seltzer', 'popcorn', 'pb2', 'kombucha', 'bubble-tea',
  'smoothie', 'apple-juice', 'orange-juice', 'grape-juice', 'lemonade', 'electrolytes', 'potato-chips', 'tortilla-chips', 'gummies', 'chewy-candy', 'candy-bar',
  'fruit-yogurt', 'greek-yogurt', 'yogurt', 'cereal', 'instant-oatmeal', 'creamer', 'flavored-latte', 'frappuccino', 'sweet-tea', 'soda', 'diet-soda', 'water', 'sparkling-water']);
const SUB_KINDS = new Set(['sloppy-joe', 'bbq-sandwich', 'big-mac', 'chicken-sandwich', 'fish-sandwich', 'cheesesteak', 'chicken-parm', 'caprese', 'melt-sandwich', 'grilled-cheese', 'breakfast-sandwich', 'banh-mi', 'pbj', 'chicken-salad-sandwich', 'hamburger', 'cheeseburger']);
const LOOSE = 2;
/** How many letters a guessed word is from the nearest name of the food it was read as. */
function looseness(it) {
  if (typeof it.distance === 'number') return it.distance;
  const w = (it.typed || '').toLowerCase().replace(/[^a-z]/g, '');
  let best = Infinity;
  for (const n of [it.food.name, ...it.food.aliases]) {
    const f = n.toLowerCase().replace(/[^a-z]/g, '');
    if (Math.abs(f.length - w.length) <= 3) best = Math.min(best, editDistance(w, f));
  }
  return best;
}
const HEADS = new Set([...DISHES, 'samosa', 'salad', 'chicken-wings', 'deep-dish-pizza', 'meat-pizza', 'green-bean-casserole', 'cream-soup', 'spaghetti-meat-sauce', 'mac-and-cheese', 'chicken-thigh']);
HEADS.delete('omelette-dish');
const headOk = (a, b) => HEADS.has(b.food.id) && !a.food.alcohol && !JUICES.has(a.food.id) && !['soda', 'diet-soda', 'water', 'coffee', 'tea', 'beer', 'wine'].includes(a.food.id);
const PLACE_WORDS = new Set(['traeger', 'smoker', 'grill', 'griddle', 'blackstone', 'barbie', 'bbq', 'stove', 'stovetop', 'campfire', 'fire', 'pit', 'go', 'way', 'road', 'run', 'plane', 'train', 'bus', 'couch', 'beach', 'boat', 'break', 'job', 'site', 'field', 'porch', 'deck', 'side', 'house', 'me', 'him', 'her', 'them', 'us', 'it', 'a', 'an', 'the', 'my', 'our', 'his', 'their']);
const COMMON_SET = new Set(COMMON_WORDS);
const EGG_PARTS = new Set(['egg', 'egg-white', 'scrambled-eggs', 'fried-egg']);
const BFAST_FILL = new Set(['sausage', 'bacon', 'ham', 'turkey-bacon', 'canadian-bacon', 'cheddar', 'american-cheese', 'processed-cheese', 'pepper-jack', 'swiss-cheese', 'provolone', 'chicken-sausage', 'plant-sausage', 'potato', 'hash-browns']);
const BFAST_BREAD = new Set(['biscuit', 'croissant', 'dinner-roll', 'bagel', 'english-muffin', 'bun']);

function joinDishes(out) {
  // "sausage egg cheese biscuit", "bacon egg and cheese on a bagel", "taylor ham egg cheese on a roll": egg, with meat or
  // cheese, ending in a bread, is one breakfast sandwich.
  for (let i = 0; i < out.length; i++) {
    let j = i; let egg = false; let fill = 0; let other = 0;
    while (j < out.length) {
      const x = out[j];
      if (j > i && !(x.adjacent || x.join === 'and' || x.join === 'on' || x.join === 'with') || x.negated) break;
      if (x.food && EGG_PARTS.has(x.food.id)) egg = true;
      else if (x.food && BFAST_FILL.has(x.food.id)) fill++;
      else if (x.food && BFAST_BREAD.has(x.food.id)) break;
      else if (x.unknown && !x.searchName && x.typed.split(' ').length <= 2) other++;
      else break;
      j++;
    }
    if (j >= out.length || j === i || !out[j].food || !BFAST_BREAD.has(out[j].food.id) || !egg || fill + other < 1 || other > 1) continue;
    if (!(out[j].adjacent || ['and', 'on', 'with'].includes(out[j].join))) continue;
    const typed = out.slice(i, j + 1).map((x) => x.typed).join(' ');
    const first = out[i];
    out.splice(i, j - i + 1, { ...first, food: FOOD_BY_ID.get('breakfast-sandwich'), unknown: false, typed, qty: first.qty || out[i + 1]?.qty || null, unit: null });
  }
  const after2 = (i) => out[i + 2];
  // "smashburger smash fries", "pizza hut wings": a shop named for its food, then another of its foods, is that food.
  for (let i = 0; i + 1 < out.length; i++) {
    const [a, b] = [out[i], out[i + 1]];
    if (!a.food || !b.food || !b.adjacent || a.qty || a.negated || b.negated || a.food.id === b.food.id || !SHOP_FOODS.has(a.food.id) || !BRAND_NAME_KEYS.has(brandKey(a.typed))) continue;
    if (DIPS.has(b.food.id) || DESCRIBES[a.food.id]?.[b.food.id]) continue;
    b.typed = `${a.typed} ${b.typed}`; b.adjacent = a.adjacent; out.splice(i, 1); i--;
  }
  // "dried cranberries ocean spray": a maker's name read as its food, after a food, says who made the first.
  for (let i = 1; i < out.length; i++) {
    const [a, b] = [out[i - 1], out[i]];
    if (!a.food || !b.food || !b.adjacent || b.qty || a.negated || b.negated || a.food.id === b.food.id || i !== out.length - 1) continue;
    if (!BRAND_NAME_KEYS.has(brandKey(b.typed)) || FLAVOR_TAKERS.has(a.food.id) || FLAVOR_TAKERS.has(b.food.id) || FRUITS.includes(a.food.id) || ['spices', 'bbq-sauce', 'honey'].includes(a.food.id)) continue;
    a.typed = `${a.typed} ${b.typed}`; out.splice(i, 1); i--;
  }
  // "jack links original beef jerky", "white castle original slider": a maker's name read as its food, the name of
  // its line, then the food again, is one food.
  for (let i = 0; i + 2 < out.length; i++) {
    const [a, b, c] = [out[i], out[i + 1], out[i + 2]];
    if (!a.food || !c.food || !b.unknown || b.searchName || SEARCH_WORDS.has(brandKey(b.typed)) || b.typed.split(' ').some((w) => SEARCH_WORDS.has(brandKey(w))) || a.negated || b.negated || c.negated || !b.adjacent || !c.adjacent || b.typed.split(' ').length > 3) continue;
    const into = a.food.id === c.food.id ? c.food.id : DESCRIBES[a.food.id]?.[c.food.id];
    if (!into) continue;
    c.food = FOOD_BY_ID.get(into);
    c.typed = `${a.typed} ${b.typed} ${c.typed}`; c.unknownWords = c.unknownWords || b.typed; c.qty = c.qty || a.qty || b.qty; c.unit = c.unit || a.unit; c.adjacent = a.adjacent;
    out.splice(i, 2);
  }
  // A shop name next to a food: keep the food ("Chick-fil-A nuggets", "waffle fries Chick-fil-A").
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    if (!BRANDS.has(brandKey(x.typed)) || x.negated) continue;
    const next = out[i + 1];
    const prev = out[i - 1];
    // "jamba juice strawberry", "dominos pepperoni": at a smoothie or pizza place the food names which one.
    if (next && next.food && !next.negated && SMOOTHIE_SHOPS.has(brandKey(x.typed)) && FRUITS.includes(next.food.id)) next.food = FOOD_BY_ID.get('smoothie');
    if (next && next.food && !next.negated && PIZZA_SHOPS.has(brandKey(x.typed)) && PIZZA_KIND[next.food.id]) next.food = FOOD_BY_ID.get(PIZZA_KIND[next.food.id]);
    if (next && next.food && !next.negated && MEX_SHOPS.has(brandKey(x.typed)) && next.food.id === 'potato-chips') next.food = FOOD_BY_ID.get('tortilla-chips');
    // "subway chicken teriyaki": at a sub shop a filling is the sandwich it's in.
    if (next && next.food && !next.negated && SUB_SHOPS.has(brandKey(x.typed)) && (FILLINGS.has(next.food.id) || next.food.id === 'teriyaki-chicken')) next.food = FOOD_BY_ID.get('sandwich');
    // "fairlife chocolate protein shake": a bottled shake's maker makes it the bottled drink, not a scoop of powder.
    if (next && next.food && !next.negated && SHAKE_MAKERS.has(brandKey(x.typed)) && next.food.id === 'whey') next.food = FOOD_BY_ID.get('protein-drink');
    // "wendys small chili": a size between the shop and the food.
    if (next && next.food && !next.negated && !next.adjacent && next.size && !next.qty && !x.qty) { next.typed = `${x.typed} ${next.typed}`; next.adjacent = x.adjacent; out.splice(i, 1); i--; continue; }
    // "mcdonalds medium fries": the shop's name read as its fries, then the fries.
    if (x.food && next && next.food && next.food.id === x.food.id && !next.negated) { next.qty = next.qty || x.qty; next.unit = next.unit || x.unit; next.size = next.size || x.size; next.adjacent = x.adjacent; next.typed = `${x.typed} ${next.typed}`; out.splice(i, 1); i--; continue; }
    // "number 1 combo chick fil a": a shop's name after something to look up goes with it.
    if (prev && prev.unknown && x.adjacent && !prev.negated && (!next || !next.adjacent)) { prev.typed = `${prev.typed} ${x.typed}`; out.splice(i, 1); i--; continue; }
    // "mcdonalds 10 piece nuggets": the number read after the name is the next food's.
    if (x.qty) {
      if (next && next.food && !next.qty && !next.negated) { next.qty = x.qty; next.unit = next.unit || x.unit; next.typed = `${x.typed} ${next.typed}`; out.splice(i, 1); i--; }
      continue;
    }
    // "boars head ovengold turkey", "jack links original beef jerky": a maker, the name of its line, then the food.
    if (next && next.unknown && !next.searchName && next.adjacent && !next.negated && after2(i) && after2(i).adjacent && after2(i).food && !after2(i).negated && next.typed.split(' ').length <= 4) {
      const f = after2(i);
      f.typed = `${x.typed} ${next.typed} ${f.typed}`; f.unknownWords = f.unknownWords || next.typed; f.qty = f.qty || x.qty || next.qty; f.unit = f.unit || next.unit; f.adjacent = x.adjacent;
      out.splice(i, 2); i--; continue;
    }
    // A maker's name next to a food it doesn't know: one thing to look up ("califia almond creamer").
    const after = out[i + 2];
    if (next && next.unknown && next.adjacent && !next.negated && (!x.food || x.guessed) && !(after && after.adjacent && after.food)) { next.typed = `${x.typed} ${next.typed}`; next.adjacent = x.adjacent; next.qty = next.qty || x.qty; out.splice(i, 1); i--; continue; }
    if (next && next.food && next.adjacent && !next.negated) { next.adjacent = x.adjacent; next.typed = `${x.typed} ${next.typed}`; out.splice(i, 1); i--; }
    else if (prev && prev.food && (x.adjacent || (i === out.length - 1 && !x.qty)) && !prev.negated) { prev.typed = `${prev.typed} ${x.typed}`; out.splice(i, 1); i--; }
  }
  // A word only loosely like a food, right before a food named exactly, is a word about that food: a brand, a kind
  // or a farm ("eggland's best eggs", "pasture raised eggs", "land o lakes butter"), not a misspelled food of its own.
  for (let i = out.length - 1; i >= 1; i--) {
    const a = out[i - 1];
    const b = out[i];
    if (!b.adjacent || a.negated || b.negated || !a.food || !b.food || a.food.id === b.food.id) continue;
    if (!a.guessed || b.guessed || a.typed.split(' ').length > 1 || looseness(a) < LOOSE) continue;
    if (DESCRIBES[a.food.id]?.[b.food.id]) continue;
    if (!b.unknownWords) b.unknownWords = a.typed;
    b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; b.size = b.size || a.size; b.adjacent = a.adjacent;
    b.typed = `${a.typed} ${b.typed}`;
    out.splice(i - 1, 1);
  }
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    if (!b.adjacent || a.negated || b.negated) continue;
    // The same food twice in a row is one food said two ways ("whey protein isolate", "subway footlong").
    // A describing word and the food it describes are one food ("honey ham", "turkey pepperoni").
    // Seasoning in front of a food names the dish ("lemon pepper wings", "cajun shrimp").
    // An amount in front of the pair belongs to the pair ("a blueberry scone", "3 slices turkey pepperoni").
    const aQtyOk = !a.qty || !b.qty;
    // "big mac sandwich", "chicken parm sub", "footlong steak and cheese": a sandwich and the word for a sandwich.
    const subWord = (it) => /^(sandwich|sandwiches|sub|subs|panini|hoagie|hero|grinder|footlong|6 inch|six inch)$/.test((it.typed || '').toLowerCase().trim());
    const sub = a.food && b.food && aQtyOk ? (SUB_KINDS.has(a.food.id) && b.food.id === 'sandwich' && (subWord(b) || /^(sand|sub)\w*$/.test(b.typed.trim().toLowerCase())) ? a.food.id : a.food.id === 'sandwich' && subWord(a) && SUB_KINDS.has(b.food.id) ? b.food.id : null) : null;
    let into = sub || (a.food && b.food && aQtyOk ? (a.food.id === b.food.id || (a.food.id === 'spices' && !b.food.alcohol) ? b.food.id : DESCRIBES[a.food.id]?.[b.food.id]) : null);
    if (!into && a.food && b.food && aQtyOk && a.food.id !== b.food.id) {
      const bWord = (b.typed || '').toLowerCase().trim();
      const aWord = (a.typed || '').toLowerCase().trim();
      if (a.food.id === 'collard-greens' && aWord === 'green') into = b.food.id; // "green bell pepper", "green smoothie"
      else if (FLAVORS.has(a.food.id) && FLAVORED.has(b.food.id)) into = b.food.id;
      // Fruit or chocolate milk is flavored milk.
      else if ((FRUITS.includes(a.food.id) || ['milk-chocolate', 'dark-chocolate', 'nutella'].includes(a.food.id)) && ['milk', 'whole-milk', 'skim-milk'].includes(b.food.id)) into = 'chocolate-milk';
      // A plain word for the kind of thing the first food is: "granola cereal", "siggis yogurt", "feta crumbles",
      // "core power protein", "cornbread muffin".
      else if (['granola', 'cheerios', 'cereal', 'oats', 'instant-oatmeal'].includes(a.food.id) && /^cereals?$/.test(bWord)) into = a.food.id;
      else if (['greek-yogurt', 'greek-yogurt-full', 'yogurt', 'fruit-yogurt', 'plant-yogurt', 'kefir'].includes(a.food.id) && /^yo/.test(bWord)) into = a.food.id;
      else if (CHEESES.has(a.food.id) && /^crumbl/.test(bWord)) into = a.food.id;
      else if (['protein-drink', 'meal-replacement', 'mass-gainer', 'protein-bar'].includes(a.food.id) && b.food.id === 'whey' && /^(protein|shakes?|protein shakes?)$/.test(bWord)) into = a.food.id;
      else if (a.food.id === 'cornbread' && b.food.id === 'muffin') into = a.food.id;
      else if (SAUCES.has(a.food.id) && SAUCED.has(b.food.id)) into = b.food.id;
      // A plain word for what the first food already is: "gouda cheese", "garlic naan bread".
      else if (CHEESES.has(a.food.id) && /^chee?s/.test(bWord) && bWord.split(' ').length === 1) { into = a.food.id; b.qty = b.qty || a.qty; }
      else if (BREADY.has(a.food.id) && /^(bread|breads)$/.test(bWord)) into = a.food.id;
      else if (DISHES.has(a.food.id) && b.food.id === 'bun' && /^rolls?$/.test(bWord)) into = a.food.id;
      // A flavor after a drink, bar or powder is its flavor: "celsius peach", "whey vanilla".
      else if (FRUITS.includes(b.food.id) && AFTER_FLAVOR.has(a.food.id)) { into = a.food.id; b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; }
      // A dessert named after a bar, shake or ice cream is its flavor: "one bar birthday cake", "brownie protein bar".
      else if (PRODUCTS.has(a.food.id) && SWEETS.has(b.food.id)) { into = a.food.id; b.qty = b.qty || a.qty; }
      else if (SWEETS.has(a.food.id) && PRODUCTS.has(b.food.id)) into = b.food.id;
      // Seasoning after a meat or fish: "tuna packet lemon pepper".
      else if (SAUCED.has(a.food.id) && b.food.id === 'spices') { into = a.food.id; b.qty = b.qty || a.qty; }
      // A juice flavor after a sports or energy drink: "gatorade fruit punch".
      else if (AFTER_FLAVOR.has(a.food.id) && (JUICES.has(b.food.id) || b.food.id === 'water') && a.food.id !== 'water') { into = a.food.id; b.qty = b.qty || a.qty; }
      // A food word next to a thing that comes in kinds and flavors is its kind: "onion bagel", "butter pecan ice cream".
      else if (ABSORB.has(b.food.id) && !ABSORB.has(a.food.id) && !NOT_FLAVOR.has(a.food.id)) into = b.food.id;
      else if (['whey', 'protein-drink', 'protein-bar', 'meal-replacement', 'ice-cream', 'milkshake'].includes(a.food.id) && ['cereal', 'cheerios'].includes(b.food.id)) { into = a.food.id; b.qty = b.qty || a.qty; }
      else if (FLAVOR_TAKERS.has(a.food.id) && !NOT_FLAVOR.has(b.food.id) && !FLAVOR_TAKERS.has(b.food.id) && !DIPS.has(b.food.id) && !(a.qty && b.qty)) { into = a.food.id; b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; }
      // ...and after it, its flavor: "premier protein chocolate", "pb2 chocolate", "lmnt watermelon salt".
      else if (ABSORB.has(a.food.id) && !ABSORB.has(b.food.id) && !NOT_FLAVOR.has(b.food.id) && !(a.qty && b.qty)) { into = a.food.id; b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; }
    }
    if (into) {
      const food = FOOD_BY_ID.get(into);
      if (food) {
        if (a.qty && !b.qty) { b.qty = a.qty; b.unit = b.unit || a.unit; }
        b.food = food;
        b.typed = `${a.typed} ${b.typed}`;
        b.unit = b.unit || a.unit; b.size = b.size || a.size;
        b.adjacent = a.adjacent;
        b.exact = a.exact !== false && b.exact !== false;
        out.splice(i - 1, 1);
        i = Math.max(0, i - 2); // the merged food may also go with the one before it ("peanut butter banana smoothie")
        continue;
      }
    }
    if (a.food && b.food && FILLINGS.has(a.food.id) && DISHES.has(b.food.id)) {
      b.typed = `${a.typed} ${b.typed}`;
      b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; b.size = b.size || a.size;
      b.adjacent = a.adjacent;
      b.exact = a.exact !== false && b.exact !== false;
      out.splice(i - 1, 1);
      i = Math.max(0, i - 2);
      continue;
    }
    // "venison chili", "2 chicken samosas", "hot honey chicken thighs": a food word right before a dish that holds
    // things, with no joining word, says what's in it.
    if (a.food && b.food && aQtyOk && headOk(a, b) && !/\b(plate|platter|combo|meal|bowl)\b/.test((a.typed || '').toLowerCase())) {
      b.typed = `${a.typed} ${b.typed}`;
      b.qty = b.qty || a.qty; b.unit = b.unit || a.unit; b.size = b.size || a.size;
      b.adjacent = a.adjacent;
      out.splice(i - 1, 1);
      i = Math.max(0, i - 2);
    }
  }
  // Runs of next-to-each-other items.
  for (let i = 0; i < out.length; i++) {
    let j = i + 1;
    while (j < out.length && out[j].adjacent && !out[j].negated) j++;
    const run = out.slice(i, j);
    const unknown = run.filter((x) => x.unknown).length;
    const known = run.filter((x) => x.food);
    // A thing that comes in flavors, then its flavor's words: "powerade mountain berry blast", "truly wild berry".
    if (run.length >= 2 && run[0].food && FLAVOR_TAKERS.has(run[0].food.id) && run.slice(1).every((x) => x.unknown || (x.food && !NOT_FLAVOR.has(x.food.id) && !DIPS.has(x.food.id)))) {
      const head = run[0];
      head.typed = run.map((x) => x.typed).join(' ');
      head.unknownWords = head.unknownWords || run.slice(1).filter((x) => x.unknown).map((x) => x.typed).join(' ') || undefined;
      if (head.unknownWords) head.unknownAfter = true;
      const last = run[run.length - 1];
      head.qty = head.qty || last.qty; head.unit = head.unit || last.unit;
      out.splice(i, run.length, head);
      continue;
    }
    if (run.length >= 3 && unknown >= 1 && known.length >= 2) {
      const choices = [...known.filter((x) => DISHES.has(x.food.id)), ...known.filter((x) => !DISHES.has(x.food.id))].map((x) => x.food);
      const merged = { food: null, unknown: true, typed: run.map((x) => x.typed).join(' '), choices: [...new Set(choices)].slice(0, 3), qty: run[0].qty, unit: run[0].unit, size: run[0].size, adjacent: run[0].adjacent };
      out.splice(i, run.length, merged);
    }
  }
  // Two things it doesn't know side by side are one thing to look up ("idli sambar", "zaatar manakeesh").
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    if (!a.unknown || !b.unknown || !b.adjacent || a.negated || b.negated) continue;
    // A maker's name then its line's name, before a food, waits for the food ("jack links original beef jerky").
    if (BRANDS.has(brandKey(a.typed)) && out[i + 1]?.food && out[i + 1].adjacent && b.typed.split(' ').length <= 3) continue;
    a.typed = `${a.typed} ${b.typed}`; a.searchName = a.searchName || b.searchName; a.qty = a.qty || b.qty; a.unit = a.unit || b.unit;
    a.choices = [...new Set([...(a.choices || []), ...(b.choices || [])])].slice(0, 3);
    out.splice(i, 1); i--;
  }
  // A dish it knows it doesn't have, next to a food it does, is still that dish: "gochujang chicken", "tuna ceviche",
  // "halloumi fries". It's looked up, with the food offered.
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    if (!x.unknown || !x.searchName || x.negated) continue;
    const next = out[i + 1];
    const prev = out[i - 1];
    // "bologna sandwich", "lobster ravioli", "hibachi fried rice": before a dish that holds things, it says which one.
    if (next && next.food && next.adjacent && !next.negated && !next.qty && SEARCH_HEADS.has(next.food.id) && !/\b(plate|platter|combo|meal)\b/.test(x.typed.toLowerCase())) {
      next.unknownWords = x.typed; next.qty = next.qty || x.qty; next.unit = next.unit || x.unit; next.adjacent = x.adjacent; out.splice(i, 1); i--; continue;
    }
    if (next && next.food && next.adjacent && !next.negated && !next.qty) {
      x.typed = `${x.typed} ${next.typed}`; x.choices = [next.food, ...(x.choices || [])].slice(0, 3); out.splice(i + 1, 1);
    }
    if (prev && prev.food && x.adjacent && !prev.negated) {
      x.typed = `${prev.typed} ${x.typed}`; x.choices = [prev.food, ...(x.choices || [])].slice(0, 3); x.qty = x.qty || prev.qty; x.unit = x.unit || prev.unit; x.adjacent = prev.adjacent;
      out.splice(i - 1, 1); i--;
    }
  }
  // A word it doesn't know right before or after a food is about that food ("wheat wrap", "decaf coffee"): one line,
  // with a question, not a line of its own.
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    if (!x.unknown || x.searchName) continue;
    const next = out[i + 1];
    const prev = out[i - 1];
    const searchy = x.typed.toLowerCase().split(/\s+/).some((w) => SEARCH_WORDS.has(w.replace(/[^a-z]/g, ''))) || SEARCH_WORDS.has(brandKey(x.typed)) || [...SEARCH_WORDS].some((w) => w.length > 6 && brandKey(x.typed).includes(w));
    if (next && next.food && next.adjacent && !next.negated && searchy) {
      // "keto bread", "sugar free syrup": too different from the plain food to guess, so it's looked up.
      out.splice(i, 2, { food: null, unknown: true, typed: `${x.typed} ${next.typed}`, choices: [next.food], qty: x.qty || next.qty, unit: x.unit || next.unit, adjacent: x.adjacent });
      continue;
    }
    if (x.typed.split(' ').length > 2) continue;
    if (next && next.food && next.adjacent && !next.unknownWords && !next.negated) {
      next.unknownWords = x.typed; next.qty = next.qty || x.qty; next.unit = next.unit || x.unit; next.adjacent = x.adjacent;
      out.splice(i, 1); i--;
    } else if (prev && prev.food && x.adjacent && !prev.unknownWords && !prev.negated) {
      prev.unknownWords = x.typed; prev.unknownAfter = true;
      out.splice(i, 1); i--;
    }
  }
  // "fried perch", "fried whiting fillets", "catfish nuggets": fried fish is the breaded kind.
  // "colby jack cheese stick": a stick of cheese is string cheese; "hash brown scramble bowl" is a breakfast hash.
  for (const x of out) if (x.food && ['cheddar', 'american-cheese', 'mozzarella', 'pepper-jack', 'swiss-cheese', 'provolone'].includes(x.food.id) && (x.unit === 'stick' || /\bcheese sticks?$/.test((x.typed || '').toLowerCase()))) { x.food = FOOD_BY_ID.get('string-cheese'); x.unit = null; }
  for (const x of out) if (x.food && x.food.id === 'hash-browns' && x.unit === 'bowl') x.food = FOOD_BY_ID.get('breakfast-hash');
  // "grilled nuggets" are pieces of grilled chicken breast.
  for (const x of out) if (x.food && x.food.id === 'chicken-nuggets' && (/grill/.test(x.method || '') || /\bgrilled\b/.test((x.typed || '').toLowerCase()))) x.food = FOOD_BY_ID.get('chicken-breast');
  for (const x of out) if (x.food && x.food.id === 'white-fish' && (/fri|batter|bread|crisp/.test(x.method || '') || /\b(fried|battered|batter|breaded|nuggets|fingers)\b/.test((x.typed || '').toLowerCase()))) x.food = FOOD_BY_ID.get('fish-sticks');
  // "fairlife chocolate protein shake": a bottled shake's maker makes it the bottled drink, not a scoop of powder.
  for (const x of out) if (x.food && x.food.id === 'whey' && SHAKE_MAKERS.has(brandKey(x.typed.split(' ')[0])) && /shake/.test(x.typed.toLowerCase())) x.food = FOOD_BY_ID.get('protein-drink');
}

/**
 * Words that aren't an exact food name: find the closest foods, longest stretch first. A word or two left over
 * that is close to nothing becomes an unknown food the app can search for.
 */
function closeMatches(words, index) {
  const out = [];
  let i = 0;
  const unknown = [];
  const flushUnknown = () => {
    if (!unknown.length) return;
    const typed = unknown.map((t) => t.r).join(' ');
    if (unknown.every((t) => t.c.length <= 1 || NOT_FOOD_WORDS.has(t.w) || NOT_FOOD_WORDS.has(t.c))) { unknown.length = 0; return; }
    out.push({ food: null, unknown: true, typed, choices: closestFoods(unknown.map((t) => t.c).join(' '), index, 3).map((e) => e.food) });
    unknown.length = 0;
  };
  while (i < words.length) {
    if (SEARCH_WORDS.has(words[i].w)) { unknown.push(words[i]); i++; continue; }
    // A maker's name is a word of its own, not part of the next unknown word ("jack links original beef jerky").
    if (BRANDS.has(brandKey(words[i].w)) && words[i].w.length > 2 && !(words[i + 1] && SEARCH_WORDS.has(words[i + 1].w)) && !(closeFood(words[i].c, index, words[i].w)?.distance <= 1)
      && !(words[i + 1] && closeFood(`${words[i].c} ${words[i + 1].c}`, index, `${words[i].w} ${words[i + 1].w}`)?.distance <= 1)) {
      flushUnknown(); unknown.push(words[i]); flushUnknown(); i++; continue;
    }
    let best = null;
    for (let n = Math.min(4, words.length - i); n >= 1 && !best; n--) {
      const part = words.slice(i, i + n);
      if (n === 1 && NEVER_GUESS.has(part[0].w)) continue;
      // A maker's or shop's name isn't a misspelled food ("snyders" isn't sliders, "chuys" isn't chai).
      const hasBrand = BRANDS.has(brandKey(part.map((t) => t.w).join(''))) || (n > 1 && part.some((t) => BRANDS.has(brandKey(t.w)) && t.w.length > 3));
      const key = part.map((t) => t.c).join(' ');
      const m = closeFood(key, index, part.map((t) => t.w).join(' '));
      if (m && !(hasBrand && m.distance > 1)) best = { ...m, n, typed: part.map((t) => t.r).join(' ') };
    }
    if (best) {
      flushUnknown();
      out.push({ food: best.food, typed: best.typed, guessed: true, choices: best.ties, distance: best.distance });
      i += best.n;
    } else {
      unknown.push(words[i]);
      i++;
    }
  }
  flushUnknown();
  // A food and a stray word next to it ("kirkland almonds", "spring roll"): the stray word goes with the food as a question.
  const merged = [];
  for (const o of out) {
    const prev = merged[merged.length - 1];
    if (o.unknown && prev && !prev.unknown && !prev.unknownWords) { prev.unknownWords = o.typed; continue; }
    if (!o.unknown && prev && prev.unknown && !o.unknownWords && prev.typed.split(' ').length <= 1) {
      merged.pop();
      // "keto bread", "sugar free syrup": too different from the plain food to guess, so it's looked up.
      if (SEARCH_WORDS.has(brandKey(prev.typed))) { merged.push({ food: null, unknown: true, typed: `${prev.typed} ${o.typed}`, choices: [o.food] }); continue; }
      o.unknownWords = prev.typed;
    }
    merged.push(o);
  }
  return merged;
}

/** Everyday words that are spelled right and aren't foods, so they're never read as a misspelled food ("store" isn't s'mores). */
const NEVER_GUESS = new Set([...COMMON_WORDS, 'sticky', 'share', 'store', 'stores', 'chinese', 'takeout', 'cart', 'game', 'house', 'rocks', 'stand', 'counter', 'machine', 'station', 'tartar',
  'creations', 'originals', 'shaker', 'roller', 'greek', 'hibachi', 'chile', 'diner', 'slow', 'state', 'sour', 'simply', 'shells', 'platter', 'finger', 'fingers', 'cooker', 'superfoods', 'stewed', 'spiked', 'soul', 'smart', 'slim', 'slam',
  'rojo', 'pronto', 'promises', 'powder', 'mono', 'life', 'favorite', 'face', 'done', 'cruiser', 'crispers', 'creamed', 'coco', 'clusters', 'capers', 'buttery',
  'break', 'bucket', 'boats', 'beanie', 'basket', 'original', 'style', 'well', 'feast', 'rings', 'room', 'shorty', 'bites', 'minis', 'mini', 'bunnies', 'thins',
  'crisps', 'snaps', 'splash', 'boost', 'devotion', 'sticks', 'stick', 'pieces', 'balls', 'cups', 'pups', 'patty', 'smokestack', 'favorites', 'sport', 'hero',
  'batter', 'premium', 'classic', 'supreme', 'deluxe', 'ultimate', 'signature', 'famous', 'loaded', 'stuffed', 'smothered', 'battered', 'dipped', 'glazed', 'candied']);

/** How many letters may be wrong in a name this long. */
const allowance = (len) => (len <= 3 ? 0 : len <= 5 ? 1 : len <= 8 ? 2 : len <= 12 ? 3 : 4);

/** The closest food name to `key`, when it's close enough and no other food is as close. */
function closeFood(key, index, rawKey = null, opts = {}) {
  const flat = key.replace(/ /g, '');
  if (flat.length < 3) return null;
  const rawFlat = rawKey ? rawKey.replace(/[^a-z]/g, '') : null;
  const nWords = key.split(' ').length;
  let best = Infinity;
  let hits = [];
  for (const e of index.entries) {
    if (Math.abs(e.flat.length - flat.length) > 3) continue;
    // A long name may have its first letter wrong when it's the only slip ("quacamole"); a short one may not.
    const firstOk = e.flat[0] === flat[0];
    if (!firstOk && (flat.length < 7 || flat.slice(1) !== e.flat.slice(1))) continue;
    if (Math.abs(e.words - nWords) > (opts.sameWords ? 0 : 1)) continue;
    // A name with a word more or less than what was typed must be all but exact ("gas station" isn't "gas station sub").
    const wordGap = e.words !== nWords;
    // Compared as typed and in the one-spelling form, whichever is closer ("spcies" ~ "spices", "hony" ~ "honey"),
    // and with doubled letters made single ("hamm" ~ "ham", "watter" ~ "water").
    let d = Math.min(editDistance(flat, e.flat), e.words === nWords ? editDistance(key, e.key) : Infinity);
    const single = (s) => s.replace(/(.)\1+/g, '$1');
    let allow = allowance(Math.min(flat.length, e.flat.length));
    if (single(flat) === single(e.flat) && single(flat).length >= 3) { d = Math.min(d, 0.5); allow = Math.max(allow, 0.5); }
    if (rawFlat && e.raw) {
      const dr = editDistance(rawFlat, e.raw);
      // As typed, the lengths decide how many slips are fine ("fris" ~ "fries").
      if (dr <= d) { d = dr; allow = Math.max(allow, allowance(Math.min(rawFlat.length, e.raw.length))); }
    }
    if (!firstOk && d > 1) continue;
    if (d > allow) continue;
    if (wordGap && d > 1) continue;
    // Every word must be close to a word of the name ("seal row" is not "seated row"), and start with the same
    // letter unless the whole name is one letter off ("pepsi ezro" is "pepsi zero").
    if (nWords > 1 && e.words === nWords) {
      const a = key.split(' ');
      const b = e.key.split(' ');
      const ra = rawKey ? rawKey.split(' ') : a;
      const oneOff = d <= 1;
      const rb = e.rawWords && e.rawWords.length === b.length ? e.rawWords : b;
      const wd = (k) => Math.min(editDistance(a[k], b[k]), ra[k] ? editDistance(ra[k], rb[k]) : Infinity, ra[k] ? editDistance(ra[k], b[k]) : Infinity);
      // A short word may be one letter off when the whole name is ("rolled aots", "die pepsi").
      const limit = (k) => Math.min(opts.wordMax ?? 9, Math.max(allowance(Math.max(a[k].length, b[k].length)), oneOff || d <= 2 && b[k].length >= 3 ? 1 : 0));
      if (!a.every((w, k) => wd(k) <= limit(k) && (oneOff || w[0] === b[k][0]))) continue;
      if (opts.fillers && !a.every((w, k) => !opts.fillers[k] || wd(k) <= 1)) continue;
    } else if (opts.sameWords) continue;
    if (d < best) { best = d; hits = [e]; } else if (d === best) hits.push(e);
  }
  if (!hits.length) return null;
  const foods = [...new Map(hits.map((h) => [h.food.id, h.food])).values()];
  if (foods.length === 1) return { food: foods[0], distance: best };
  // Two foods as close: pick the one with fewer letters to change on its own name, and ask.
  return { food: foods[0], distance: best, ties: foods.slice(0, 3) };
}

/** The few foods whose names are nearest `key`, for a "Which food is...?" question. */
function closestFoods(key, index, max = 3) {
  const flat = key.replace(/ /g, '');
  const scored = new Map();
  for (const e of index.entries) {
    let d = editDistance(flat, e.flat);
    // A name that holds the typed word scores as close: "wrap" finds "chicken wrap".
    if (flat.length >= 4 && (e.flat.includes(flat) || flat.includes(e.flat))) d = Math.min(d, 1 + Math.abs(e.flat.length - flat.length) / 4);
    const prev = scored.get(e.food.id);
    if (prev === undefined || d < prev.d) scored.set(e.food.id, { d, food: e.food });
  }
  return [...scored.values()].filter((s) => s.d <= Math.max(2, flat.length * 0.4)).sort((a, b) => a.d - b.d).slice(0, max);
}

// ---------------------------------------------------------------------------
// Amounts and lines
// ---------------------------------------------------------------------------

const COUNT_UNITS = ['piece', 'slice', 'bar', 'can', 'bottle', 'link', 'scoop', 'packet', 'container', 'glass', 'egg', 'spear', 'stalk', 'ear', 'shot', 'box', 'strip', 'patty', 'roll', 'square'];
const ML = { ml: 1, l: 1000, floz: 29.57, cup: 236.6, tbsp: 14.8, tsp: 4.93, pint: 473, gallon: 3785, shot: 44, mug: 300, glass: 240, splash: 30, drizzle: 5, dash: 0.6, pinch: 0.36, spoon: 14.8, drop: 0.05, squeeze: 5 };
const WEIGHT = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
/** Units that are the same thing as one piece of a food: "2 links of sausage" are 2 sausages. */
const PIECE_LIKE = new Set(['piece', 'link', 'patty', 'strip', 'fillet', 'spear', 'stalk', 'ear', 'cob', 'wedge', 'square', 'breast', 'thigh', 'wing', 'nugget', 'sprout', 'berry', 'cake', 'floret', 'clove', 'leaf', 'head', 'block', 'chop', 'stick', 'cube', 'egg', 'whole']);
const SERVING_LIKE = new Set(['serving', 'order', 'side', 'pack', 'packet', 'container', 'pouch', 'box', 'bag', 'jar', 'carton', 'sleeve', 'stack', 'tallboy', 'pitcher', 'cone', 'scoop', 'bottle', 'plate']);
/** Amount words that need a question when a food has no set size for them. */
const ASK_UNITS = new Set(['bowl', 'plate', 'handful']);

function countUnit(food) {
  const u = food.usual?.[1];
  if (['small', 'medium', 'large'].includes(u) && food.portions[u]) return u;
  if (u && food.portions[u] && !WEIGHT[u] && !ML[u] && u !== 'medium' && u !== 'serving') return u;
  for (const k of COUNT_UNITS) if (food.portions[k]) return k;
  if (u === 'medium' && food.portions.medium) return 'medium';
  return u || 'serving';
}

/** Grams in one `unit` of `food`, or null when the food has no size for it. */
function gramsPer(food, unit) {
  if (unit === 'oz' && isLiquid(food)) return 29.57 * density(food);
  if (WEIGHT[unit]) return WEIGHT[unit];
  if (food.portions[unit] !== undefined) return food.portions[unit];
  if (unit === 'floz') return 29.57 * density(food);
  if (unit === 'container' && food.portions.cup) return null;
  if (ML[unit] && (food.ml || food.portions.cup || unit === 'ml' || unit === 'l')) return ML[unit] * density(food);
  if (unit === 'whole') return food.portions.pie ?? food.portions.piece ?? null;
  if (PIECE_LIKE.has(unit)) { const cu = countUnit(food); return food.portions[cu] ?? null; }
  if (unit === 'spoon') return food.portions.tbsp ?? (ML.tbsp * density(food));
  return null;
}

const LIQUID_IDS = new Set(['milkshake', 'soup', 'smoothie', 'protein-drink', 'chocolate-milk', 'coconut-water', 'kombucha']);
/** Drinks and other pourable things: an "oz" of them is a fluid ounce. */
function isLiquid(food) {
  return food.ml !== undefined || LIQUID_IDS.has(food.id) || ['glass', 'can', 'mug', 'shot', 'pint'].some((k) => food.portions[k] !== undefined && !food.portions.slice);
}

function density(food) {
  if (food.ml) return food.ml;
  if (food.portions.cup && food.portions.cup > 120) return food.portions.cup / 236.6;
  return 1;
}

/** The unit as the app's line shows it. */
function lineUnit(food, unit) {
  if (LINE_UNITS.has(unit)) return unit === 'egg' && food.id !== 'omelette' ? 'piece' : unit;
  if (['small', 'medium', 'large', 'jumbo', 'xl', 'mini'].includes(unit)) return food.usual?.[1] === unit || !food.portions.piece ? 'serving' : 'piece';
  if (PIECE_LIKE.has(unit) || unit === 'roll' || unit === 'half') return 'piece';
  return 'serving';
}

const r1 = (v) => Math.round(v * 10) / 10;
/** To the nearest quarter for spoons and cups, whole numbers for pieces and grams. */
const quarter = (v) => (v >= 10 ? Math.round(v) : Math.max(0.25, Math.round(v * 4) / 4));
const r2 = (v) => Math.round(v * 100) / 100;

function niceAmount(v) {
  if (v === null || v === undefined) return '';
  const whole = Math.floor(v + 1e-9);
  const frac = v - whole;
  const F = [[0.25, '1/4'], [1 / 3, '1/3'], [0.5, '1/2'], [2 / 3, '2/3'], [0.75, '3/4']];
  for (const [f, s] of F) if (Math.abs(frac - f) < 0.02) return whole ? `${whole} ${s}` : s;
  return String(r2(v));
}

const UNIT_LABEL = { piece: ['', ''], g: ['g', 'g'], ml: ['ml', 'ml'], oz: ['oz', 'oz'], cup: ['cup', 'cups'], tbsp: ['tbsp', 'tbsp'], tsp: ['tsp', 'tsp'], slice: ['slice', 'slices'], serving: ['serving', 'servings'], scoop: ['scoop', 'scoops'], can: ['can', 'cans'], bottle: ['bottle', 'bottles'], glass: ['glass', 'glasses'], bar: ['bar', 'bars'], egg: ['egg', 'eggs'], link: ['link', 'links'], packet: ['packet', 'packets'], container: ['container', 'containers'], spear: ['spear', 'spears'], stalk: ['stalk', 'stalks'], ear: ['ear', 'ears'], square: ['square', 'squares'], shot: ['shot', 'shots'], box: ['box', 'boxes'], strip: ['strip', 'strips'], bowl: ['bowl', 'bowls'], handful: ['handful', 'handfuls'] };
const amountLabel = (amount, unit) => {
  const [one, many] = UNIT_LABEL[unit] || [unit, unit];
  const a = niceAmount(amount);
  if (!one) return a;
  return `${a} ${amount > 1 ? many : one}`;
};

/** One read item -> a line in the app's shape (or null). */
/**
 * What to look the line up by in a full food database (USDA), so its numbers come from there and not from this
 * list. A food typed by its own name looks up the list's plain search words. A food typed by another name the
 * list treats as close ("chapati", read as naan) is a stand-in: it looks up what they typed first, then the
 * list's words. A misspelling looks up the list's words, since the typo wouldn't be found.
 */
const plainKey = (t) => String(t || '').toLowerCase().replace(/[^a-z]/g, '').replace(/e?s$/, '');
function lookupOf(food, it) {
  const typed = String(it.typed || '').toLowerCase().replace(/[^a-z0-9&' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const own = [food.name, food.searchName, food.id].map(plainKey);
  const standIn = !it.guessed && !!typed && !own.includes(plainKey(typed)) && !plainKey(food.searchName).includes(plainKey(typed));
  return { standIn, lookup: standIn ? [typed, food.searchName] : [food.searchName] };
}

function buildLine(it, byId) {
  if (it.unknown) return unknownLine(it);
  let food = it.food;
  // Cooked a way that makes it another food: "boiled eggs", "dry rice".
  if (it.method && METHOD_FOOD[food.id]?.[it.method]) food = byId.get(METHOD_FOOD[food.id][it.method]) || food;
  const asks = [];
  let confidence = it.guessed || it.unknownWords ? 0.6 : 0.9;
  let amount = null;
  let unit = null;
  let grams = null;
  const q = it.qty;
  let u = it.unit;
  const sizeKey = it.size ? it.size[0] : null;
  const sizeFactor = it.size ? it.size[1] : 1;

  if (u === 'whole' && !food.portions.pie && !food.portions.piece) u = null;
  if (q?.vague || (u && ASK_UNITS.has(u) && food.portions[u] === undefined)) {
    // "some rice", "a bowl of pasta", "a handful of grapes" with no set handful: a normal portion, and a question.
    const level = q?.vague ?? 1;
    const base = topOrUsual(it, food);
    const per = gramsPer(food, base[1]) ?? 0;
    const steps = u === 'bowl' || u === 'plate' ? [1, 1.5, 2] : level >= 2 ? [1, 2, 3] : level <= 0.5 ? [0.25, 0.5, 1] : [0.5, 1, 1.5];
    const choices = steps.map((m) => {
      const a = quarter(base[0] * m);
      return { amount: a, unit: lineUnit(food, base[1]), grams: r1(a * per), label: `${amountLabel(a, lineUnit(food, base[1]))} (${Math.round(a * per)} g)`.trim() };
    });
    const pick = choices[1];
    amount = pick.amount; unit = pick.unit; grams = pick.grams;
    confidence = 0.3;
    asks.push({ kind: 'amount', question: `How much ${food.name.toLowerCase()}?`, choices, picked: 1 });
  } else if (q?.article && !u && !sizeKey && !COUNT_UNITS.includes(countUnit(food)) && !['small', 'medium', 'large'].includes(countUnit(food))) {
    // "a salad", "a coffee", "a shake": one of something measured in cups or grams is its normal portion, and how
    // big it was is a guess.
    const base = topOrUsual(it, food);
    const per = gramsPer(food, base[1]) ?? 0;
    grams = r1(base[0] * per);
    amount = base[0];
    unit = lineUnit(food, base[1]);
    if (unit === 'ml' && base[1] !== 'ml') amount = r1(grams / density(food));
    confidence = 0.3;
  } else if (q?.value !== null && q?.value !== undefined || u || sizeKey) {
    let value = q?.value ?? 1;
    if (sizeKey && food.portions[sizeKey] !== undefined && (!u || u === countUnit(food) || PIECE_LIKE.has(u) || u === 'slice')) u = sizeKey;
    if (!u) {
      u = countUnit(food);
      // "chicken 200", "rice 150": a big number with no unit is grams.
      if (value >= 20 && (food.portions[u] ?? 0) * value > 3000) u = 'g';
      if (!food.portions[u] && !WEIGHT[u] && !ML[u]) confidence = Math.min(confidence, 0.6);
    }
    if (u === 'half') { value *= 0.5; u = countUnit(food); }
    // "half a pizza", "a whole pizza": of the whole thing.
    if ((q?.halfOf || it.unit === 'whole') && food.portions.pie) u = 'pie';
    let per = gramsPer(food, u);
    if (per === null) {
      // A unit this food has no size for ("a slice of chicken", "a bag of grapes"): a normal portion per one.
      const base = food.usual;
      per = (gramsPer(food, base[1]) ?? 100) * base[0];
      confidence = Math.min(confidence, 0.3);
    }
    if (sizeKey && food.portions[sizeKey] === undefined && u !== 'g' && !WEIGHT[u]) { per *= sizeFactor; confidence = Math.min(confidence, 0.6); }
    grams = r1(value * per);
    // How the line shows the amount.
    if (u === 'kg') { amount = r2(value * 1000); unit = 'g'; }
    else if (u === 'lb') { amount = r2(value * 16); unit = 'oz'; }
    else if (u === 'l' || u === 'floz' || u === 'pint' || u === 'gallon' || u === 'mug' || u === 'splash' || u === 'drizzle' || u === 'dash' || u === 'pinch' || u === 'drop' || u === 'squeeze' || ((u === 'tall' || u === 'grande' || u === 'venti') && ML[u] === undefined) || (food.ml !== undefined && ['small', 'medium', 'large'].includes(u))) {
      if (ML[u] || u === 'floz') { amount = r1(value * (u === 'floz' ? 29.57 : ML[u])); unit = 'ml'; }
      else { amount = r1(grams / density(food)); unit = 'ml'; }
      if (['pinch', 'dash', 'drop'].includes(u)) { amount = value; unit = 'serving'; }
    } else { amount = r2(value); unit = lineUnit(food, u); }
    if (q?.range) confidence = Math.min(confidence, 0.6);
  } else {
    // Nothing typed: the normal portion, or the usual amount added to something ("with butter").
    const base = topOrUsual(it, food);
    const per = gramsPer(food, base[1]) ?? 0;
    grams = r1(base[0] * per);
    amount = base[0];
    unit = base[1] === 'ml' ? 'ml' : lineUnit(food, base[1]);
    if (base[1] === 'medium' || base[1] === 'small' || base[1] === 'large') unit = food.ml ? 'ml' : 'serving';
    if (unit === 'ml' && base[1] !== 'ml') amount = r1(grams / density(food));
    confidence = 0.3;
  }

  const f = grams / 100;
  const n = food.per100;
  const line = {
    id: '',
    name: lineName(food, it),
    searchName: food.searchName,
    amount,
    unit,
    grams,
    kcal: Math.round(n.kcal * f),
    protein: r1(n.protein * f),
    carbs: r1(n.carbs * f),
    fat: r1(n.fat * f),
    fiber: r1(n.fiber * f),
    sugar: r1(n.sugar * f),
    sodium: Math.round(n.sodium * f),
    confidence,
    needsCookingFat: needsFat(food, it),
    foodId: food.id,
    typed: it.typed,
    ...lookupOf(food, it),
  };
  // Numbers they typed win: "protein bar (210 cal, 20g protein)".
  if (it.stated) {
    for (const [k, v] of Object.entries(it.stated)) if (typeof v === 'number' && Number.isFinite(v)) line[k] = k === 'kcal' ? Math.round(v) : r1(v);
  }
  if (it.guessed && it.choices?.length > 1) {
    asks.push({ kind: 'food', question: `Which food is "${it.typed}"?`, choices: it.choices.map((c) => ({ foodId: c.id, label: c.name })), picked: 0 });
  } else if (it.unknownWords) {
    const phrase = it.unknownAfter ? `${it.typed} ${it.unknownWords}` : `${it.unknownWords} ${it.typed}`;
    asks.push({ kind: 'food', question: `Is "${phrase}" ${food.name.toLowerCase()}?`, choices: [{ foodId: food.id, label: food.name }, { foodId: null, label: 'Search for it', search: phrase }], picked: 0 });
  }
  line.check = lineCheck(line);
  line._asks = asks;
  return line;
}

/** Usual amount, or the usual amount added to something else ("coffee with milk" is a splash, "cereal with milk" half a cup). */
function topOrUsual(it, food) {
  const base = it.topOf?.food;
  if (base && isMilk(food)) {
    if (['coffee', 'tea', 'latte', 'cappuccino'].includes(base.id)) return [30, 'ml'];
    if (['cereal', 'cheerios', 'granola', 'oats', 'oatmeal', 'instant-oatmeal'].includes(base.id)) return [0.5, 'cup'];
    if (['whey', 'mass-gainer', 'smoothie', 'hot-chocolate'].includes(base.id)) return [1, 'cup'];
  }
  if (base && food.topping) return food.topping;
  if (it.asCookingFat && food.topping) return food.topping;
  return food.usual;
}
const isMilk = (food) => ['milk', 'whole-milk', 'skim-milk', 'almond-milk', 'oat-milk', 'soy-milk'].includes(food.id);

function needsFat(food, it) {
  if (food.fat === 'never') return false;
  const m = it.method ? METHODS[it.method] : null;
  if (m === 'no') return false;
  if (m === 'yes') return true;
  return food.fat === 'often';
}

/**
 * The line's name: the words they typed when it was an exact name ("Toast", "Coke", "Jasmine rice"), so the line
 * reads like their note; the food's own name when it was a guess or a short form ("pb", "oj").
 */
function lineName(food, it) {
  let name = food.name;
  const typed = (it.typed || '').trim();
  if (it.exact && typed.length >= 4 && /[aeiouy]/.test(typed) && !/\d/.test(typed) && typed.split(' ').length <= 4) {
    name = typed.charAt(0).toUpperCase() + typed.slice(1);
  }
  const m = it.method && METHOD_NAME[it.method];
  if (m && !name.toLowerCase().includes(m.toLowerCase()) && food.fat !== 'never' && !/^(Fried|Scrambled|Poached|Boiled|Hard)/.test(name)) return `${m} ${name.toLowerCase()}`;
  return name;
}

function unknownLine(it) {
  const name = it.typed.replace(/\s+/g, ' ').trim();
  if (!name) return null;
  const q = it.qty;
  const u = it.unit;
  let amount = q?.value ?? 1;
  let unit = 'serving';
  let grams = null;
  if (u && WEIGHT[u]) { grams = r1(amount * WEIGHT[u]); unit = u === 'kg' ? 'g' : u === 'lb' ? 'oz' : u; amount = u === 'kg' ? amount * 1000 : u === 'lb' ? amount * 16 : amount; }
  else if (u && (ML[u] || u === 'floz')) { amount = r1(amount * (u === 'floz' ? 29.57 : ML[u])); unit = 'ml'; grams = amount; }
  else if (u) unit = lineUnit({ id: '' }, u);
  else if (q?.value) unit = 'piece';
  const line = {
    id: '', name: name.charAt(0).toUpperCase() + name.slice(1), searchName: name, amount, unit, grams,
    kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, sugar: null, sodium: null,
    confidence: 0.3, needsCookingFat: false, foodId: null, needsSearch: true, typed: it.typed,
  };
  if (it.choices?.length) line.closeTo = it.choices.map((c) => c.id);
  line.check = lineCheck(line);
  line._asks = [{ kind: 'food', question: `Which food is "${name}"?`, choices: [...(it.choices || []).map((c) => ({ foodId: c.id, label: c.name })), { foodId: null, label: 'Search for it', search: name }], picked: it.choices?.length ? -1 : 0 }];
  return line;
}

// ---------------------------------------------------------------------------
// The app's check, totals and the finished reading
// ---------------------------------------------------------------------------

/** The app's kcal check (src/utils/nutritionP2.js checkKcal + lineCheck), so a line is flagged the same way. */
export function lineCheck(line) {
  const P = Number(line.protein) || 0;
  const C = Number(line.carbs) || 0;
  const F = Number(line.fat) || 0;
  const fib = Number(line.fiber) || 0;
  const k = Number.isFinite(Number(line.kcal)) ? Number(line.kcal) : null;
  let c;
  if (P === 0 && C === 0 && F === 0) {
    c = k !== null && k > 30 ? { expectedKcal: 0, flagged: true, reason: 'kcal-without-macros' } : { expectedKcal: 0, flagged: false, reason: null };
  } else {
    const expected = Math.round(4 * P + 4 * C + 9 * F);
    if (k === null || k === 0) c = { expectedKcal: expected, flagged: true, reason: 'kcal-missing' };
    else {
      const near = (target) => Math.abs(k - target) <= Math.max(30, 0.2 * Math.max(k, target));
      c = near(expected) || (fib > 0 && near(expected + 2 * fib)) ? { expectedKcal: expected, flagged: false, reason: null } : { expectedKcal: expected, flagged: true, reason: k > expected ? 'kcal-high' : 'kcal-low' };
    }
  }
  const g = Number(line.grams);
  if (!c.flagged && g > 0 && P + C + F > g * 1.05 + 1) return { expectedKcal: c.expectedKcal, flagged: true, reason: 'macros-over-weight' };
  return c;
}

function totalsOf(lines) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const l of lines) { t.kcal += l.kcal || 0; t.protein += l.protein || 0; t.carbs += l.carbs || 0; t.fat += l.fat || 0; }
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) };
}

function mealNameOf(lines, mealWord) {
  const names = lines.filter((l) => !l.needsSearch || lines.length === 1).map((l) => l.name);
  const lower = (s, i) => (i === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1));
  let list = '';
  if (names.length === 1) list = names[0];
  else if (names.length === 2) list = `${names[0]} and ${lower(names[1], 1)}`;
  else if (names.length === 3) list = `${names[0]}, ${lower(names[1], 1)} and ${lower(names[2], 2)}`;
  else if (names.length > 3) list = `${names[0]}, ${lower(names[1], 1)} and ${names.length - 2} more`;
  if (mealWord && list) return `${mealWord}: ${lower(list, 1)}`.slice(0, 80);
  return (list || mealWord || '').slice(0, 80);
}

function finish(lines, asks, notes) {
  const anyCooked = lines.some((l) => l.needsCookingFat);
  const known = lines.filter((l) => !l.needsSearch);
  return {
    mealName: mealNameOf(lines, notes.mealWord),
    lines,
    totals: totalsOf(lines),
    flaggedCount: lines.filter((l) => l.check.flagged).length,
    askCookingFat: anyCooked,
    cookingFatLikely: anyCooked,
    // Like the AI's notFood: nothing in it is a food it knows or anything close to one.
    notFood: known.length === 0 && lines.every((l) => !l.closeTo),
    cookingFatChoices: COOKING_FAT_CHOICES,
    asks,
    sure: asks.length === 0 && lines.every((l) => l.confidence >= 0.6),
  };
}

// ---------------------------------------------------------------------------
// Answering its questions
// ---------------------------------------------------------------------------

/** The reading with question `askIndex` answered by its choice `choiceIndex` (the line is worked out again). */
export function answerAsk(result, askIndex, choiceIndex) {
  const ask = result.asks[askIndex];
  if (!ask) return result;
  const choice = ask.choices[choiceIndex];
  if (!choice) return result;
  const lines = result.lines.map((l) => ({ ...l }));
  const line = lines[ask.line];
  if (ask.kind === 'amount') {
    const factor = line.grams > 0 ? choice.grams / line.grams : 0;
    Object.assign(line, scaleLine(line, factor), { amount: choice.amount, unit: choice.unit, grams: choice.grams, confidence: 0.9 });
  } else if (ask.kind === 'food') {
    if (choice.foodId) Object.assign(line, relabel(line, FOOD_BY_ID.get(choice.foodId)));
    else Object.assign(line, { needsSearch: true, searchName: choice.search || line.searchName });
  }
  line.check = lineCheck(line);
  const asks = result.asks.filter((_, i) => i !== askIndex);
  const out = { ...result, lines, asks, totals: totalsOf(lines), flaggedCount: lines.filter((l) => l.check.flagged).length };
  out.sure = asks.length === 0 && lines.every((l) => l.confidence >= 0.6);
  out.notFood = lines.every((l) => l.needsSearch && !l.closeTo);
  out.askCookingFat = lines.some((l) => l.needsCookingFat);
  out.cookingFatLikely = out.askCookingFat;
  return out;
}

function scaleLine(line, f) {
  const o = {};
  for (const k of ['protein', 'carbs', 'fat', 'fiber', 'sugar']) if (typeof line[k] === 'number') o[k] = r1(line[k] * f);
  o.kcal = Math.round(line.kcal * f);
  if (typeof line.sodium === 'number') o.sodium = Math.round(line.sodium * f);
  return o;
}

/** The same amount of another food. */
function relabel(line, food) {
  if (!food) return line;
  let grams = line.grams;
  if (!(grams > 0)) {
    const per = gramsPer(food, line.unit === 'piece' ? countUnit(food) : line.unit) ?? gramsPer(food, food.usual[1]);
    grams = r1((line.amount || food.usual[0]) * per);
  }
  const f = grams / 100;
  const n = food.per100;
  return {
    name: food.name, searchName: food.searchName, foodId: food.id, needsSearch: false, grams,
    kcal: Math.round(n.kcal * f), protein: r1(n.protein * f), carbs: r1(n.carbs * f), fat: r1(n.fat * f),
    fiber: r1(n.fiber * f), sugar: r1(n.sugar * f), sodium: Math.round(n.sodium * f), confidence: 0.9,
    needsCookingFat: food.fat === 'often',
  };
}

export { buildFoodIndex };
