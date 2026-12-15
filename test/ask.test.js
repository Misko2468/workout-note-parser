import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNote, chooseLift } from '../src/index.js';

test('a lift it isn\'t sure of asks "which one?" with the closest lifts and the name as written', () => {
  const nack = parseNote('nack squat 3x10 225').entries[0];
  assert.deepEqual(nack.ask, { question: 'Which lift is "nack squat"?', choices: ['Back Squat'], asWritten: 'Nack Squat' });
  // A real lift the list doesn't have: Back Squat is offered, and Hack Squat can be kept.
  assert.deepEqual(parseNote('hack squat 3x10 225').entries[0].ask, { question: 'Which lift is "hack squat"?', choices: ['Back Squat'], asWritten: 'Hack Squat' });
  // Close to two lifts: both are offered, the one it read first.
  assert.deepEqual(parseNote('farmes 135x5').entries[0].ask.choices, ['Frame Carry', "Farmer's Walk"]);
  // A sure reading asks nothing.
  assert.equal(parseNote('dedlfit 3x5 405').entries[0].ask, undefined);
  assert.equal(parseNote('bench 3x5 225').entries[0].ask, undefined);
});

test('the lifter\'s pick: chooseLift sets the lift and takes off the "not sure" for it', () => {
  const res = parseNote('nack squat 3x10 225\nbench 3x5 225');
  assert.equal(res.check.sure, false);
  const picked = chooseLift(res, 0, 'back squat');
  assert.equal(picked.entries[0].exercise, 'Back Squat');
  assert.equal(picked.entries[0].known, true);
  assert.equal(picked.entries[0].chosen, true);
  assert.equal(picked.entries[0].ask, undefined);
  assert.equal(picked.entries[0].sets.length, 3);
  assert.equal(picked.check.sure, true);
  // Something not on the list is kept as the lifter's own lift.
  const own = chooseLift(parseNote('hack squat 3x10 225'), 0, 'Hack Squat');
  assert.equal(own.entries[0].exercise, 'Hack Squat');
  assert.equal(own.entries[0].known, false);
  assert.equal(own.check.sure, true);
  // The original reading is left as it was.
  assert.equal(res.entries[0].exercise, 'Back Squat');
  assert.ok(res.entries[0].ask);
});
