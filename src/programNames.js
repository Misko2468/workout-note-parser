/**
 * Exercise names for the program importer: turns the name a program page wrote ("RDL", "Incline DB Press",
 * "Chest Supported Row") into a name from the app's own exercise list, the way the AI prompt asks:
 *
 *   - match on the MOVEMENT, not the wording ("RDL" is the list's "Barbell Romanian Deadlift")
 *   - if nothing in the list is the same movement, keep the page's name as written. A name the app doesn't know
 *     is fine (the app asks the lifter about it); a confident wrong match is not.
 *
 * The order it tries things in, most certain first:
 *   1. the page's name is a name on the list, give or take spelling, word order, plurals and short forms
 *      ("Single Arm DB Row" is "One-Arm Dumbbell Row", "Lat Pulldown (wide grip)" is "Lat Pulldown (Wide Grip)")
 *   2. the note parser knows the whole name as one of its lifts ("OHP", "Bent Over Row") and that lift has a
 *      place on the list
 *   3. exactly one name on the list holds every word of it ("Pec Deck" -> "Pec Deck Fly")
 *   4. the note parser knows the lift and the other words don't change the movement ("Competition Squat")
 *   5. the name is a typo of a lift the parser knows ("Sqaut"): read, but marked not sure, with choices
 *   6. otherwise the page's name, as written
 */
import { buildIndex, findMentions, EXERCISES } from './exercises.js';
import { guessExercise, onlyCloseLift, closestLifts } from './fuzzy.js';

