import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNote } from '../src/index.js';

const first = (note) => parseNote(note).entries[0];

test('did you mean: a real kind of a lift is kept, with the close lift offered', () => {
  const e = first('hack squat 3x10 180');
  assert.equal(e.exercise, 'Hack Squat');
  assert.deepEqual(e.suggestions, ['Back Squat']);
  assert.match(parseNote('hack squat 3x10 180').check.reasons.join(), /Back Squat/);
});

test('crazy typos: when only one lift is close, it is read as that lift and marked not sure', () => {
  for (const [note, lift] of [['vench 5x5 225', 'Bench Press'], ['eadlift 1x3 455', 'Deadlift'], ['hamer kurls 3x10 35', 'Hammer Curl'], ['oull ups 3x10', 'Pull-Up'], ['nench prss 4x6 205', 'Bench Press'], ['eench press 3x8 185', 'Bench Press'], ['kat pulldown 3x12 140', 'Lat Pulldown'], ['bneh 5x5 225', 'Bench Press'], ['hsrug 3x10 225', 'Shrug']]) {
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

test('names typed back to front are turned around', () => {
  for (const [note, lift] of [['squat front 3x5 225', 'Front Squat'], ['curl hammer 3x10 35', 'Hammer Curl'], ['deadlift sumo 3x3 405', 'Sumo Deadlift'], ['shoulderpres dumbels 3x10 50', 'Dumbbell Shoulder Press']]) {
    const res = parseNote(note);
    assert.equal(res.entries.length, 1, note);
    assert.equal(res.entries[0].exercise, lift, note);
  }
  assert.equal(parseNote('bench 3x5 225 felt good').entries[0].exercise, 'Bench Press');
});

test('a close call between two lifts takes the everyday one and offers the other', () => {
  for (const note of ['lgpress 4x12 450', 'lg press 4x12 450']) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, 'Leg Press', note);
    assert.ok(res.entries[0].suggestions.includes('Log Press'), note);
    assert.equal(res.check.sure, false, note);
  }
});

test('a short name word with a new letter on the end is not a close match', () => {
  // "hamr" is "hammer" with letters left out, not "ham" (as in ham curl, a Leg Curl) plus an r.
  assert.equal(first('hamr curlz 3x10 35').exercise, 'Hammer Curl');
  assert.equal(first('legg curl 3x12 90').exercise, 'Leg Curl');
  assert.equal(first('ham curl 3x12 90').exercise, 'Leg Curl');
});

test('a lone number with trips, laps or lengths is the load, not reps', () => {
  // A trip on the wrist roller has no reps, so "3 trips 15" is three trips with 15 lb.
  const sets = parseNote('wrist rolr 3 trips 15').entries[0].sets;
  assert.equal(sets.length, 3);
  assert.deepEqual([sets[0].weight, sets[0].reps], [15, undefined]);
  assert.equal(parseNote('farmers 3 laps 100').entries[0].sets[0].weight, 100);
  // Said as reps, it stays reps.
  assert.equal(parseNote('sled drag 3 trips 10 reps').entries[0].sets[0].reps, 10);
});

test('a lone l in front of a name can be the L of L-Sit, not the left hand', () => {
  for (const note of ['l sitt 5x15s', 'l-sitt 5x15s', 'L sit 3x20s']) assert.equal(first(note).exercise, 'L-Sit', note);
  // When the word after it is a lift on its own, the l is still the left hand.
  assert.equal(first('l curl 3x10 30').sets[0].side, 'L');
});

test('a word spelled by sound with a silent e is read ("nale" is "nail")', () => {
  assert.equal(first('nale bending 5x1').exercise, 'Nail Bending');
  assert.equal(first('plat pinch 3x30s 45').exercise, 'Plate Pinch');
});

test('a kind of a lift is named with the lift\'s own name when only spacing or plural differs', () => {
  assert.equal(first('weighted pullups +45 3x5').exercise, 'Weighted Pull-Up');
  assert.equal(first('zottman curls 3x10 30').exercise, 'Zottman Curl');
});

test('a typo of weighted is weighted, and a bare load after the sets is the added weight', () => {
  const p = first('weightd pullups 5x5 45');
  assert.equal(p.exercise, 'Weighted Pull-Up');
  assert.deepEqual([p.sets[0].reps, p.sets[0].weight, p.sets[0].bodyweight], [5, 45, true]);
  assert.equal(first('wieghted dips 3x8 90').sets[0].weight, 90);
  // Without "weighted", a pull-up stays a body-weight lift.
  assert.equal(first('pullups 3x10').sets[0].weight, undefined);
});

test('a typo in one word of a longer name reads as the longer lift, not the shorter one inside it', () => {
  const cases = { 'lcose grip bench press 5x5 225': 'Close-Grip Bench Press', 'one arrm hang 3x10s': 'One-Arm Hang',
    'sandbag karry 3x40m 180': 'Sandbag Carry', 'axle oress 3x5 200': 'Axle Press', 'fta grip curl 3x10 40': 'Fat Grip Curl' };
  for (const [note, lift] of Object.entries(cases)) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // Real kinds and plain words in front stay as they are.
  assert.equal(first('hack squat 3x10 180').exercise, 'Hack Squat');
  assert.equal(first('felt good bench 3x5 225').exercise, 'Bench Press');
});

test('a typo after real front words reads as the longer lift that has those words', () => {
  assert.equal(first('close grip bbench press 3x5 185').exercise, 'Close-Grip Bench Press');
  assert.equal(first('close grip bemch press 3x5 185').exercise, 'Close-Grip Bench Press');
  assert.equal(first('hack squat 3x10 180').exercise, 'Hack Squat');
});

test('a name with its first letter left off is read, and marked not sure', () => {
  const cases = { 'eg curls 4x12 90': 'Leg Curl', 'ire flip 5x3 600': 'Tire Flip', 'armers 3x40m 200': "Farmer's Walk", 'leg ress 4x10 400': 'Leg Press' };
  for (const [note, lift] of Object.entries(cases)) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
});

test('names spelled by sound are read: aksle, gud, ekstension', () => {
  const cases = { 'aksle press 3x8 135': 'Axle Press', 'gud morning 5x5 100kg': 'Good Morning', 'leg ekstension 3x10': 'Leg Extension' };
  for (const [note, lift] of Object.entries(cases)) assert.equal(parseNote(note).entries[0].exercise, lift, note);
});

test('a typo in a name that starts with a number is read, and marked not sure', () => {
  for (const note of ['18 inch deadlft 5x5 100kg', '18in dead lift 4x6 185', '18indeadlift 3x10']) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, 'Silver Dollar Deadlift', note);
    assert.equal(res.check.sure, false, note);
  }
  assert.equal(parseNote('18 inch deadlift 3x5 315').check.sure, true);
});

