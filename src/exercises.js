/**
 * The exercise dictionary: every lift the parser knows by name, with the
 * shorthand people actually type at the gym.
 *
 * kind tells the parser how to read the numbers that follow the name:
 *   reps     "3x5 225"         sets x reps at a weight (the default)
 *   gripper  "#1 x5"           a gripper close; the "weight" is a level like #1 or Trainer
 *   hang     "3x30"            a body-weight hold; the numbers are seconds, not reps
 *   hold     "2x45 30s"        a loaded hold (pinch, static hold); big numbers are weight
 *   carry    "3x50ft 200"      a walk or a drag; distance matters, big numbers are weight
 *
 * bodyweight marks lifts where a bare number is never a weight
 * ("pull ups 3x12" is 3 sets of 12, not 12 lb).
 */

export const EXERCISES = [
  // --- Squat, bench, deadlift and friends -------------------------------
  { name: 'Back Squat', category: 'barbell', aliases: ['squat', 'squats', 'sq', 'back squat', 'bb squat', 'barbell squat', 'low bar squat', 'high bar squat', 'lb squat', 'hb squat'] },
  { name: 'Front Squat', category: 'barbell', aliases: ['front squat', 'fsq', 'front squats'] },
  { name: 'Box Squat', category: 'barbell', aliases: ['box squat'] },
  { name: 'Safety Bar Squat', category: 'barbell', aliases: ['ssb squat', 'ssb', 'safety bar squat', 'safety squat bar'] },
  { name: 'Zercher Squat', category: 'strongman', aliases: ['zercher squat', 'zerchers'] },
  { name: 'Bench Press', category: 'barbell', aliases: ['bench', 'bench press', 'bp', 'flat bench', 'barbell bench', 'bb bench'] },
  { name: 'Incline Bench Press', category: 'barbell', aliases: ['incline bench', 'incline bench press', 'incline press', 'incline bb bench'] },
  { name: 'Close-Grip Bench Press', category: 'barbell', aliases: ['close grip bench', 'close grip bench press', 'cgbp', 'cg bench'] },
  { name: 'Dumbbell Bench Press', category: 'dumbbell', aliases: ['db bench', 'dumbbell bench', 'db bench press', 'dumbbell bench press', 'db press flat', 'db press', 'dumbbell press', 'db presses'] },
  { name: 'Incline Dumbbell Press', category: 'dumbbell', aliases: ['incline db', 'incline db press', 'incline dumbbell press', 'incline db bench'] },
  { name: 'Overhead Press', category: 'barbell', aliases: ['ohp', 'overhead press', 'press', 'strict press', 'military press', 'military', 'standing press', 'shoulder press', 'bb press'] },
  { name: 'Push Press', category: 'barbell', aliases: ['push press'] },
  { name: 'Dumbbell Shoulder Press', category: 'dumbbell', aliases: ['db shoulder press', 'db ohp', 'dumbbell shoulder press', 'seated db press'] },
  { name: 'Deadlift', category: 'barbell', aliases: ['deadlift', 'deadlifts', 'dl', 'dls', 'deads', 'conventional', 'conventional deadlift', 'conv dl', 'pull from floor'] },
  { name: 'Sumo Deadlift', category: 'barbell', aliases: ['sumo', 'sumo deadlift', 'sumo dl', 'sumos'] },
  { name: 'Romanian Deadlift', category: 'barbell', aliases: ['rdl', 'rdls', 'romanian deadlift', 'romanian dl', 'stiff leg deadlift', 'stiff leg', 'sldl', 'stiff legged deadlift'] },
  { name: 'Trap Bar Deadlift', category: 'barbell', aliases: ['trap bar', 'trap bar deadlift', 'trap bar dl', 'hex bar', 'hex bar deadlift', 'tbdl'] },
  { name: 'Deficit Deadlift', category: 'barbell', aliases: ['deficit deadlift', 'deficit dl', 'deficit deads', 'deficits'] },
  { name: 'Rack Pull', category: 'barbell', aliases: ['rack pull', 'rack pulls', 'block pull', 'block pulls'] },
  { name: 'Double Overhand Deadlift', category: 'grip', aliases: ['double overhand', 'double overhand deadlift', 'do deadlift', 'double overhand dl', 'dbl overhand'] },
  { name: 'Good Morning', category: 'barbell', aliases: ['good morning', 'good mornings', 'gm'] },
  { name: 'Hip Thrust', category: 'barbell', aliases: ['hip thrust', 'hip thrusts', 'barbell hip thrust'] },
  { name: 'Barbell Row', category: 'barbell', aliases: ['row', 'rows', 'barbell row', 'bb row', 'bent over row', 'bent row', 'pendlay row', 'pendlay'] },
  { name: 'Dumbbell Row', category: 'dumbbell', aliases: ['db row', 'dumbbell row', 'one arm row', 'single arm row', 'kroc row', 'kroc rows'] },
  { name: 'Seated Cable Row', category: 'machine', aliases: ['cable row', 'seated row', 'seated cable row'] },
  { name: 'Lat Pulldown', category: 'machine', aliases: ['lat pulldown', 'pulldown', 'pulldowns', 'lat pull down', 'lpd', 'lat pull'] },
  { name: 'Pull-Up', category: 'bodyweight', bodyweight: true, aliases: ['pull up', 'pull ups', 'pullup', 'pullups'] },
  { name: 'Chin-Up', category: 'bodyweight', bodyweight: true, aliases: ['chin up', 'chin ups', 'chinup', 'chinups', 'chins'] },
  { name: 'Towel Pull-Up', category: 'grip', bodyweight: true, aliases: ['towel pull up', 'towel pull ups', 'towel pullup', 'towel pullups'] },
  { name: 'Dip', category: 'bodyweight', bodyweight: true, aliases: ['dip', 'dips', 'parallel bar dip', 'ring dip'] },
  { name: 'Push-Up', category: 'bodyweight', bodyweight: true, aliases: ['push up', 'push ups', 'pushup', 'pushups'] },
  { name: 'Muscle-Up', category: 'bodyweight', bodyweight: true, aliases: ['muscle up', 'muscle ups', 'muscleup', 'muscleups'] },
  { name: 'Inverted Row', category: 'bodyweight', bodyweight: true, aliases: ['inverted row', 'inverted rows', 'body row', 'ring row', 'ring rows'] },
  { name: 'Hanging Leg Raise', category: 'bodyweight', bodyweight: true, aliases: ['hanging leg raise', 'hanging leg raises', 'hlr', 'leg raise', 'leg raises', 'toes to bar', 't2b', 'ttb'] },
  { name: 'Lunge', category: 'dumbbell', aliases: ['lunge', 'lunges', 'walking lunge', 'walking lunges', 'reverse lunge'] },
  { name: 'Bulgarian Split Squat', category: 'dumbbell', aliases: ['bulgarian split squat', 'bulgarian', 'bulgarians', 'bss', 'split squat', 'split squats', 'rfess'] },
  { name: 'Leg Press', category: 'machine', aliases: ['leg press'] },
  { name: 'Leg Curl', category: 'machine', aliases: ['leg curl', 'leg curls', 'hamstring curl', 'ham curl'] },
  { name: 'Leg Extension', category: 'machine', aliases: ['leg extension', 'leg extensions', 'leg ext', 'quad extension'] },
  { name: 'Calf Raise', category: 'machine', aliases: ['calf raise', 'calf raises', 'calves', 'calfs'] },
  { name: 'Barbell Curl', category: 'barbell', aliases: ['curl', 'curls', 'barbell curl', 'bb curl', 'ez curl', 'ez bar curl', 'bicep curl', 'biceps curl'] },
  { name: 'Dumbbell Curl', category: 'dumbbell', aliases: ['db curl', 'db curls', 'dumbbell curl', 'dumbbell curls'] },
  { name: 'Hammer Curl', category: 'dumbbell', aliases: ['hammer curl', 'hammer curls', 'hammers'] },
  { name: 'Reverse Curl', category: 'grip', aliases: ['reverse curl', 'reverse curls', 'reverse grip curl', 'rev curl'] },
  { name: 'Triceps Pushdown', category: 'machine', aliases: ['pushdown', 'pushdowns', 'tricep pushdown', 'triceps pushdown', 'rope pushdown', 'tri pushdown'] },
  { name: 'Skull Crusher', category: 'barbell', aliases: ['skull crusher', 'skull crushers', 'skullcrusher', 'skullcrushers', 'lying triceps extension'] },
  { name: 'Lateral Raise', category: 'dumbbell', aliases: ['lateral raise', 'lateral raises', 'lat raise', 'lat raises', 'side raise', 'side raises', 'laterals'] },
  { name: 'Face Pull', category: 'machine', aliases: ['face pull', 'face pulls'] },
  { name: 'Shrug', category: 'barbell', aliases: ['shrug', 'shrugs', 'bb shrug', 'barbell shrug', 'db shrug'] },
  { name: 'Power Clean', category: 'olympic', aliases: ['power clean', 'power cleans', 'clean', 'cleans'] },
  { name: 'Hang Clean', category: 'olympic', aliases: ['hang clean', 'hang cleans', 'hang power clean'] },
  { name: 'Clean and Jerk', category: 'olympic', aliases: ['clean and jerk', 'clean & jerk', 'c&j', 'cj'] },
  { name: 'Snatch', category: 'olympic', aliases: ['snatch', 'snatches', 'power snatch'] },
  { name: 'Kettlebell Swing', category: 'kettlebell', aliases: ['kb swing', 'kb swings', 'kettlebell swing', 'kettlebell swings', 'swings', 'swing', 'russian swing'] },
  { name: 'Turkish Get-Up', category: 'kettlebell', aliases: ['turkish get up', 'turkish getup', 'tgu', 'get up', 'getups', 'get ups'] },
  { name: 'Goblet Squat', category: 'kettlebell', aliases: ['goblet squat', 'goblet squats', 'goblets'] },
  { name: 'Plank', category: 'bodyweight', kind: 'hang', bodyweight: true, aliases: ['plank', 'planks', 'front plank', 'side plank'] },
  { name: 'L-Sit', category: 'bodyweight', kind: 'hang', bodyweight: true, aliases: ['l sit', 'l sits', 'lsit'] },
  { name: 'Wall Sit', category: 'bodyweight', kind: 'hang', bodyweight: true, aliases: ['wall sit', 'wall sits'] },
  { name: 'Ab Wheel', category: 'bodyweight', bodyweight: true, aliases: ['ab wheel', 'ab rollout', 'ab rollouts', 'rollouts', 'ab wheel rollout'] },

  // --- Grip ------------------------------------------------------------
  { name: 'Gripper', category: 'grip', kind: 'gripper', aliases: ['gripper', 'grippers', 'coc', 'cocs', 'captains of crush', 'hand gripper', 'crush gripper', 'gripper close', 'gripper closes'] },
  { name: 'Dead Hang', category: 'grip', kind: 'hang', bodyweight: true, aliases: ['dead hang', 'dead hangs', 'deadhang', 'deadhangs', 'hang', 'hangs', 'bar hang', 'bar hangs', 'passive hang'] },
  { name: 'One-Arm Hang', category: 'grip', kind: 'hang', bodyweight: true, aliases: ['one arm hang', 'one arm hangs', '1 arm hang', 'single arm hang', 'oah', 'one arm dead hang'] },
  { name: 'Towel Hang', category: 'grip', kind: 'hang', bodyweight: true, aliases: ['towel hang', 'towel hangs'] },
  { name: 'Hangboard', category: 'grip', kind: 'hang', bodyweight: true, aliases: ['hangboard', 'fingerboard', 'max hang', 'max hangs', 'repeaters', 'half crimp hang', 'half crimp hangs'] },
  { name: 'Fat Grip Curl', category: 'grip', aliases: ['fat grip curl', 'fat grip curls', 'fat gripz curl', 'fat gripz curls', 'thick bar curl', 'thick bar curls', 'axle curl', 'axle curls'] },
  { name: 'Plate Pinch', category: 'grip', kind: 'hold', pinch: true, aliases: ['plate pinch', 'plate pinches', 'pinch', 'pinches', '2 plate pinch', 'two plate pinch', 'pinch grip', 'plate pinch hold'] },
  { name: 'Pinch Block', category: 'grip', kind: 'hold', aliases: ['pinch block', 'pinch blocks', 'block pinch'] },
  { name: 'Hub Lift', category: 'grip', aliases: ['hub', 'hub lift', 'hub lifts', 'ironmind hub', 'loading pin hub'] },
  { name: 'Blob Lift', category: 'grip', aliases: ['blob', 'blob lift', 'blobs', 'blockweight', 'block weight', 'block lift', 'hex block'] },
  { name: 'Thick Bar Hold', category: 'grip', kind: 'hold', aliases: ['thick bar hold', 'fat bar hold', 'axle hold', 'fat grip hold', 'fat gripz hold'] },
  { name: 'Static Hold', category: 'grip', kind: 'hold', aliases: ['static hold', 'static holds', 'barbell hold', 'bar hold', 'deadlift hold', 'top hold', 'overload hold'] },
  { name: 'Farmer\'s Hold', category: 'grip', kind: 'hold', aliases: ['farmers hold', 'farmer hold', 'farmers handle hold', 'handle hold'] },
  { name: 'Wrist Roller', category: 'grip', aliases: ['wrist roller', 'wrist rollers', 'wrist roll'] },
  { name: 'Wrist Curl', category: 'grip', aliases: ['wrist curl', 'wrist curls', 'forearm curl', 'forearm curls'] },
  { name: 'Reverse Wrist Curl', category: 'grip', aliases: ['reverse wrist curl', 'reverse wrist curls', 'wrist extension', 'wrist extensions'] },
  { name: 'Rolling Thunder', category: 'grip', aliases: ['rolling thunder', 'thunder'] },
  { name: 'Axle Deadlift', category: 'strongman', aliases: ['axle deadlift', 'axle dl', 'axle deadlifts', 'axle pull', 'fat bar deadlift', 'thick bar deadlift', 'axle'] },
  { name: 'Sledgehammer Levering', category: 'grip', aliases: ['levering', 'lever', 'levers', 'sledgehammer levering', 'sledge levering', 'hammer levering', 'sledgehammer lever'] },
  { name: 'Nail Bending', category: 'grip', aliases: ['bend', 'bends', 'bending', 'nail bend', 'nail bending', 'nail bends', 'short steel', 'long bar bending'] },
  { name: 'Euro Pinch', category: 'grip', aliases: ['euro pinch', 'euro pinches'] },
  { name: 'Finger Extension', category: 'grip', aliases: ['finger extension', 'finger extensions', 'band extensions', 'rubber band extensions', 'finger ext'] },
  { name: 'Rice Bucket', category: 'grip', kind: 'hang', aliases: ['rice bucket'] },
  { name: 'Dumbbell Hold', category: 'grip', kind: 'hold', aliases: ['db hold', 'dumbbell hold', 'dumbbell holds', 'db holds'] },
  { name: 'Grip Machine', category: 'grip', aliases: ['grip machine', 'grip crush machine'] },

  // --- Strongman -------------------------------------------------------
  { name: 'Farmer\'s Walk', category: 'strongman', kind: 'carry', aliases: ['farmers', 'farmer', 'farmers walk', 'farmer walk', 'farmers carry', 'farmer carry', 'farmers walks', 'farmer walks', 'farmers handles', 'farmer handles'] },
  { name: 'Yoke', category: 'strongman', kind: 'carry', aliases: ['yoke', 'yoke walk', 'yoke carry', 'yoke run', 'yokes', 'yolk', 'yolk walk'] },
  { name: 'Frame Carry', category: 'strongman', kind: 'carry', aliases: ['frame', 'frame carry', 'frame walk'] },
  { name: 'Sandbag Carry', category: 'strongman', kind: 'carry', aliases: ['sandbag carry', 'sandbag walk', 'bag carry', 'bear hug carry', 'sandbag bear hug carry'] },
  { name: 'Sandbag to Shoulder', category: 'strongman', aliases: ['sandbag to shoulder', 'sandbag shouldering', 'bag to shoulder', 'sandbag shoulder', 'sandbag'] },
  { name: 'Sandbag Over Bar', category: 'strongman', aliases: ['sandbag over bar', 'bag over bar', 'sandbag toss'] },
  { name: 'Atlas Stone', category: 'strongman', aliases: ['atlas stone', 'atlas stones', 'stone', 'stones', 'stone load', 'stone loads', 'stones to platform', 'stone to platform', 'stone to shoulder', 'stones to shoulder'] },
  { name: 'Stone Over Bar', category: 'strongman', aliases: ['stone over bar', 'stones over bar', 'sob'] },
  { name: 'Log Press', category: 'strongman', aliases: ['log', 'log press', 'log clean and press', 'log c&p', 'log presses'] },
  { name: 'Axle Press', category: 'strongman', aliases: ['axle press', 'axle clean and press', 'axle c&p', 'axle presses', 'fat bar press'] },
  { name: 'Circus Dumbbell', category: 'strongman', aliases: ['circus dumbbell', 'circus db', 'circus dumbbells'] },
  { name: 'Viking Press', category: 'strongman', aliases: ['viking press', 'viking'] },
  { name: 'Keg Carry', category: 'strongman', kind: 'carry', aliases: ['keg carry', 'keg walk', 'keg run'] },
  { name: 'Keg Toss', category: 'strongman', aliases: ['keg toss', 'keg throw', 'keg over bar'] },
  { name: 'Husafell Carry', category: 'strongman', kind: 'carry', aliases: ['husafell', 'husafell carry', 'husafell stone', 'husafell stone carry'] },
  { name: 'Conan\'s Wheel', category: 'strongman', kind: 'carry', aliases: ['conans wheel', 'conan wheel', 'conans', 'conan'] },
  { name: 'Zercher Carry', category: 'strongman', kind: 'carry', aliases: ['zercher carry', 'zercher walk'] },
  { name: 'Suitcase Carry', category: 'strongman', kind: 'carry', aliases: ['suitcase carry', 'suitcase walk', 'one arm farmers', 'single arm farmers'] },
  { name: 'Sled Drag', category: 'strongman', kind: 'carry', aliases: ['sled drag', 'sled', 'sled pull', 'truck pull', 'harness pull'] },
  { name: 'Sled Push', category: 'strongman', kind: 'carry', aliases: ['sled push', 'sled pushes', 'prowler', 'prowler push', 'prowler pushes'] },
  { name: 'Tire Flip', category: 'strongman', aliases: ['tire flip', 'tire flips', 'tyre flip', 'tyre flips', 'tire'] },
  { name: 'Car Deadlift', category: 'strongman', aliases: ['car deadlift', 'car dl', 'car deadlifts'] },
  { name: 'Silver Dollar Deadlift', category: 'strongman', aliases: ['silver dollar', 'silver dollar deadlift', '18 inch deadlift', '18in deadlift'] },
  { name: 'Hand Over Hand Pull', category: 'strongman', kind: 'carry', aliases: ['hand over hand', 'arm over arm', 'rope pull', 'truck pull hand over hand'] },
];

