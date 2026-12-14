import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/index.js';

const first = (note) => parseNote(note).entries[0];

test('did you mean: a name too far off to guess lists the closest lifts', () => {
  assert.deepEqual(first('kat pulldown 3x12 140').suggestions, ['Lat Pulldown']);
  assert.equal(first('eench press 3x8 185').suggestions[0], 'Bench Press');
  assert.match(parseNote('kat pulldown 3x12 140').check.reasons.join(), /Lat Pulldown/);
});

test('crazy typos: when only one lift is close, it is read as that lift and marked not sure', () => {
  for (const [note, lift] of [['vench 5x5 225', 'Bench Press'], ['eadlift 1x3 455', 'Deadlift'], ['hamer kurls 3x10 35', 'Hammer Curl'], ['oull ups 3x10', 'Pull-Up']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.entries[0].guessed, true, note);
    assert.equal(res.check.sure, false, note);
    assert.match(res.check.reasons.join(), new RegExp(`guessed .* as ${lift}`), note);
  }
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
