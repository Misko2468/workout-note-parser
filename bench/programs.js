#!/usr/bin/env node
/**
 * Scores the program importer against hand-written answers.
 *
 *   node bench/programs.js              round 1 (bench/programs.json)
 *   node bench/programs.js --holdout    fresh programs it was never tuned on (bench/programs-holdout.json)
 *   node bench/programs.js --file programs-round3.json   round 3, the harder set written Dec 17
 *   node bench/programs.js --file programs-round5.json   round 5, written Dec 18
 *   node bench/programs.js --file programs-round6.json   round 6, the fresh check after round 5
 *   node bench/programs.js --show       print what it got wrong
 *
 * Each answer was written before the importer existed, following the rules the Aurochs AI prompt gives
 * the model. An exercise is compared as one line: "Name | sets | reps | weight", then "| kg" or "| lbs" if the
 * page gave a unit, "| rest N" if the rest isn't the usual 120 seconds, "| hold N" for timed holds.
 * A program only counts as right when its name, every week, every day and every exercise line match.
 */
import { readFileSync } from 'node:fs';
import { importProgram } from '../src/program.js';

const args = process.argv.slice(2);
const fileArg = args.indexOf('--file');
const file = fileArg >= 0 ? args[fileArg + 1] : args.includes('--holdout') ? 'programs-holdout.json' : 'programs.json';
const show = args.includes('--show');
const programs = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const appNames = JSON.parse(readFileSync(new URL('aurochs-exercises.json', import.meta.url), 'utf8'));

/** One exercise as one line of text. */
export function exerciseLine(e) {
  let s = `${e.name} | ${e.sets ?? ''} | ${e.reps ?? ''} | ${e.weight ?? ''}`;
  if (e.unit) s += ` | ${e.unit}`;
  if (e.rest != null && e.rest !== 120) s += ` | rest ${e.rest}`;
  if (e.durationSeconds) s += ` | hold ${e.durationSeconds}`;
  return s;
}

/** The expected answer as lines, with "same as week N" weeks written out. */
function expectedLines(expect) {
  const byWeek = new Map();
  for (const w of expect.weeks) byWeek.set(w.week, w.same ? byWeek.get(w.same) : w.days);
  const lines = [];
  for (const [week, days] of byWeek) for (const d of days) for (const ex of d.ex) lines.push(`W${week} | ${d.day} | ${ex}`);
  return lines;
}

function actualLines(program) {
  const lines = [];
  for (const w of program.weeks || []) for (const d of w.days || []) {
    for (const e of d.routine?.exercises || []) lines.push(`W${w.weekNumber} | ${d.dayName} | ${exerciseLine(e)}`);
  }
  return lines;
}

let right = 0;
let linesRight = 0;
let linesAll = 0;
const misses = [];
for (const p of programs) {
  let program;
  try {
    program = importProgram(p.text, { exercises: appNames });
  } catch (err) {
    program = { name: `CRASH: ${err.message}`, weeks: [] };
  }
  const want = expectedLines(p.expect);
  const got = actualLines(program);
  const left = [...got];
  let hit = 0;
  for (const l of want) {
    const i = left.indexOf(l);
    if (i >= 0) { hit++; left.splice(i, 1); }
  }
  const nameOk = program.name === p.expect.name;
  const ok = nameOk && hit === want.length && got.length === want.length && want.every((l, i) => l === got[i]);
  linesRight += hit;
  linesAll += Math.max(want.length, got.length);
  if (ok) right++;
  else misses.push({ p, program, want, got, nameOk });
}

const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '0.0');
console.log(`${file}: ${right}/${programs.length} programs fully right (${pct(right, programs.length)}%), `
  + `exercise lines right ${linesRight}/${linesAll} (${pct(linesRight, linesAll)}%)`);

if (show) {
  for (const m of misses) {
    console.log(`\n--- ${m.p.id} ${m.p.kind}`);
    if (!m.nameOk) console.log(`  name: want "${m.p.expect.name}" got "${m.program.name}"`);
    const missing = m.want.filter((l) => !m.got.includes(l));
    const extra = m.got.filter((l) => !m.want.includes(l));
    for (const l of missing) console.log(`  - ${l}`);
    for (const l of extra) console.log(`  + ${l}`);
    if (!missing.length && !extra.length && m.nameOk) console.log('  (same lines, different order)');
  }
}

if (args.includes('--strict') && right !== programs.length) process.exitCode = 1;