// Where each of the note parser's lifts lives in an app's list, best first. The first name the app has wins.
// null: nothing in the Aurochs list is that movement, so the page's own name is kept.
export const LIFT_NAMES = {
  'Back Squat': ['Barbell Back Squat', 'Back Squat'],
  'Front Squat': ['Barbell Front Squat', 'Front Squat'],
  'Box Squat': ['Box Squats', 'Box Squat'],
  'Zercher Squat': ['Zercher Squat'],
  'Bench Press': ['Barbell Bench Press (Flat)', 'Bench Press'],
  'Incline Bench Press': ['Barbell Bench Press (Incline)', 'Incline Bench Press'],
  'Close-Grip Bench Press': ['Barbell Close-Grip Bench Press', 'Close-Grip Bench Press'],
  'Dumbbell Bench Press': ['Dumbbell Bench Press (Flat)', 'Dumbbell Bench Press'],
  'Incline Dumbbell Press': ['Dumbbell Bench Press (Incline)', 'Incline Dumbbell Press'],
  'Overhead Press': ['Barbell Overhead Press', 'Overhead Press'],
  'Push Press': ['Push Press'],
  'Dumbbell Shoulder Press': ['Dumbbell Shoulder Press'],
  'Deadlift': ['Deadlift (Conventional)', 'Deadlift'],
  'Sumo Deadlift': ['Deadlift (Sumo)', 'Sumo Deadlift'],
  'Romanian Deadlift': ['Barbell Romanian Deadlift', 'Romanian Deadlift'],
  'Good Morning': ['Good Mornings (Lower Back)', 'Good Morning'],
  'Hip Thrust': ['Barbell Hip Thrust', 'Hip Thrust'],
  'Barbell Row': ['Barbell Row (Bent-over)', 'Barbell Row'],
  'Dumbbell Row': ['One-Arm Dumbbell Row', 'Dumbbell Row'],
  'Seated Cable Row': ['Seated Cable Row'],
  'Lat Pulldown': ['Lat Pulldown (Wide Grip)', 'Lat Pulldown'],
  'Pull-Up': ['Pull-Ups (Standard)', 'Pull-Up'],
  'Chin-Up': ['Chin-Ups', 'Chin-Up'],
  'Towel Pull-Up': ['Towel Pull-Ups (Grip + Back)', 'Towel Pull-Up'],
  'Dip': ['Dips (Parallel Bars)', 'Dip'],
  'Push-Up': ['Push-Ups (Standard)', 'Push-Up'],
  'Muscle-Up': ['Muscle-Ups', 'Muscle-Up'],
  'Inverted Row': ['Inverted Rows (Australian Pull-Ups)', 'Inverted Row'],
  'Hanging Leg Raise': ['Hanging Leg Raises', 'Hanging Leg Raise'],
  'Lunge': ['Dumbbell Lunges', 'Lunge'],
  'Bulgarian Split Squat': ['Dumbbell Bulgarian Split Squat', 'Bulgarian Split Squat'],
  'Leg Press': ['Leg Press (45 Degree)', 'Leg Press'],
  'Leg Curl': ['Seated Leg Curl Machine', 'Leg Curl'],
  'Leg Extension': ['Leg Extension Machine', 'Leg Extension'],
  'Calf Raise': ['Standing Calf Raise Machine', 'Calf Raise'],
  'Barbell Curl': ['Barbell Bicep Curl', 'Barbell Curl'],
  'Dumbbell Curl': ['Dumbbell Bicep Curl', 'Dumbbell Curl'],
  'Hammer Curl': ['Dumbbell Hammer Curl', 'Hammer Curl'],
  'Reverse Curl': ['Reverse Curls', 'Reverse Curl'],
  'Triceps Pushdown': ['Cable Triceps Pushdown (Bar)', 'Triceps Pushdown'],
  'Skull Crusher': ['EZ-Bar Skull Crushers', 'Skull Crusher'],
  'Lateral Raise': ['Dumbbell Lateral Raise', 'Lateral Raise'],
  'Face Pull': ['Face Pull (Cable/Machine)', 'Face Pull'],
  'Shrug': ['Barbell Shrugs', 'Shrug'],
  'Kettlebell Swing': ['Kettlebell Swing (Two-Hand)', 'Kettlebell Swing'],
  'Turkish Get-Up': ['Kettlebell Turkish Get-Up', 'Turkish Get-Up'],
  'Goblet Squat': ['Goblet Squat'],
  'Plank': ['Planks (Forearm/High)', 'Plank'],
  'L-Sit': ['L-Sit (Floor/Bars)', 'L-Sit'],
  'Wall Sit': ['Wall Sits', 'Wall Sit'],
  'Ab Wheel': ['Ab Wheel Rollouts (Bodyweight)', 'Ab Wheel'],
  'Gripper': ['Gripper'],
  'Dead Hang': ['Dead Hang'],
  'One-Arm Hang': ['One-Arm Dead Hangs', 'One-Arm Hang'],
  'Towel Hang': ['Towel Hangs', 'Towel Hang'],
  'Plate Pinch': ['Two-Hand Plate Pinch', 'Plate Pinch'],
  'Hub Lift': ['Hub', 'Hub Lift'],
  'Blob Lift': ['The "Blob" Lift', 'Blob Lift'],
  'Static Hold': ['Timed Deadlift Holds', 'Static Hold'],
  'Wrist Roller': ['Wrist Roller (Extension)', 'Wrist Roller'],
  'Wrist Curl': ['Wrist Curls (Barbell/Dumbbell)', 'Wrist Curl'],
  'Reverse Wrist Curl': ['Reverse Wrist Curls', 'Reverse Wrist Curl'],
  'Rolling Thunder': ['Rolling Thunder'],
  'Axle Deadlift': ['Axle Deadlift'],
  'Sledgehammer Levering': ['Sledgehammer Levering (Front)', 'Sledgehammer Levering'],
  'Finger Extension': ['Finger Extension (Band)', 'Finger Extension'],
  'Grip Machine': ['Machine Grip Crush', 'Grip Machine'],
  "Farmer's Walk": ['Farmer’s Walk (Standard)', "Farmer's Walk"],
  'Yoke': ['Yoke Carry', 'Yoke'],
  'Frame Carry': ['Frame Carry'],
  'Sandbag Carry': ['Sandbag Carries (Bear Hug)', 'Sandbag Carry'],
  'Sandbag to Shoulder': ['Sandbag to Shoulder'],
  'Atlas Stone': ['Atlas Stone Lift', 'Atlas Stone'],
  'Stone Over Bar': ['Atlas Stone Over Bar', 'Stone Over Bar'],
  'Log Press': ['Log Press'],
  'Axle Press': ['Axle Clean and Press', 'Axle Press'],
  'Circus Dumbbell': ['Circus Dumbbell Press', 'Circus Dumbbell'],
  'Viking Press': ['Viking Press'],
  'Keg Carry': ['Keg Carry'],
  'Keg Toss': ['Keg Toss'],
  'Husafell Carry': ['Husafell Stone Carry', 'Husafell Carry'],
  "Conan's Wheel": ['Conan’s Wheel', "Conan's Wheel"],
  'Suitcase Carry': ['Suitcase Carry'],
  'Sled Push': ['Sled Push'],
  'Tire Flip': ['Tyre Flip', 'Tire Flip'],
  'Car Deadlift': ['Car Deadlift'],
};

