#!/usr/bin/env node
// Parse a workout note from the command line.
//
//   npx workout-note-parser "deadlift 3x5 @ 405, grip gave out"
//   echo "coc #1 x5 RH" | npx workout-note-parser
//   npx workout-note-parser --kg --pretty "squat 5x5 100"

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
      return [load, work].filter(Boolean).join(' x ') + dist + (s.side ? ` (${s.side})` : '') + (s.failed ? ' missed' : '');
    });
    console.log(`${e.exercise ?? '(no name)'}${e.known ? '' : ' [not in list]'}: ${sets.join(', ')}${e.note ? `  // ${e.note}` : ''}`);
  }
  for (const n of result.notes) console.log(`// ${n}`);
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
