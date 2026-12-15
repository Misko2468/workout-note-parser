/*
 * Typo-tolerant name matching, for notes typed in a hurry:
 * "deadlfit" -> Deadlift, "bnech pres" -> Bench Press, "kettlebel swngs" -> Kettlebell Swing.
 *
 * Three ways a word can count as close to a word in a name:
 *   - a few letters added, dropped, changed or swapped ("dedlfit", "squart", "benhc")
 *   - the same consonants in the same order ("trcep" ~ "tricep", "swngs" ~ "swing")
 *   - for a name typed as one word or split oddly, the same comparison on the whole name
 *     with the spaces taken out ("latpulldown", "lat pul down")
 *
 * Guards against "correcting" a real lift the list doesn't have:
 *   - the first letter of every word must match ("hack squat" is not "back squat")
 *   - every word must be close, not just the whole ("seal row" is not "seated row")
 *   - when two different exercises are equally close, no guess is made.
 *
 * A guess is marked `guessed: true` so an app can ask "did you mean...?".
 */
import { words } from './exercises.js';

/** Edit distance that counts a swap of two neighbouring letters as one edit. */
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The first letter, then the consonants, with doubled letters made single: "kettlebell" -> "ktlbl". */
export function skeleton(w) {
  const s = w.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return '';
  return (s[0] + s.slice(1).replace(/[aeiouy]/g, '')).replace(/(.)\1+/g, '$1');
}

