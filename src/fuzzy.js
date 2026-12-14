/*
 * Typo-tolerant name matching: "deadlfit" -> Deadlift, "sqaut" -> Back Squat.
 * Used only when a line has numbers but no exercise name the parser knows.
 * A guess is made only when exactly one exercise is closest, and the result is
 * marked `guessed: true` so an app can ask "did you mean...?".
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

const allowed = (len) => (len >= 8 ? 2 : len >= 4 ? 1 : 0);

/**
 * @param {string} text  The words in front of the numbers, e.g. "Deadlfit".
 * @param {object} index From buildIndex().
 * @returns {{exercise: object, alias: string, distance: number} | null}
 */
export function guessExercise(text, index) {
  const phrase = words(text).map((w) => w.key).join(' ');
  const max = allowed(phrase.length);
  if (!max) return null;
  let best = null;
  let tie = false;
  for (const list of index.byFirst.values()) {
    for (const cand of list) {
      const key = cand.keys.join(' ');
      if (key.length < 4 || Math.abs(key.length - phrase.length) > max) continue;
      const dist = editDistance(phrase, key);
      if (dist > max) continue;
      if (!best || dist < best.distance) { best = { exercise: cand.exercise, alias: cand.alias, distance: dist }; tie = false; }
      else if (dist === best.distance && cand.exercise.name !== best.exercise.name) tie = true;
    }
  }
  return best && !tie ? best : null;
}
