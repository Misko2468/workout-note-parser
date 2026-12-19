#!/usr/bin/env node
/**
 * The big program sweep: a machine writes thousands of training programs, each in a random mix of the ways people
 * write them (titles, week and day headings, bullets and numbering, every way of writing sets, reps, weight and rest,
 * holds, carries, and tables), and writes down the right answer while it writes the program. The importer then reads
 * every program and is scored against those answers. Nothing here looks at what the importer does.
 *
 *   node bench/program-sweep.js                 seed 1, 2,000 programs
 *   node bench/program-sweep.js --seed 2        a fresh batch the importer was never fixed on
 *   node bench/program-sweep.js --count 5000    more programs
 *   node bench/program-sweep.js --show 5        print 5 programs it got wrong, with what it read
 *   node bench/program-sweep.js --strict        exit 1 if any program is wrong
 *   node bench/program-sweep.js --save FILE     also write the first 25 programs, with their answers, as a JSON file
 *                                               in the bench/programs.json shape (the test dashboard shows these)
 *   node bench/program-sweep.js --mix 2         messier programs: coach notes, warm-ups, rest days, supersets and
 *                                               circuits, notes in brackets, indents, all lowercase or all capitals,
 *                                               "Repeat for 4 weeks", tables with a Week column
 *   node bench/program-sweep.js --mix 3         all of mix 2, plus real weights for every lift (heavier for fewer reps,
 *                                               percents that fit the reps, dumbbells per hand), longer programs, and
 *                                               weird but valid writing: odd spacing, words for numbers, odd bullets,
 *                                               decorated headings, the weight before the sets, emoji, Windows line ends
 *   node bench/program-sweep.js --mix 4         the hard level: all of mix 3, plus typos in lift names, gym slang names,
 *                                               names the way workout apps export them ("Bench Press (Barbell)"),
 *                                               whole programs in Spanish, a coach's sentence that is an exercise
 *                                               ("Finish with 3 sets of 12 hammer curls."), a whole day on one line,
 *                                               "All weights in kg" once for the page, a rest line for the whole day,
 *                                               and Push Day / Pull Day / Leg Day headings
 *   node bench/program-sweep.js --features      a table of how often each kind of writing was read right
 *
 * Answers use the same line format as bench/programs.json: "Name | sets | reps | weight", then "| kg" or "| lbs",
 * "| rest N" when the rest isn't 120 seconds, "| hold N" for timed holds.
 */