/** Gripper ratings as people write them, mapped to one spelling. */
export const GRIPPER_LEVELS = ['Guide', 'Sport', 'Trainer', '#0.5', '#1', '#1.5', '#2', '#2.5', '#3', '#3.5', '#4'];

/** Normalise one word for matching: lower case, no apostrophes, simple plural trimmed. */
export function stem(word) {
  let w = word.toLowerCase().replace(/[’']/g, '');
  if (w.length >= 3 && w.endsWith('s') && !w.endsWith('ss') && !/\d/.test(w)) w = w.slice(0, -1);
  return w;
}

/** Split text into words the way the matcher sees them, keeping where each word sits. */
export function words(text) {
  const out = [];
  const re = /[A-Za-z0-9&]+(?:['’][A-Za-z]+)?/g;
  let m;
  while ((m = re.exec(text))) {
    out.push({ raw: m[0], key: stem(m[0]), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function aliasKeys(alias) {
  return words(alias).map((w) => w.key);
}

/**
 * Builds the lookup the parser uses. Pass extra exercises (same shape as
 * EXERCISES) to teach it your own lifts.
 */
export function buildIndex(extra = []) {
  const byFirst = new Map();
  const all = [...extra, ...EXERCISES];
  for (const ex of all) {
    const entry = { kind: 'reps', bodyweight: false, ...ex };
    for (const alias of [ex.name, ...ex.aliases]) {
      const keys = aliasKeys(alias);
      if (!keys.length) continue;
      const list = byFirst.get(keys[0]) || [];
      // An earlier (user-supplied) exercise wins over a built-in one with the same alias.
      if (!list.some((a) => a.keys.join(' ') === keys.join(' '))) list.push({ keys, alias, exercise: entry });
      byFirst.set(keys[0], list);
    }
  }
  for (const list of byFirst.values()) list.sort((a, b) => b.keys.length - a.keys.length);
  return { byFirst, exercises: all };
}

/**
 * Finds every exercise named in a run of text, longest name first
 * ("bench press" beats "press", "dead hang" beats "hang").
 */
export function findMentions(text, index) {
  const ws = words(text);
  const found = [];
  let i = 0;
  while (i < ws.length) {
    const list = index.byFirst.get(ws[i].key);
    let hit = null;
    if (list) {
      for (const cand of list) {
        if (i + cand.keys.length > ws.length) continue;
        let ok = true;
        for (let k = 0; k < cand.keys.length; k++) {
          if (ws[i + k].key !== cand.keys[k]) { ok = false; break; }
          // Words in a multi-word name must sit next to each other (spaces, hyphens or & only).
          if (k > 0 && !/^[\s\-&]*$/.test(text.slice(ws[i + k - 1].end, ws[i + k].start))) { ok = false; break; }
        }
        if (ok) { hit = cand; break; }
      }
    }
    if (hit) {
      const last = ws[i + hit.keys.length - 1];
      found.push({ exercise: hit.exercise, alias: hit.alias, start: ws[i].start, end: last.end, text: text.slice(ws[i].start, last.end) });
      i += hit.keys.length;
    } else {
      i++;
    }
  }
  return found;
}
