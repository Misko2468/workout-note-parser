import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readProgram, importProgram } from '../src/index.js';

const APP = JSON.parse(readFileSync(new URL('../bench/aurochs-exercises.json', import.meta.url), 'utf8'));
const read = (text) => readProgram(text, { exercises: APP });
const lines = (week, day = 0) => week.days[day].routine.exercises;

const SAMPLE = `Beginner Strength
Week 1
Day 1 - Lower
Back Squat 3x5 @ 225 lbs
Plank 3x30s
Day 2 - Upper
Bench 4x8-10, rest 90s
Pull-ups 3xAMRAP
Gripper (Trainer) 5x5
Sled push 4x50 ft
Deadlift 1x5 @ 80%`;

test('a written program comes back in the same shape Aurochs saves', () => {
  const { program, check, asks } = read(SAMPLE);
  assert.equal(program.name, 'Beginner Strength');
  assert.equal(program.weeks.length, 1);
  assert.equal(program.weeks[0].weekNumber, 1);
  assert.deepEqual(program.weeks[0].days.map((d) => d.dayName), ['Day 1 - Lower', 'Day 2 - Upper']);
  for (const day of program.weeks[0].days) {
    assert.equal(day.routine.name, day.dayName);
    for (const ex of day.routine.exercises) {
      assert.match(ex.id, /^[a-z0-9]{8}$/);
      assert.equal(typeof ex.sets, 'number');
      assert.equal(typeof ex.rest, 'number');
    }
  }
  assert.equal(check.sure, true);
  assert.deepEqual(asks, []);
});

test('sets, reps, weights, holds and distances are read the way the app stores them', () => {
  const [lower, upper] = read(SAMPLE).program.weeks[0].days.map((d) => d.routine.exercises);
  assert.deepEqual(
    { name: lower[0].name, sets: lower[0].sets, reps: lower[0].reps, weight: lower[0].weight, unit: lower[0].unit, rest: lower[0].rest },
    { name: 'Barbell Back Squat', sets: 3, reps: 5, weight: 225, unit: 'lbs', rest: 120 },
  );
  // A hold has seconds and no reps.
  assert.equal(lower[1].name, 'Planks (Forearm/High)');
  assert.equal(lower[1].durationSeconds, 30);
  assert.equal('reps' in lower[1], false);
  // Ranges, AMRAP, gripper levels, distances and percents stay as written.
  assert.equal(upper[0].name, 'Barbell Bench Press (Flat)');
  assert.equal(upper[0].reps, '8-10');
  assert.equal(upper[0].rest, 90);
  assert.equal(upper[1].reps, 'AMRAP');
  assert.equal(upper[2].name, 'Gripper');
  assert.equal(upper[2].weight, 'Trainer');
  assert.equal(upper[3].reps, '50 ft');
  assert.equal(upper[4].weight, '80%');
  // No unit unless the page gives one.
  assert.equal('unit' in upper[0], false);
});

test('a spreadsheet saved as CSV gives each week its own lines', () => {
  const { program } = read(`Week,Day,Exercise,Sets,Reps,Weight
1,Day 1,Squat,5,5,100 kg
1,Day 1,Overhead Press,3,8,40 kg
2,Day 1,Squat,5,5,105 kg
2,Day 1,Overhead Press,3,8,42.5 kg`);
  assert.equal(program.name, '2-Week Program');
  assert.deepEqual(program.weeks.map((w) => w.weekNumber), [1, 2]);
  const wk2 = lines(program.weeks[1]);
  assert.deepEqual(wk2.map((e) => [e.name, e.weight, e.unit]), [
    ['Barbell Back Squat', 105, 'kg'],
    ['Barbell Overhead Press', 42.5, 'kg'],
  ]);
});

test('"repeat for 4 weeks" copies the days into 4 weeks', () => {
  const { program } = read('Day 1\nBench 3x5\nDay 2\nSquat 3x5\nRepeat for 4 weeks');
  assert.equal(program.weeks.length, 4);
  assert.deepEqual(program.weeks.map((w) => w.weekNumber), [1, 2, 3, 4]);
  assert.equal(lines(program.weeks[3], 1)[0].name, 'Barbell Back Squat');
});

test('a misspelled lift is still read, and asks "Which lift is ...?" with 3 choices', () => {
  const { program, check, asks } = read('Sqaut 3x5 @ 225\nBnech 3x5');
  const ex = lines(program.weeks[0]);
  assert.equal(ex[0].name, 'Barbell Back Squat');
  assert.equal(ex[1].name, 'Barbell Bench Press (Flat)');
  assert.equal(check.sure, false);
  assert.ok(asks.length >= 1);
  for (const ask of asks) {
    assert.match(ask.question, /^Which lift is ".+"\?$/);
    assert.equal(ask.choices.length, 3);
  }
});

