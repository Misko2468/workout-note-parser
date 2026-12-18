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
const SAVE = args.includes('--save') ? args[args.indexOf('--save') + 1] : '';
const appNames = JSON.parse(readFileSync(new URL('aurochs-exercises.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------------------------------------------------
// Random choices, the same every run for the same seed
// ---------------------------------------------------------------------------------------------------------
let state = SEED * 7919 + 17;
const rnd = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (list) => list[Math.floor(rnd() * list.length)];
const chance = (p) => rnd() < p;
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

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
      words += pick([` @ ${e.weight}`, ` @${e.weight}`, ` at ${e.weight}`, ` - ${e.weight}`]);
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
// A whole program
// ---------------------------------------------------------------------------------------------------------
function makeProgram() {
  const nWeeks = pick([1, 1, 1, 2, 3, 4]);
  const nDays = pick([1, 2, 2, 3, 3, 4]);
  const hasTitle = chance(0.75);
  const title = hasTitle ? pick(TITLES) : '';
  const weekStyle = pick(['Week N', 'WEEK N', 'Week N:', '## Week N', '=== WEEK N ===', 'Wk N', 'Week N of T']);
  const dayStyle = pick(['Day N', 'DAY N', 'Day N:', 'Day N - F', 'Day N (F)', 'weekday', 'Workout L', 'Session N', '### Day N', 'F N']);
  const prefix = pick(['', '', '', '- ', '• ', '* ', 'num', 'paren', 'letter', 'box']);
  const blank = chance(0.6);
  const rest = chance(0.5);
  const weekdays = [...WEEKDAYS].sort(() => rnd() - 0.5).slice(0, nDays).sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
  const focus = [...FOCUS].sort(() => rnd() - 0.5);
  const dayNames = [];
  for (let d = 1; d <= nDays; d++) {
    const f = focus[d - 1];
    const heading = ({
      'Day N': `Day ${d}`, 'DAY N': `DAY ${d}`, 'Day N:': `Day ${d}:`, 'Day N - F': `Day ${d} - ${f}`, 'Day N (F)': `Day ${d} (${f})`,
      weekday: weekdays[d - 1], 'Workout L': `Workout ${'ABCD'[d - 1]}`, 'Session N': `Session ${d}`, '### Day N': `### Day ${d}`, 'F N': `${['Upper', 'Lower'][(d - 1) % 2]} ${Math.ceil(d / 2)}`,
    })[dayStyle];
    const name = heading.replace(/^#+\s*/, '').replace(/:$/, '');
    dayNames.push({ heading, name });
  }
  // each day's lifts, the same lifts every week with new numbers
  const dayLifts = dayNames.map(() => {
    const n = between(2, 6);
    const used = new Set();
    const out = [];
    while (out.length < n) {
      const lift = pick(LIFTS);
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
  const indent = MIX >= 2 && chance(0.1) ? pick(['  ', '    ', '\t']) : '';
  // supersets: the same lifts every week of a day, with their own rounds
  const superset = [];
  if (MIX >= 2) {
    const plan = dayNames.map((_, d) => {
      if (!chance(0.25)) return null;
      const taken = new Set(dayLifts[d].map((l) => l.app));
      const pool = LIFTS.filter((l) => ['bodyweight', 'dumbbell', 'machine', 'arm'].includes(l.kind) && !taken.has(l.app));
      const lifts = [...pool].sort(() => rnd() - 0.5).slice(0, between(2, 3));
      return { lifts, headerKind: pick(['superset', 'supersetx', 'circuit', 'rounds', 'giant']) };
    });
    for (let w = 1; w <= nWeeks; w++) {
      superset.push(plan.map((pl) => {
        if (!pl) return null;
        const r = between(2, 4);
        const header = ({ superset: `Superset (${r} rounds):`, supersetx: `Superset x ${r}:`, circuit: `Circuit x ${r}:`, rounds: `${r} rounds:`, giant: `Giant set x ${r}:` })[pl.headerKind];
        const lines = pl.lifts.map((lift) => {
          const reps = pick([8, 10, 12, 15, 20]);
          const written = pick(lift.written);
          const weight = lift.kind === 'bodyweight' || chance(0.6) ? '' : pick([20, 25, 30, 40]);
          const textLine = pick([`${written} x ${reps}`, `${reps} ${written}`, `${written} x ${reps}`]) + (weight ? ` @ ${weight}` : '');
          return { text: textLine, answer: answer({ name: lift.app, sets: r, reps, weight }) };
        });
        return { header, lines };
      }));
    }
  }
  if (title) { text.push(pick([title, title, `${title}`, `# ${title}`])); if (blank) text.push(''); }
  for (let w = 1; w <= nWeeks; w++) {
    if (nWeeks > 1 || chance(0.3)) {
      text.push(({ 'Week N': `Week ${w}`, 'WEEK N': `WEEK ${w}`, 'Week N:': `Week ${w}:`, '## Week N': `## Week ${w}`, '=== WEEK N ===': `=== WEEK ${w} ===`,
        'Wk N': `Wk ${w}`, 'Week N of T': `Week ${w} of ${nWeeks}` })[weekStyle]);
    }
    for (let d = 0; d < nDays; d++) {
      if (nDays > 1 || oneDayHeading) text.push(dayNames[d].heading);
      const dayName = nDays > 1 || oneDayHeading ? dayNames[d].name : 'Day 1';
      if (MIX >= 2 && chance(0.2)) text.push(pick(WARMUPS));
      dayLifts[d].forEach((lift, k) => {
        let { text: line, answer: a } = exerciseLine(lift, { rest });
        if (MIX >= 2 && chance(0.1)) line += pick(TAILS);
        const lead = ({ num: `${k + 1}. `, paren: `${k + 1}) `, letter: `${'ABCDEFG'[k]}. `, box: '[ ] ' })[prefix] ?? prefix;
        text.push((MIX >= 2 && indent ? indent : '') + lead + line);
        expect.push(`W${w} | ${dayName} | ${a}`);
        if (MIX >= 2 && chance(0.1)) text.push(pick(NOTES));
      });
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
      expect[i] = [wk, dn === 'Day 1' && !(nDays > 1 || oneDayHeading) ? dn : f(dn), ...restParts].join(' | ');
    }
  }
  return { text: out, name, expect };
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
      const reps = chance(0.2) ? pick(['8-10', '10-12']) : pick([3, 5, 8, 10, 12]);
      const weight = chance(0.85) ? pick([45, 60, 95, 135, 185, 225]) : '';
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
let right = 0;
let linesRight = 0;
let linesAll = 0;
const wrong = [];
for (let i = 0; i < COUNT; i++) {
  const p = chance(0.12) ? makeTable() : makeProgram();
  if (SAVE && saved.length < 25) saved.push(asBenchProgram(p, saved.length + 1));
  let got;
  try { got = importProgram(p.text, { exercises: appNames }); } catch (err) { got = { name: `CRASH ${err.message}`, weeks: [] }; }
  const lines = readLinesOf(got);
  let ok = got.name === p.name && lines.length === p.expect.length;
  const pool = [...lines];
  for (const want of p.expect) {
    const at = pool.indexOf(want);
    if (at >= 0) { linesRight++; pool.splice(at, 1); } else ok = false;
  }
  if (ok && lines.join('\n') !== p.expect.join('\n')) ok = false;
  linesAll += Math.max(p.expect.length, lines.length);
  if (ok) right++;
  else wrong.push({ i, p, got, lines });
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
  return { id: `s${MIX}-${SEED}-${n}`, kind: `machine-made, ${MIX > 1 ? 'messy' : 'plain'} (seed ${SEED})`, text: p.text, expect: { name: p.name, weeks } };
}

const pct = (a, b) => (100 * a / b).toFixed(1);
console.log(`program sweep${MIX > 1 ? ` (mix ${MIX})` : ''} seed ${SEED}: ${right}/${COUNT} programs fully right (${pct(right, COUNT)}%), exercise lines right ${linesRight}/${linesAll} (${pct(linesRight, linesAll)}%)`);
for (const { i, p, got, lines } of wrong.slice(0, SHOW)) {
  console.log(`\n--- #${i}\n${p.text}\n`);
  if (got.name !== p.name) console.log(`  name: want "${p.name}" got "${got.name}"`);
  for (const l of p.expect) if (!lines.includes(l)) console.log(`  - ${l}`);
  for (const l of lines) if (!p.expect.includes(l)) console.log(`  + ${l}`);
}
if (SAVE) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(SAVE, JSON.stringify(saved, null, 1) + '\n');
}
if (STRICT && right !== COUNT) process.exit(1);
