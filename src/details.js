/**
 * Reads the details of a workout that aren't sets: how it went out of five
 * stars, a title and date, chalk, pre-workout, food, gear, stopping early and
 * why, "don't count this", what hurt, and tags like travel or night shift.
 *
 * readDetails(text, hasExercise) returns { session, text }. The returned text
 * has the rating, pre-workout, food and title taken out, so "4/5 stars" or
 * "C4 before" or "ate 2 eggs" can't be read as a set. Everything else stays in
 * the text and ends up in the notes as written.
 */

const RATING_WORDS = /\b(?:stars?|session|rating|rated|rate|workout|overall|day|training|lift(?:ing)?)\b/i;

// A sentence-ish piece of text. Commas split clauses too, and so do "and", "but", "so".
const CLAUSE_SPLIT = /[,.;!?\n]+|\s+(?:and|but|so|then|plus|cause|because|bc|since)\s+|\s+[&+]\s+/gi;
const SENTENCE_SPLIT = /[.;!?\n]+/g;

function pieces(text, re) {
  const out = [];
  let start = 0;
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > start) out.push({ start, end: m.index, text: text.slice(start, m.index) });
    start = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (start < text.length) out.push({ start, end: text.length, text: text.slice(start) });
  return out;
}

const negated = (text, at) => /\b(?:no|not|without|w\/o|skipped|forgot|didn'?t\s+(?:use|take|have|need)|never)\s+(?:\w+\s+)?$/i.test(text.slice(Math.max(0, at - 24), at));

// ---- rating ----
function findRating(text, blank, hasExercise = () => false) {
  // Star glyphs: ★★★★☆ or four star emoji.
  let m = text.match(/[★⭐]{1,5}(?:\s*[☆✩]{0,4})/u);
  if (m) {
    blank(m.index, m.index + m[0].length);
    return [...m[0]].filter((c) => c === '★' || c === '⭐').length;
  }
  for (const piece of pieces(text, SENTENCE_SPLIT)) {
    const t = piece.text;
    // "4/5 stars", "3/5 session", "rating 4/5", "rated it 3 out of 5"; not a date like 12/5 or 5/3/1.
    m = t.match(/(?<![\d/.])([1-5])\s*(?:\/|out\s+of)\s*5(?![\d/])(?:\s*stars?)?/i);
    if (m && RATING_WORDS.test(t)) {
      const lead = t.slice(0, m.index).match(/\b(?:(?:i\s+)?(?:rated?|rating)(?:\s+(?:it|this|today|the\s+session|the\s+workout))?\s*:?|overall\s*:?)\s*$/i);
      const from = piece.start + (lead ? m.index - lead[0].length : m.index);
      const tail = t.slice(m.index + m[0].length).match(/^\s*(?:session|workout|day|overall)\b/i);
      blank(from, piece.start + m.index + m[0].length + (tail ? tail[0].length : 0));
      return Number(m[1]);
    }
    // "8/10 session" on a ten-point scale: halve it.
    m = t.match(/(?<![\d/.])(10|[1-9])\s*(?:\/|out\s+of)\s*10(?![\d/])/i);
    if (m && RATING_WORDS.test(t)) {
      const tail = t.slice(m.index + m[0].length).match(/^\s*(?:session|workout|day|overall)\b/i);
      blank(piece.start + m.index, piece.start + m.index + m[0].length + (tail ? tail[0].length : 0));
      return Math.max(1, Math.round(Number(m[1]) / 2));
    }
    // "5 stars", "4 star day"
    m = t.match(/(?<![\d/.])([1-5])\s*stars?\b/i);
    if (m) { blank(piece.start + m.index, piece.start + m.index + m[0].length); return Number(m[1]); }
    // "rated it 4", "rating: 3"
    m = t.match(/\b(?:rated?|rating)(?:\s+(?:it|this|today|the\s+session|the\s+workout))?\s*:?\s*(?:a\s+)?([1-5])(?![\d/x.])/i);
    if (m) { blank(piece.start + m.index, piece.start + m.index + m[0].length); return Number(m[1]); }
  }
  // A bare "4/5" as its own clause after the training ("bench 5x5 225. 5/5"). At the very start of
  // a note it's more likely a date, so it's left alone there.
  for (const c of pieces(text, CLAUSE_SPLIT)) {
    m = c.text.match(/^\s*([1-5])\s*\/\s*5\s*$/);
    if (m && text.slice(0, c.start).trim()) { blank(c.start, c.end); return Number(m[1]); }
    // "3/5 tired today", "4/5 felt good": the same, with how it felt after it.
    m = c.text.match(/^\s*([1-5])\s*\/\s*5(?=\s+(?:tired|today|felt|feeling|good|great|solid|decent|ok(?:ay)?|meh|rough|bad|sluggish|strong|weak|fine)\b)/i);
    if (m && text.slice(0, c.start).trim()) { blank(c.start, c.start + m[0].length); return Number(m[1]); }
    // "4/5 legs smoked": a rating then words, with no lift or other numbers after it.
    m = c.text.match(/^\s*([1-5])\s*\/\s*5\s+(?=[a-z])(?!(?:sets?|reps?|rounds?|done|complete|completed|made|hit)\b)/i);
    const after = m ? c.text.slice(m[0].length) : '';
    if (m && text.slice(0, c.start).trim() && !/\d/.test(after) && !hasExercise(after)) { blank(c.start, c.start + m[0].length); return Number(m[1]); }
  }
  return null;
}

// ---- small facts ----
const PREWORKOUT = /\b(?:pre[\s-]?workout|c4|(?:took|had|take|drank|some|scoop\s+of|my)\s+(?:some\s+|a\s+|my\s+|half\s+a\s+)?(?:scoop\s+of\s+)?pre)\b(?!\s*[-\s]?(?:exhaust|fatigue|set|lift))/gi;
const CHALK = /\bchalk(?:ed)?(?:\s+up)?\b|\bused\s+chalk\b/gi;
const GEAR = [
  [/\bwrist\s+wraps?\b/gi, 'wrist wraps'],
  [/\b(?:knee|elbow)?\s*sleeves?\b/gi, 'sleeves'],
  [/\b(?:knee|elbow|joint)\s+wraps?\b/gi, 'joint wraps'],
];
const FOOD = /\b(?:ate|eat|eating|eaten|drank|breakfast|lunch|dinner|snack|meal|fasted|eggs?|toast|banana|oats|oatmeal|rice|chicken|steak|beef|bagel|pizza|burger|sandwich|protein\s+(?:shake|bar)|shake|coffee|espresso|monster|red\s*bull|energy\s+drink|celsius|water|gatorade|carbs?|fruit|apple|yogurt|cereal|pasta|potatoes?|candy|donut|pancakes?|waffles?|smoothie)\b/i;

const STOP = /\b(?:stopped|quit|bailed|called\s+it|cut\s+(?:it\s+|the\s+session\s+|the\s+workout\s+)?short|left\s+early|ended\s+early|(?:didn'?t|did\s+not|couldn'?t|could\s+not)\s+finish|had\s+to\s+(?:stop|leave|go|bail)|too\s+\w+\s+to\s+(?:finish|continue|keep\s+going|do\s+(?:the\s+)?rest)|too\s+(?:tired|gassed|beat|exhausted|sore|cooked|fried|hurt)\s+(?:for|to\s+do)\s+|ran\s+out\s+of\s+time|skipped\s+the\s+rest)\b/i;
const NOT_STOP = /\bdead\s+stop|\bstopped\s+(?:at\s+the\s+bottom|dead)|\bpin\s+stop/i;
const REASONS = [
  ['pain', /\b(?:hurt\w*|pain\w*|tweak\w*|injur\w*|pulled|strain\w*|sprain\w*|ach(?:e|es|ing|y)|flared|twinge|bugging|bothering|acting\s+up|cranky|tight(?:ness)?)\b/i],
  ['time', /\b(?:time|late|had\s+to\s+(?:leave|go)|work|class|appointment|pick\s+up)\b/i],
  ['tired', /\b(?:tired|exhausted|gassed|fatigued?|drained|wiped|no\s+energy|sleepy|beat|cooked|fried)\b/i],
  ['equipment', /\b(?:packed|busy|crowded|rack(?:s)?\s+(?:was|were)\s+taken|no\s+(?:free\s+|open\s+)?(?:racks?|bench(?:es)?|bars?|plates|platforms?|equipment|machines?)|taken|occupied|broken|closed|out\s+of\s+order)\b/i],
  ['weak', /\b(?:weak|flat|felt\s+(?:off|bad|awful|terrible|heavy)|bad\s+day|off\s+day|everything\s+felt\s+heavy)\b/i],
  ['motivation', /\b(?:motivation|unmotivated|(?:wasn'?t|not)\s+feeling\s+it|didn'?t\s+feel\s+like|lazy|bored|not\s+into\s+it)\b/i],
];

const DONT_COUNT = /\b(?:(?:don'?t|dont|do\s+not|doesn'?t|does\s+not|shouldn'?t)\s+count|(?:ignore|exclude|skip)\s+(?:this|it|today)(?:\s+for\s+progress)?|not\s+for\s+progress|off\s+the\s+record|leave\s+(?:this|it)\s+out\s+of\s+(?:my\s+)?progress)\b/i;

const TAGS = [
  ['travel', /\b(?:hotel|travel(?:l?ing|l?ed)?|vacation|on\s+the\s+road|airport|airbnb|away\s+from\s+home)\b/i],
  ['night shift', /\b(?:night|overnight|graveyard)\s*shift\b/i],
  ['comp prep', /\b(?:comp(?:etition)?|meet|contest)\s*prep\b/i],
];

// ---- what hurt ----
const PARTS = ['lower back', 'upper back', 'hamstring', 'shoulder', 'forearm', 'fingers', 'finger', 'thumb', 'wrist', 'elbow', 'bicep', 'tricep', 'knee', 'ankle', 'neck', 'back', 'hip', 'hand', 'foot', 'groin', 'glute', 'quad', 'calf', 'chest', 'pec', 'trap', 'lat'];
const HURT = /^\s*(?:(?:is|was|were|are|kinda|kind\s+of|a\s+bit|a\s+little|got|started|starting\s+to|still|really|feels|felt|been)\s+)*(?:hurt\w*|pain\w*|tweak\w*|injur\w*|pulled|strain\w*|sprain\w*|ach(?:e|es|ing|y)|flared(?:\s+up)?|twinge\w*|banged\s+up|popped|messed\s+up|jacked\s+up|bugging|bothering|acting\s+up|cranky|angry|killing|tight(?:ness)?)\b/i;
const HURT_ANY = /\b(?:hurt\w*|pain\w*|tweak\w*|injur\w*|strain\w*|sprain\w*|ach(?:e|es|ing|y)|flared|twinge\w*|banged\s+up|messed\s+up|bugging|bothering|acting\s+up|cranky|killing|tight(?:ness)?)\b/i;
const NO_HURT = /\b(?:no\s+pain|pain[\s-]free|(?:didn'?t|doesn'?t|don'?t|did\s+not|does\s+not|not|never)\s+(?:\w+\s+)?(?:hurt|bother)|felt\s+fine|feels\s+fine|all\s+good|(?:keep|kept|keeping|stay|stayed|staying|get|got|stayed)\s+(?:\w+\s+){0,2}tight)\b/i;
const PART_RE = new RegExp(`\\b(?:(my|the|left|right|l|r|lh|rh)\\s+)?(?:(left|right|l|r)\\s+)?(${PARTS.map((p) => p.replace(' ', '\\s+')).join('|')})s?\\b`, 'gi');

function findHurt(text) {
  const out = [];
  for (const piece of pieces(text, /[,.;!?\n]+|\s+(?:but|so|and\s+my)\s+/gi)) {
    const t = piece.text;
    if (!HURT_ANY.test(t) || NO_HURT.test(t)) continue;
    PART_RE.lastIndex = 0;
    let m;
    while ((m = PART_RE.exec(t))) {
      const lead = (m[1] || '').toLowerCase();
      const sideWord = (m[2] || (/^(?:left|right|l|r|lh|rh)$/.test(lead) ? lead : '')).toLowerCase();
      let part = m[3].toLowerCase().replace(/\s+/g, ' ');
      const after = t.slice(m.index + m[0].length);
      // "my elbow", "left forearm", or a part straight before the hurt word ("thumb hurts").
      // A bare "back" or "chest" next to a lift name ("back squat") isn't a body part.
      const owned = lead && lead !== 'the';
      if (!owned && !HURT.test(after)) continue;
      if (/^(?:back|chest|hip|hand|calf|lat|trap)$/.test(part) && /^\s*(?:squat|extension|raise|row|press|fly|thrust|pulldown|shrug|walk|gripper|day)/i.test(after)) continue;
      if (/^(?:r|l)$/.test(lead) && !HURT.test(after)) continue;
      if (part === 'fingers') part = 'finger';
      const hurt = { part };
      if (sideWord) hurt.side = sideWord.startsWith('l') ? 'L' : 'R';
      if (!out.some((h) => h.part === hurt.part && h.side === hurt.side)) out.push(hurt);
    }
  }
  return out;
}

// ---- title and date ----
const TITLE_WORDS = /\b(?:day|session|workout|push|pull|legs?|upper|lower|grip|strongman|event|events|training|block|week|deload|heavy|light|volume|max(?:es)?|test(?:ing)?|comp|prep|arms?|back|chest|shoulders?|full\s+body|conditioning|recovery|accessor(?:y|ies)|power|strength|hypertrophy|squat|bench|deadlift|press|carry|carries|medley|meet|mock|practice|technique|program)\b/i;
const DATE_NUM = /(?<![\d/.])(0?[1-9]|1[0-2])[/.](0?[1-9]|[12]\d|3[01])(?:[/.](\d{4}|\d{2}))?(?![\d/])/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE_WORD = new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'i');

function readDate(line) {
  let m = line.match(DATE_NUM);
  if (m) {
    const d = { month: Number(m[1]), day: Number(m[2]) };
    if (m[3]) d.year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return { date: d, rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length) };
  }
  m = line.match(DATE_WORD);
  if (m && Number(m[2]) <= 31) {
    const d = { month: MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)) + 1, day: Number(m[2]) };
    if (m[3]) d.year = Number(m[3]);
    return { date: d, rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length) };
  }
  return { date: null, rest: line };
}

const looksLikeSets = (t) => /\d\s*[x×*]\s*\d|\d\s*(?:lbs?|kgs?|#|reps?|sets?|s\b|secs?|ft|m\b)|@\s*\d|#\s*\d/i.test(t);

/**
 * @param {string} text the whole note
 * @param {(s: string) => boolean} hasExercise true when a piece of text names an exercise
 */
export function readDetails(text, hasExercise = () => false) {
  const session = {};
  const chars = text.split('');
  const cut = new Array(text.length).fill(false);
  const blank = (a, b) => { for (let k = a; k < b; k++) cut[k] = true; };
  const blankClauseIfBare = (at) => {
    for (const c of pieces(text, CLAUSE_SPLIT)) {
      if (at < c.start || at >= c.end) continue;
      const left = [...c.text].filter((_, k) => !cut[c.start + k]).join('');
      if (!/\d/.test(left) && !hasExercise(c.text)) blank(c.start, c.end);
      return;
    }
  };

  const rating = findRating(text, blank, hasExercise);
  if (rating) session.rating = rating;

  // Title and date: a first line that names the day rather than a lift.
  const lines = text.split('\n');
  const firstIdx = lines.findIndex((l) => l.trim());
  if (firstIdx >= 0 && lines.slice(firstIdx + 1).some((l) => l.trim())) {
    const raw = lines[firstIdx];
    const at = text.indexOf(raw);
    const shown = raw.split('').map((c, k) => (cut[at + k] ? ' ' : c)).join('');
    const { date, rest } = readDate(shown.replace(/^\s*(?:[-*•>#]+\s*)/, ''));
    const title = rest.replace(/^[\s\-–:|,]+|[\s\-–:|,]+$/g, '').replace(/\s+/g, ' ');
    const words = title ? title.split(' ').length : 0;
    const plain = !looksLikeSets(rest) && !/\d/.test(rest.replace(/\b(?:day|week)\s*\d+\b/gi, ''));
    // "Bench" over "225x5" is the lift, not a title; "bench day" is a title.
    // "Squat day" over "5x5 275" is the squat's heading, so it stays with the sets.
    const nextLine = lines.slice(firstIdx + 1).find((l) => l.trim()) || '';
    const named = hasExercise(title) && (!/\b(?:day|session|workout|week|block|prep|training|focus)\b/i.test(title) || !hasExercise(nextLine));
    // "travel day, hotel gym" only says where; it's kept as a tag, not a title.
    const onlyPlace = !title.replace(/\b(?:hotel|travel(?:l?ing|l?ed)?|vacation|airport|airbnb|home|garage|work|gym|day|night\s*shift|shift)\b|[,.;&/-]/gi, '').trim();
    if (plain && (date || (!onlyPlace && words && words <= 6 && TITLE_WORDS.test(title) && !named))
        && !STOP.test(title) && !DONT_COUNT.test(title) && !PREWORKOUT.test(title) && !FOOD.test(title)) {
      PREWORKOUT.lastIndex = 0;
      // "★★★★☆ session" is a rating, not a title.
      if (title && !onlyPlace && words <= 6 && !/^(?:session|workout|training|day|today|lift(?:ing)?)$/i.test(title)) session.title = title;
      if (date) session.date = date;
      blank(at, at + raw.length);
    }
    PREWORKOUT.lastIndex = 0;
  }


  // Pre-workout: take it out, and the rest of its clause if that has no sets ("C4 before").
  PREWORKOUT.lastIndex = 0;
  let m;
  while ((m = PREWORKOUT.exec(text))) {
    if (negated(text, m.index)) continue;
    session.preworkout = true;
    blank(m.index, m.index + m[0].length);
    blankClauseIfBare(m.index);
  }

  CHALK.lastIndex = 0;
  while ((m = CHALK.exec(text))) if (!negated(text, m.index)) session.chalk = true;

  const gear = new Set();
  for (const [re, name] of GEAR) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const lead = m[0].match(/^\s*/)[0].length;
      if (!negated(text, m.index + lead)) gear.add(name);
    }
  }
  // Plain "wraps": wrist wraps, unless the lift on that line is a squat (then knee wraps).
  const BARE_WRAPS = /\b(?<!(?:wrist|knee|elbow|joint)\s+)wraps?\b/gi;
  while ((m = BARE_WRAPS.exec(text))) {
    if (negated(text, m.index)) continue;
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, (text.indexOf('\n', m.index) + 1 || text.length + 1) - 1);
    gear.add(/\b(?:squat|squats|sq|knee)\b/i.test(line) ? 'joint wraps' : 'wrist wraps');
  }
  if (gear.size) session.gear = [...gear].sort();

  // Food: a clause about eating or drinking that names no lift.
  const food = [];
  for (const c of pieces(text, CLAUSE_SPLIT)) {
    if (!FOOD.test(c.text) || hasExercise(c.text) || looksLikeSets(c.text.replace(/\d+\s*(?:l|ml|oz|g|cups?|scoops?)\b/gi, ''))) continue;
    if (/^\s*(?:no|skipped)\b/i.test(c.text) && !/\bfasted\b/i.test(c.text)) continue;
    const words = c.text.trim();
    if (!words) continue;
    food.push(words);
    blank(c.start, c.end);
  }
  if (food.length) session.food = food.join(', ');

  // Stopping early, and why. Reasons come from the same sentence.
  for (const s of pieces(text, SENTENCE_SPLIT)) {
    if (!STOP.test(s.text) || NOT_STOP.test(s.text)) continue;
    session.stoppedEarly = true;
    const reasons = REASONS.filter(([, re]) => re.test(s.text)).map(([k]) => k);
    if (reasons.length) session.stopReasons = [...new Set([...(session.stopReasons || []), ...reasons])].slice(0, 3);
  }

  const dc = text.match(DONT_COUNT);
  if (dc) {
    session.dontCount = true;
    blankClauseIfBare(dc.index); // "ignore this one for PRs" must not become a lift called "Ignore This"
  }

  // "6 weeks out from comp" is a countdown to a meet, not 6 more of the last lift.
  const COUNTDOWN = /\b\d+\s*(?:weeks?|wks?|days?)\s+(?:out\s+)?(?:from|till|until|to|before)\s+(?:the\s+|my\s+)?(?:comp(?:etition)?|meet|contest|show)\b/i;
  const cd = text.match(COUNTDOWN);
  if (cd) { blank(cd.index, cd.index + cd[0].length); blankClauseIfBare(cd.index); }
  // "only had 40 min" is the time there was, not a set.
  const HAD_TIME = /\b(?:only\s+)?(?:had|got)\s+(?:only\s+)?(?:like\s+|about\s+|maybe\s+)?\d+\s*(?:min(?:ute)?s?|hrs?|hours?)\b/i;
  const ht = text.match(HAD_TIME);
  if (ht) { blank(ht.index, ht.index + ht[0].length); blankClauseIfBare(ht.index); }

  const tags = TAGS.filter(([, re]) => re.test(text)).map(([k]) => k);
  if (cd && !tags.includes('comp prep')) tags.push('comp prep');
  if (tags.length) session.tags = tags;

  const hurt = findHurt(text);
  if (hurt.length) session.hurt = hurt;

  const kept = chars.map((c, k) => (cut[k] && c !== '\n' ? ' ' : c)).join('');
  return { session, text: kept };
}