test('a space typed inside a word is joined: "sq uat", "ben ch"', () => {
  assert.equal(parseNote('barbell sq uat 3x10').entries[0].exercise, 'Back Squat');
  assert.equal(parseNote('db ben ch press 3x8 135').entries[0].exercise, 'Dumbbell Bench Press');
  assert.equal(parseNote('low b ar squat 3x8 135').entries[0].exercise, 'Back Squat');
  // Real words stay apart.
  assert.equal(parseNote('leg press 3x10 400').entries[0].exercise, 'Leg Press');
  assert.equal(parseNote('hit a pr on bench 225').entries[0].exercise, 'Bench Press');
});

test('a typo inside a name with "of" or "and" in it is read', () => {
  assert.equal(parseNote('axle lcean and press 4x6 185').entries[0].exercise, 'Axle Press');
  assert.equal(parseNote('captans of crush 3x10').entries[0].exercise, 'Gripper');
  assert.equal(parseNote('captains of crushh 5x5').entries[0].exercise, 'Gripper');
  // Two lifts named together stay two lifts.
  assert.equal(parseNote('bench and squat 3x5 225').entries.length, 2);
});

test('a typo read as the lift that is clearly closest, even with another one near', () => {
  const cases = { 'bb kurl 135x5': 'Barbell Curl', 'DB KURL 5x5 100kg': 'Dumbbell Curl', 'aksle dl 3x8 135': 'Axle Deadlift', 'lsed 5x5 100kg': 'Sled Drag' };
  for (const [note, lift] of Object.entries(cases)) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
});

test('gym words that are part of a name (pull, run, double, single) do not cut a typo short', () => {
  const cases = { 'la pull down 3x8 135': 'Lat Pulldown', 'kkeg run 3x8 135': 'Keg Carry', 'double ovehrand 3x8 135': 'Double Overhand Deadlift', 'single arm farmes 135x5': 'Suitcase Carry' };
  for (const [note, lift] of Object.entries(cases)) assert.equal(parseNote(note).entries[0].exercise, lift, note);
  assert.equal(parseNote('run 2 miles').entries[0]?.exercise ?? null, null);
});

test('a typo in a long name that breaks it into other names is read as the long name', () => {
  for (const [note, lift] of Object.entries({ 'axle clean and presz 4x6 185': 'Axle Press', 'axle clean and pess 4x6 185': 'Axle Press', 'lo clean and press 3x10': 'Log Press' })) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.entries.length, 1, note);
  }
});

