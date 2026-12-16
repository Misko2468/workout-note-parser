#!/usr/bin/env node
// The big misspelling sweep: every name of every lift, misspelled thousands of ways, each in a short note.
//
// Hand-written test notes find one or two weak spots at a time. This makes the typos by rule instead, so it
// covers every lift and every name for it the same way:
//   drop a letter, double a letter, swap two letters, hit the key next door, spell it by sound,
//   drop or add a space, ALL CAPS, and two of those at once.
// A typo that comes out as close (or closer) to another lift's name is left out: even a person couldn't say
// which lift it meant ("leg press" one letter off is also "log press").
//
//   node bench/sweep.js            summary
//   node bench/sweep.js --misses   also list every note it got wrong, grouped by lift
//   node bench/sweep.js --seed 5   another set of typos (seed 1 is the one fixes were made on)
//   node bench/sweep.js --seed 2 --per 2   a quick run of about 1,000 new typos

import { parseNote } from '../src/index.js';
import { EXERCISES } from '../src/exercises.js';
import { editDistance } from '../src/fuzzy.js';

const args = process.argv.slice(2);
const seedAt = args.indexOf('--seed');
const SEED = seedAt === -1 ? 1 : Number(args[seedAt + 1]);
const perAt = args.indexOf('--per');
// How many typos of each name (14 for the full sweep; 2 makes about 1,000).
const PER_NAME = perAt === -1 ? 14 : Number(args[perAt + 1]);

function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const r = rng(SEED);
const pick = (a) => a[Math.floor(r() * a.length)];

const NEAR = {
  q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij', i: 'uok', o: 'ipl', p: 'ol',
  a: 'qsz', s: 'adwz', d: 'sfe', f: 'dgr', g: 'fht', h: 'gjy', j: 'hku', k: 'jli', l: 'ko',
  z: 'asx', x: 'zsc', c: 'xvd', v: 'cbf', b: 'vng', n: 'bmh', m: 'nj',
};
const SOUND = [[/c(?=[aou])/, 'k'], [/k/, 'c'], [/s$/, 'z'], [/ph/, 'f'], [/er\b/, 'r'], [/ee/, 'ea'], [/oo/, 'u'], [/ck/, 'k'], [/x/, 'ks'], [/ight/, 'ite'], [/ai/, 'a'], [/ou/, 'ow'], [/y\b/, 'ie']];

// Positions of letters (not spaces, dashes or apostrophes).
const letterSpots = (s) => [...s].map((c, i) => (/[a-z]/.test(c) ? i : -1)).filter((i) => i >= 0);

const KINDS = {
  drop(s) { const i = pick(letterSpots(s)); return s.slice(0, i) + s.slice(i + 1); },
  double(s) { const i = pick(letterSpots(s)); return s.slice(0, i + 1) + s[i] + s.slice(i + 1); },
  swap(s) {
    const spots = letterSpots(s).filter((i) => /[a-z]/.test(s[i + 1] || '') && s[i] !== s[i + 1]);
    if (!spots.length) return null;
    const i = pick(spots); return s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
  },
  neighbor(s) { const i = pick(letterSpots(s)); return s.slice(0, i) + pick([...NEAR[s[i]]]) + s.slice(i + 1); },
  sound(s) {
    const fits = SOUND.filter(([re]) => re.test(s));
    if (!fits.length) return null;
    const [re, to] = pick(fits); return s.replace(re, to);
  },
  space(s) {
    if (/ /.test(s) && r() < 0.6) return s.replace(' ', '');
    const spots = letterSpots(s).filter((i) => i > 1 && i < s.length - 2 && /[a-z]/.test(s[i - 1]));
    if (!spots.length) return null;
    const i = pick(spots); return `${s.slice(0, i)} ${s.slice(i)}`;
  },
  caps(s) { return null; }, // applied on top of another typo below
};
const ONE = ['drop', 'double', 'swap', 'neighbor', 'sound', 'space'];

const TEMPLATES = ['{n} 3x8 135', '{n} 135x5', '{n} 3x10', '{n} 5x5 100kg', '{n} 4x6 185'];
const flat = (s) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

