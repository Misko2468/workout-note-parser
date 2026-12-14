import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/index.js';

test('not sure flag: a plain note is sure', () => {
  for (const note of ['deadlift 3x5 @ 405, grip gave out', 'squat 5x5 225', 'bench 2 plates and a 25 x5', '']) {
    assert.deepEqual(parseNote(note).check, { sure: true, reasons: [] }, note);
  }
});

test('not sure flag: an unknown lift, a stray word by a number, or a typo of a gym word', () => {
  const unsure = (note) => { const c = parseNote(note).check; assert.equal(c.sure, false, note); return c.reasons.join('; '); };
  assert.match(unsure('oph 3x8 @ 115'), /didn't know the lift "oph"/);
  assert.match(unsure('deadlift 3x3 @ 455 rp 9'), /"rp" next to a number/);
  assert.match(unsure('bench 135x10 waremup, 225x5'), /"waremup" might be "warmup"/);
  assert.match(unsure('hack squat 3x10 180'), /kind of Back Squat/);
});

test('not sure flag: lets almost every clean example note through', () => {
  const load = (f) => JSON.parse(readFileSync(new URL(`../bench/${f}`, import.meta.url)));
  const all = [...load('notes.json'), ...load('holdout.json')];
  const sure = all.filter((n) => parseNote(n.note, n.unit ? { unit: n.unit } : {}).check.sure).length;
  assert.ok(sure / all.length >= 0.95, `${sure}/${all.length}`);
});
