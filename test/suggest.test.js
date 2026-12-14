import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/index.js';

const first = (note) => parseNote(note).entries[0];

test('did you mean: a name too far off to guess lists the closest lifts', () => {
  assert.deepEqual(first('vench 5x5 225').suggestions, ['Bench Press']);
  assert.equal(first('oull ups 3x10').suggestions[0], 'Pull-Up');
  assert.equal(first('skwat 3x8 225').suggestions[0], 'Back Squat');
  assert.equal(first('kat pulldown 3x12 140').suggestions[0], 'Lat Pulldown');
  assert.match(parseNote('vench 5x5 225').check.reasons.join(), /did you mean Bench Press\?/);
});

test('did you mean: a real lift that is not in the list is not pushed onto another one', () => {
  for (const note of ['nordic curl 3x5', 'pec deck 3x12 120', 'glute ham raise 3x8', 'reverse hyper 3x15 90']) {
    const e = first(note);
    assert.equal(e.known, false, note);
    assert.ok(!e.guessed, note);
  }
  assert.equal(first('pec deck 3x12 120').suggestions, undefined);
});

test('did you mean: the right lift is read or suggested for nearly every badly typed name', () => {
  const notes = JSON.parse(readFileSync(new URL('../bench/suggest.json', import.meta.url)));
  const typed = notes.filter((n) => n.want);
  const ok = typed.filter(({ note, want }) => { const e = first(note); return e.exercise === want || (e.suggestions || []).includes(want); }).length;
  assert.ok(ok / typed.length >= 0.95, `${ok}/${typed.length}`);
});