test('without an app list it gives the plain lift names', () => {
  const ex = lines(readProgram('Squat 3x5\nRDL 3x8').program.weeks[0]);
  assert.deepEqual(ex.map((e) => e.name), ['Back Squat', 'Romanian Deadlift']);
  assert.deepEqual(importProgram('Squat 3x5').weeks[0].days[0].routine.exercises[0].sets, 3);
});

test('the same program always gets the same ids', () => {
  const a = read(SAMPLE).program.weeks[0].days[1].routine.exercises.map((e) => e.id);
  const b = read(SAMPLE).program.weeks[0].days[1].routine.exercises.map((e) => e.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});

test('empty or junk text never crashes and says nothing was found', () => {
  for (const text of ['', '   ', 'hello there', '🔥🔥🔥', 'x'.repeat(5000), '3x5\n4x4', 'Day 1\n\nDay 2', null, undefined]) {
    const { program, check } = read(text);
    assert.deepEqual(program.weeks, []);
    assert.equal(check.sure, false);
    assert.ok(check.reasons.length > 0);
  }
});

test('every test program and every fresh program is read fully right', () => {
  const run = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL('../bench/programs.js', import.meta.url)), '--strict', ...args], { encoding: 'utf8' });
  assert.match(run(), /39\/39 programs fully right/);
  assert.match(run('--holdout'), /20\/20 programs fully right/);
  assert.match(run('--file', 'programs-round3.json'), /40\/40 programs fully right/);
  assert.match(run('--file', 'programs-round4.json'), /25\/25 programs fully right/);
  assert.match(run('--file', 'programs-round5.json'), /45\/45 programs fully right/);
  assert.match(run('--file', 'programs-round6.json'), /28\/28 programs fully right/);
});

test('a line with commas and the word "lift" in it is an exercise, not a spreadsheet header', () => {
  const p = importProgram('Deadlift 1x3 @ RPE 8, 3x5 @ 80%\nBarbell Row 4x8');
  const ex = p.weeks[0].days[0].routine.exercises.map((e) => [e.name, e.sets, e.reps, e.weight]);
  assert.deepEqual(ex, [['Deadlift', 1, 3, ''], ['Deadlift', 3, 5, '80%'], ['Barbell Row', 4, 8, '']]);
});

test('circuits and EMOMs: the count of rounds is the sets', () => {
  const p = importProgram('3 rounds:\n10 Burpees\n15 Kettlebell Swings\n\nEMOM 10 min: 3 Power Cleans @ 135');
  const ex = p.weeks[0].days[0].routine.exercises.map((e) => [e.sets, e.reps]);
  assert.deepEqual(ex, [[3, 10], [3, 15], [10, 3]]);
});

test('weight x reps x sets, an RPE written @8, and a plus after a space', () => {
  const ex = (text) => importProgram(text).weeks[0].days[0].routine.exercises.map((e) => [e.sets, e.reps, e.weight]);
  assert.deepEqual(ex('Squat 225x5x3'), [[3, 5, 225]]);
  assert.deepEqual(ex('Squat 3x5x225'), [[3, 5, 225]]);
  assert.deepEqual(ex('Squat 3x5 @8'), [[3, 5, '']]);
  assert.deepEqual(ex('Leg Extension 3x12 + drop set'), [[3, 12, '']]);
  assert.deepEqual(ex('Squat 5x5+'), [[5, '5+', '']]);
});

test('a rest or an added weight in brackets is kept; other notes in brackets are not', () => {
  const ex = importProgram('Pull-ups 5x5 (+10 lb)\nSquat 3x5 @ 225 (rest 3 min)\nDeadlift 1x5 @ 405 (belt)')
    .weeks[0].days[0].routine.exercises.map((e) => [e.weight, e.unit || '', e.rest]);
  assert.deepEqual(ex, [[10, 'lbs', 120], [225, '', 180], [405, '', 120]]);
});

test('a title that ends in a count is a title, not an exercise', () => {
  const p = read('Upper/Lower x2\nUpper 1\nBench 4x6\nLower 1\nSquat 4x6').program;
  assert.equal(p.name, 'Upper/Lower x2');
  assert.deepEqual(p.weeks[0].days.map((d) => d.dayName), ['Upper 1', 'Lower 1']);
});

test('the program sweep: machine-made programs at every level, the hard one too, all read right, and all different', () => {
  const run = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL('../bench/program-sweep.js', import.meta.url)), '--strict', '--count', '300', ...args], { encoding: 'utf8' });
  for (const mix of ['1', '2', '3', '4']) assert.match(run('--seed', '1', '--mix', mix), /300\/300 programs fully right.*300 different programs/);
});