test('the first two letters swapped are read, and marked not sure', () => {
  for (const [note, lift] of Object.entries({ 'ebnch press 3x10': 'Bench Press', 'rtuck pull 3x10': 'Sled Drag', '1 arm ahng 3x8 135': 'One-Arm Hang' })) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  assert.equal(parseNote('rack pull 3x5 405').entries[0].exercise, 'Rack Pull');
});

test('a silent gh or end e is read by sound: "block weite" is "block weight"', () => {
  assert.equal(parseNote('block weite 3x8 135').entries[0].exercise, 'Blob Lift');
});

test('a space inside a word joins with a small word too: "squ at" is squat', () => {
  assert.equal(parseNote('safety squ at bar 5x5 100kg').entries[0].exercise, 'Safety Bar Squat');
  assert.equal(parseNote('bench at 225 3x5').entries[0].exercise, 'Bench Press');
});

test('a typo in a two-letter short form (ab, db, cg) is read, and marked not sure', () => {
  const cases = { 'ba rollout 4x6 185': 'Ab Wheel', 'c bench 4x6 185': 'Close-Grip Bench Press', 'bd bench press 3x8 135': 'Dumbbell Bench Press', 'cb swings 3x8 135': 'Kettlebell Swing' };
  for (const [note, lift] of Object.entries(cases)) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // A side marker stays a side marker.
  assert.equal(parseNote('l curl 3x10 30').entries[0].sets[0].side, 'L');
});

test('a short form hit with the key next door is read, and marked not sure: "lv squat" is lb squat', () => {
  for (const note of ['lv squat 3x10', 'vb squat 5x5 225']) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, 'Back Squat', note);
    assert.equal(res.check.sure, false, note);
  }
  assert.equal(parseNote('lb squat 3x10').check.sure, true);
});

test('a typo one letter from two lifts is marked not sure: "farmes" (frames jumbled, or farmers)', () => {
  assert.equal(parseNote('farmes 135x5').check.sure, false);
  assert.equal(parseNote('farmers 135x5').check.sure, true);
  // Two typos from both: the same consonants still decide it, and it stays sure.
  const res = parseNote('dedlfit 3x5 405');
  assert.equal(res.entries[0].exercise, 'Deadlift');
  assert.equal(res.check.sure, true);
});

test('a long name with one word spelled by sound is read: "aksle clean and press" (marked not sure)', () => {
  const res = parseNote('aksle clean and press 135x5');
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0].exercise, 'Axle Press');
  assert.equal(res.check.sure, false);
});

test('"fat" with its first letter left off is not the word "at": "at grip hold" is Thick Bar Hold (marked not sure)', () => {
  const res = parseNote('at grip hold 5x5 100kg');
  assert.equal(res.entries[0].exercise, 'Thick Bar Hold');
  assert.equal(res.entries[0].sets.length, 5);
  assert.equal(res.check.sure, false);
  // "at" before a weight is still read as usual.
  assert.equal(parseNote('at 225 bench 3x5').entries[0].sets[0].weight, 225);
});

