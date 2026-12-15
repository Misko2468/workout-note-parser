import { tokenize } from './lexer.js';

/**
 * The "not sure" flag. After a note is read, this looks for signs the reading may be wrong,
 * so an app can trust the sure ones and send only the rest to AI (or ask the lifter).
 *
 *   check: { sure: false, reasons: ["didn't know the lift \"oph\""] }
 *
 * It never changes the reading itself.
 */

// Words that change what a set means. One of these with a typo ("waremup", "rwest", "fiev")
// isn't read, so a leftover word a letter or two away from one is a warning sign.
const KEY_WORDS = ['sets', 'set', 'reps', 'rep', 'rest', 'rested', 'warmup', 'warm', 'failed', 'fail', 'missed', 'plates', 'plate',
  'last', 'drop', 'same', 'ditto', 'rounds', 'round', 'singles', 'single', 'doubles', 'double', 'triples', 'triple', 'each',
  'side', 'hand', 'right', 'left', 'paused', 'pause', 'negatives', 'tempo', 'stars', 'star', 'rating', 'rated', 'chalk',
  'preworkout', 'stopped', 'early', 'count', 'dont', 'hurt', 'hurts', 'tweaked', 'pr', 'amrap', 'rpe', 'rir', 'seconds',
  'secs', 'minutes', 'mins', 'feet', 'meters', 'pounds', 'kilos', 'with', 'for', 'then', 'and', 'superset', 'emom',
  'wraps', 'sleeves', 'straps', 'belt', 'title', 'session', 'workout', 'skipped', 'every', 'minute', 'times'];

const SPELLED_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'fifteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'kilos', 'kilo',
  'pounds', 'pound', 'feet', 'meters', 'metres', 'minutes', 'minute', 'seconds', 'second', 'yards', 'number'];

// Everyday words people write in gym notes. These are real words, not typos, even when one
// is a letter or two from a gym word ("felt" and "feet", "slipped" and "stopped").
const EVERYDAY = new Set(`a about after again ago all almost already also always an and any are arm arms as at ate attempt away
back bad bailed bar bars be because been before belt best better big bit body both bottom bounce bugging busy but by calf called
came can cant cause chalk chest class clean coach cold come cooked could cranky crowded cut day days deload did didnt different
dont down dull each early easy elbow else end energy event even every extra fast felt few fine finish flat food for forearm
forearms form free fresh friend from full garage gassed gave get glute glutes go good got great grind grinder grip gym had hair
half hamstring hamstrings hard has have he heavy her here high him hip hips home hot hotel how hurt i if im in is it its just
kinda knee knees last lat lats leave left legs less lift light like little lockout long lost low lower lunch machines made me
meh mid middle might more morning most much my need neck new next nice night no not now of off ok okay old on only or other our
out over pain partner point pre pressed pretty pump quad quads quick racks ran really recovery right rough said same session set
sharp she shift short should shoulder shoulders sick skipped sleep slept slipped sloppy slow smoked smooth so solid some sore
speed spot spotter still strong sweaty than that the their them then there they thing think this thumb tight time to today
tonight too top tough travel tried try tweaked ugly under up used vacation very want warm was water way we weak week weird well
weeks months years hours comp tired packed aching achy ache stiff cramp acting edge mm cm took eggs egg toast oatmeal
coffee breakfast dinner meal protein shake banana rice chicken dropset dropsets backoff backoffs top quarter quarters dime dimes nickel
jan feb mar apr may jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun went were what when which while who why will with without work worked working worse worst would wrecked wrist yesterday yet you`.split(/\s+/));

// Short words the reader itself knows: units, effort scores, hands, warm-up, "x".
const READER_WORDS = new Set(`x kg kgs k kilo kilos kilogram kilograms lb lbs lbz pound pounds s sec secs m min mins ft feet yd yds km mi rpe rir rh lh r l
pood poods wu bw pr prs pb amrap reps rep sets set st nd rd th am pm per each side sides hand hands of for at by in x2 ea w e
plates plate wheels hundy hunnid bar bars rounds round emom min ss a b c d`.split(/\s+/));

// Words the reader turns into something ("trips", "pood", "trainer", "singles").
function readerKnows(w) {
  const t = tokenize(w);
  return t.length === 1 && t[0].type !== 'WORD';
}

let vocab = null;
function vocabulary(index) {
  if (vocab) return vocab;
  const set = new Set([...KEY_WORDS, ...SPELLED_NUMBERS]);
  for (const ex of index?.exercises || []) {
    for (const alias of [ex.name, ...(ex.aliases || [])]) {
      for (const w of String(alias).toLowerCase().match(/[a-z]+/g) || []) if (w.length >= 4) set.add(w);
    }
  }
  vocab = [...set];
  return vocab;
}

function wordDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** A leftover word that isn't an everyday word but is a letter or two off a gym word, a number word or a lift name. */
function nearGymWord(w, index) {
  if (w.length < 3 || EVERYDAY.has(w)) return null;
  const words = vocabulary(index);
  if (words.includes(w)) return null;
  for (const k of words) {
    if (k.length < 4) continue;
    const d = wordDistance(w, k);
    if (d === 1 || (d === 2 && k.length >= 6)) return k;
  }
  return null;
}

export function checkReading(result, index, text = '') {
  const reasons = [];
  const add = (r) => { if (!reasons.includes(r)) reasons.push(r); };

  for (const e of result.entries) {
    const name = e.written || e.exercise || 'a lift';
    if (!e.exercise) add('numbers with no lift named');
    else if (e.base) add(`read "${e.written}" as a kind of ${e.base}`);
    else if (e._loose) add(`guessed "${e.written}" as ${e.exercise}`);
    else if (!e.known) add(`didn't know the lift "${name}"${e.suggestions ? `, did you mean ${e.suggestions[0]}?` : ''}`);
    // "ALE D PULL 3x8": a typo read of the first word, and more words left between it and the numbers. Those
    // words may be the rest of another lift's name.
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (e.guessed && !e._loose && e.written && e.note && /^[a-z]/i.test(e.note)
      && new RegExp(`${esc(e.written)}\\s+${esc(e.note.split(',')[0].trim())}\\s*\\d`, 'i').test(text)) {
      add(`guessed "${e.written}" as ${e.exercise}, with "${e.note.split(',')[0].trim()}" left before the numbers`);
    }
    if (!e.sets.length) add(`no sets for ${e.exercise || name}`);
    if (e.note?.includes('more than 100 sets')) add(`too many sets for ${e.exercise}`);
    for (const s of e.sets) {
      if (s.reps != null && s.reps > 100) add(`${s.reps} reps of ${e.exercise}`);
      if (s.weight != null && ((s.unit === 'kg' && s.weight > 600) || (s.unit !== 'kg' && s.weight > 1300))) add(`${s.weight} ${s.unit} on ${e.exercise}`);
      if (s.seconds != null && s.seconds > 3600) add(`${s.seconds} seconds of ${e.exercise}`);
    }
    if (e.sets.length > 30) add(`${e.sets.length} sets of ${e.exercise}`);
  }

  // Words of the lifts it found. A leftover typo of one of these ("hammer culrs") is just the rest of
  // that name, already read, not something it missed.
  const liftWords = new Set();
  for (const e of result.entries) {
    const ex = e._ex || {};
    for (const alias of [e.exercise, ex.name, ...(ex.aliases || [])]) {
      for (const w of String(alias || '').toLowerCase().match(/[a-z]+/g) || []) liftWords.add(w);
    }
  }
  const restOfName = (w) => [...liftWords].some((k) => k.length >= 4 && wordDistance(w, k) <= (k.length >= 6 ? 2 : 1));

  // Text it didn't place: numbers there are training it may have missed, and a word close to
  // a gym word ("waremup", "rwest") is likely a typo of one.
  const leftovers = [...result.notes, ...result.entries.map((e) => e.note || '')].join(' ');
  for (const w of leftovers.toLowerCase().match(/[a-z]+/g) || []) {
    const k = nearGymWord(w, index);
    if (k && !restOfName(w)) add(`"${w}" might be "${k}"`);
  }
  // A word it didn't understand right next to a number ("rp 8", "3 snec", "ognly 4") can change what the number means.
  const named = new Set(result.entries.flatMap((e) => (e.written || '').toLowerCase().match(/[a-z]+/g) || []));
  const known = (w) => READER_WORDS.has(w) || readerKnows(w) || EVERYDAY.has(w) || named.has(w) || vocabulary(index).includes(w)
    || (index?.byFirst && [...index.byFirst.values()].some((list) => list.some((c) => c.alias.toLowerCase().split(/[^a-z]+/).includes(w))));
  for (const m of String(text).toLowerCase().matchAll(/([a-z]+)\s*(?=\d)|\d\s*([a-z]+)\b/g)) {
    const w = m[1] || m[2];
    if (!known(w) && !restOfName(w)) add(`didn't understand "${w}" next to a number`);
  }
  for (const n of result.notes) {
    if (/\d/.test(n)) add(`numbers it couldn't place: "${n}"`);
  }

  return { sure: reasons.length === 0, reasons };
}