// A few ways of writing a lift that the parser files under a broader lift, but that the app has its own name for.
const WRITTEN_AS = [
  [/\bez[\s-]*(bar)?[\s-]*curls?\b/i, ['EZ-Bar Bicep Curl']],
  [/^(barbell\s+|bb\s+)?pendlay\s+rows?$/i, ['Pendlay Row']],
  [/^stiff[\s-]*leg(ged)?\s+(deadlifts?|dl)$|^sldl$/i, ['Stiff-Leg Deadlift (Barbell)']],
  [/^seated\s+(dumbbell|db)\s+(shoulder\s+)?press$/i, ['Dumbbell Shoulder Press']],
  [/^(paused?|pause)\s+squats?$/i, ['Pause Squat']],
  [/^log\s+(?:clean\s*(?:&|and|\+)\s*)?press(?:es)?$/i, ['Log Press']],
  [/^(?:bodyweight\s+|bw\s+)?(?:forward\s+|reverse\s+|alternating\s+)?lunges?$/i, ['Lunges (Forward/Reverse)']],
  [/^cable\s+(?:bicep\s+|biceps\s+)?curls?$/i, ['Cable Bicep Curl']],
  [/^air\s+squats?$/i, ['Bodyweight Squats']],
  [/^side\s+laterals?$/i, ['Dumbbell Lateral Raise']],
  [/^(?:cable\s+)?(?:triceps?\s+)?rope\s+(?:triceps?\s+)?push[\s-]*downs?$/i, ['Cable Triceps Pushdown (Rope)']],
];

// Words that only say the usual way of doing a lift, so they never pick a different exercise.
const USUAL_WAY = new Set(['standing', 'flat', 'conventional', 'competition', 'comp', 'regular', 'standard']);

// "Dumbbell Goblet Squat", "KB Swings": the kit word just repeats the kit the lift is done with.
const KIT = { dumbbell: 'dumbbell', kettlebell: 'kettlebell', barbell: 'barbell' };
function sameKit(word, lift) {
  const kit = KIT[word];
  if (!kit) return false;
  const ex = EXERCISES.find((e) => e.name === lift);
  if (!ex) return false;
  if (kit === 'barbell') return ex.category === 'barbell';
  return ex.category === 'dumbbell' || ex.category === 'kettlebell';
}

// Words that don't change the movement when they sit next to a lift the parser knows ("Competition Squat").
const SAME_MOVEMENT = new Set(['competition', 'comp', 'heavy', 'light', 'speed', 'barbell', 'standard', 'regular',
  'strict', 'conventional', 'flat', 'standing', 'weighted', 'main', 'lift', 'top', 'set', 'back', 'off', 'backoff',
  'work', 'working', 'volume', 'intensity', 'bodyweight', 'bw', 'max', 'technique', 'tempo', 'touch', 'go', 'and',
  'with', 'the', 'a', 'on', 'of', 'for', 'bar', 'negative', 'eccentric']);

// Short forms and spellings that mean the same word, so names compare as the same.
const SAME_WORD = { db: 'dumbbell', dbs: 'dumbbell', dumbell: 'dumbbell', bb: 'barbell', kb: 'kettlebell',
  single: 'one', '1': 'one', tricep: 'triceps', bicep: 'biceps', paused: 'pause', ohp: 'overhead press',
  rdl: 'romanian deadlift', rdls: 'romanian deadlift', bss: 'bulgarian split squat', pullup: 'pull up',
  pulldown: 'pulldown', chinup: 'chin up', pushup: 'push up', situp: 'sit up', tyre: 'tire', farmers: 'farmer', flyes: 'fly', flies: 'fly', flye: 'fly',
  'farmer’s': 'farmer', "farmer's": 'farmer', crusher: 'crusher', ext: 'extension', ups: 'up', raises: 'raise' };