test('two typos in one name are read when one lift is clearly closest: "bb qsaut", "plate ppinc" (marked not sure)', () => {
  for (const [note, lift] of [['bb qsaut 135x5', 'Back Squat'], ['plate ppinc 3x10', 'Plate Pinch'], ['DUMBBELL EBNCCH 3x10', 'Dumbbell Bench Press'], ['bicep krul 4x6 185', 'Barbell Curl']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // Real lifts the list doesn't have stay as written: three typos away is a different lift.
  for (const note of ['cable fly 3x15 30', 'yates row 3x10 135', 'waiter walk 3x40 50', 'thruster 3x10 95', 'inch dumbbell 3x1 170', 'sledge lever 3x3 8']) {
    assert.equal(parseNote(note).entries[0].known, false, note);
  }
});

test('two typos in the first word before a lift word: "pakte pinch", "psu press", "face pllus" (marked not sure)', () => {
  for (const [note, lift] of [['pakte pinch 135x5', 'Plate Pinch'], ['psu press 5x5 100kg', 'Push Press'], ['face pllus 135x5', 'Face Pull']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // Real kinds of a lift stay as written.
  assert.equal(parseNote('hack squat 3x10 225').entries[0].exercise, 'Hack Squat');
  assert.equal(parseNote('pendulum squat 3x10 180').entries[0].known, false);
});

test('a short form with two typos after it is read when the next lift is a whole typo further: "db kulrs", "bb krl"', () => {
  for (const [note, lift] of [['db kulrs 135x5', 'Dumbbell Curl'], ['bb krl 135x5', 'Barbell Curl']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
});

test('two typos in the words after a shorter lift name: "sandbag karyr" is Sandbag Carry, "axle pers" Axle Press (marked not sure)', () => {
  for (const [note, lift] of [['sandbag karyr 3x8 135', 'Sandbag Carry'], ['sandbag acrrry 3x8 135', 'Sandbag Carry'], ['axle pers 3x8 135', 'Axle Press'], ['db venh press 4x6 185', 'Dumbbell Bench Press']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
});

test('a typo in front of the lift word with more of the name after it: "sfaety squat bar" is Safety Bar Squat (marked not sure)', () => {
  for (const note of ['sfaety squat bar 135x5', 'safetie squat bar 4x6 185', 'sfety squat bar 3x8 135']) {
    const res = parseNote(note);
    assert.equal(res.entries.length, 1, note);
    assert.equal(res.entries[0].exercise, 'Safety Bar Squat', note);
    assert.equal(res.check.sure, false, note);
  }
  assert.equal(parseNote('pendulum squat bar 3x10 100').entries[0].known, false);
});

test('two words in front of a lift word, or a short form with a typo: "low abr squt", "parallel abr dip", "dn shru" (marked not sure)', () => {
  for (const [note, lift] of [['low abr squt 3x10', 'Back Squat'], ['parallel abr dip 3x10', 'Dip'], ['dn shru 3x8 135', 'Shrug'], ['bn hrug 3x8 135', 'Shrug']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // Real kinds stay as written, and "ss squat" is not turned into a new lift.
  assert.equal(parseNote('hack squat 3x5 225').entries[0].exercise, 'Hack Squat');
  assert.equal(parseNote('seal row 3x10 100').entries[0].known, false);
});

test('a real kind in front counts when it is in the longer name: "safety squat bbar" is Safety Bar Squat', () => {
  const res = parseNote('safety squat bbar 4x6 185');
  assert.equal(res.entries[0].exercise, 'Safety Bar Squat');
  assert.equal(res.check.sure, false);
  assert.equal(parseNote('hack squat bar 3x5 225').entries[0].exercise, 'Hack Squat');
});

test('two typos in a name with a gym word in it: "yocee run" is Yoke (marked not sure)', () => {
  const res = parseNote('yocee run 3x10');
  assert.equal(res.entries[0].exercise, 'Yoke');
  assert.equal(res.check.sure, false);
});

test('two words in front of a lift word with more of the name after it: "fat bar dead lift" is Axle Deadlift', () => {
  const res = parseNote('fat bar dead lift 4x6 185');
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0].exercise, 'Axle Deadlift');
  assert.equal(res.entries[0].sets.length, 4);
});

test('spaces typed in the wrong places: "hamm ercurls", "ston esto shoulder" (marked not sure)', () => {
  for (const [note, lift] of [['hamm ercurls 4x6 185', 'Hammer Curl'], ['ston esto shoulder 4x6 185', 'Atlas Stone']]) {
    const res = parseNote(note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
  // A side in front stays a side, and a short made-up name is not forced onto a lift.
  assert.equal(parseNote('l curl 3x10 30').entries[0].exercise, 'Barbell Curl');
  assert.equal(parseNote('z press 3x8 95').entries[0].known, false);
});

test('a lone letter split off a word, where a shorter lift sits inside: "farme r\'s hold", "dead d hang" (marked not sure)', () => {
  for (const [note, lift] of [["farme r's hold 4x6 185", "Farmer's Hold"], ['dead d hang 5x5 100kg', 'Dead Hang'], ['leg r ase 3x10', 'Hanging Leg Raise']]) {
    const res = parseNote(note);
    assert.equal(res.entries.length, 1, note);
    assert.equal(res.entries[0].exercise, lift, note);
    assert.equal(res.check.sure, false, note);
  }
});

test('a space inside a word plus one more slip: "conveentional dead lift" is Deadlift (marked not sure)', () => {
  const res = parseNote('conveentional dead lift 135x5');
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0].exercise, 'Deadlift');
  assert.equal(res.check.sure, false);
  // Spelled right with the space, it stays sure.
  assert.equal(parseNote('dead lift 3x5 315').check.sure, true);
});

test('a slipped one-letter short form with a typo in the rest still reads the lift, marked not sure', () => {
  for (const [note, name] of [
    ['d bench prss 4x6 60', 'Dumbbell Bench Press'],
    ['b shoulder oress 4x6 40', 'Dumbbell Shoulder Press'],
    ['bd cyrls 3x8 25', 'Dumbbell Curl'],
  ]) {
    const e = parseNote(note).entries[0];
    assert.equal(e.exercise, name, note);
    assert.equal(e.known, true, note);
    assert.equal(parseNote(note).check.sure, false, note);
  }
});

test('letters typed twice plus one more slip still read the lift, marked not sure', () => {
  for (const [note, name] of [
    ['cable rooww 3x10 50', 'Seated Cable Row'],
    ['loogg c&p 5x5 100', 'Log Press'],
    ['keg otsss 4x6 80', 'Keg Toss'],
  ]) {
    const r = parseNote(note);
    assert.equal(r.entries[0].exercise, name, note);
    assert.equal(r.check.sure, false, note);
  }
  // A clean name with a doubled letter stays sure.
  assert.equal(parseNote('pull up 3x10').check.sure, true);
});

test('the letters-typed-twice reading leaves names the other readings already have', () => {
  assert.equal(parseNote('eev curl 3x10 30').entries[0].exercise, 'Reverse Curl');
});

test('a name the reader took for no name at all is read when one lift is clearly closest, marked not sure', () => {
  for (const [note, name, sets] of [
    ['lg c&p 5x5 100kg', 'Log Press', 5],
    ['gt up 3x8 135', 'Turkish Get-Up', 3],
    ['grip per 5x5 100kg', 'Gripper', 5],
    ['2 plate oinch 5x5 100kg', 'Plate Pinch', 5],
  ]) {
    const r = parseNote(note);
    assert.equal(r.entries[0].exercise, name, note);
    assert.equal(r.entries[0].sets.length, sets, note);
    assert.equal(r.check.sure, false, note);
  }
  // Words that are no lift still give no lift.
  assert.equal(parseNote('warm up 3x10 135').entries[0].exercise, null);
  assert.equal(parseNote('felt good 3x5 225').entries[0].exercise, null);
});

test('a short word a typo away from two lifts is not sure and offers both', () => {
  const r = parseNote('lobs 3x8 135');
  assert.equal(r.check.sure, false);
  assert.ok(r.entries[0].ask.choices.includes('Blob Lift'));
  assert.ok(r.entries[0].ask.choices.includes('Log Press'));
  assert.equal(parseNote('squt 5x5 225').check.sure, true);
});

test('a typo read with words left before the numbers is not sure and asks about the whole name', () => {
  const r = parseNote('ALE D PULL 3x8 135');
  assert.equal(r.check.sure, false);
  assert.ok(r.entries[0].ask.choices.includes('Sled Drag'));
  assert.equal(parseNote('bnch 3x8 135 felt easy').check.sure, true);
});

test('numbers after words with no lift named ask which lift, and picking one makes it sure', async () => {
  const { chooseLift } = await import('../src/index.js');
  const r = parseNote('ET U 3x10');
  assert.equal(r.entries[0].ask.question, 'Which lift is "ET U"?');
  assert.equal(r.entries[0].ask.choices[0], 'Turkish Get-Up');
  const c = chooseLift(r, 0, 'Turkish Get-Up');
  assert.equal(c.check.sure, true);
  assert.equal(c.entries[0].written, 'ET U');
  const s = parseNote('sandbag wa 3x8 135');
  assert.ok(s.entries[0].ask.choices.includes('Sandbag Carry'));
  assert.equal(chooseLift(s, 0, 'Sandbag Carry').check.sure, true);
});

test('jumbled letters still put the right lift in the 3 choices', () => {
  for (const [note, name] of [['btddl 5x5 100kg', 'Trap Bar Deadlift'], ['liwt 4x6 185', 'L-Sit'], ['hkes bar 3x10', 'Trap Bar Deadlift']]) {
    assert.ok(parseNote(note).entries[0].ask.choices.includes(name), note);
  }
});

test('the rest of the note puts lifts of the same kind first in the 3 choices', () => {
  const grip = parseNote('plate pinch 3x30 45\nlobs 3x8 60\ngripper 5x5').entries[1].ask.choices;
  assert.equal(grip[0], 'Blob Lift');
  assert.ok(grip.includes('Log Press'));
  const strong = parseNote('yoke 3x40 500\nlobs 3x5 200\natlas stone 5x1 300').entries[1].ask.choices;
  assert.equal(strong[0], 'Log Press');
  // On its own, the order is by how close the name is.
  assert.equal(parseNote('lobs 3x8 135').entries[0].ask.choices[0], 'Log Press');
});