// Plural endings people add or drop without meaning a different lift ("curls", "shrugz").
const plain = (w) => (w.length > 3 ? w.replace(/(?:'s|s|z)$/, '') : w);

const allowed = (len) => (len >= 9 ? 3 : len >= 6 ? 2 : len >= 3 ? 1 : 0);

/**
 * How far a typed word is from a word in a name, or Infinity if too far.
 * Exact = 0, a typo costs its edits, a consonant match costs a little more than one edit.
 */
function wordCost(typed, name) {
  if (typed === name) return 0;
  const a = plain(typed), b = plain(name);
  if (a === b) return 0.1;
  // The first letter left off, the rest right: "eg curls" is "leg curls", "ire flip" is "tire flip".
  if (a[0] !== b[0]) {
    // "eg" for "leg": the first letter left off. "rtuck" for "truck": the first two letters swapped.
    if (a.length >= 2 && b.length >= 3 && a === b.slice(1)) return 1.5;
    if (a.length >= 4 && a.length === b.length && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2)) return 1.5;
    return Infinity;
  }
  let d = editDistance(a, b);
  const sa = skeleton(a), sb = skeleton(b);
  // A new consonant on a short word is a weak sign: "hamr" is "hammer" with letters left out, not "ham" plus an r.
  // ("legg" is still "leg": doubling a letter adds no new consonant.)
  if (b.length <= 3 && a.length > b.length && sa !== sb) d += 1;
  const sameSkeleton = sa.length >= 3 && sa === sb;
  // Same consonants breaks a tie: "dedlfit" is as many edits from "deficit" as from "deadlift".
  if (d <= allowed(Math.max(a.length, b.length)) && d < Math.max(a.length, b.length)) return sameSkeleton ? d - 0.3 : d;
  if (sameSkeleton) return 1.5;
  if (sa.length >= 4 && editDistance(sa, sb) === 1 && d <= allowed(b.length) + 1) return 2.5;
  return Infinity;
}

function phraseCost(typed, name) {
  // Same number of words: each word must be close.
  if (typed.length === name.length) {
    let sum = 0;
    for (let i = 0; i < typed.length; i++) {
      const c = wordCost(typed[i], name[i]);
      if (c === Infinity) { sum = Infinity; break; }
      sum += c;
    }
    if (sum !== Infinity) return sum;
    // Same letters, space in the wrong place: "fronts quat".
    return typed.join('') === name.join('') ? 0.5 : Infinity;
  }
  // Different number of words ("latpulldown", "lat pul down", "benchpres"): compare without spaces, strictly.
  const a = typed.join(''), b = name.join('');
  if (a[0] !== b[0] || b.length < 5) return Infinity;
  const d = editDistance(plain(a), plain(b));
  const max = b.length >= 10 ? 2 : 1;
  if (d <= max) return d + 0.5;
  // Same consonants only when words were run together ("ktlbelswng"), not split apart:
  // "ham raise" has the consonants of "hammers" but is two words, so it's not a typo of it.
  if (typed.length < name.length && skeleton(a) === skeleton(b)) return 2;
  return Infinity;
}

/**
 * @param {string} text  The words in front of the numbers, e.g. "Deadlfit".
 * @param {object} index From buildIndex().
 * @returns {{exercise: object, alias: string, distance: number} | null}
 */
export function guessExercise(text, index) {
  const g = guessAny(text, index);
  // A guess that needed a missing first letter ("eadlift") is a weaker one: mark it not sure.
  if (g && firstLetterOff(text, g.alias)) return { ...g, loose: true };
  // "lobs": one short word that is a typo away from two lifts (Log, Blobs). Read the closer one, but not sure,
  // and offer the other.
  if (g && !g.loose && words(text).length === 1 && flat(text).join('').length <= 5) {
    const close = closestLifts(text, index, 3).filter((x) => x.name !== g.exercise.name && x.cost <= 1.5);
    if (close.length) return { ...g, loose: true, others: [g.exercise.name, ...close.map((x) => x.name)] };
  }
  return g;
}

function firstLetterOff(text, alias) {
  const a = words(text).map((w) => w.raw.toLowerCase()), b = words(alias).map((w) => w.raw.toLowerCase());
  if (a.length !== b.length) return a[0]?.[0] !== b[0]?.[0];
  return a.some((w, i) => w[0] !== b[i][0]);
}

function guessAny(text, index) {
  const first = guessOnce(text, index);
  if (first) return first;
  // A key held down too long: "sqwaaat", "benchhh". Try again with any letter typed 3 or more times in a row
  // as one, at a small extra cost.
  const once = text.replace(/([a-z])\1{2,}/gi, '$1');
  if (once !== text) {
    const g = guessOnce(once, index);
    if (g) return { ...g, distance: g.distance + 0.5 };
  }
  return null;
}

function guessOnce(text, index) {
  const typed = words(text).map((w) => w.raw.toLowerCase().replace(/['’]/g, ''));
  if (!typed.length || typed.join('').length < 3) return null;
  let best = null;
  let tie = false;
  const costs = new Map();
  for (const list of index.byFirst.values()) {
    for (const cand of list) {
      const name = words(cand.alias).map((w) => w.raw.toLowerCase().replace(/['’]/g, ''));
      if (name.join('').length < 3) continue;
      const cost = phraseCost(typed, name);
      if (cost === Infinity) continue;
      costs.set(cand.exercise.name, Math.min(costs.get(cand.exercise.name) ?? Infinity, cost));
      if (!best || cost < best.distance - 1e-9) { best = { exercise: cand.exercise, alias: cand.alias, distance: cost }; tie = false; }
      else if (Math.abs(cost - best.distance) < 1e-9 && cand.exercise.name !== best.exercise.name) tie = true;
    }
  }
  if (!best || tie || best.distance <= 0) return null;
  // Another lift only one typo away and nearly as close: "farmes" is "frames" jumbled, but also "farmers" with an r
  // left out. Keep the closer one, but mark it not sure. (Two typos from both, like "dedlfit", the same consonants
  // still decide it: Deadlift, not Deficit.)
  for (const [name, cost] of costs) if (name !== best.exercise.name && cost <= 1 && cost - best.distance <= 0.5) return { ...best, loose: true };
  return best;
}

// ---------- "Did you mean ...?" ----------
// When a name is too far off to guess safely ("vench", "oull ups"), list the closest lifts so an
// app can ask. Looser than guessExercise: the first letter may be wrong, a key next to the right
// one costs half a typo, and spelling by sound ("skwat", "kurls") counts.

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const NEIGHBOURS = new Map();
ROWS.forEach((row, r) => [...row].forEach((ch, i) => {
  const near = [row[i - 1], row[i + 1], ROWS[r - 1]?.[i], ROWS[r - 1]?.[i + 1], ROWS[r + 1]?.[i - 1], ROWS[r + 1]?.[i]];
  NEIGHBOURS.set(ch, new Set(near.filter(Boolean)));
}));
export const nextTo = (a, b) => NEIGHBOURS.get(a)?.has(b) ?? false;
// The same, as a lookup table by character code, for the hot loop below.
const NEAR = new Uint8Array(128 * 128);
for (const [ch, near] of NEIGHBOURS) for (const n of near) NEAR[ch.charCodeAt(0) * 128 + n.charCodeAt(0)] = 1;

/** Edit distance where hitting the key next to the right one costs half. Kept to three rows, as it runs a lot. */
function keyDistance(a, b) {
  if (a === b) return 0;
  const n = b.length;
  let prev2 = new Float64Array(n + 1), prev = new Float64Array(n + 1), cur = new Float64Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ai = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const bj = b[j - 1];
      const sub = ai === bj ? 0 : NEAR[(a.charCodeAt(i - 1) & 127) * 128 + (b.charCodeAt(j - 1) & 127)] ? 0.5 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
      if (i > 1 && j > 1 && ai === b[j - 2] && a[i - 2] === bj) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[n];
}

/** Spelling by sound: "squat" and "skwat" both become "skwat", "curls" and "kurls" both "kurls". */
// A silent e after one consonant sounds like "ai": "nale" is "nail", "trane" is "train".
const bySound = (w) => w.replace(/gh/g, '').replace(/x/g, 'ks').replace(/oo/g, 'u').replace(/(?:ie|y)(?=s?$)/g, 'i').replace(/a([b-df-hj-np-tv-z])e(?=$|[^a-z])/g, 'ai$1').replace(/([^aeiou])e$/, '$1').replace(/qu/g, 'kw').replace(/ck/g, 'k').replace(/c(?=[aoulrkt]|$)/g, 'k').replace(/ph/g, 'f').replace(/z/g, 's').replace(/(.)\1+/g, '$1');

const flatOf = (s) => words(s).map((w) => w.raw.toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean);
// Lift names are compared again and again, so their words and sounds are worked out once.
const flatCache = new Map();
const flat = (s) => {
  let f = flatCache.get(s);
  if (!f) { f = flatOf(s); if (flatCache.size < 5000) flatCache.set(s, f); }
  return f;
};
const soundCache = new Map();
const soundOf = (w) => {
  let f = soundCache.get(w);
  if (f === undefined) { f = bySound(w); if (soundCache.size < 20000) soundCache.set(w, f); }
  return f;
};

const limitFor = (w) => Math.max(1, Math.floor(w.length * 0.35));

/** How far two words or run-together names are, trying them with and without a plural ending, and by sound. */
// A limit skips pairs that are too far apart in length to come within it (each extra letter costs a whole typo).
function wordLoose(a, b, limit = Infinity) {
  let best = Infinity;
  for (const [x, y] of [[a, b], [plain(a), plain(b)]]) {
    if (Math.abs(x.length - y.length) <= limit) best = Math.min(best, keyDistance(x, y));
    const sx = soundOf(x), sy = soundOf(y);
    if (Math.abs(sx.length - sy.length) + 0.3 <= limit) best = Math.min(best, keyDistance(sx, sy) + 0.3);
  }
  return best;
}

function looseCost(typed, name, slack = 0) {
  const joined = name.join('');
  // About one typo for every three letters of the name, and always at least one.
  // Same number of words: each word has to be close on its own ("reverse hyper" is not "reverse lunge").
  // Otherwise compare the whole name with the spaces taken out ("ded lif", "tbarrow").
  let cost = Infinity;
  if (typed.length !== name.length || typed.length === 1) {
    // The extra typo (slack) only for one word against one word: "cable fly" run together is not "calves".
    const limit = typed.length === name.length ? limitFor(joined) + (joined.length >= 4 ? slack : 0) : Math.min(2, limitFor(joined));
    cost = wordLoose(typed.join(''), joined, limit);
    if (cost > limit) cost = Infinity;
  } else {
    let sum = 0, stretched = 0;
    for (let i = 0; i < typed.length && sum !== Infinity; i++) {
      // The extra typo only for words of 4 or more letters ("fly" two letters off "row" is a different word),
      // and in one word of the name, not every word ("cable fly" is not "calf raises").
      const lim = limitFor(name[i]) + (name[i].length >= 4 ? slack : 0);
      const c = wordLoose(typed[i], name[i], lim);
      if (c > limitFor(name[i])) stretched++;
      sum = c <= lim && stretched <= 1 ? sum + c : Infinity;
    }
    cost = Math.min(cost, sum);
  }
  return cost;
}

// Pairs of letters next to each other ("squat": sq, qu, ua, at), to say quickly how alike two far-off names are.
const pairsCache = new Map();
function letterPairs(w) {
  let p = pairsCache.get(w);
  if (!p) {
    p = [];
    for (let i = 0; i < w.length - 1; i++) p.push(w.slice(i, i + 2));
    if (pairsCache.size < 5000) pairsCache.set(w, p);
  }
  return p;
}
function pairsAlike(a, b) {
  if (!a.length || !b.length) return 0;
  const left = [...b];
  let same = 0;
  for (const x of a) { const k = left.indexOf(x); if (k >= 0) { same++; left.splice(k, 1); } }
  return (2 * same) / (a.length + b.length);
}

/**
 * Always the closest few lifts to a name, best first, however far off: for a "which lift is this?" question, where
 * the lifter picks. Close ones come first as in suggestExercises; after them, lifts that share a word with the
 * name ("nack squat": Front Squat, Box Squat), then the rest by how many letters differ.
 */
export function closestLifts(text, index, max = 3) {
  const typed = flat(text);
  if (!typed.length) return [];
  const typedPairs = letterPairs(typed.join(''));
  const best = new Map();
  index.exercises.forEach((ex, order) => {
    for (const alias of [ex.name, ...ex.aliases]) {
      const name = flat(alias);
      if (!name.length) continue;
      let cost = name.join('').length >= 3 ? looseCost(typed, name) : Infinity;
      if (cost === Infinity) {
        const shared = typed.filter((w) => name.some((n) => n === w || plain(n) === plain(w))).length;
        // Letters jumbled ("btddl" for tbdl, "liwt" for lsit): count the same letters in any order too.
        const alike = Math.max(pairsAlike(typedPairs, letterPairs(name.join(''))), 0.9 * pairsAlike([...typed.join('')], [...name.join('')]));
        cost = 10 - 2 * shared + 5 * (1 - alike);
      }
      if (cost < (best.get(ex.name)?.cost ?? Infinity)) best.set(ex.name, { name: ex.name, cost, order });
    }
  });
  return [...best.values()].sort((x, y) => x.cost - y.cost || x.order - y.order).slice(0, max).map(({ name, cost }) => ({ name, cost }));
}

/**
 * The closest lifts to a name, best first: suggestExercises("vench", index) -> ["Bench Press", ...].
 * @param {string} text  The name as written.
 * @param {object} index From buildIndex().
 * @param {number} [max=3]
 * @returns {{name: string, cost: number}[]}
 */
export function suggestExercises(text, index, max = 3) {
  const typed = flat(text);
  if (!typed.length || typed.join('').length < 3) return [];
  const best = new Map();
  index.exercises.forEach((ex, order) => {
    for (const alias of [ex.name, ...ex.aliases]) {
      const name = flat(alias);
      if (name.join('').length < 3) continue;
      const cost = looseCost(typed, name);
      if (cost < (best.get(ex.name)?.cost ?? Infinity)) best.set(ex.name, { name: ex.name, cost, order, exercise: ex, alias });
    }
  });
  const ranked = [...best.values()].filter((x) => x.cost !== Infinity).sort((x, y) => x.cost - y.cost || x.order - y.order);
  // Only names about as close as the best one, so a far-off fourth choice doesn't crowd the list.
  return ranked.filter((x) => x.cost <= ranked[0].cost + 1).slice(0, max).map(({ name, cost, exercise, alias }) => ({ name, cost, exercise, alias }));
}

/**
 * A last try for a name nothing else could read: take the closest lift when it's the only one that fits
 * ("vench" is only Bench Press, "eadlift" only Deadlift, "hamer kurls" only Hammer Curl). Used only for a
 * name in front of the numbers, never to swap out a lift the note named, and the reading is marked not sure.
 */
const SPECIALTY = new Set(['grip', 'strongman']);

export function onlyCloseLift(text, index) {
  const letters = text.toLowerCase().replace(/[^a-z]/g, '');
  if (letters.length < 4) return null;
  const sugg = suggestExercises(text, index, 3);
  if (!sugg.length) return null;
  let pick = sugg.length === 1 ? sugg[0] : null;
  // "lgpress" is a letter off both Leg Press and Log Press. When the closest ones tie and only one is an everyday
  // gym lift (not a grip or strongman one), take that one and offer the other.
  if (!pick) {
    const tied = sugg.filter((x) => x.cost === sugg[0].cost);
    const everyday = tied.filter((x) => !SPECIALTY.has(x.exercise.category));
    if (tied.length >= 2 && everyday.length === 1) pick = everyday[0];
    // "bb kurl" is a sound away from Barbell Curl and more than a whole typo from anything else: clearly that one.
    else if (sugg[1].cost - sugg[0].cost >= 1) pick = sugg[0];
  }
  if (!pick) return null;
  const { exercise, cost } = pick;
  const others = sugg.filter((x) => x !== pick).map((x) => x.name);
  return { exercise: { kind: 'reps', bodyweight: false, ...exercise }, alias: exercise.name, matched: pick.alias, distance: cost + 1, loose: true, others };
}

/**
 * Letters jumbled by fast thumbs: "bneh" has the letters of "bench" in the wrong order with one left out. Only for
 * one typed word of 4 or more letters, the first letter must match, at most one letter may be missing or extra,
 * and only one lift may fit. Used as a last try, and the reading is marked not sure.
 */
export function jumbledLift(text, index) {
  const typed = flat(text);
  if (typed.length !== 1 || typed[0].length < 4) return null;
  const t = typed[0];
  const count = (w) => { const m = new Map(); for (const c of w) m.set(c, (m.get(c) || 0) + 1); return m; };
  const tc = count(t);
  const hits = new Map();
  for (const ex of index.exercises) {
    for (const alias of [ex.name, ...ex.aliases]) {
      const name = flat(alias).join('');
      if (name[0] !== t[0] || Math.abs(name.length - t.length) > 1 || name.length < 4) continue;
      const nc = count(name);
      let extra = 0, missing = 0;
      for (const c of new Set([...t, ...name])) {
        const d = (tc.get(c) || 0) - (nc.get(c) || 0);
        if (d > 0) extra += d; else missing -= d;
      }
      if (extra + missing <= 1) hits.set(ex.name, ex);
    }
  }
  if (hits.size !== 1) return null;
  const exercise = [...hits.values()][0];
  return { exercise: { kind: 'reps', bodyweight: false, ...exercise }, alias: exercise.name, distance: 2, loose: true };
}

/**
 * The very last try, for two typos in one name ("pakte pinch", "bb qsaut", "close frpi bench"): allow one more typo
 * in each word than usual, and take the closest lift only when it is clearly closer than any other. Marked not sure,
 * so an app asks which lift it is.
 */
export function twoTypoLift(text, index) {
  const typed = flat(text);
  if (!typed.length || typed.join('').length < 4) return null;
  const best = new Map();
  index.exercises.forEach((ex, order) => {
    for (const alias of [ex.name, ...ex.aliases]) {
      const name = flat(alias);
      if (name.join('').length < 4) continue;
      const cost = looseCost(typed, name, 1);
      if (cost < (best.get(ex.name)?.cost ?? Infinity)) best.set(ex.name, { cost, order, exercise: ex, alias });
    }
  });
  const ranked = [...best.values()].filter((x) => x.cost !== Infinity).sort((x, y) => x.cost - y.cost || x.order - y.order);
  // At most two typos in all ("yates row" is three from "seated row", "waiter walk" three from "farmers walk":
  // real lifts the list doesn't have), and clearly closer than the next lift.
  if (!ranked.length || ranked[0].cost > 2 || (ranked[1] && ranked[1].cost - ranked[0].cost < 1 - 1e-9)) return null;
  const { exercise, cost, alias } = ranked[0];
  return { exercise: { kind: 'reps', bodyweight: false, ...exercise }, alias: exercise.name, matched: alias, distance: cost + 2, loose: true };
}

/** How far a typed name is from one alias, with one more typo allowed in one long word when slack is 1. */
export function nameCost(text, alias, slack = 0) {
  const typed = flat(text), name = flat(alias);
  if (!typed.length || !name.length) return Infinity;
  return looseCost(typed, name, slack);
}
