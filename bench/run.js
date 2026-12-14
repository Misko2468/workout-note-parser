#!/usr/bin/env node
// Scores the parser against hand-written answers in bench/notes.json.
// Each note's expected answer was written by a person, not produced by the parser.
//
//   node bench/run.js                  summary for the main set (notes.json)
//   node bench/run.js --holdout        the held-out set (holdout.json), never used to tune the parser
//   node bench/run.js --misses         also show every note it got wrong
//   node bench/run.js --json           machine-readable result

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseNote } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));

// The set fields that are scored. Free-text notes and per-exercise gear are not scored.
export const FIELDS = ['reps', 'weight', 'unit', 'bodyweight', 'level', 'seconds', 'distance', 'distanceUnit',
  'side', 'rpe', 'rir', 'rest', 'tempo', 'warmup', 'failed', 'amrap', 'pr', 'formBreak'];

// Workout details ("4/5 stars", "used chalk", "stopped early, elbow hurt"), each made into
// plain text so it can be compared. A note with no "session" in its answer expects none.
// Food is free text, so only whether some was found is scored.
export function sessionFacts(s = {}) {
  const o = {};
  const list = (a) => [...a].map(String).sort().join(', ');
  if (s.title) o.title = String(s.title).trim().toLowerCase();
  if (s.date) o.date = [s.date.month, s.date.day, s.date.year].filter((x) => x != null).join('/');
  if (s.rating) o.rating = String(s.rating);
  for (const k of ['chalk', 'preworkout', 'stoppedEarly', 'dontCount']) if (s[k]) o[k] = 'yes';
  if (s.food) o.food = 'yes';
  if (s.gear?.length) o.gear = list(s.gear);
  if (s.stopReasons?.length) o.stopReasons = list(s.stopReasons);
  if (s.tags?.length) o.tags = list(s.tags);
  if (s.hurt?.length) o.hurt = list(s.hurt.map((h) => `${h.part}${h.side ? ' ' + h.side : ''}`));
  return o;
}

// {"n": 3, "reps": 5} is shorthand for three identical sets.
export function expandSets(sets) {
  const out = [];
  for (const s of sets) {
    const { n = 1, ...rest } = s;
    for (let i = 0; i < n; i++) out.push(rest);
  }
  return out;
}

function pick(set) {
  const o = {};
  for (const f of FIELDS) if (set[f] !== undefined && set[f] !== null && set[f] !== false) o[f] = set[f];
  if (o.weight === undefined) delete o.unit;
  return o;
}

export function score(expected, got, session = {}) {
  // Field level: every expected field, plus every extra field the parser invented, is one check.
  let checks = 0, right = 0;
  const exp = expected.map(e => ({ exercise: e.exercise, sets: expandSets(e.sets).map(pick) }));
  const out = got.entries.map(e => ({ exercise: e.exercise, sets: e.sets.map(pick) }));
  const n = Math.max(exp.length, out.length);
  for (let i = 0; i < n; i++) {
    const a = exp[i], b = out[i];
    checks++; if (a && b && a.exercise === b.exercise) right++;
    const sa = a ? a.sets : [], sb = b ? b.sets : [];
    checks++; if (sa.length === sb.length) right++;
    const m = Math.max(sa.length, sb.length);
    for (let j = 0; j < m; j++) {
      const x = sa[j] || {}, y = sb[j] || {};
      for (const f of new Set([...Object.keys(x), ...Object.keys(y)])) {
        checks++; if (x[f] === y[f]) right++;
      }
    }
  }
  const sa = sessionFacts(session), sb = sessionFacts(got.session);
  for (const k of new Set([...Object.keys(sa), ...Object.keys(sb)])) { checks++; if (sa[k] === sb[k]) right++; }
  if (Object.keys(sa).length || Object.keys(sb).length) {
    exp.push({ details: sa });
    out.push({ details: sb });
  }
  return { checks, right, exact: checks === right, exp, out };
}

function main() {
const args = new Set(process.argv.slice(2));
const file = args.has('--holdout') ? 'holdout.json' : 'notes.json';
const cases = JSON.parse(readFileSync(join(here, file), 'utf8'));
const groups = {};
let checks = 0, right = 0, exact = 0;
const misses = [];
const t0 = performance.now();
for (const c of cases) {
  const got = parseNote(c.note, c.unit ? { unit: c.unit } : {});
  const r = score(c.expect, got, c.session);
  checks += r.checks; right += r.right;
  const g = groups[c.group] ||= { notes: 0, exact: 0 };
  g.notes++;
  if (r.exact) { exact++; g.exact++; } else misses.push({ id: c.id, note: c.note, expected: r.exp, got: r.out });
}
const ms = performance.now() - t0;

const pct = (a, b) => (100 * a / b).toFixed(1) + '%';
const result = {
  notes: cases.length,
  notesFullyRight: exact,
  noteAccuracy: pct(exact, cases.length),
  fieldAccuracy: pct(right, checks),
  groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, `${v.exact}/${v.notes}`])),
  msPerNote: +(ms / cases.length).toFixed(3),
};

if (args.has('--json')) {
  console.log(JSON.stringify({ ...result, misses: misses.map(m => m.id) }, null, 2));
} else {
  console.log(`Workout note parser benchmark (${file}): ${cases.length} hand-checked notes\n`);
  console.log(`  Notes parsed exactly right: ${exact}/${cases.length} (${result.noteAccuracy})`);
  console.log(`  Fields right:               ${right}/${checks} (${result.fieldAccuracy})`);
  console.log(`  Speed:                      ${result.msPerNote} ms per note, no AI, no network\n`);
  for (const [k, v] of Object.entries(groups)) console.log(`  ${k.padEnd(16)} ${v.exact}/${v.notes}`);
  if (args.has('--misses')) {
    for (const m of misses) {
      console.log(`\n✗ ${m.id}: ${JSON.stringify(m.note)}`);
      console.log('  expected ' + JSON.stringify(m.expected));
      console.log('  got      ' + JSON.stringify(m.got));
    }
  } else if (misses.length) console.log(`\n  Run with --misses to see the ${misses.length} it got wrong.`);
}
}

if (import.meta.url === `file://${process.argv[1]}`) main();
