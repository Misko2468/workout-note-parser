/**
 * Turns the text after an exercise name into tokens: numbers with their units,
 * the "x" in 3x5, @, words like "sets" and "reps", hands, effort, and so on.
 * Everything it doesn't recognise comes back as a plain WORD, which the
 * parser keeps as the set's note ("grip gave out").
 */

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
};

// Units as people type them. "m" is left open: metres on a carry, minutes on a plank.
const UNIT_TABLE = [
  [/^(?:lbs?|pounds?|#)$/, 'lb'],
  [/^(?:kgs?|kilos?|kilograms?|k)$/, 'kg'],
  [/^poods?$/, 'pood'],
  [/^(?:s|secs?|seconds?|")$/, 's'],
  [/^(?:mins?|minutes?)$/, 'min'],
  [/^(?:ft|feet|foot|')$/, 'ft'],
  [/^(?:meters?|metres?)$/, 'm'],
  [/^(?:yds?|yards?)$/, 'yd'],
  [/^m$/, 'm?'],
];

// A number, maybe a "+" (as many as possible), then a unit. Single-letter units must touch the number.
const NUM_WITH_UNIT = /^(\d+(?:\.\d+)?|\.\d+)(\+(?!\s*\d))?(?:\s*(lbs|lb|pounds|pound|kgs|kg|kilograms|kilogram|kilos|kilo|poods|pood|seconds|second|secs|sec|minutes|minute|mins|min|feet|foot|ft|meters|meter|metres|metre|yards|yard|yds|yd)(?![a-z])|(#(?!\d)|k(?![a-z])|s(?![a-z])|m(?![a-z])|'(?![a-z])|"))/;
const NUM_BARE = /^(\d+(?:\.\d+)?|\.\d+)(\+(?!\s*\d))?/;

// Phrase rules, tried in order at the start of each word.
const PHRASES = [
  [/^(?:no|without|w\/o)\s+(?:straps?|belt|chalk|sleeves|wraps)\b/, 'WORD'],
  [/^rpe\s*(\d+(?:\.\d+)?)/, 'RPE'],
  [/^rir\s*(\d+)/, 'RIR'],
  [/^(\d+)\s*(?:reps?\s+)?(?:left\s+)?in\s+the\s+tank\b/, 'RIR'],
  [/^tempo\s*([0-9x])-?([0-9x])-?([0-9x])-?([0-9x])\b/, 'TEMPO'],
  [/^(?:to\s+failure|amrap|max\s+reps|as\s+many\s+as\s+possible)\b/, 'AMRAP'],
  [/^(?:per|each|a|ea)\s+(?:hand|side|arm|leg)s?\b|^(?:each|ea|both\s+sides)\b/, 'HAND', 'each'],
  [/^\/\s*(?:hand|side|arm|leg)\b/, 'HAND', 'each'],
  [/^(?:both(?:\s+hands)?|two\s+hand(?:s|ed)?|2h)\b/, 'HAND', 'both'],
  [/^(?:right(?:\s+hand)?|rh|r)\b/, 'HAND', 'R'],
  [/^(?:left(?:\s+hand)?|lh|l)\b/, 'HAND', 'L'],
  [/^(?:bw|bodyweight|body\s+weight)\b/, 'BW'],
  [/^(?:warm[\s-]?ups?|warmups?|w\/u|wu|ramp(?:ing|ed)?(?:\s+up)?)\b/, 'WARMUP'],
  [/^(?:fail(?:ed|s)?|miss(?:ed|es)?|no\s+(?:lift|close|rep)|(?:didn'?t|did\s+not|couldn'?t|could\s+not)\s+(?:close|lift|get\s+it))\b/, 'FAIL'],
  [/^(?:new\s+(?:pr|pb)|(?:pr|pb)s?|personal\s+(?:record|best))\b/, 'PR'],
  [/^(?:grip\s+(?:rolled|opened(?:\s+up)?)|(?:form|technique)\s+(?:broke(?:\s+down)?|went|fell\s+apart|got\s+(?:sloppy|ugly|bad)|was\s+(?:off|bad|ugly|sloppy))|back\s+rounded|rounded\s+(?:my\s+)?back|hips?\s+shot\s+up|knees?\s+caved(?:\s+in)?|lost\s+(?:my\s+)?(?:form|position|tightness|back|arch|brace))\b/, 'FORM'],
  [/^(?:slow\s+(?:negatives?|eccentrics?|lowers?|lowering)|negatives?|eccentrics?)\b/, 'TEMPOWORD', 'eccentric'],
  [/^(?:paused|pause|w\/\s*pause|with\s+(?:a\s+)?pause)\b/, 'TEMPOWORD', 'paused'],
  [/^(?:speed|explosive|dynamic)\b/, 'TEMPOWORD', 'explosive'],
  [/^(?:last|final)\s+(?:set|one|round|rep)\b/, 'LASTSET'],
  [/^(?:singles?)\b/, 'SETSW', 1],
  [/^(?:doubles?)\b/, 'SETSW', 2],
  [/^(?:triples?)\b/, 'SETSW', 3],
  [/^(?:sets?|rounds?|runs?|trips?|attempts?|lengths?|laps?|courses?|goes|series)\b/, 'SETSW'],
  [/^(?:reps?|repetitions?|closes?|pulls?|tosses?|loads?|flips?|presses?|picks?)\b/, 'REPSW'],
  [/^rest(?:ed|ing)?\b/, 'REST'],
  [/^(\d|a|one|two|three|four|five|six)\s*plates?\b(?!\s*pinch)/, 'PLATES'],
  [/^(?:knee\s+wraps|wrist\s+wraps|straps?|strapped|belt(?:ed)?|chalk(?:ed)?|sleeves?|wraps?|hook(?:\s*grip)?|hooked|mixed\s+grip|tacky|tack)\b/, 'GEAR'],
  [/^(?:trainer|sport|guide)\b/, 'LEVELWORD'],
  [/^for\b/, 'FOR'],
  [/^at\b/, 'AT'],
  [/^of\b/, 'OF'],
];

const GEAR_NAMES = [
  [/knee/, 'knee wraps'], [/wrist/, 'wrist wraps'], [/strap/, 'straps'], [/belt/, 'belt'],
  [/chalk/, 'chalk'], [/sleeve/, 'sleeves'], [/wrap/, 'wraps'], [/hook/, 'hook grip'],
  [/mixed/, 'mixed grip'], [/tack/, 'tack'],
];

const LEVELS = new Set(['0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4']);

function unitOf(u) {
  if (!u) return null;
  const s = u.toLowerCase();
  for (const [re, unit] of UNIT_TABLE) if (re.test(s)) return unit;
  return null;
}

function plateCount(word) {
  const w = word.toLowerCase();
  if (/^\d$/.test(w)) return Number(w);
  return { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[w] ?? 1;
}

export function tokenize(text) {
  const tokens = [];
  const src = text;
  const low = text.toLowerCase().replace(/[×✕]/g, 'x').replace(/[’]/g, "'");
  let i = 0;
  const push = (tok, len) => {
    tok.raw = src.slice(i, i + len);
    tok.start = i;
    tok.end = i + len;
    tok.spaceBefore = i > 0 && /\s/.test(src[i - 1]);
    tokens.push(tok);
    i += len;
  };

  while (i < low.length) {
    const rest = low.slice(i);
    const ch = low[i];
    const prev = i > 0 ? low[i - 1] : '';

    if (/\s/.test(ch)) { i++; continue; }

    // Separators: commas, semicolons, colons (not inside 1:30), brackets, pipes, dashes with spaces round them.
    if (/[,;()[\]|]/.test(ch) || ch === '—' || ch === '–' || (ch === ':' && !/^:\d{2}/.test(rest))) { push({ type: 'SEP' }, 1); continue; }
    if (ch === '-') {
      const next = low[i + 1] || '';
      if (/\d/.test(prev) && /\d/.test(next)) { push({ type: 'SLASH' }, 1); continue; }
      push({ type: 'SEP' }, 1);
      continue;
    }
    if (/[.!?]/.test(ch) && !/\d/.test(low[i + 1] || '')) { push({ type: 'SEP' }, 1); continue; }

    let m;
    // 1:30 means a minute and a half.
    // "20mm edge", "3cm" are sizes of a hold or edge, not weights or times.
    if ((m = rest.match(/^\d+(?:\.\d+)?\s?(?:mm|cm)\b/))) { push({ type: 'WORD' }, m[0].length); continue; }
    // "the 4th", "2nd set": an ordinal is a word, not a rep count.
    if ((m = rest.match(/^\d+(?:st|nd|rd|th)\b/))) { push({ type: 'WORD' }, m[0].length); continue; }
    if ((m = rest.match(/^(\d{1,2}):([0-5]\d)(?!\d)/))) { push({ type: 'NUM', value: Number(m[1]) * 60 + Number(m[2]), unit: 's' }, m[0].length); continue; }

    // Tempo written as 3-1-x-1 (it needs an x, or the word tempo, to not be read as a list of reps).
    if ((m = rest.match(/^([0-9x])-([0-9x])-([0-9x])-([0-9x])(?![0-9a-z-])/)) && m[0].includes('x')) {
      push({ type: 'TEMPO', value: m.slice(1, 5).join('-').toUpperCase() }, m[0].length); continue;
    }

    // "8 rpe", "2 rir" have to be caught before the bare number.
    // "8 rpe" (a number before the word only counts when it could be an effort score, so "@ 135 rpe 8" stays a weight)
    if ((m = rest.match(/^(\d+(?:\.\d+)?)\s*rpe\b/)) && Number(m[1]) <= 10) { push({ type: 'RPE', value: Number(m[1]) }, m[0].length); continue; }
    if ((m = rest.match(/^(\d+)\s*rir\b/))) { push({ type: 'RIR', value: Number(m[1]) }, m[0].length); continue; }
    if ((m = rest.match(/^(\d+)\s*(?:reps?\s+)?(?:left\s+)?in\s+the\s+tank\b/))) { push({ type: 'RIR', value: Number(m[1]) }, m[0].length); continue; }
    // "3 sec negatives", "2s pause": how the reps were done, not a hold time.
    if ((m = rest.match(/^\d+\s*(?:s|secs?|seconds?)\s+(?:(negatives?|eccentrics?|lowers?|lowering|down)|(pauses?|paused))\b/))) { push({ type: 'TEMPOWORD', value: m[1] ? 'eccentric' : 'paused' }, m[0].length); continue; }
    if ((m = rest.match(/^(\d)\s*plates?\b(?!\s*pinch)/))) { push({ type: 'PLATES', value: Number(m[1]) }, m[0].length); continue; }

    // Gripper levels: #1, #1.5, #2 ...
    if ((m = rest.match(/^#\s?(\d(?:\.5)?)(?![\d.])/)) && LEVELS.has(m[1])) { push({ type: 'LEVEL', value: `#${m[1]}` }, m[0].length); continue; }

    if (/[\d.]/.test(ch) && (m = rest.match(NUM_WITH_UNIT))) {
      const unit = unitOf(m[3] || m[4]);
      const value = Number(m[1]);
      if (unit === 'pood') push({ type: 'NUM', value: value * 16, unit: 'kg', amrap: !!m[2] }, m[0].length);
      else if (unit === 'min') push({ type: 'NUM', value: value * 60, unit: 's', amrap: !!m[2] }, m[0].length);
      else push({ type: 'NUM', value, unit, amrap: !!m[2] }, m[0].length);
      continue;
    }
    if (/[\d.]/.test(ch) && (m = rest.match(NUM_BARE))) { push({ type: 'NUM', value: Number(m[1]), unit: null, amrap: !!m[2] }, m[0].length); continue; }

    if (/[x*]/.test(ch) && (/^[x*]\s*\d/.test(rest) || !/[a-z]/.test(low[i + 1] || '')) && !/[a-z]/.test(prev)) { push({ type: 'X' }, 1); continue; }
    if (ch === '@') { push({ type: 'AT' }, 1); continue; }
    if (ch === '+' && /^\+\s*\d/.test(rest)) { push({ type: 'PLUS' }, 1); continue; }

    // Words and phrases. Only start one at a word boundary.
    if (/[a-z/]/.test(ch)) {
      let hit = false;
      for (const [re, type, extra] of PHRASES) {
        const pm = rest.match(re);
        if (!pm) continue;
        const tok = { type };
        if (type === 'RPE' || type === 'RIR') tok.value = Number(pm[1]);
        else if (type === 'TEMPO') tok.value = pm.slice(1, 5).join('-').toUpperCase();
        else if (type === 'HAND' || type === 'TEMPOWORD') tok.value = extra;
        else if (type === 'SETSW') tok.reps = extra ?? null;
        else if (type === 'PLATES') tok.value = plateCount(pm[1]);
        else if (type === 'LEVELWORD') tok.value = pm[0][0].toUpperCase() + pm[0].slice(1);
        else if (type === 'GEAR') tok.value = (GEAR_NAMES.find(([g]) => g.test(pm[0])) || [null, pm[0]])[1];
        push(tok, pm[0].length);
        hit = true;
        break;
      }
      if (hit) continue;
      if (ch === '/') { push({ type: 'SLASH' }, 1); continue; }
      m = rest.match(/^[a-z][a-z'&]*/);
      const w = m[0].replace(/'$/, '');
      // "one arm hang", "one hand deadlift": part of a name, not a count.
      if (w === 'one' && /^one\s+(?:arm|hand|leg)(?:ed|s)?\b/.test(rest)) push({ type: 'WORD' }, m[0].length);
      else if (NUMBER_WORDS[w] !== undefined) push({ type: 'NUM', value: NUMBER_WORDS[w], unit: null, amrap: false }, w.length);
      else push({ type: 'WORD' }, m[0].length);
      continue;
    }

    // Anything else (emoji, stray symbols) is just part of a note.
    push({ type: 'WORD' }, 1);
  }
  return tokens;
}

export const GRIPPER_NUMBERS = LEVELS;
