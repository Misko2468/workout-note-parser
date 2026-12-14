#!/usr/bin/env node
// Parse a workout note from the command line.
//
//   node bin/cli.js "deadlift 3x5 @ 405, grip gave out"
//   echo "coc #1 x5 RH" | node bin/cli.js
//   node bin/cli.js --kg --summary "squat 5x5 100"

import { parseNote } from '../src/index.js';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const text = args.filter((a) => !a.startsWith('--')).join(' ');

if (flags.has('--help') || flags.has('-h')) {
  console.log(`Usage: workout-note-parser [--kg] [--summary] "your workout note"
       echo "your note" | workout-note-parser

  --kg        weights with no unit are kilograms (default: pounds)
  --summary   print one readable line per exercise instead of JSON`);
  process.exit(0);
}

function run(note) {
  const result = parseNote(note, { unit: flags.has('--kg') ? 'kg' : 'lb' });
  if (!flags.has('--summary')) { console.log(JSON.stringify(result, null, 2)); return; }
  for (const e of result.entries) {
    const sets = e.sets.map((s) => {
      const load = s.level ? s.level : s.weight != null ? `${s.bodyweight ? 'bw+' : ''}${s.weight}${s.unit}` : s.bodyweight ? 'bw' : '';
      const work = s.reps != null ? `${s.reps}` : s.seconds != null ? `${s.seconds}s` : '';
      const dist = s.distance != null ? ` ${s.distance}${s.distanceUnit}` : '';
      return [load, work].filter(Boolean).join(' x ') + dist + (s.side ? ` (${s.side})` : '') + (s.failed ? ' missed' : '') + (s.formBreak ? ' form broke' : '');
    });
    console.log(`${e.exercise ?? '(no name)'}${e.known ? '' : ' [not in list]'}: ${sets.join(', ')}${e.note ? `  // ${e.note}` : ''}`);
  }
  for (const n of result.notes) console.log(`// ${n}`);
  const d = result.session;
  const facts = [d.title, d.date && `${d.date.month}/${d.date.day}`, d.rating && `${d.rating}/5 stars`, d.chalk && 'chalk',
    d.preworkout && 'pre-workout', d.gear?.join(', '), d.food && `food: ${d.food}`,
    d.stoppedEarly && `stopped early${d.stopReasons ? ` (${d.stopReasons.join(', ')})` : ''}`, d.dontCount && "don't count",
    d.hurt && `hurt: ${d.hurt.map((h) => (h.side ? h.side + ' ' : '') + h.part).join(', ')}`, d.tags?.join(', ')].filter(Boolean);
  if (facts.length) console.log(`Workout: ${facts.join(' | ')}`);
}

if (text) run(text);
else if (!process.stdin.isTTY) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { buf += d; });
  process.stdin.on('end', () => run(buf));
} else {
  console.error('Give a note to parse, e.g. workout-note-parser "deadlift 3x5 @ 405". Try --help.');
  process.exit(1);
}