const allNames = EXERCISES.flatMap((ex) => ex.aliases.concat(ex.name.toLowerCase()).map((a) => ({ ex, a: flat(a) })));
// A typo is fair only when it's closer to its own lift than to any other lift's name.
function fair(typed, ex, from) {
  const t = flat(typed);
  const own = editDistance(t, from);
  if (own === 0) return false;
  return !allNames.some((n) => n.ex !== ex && n.a.replace(/ /g, '').length >= 3 && editDistance(t, n.a) <= own);
}

const cases = [];
let unfair = 0;
for (const ex of EXERCISES) {
  const names = [...new Set([ex.name.toLowerCase().replace(/-/g, ' '), ...ex.aliases])].filter((a) => flat(a).replace(/ /g, '').length >= 4);
  for (const a of names) {
    const seen = new Set();
    for (let k = 0; k < PER_NAME * 3 && seen.size < PER_NAME; k++) {
      const kinds = r() < 0.7 ? [pick(ONE)] : [pick(ONE), pick(ONE)];
      let t = a;
      for (const kind of kinds) { t = t && KINDS[kind](t); }
      if (!t || seen.has(t)) continue;
      if (!fair(t, ex, flat(a))) { unfair++; seen.add(t); continue; }
      seen.add(t);
      if (r() < 0.1) t = t.toUpperCase();
      cases.push({ ex: ex.name, from: a, kinds: kinds.join('+'), note: pick(TEMPLATES).replace('{n}', t) });
    }
  }
}

const tally = { right: 0, rightUnsure: 0, wrongUnsure: 0, wrongSure: 0, unread: 0, asked: 0 };
const misses = [];
const byKind = {};
const t0 = Date.now();
for (const c of cases) {
  const res = parseNote(c.note);
  const e = res.entries[0];
  const k = (byKind[c.kinds.split('+').length > 1 ? 'two typos' : c.kinds] ||= { n: 0, ok: 0 });
  k.n++;
  if (e && e.exercise === c.ex) {
    k.ok++;
    if (res.check.sure) tally.right++; else tally.rightUnsure++;
    continue;
  }
  const known = e && e.known;
  const what = !e || !known ? 'unread' : res.check.sure ? 'wrongSure' : 'wrongUnsure';
  tally[what]++;
  // Not read right, but "Which lift is ...?" offers the right lift in its 3 choices: one tap fixes it.
  if (e?.ask?.choices?.includes(c.ex)) tally.asked++;
  misses.push({ ...c, got: e ? e.exercise : null, what });
}
const n = cases.length;
const pct = (x) => `${((100 * x) / n).toFixed(1)}%`;
console.log(`Misspelling sweep (seed ${SEED}): ${n} misspelled names of ${EXERCISES.length} lifts (${unfair} left out as too close to another lift)`);
console.log('');
console.log(`  Read as the right lift:            ${tally.right + tally.rightUnsure}/${n} (${pct(tally.right + tally.rightUnsure)})`);
console.log(`  Not read (no lift, or made-up name): ${tally.unread} (${pct(tally.unread)})`);
console.log(`  Wrong lift, flagged not sure:      ${tally.wrongUnsure} (${pct(tally.wrongUnsure)})`);
console.log(`  Wrong lift, called sure:           ${tally.wrongSure} (${pct(tally.wrongSure)})`);
console.log(`  Not read, right lift in its 3 choices: ${tally.asked} (${pct(tally.asked)})`);
console.log(`  Read right, or one tap away:       ${tally.right + tally.rightUnsure + tally.asked}/${n} (${pct(tally.right + tally.rightUnsure + tally.asked)})`);
console.log(`  Time: ${((Date.now() - t0) / n).toFixed(2)} ms per note`);
console.log('');
console.log('  By kind of typo:');
for (const [kind, v] of Object.entries(byKind)) console.log(`    ${kind.padEnd(10)} ${v.ok}/${v.n} (${((100 * v.ok) / v.n).toFixed(1)}%)`);

if (args.includes('--misses')) {
  const byLift = {};
  for (const m of misses) (byLift[m.ex] ||= []).push(m);
  console.log('');
  for (const [lift, ms] of Object.entries(byLift).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`${lift} (${ms.length})`);
    for (const m of ms) console.log(`  ${m.what.padEnd(11)} ${JSON.stringify(m.note)} -> ${m.got}   [${m.kinds}, from "${m.from}"]`);
  }
}
