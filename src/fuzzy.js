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
  if (a[0] !== b[0]) return Infinity;
  const d = editDistance(a, b);
  const sa = skeleton(a), sb = skeleton(b);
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
  const typed = words(text).map((w) => w.raw.toLowerCase().replace(/['’]/g, ''));
  if (!typed.length || typed.join('').length < 3) return null;
  let best = null;
  let tie = false;
  for (const list of index.byFirst.values()) {
    for (const cand of list) {
      const name = words(cand.alias).map((w) => w.raw.toLowerCase().replace(/['’]/g, ''));
      if (name.join('').length < 3) continue;
      const cost = phraseCost(typed, name);
      if (cost === Infinity) continue;
      if (!best || cost < best.distance - 1e-9) { best = { exercise: cand.exercise, alias: cand.alias, distance: cost }; tie = false; }
      else if (Math.abs(cost - best.distance) < 1e-9 && cand.exercise.name !== best.exercise.name) tie = true;
    }
  }
  return best && !tie && best.distance > 0 ? best : null;
}