test('the hard level: typos, slang, app-export names, Spanish, coach sentences, one-line days, kilo pages, day rest lines', () => {
  const lines = (text) => read(text).program.weeks.flatMap((w) => w.days.flatMap((d) => d.routine.exercises.map((e) => [d.dayName, e.name, e.sets, e.reps ?? '', e.weight, e.unit || '', e.rest])));
  assert.deepEqual(lines('All weights in kg\n\nPush Day\n(rest 90s between all sets)\nBnech Press 3x5 @ 100\nSqaut: 3 x 3 (85%)!\nThen do 2 sets of 15 push-ups.\n\nPull Day\nBent Over Row (Barbell) 4x8 @ 70\nLat Pulldown (Cable) 3x12, rest 60s'), [
    ['Push Day', 'Barbell Bench Press (Flat)', 3, 5, 100, 'kg', 90], ['Push Day', 'Barbell Back Squat', 3, 3, '85%', '', 90],
    ['Push Day', 'Push-Ups (Standard)', 2, 15, '', '', 90],
    ['Pull Day', 'Barbell Row (Bent-over)', 4, 8, 70, 'kg', 120], ['Pull Day', 'Lat Pulldown (Wide Grip)', 3, 12, '', '', 60]]);
  assert.equal(read('All weights in kg\n\nPush Day\nBench 3x5\nPull Day\nRow 3x5').program.name, 'Imported Program');
  assert.deepEqual(lines('Semana 1\nDía 1\nSentadilla 4 series de 8 con 100 kilos, descanso 180 seg\nPlancha 3 series de 45 seg\n\nSemana 2\nDía 1\nSentadilla 4x8 @ 102.5 kg'), [
    ['Día 1', 'Barbell Back Squat', 4, 8, 100, 'kg', 180], ['Día 1', 'Planks (Forearm/High)', 3, '', '', '', 120], ['Día 1', 'Barbell Back Squat', 4, 8, 102.5, 'kg', 120]]);
  assert.deepEqual(lines('Day 3: Barbel Row 5X6 @ 82.5kg; RDL\'s: 4 sets, 12 reps - 145; Side Laterals 3x15 @ 7.5 kg.'), [
    ['Day 3', 'Barbell Row (Bent-over)', 5, 6, 82.5, 'kg', 120], ['Day 3', 'Barbell Romanian Deadlift', 4, 12, 145, '', 120],
    ['Day 3', 'Dumbbell Lateral Raise', 3, 15, 7.5, 'kg', 120]]);
  // a coach's sentence still isn't an exercise, and a real lift the app doesn't know is no typo
  assert.deepEqual(lines('Day 1\nStop 1 rep before failure on the last set.\nSpoto Press 3x5 @ 185'), [['Day 1', 'Spoto Press', 3, 5, 185, '', 120]]);
});

test('a coach\'s sentence with numbers in it is not an exercise, and a circuit line with "at" inside a name keeps its name', () => {
  const p = read('Day 1\nSquat 3x5 @ 225\nGo 2 reps short of failure on the last set.\n\n3 rounds:\n10 Goblet Squats @ 30\n10 Bulgarian Split Squat').program;
  assert.deepEqual(p.weeks[0].days[0].routine.exercises.map((e) => [e.name, e.sets, e.reps, e.weight]),
    [['Barbell Back Squat', 3, 5, 225], ['Goblet Squat', 3, 10, 30], ['Dumbbell Bulgarian Split Squat', 3, 10, '']]);
});

test('weird but valid writing: words for numbers, weights in brackets or first, rest as 1:30, decorated headings', () => {
  const p = read([
    '*** WEEK 1 ***', '[Day 1]',
    '1 - SQUAT three sets of five (225)',
    '(2) Bench @ 185 lbs - 3x5, rest 3:00',
    '– Hip Thrust 8 reps x 5 sets at 205. // go slow',
    'lateral raise 6x12 - 10',
  ].join('\r\n')).program;
  assert.equal(p.weeks[0].weekNumber, 1);
  assert.equal(p.weeks[0].days[0].dayName, 'Day 1');
  assert.deepEqual(p.weeks[0].days[0].routine.exercises.map((e) => [e.name, e.sets, e.reps, e.weight, e.rest]), [
    ['Barbell Back Squat', 3, 5, 225, 120], ['Barbell Bench Press (Flat)', 3, 5, 185, 180],
    ['Barbell Hip Thrust', 5, 8, 205, 120], ['Dumbbell Lateral Raise', 6, 12, 10, 120]]);
  assert.equal(read('Five by Five\nSquat 5x5').program.name, 'Five by Five');
});
