import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote, guessExercise, editDistance, buildIndex } from '../src/index.js';
import { score } from '../bench/run.js';

const sets = (note, opts) => parseNote(note, opts).entries.map((e) => [e.exercise, e.sets]);

test('reads sets x reps at a weight, and keeps the rest as a note', () => {
  const r = parseNote('deadlift 3x5 @ 405, grip gave out');
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].exercise, 'Deadlift');
  assert.deepEqual(r.entries[0].sets, Array(3).fill({ reps: 5, weight: 405, unit: 'lb' }));
  assert.equal(r.entries[0].note, 'grip gave out');
});

test('tells weight x reps from sets x reps by size', () => {
  assert.deepEqual(sets('squat 315x5x3')[0][1], Array(3).fill({ reps: 5, weight: 315, unit: 'lb' }));
  assert.deepEqual(sets('squat 3x5x315')[0][1], Array(3).fill({ reps: 5, weight: 315, unit: 'lb' }));
  assert.deepEqual(sets('squat 5x5 225')[0][1], Array(5).fill({ reps: 5, weight: 225, unit: 'lb' }));
});

test('@ 8 is an effort score, @ 135 is a weight', () => {
  assert.deepEqual(sets('bench 3x8 @8')[0][1][0], { reps: 8, rpe: 8 });
  assert.deepEqual(sets('incline bench 3x10 @ 135 rpe 8')[0][1][0], { reps: 10, weight: 135, unit: 'lb', rpe: 8 });
});

test('kg in a note carries to later bare weights', () => {
  const r = sets('squat 140kg 3x5. bench 100 3x5');
  assert.equal(r[1][1][0].unit, 'kg');
  assert.equal(r[1][1][0].weight, 100);
});

test('grippers keep their level and hand', () => {
  assert.deepEqual(sets('coc #1 x5 RH, x3 LH')[0][1], [
    { reps: 5, level: '#1', side: 'R' },
    { reps: 3, level: '#1', side: 'L' },
  ]);
  assert.deepEqual(sets('coc 1.5 x2 right')[0][1], [{ reps: 2, level: '#1.5', side: 'R' }]);
  assert.deepEqual(sets('gripper 3x5')[0][1].length, 3);
});

test('hangs and holds are timed; carries have a distance', () => {
  assert.deepEqual(sets('dead hang 1:30')[0][1], [{ seconds: 90, bodyweight: true }]);
  assert.deepEqual(sets('plate pinch 50lb 3x30s')[0][1][0], { weight: 50, unit: 'lb', seconds: 30 });
  assert.deepEqual(sets('farmers 225/hand 3x100ft')[0][1][0],
    { weight: 225, unit: 'lb', distance: 100, distanceUnit: 'ft', side: 'each' });
});

test('plates are counted per side on a 45 lb bar', () => {
  assert.equal(sets('squat 4 plates x2')[0][1][0].weight, 405);
  assert.equal(sets('squat 2 plates x5', { unit: 'kg' })[0][1][0].weight, 100);
});

test('several exercises in one note, on one line or many', () => {
  assert.deepEqual(sets('squat 5x5 225 then bench 5x5 185').map((e) => e[0]), ['Back Squat', 'Bench Press']);
  const r = parseNote('Leg day 12/13\nSquat\n135x10\n225x5\nRDL 3x10 185');
  assert.deepEqual(r.entries.map((e) => e.exercise), ['Back Squat', 'Romanian Deadlift']);
  assert.deepEqual(r.notes, ['Leg day 12/13']);
});

test('unknown exercises are kept, not dropped', () => {
  const r = parseNote('zottman curl 3x10 25');
  assert.equal(r.entries[0].exercise, 'Zottman Curl');
  assert.equal(r.entries[0].known, false);
  assert.equal(r.entries[0].base, 'Barbell Curl');
  assert.equal(r.entries[0].sets.length, 3);
});

test('typos are guessed and marked', () => {
  const r = parseNote('Deadlfit 3x5 405');
  assert.equal(r.entries[0].exercise, 'Deadlift');
  assert.equal(r.entries[0].guessed, true);
  assert.equal(parseNote('Deadlfit 3x5 405', { fuzzy: false }).entries[0].exercise, 'Deadlfit');
  assert.equal(editDistance('benhc', 'bench'), 1);
  assert.equal(guessExercise('xyzzy', buildIndex()), null);
});

test('your own exercises can be added', () => {
  const r = parseNote('tsar grip 3x8 60', {
    exercises: [{ name: 'Tsar Grip Row', category: 'grip', aliases: ['tsar grip'] }],
  });
  assert.equal(r.entries[0].exercise, 'Tsar Grip Row');
  assert.equal(r.entries[0].known, true);
});

test('never throws on odd input', () => {
  for (const s of ['', '   ', 'x', '@@@', '3x', 'x5', '////', '#', '1:99', 'felt great today', '9'.repeat(400), 'a\n\n\n;b', null, undefined, 42]) {
    assert.doesNotThrow(() => parseNote(s));
  }
  assert.ok(parseNote('bench 1000x1000').entries[0].sets.length <= 50);
});

for (const file of ['notes.json', 'holdout.json']) {
  test(`every note in bench/${file} still parses right`, () => {
    const cases = JSON.parse(readFileSync(new URL(`../bench/${file}`, import.meta.url), 'utf8'));
    const wrong = cases.filter((c) => !score(c.expect, parseNote(c.note, c.unit ? { unit: c.unit } : {}), c.session).exact).map((c) => c.id);
    assert.deepEqual(wrong, []);
  });
}
