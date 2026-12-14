// The garbage test: thousands of random, broken and mangled notes.
// The parser has to come back with a clean answer for every one of them:
// no crash, no hang, no NaN or negative numbers, nothing silly like 10,000 sets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/index.js';

// A fixed seed, so a failure can always be run again exactly.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const notes = JSON.parse(readFileSync(new URL('../bench/notes.json', import.meta.url))).map((n) => n.note);
const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789 xX@#/.,:;-+*()[]!?\'"\n\t×•—–’🏋️💪✅⭐kglbsm%&=_<>{}|\\~`^$';
const PIECES = ['x', '@', 'kg', 'lb', '3x5', '225', '#1', 'rpe', 'sets', 'reps', 'for', 'of', 'plates', 'and a 25', 'same', 'ditto',
  '3 rounds:', 'EMOM', 'A1', 'SS', 'drop', '1:30', '4/5', '⭐', 'stars', '\n', ', ', '+', 'x x x', '999999', '0', '-5', '1e9', 'NaN',
  'number one', 'two twenty five', 'hundy', 'the bar', 'the 100s', 'single', 'double', 'warmup', 'failed', 'pr', 'chalk'];

function mutate(text, r) {
  let t = text;
  const edits = 1 + Math.floor(r() * 6);
  for (let k = 0; k < edits; k++) {
    const at = Math.floor(r() * (t.length + 1));
    const kind = Math.floor(r() * 5);
    if (kind === 0) t = t.slice(0, at) + t.slice(at + 1);                                         // drop a letter
    else if (kind === 1) t = t.slice(0, at) + CHARS[Math.floor(r() * CHARS.length)] + t.slice(at); // add a letter
    else if (kind === 2) t = t.slice(0, at) + t.slice(at + 1, at + 2) + t.slice(at, at + 1) + t.slice(at + 2); // swap two
    else if (kind === 3) t = t.slice(0, at) + PIECES[Math.floor(r() * PIECES.length)] + t.slice(at); // add a gym word
    else t = t.slice(0, at) + notes[Math.floor(r() * notes.length)].slice(0, 20) + t.slice(at);       // splice another note in
  }
  return t;
}

function randomNote(r) {
  const len = Math.floor(r() * 80);
  let t = '';
  for (let k = 0; k < len; k++) t += r() < 0.3 ? PIECES[Math.floor(r() * PIECES.length)] + ' ' : CHARS[Math.floor(r() * CHARS.length)];
  return t;
}

function checkResult(note, res) {
  const where = `note: ${JSON.stringify(note)}`;
  assert.ok(res && Array.isArray(res.entries) && Array.isArray(res.notes) && res.session && typeof res.session === 'object', where);
  for (const e of res.entries) {
    assert.ok(Array.isArray(e.sets), where);
    assert.ok(e.sets.length <= 100, `${where} gave ${e.sets.length} sets`);
    for (const s of e.sets) {
      for (const key of ['reps', 'weight', 'seconds', 'distance', 'rpe', 'rir', 'rest']) {
        if (s[key] == null) continue;
        assert.ok(Number.isFinite(s[key]) && s[key] >= 0, `${where} has ${key} = ${s[key]}`);
      }
    }
  }
}

function run(note) {
  const start = performance.now();
  const res = parseNote(note);
  const ms = performance.now() - start;
  assert.ok(ms < 250, `note took ${ms.toFixed(0)} ms: ${JSON.stringify(note.slice(0, 80))}`);
  checkResult(note, res);
}

test('garbage test: 3,000 mangled versions of the example notes', () => {
  const r = rng(1);
  for (let k = 0; k < 3000; k++) run(mutate(notes[k % notes.length], r));
});

test('garbage test: 2,000 notes of random characters and gym words', () => {
  const r = rng(2);
  for (let k = 0; k < 2000; k++) run(randomNote(r));
});

test('garbage test: odd edge cases', () => {
  const odd = ['', ' ', '\n\n\n', 'x', '@', '#', '3x', 'x5', '3x5', '0x0', '999999999x999999999', '1e308x5', '-3x-5', 'squat -225x5',
    'bench 3x5 @ -100', 'squat 1000000 sets', 'deadlift 5000x1', 'curls 10000x10000', '🏋️🏋️🏋️', '\u0000\u0001', 'a'.repeat(5000),
    '3x5 '.repeat(500), 'squat\n'.repeat(300), 'same same same same', 'ditto', '3 rounds:', 'EMOM', 'EMOM 0 min deadlift 2 reps 315',
    '1000 rounds: 10 push ups', 'squat 0 plates and a 25', 'bench 9 plates and a 45 x5', 'bench 225x5, ' + 'same, '.repeat(200)];
  for (const note of odd) run(note);
});