import { readFileSync } from 'node:fs';
import { importProgram } from '../src/program.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? Number(args[i + 1]) : dflt; };
const SEED = opt('--seed', 1);
const COUNT = opt('--count', 2000);
const SHOW = opt('--show', 0);
const STRICT = args.includes('--strict');
const MIX = opt('--mix', 1);
const FEATURES = args.includes('--features');
const SAVE = args.includes('--save') ? args[args.indexOf('--save') + 1] : '';
const appNames = JSON.parse(readFileSync(new URL('aurochs-exercises.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------------------------------------------------
// Random choices, the same every run for the same seed
// ---------------------------------------------------------------------------------------------------------
// mulberry32. (Until Dec 19 2026 this was a multiply that lost digits past 2^53, so the numbers went round in a loop
// of about 10,000 and a batch of 2,000 programs held only about 40 to 190 different ones. Each batch now prints how
// many different programs it made.)
let state = (SEED * 2654435761 + 17) >>> 0;
const rnd = () => {
  state = (state + 0x6D2B79F5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(rnd() * list.length)];
const chance = (p) => rnd() < p;
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
// what kinds of writing the program being made uses, for --features
let TAGS = new Set();
let LINE_TAGS = null;
const tag = (t) => { TAGS.add(t); if (LINE_TAGS) LINE_TAGS.add(t); };

// ---------------------------------------------------------------------------------------------------------
// Lifts: how a page writes them, and the app's name for each
// ---------------------------------------------------------------------------------------------------------
const L = (kind, app, ...written) => ({ kind, app, written });
const LIFTS = [
  L('barbell', 'Barbell Back Squat', 'Squat', 'Back Squat', 'Barbell Squat', 'Back squat'),
  L('barbell', 'Barbell Bench Press (Flat)', 'Bench', 'Bench Press', 'Flat Bench', 'Bench press'),
  L('barbell', 'Deadlift (Conventional)', 'Deadlift', 'Conventional Deadlift', 'Deadlifts'),
  L('barbell', 'Barbell Overhead Press', 'OHP', 'Overhead Press', 'Military Press'),
  L('barbell', 'Barbell Row (Bent-over)', 'Barbell Row', 'Bent Over Row', 'Barbell Rows'),
  L('barbell', 'Barbell Front Squat', 'Front Squat', 'Front Squats'),
  L('barbell', 'Barbell Romanian Deadlift', 'RDL', 'Romanian Deadlift', 'RDLs'),
  L('barbell', 'Barbell Bench Press (Incline)', 'Incline Bench', 'Incline Bench Press'),
  L('barbell', 'Barbell Close-Grip Bench Press', 'Close Grip Bench', 'Close-Grip Bench Press'),
  L('barbell', 'Deadlift (Sumo)', 'Sumo Deadlift'),
  L('barbell', 'Push Press', 'Push Press'),
  L('barbell', 'Pendlay Row', 'Pendlay Row'),
  L('barbell', 'Barbell Hip Thrust', 'Hip Thrust', 'Hip Thrusts'),
  L('barbell', 'Pause Squat', 'Pause Squat'),
  L('barbell', 'Box Squats', 'Box Squat'),
  L('barbell', 'Barbell Shrugs', 'Shrugs'),
  L('barbell', 'Good Mornings (Lower Back)', 'Good Mornings'),
  L('arm', 'Barbell Bicep Curl', 'Barbell Curl', 'Barbell Curls'),
  L('arm', 'EZ-Bar Bicep Curl', 'EZ Bar Curl', 'EZ Curl'),
  L('arm', 'EZ-Bar Skull Crushers', 'Skull Crushers'),
  L('dumbbell', 'Dumbbell Bench Press (Flat)', 'DB Bench', 'Dumbbell Bench Press'),
  L('dumbbell', 'Dumbbell Bench Press (Incline)', 'Incline DB Press', 'Incline Dumbbell Press'),
  L('dumbbell', 'One-Arm Dumbbell Row', 'DB Row', 'Dumbbell Row', 'Single Arm DB Row'),
  L('dumbbell', 'Dumbbell Hammer Curl', 'Hammer Curls', 'Hammer Curl'),
  L('dumbbell', 'Dumbbell Lateral Raise', 'Lateral Raise', 'Lateral Raises'),
  L('dumbbell', 'Dumbbell Shoulder Press', 'DB Shoulder Press', 'Dumbbell Shoulder Press'),
  L('dumbbell', 'Goblet Squat', 'Goblet Squat', 'Goblet Squats'),
  L('dumbbell', 'Arnold Press', 'Arnold Press'),
  L('dumbbell', 'Dumbbell RDL', 'Dumbbell RDL'),
  L('dumbbell', 'Dumbbell Bicep Curl', 'DB Curl', 'Dumbbell Curls'),
  L('dumbbell', 'Dumbbell Bulgarian Split Squat', 'Bulgarian Split Squat'),
  L('machine', 'Leg Press (45 Degree)', 'Leg Press'),
  L('machine', 'Lat Pulldown (Wide Grip)', 'Lat Pulldown', 'Lat Pulldowns'),
  L('machine', 'Seated Cable Row', 'Seated Cable Row'),
  L('machine', 'Leg Extension Machine', 'Leg Extension', 'Leg Extensions'),
  L('machine', 'Seated Leg Curl Machine', 'Leg Curl', 'Leg Curls'),
  L('machine', 'Face Pull (Cable/Machine)', 'Face Pulls', 'Face Pull'),
  L('machine', 'Cable Triceps Pushdown (Bar)', 'Tricep Pushdown', 'Triceps Pushdowns'),
  L('machine', 'Cable Triceps Pushdown (Rope)', 'Rope Pushdown'),
  L('machine', 'Pec Deck Fly', 'Pec Deck'),
  L('machine', 'Hack Squat Machine', 'Hack Squat'),
  L('machine', 'Standing Calf Raise Machine', 'Calf Raise', 'Calf Raises'),
  L('machine', 'T-Bar Row Machine', 'T-Bar Row'),
  L('bodyweight', 'Pull-Ups (Standard)', 'Pull-ups', 'Pullups', 'Pull ups'),
  L('bodyweight', 'Chin-Ups', 'Chin-ups', 'Chinups'),
  L('bodyweight', 'Dips (Parallel Bars)', 'Dips'),
  L('bodyweight', 'Push-Ups (Standard)', 'Push-ups', 'Pushups'),
  L('bodyweight', 'Hanging Leg Raises', 'Hanging Leg Raises'),
  L('bodyweight', 'Inverted Rows (Australian Pull-Ups)', 'Inverted Rows'),
  L('hold', 'Planks (Forearm/High)', 'Plank', 'Planks'),
  L('hold', 'Side Planks', 'Side Plank'),
  L('hold', 'Wall Sits', 'Wall Sit'),
  L('hold', 'Dead Hang', 'Dead Hang', 'Dead Hangs'),
  L('hold', 'Hollow Body Hold', 'Hollow Hold'),
  L('carry', 'Farmer’s Walk (Standard)', 'Farmers Walk', 'Farmer Walk'),
  L('carry', 'Yoke Carry', 'Yoke'),
  L('carry', 'Sled Push', 'Sled Push'),
  L('strongman', 'Log Press', 'Log Press'),
  L('strongman', 'Viking Press', 'Viking Press'),
  L('strongman', 'Axle Deadlift', 'Axle Deadlift'),
  L('gripper', 'Gripper', 'Gripper', 'CoC'),
];

const TITLES = ['Summer Strength', 'Hypertrophy Block', 'Beginner Plan', 'Off-Season Program', 'Grip and Strength',
  'Powerbuilding', 'Coach Mike’s Program', 'Base Building', 'Strength Phase', 'Garage Gym Plan', 'Meet Prep Block',
  'Get Strong', 'Fall Training', 'Upper Lower Plan', 'Athlete Program'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FOCUS = ['Upper', 'Lower', 'Push', 'Pull', 'Legs', 'Full Body', 'Heavy', 'Light'];
// Mix 2: lines a coach writes between the lifts. None of them is an exercise.
const NOTES = ['Focus on form today.', 'Go 2 reps short of failure on the last set.', 'Add 5 lb next week if every rep is clean.',
  'Film your top set.', 'Keep the bar close to your body.', 'Use straps if your grip gives out.', 'Stop 1 rep before failure on the last set.',
  'Move fast on the way up.', 'Breathe and brace before every rep.', 'If your back rounds, lower the weight.'];
const TAILS = [' (focus on depth)', ' (slow negatives)', ' (belt)', ' (straps ok)', ' // go slow', ' (felt easy last time)'];
const WARMUPS = ['Warm-up: 5 min bike', 'Warm up: 2 sets with the empty bar', 'Warm-up: hip circles and leg swings', 'Warm-up: 10 min easy row'];
const COOLDOWNS = ['Cool down: stretch 10 min', 'Cooldown: easy walk'];

// ---------------------------------------------------------------------------------------------------------
// One exercise line: the words, and the answer
// ---------------------------------------------------------------------------------------------------------
const answer = (e) => {
  let s = `${e.name} | ${e.sets ?? ''} | ${e.reps ?? ''} | ${e.weight ?? ''}`;
  if (e.unit) s += ` | ${e.unit}`;
  if (e.rest != null && e.rest !== 120) s += ` | rest ${e.rest}`;
  if (e.hold) s += ` | hold ${e.hold}`;
  return s;
};

function setsReps(sets, reps) {
  // reps is a number or a range "8-10" or "5+"
  const plain = typeof reps === 'number';
  const forms = [
    () => `${sets}x${reps}`, () => `${sets} x ${reps}`, () => `${sets}X${reps}`, () => `${sets} × ${reps}`,
    () => `${sets} sets of ${reps}`, () => `${sets} sets x ${reps} reps`, () => `${sets} sets, ${reps} reps`,
  ];
  if (plain) forms.push(() => `${reps} reps x ${sets} sets`, () => `${sets} by ${reps}`, () => `${reps} reps for ${sets} sets`);
  if (/-/.test(String(reps))) forms.push(() => `${sets} x ${String(reps).replace('-', '–')}`);
  return pick(forms)();
}

function exerciseLine(lift, opts) {
  const written = pick(lift.written);
  const e = { name: lift.app, sets: between(2, 5), reps: pick([3, 5, 5, 6, 8, 8, 10, 10, 12, 15]), weight: '' };
  let words;
  if (lift.kind === 'hold') {
    const secs = pick([20, 30, 30, 45, 60]);
    e.reps = '';
    e.hold = secs;
    const t = pick([`${secs}s`, `${secs} sec`, `${secs} seconds`, secs >= 60 ? '1 min' : `${secs}s`, `0:${String(secs % 60).padStart(2, '0')}`]);
    words = secs === 60 && /^0:/.test(t) ? `${e.sets} x 1:00` : `${e.sets} x ${t}`;
  } else if (lift.kind === 'carry') {
    const unit = pick(['ft', 'm', 'yd']);
    const dist = unit === 'ft' ? pick([50, 100, 150]) : pick([20, 30, 40, 50]);
    e.reps = `${dist} ${unit}`;
    const w = lift.app === 'Sled Push' ? pick([180, 270, 360]) : lift.app === 'Yoke Carry' ? pick([400, 500, 600]) : pick([150, 200, 250]);
    e.weight = w;
    words = `${e.sets} x ${dist} ${pick([unit, unit === 'ft' ? 'feet' : unit === 'm' ? 'meters' : 'yards'])} @ ${w}`;
  } else if (lift.kind === 'gripper') {
    const level = pick(['#1', '#1.5', '#2', '#3']);
    e.weight = level;
    words = `${level} ${setsReps(e.sets, e.reps)}`;
  } else if (lift.kind === 'bodyweight') {
    const style = pick(['plain', 'plain', 'amrap', 'bw', 'added']);
    if (style === 'amrap') {
      e.reps = 'AMRAP';
      words = pick([`${e.sets}xAMRAP`, `${e.sets} x AMRAP`, `${e.sets} x max`, `${e.sets} sets to failure`]);
    } else {
      words = setsReps(e.sets, e.reps);
      if (style === 'bw') { e.weight = 'Bodyweight'; words += pick([' BW', ' @ bodyweight', ' @ BW']); }
      if (style === 'added') {
        e.weight = pick([10, 25, 45]);
        e.unit = 'lbs';
        words += pick([` +${e.weight} lb`, ` @ +${e.weight} lbs`, ` (+${e.weight} lb)`]);
      }
    }
  } else {
    // a weight, a percent, a range of reps, an RPE, or nothing
    if (chance(0.2)) e.reps = pick(['6-8', '8-10', '8-12', '10-12', '12-15']);
    else if (chance(0.08) && ['barbell', 'strongman'].includes(lift.kind)) e.reps = `${pick([3, 5, 8])}+`;
    words = setsReps(e.sets, e.reps);
    const big = lift.kind === 'barbell' || lift.kind === 'strongman';
    const loads = { barbell: [135, 185, 225, 245, 275, 315, 365, 405], strongman: [185, 225, 275, 315], arm: [45, 65, 75, 85],
      dumbbell: [25, 30, 40, 50, 60, 70, 80], machine: [70, 90, 120, 150, 180, 250, 360] }[lift.kind];
    const how = pick(big ? ['none', 'at', 'at', 'unit', 'kg', 'percent', 'percent', 'rpe', 'first'] : ['none', 'at', 'unit', 'kg', 'none']);
    if (how === 'at') {
      e.weight = pick(loads);
      // " - 25" after "4x15" reads as 15 to 25 reps, so a light weight never follows a dash (as in mix 3)
      words += pick([` @ ${e.weight}`, ` @${e.weight}`, ` at ${e.weight}`, e.weight >= 45 ? ` - ${e.weight}` : ` @ ${e.weight}`]);
    } else if (how === 'unit') {
      e.weight = pick(loads);
      e.unit = 'lbs';
      words += pick([` @ ${e.weight} lbs`, ` @ ${e.weight}lb`, ` ${e.weight} lbs`, ` @ ${e.weight}#`, ` at ${e.weight} pounds`]);
    } else if (how === 'kg') {
      e.weight = pick(big ? [60, 80, 100, 102.5, 120, 140, 160] : [10, 12.5, 20, 30, 40]);
      e.unit = 'kg';
      words += pick([` @ ${e.weight}kg`, ` @ ${e.weight} kg`, ` ${e.weight} kgs`, ` @ ${e.weight} kilos`]);
    } else if (how === 'percent') {
      e.weight = `${pick([60, 65, 70, 72.5, 75, 80, 85])}%`;
      words += pick([` @ ${e.weight}`, ` at ${e.weight}`, ` @ ${e.weight} 1RM`, ` @ ${e.weight} of max`]);
    } else if (how === 'rpe') {
      words += pick([' @ RPE 8', ' RPE 7', ' @8', ' @ RPE 8.5', ' RIR 2']);
    } else if (how === 'first' && typeof e.reps === 'number' && e.sets <= 5) {
      e.weight = pick(loads);
      words = pick([`${e.weight}x${e.reps}x${e.sets}`, `${e.weight} x ${e.reps} x ${e.sets}`]);
    }
  }
  // rest
  if (opts.rest && chance(0.25) && lift.kind !== 'gripper') {
    const r = pick([60, 90, 180, 240]);
    e.rest = r;
    const t = r >= 180 ? pick([`${r / 60} min`, `${r / 60} minutes`, `${r / 60}'`]) : pick([`${r}s`, `${r} sec`, `${r} seconds`]);
    words += pick([`, rest ${t}`, ` (rest ${t})`, ` rest ${t}`, ` R: ${t}`, `, ${t} rest`]).replace(/rest (\d+)'/, "rest $1 min");
  }
  const sep = pick([' ', ' ', ' ', ': ', ' - ', ' — ']);
  return { text: `${written}${sep}${words}`, answer: answer(e) };
}

// ---------------------------------------------------------------------------------------------------------
// Mix 3: real weights, and weird but valid ways of writing a line
// ---------------------------------------------------------------------------------------------------------
// Pounds an intermediate lifter uses for each lift: [lightest, heaviest]. Dumbbells are per hand.
const LOADS = {
  'Barbell Back Squat': [185, 365], 'Barbell Bench Press (Flat)': [135, 275], 'Deadlift (Conventional)': [225, 455],
  'Barbell Overhead Press': [75, 165], 'Barbell Row (Bent-over)': [115, 225], 'Barbell Front Squat': [135, 275],
  'Barbell Romanian Deadlift': [135, 315], 'Barbell Bench Press (Incline)': [115, 225], 'Barbell Close-Grip Bench Press': [115, 225],
  'Deadlift (Sumo)': [225, 455], 'Push Press': [95, 205], 'Pendlay Row': [115, 225], 'Barbell Hip Thrust': [135, 405],
  'Pause Squat': [135, 315], 'Box Squats': [135, 315], 'Barbell Shrugs': [135, 315], 'Good Mornings (Lower Back)': [95, 185],
  'Barbell Bicep Curl': [45, 95], 'EZ-Bar Bicep Curl': [45, 85], 'EZ-Bar Skull Crushers': [45, 85],
  'Dumbbell Bench Press (Flat)': [40, 100], 'Dumbbell Bench Press (Incline)': [35, 90], 'One-Arm Dumbbell Row': [40, 110],
  'Dumbbell Hammer Curl': [20, 50], 'Dumbbell Lateral Raise': [10, 30], 'Dumbbell Shoulder Press': [25, 70], 'Goblet Squat': [30, 90],
  'Arnold Press': [20, 55], 'Dumbbell RDL': [30, 80], 'Dumbbell Bicep Curl': [15, 45], 'Dumbbell Bulgarian Split Squat': [20, 60],
  'Leg Press (45 Degree)': [180, 540], 'Lat Pulldown (Wide Grip)': [80, 200], 'Seated Cable Row': [80, 200],
  'Leg Extension Machine': [60, 180], 'Seated Leg Curl Machine': [50, 150], 'Face Pull (Cable/Machine)': [30, 70],
  'Cable Triceps Pushdown (Bar)': [30, 80], 'Cable Triceps Pushdown (Rope)': [25, 70], 'Pec Deck Fly': [70, 180],
  'Hack Squat Machine': [90, 360], 'Standing Calf Raise Machine': [90, 270], 'T-Bar Row Machine': [70, 225],
  'Log Press': [135, 285], 'Viking Press': [135, 275], 'Axle Deadlift': [225, 455],
};
const HOLDS = { 'Planks (Forearm/High)': [30, 90], 'Side Planks': [20, 45], 'Wall Sits': [30, 90], 'Dead Hang': [20, 60], 'Hollow Body Hold': [15, 45] };
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// Only the main lifts get singles, doubles, triples and "5+" sets; accessories stay at 5 reps or more.
const MAIN = new Set(['Barbell Back Squat', 'Barbell Bench Press (Flat)', 'Deadlift (Conventional)', 'Barbell Overhead Press',
  'Barbell Front Squat', 'Deadlift (Sumo)', 'Push Press', 'Pause Squat', 'Log Press', 'Viking Press', 'Axle Deadlift']);
const repsFor = (kind, app) => pick(MAIN.has(app) ? [1, 2, 3, 3, 4, 5, 5, 5, 6, 8, 8, 10]
  : kind === 'barbell' || kind === 'strongman' ? [5, 6, 8, 8, 10, 12]
    : kind === 'machine' ? [8, 10, 10, 12, 12, 15, 15, 20] : [6, 8, 8, 10, 10, 12, 12, 15]);
// What part of the body each lift trains, so an Upper day gets upper-body lifts and a Pull day gets pulls.
const REGION = {
  push: ['Barbell Bench Press (Flat)', 'Barbell Overhead Press', 'Barbell Bench Press (Incline)', 'Barbell Close-Grip Bench Press', 'Push Press',
    'EZ-Bar Skull Crushers', 'Dumbbell Bench Press (Flat)', 'Dumbbell Bench Press (Incline)', 'Dumbbell Lateral Raise', 'Dumbbell Shoulder Press',
    'Arnold Press', 'Cable Triceps Pushdown (Bar)', 'Cable Triceps Pushdown (Rope)', 'Pec Deck Fly', 'Dips (Parallel Bars)', 'Push-Ups (Standard)',
    'Log Press', 'Viking Press'],
  pull: ['Barbell Row (Bent-over)', 'Pendlay Row', 'Barbell Shrugs', 'Barbell Bicep Curl', 'EZ-Bar Bicep Curl', 'One-Arm Dumbbell Row',
    'Dumbbell Hammer Curl', 'Dumbbell Bicep Curl', 'Lat Pulldown (Wide Grip)', 'Seated Cable Row', 'Face Pull (Cable/Machine)', 'T-Bar Row Machine',
    'Pull-Ups (Standard)', 'Chin-Ups', 'Inverted Rows (Australian Pull-Ups)', 'Dead Hang', 'Gripper'],
  legs: ['Barbell Back Squat', 'Deadlift (Conventional)', 'Barbell Front Squat', 'Barbell Romanian Deadlift', 'Deadlift (Sumo)', 'Barbell Hip Thrust',
    'Pause Squat', 'Box Squats', 'Good Mornings (Lower Back)', 'Goblet Squat', 'Dumbbell RDL', 'Dumbbell Bulgarian Split Squat', 'Leg Press (45 Degree)',
    'Leg Extension Machine', 'Seated Leg Curl Machine', 'Hack Squat Machine', 'Standing Calf Raise Machine', 'Axle Deadlift', 'Wall Sits'],
  core: ['Hanging Leg Raises', 'Planks (Forearm/High)', 'Side Planks', 'Hollow Body Hold'],
  carry: ['Farmer’s Walk (Standard)', 'Yoke Carry', 'Sled Push'],
};
const REGION_OF = new Map(Object.entries(REGION).flatMap(([r, list]) => list.map((a) => [a, r])));
const FITS = { Upper: ['push', 'pull', 'core'], Push: ['push', 'core'], Pull: ['pull', 'core', 'carry'], Lower: ['legs', 'core', 'carry'], Legs: ['legs', 'core', 'carry'] };
const fits = (lift, focus) => !FITS[focus] || FITS[focus].includes(REGION_OF.get(lift.app));
/** A load that fits the reps: heavier for fewer. */
function realLoad(app, reps) {
  const [lo, hi] = LOADS[app];
  const r = parseInt(reps, 10) || 8;
  const [a, b] = r <= 3 ? [0.6, 1] : r <= 6 ? [0.35, 0.85] : r <= 10 ? [0.15, 0.6] : [0, 0.35];
  return Math.max(lo, Math.round((lo + (hi - lo) * (a + (b - a) * rnd())) / 5) * 5);
}
const toKg = (lb) => Math.max(2.5, Math.round(lb / 2.2046 / 2.5) * 2.5);
function realPercent(reps) {
  const r = parseInt(reps, 10) || 8;
  return pick(r <= 2 ? [85, 87.5, 90] : r <= 3 ? [80, 82.5, 85, 87.5] : r <= 5 ? [72.5, 75, 77.5, 80, 82.5] : r <= 8 ? [65, 67.5, 70, 72.5] : r <= 12 ? [60, 62.5, 65] : [50, 55, 60]);
}
// A lift keeps its way of being written from week to week (a real coach copies the line and changes the numbers):
// `plan` remembers each choice the first week makes.
function planner(plan) {
  const keep = (key, make) => (key in plan ? plan[key] : (plan[key] = make()));
  return { keep, kpick: (key, list) => keep(key, () => pick(list)), kchance: (key, p) => keep(key, () => chance(p)) };
}

function setsReps3(sets, reps, pl) {
  const plain = typeof reps === 'number';
  const forms = [
    () => `${sets}x${reps}`, () => `${sets} x ${reps}`, () => `${sets}X${reps}`, () => `${sets} × ${reps}`,
    () => `${sets} sets of ${reps}`, () => `${sets} sets x ${reps} reps`, () => `${sets} sets, ${reps} reps`,
    () => { tag('odd spacing'); return [`${sets}x ${reps}`, `${sets} x${reps}`, `${sets}  x  ${reps}`, `${sets} sets  of  ${reps}`][pl.kpick('spacing', [0, 1, 2, 3])]; },
    () => { tag('3*5'); return `${sets}*${reps}`; },
  ];
  if (plain) {
    forms.push(() => `${reps} reps x ${sets} sets`, () => `${sets} by ${reps}`, () => `${reps} reps for ${sets} sets`);
    if (reps <= 12 && sets <= 12) {
      forms.push(() => {
        tag('numbers in words');
        return [`${WORDS[sets]} sets of ${WORDS[reps]}`, `${WORDS[sets]} sets of ${reps}`, `${WORDS[sets]} x ${WORDS[reps]}`][pl.kpick('words', [0, 1, 2])];
      });
    }
  }
  if (/^\d+-\d+$/.test(String(reps))) {
    const [a, b] = String(reps).split('-');
    forms.push(() => `${sets} x ${a}–${b}`, () => { tag('8 to 10'); return [`${sets} sets of ${a} to ${b}`, `${sets}x${a} to ${b}`][pl.kpick('to', [0, 1])]; });
  }
  const k = pl.keep('form', () => Math.floor(rnd() * forms.length));
  return forms[Math.min(k, forms.length - 1)]();
}

// Mix 4: other ways a page names a lift. Each one is still plainly that lift to a lifter.
const TYPOS = {
  'Barbell Back Squat': ['Sqaut', 'Squatt', 'Bakc Squat'], 'Barbell Bench Press (Flat)': ['Bnech Press', 'Bench Pres', 'Bencch Press'],
  'Deadlift (Conventional)': ['Deadlfit', 'Dedlift', 'Deadlit'], 'Barbell Overhead Press': ['Overhead Pres', 'Overhed Press'],
  'Barbell Row (Bent-over)': ['Barbel Row', 'Barbell Rwo'], 'Barbell Romanian Deadlift': ['Romainan Deadlift', 'Romanian Dealift'],
  'Lat Pulldown (Wide Grip)': ['Lat Pulldwon', 'Lat Pulldowm'], 'Dumbbell Hammer Curl': ['Hammer Curlz', 'Hamer Curls'],
  'Leg Press (45 Degree)': ['Leg Pres', 'Leg Prss'], 'Pull-Ups (Standard)': ['Pul-ups', 'Pullpus'], 'One-Arm Dumbbell Row': ['Dumbell Row'],
  'Dumbbell Lateral Raise': ['Lateral Raize', 'Latteral Raise'], 'Seated Cable Row': ['Seated Cabel Row'], 'Leg Extension Machine': ['Leg Extention'],
  'Face Pull (Cable/Machine)': ['Face Pul'], 'Barbell Front Squat': ['Front Sqaut'], 'Barbell Hip Thrust': ['Hip Thurst'],
  'Goblet Squat': ['Goblit Squat'], 'Dumbbell Bulgarian Split Squat': ['Bulgarian Split Sqaut', 'Bulgarian Splt Squat'],
};
const SLANG = {
  'Barbell Back Squat': ['Squats', 'BB Squat'], 'Barbell Bench Press (Flat)': ['BB Bench', 'Flat BB Bench'], 'Deadlift (Conventional)': ['Deads'],
  'Barbell Romanian Deadlift': ["RDL's", 'Romanians'], 'Dumbbell Bulgarian Split Squat': ['BSS', 'Bulgarians'],
  'Cable Triceps Pushdown (Bar)': ['Tri Pushdowns', 'Pushdowns'], 'Lat Pulldown (Wide Grip)': ['Lat Pulls', 'Pulldowns'],
  'Barbell Overhead Press': ['Strict Press', 'Standing Press'], 'Dumbbell Lateral Raise': ['Laterals', 'Side Raises', 'Side Laterals'],
  'Barbell Shrugs': ['BB Shrugs'], 'Leg Extension Machine': ['Quad Extensions'], 'Seated Leg Curl Machine': ['Ham Curls'],
  'Dips (Parallel Bars)': ['Bar Dips'], 'Push-Ups (Standard)': ['Push Ups'], 'Planks (Forearm/High)': ['Front Plank'],
  'Farmer’s Walk (Standard)': ["Farmer's Carry", 'Farmers Carry'], 'Dumbbell Hammer Curl': ['DB Hammers'],
};
const EXPORT = {
  'Barbell Back Squat': ['Squat (Barbell)'], 'Barbell Bench Press (Flat)': ['Bench Press (Barbell)'], 'Deadlift (Conventional)': ['Deadlift (Barbell)'],
  'Barbell Row (Bent-over)': ['Bent Over Row (Barbell)'], 'Dumbbell Bench Press (Flat)': ['Bench Press (Dumbbell)'],
  'Lat Pulldown (Wide Grip)': ['Lat Pulldown (Cable)'], 'Leg Press (45 Degree)': ['Leg Press (Machine)'], 'Dumbbell Bicep Curl': ['Bicep Curl (Dumbbell)'],
  'Dumbbell Shoulder Press': ['Shoulder Press (Dumbbell)'], 'Seated Cable Row': ['Seated Row (Cable)'], 'Barbell Overhead Press': ['Overhead Press (Barbell)'],
  'Barbell Romanian Deadlift': ['Romanian Deadlift (Barbell)'], 'Dumbbell Hammer Curl': ['Hammer Curl (Dumbbell)'],
  'Leg Extension Machine': ['Leg Extension (Machine)'], 'Barbell Front Squat': ['Front Squat (Barbell)'], 'Barbell Hip Thrust': ['Hip Thrust (Barbell)'],
};
const SPANISH = {
  'Barbell Back Squat': ['Sentadilla', 'Sentadillas'], 'Barbell Bench Press (Flat)': ['Press de banca', 'Press banca'], 'Deadlift (Conventional)': ['Peso muerto'],
  'Barbell Romanian Deadlift': ['Peso muerto rumano'], 'Barbell Front Squat': ['Sentadilla frontal'], 'Barbell Overhead Press': ['Press militar'],
  'Pull-Ups (Standard)': ['Dominadas'], 'Dips (Parallel Bars)': ['Fondos'], 'Barbell Row (Bent-over)': ['Remo con barra'],
  'Lat Pulldown (Wide Grip)': ['Jalon al pecho'], 'Leg Press (45 Degree)': ['Prensa de piernas'], 'Dumbbell Lateral Raise': ['Elevaciones laterales'],
  'Dumbbell Hammer Curl': ['Curl martillo'], 'Seated Leg Curl Machine': ['Curl femoral'], 'Leg Extension Machine': ['Extensiones de cuadriceps'],
  'Push-Ups (Standard)': ['Flexiones'], 'Planks (Forearm/High)': ['Plancha'], 'Goblet Squat': ['Sentadilla goblet'],
  'Dumbbell Bulgarian Split Squat': ['Sentadilla bulgara'],
};
// "Finish with 3 sets of 12 hammer curls.": lifts a coach names in a sentence
const SENTENCE = { 'Dumbbell Hammer Curl': 'hammer curls', 'Push-Ups (Standard)': 'push-ups', 'Goblet Squat': 'goblet squats',
  'Hanging Leg Raises': 'hanging leg raises', 'Dumbbell Lateral Raise': 'lateral raises', 'Face Pull (Cable/Machine)': 'face pulls',
  'Pull-Ups (Standard)': 'pull-ups', 'Dips (Parallel Bars)': 'dips' };

/**
 * One exercise line for week `week` of a program. The first week picks the lift's numbers and how they're written;
 * later weeks keep the writing and add a little load (5 or 10 lb, 2.5% or a few seconds a week).
 */
function exerciseLine3(lift, opts) {
  const pl = planner(opts.plan);
  pl.plan = opts.plan;
  const { keep, kpick, kchance } = pl;
  const week = opts.week || 1;
  let written = kpick('written', lift.written);
  if (MIX >= 4) {
    const kind = kpick('nameKind', ['plain', 'plain', 'plain', 'typo', 'slang', 'export']);
    const alt = { typo: TYPOS, slang: SLANG, export: EXPORT }[kind]?.[lift.app];
    if (alt) { tag({ typo: 'typo in the name', slang: 'gym slang name', export: 'app-export name' }[kind]); written = kpick('alt', alt); }
  }
  const pk = !!opts.pageKg;
  let kgPage = false;
  if (kchance('oddCase', 0.06)) { tag('name in odd case'); written = kchance('upper', 0.5) ? written.toUpperCase() : written.toLowerCase(); }
  const e = { name: lift.app, sets: keep('sets', () => between(2, 6)), reps: keep('reps', () => repsFor(lift.kind, lift.app)), weight: '' };
  let words;
  let before = '';
  const bump = (lo) => (lo >= 200 ? 10 : 5) * (week - 1);
  if (lift.kind === 'hold') {
    const [lo, hi] = HOLDS[lift.app];
    const secs = Math.min(hi + 30, keep('secs', () => Math.round((lo + (hi - lo) * rnd()) / 5) * 5) + 5 * (week - 1));
    e.sets = keep('hsets', () => between(2, 4));
    e.reps = '';
    e.hold = secs;
    const forms = [`${secs}s`, `${secs} sec`, `${secs} seconds`, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`];
    const f = kpick('hform', [0, 1, 2, 3, 4]);
    words = `${e.sets} x ${f === 4 ? (secs < 60 ? `:${secs}` : forms[0]) : forms[f]}`;
    if (lift.app === 'Planks (Forearm/High)' && kchance('weighted', 0.2) && !pk) {
      tag('weighted hold');
      e.weight = keep('pw', () => pick([25, 45]));
      e.unit = 'lbs';
      words += kpick('pwf', [0, 1]) ? ` with ${e.weight} lbs` : ` @ ${e.weight} lb`;
    }
  } else if (lift.kind === 'carry') {
    const unit = kpick('cunit', ['ft', 'm', 'yd']);
    const dist = keep('dist', () => (unit === 'ft' ? pick([40, 50, 60, 80, 100, 150]) : unit === 'm' ? pick([15, 20, 25, 30, 40, 50]) : pick([20, 25, 30, 40, 50])));
    e.sets = keep('csets', () => between(2, 5));
    e.reps = `${dist} ${unit}`;
    const range = lift.app === 'Sled Push' ? [90, 450] : lift.app === 'Yoke Carry' ? [300, 700] : [100, 250];
    e.weight = keep('cw', () => Math.round((range[0] + (range[1] - range[0]) * 0.7 * rnd()) / 10) * 10) + 10 * (week - 1);
    if (pk) { e.weight = toKg(e.weight); e.unit = 'kg'; }
    const per = lift.app === 'Farmer’s Walk (Standard)' ? kpick('per', ['', ' per hand', '/hand', ' each hand', ' each']) : '';
    if (per) tag('per hand');
    const uw = kpick('uw', [0, 1]) ? unit : { ft: 'feet', m: 'meters', yd: 'yards' }[unit];
    words = `${e.sets} x ${dist} ${uw} @ ${e.weight}${per}`;
  } else if (lift.kind === 'gripper') {
    const level = kpick('level', ['#1', '#1.5', '#2', '#2.5', '#3']);
    e.weight = level;
    e.reps = keep('greps', () => (['#2.5', '#3'].includes(level) ? pick([1, 2, 3]) : pick([3, 5, 8, 10])));
    words = `${level} ${setsReps3(e.sets, e.reps, pl)}`;
  } else if (lift.kind === 'bodyweight') {
    e.reps = keep('breps', () => pick([5, 6, 8, 10, 12, 15]));
    const style = kpick('bstyle', ['plain', 'plain', 'amrap', 'bw', 'added']);
    if (style === 'amrap') {
      e.reps = 'AMRAP';
      words = [`${e.sets}xAMRAP`, `${e.sets} x AMRAP`, `${e.sets} x max`, `${e.sets} sets to failure`, `${e.sets} x max reps`][kpick('af', [0, 1, 2, 3, 4])];
    } else if (style === 'added' && ['Pull-Ups (Standard)', 'Chin-Ups', 'Dips (Parallel Bars)'].includes(lift.app)) {
      e.reps = keep('areps', () => pick([3, 5, 6, 8]));
      words = setsReps3(e.sets, e.reps, pl);
      e.weight = keep('added', () => pick([10, 15, 25, 35, 45, 55, 70])) + 5 * (week - 1);
      if (pk) { e.weight = toKg(e.weight); e.unit = 'kg'; }
      const f = pk ? kpick('addfk', ['nounit', 'bw']) : kpick('addf', ['lb', 'nounit', 'bw']);
      if (f === 'lb') { e.unit = 'lbs'; words += [` +${e.weight} lb`, ` @ +${e.weight} lbs`, ` (+${e.weight} lb)`, ` w/ ${e.weight} lb`][kpick('addlb', [0, 1, 2, 3])]; }
      else if (f === 'bw') { tag('BW+25'); words += ` @ BW+${e.weight}`; } else words += ` +${e.weight}`;
    } else {
      words = setsReps3(e.sets, e.reps, pl);
      if (style === 'bw') { e.weight = 'Bodyweight'; words += [' BW', ' @ bodyweight', ' @ BW', ' (bodyweight)'][kpick('bwf', [0, 1, 2, 3])]; }
    }
  } else {
    const big = lift.kind === 'barbell' || lift.kind === 'strongman';
    const range = keep('range', () => (!big && chance(0.2) ? pick(['6-8', '8-10', '8-12', '10-12', '12-15']) : ''));
    const amrap = keep('amrap', () => MAIN.has(lift.app) && chance(0.06));
    if (range) e.reps = range;
    else if (amrap) e.reps = `${keep('amrapReps', () => pick([3, 5, 8]))}+`;
    if (big) e.sets = keep('bsets', () => (parseInt(e.reps, 10) <= 3 ? between(3, 6) : between(3, 5)));
    words = setsReps3(e.sets, e.reps, pl);
    const db = lift.kind === 'dumbbell';
    // percents only for the main lifts, the ones with a max people track
    // with "All weights in kg" on the page, every weight is a bare number in kilos
    const how = pk ? kpick('howk', big ? ['none', 'at', 'at', ...(MAIN.has(lift.app) ? ['percent'] : ['at']), 'rpe', 'first', 'bracket', 'before']
      : ['none', 'at', 'none', 'bracket', 'before', ...(db ? ['db'] : [])])
      : kpick('how', big ? ['none', 'at', 'at', 'unit', 'kg', ...(MAIN.has(lift.app) ? ['percent', 'percent'] : ['at']), 'rpe', 'first', 'bracket', 'before']
        : ['none', 'at', 'unit', 'kg', 'none', 'bracket', 'before', ...(db ? ['db', 'db'] : [])]);
    const base = keep('load', () => realLoad(lift.app, e.reps));
    const load = pk ? toKg(base) + 2.5 * (week - 1) : base + bump(base);
    kgPage = pk && ['at', 'first', 'bracket', 'before', 'db'].includes(how);
    const f = (key, list) => list[kpick(key, list.map((_, k) => k))];
    if (how === 'at') {
      e.weight = load;
      // " - 15" after "6x12" would read as 12 to 15 reps, so a light weight never follows a dash
      // "@8" or "@7.5" right after the sets is an RPE, so a weight that small keeps a space after the @
      words += f('atf', [` @ ${load}`, load >= 6 && load <= 10 ? ` @ ${load}` : ` @${load}`, ` at ${load}`, load >= 45 ? ` - ${load}` : ` @ ${load}`, ` w/ ${load}`, ` with ${load}`]);
    } else if (how === 'unit') {
      e.weight = load;
      e.unit = 'lbs';
      const t = f('unitf', [` @ ${load} lbs`, ` @ ${load}lb`, ` ${load} lbs`, ` @ ${load}#`, ` at ${load} pounds`, ` @ ${load} lbs.`, ` ${load}lbs`, ` @ ${load} LBS`]);
      if (/lbs\.$/.test(t)) tag('lbs.');
      words += t;
    } else if (how === 'kg') {
      e.weight = toKg(base) + 2.5 * (week - 1);
      e.unit = 'kg';
      const t = f('kgf', [` @ ${e.weight}kg`, ` @ ${e.weight} kg`, ` ${e.weight} kgs`, ` @ ${e.weight} kilos`, ` @ ${e.weight} kg.`, ` ${e.weight}KG`]);
      if (/kg\.$/.test(t)) tag('kg.');
      words += t;
    } else if (how === 'percent') {
      e.weight = `${Math.min(95, keep('pct', () => realPercent(e.reps)) + 2.5 * (week - 1))}%`;
      words += f('pctf', [` @ ${e.weight}`, ` at ${e.weight}`, ` @ ${e.weight} 1RM`, ` @ ${e.weight} of max`, ` (${e.weight})`]);
    } else if (how === 'rpe') {
      words += f('rpef', [' @ RPE 8', ' RPE 7', ' @8', ' @ RPE 8.5', ' RIR 2', ' @ RPE 9']);
    } else if (how === 'first' && typeof e.reps === 'number') {
      e.weight = load;
      words = f('firstf', [`${load}x${e.reps}x${e.sets}`, `${load} x ${e.reps} x ${e.sets}`]);
    } else if (how === 'bracket') {
      tag('weight in brackets');
      e.weight = load;
      if (!pk && kchance('bunit', 0.5)) { e.unit = 'lbs'; words += ` (${load} lbs)`; } else words += ` (${load})`;
    } else if (how === 'before') {
      tag('weight before the sets');
      e.weight = load;
      if (!pk && kchance('beforeUnit', 0.5)) { e.unit = 'lbs'; before = f('bf', [`${load} lbs `, `@ ${load} lbs - `]); } else before = `@ ${load} - `;
    } else if (how === 'db') {
      tag('dumbbells per hand');
      e.weight = load;
      let t = f('dbf', [` @ ${load}s`, ` w/ ${load}s`, ` @ ${load} lb DBs`, ` @ ${load} each hand`, ` @ ${load} per hand`]);
      if (pk && /lb DBs/.test(t)) t = ` @ ${load} each hand`;
      if (/lb DBs/.test(t)) e.unit = 'lbs';
      words += t;
    }
  }
  // on an "All weights in kg" page, a weight is in kilos (and with no weight, there's no unit)
  if (kgPage && e.weight !== '') e.unit = 'kg';
  if (opts.rest && kchance('hasRest', 0.3) && lift.kind !== 'gripper') {
    // long rests for heavy barbell work, short ones for the rest
    const r = kpick('rest', MAIN.has(lift.app) || lift.kind === 'carry' ? [120, 180, 180, 240, 300] : lift.kind === 'barbell' ? [90, 120, 180] : [45, 60, 60, 90]);
    e.rest = r;
    const mmss = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
    const choices = r >= 180 ? [`${r / 60} min`, `${r / 60} minutes`, mmss] : r === 120 ? ['2 min', '120s', '2:00', '2 minutes'] : r === 90 ? ['90s', '90 sec', '1:30', '1.5 min'] : [`${r}s`, `${r} sec`, `${r} seconds`, mmss];
    const t = choices[kpick('restf', [0, 1, 2, 3]) % choices.length];
    if (/:/.test(t) || /1\.5/.test(t)) tag('rest as 1:30');
    words += [`, rest ${t}`, ` (rest ${t})`, ` rest ${t}`, ` rest: ${t}`, ` - rest ${t}`][kpick('restw', [0, 1, 2, 3, 4])];
  }
  if (kchance('trail', 0.08) && !opts.inline) { tag('trailing'); words += ['.', '!', ' 🔥', ' 💪', ' -- go deep', ' // smooth reps'][kpick('trailf', [0, 1, 2, 3, 4, 5])]; }
  let sep = [' ', ' ', ' ', ': ', ' - ', ' — '][kpick('sep', [0, 1, 2, 3, 4, 5])];
  if (kchance('oddSep', 0.05) && !opts.inline) { tag('odd separator'); sep = ['\t', ' : ', ' = ', ' :: ', '  '][kpick('oddSepf', [0, 1, 2, 3, 4])]; }
  return { text: `${written}${sep}${before}${words}`, answer: answer(e), e };
}

// ---------------------------------------------------------------------------------------------------------
// A whole program
// ---------------------------------------------------------------------------------------------------------
function makeProgram() {
  const nWeeks = MIX >= 3 ? pick([1, 1, 2, 3, 4, 5, 6]) : pick([1, 1, 1, 2, 3, 4]);
  const nDays = MIX >= 3 ? pick([1, 2, 3, 3, 4, 5]) : pick([1, 2, 2, 3, 3, 4]);
  const hasTitle = chance(0.75);
  const title = hasTitle ? pick(TITLES) : '';
  const weekStyle = pick(['Week N', 'WEEK N', 'Week N:', '## Week N', '=== WEEK N ===', 'Wk N', 'Week N of T']);
  let dayStyle = pick(['Day N', 'DAY N', 'Day N:', 'Day N - F', 'Day N (F)', 'weekday', 'Workout L', 'Session N', '### Day N', 'F N']);
  if (MIX >= 4 && nDays >= 2 && nDays <= 3 && chance(0.12)) { tag('push/pull/leg days'); dayStyle = 'PPL'; }
  // mix 4, for the whole page: "All weights in kg", and each day on one line
  const pageKg = MIX >= 4 && chance(0.08);
  if (pageKg) tag('kilos for the page');
  let prefix = pick(['', '', '', '- ', '• ', '* ', 'num', 'paren', 'letter', 'box']);
  if (MIX >= 3 && chance(0.15)) { tag('odd bullets'); prefix = pick(['→ ', '▪ ', '» ', '– ', '> ', '◦ ', 'num-dash', 'num-bracket', 'ex']); }
  const weirdDay = MIX >= 3 && chance(0.15) ? pick(['[X]', '~ X ~', '*** X ***', '💪 X', 'X >>>', '-- X --', '__X__', '<< X >>']) : '';
  const weirdWeek = MIX >= 3 && chance(0.15) ? pick(['[X]', '*** X ***', '>> X', '~~ X ~~', '📅 X']) : '';
  if (weirdDay) tag('decorated day headings');
  if (weirdWeek) tag('decorated week headings');
  const blank = chance(0.6);
  const rest = chance(0.5);
  const weekdays = [...WEEKDAYS].sort(() => rnd() - 0.5).slice(0, nDays).sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
  const focus = [...FOCUS].sort(() => rnd() - 0.5);
  const dayNames = [];
  for (let d = 1; d <= nDays; d++) {
    const f = focus[d - 1];
    const heading = ({
      'Day N': `Day ${d}`, 'DAY N': `DAY ${d}`, 'Day N:': `Day ${d}:`, 'Day N - F': `Day ${d} - ${f}`, 'Day N (F)': `Day ${d} (${f})`,
      weekday: weekdays[d - 1], 'Workout L': `Workout ${'ABCDE'[d - 1]}`, 'Session N': `Session ${d}`, '### Day N': `### Day ${d}`, 'F N': `${['Upper', 'Lower'][(d - 1) % 2]} ${Math.ceil(d / 2)}`,
      PPL: ['Push Day', 'Pull Day', 'Leg Day'][d - 1],
    })[dayStyle];
    const name = heading.replace(/^#+\s*/, '').replace(/:$/, '');
    // "[Day 1]", "*** Day 1 ***", "💪 Day 1": the day is still "Day 1"
    const plainDay = ['Day N', 'DAY N', 'weekday', 'Session N', 'Workout L'].includes(dayStyle);
    // what the day trains, when its heading says: "Day 2 - Pull", "Upper 1"
    const dayFocus = ['Day N - F', 'Day N (F)'].includes(dayStyle) ? f : dayStyle === 'F N' ? ['Upper', 'Lower'][(d - 1) % 2] : dayStyle === 'PPL' ? ['Push', 'Pull', 'Legs'][d - 1] : '';
    dayNames.push({ heading: weirdDay && plainDay ? weirdDay.replace('X', name) : heading, name, focus: dayFocus });
  }
  // each day's lifts, the same lifts every week with new numbers
  const dayLifts = dayNames.map((dn) => {
    const n = MIX >= 3 ? between(3, 8) : between(2, 6);
    const used = new Set();
    const out = [];
    const pool = MIX >= 3 ? LIFTS.filter((l) => fits(l, dn.focus)) : LIFTS;
    while (out.length < Math.min(n, pool.length)) {
      const lift = pick(pool);
      if (used.has(lift.app)) continue;
      used.add(lift.app);
      out.push(lift);
    }
    return out;
  });

  // A program with one day either heads it every week or never. One day under no title: "Upper 1" on the first
  // line would be the workout's name, so it gets no heading.
  const oneDayHeading = chance(0.4) && (title || nWeeks > 1 || dayStyle !== 'F N');
  const text = [];
  const expect = [];
  const lineTags = [];
  const plans = {};
  const indent = MIX >= 2 && chance(0.1) ? pick(['  ', '    ', '\t']) : '';
  // supersets: the same lifts every week of a day, with their own rounds
  const superset = [];
  if (MIX >= 2) {
    const plan = dayNames.map((_, d) => {
      if (!chance(0.25)) return null;
      const taken = new Set(dayLifts[d].map((l) => l.app));
      const pool = LIFTS.filter((l) => ['bodyweight', 'dumbbell', 'machine', 'arm'].includes(l.kind) && !taken.has(l.app) && (MIX < 3 || fits(l, dayNames[d].focus)));
      const lifts = [...pool].sort(() => rnd() - 0.5).slice(0, between(2, 3));
      return { lifts, headerKind: pick(['superset', 'supersetx', 'circuit', 'rounds', 'giant']) };
    });
    for (let w = 1; w <= nWeeks; w++) {
      superset.push(plan.map((pl) => {
        if (!pl) return null;
        const r = between(2, 4);
        const header = ({ superset: `Superset (${r} rounds):`, supersetx: `Superset x ${r}:`, circuit: `Circuit x ${r}:`, rounds: `${r} rounds:`, giant: `Giant set x ${r}:` })[pl.headerKind];
        const lines = pl.lifts.map((lift) => {
          const reps = MIX >= 3 && lift.kind === 'bodyweight' ? pick([5, 6, 8, 10, 12]) : pick([8, 10, 12, 15, 20]);
          const written = pick(lift.written);
          let weight = lift.kind === 'bodyweight' || chance(0.6) ? '' : MIX >= 3 ? realLoad(lift.app, reps) : pick([20, 25, 30, 40]);
          if (pageKg && weight !== '') weight = toKg(weight);
          const textLine = pick([`${written} x ${reps}`, `${reps} ${written}`, `${written} x ${reps}`]) + (weight ? ` @ ${weight}` : '');
          return { text: textLine, answer: answer({ name: lift.app, sets: r, reps, weight, unit: pageKg && weight !== '' ? 'kg' : '' }) };
        });
        return { header, lines };
      }));
    }
  }
  // mix 4, for each day: a rest line for the whole day ("Rest 90 seconds between sets."), a coach's sentence that is
  // an exercise ("Finish with 3 sets of 12 hammer curls."), or the whole day on one line ("Day 1: Squat 5x5; Bench 3x8")
  const oneLine = MIX >= 4 && ['Day N', 'DAY N', 'Day N:', 'weekday', 'Session N'].includes(dayStyle) && chance(0.1);
  if (oneLine) tag('whole day on one line');
  const dayRest = dayNames.map((_, d) => {
    if (MIX < 4 || oneLine || superset.some((wk) => wk[d]) || !chance(0.12)) return null;
    tag('rest for the day');
    const r = pick([60, 90, 90, 120, 180]);
    const t = r === 60 ? pick(['60 seconds', '60s', '1 min']) : r === 90 ? pick(['90 seconds', '90s', '1:30']) : r === 120 ? pick(['2 minutes', '2 min']) : pick(['3 minutes', '3 min']);
    return { rest: r, line: pick([`Rest ${t} between sets.`, `Rest ${t} between sets`, `Rest: ${t} between sets`, `(rest ${t} between all sets)`]) };
  });
  const sentence = dayNames.map((dn, d) => {
    if (MIX < 4 || oneLine || !chance(0.12)) return null;
    const taken = new Set(dayLifts[d].map((l) => l.app));
    const pool = LIFTS.filter((l) => SENTENCE[l.app] && !taken.has(l.app) && fits(l, dn.focus));
    if (!pool.length) return null;
    tag('coach sentence lift');
    const lift = pick(pool);
    return { lift, lead: pick(['Finish with', 'Then do', 'End the day with', 'Finish the day with']), sets: between(2, 4),
      reps: lift.kind === 'bodyweight' ? pick([8, 10, 12, 15]) : pick([10, 12, 15]) };
  });
  if (title) { text.push(pick([title, title, `${title}`, `# ${title}`])); if (blank) text.push(''); }
  if (pageKg) { text.push(pick(['All weights in kg', '(all weights in kg)', 'Weights are in kg.', 'All weights are in kilos.'])); if (blank) text.push(''); }
  for (let w = 1; w <= nWeeks; w++) {
    if (nWeeks > 1 || chance(0.3)) {
      const wh = ({ 'Week N': `Week ${w}`, 'WEEK N': `WEEK ${w}`, 'Week N:': `Week ${w}:`, '## Week N': `## Week ${w}`, '=== WEEK N ===': `=== WEEK ${w} ===`,
        'Wk N': `Wk ${w}`, 'Week N of T': `Week ${w} of ${nWeeks}` })[weekStyle];
      text.push(weirdWeek && ['Week N', 'WEEK N'].includes(weekStyle) ? weirdWeek.replace('X', wh) : wh);
    }
    for (let d = 0; d < nDays; d++) {
      if (oneLine) {
        // "Day 1: Squat 5x5 @ 225; Bench 3x8 @ 185; Pull-ups 3x10"
        const dayName = dayNames[d].name;
        const parts = dayLifts[d].map((lift, k) => {
          const plan = (plans[`${d}|${k}`] ||= {});
          LINE_TAGS = new Set(['whole day on one line']);
          const { text: line, answer: a } = exerciseLine3(lift, { rest, plan, week: w, pageKg, inline: true });
          lineTags[expect.length] = [...LINE_TAGS];
          LINE_TAGS = null;
          expect.push(`W${w} | ${dayName} | ${a}`);
          return line;
        });
        text.push(`${dayName}: ${parts.join('; ')}`);
        if (blank) text.push('');
        continue;
      }
      if (nDays > 1 || oneDayHeading) text.push(dayNames[d].heading);
      const dayName = nDays > 1 || oneDayHeading ? dayNames[d].name : 'Day 1';
      if (dayRest[d]) text.push(dayRest[d].line);
      if (MIX >= 2 && chance(0.2)) text.push(pick(WARMUPS));
      dayLifts[d].forEach((lift, k) => {
        const plan = (plans[`${d}|${k}`] ||= {});
        LINE_TAGS = new Set();
        let { text: line, answer: a, e } = MIX >= 3 ? exerciseLine3(lift, { rest, plan, week: w, pageKg }) : exerciseLine(lift, { rest });
        // a line without its own rest takes the day's rest
        if (dayRest[d] && e.rest == null) { tag('rest for the day'); LINE_TAGS.add('rest for the day'); e.rest = dayRest[d].rest; a = answer(e); }
        lineTags[expect.length] = [...LINE_TAGS];
        LINE_TAGS = null;
        if (MIX >= 2 && chance(0.1)) line += MIX >= 3 && !['barbell', 'strongman', 'carry'].includes(lift.kind) ? pick(TAILS.filter((t) => !/belt|straps/.test(t))) : pick(TAILS);
        const lead = ({ num: `${k + 1}. `, paren: `${k + 1}) `, letter: `${'ABCDEFGH'[k]}. `, box: '[ ] ', 'num-dash': `${k + 1} - `,
          'num-bracket': `(${k + 1}) `, ex: `Ex ${k + 1}: ` })[prefix] ?? prefix;
        text.push((MIX >= 2 && indent ? indent : '') + lead + line);
        expect.push(`W${w} | ${dayName} | ${a}`);
        if (MIX >= 2 && chance(0.1)) text.push(pick(NOTES));
      });
      const sn = sentence[d];
      if (sn) {
        const { reps } = sn;
        text.push(`${sn.lead} ${sn.sets} sets of ${reps} ${SENTENCE[sn.lift.app]}.`);
        lineTags[expect.length] = ['coach sentence lift'];
        expect.push(`W${w} | ${dayName} | ${answer({ name: sn.lift.app, sets: sn.sets, reps, weight: '', rest: dayRest[d]?.rest })}`);
      }
      // a superset or circuit at the end of the day: "Superset (3 rounds):" then "Barbell Curl x 12"
      const block = superset[w - 1]?.[d];
      if (block) {
        text.push('');
        text.push(block.header);
        for (const b of block.lines) { text.push(b.text); expect.push(`W${w} | ${dayName} | ${b.answer}`); }
        text.push('');
      }
      if (MIX >= 2 && chance(0.1)) text.push(pick(COOLDOWNS));
      if (blank) text.push('');
      if (MIX >= 2 && d < nDays - 1 && chance(0.15)) { text.push(dayStyle === 'weekday' ? `${WEEKDAYS[(WEEKDAYS.indexOf(dayNames[d].name) + 1) % 6]}: Rest` : 'Rest Day'); if (blank) text.push(''); }
    }
  }
  let weeksOut = nWeeks;
  if (MIX >= 2 && nWeeks === 1 && chance(0.1)) {
    const n = between(2, 4);
    text.push(pick([`Repeat for ${n} weeks.`, `Run this for ${n} weeks`, `Repeat this week for ${n} weeks.`]));
    const one = [...expect];
    for (let w = 2; w <= n; w++) for (const l of one) expect.push(l.replace(/^W1 /, `W${w} `));
    weeksOut = n;
  }
  let name = title || (weeksOut > 1 ? `${weeksOut}-Week Program` : 'Imported Program');
  let out = text.join('\n').trim();
  // the whole program typed in lowercase, or in capitals: names and days come back as typed
  const caseKind = MIX >= 2 ? pick(['', '', '', '', '', '', '', '', '', '', 'lower', 'upper']) : '';
  if (caseKind) {
    const f = caseKind === 'lower' ? (x) => x.toLowerCase() : (x) => x.toUpperCase();
    out = f(out);
    if (title) name = f(name);
    for (let i = 0; i < expect.length; i++) {
      const [wk, dn, ...restParts] = expect[i].split(' | ');
      expect[i] = [wk, dn === 'Day 1' && !(nDays > 1 || oneDayHeading || oneLine) ? dn : f(dn), ...restParts].join(' | ');
    }
  }
  if (MIX >= 3) {
    // spaces go before the line end, also a Windows one ("   \r\n", never "\r   \n", which no editor writes)
    const crlf = chance(0.08);
    if (chance(0.08)) { tag('spaces at line ends'); out = out.replace(/\n/g, '   \n'); }
    if (crlf) { tag('windows line ends'); out = out.replace(/\n/g, '\r\n'); }
    if (chance(0.06)) { tag('no-break spaces'); out = out.replace(/(\d) (x|sets|reps|@)/g, '$1\u00a0$2'); }
    if (chance(0.06)) { tag('double blank lines'); out = out.replace(/\n\n/g, '\n\n\n'); }
  }
  return { text: out, name, expect, lineTags };
}

/** Mix 4: a whole program written in Spanish, in kilos ("Sentadilla 4 series de 8 con 100 kilos"). */
function makeSpanish() {
  tag('spanish program');
  const nWeeks = pick([1, 1, 2, 3, 4]);
  const nDays = pick([1, 2, 3, 3, 4]);
  const title = chance(0.6) ? pick(['Rutina de fuerza', 'Plan de hipertrofia', 'Rutina full body', 'Fuerza basica']) : '';
  const dayWord = pick(['Día', 'Dia', 'DÍA']);
  const weekWord = pick(['Semana', 'SEMANA']);
  const blank = chance(0.6);
  const pool = LIFTS.filter((l) => SPANISH[l.app]);
  const dayLifts = Array.from({ length: nDays }, () => [...pool].sort(() => rnd() - 0.5).slice(0, between(3, 6)));
  const plans = {};
  const text = [];
  const expect = [];
  if (title) { text.push(title); if (blank) text.push(''); }
  for (let w = 1; w <= nWeeks; w++) {
    if (nWeeks > 1) text.push(`${weekWord} ${w}`);
    for (let d = 0; d < nDays; d++) {
      const dayName = `${dayWord} ${d + 1}`;
      if (nDays > 1 || nWeeks > 1) text.push(dayName);
      dayLifts[d].forEach((lift, k) => {
        const { keep, kpick } = planner((plans[`${d}|${k}`] ||= {}));
        const name = kpick('es', SPANISH[lift.app]);
        const e = { name: lift.app, sets: keep('sets', () => between(3, 5)), reps: '', weight: '' };
        let words;
        if (lift.kind === 'hold') {
          e.hold = keep('secs', () => pick([30, 40, 45, 60])) + 5 * (w - 1);
          words = kpick('hf', [`${e.sets} x ${e.hold} segundos`, `${e.sets} series de ${e.hold} seg`]).replace(/\d+ (segundos|seg)$/, `${e.hold} $1`);
        } else {
          e.reps = keep('reps', () => (lift.kind === 'bodyweight' ? pick([6, 8, 10, 12, 15]) : repsFor(lift.kind, lift.app)));
          const sr = kpick('sr', [0, 1, 2, 3]);
          words = [`${e.sets}x${e.reps}`, `${e.sets} x ${e.reps}`, `${e.sets} series de ${e.reps}`, `${e.sets} series de ${e.reps} repeticiones`][sr];
          if (lift.kind !== 'bodyweight') {
            e.weight = toKg(keep('load', () => realLoad(lift.app, e.reps))) + 2.5 * (w - 1);
            e.unit = 'kg';
            words += [` @ ${e.weight} kg`, ` con ${e.weight} kilos`, ` ${e.weight}kg`, ` con ${e.weight} kg`][kpick('wf', [0, 1, 2, 3])];
          }
        }
        if (keep('rest', () => chance(0.2))) {
          e.rest = keep('restv', () => pick(MAIN.has(lift.app) ? [120, 180, 180] : lift.kind === 'barbell' ? [90, 120] : [60, 90]));
          words += kpick('rf', [`, descanso ${e.rest} seg`, ` (descanso ${e.rest}s)`]).replace(/\d+(?= ?s)/, e.rest);
        }
        text.push(`${name}${kpick('sep', [' ', ': ', ' - '])}${words}`);
        expect.push(`W${w} | ${nDays > 1 || nWeeks > 1 ? dayName : 'Day 1'} | ${answer(e)}`);
      });
      if (blank) text.push('');
    }
  }
  return { text: text.join('\n').trim(), name: title || (nWeeks > 1 ? `${nWeeks}-Week Program` : 'Imported Program'), expect };
}

/** A table: CSV, tabs or markdown, with a unit in the weight header or not. */
function makeTable() {
  const kind = pick(['csv', 'tab', 'pipe']);
  const unitHead = pick(['', '', ' (lbs)', ' (kg)']);
  const unit = unitHead.includes('kg') ? 'kg' : unitHead.includes('lbs') ? 'lbs' : '';
  const withWeeks = MIX >= 2 && chance(0.4);
  const withDays = withWeeks || chance(0.5);
  const head = [...(withWeeks ? ['Week'] : []), ...(withDays ? ['Day'] : []), 'Exercise', 'Sets', 'Reps', `Weight${unitHead}`];
  const rows = [];
  const expect = [];
  const nDays = withDays ? between(2, 3) : 1;
  const nWeeks = withWeeks ? between(2, 3) : 1;
  for (let w = 1; w <= nWeeks; w++) for (let d = 1; d <= nDays; d++) {
    const used = new Set();
    for (let k = 0; k < between(2, 5); k++) {
      const lift = pick(LIFTS.filter((l) => ['barbell', 'dumbbell', 'machine', 'arm'].includes(l.kind)));
      if (used.has(lift.app)) continue;
      used.add(lift.app);
      const sets = between(2, 5);
      const reps = chance(0.2) ? pick(['8-10', '10-12']) : MIX >= 3 ? repsFor(lift.kind, lift.app) : pick([3, 5, 8, 10, 12]);
      let weight = chance(0.85) ? pick([45, 60, 95, 135, 185, 225]) : '';
      // mix 3: a real weight for the lift, in kilos when the column says kg
      if (MIX >= 3 && weight !== '') weight = unit === 'kg' ? toKg(realLoad(lift.app, reps)) : realLoad(lift.app, reps);
      rows.push([...(withWeeks ? [String(w)] : []), ...(withDays ? [withWeeks ? String(d) : `Day ${d}`] : []), pick(lift.written), String(sets), String(reps), String(weight)]);
      expect.push(`W${w} | Day ${withDays ? d : 1} | ${answer({ name: lift.app, sets, reps, weight, unit: weight === '' ? '' : unit })}`);
    }
  }
  const join = (cells) => (kind === 'csv' ? cells.join(',') : kind === 'tab' ? cells.join('\t') : `| ${cells.join(' | ')} |`);
  const lines = [join(head)];
  if (kind === 'pipe') lines.push(`|${head.map(() => '---').join('|')}|`);
  for (const r of rows) lines.push(join(r));
  const title = chance(0.4) ? pick(TITLES) : '';
  return { text: (title ? `${title}\n\n` : '') + lines.join('\n'), name: title || (nWeeks > 1 ? `${nWeeks}-Week Program` : 'Imported Program'), expect };
}

// ---------------------------------------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------------------------------------
function readLinesOf(program) {
  const out = [];
  for (const w of program.weeks || []) for (const d of w.days || []) for (const e of d.routine?.exercises || []) out.push(`W${w.weekNumber} | ${d.dayName} | ${answer({ ...e, hold: e.durationSeconds })}`);
  return out;
}

const saved = [];
const distinct = new Set();
let right = 0;
let linesRight = 0;
let linesAll = 0;
const wrong = [];
const featureSeen = new Map();
const featureWrong = new Map();
const lineSeen = new Map();
const lineRight = new Map();
for (let i = 0; i < COUNT; i++) {
  TAGS = new Set();
  const p = MIX >= 4 && chance(0.06) ? makeSpanish() : chance(0.12) ? makeTable() : makeProgram();
  const tags = [...TAGS];
  distinct.add(p.text);
  if (SAVE && saved.length < 25) saved.push(asBenchProgram(p, saved.length + 1));
  let got;
  try { got = importProgram(p.text, { exercises: appNames }); } catch (err) { got = { name: `CRASH ${err.message}`, weeks: [] }; }
  const lines = readLinesOf(got);
  let ok = got.name === p.name && lines.length === p.expect.length;
  const pool = [...lines];
  p.expect.forEach((want, k) => {
    const at = pool.indexOf(want);
    const hit = at >= 0;
    if (hit) { linesRight++; pool.splice(at, 1); } else ok = false;
    for (const t of p.lineTags?.[k] || []) {
      lineSeen.set(t, (lineSeen.get(t) || 0) + 1);
      if (hit) lineRight.set(t, (lineRight.get(t) || 0) + 1);
    }
  });
  if (ok && lines.join('\n') !== p.expect.join('\n')) ok = false;
  linesAll += Math.max(p.expect.length, lines.length);
  if (ok) right++;
  else wrong.push({ i, p, got, lines, tags });
  for (const t of tags) {
    featureSeen.set(t, (featureSeen.get(t) || 0) + 1);
    if (!ok) featureWrong.set(t, (featureWrong.get(t) || 0) + 1);
  }
}

/** One sweep program in the bench/programs.json shape: { id, kind, text, expect: { name, weeks: [{ week, days: [{ day, ex }] }] } } */
function asBenchProgram(p, n) {
  const weeks = [];
  for (const line of p.expect) {
    const [wk, dayName, ...ex] = line.split(' | ');
    const week = Number(wk.slice(1));
    let w = weeks.find((x) => x.week === week);
    if (!w) weeks.push((w = { week, days: [] }));
    let d = w.days.find((x) => x.day === dayName);
    if (!d) w.days.push((d = { day: dayName, ex: [] }));
    d.ex.push(ex.join(' | '));
  }
  return { id: `s${MIX}-${SEED}-${n}`, kind: `machine-made, ${MIX > 3 ? 'hard' : MIX > 2 ? 'weird' : MIX > 1 ? 'messy' : 'plain'} (seed ${SEED})`, text: p.text, expect: { name: p.name, weeks } };
}

const pct = (a, b) => (100 * a / b).toFixed(1);
console.log(`program sweep${MIX > 1 ? ` (mix ${MIX})` : ''} seed ${SEED}: ${right}/${COUNT} programs fully right (${pct(right, COUNT)}%), exercise lines right ${linesRight}/${linesAll} (${pct(linesRight, linesAll)}%), ${distinct.size} different programs`);
if (FEATURES) {
  console.log('\nkind of writing                   programs   fully right      lines   lines right');
  for (const [t, n] of [...featureSeen].sort((a, b) => a[0].localeCompare(b[0]))) {
    const ok = n - (featureWrong.get(t) || 0);
    const ln = lineSeen.get(t);
    const lr = lineRight.get(t) || 0;
    const lines = ln ? `${String(ln).padStart(9)}   ${String(lr).padStart(6)} (${pct(lr, ln)}%)` : '        -   (the whole program)';
    console.log(`  ${t.padEnd(32)} ${String(n).padStart(6)}   ${String(ok).padStart(6)} (${pct(ok, n).padStart(5)}%)  ${lines}`);
  }
}
for (const { i, p, got, lines, tags } of wrong.slice(0, SHOW)) {
  console.log(`\n--- #${i}${tags.length ? ` (${tags.join(', ')})` : ''}\n${p.text}\n`);
  if (got.name !== p.name) console.log(`  name: want "${p.name}" got "${got.name}"`);
  for (const l of p.expect) if (!lines.includes(l)) console.log(`  - ${l}`);
  for (const l of lines) if (!p.expect.includes(l)) console.log(`  + ${l}`);
}
if (SAVE) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(SAVE, JSON.stringify(saved, null, 1) + '\n');
}
if (STRICT && right !== COUNT) process.exit(1);
