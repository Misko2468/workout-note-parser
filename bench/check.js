#!/usr/bin/env node
// Scores the "not sure" flag (result.check) on notes with a known right answer.
//
// It matters two ways. When the parser is wrong, the flag should say "not sure", so the app
// can ask AI (or the lifter) instead. When the parser is right, the flag should say "sure",
// so the app can skip AI. A flag that's always "not sure" catches every mistake but saves nothing.
//
// Notes used:
//   - every example note (bench/notes.json and bench/holdout.json), which it now reads right, and
//   - 3,000 typo versions of them: letters dropped, added or swapped inside words of 3+ letters.
//     Typos in words don't change the right answer, so the hand-written answer still holds,
//     and the parser gets some of these wrong: those are the mistakes the flag has to catch.
//
//   node bench/check.js            summary (typo versions made with seed 7, the ones the flag was tuned on)
//   node bench/check.js --unseen   typo versions made with seed 99, never looked at while tuning
//   node bench/check.js --missed   also list wrong answers the flag called "sure"

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseNote } from '../src/index.js';
import { score } from './run.js';

const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(here, f), 'utf8'));
const base = [...load('notes.json'), ...load('holdout.json')];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

// One to three typos, each inside a word of 3+ letters, so no number, x, kg or lb changes.
export function typo(text, r) {
  let t = text;
  const n = 1 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const spots = [...t.matchAll(/[a-z]{3,}/gi)];
    if (!spots.length) break;
    const w = spots[Math.floor(r() * spots.length)];
    const at = w.index + 1 + Math.floor(r() * (w[0].length - 1)); // never the first letter
    const kind = Math.floor(r() * 3);
    if (kind === 0) t = t.slice(0, at) + t.slice(at + 1);
    else if (kind === 1) t = t.slice(0, at) + LETTERS[Math.floor(r() * 26)] + t.slice(at);
    else if (at + 1 < w.index + w[0].length) t = t.slice(0, at) + t[at + 1] + t[at] + t.slice(at + 2);
  }
  return t;
}

export function cases(seed = 7) {
  const r = rng(seed);
  const out = base.map((n) => ({ ...n, kind: 'example' }));
  for (let k = 0; k < 3000; k++) {
    const n = base[k % base.length];
    const t = typo(n.note, r);
    if (t !== n.note) out.push({ ...n, note: t, kind: 'typo' });
  }
  return out;
}

function main() {
  const missed = process.argv.includes('--missed');
  const tally = { rightSure: 0, rightUnsure: 0, wrongSure: 0, wrongUnsure: 0 };
  let liftWrong = 0, liftWrongFlagged = 0, clean = 0, cleanSure = 0;
  const silent = [];
  const unseen = process.argv.includes('--unseen');
  for (const c of cases(unseen ? 99 : 7)) {
    const res = parseNote(c.note, c.unit ? { unit: c.unit } : {});
    const sc = score(c.expect, res, c.session);
    const right = sc.exact;
    const sure = res.check ? res.check.sure : true;
    // Wrong in the lifts or sets themselves, not only in a workout detail like the star rating.
    const lifts = (x) => JSON.stringify(x.filter((e) => !e.details));
    if (lifts(sc.exp) !== lifts(sc.out)) { liftWrong++; if (!sure) liftWrongFlagged++; }
    if (c.kind === 'example') { clean++; if (sure) cleanSure++; }
    tally[`${right ? 'right' : 'wrong'}${sure ? 'Sure' : 'Unsure'}`]++;
    if (!right && sure) silent.push(c);
  }
  const { rightSure, rightUnsure, wrongSure, wrongUnsure } = tally;
  const total = rightSure + rightUnsure + wrongSure + wrongUnsure;
  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '0.0') + '%';
  console.log(`"Not sure" flag on ${total} notes with known answers (${base.length} examples + typo versions, ${unseen ? 'unseen seed 99' : 'seed 7'})\n`);
  console.log(`  Wrong answers it flagged:      ${wrongUnsure}/${wrongUnsure + wrongSure} (${pct(wrongUnsure, wrongUnsure + wrongSure)})`);
  console.log(`  Right answers it let through:  ${rightSure}/${rightSure + rightUnsure} (${pct(rightSure, rightSure + rightUnsure)})`);
  console.log(`  Wrong lifts or sets flagged:   ${liftWrongFlagged}/${liftWrong} (${pct(liftWrongFlagged, liftWrong)})`);
  console.log(`  Clean example notes let through: ${cleanSure}/${clean} (${pct(cleanSure, clean)})`);
  console.log(`  Wrong and called sure:         ${wrongSure}/${total} (${pct(wrongSure, total)} of all notes)`);
  console.log(`  Sent to AI (flagged):          ${rightUnsure + wrongUnsure}/${total} (${pct(rightUnsure + wrongUnsure, total)})`);
  if (missed) for (const c of silent) console.log(`\n✗ ${c.id}: ${JSON.stringify(c.note)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