function wordKey(w) {
  let k = w.toLowerCase().replace(/[’']/g, '');
  if (SAME_WORD[k]) return SAME_WORD[k];
  if (k.length >= 4 && k.endsWith('es') && /(ch|sh|ss|x)es$/.test(k)) k = k.slice(0, -2);
  else if (k.length >= 3 && k.endsWith('s') && !k.endsWith('ss')) k = k.slice(0, -1);
  return SAME_WORD[k] || k;
}

/** The words of a name as comparable keys: "Single Arm DB Rows" -> ["one", "arm", "dumbbell", "row"]. */
export function nameWords(name) {
  const out = [];
  for (const m of String(name).toLowerCase().replace(/&|\+/g, ' and ').matchAll(/[a-z0-9’']+/g)) {
    for (const part of wordKey(m[0]).split(' ')) if (part) out.push(part);
  }
  return out;
}

const bagKey = (ws) => [...ws].sort().join(' ');
const core = (name) => String(name).replace(/\s*\([^)]*\)\s*/g, ' ').trim();

/** Build once per list of app exercise names; reused for every line of a program. */
export function buildNameBook(appNames = null) {
  const list = Array.isArray(appNames) && appNames.length ? appNames : null;
  const book = { list, has: new Set(list || []), byBag: new Map(), byCore: new Map(), byCoreExact: new Map(), entries: [], index: buildIndex() };
  if (!list) return book;
  for (const name of list) {
    const ws = nameWords(name);
    const entry = { name, words: ws, set: new Set(ws) };
    book.entries.push(entry);
    const k = bagKey(ws);
    if (!book.byBag.has(k)) book.byBag.set(k, name);
    const c = bagKey(nameWords(core(name)));
    if (c !== k) book.byCore.set(c, [...(book.byCore.get(c) || []), name]);
    else if (!book.byCoreExact.has(k)) book.byCoreExact.set(k, name);
  }
  return book;
}

// When several names share the same core ("Dumbbell Fly (Flat)", "(Incline)", "(Decline)"), the plain one.
const PLAIN_KIND = /\((flat|standard|conventional|bent-over|two-hand|horizontal)\)/i;

// Kit that makes a different exercise: "Straight Arm Pulldown" is done on a cable, not the list's "Band Straight-Arm Pulldown".
const OTHER_KIT = new Set(['band', 'banded', 'kettlebell', 'smith', 'assisted', 'ring', 'landmine', 'trx', 'suspension', 'resistance']);

function appNameFor(lift, book) {
  const want = LIFT_NAMES[lift];
  if (!book.list) return lift;
  if (!want) return null;
  return want.find((n) => book.has.has(n)) || null;
}

function fromList(written, book) {
  if (!book.list) return null;
  const ws = nameWords(written);
  if (!ws.length) return null;
  const exact = book.byBag.get(bagKey(ws));
  if (exact) return exact;
  const byCore = book.byCore.get(bagKey(ws));
  if (byCore?.length === 1) return byCore[0];
  if (byCore?.length > 1) return byCore.find((n) => PLAIN_KIND.test(n)) || null;
  return null;
}

function holdsAll(written, book) {
  if (!book.list) return null;
  const ws = nameWords(written).filter((w) => !['the', 'a', 'of', 'with'].includes(w));
  if (!ws.length || (ws.length === 1 && ws[0].length < 6)) return null;
  const asked = new Set(ws);
  const all = book.entries.filter((e) => ws.every((w) => e.set.has(w)));
  const hits = all.filter((e) => !e.words.some((w) => OTHER_KIT.has(w) && !asked.has(w)));
  if (all.length === 1 && hits.length === 1) return hits[0].name;
  // "Floor Press": with no kit named, a barbell lift (the way "Bench Press" is the barbell one)
  const barbell = hits.filter((h) => { const extra = nameWords(core(h.name)).filter((w) => !asked.has(w)); return extra.length === 1 && extra[0] === 'barbell'; });
  if (barbell.length === 1 && hits.length === 1) return barbell[0].name;
  const plain = hits.filter((h) => PLAIN_KIND.test(h.name));
  if (hits.length > 1 && plain.length === 1 && hits.every((h) => core(h.name) === core(plain[0].name))) return plain[0].name;
  return null;
}

/** The parser's reading of a name on its own: which lift, and the words left over. */
function parserLift(written, book) {
  const found = findMentions(written, book.index);
  if (found.length !== 1) return null;
  const m = found[0];
  const left = (written.slice(0, m.start) + ' ' + written.slice(m.end)).trim();
  return { lift: m.exercise.name, left, leftWords: left ? nameWords(left) : [] };
}

/**
 * The app's name for an exercise as a program page wrote it.
 * @returns {{ name: string, known: boolean, sure: boolean, guessed?: boolean, choices?: string[] }}
 */
export function resolveName(written, book) {
  const clean = String(written).replace(/\s+/g, ' ').trim();
  if (!clean) return { name: '', known: false, sure: false };

  // Names the way workout apps export them, the kit in brackets: "Bench Press (Dumbbell)", "Lat Pulldown (Cable)".
  // The kit goes in front ("Dumbbell Bench Press"); for a machine or cable it can also be the lift's own kit.
  const kitted = clean.match(/^(.+?)\s*\((barbell|dumbbell|cable|machine|bodyweight|kettlebell)\)$/i);
  if (kitted && book.list) {
    const kit = kitted[2].toLowerCase();
    const front = resolveName(`${kit[0].toUpperCase()}${kit.slice(1)} ${kitted[1]}`, book);
    if (front.known && front.sure) return front;
    const p = parserLift(kitted[1], book);
    const cat = p && !p.left && EXERCISES.find((e) => e.name === p.lift)?.category;
    if (cat && cat === ({ cable: 'machine' }[kit] || kit)) {
      const n = appNameFor(p.lift, book);
      if (n) return { name: n, known: true, sure: true };
    }
  }

  const special = WRITTEN_AS.find(([re]) => re.test(clean));
  if (special && book.list) {
    const hit = special[1].find((n) => book.has.has(n));
    if (hit) return { name: hit, known: true, sure: true };
  }

  if (book.has.has(clean)) return { name: clean, known: true, sure: true };
  const lower = clean.toLowerCase();
  const typed = book.list?.find((n) => n.toLowerCase() === lower);
  if (typed) return { name: typed, known: true, sure: true };

  // The parser knows this exact lift ("Skull Crushers", "Bulgarian Split Squat", "Calf Raises"), or the lift
  // with only a word that's the usual way of doing it anyway ("Standing Calf Raise", "Competition Squat").
  // Its place in the app's list wins over a look-alike bodyweight version ("Skull Crushers (Bar/Floor)").
  // Every word the same as a name on the list, outside its brackets: "Side Plank" is "Side Planks".
  if (book.list) {
    const plain = book.byCoreExact.get(bagKey(nameWords(clean)));
    if (plain) return { name: plain, known: true, sure: true };
  }

  const p = parserLift(clean, book);
  if (p && (!p.left || p.leftWords.every((w) => USUAL_WAY.has(w) || sameKit(w, p.lift)))) {
    const n = appNameFor(p.lift, book);
    if (n) return { name: n, known: true, sure: true };
    if (!p.left) return { name: clean, known: false, sure: true };
  }

  const listed = fromList(clean, book);
  if (listed) return { name: listed, known: true, sure: true };

  const all = holdsAll(clean, book);
  if (all) return { name: all, known: true, sure: true };

  if (p && p.leftWords.every((w) => SAME_MOVEMENT.has(w) || nameWords(appNameFor(p.lift, book) || p.lift).includes(w))) {
    const n = appNameFor(p.lift, book);
    if (n) return { name: n, known: true, sure: true };
  }

  // A typo of a lift the parser knows: read it, but not sure, and offer the closest lifts. Also when one word of the
  // name is a lift's word and the other is a typo ("Bnech Press", "Bakc Squat", "Hamer Curls"): a real name like
  // "Spoto Press" or "Kroc Row" is no lift's typo, so it stays as written.
  if (clean.replace(/[^a-z]/gi, '').length >= 4) {
    const g = guessExercise(clean, book.index) || onlyCloseLift(clean, book.index);
    if (g) {
      const n = appNameFor(g.exercise.name, book);
      if (n) {
        const choices = [...new Set([g.exercise.name, ...closestLifts(clean, book.index, 4).map((x) => x.name)]
          .map((l) => appNameFor(l, book)).filter(Boolean))].slice(0, 3);
        return { name: n, known: true, sure: false, guessed: true, choices };
      }
    }
  }

  return { name: tidyName(clean), known: false, sure: true };
}

/** The page's own name, tidied the way a person would retype it: "trap bar deadlift" -> "Trap Bar Deadlift". */
export function tidyName(s) {
  const t = s.replace(/^[\s\-–—•*·:.,]+|[\s\-–—•*·:.,]+$/g, '').replace(/\s+/g, ' ');
  if (/[A-Z]/.test(t)) return t;
  return t.replace(/\b([a-z])/g, (c) => c.toUpperCase());
}
