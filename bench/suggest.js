// Scores "did you mean" on badly typed lift names: node bench/suggest.js [--misses]
// Each note in bench/suggest.json names the lift it meant, or null for a real lift that isn't in the list.
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/parse.js';

const notes = JSON.parse(readFileSync(new URL('./suggest.json', import.meta.url), 'utf8'));
const showMisses = process.argv.includes('--misses');
const c = { read: 0, first: 0, top3: 0, missed: 0, stayed: 0, wrongGuess: 0 };
const misses = [];
for (const { note, want } of notes) {
  const e = parseNote(note).entries[0] || {};
  const sugg = e.suggestions || [];
  if (want === null) {
    if (e.known || e.guessed) { c.wrongGuess++; misses.push(`${note}  -> read as ${e.exercise}`); } else c.stayed++;
    continue;
  }
  if (e.exercise === want) c.read++;
  else if (sugg[0] === want) c.first++;
  else if (sugg.includes(want)) c.top3++;
  else { c.missed++; misses.push(`${note}  -> ${e.exercise}${sugg.length ? ` (suggested ${sugg.join(', ')})` : ''}`); }
}
const typed = notes.filter((n) => n.want !== null).length;
const real = notes.length - typed;
const pct = (a, b) => `${a}/${b} (${(100 * a / b).toFixed(0)}%)`;
console.log(`"Did you mean" on ${typed} badly typed names and ${real} real lifts not in the list\n`);
console.log(`  Read right straight away:        ${pct(c.read, typed)}`);
console.log(`  Not read, right lift suggested 1st: ${pct(c.first, typed)}`);
console.log(`  Not read, right lift in top 3:   ${pct(c.top3, typed)}`);
console.log(`  Right lift nowhere:              ${pct(c.missed, typed)}`);
console.log(`  Right lift read or in top 3:     ${pct(c.read + c.first + c.top3, typed)}`);
console.log(`  Real lifts kept as "not in the list": ${pct(c.stayed, real)}`);
if (showMisses && misses.length) console.log('\n' + misses.join('\n'));
