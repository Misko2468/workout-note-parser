/**
 * The program importer: turns a training program someone pasted or exported (plain text, a copied web page,
 * a spreadsheet, a CSV file, a markdown table) into weeks, days and exercises, in exactly the shape the
 * Aurochs AI program import returns, with no AI:
 *
 *   { name, weeks: [{ weekNumber, days: [{ dayName, routine: { name, exercises: [
 *       { id, name, sets, reps, weight, unit?, rest, durationSeconds? } ] } }] }] }
 *
 * The rules are the ones the AI prompt gives the model:
 *   - names match the app's exercise list on the movement, and stay as written when nothing is the same movement
 *   - percentages stay percentages ("75%"), gripper levels stay levels ("#1", "Trainer"), body weight is "Bodyweight"
 *   - a unit is only set when the page gives one (on the number, once for the page, or in a column header)
 *   - timed holds ("3x30s", "3 x 0:45") have durationSeconds and no reps
 *   - rest is in seconds, 120 when the page doesn't say
 */
import { buildNameBook, resolveName, tidyName } from './programNames.js';
import { spanishWords } from './spanish.js';

const DEFAULT_REST = 120;
const LEVEL_WORDS = ['guide', 'sport', 'trainer'];

// ----------------------------------------------------------------------------------------------------------
// Small readers
// ----------------------------------------------------------------------------------------------------------

function normalise(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .replace(/[×✕✖]/g, 'x')
    // an en or em dash, also as a bullet at the start of a line (spaces only: a dash never joins two lines)
    .replace(/[ \t]*[–—−][ \t]*/g, ' - ')
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'");
}

const unitWord = (u) => {
  const w = String(u || '').toLowerCase();
  if (/^(kg|kgs|kilo|kilos|kilogram|kilograms)$/.test(w)) return 'kg';
  if (/^(lb|lbs|pound|pounds|#)$/.test(w)) return 'lbs';
  return '';
};
const UNIT = '(kgs?|kilos?|kilograms?|lbs?|pounds?)';

/** The unit the whole page uses, when it says so once: "(all weights in kg)", "Bench Peaking (kg)". */
function pageUnit(text) {
  const m = text.match(new RegExp(`(?:all\\s+)?(?:weights?|loads?)\\s+(?:are\\s+)?in\\s+${UNIT}\\b`, 'i'))
    || text.match(new RegExp(`\\(\\s*${UNIT}\\s*\\)`, 'i'));
  return m ? unitWord(m[1]) : '';
}

// A line that only gives the page's unit: "All weights in kg", "(all weights in kg)", "Weights are in kilos."
const PAGE_UNIT_LINE = new RegExp(`^\\(?\\s*(?:all\\s+)?(?:weights?|loads?)\\s+(?:are\\s+)?in\\s+${UNIT}\\s*\\.?\\s*\\)?\\.?$`, 'i');

const num = (s) => Number(String(s).replace(',', '.'));
const cleanNum = (n) => (Number.isInteger(n) ? n : Math.round(n * 1000) / 1000);

function seconds(n, unit) {
  const u = String(unit || '').toLowerCase();
  return /^(m|min|mins|minute|minutes|')$/.test(u) ? Math.round(n * 60) : Math.round(n);
}

function distance(n, unit) {
  const u = unit.toLowerCase();
  const short = /^(ft|feet|foot)$/.test(u) ? 'ft' : /^(yd|yds|yard|yards)$/.test(u) ? 'yd' : 'm';
  return `${n} ${short}`;
}

/** A rest time on its own: "90", "90 sec", "2 min", "1:30". */
function readRest(s, defaultUnit = 's') {
  const t = String(s || '').toLowerCase();
  const mmss = t.match(/(\d+):(\d{2})/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const m = t.match(/(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|')?/);
  if (!m) return null;
  return seconds(num(m[1]), m[2] || defaultUnit);
}

/** A hold time on its own: "45 sec", "0:45", "1:00", "30s". */
function readHold(s) {
  const t = String(s || '').toLowerCase();
  const mmss = t.match(/(\d+):(\d{2})/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const m = t.match(/(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?)?\b/);
  return m ? seconds(num(m[1]), m[2] || 's') : null;
}

/** A gripper level written on its own: "#1.5", "# 2", "Trainer". */
function levelOf(s) {
  const t = String(s || '').trim();
  const hash = t.match(/^#\s?(0\.5|[1-4](?:\.5)?)$/);
  if (hash) return `#${hash[1]}`;
  const w = t.toLowerCase();
  if (LEVEL_WORDS.includes(w)) return w[0].toUpperCase() + w.slice(1);
  return '';
}

// ----------------------------------------------------------------------------------------------------------
// The numbers of one exercise: "3x5 @ 75%", "4 sets of 8-10", "65% x 5, 75% x 5, 85% x 5+", "3 x 0:45"
// ----------------------------------------------------------------------------------------------------------

/** Weight written somewhere in what's left of an exercise once its sets and reps are read. */
function readWeight(t) {
  if (/\b(?:bw|bodyweight|body\s*weight)\b/.test(t) && !/\+\s*\d/.test(t)) return { weight: 'Bodyweight' };
  const pct = t.match(/(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)\s*%/);
  if (pct) return { weight: `${pct[1].replace(/\s+/g, '')}%` };
  // "315#": pounds
  const hashLb = t.match(/(\d+(?:\.\d+)?)\s*#(?!\d|\.\d)/);
  if (hashLb) return { weight: cleanNum(num(hashLb[1])), unit: 'lbs' };
  const withUnit = t.match(new RegExp(`\\+?\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT}(?![a-z])`));
  if (withUnit) return { weight: cleanNum(num(withUnit[1])), unit: unitWord(withUnit[2]) };
  const at = t.match(/@\s*\+?\s*(\d+(?:\.\d+)?)/);
  if (at) return { weight: cleanNum(num(at[1])) };
  const bare = t.match(/(?:^|[\s,+])(\d+(?:\.\d+)?)s?(?=$|[\s,/!]|'s|\.(?!\d))/);
  if (bare) return { weight: cleanNum(num(bare[1])) };
  return {};
}

const REPS_UNIT = '(s|secs?|seconds?|ft|feet|foot|m|meters?|metres?|yds?|yards?|mins?|minutes?)';

/**
 * Reads the sets, reps and weight of one exercise from the words after its name.
 * Returns entries (one per line of the app's program; a pyramid gives one entry per set) and a rest time.
 */
export function readScheme(text, { level = '' } = {}) {
  // Brackets hold notes ("(belt)", "(focus on depth)"), but a rest or an added weight in them counts:
  // "(rest 3 min)", "(+10 lb)", "(bodyweight)"
  let t = ` ${String(text).toLowerCase()} `
    // Spanish: "descanso 90 seg" is "rest 90 sec", "45 segundos" is "45 sec"
    .replace(/\bdescansos?\b/g, 'rest')
    .replace(/(\d)\s*(?:segundos?|segs?)\b/g, '$1 sec')
    .replace(/\(([^)]*)\)/g, (all, inner) => (/\brest\b|\+\s*\d|\b(?:bw|bodyweight|body\s*weight)\b/.test(inner)
      // or a weight on its own: "(225)", "(225 lbs)", "(82.5%)"
      || /^\s*\d+(?:\.\d+)?\s*(?:%|#|lbs?|kgs?|pounds?|kilos?)?\.?\s*$/.test(inner) ? ` , ${/^\s*\d+(?:\.\d+)?\s*\.?\s*$/.test(inner) ? `@ ${inner}` : inner} ` : ' '))
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(/(\d)\s*\*\s*(\d)/g, '$1x$2');

  let rest = null;
  const restA = t.match(/(?:\brest(?:ing)?\s*[:=-]?|\br\s*:)\s*(\d+(?:\.\d+)?)(?:\s*-\s*\d+(?:\.\d+)?)?\s*(s|secs?|seconds?|m|mins?|minutes?|')?/);
  const restB = t.match(/(\d+(?:\.\d+)?)(?:\s*-\s*\d+(?:\.\d+)?)?\s*(s|secs?|seconds?|mins?|minutes?|'|")\s*rest\b/);
  // "20s on, 40s off": work 20 seconds, rest 40
  const restC = t.match(/(\d+(?:\.\d+)?)\s*(s|secs?|seconds?|mins?|minutes?)?\s+off\b/);
  // "rest 1:30", "rest: 3:00": minutes and seconds
  const restMs = t.match(/(?:\brest(?:ing)?\s*[:=-]?|\br\s*:)\s*(\d+):(\d{2})\b/);
  const restHit = restMs ? null : restA || restB || (/\bon\b/.test(t) ? restC : null);
  if (restMs) {
    rest = Number(restMs[1]) * 60 + Number(restMs[2]);
    t = t.replace(restMs[0], ' ');
  } else if (restHit) {
    rest = seconds(num(restHit[1]), restHit[2] || 's');
    t = t.replace(restHit[0], ' ');
  }

  // The weight written before the sets: "@ 95 - 20 reps x 5 sets", "225 lbs 3x5": read it after them
  t = t.replace(/^\s*@\s*(\d+(?:\.\d+)?\s*(?:kgs?|lbs?|#|kilos?|pounds?)?\.?)\s*-\s+(?=\S)(.*)$/, ' $2 @ $1 ')
    .replace(/^\s*(\d+(?:\.\d+)?\s*(?:kgs?|lbs?|#|kilos?|pounds?)\.?)\s+(?=\d)(.*)$/, ' $2 @ $1 ');
  // "3 by 10" is "3x10"
  t = t.replace(/(\d)\s+by\s+(\d)/g, '$1x$2');
  // "3 - 4 x 6" (from "3–4 × 6"): a range of sets, the lower number
  t = t.replace(/^(\s*)(\d+)\s*(?:-|to)\s*(\d+)\s*x\s*(?=\d)/, (all, sp, a, z) => (Number(z) > Number(a) && Number(z) - Number(a) <= 3 ? `${sp}${a}x` : all));
  // "3-4 sets, 6-10 reps", "12 reps x 3 sets", "12 reps for 4 sets": sets first, the lower number of a range of sets
  // (only a real range: "@ 30 - 2 sets" is a weight, then 2 sets)
  t = t.replace(/(\d+)\s*(?:-|to)\s*(\d+)\s*(sets?|rounds?)\b/g, (all, a, z, w) => (Number(z) > Number(a) && Number(z) - Number(a) <= 3 ? `${a} ${w}` : all))
    .replace(/(\d+(?:\s*(?:-|to)\s*\d+)?\+?)\s*reps?\s*(?:x|of|,|for)?\s*(\d+)\s*(?:sets?|rounds?)\b/g, '$2 sets of $1 reps')
    .replace(/(\d+)\s*(?:sets?|rounds?)\s*[,:-]?\s*(?:of\s+)?(\d+(?:\s*(?:-|to)\s*\d+)?\s*\+?)\s*reps?\b/g, '$1 sets of $2 reps')
    // "5 reps x3": the sets come after
    .replace(/(\d+(?:\s*-\s*\d+)?)\s*reps?\s*x\s*(\d+)\b(?!\s*(?:reps?|sets?|[%@]|kgs?|lbs?))/g, '$2 sets of $1 reps');

  t = t.replace(/@?\s*\brpe\s*[:]?\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?/g, ' ')
    // "@8", "@9.5" written right after the sets: an RPE, not 8 lb
    .replace(/@(?:[6-9](?:\.5)?|10)(?![\d%#]|\.\d)(?!\s*(?:kgs?|lbs?|kilos?|pounds?)\b)/g, ' ')
    // "rir 2" first, so "5 x 8 rir 2" keeps its 8; then "2 rir"
    .replace(/\brir\s*\d+(?:\s*-\s*\d+)?/g, ' ')
    .replace(/\b\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*rir\b/g, ' ')
    .replace(/\btempo\s*[:]?\s*[\dx]+(?:\s*-\s*[\dx]+)*/g, ' ')
    .replace(/\bof\s+(?:your\s+|the\s+)?(?:\d+\s*rm|e?1rm|tm|training\s+max|top\s+set|max(?!\s*reps?\b)|[a-z']+'s\s+(?:weight|load))\b/g, ' ')
    .replace(/\b\d+\s*rm\b/g, ' ');

  const one = (sets, reps, extra = {}) => ({ sets, reps, ...extra });
  const withWeight = (entry, rw) => {
    const w = level ? { weight: level } : readWeight(rw);
    return { ...entry, ...w };
  };

  // A pyramid: "12, 10, 8, 6 reps @ 135, 155, 175, 195"
  const pyr = t.match(/((?:\d+\s*,\s*)+\d+)\s*reps?\s*(?:@|at|with)?\s*((?:\d+(?:\.\d+)?\s*,\s*)+\d+(?:\.\d+)?)\s*([a-z#]*)/);
  if (pyr) {
    const reps = pyr[1].split(',').map((x) => Number(x));
    const weights = pyr[2].split(',').map((x) => cleanNum(num(x)));
    if (reps.length === weights.length) {
      const unit = unitWord(pyr[3]);
      return { entries: reps.map((r, i) => one(1, r, { weight: weights[i], ...(unit ? { unit } : {}) })), rest };
    }
  }

  // Sets of different reps written with slashes: "5/3/1+ @ 75/85/95%", "5/3/1 @ 225/255/285"
  const slash = t.match(/(\d+\+?(?:\s*\/\s*\d+\+?)+)\s*(?:reps?)?\s*(?:@|at)\s*(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+)\s*(%|kgs?|lbs?)?/);
  if (slash) {
    const reps = slash[1].split('/').map((x) => x.trim());
    const loads = slash[2].split('/').map((x) => x.trim());
    if (reps.length === loads.length) {
      const unit = slash[3] && slash[3] !== '%' ? unitWord(slash[3]) : '';
      return {
        entries: reps.map((r, i) => one(1, /\+$/.test(r) ? r : Number(r), {
          weight: slash[3] === '%' ? `${loads[i]}%` : cleanNum(num(loads[i])), ...(unit ? { unit } : {}),
        })),
        rest,
      };
    }
  }

  // Weight x reps, set by set: "65% x 5, 75% x 5, 85% x 5+" or "225x5, 245x5"
  const pieces = t.split(/,|\bthen\b/).map((s) => s.trim()).filter(Boolean);
  // Reps x percent, set by set (nSuns): "8x65%, 6x75%, 4x85%"
  const rxp = /^(\d+)(\+)?\s*x\s*@?\s*(\d+(?:\.\d+)?)\s*%$/;
  if (pieces.length && pieces.every((p) => rxp.test(p))) {
    return {
      entries: pieces.map((p) => p.match(rxp)).map((m) => one(1, m[2] ? `${m[1]}+` : Number(m[1]), { weight: `${m[3]}%` })),
      rest,
    };
  }
  const wxr = /^(?:@\s*)?(\d+(?:\.\d+)?)\s*(%|kgs?|lbs?)?\s*x\s*(\d+)(\+)?$/;
  if (pieces.length && pieces.every((p) => wxr.test(p))) {
    const sets = pieces.map((p) => p.match(wxr));
    if (sets.every((m) => m[2] === '%' || num(m[1]) >= 45)) {
      return {
        entries: sets.map((m) => {
          const w = m[2] === '%' ? `${m[1]}%` : cleanNum(num(m[1]));
          const unit = m[2] && m[2] !== '%' ? unitWord(m[2]) : '';
          return one(1, m[4] ? `${m[3]}+` : Number(m[3]), { weight: w, ...(unit ? { unit } : {}) });
        }),
        rest,
      };
    }
  }

  let m;
  // Holds written as minutes:seconds: "3 x 0:45", "3 x 1:00"
  if ((m = t.match(/(\d+)\s*(?:sets?\s*)?(?:x|of)\s*(\d*):(\d{2})\b/))) {
    const after = t.slice(m.index + m[0].length);
    return { entries: [withWeight(one(Number(m[1]), undefined, { hold: Number(m[2] || 0) * 60 + Number(m[3]) }), after)], rest };
  }
  // Weight x reps x sets: "225x5x3", "185 X 8 X 3" (and sets x reps x weight: "3x5x225")
  if ((m = t.match(/(?:^|\s|@)(\d+(?:\.\d+)?)\s*(kgs?|lbs?|#)?\s*x\s*(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(kgs?|lbs?|#)?(?![\d:]|\.\d)/))) {
    const a = num(m[1]);
    const z = num(m[4]);
    const unitA = m[2] ? unitWord(m[2]) : '';
    const unitZ = m[5] ? unitWord(m[5]) : '';
    if ((a >= 20 || unitA) && z <= 10 && a > z && Number.isInteger(z)) {
      return { entries: [{ sets: z, reps: Number(m[3]), weight: cleanNum(a), ...(unitA ? { unit: unitA } : {}) }], rest };
    }
    if ((z >= 20 || unitZ) && a <= 10 && z > a && Number.isInteger(a)) {
      return { entries: [{ sets: a, reps: Number(m[3]), weight: cleanNum(z), ...(unitZ ? { unit: unitZ } : {}) }], rest };
    }
  }
  // "3 x bodyweight max", "3 x max", "3 x to failure", "3xAMRAP"
  if ((m = t.match(/(\d+)\s*(?:sets?\s*)?(?:x|of)?\s*((?:bw|bodyweight|body\s*weight)\s+)?(?:amrap|max(?:\s*reps)?|to\s+failure|failure)\b/))) {
    const after = t.slice(m.index + m[0].length);
    const entry = one(Number(m[1]), 'AMRAP');
    if (m[2]) return { entries: [{ ...entry, weight: 'Bodyweight' }], rest };
    return { entries: [withWeight(entry, after)], rest };
  }
  // The usual: "3x5", "4 x 6-8", "3 sets of 10", "3 sets x 12 reps", "4 runs x 50 ft", "3x30s", "5x5+"
  const main = new RegExp(`(\\d+)\\s*(?:sets?|runs?|rounds?|trips?|x)?\\s*(?:x|of)\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:-|to)\\s*(\\d+))?(\\+(?!\\d))?\\s*${REPS_UNIT}?(?![a-z])`);
  // "4 x 8 - 85 lb": a dash with spaces before a much bigger number is a separator, not a rep range ("8 - 12").
  const spaced = t.match(/(\d+)\s*(?:sets?\s*)?(?:x|of)\s*(\d+)\s+(?:-|to)\s+(\d+)/);
  // "5 x 12 - 30" and "5x15 - 30" are a weight; "4 x 8 - 12" is a range of reps
  if (spaced && (Number(spaced[3]) >= 2 * Number(spaced[2]) || Number(spaced[3]) - Number(spaced[2]) > 10 || Number(spaced[3]) > 60
    || Number(spaced[3]) <= Number(spaced[2]))) {
    t = t.replace(spaced[0], `${spaced[1]}x${spaced[2]} , ${spaced[3]}`);
  }
  if ((m = t.match(main))) {
    const before = t.slice(0, m.index);
    const after = t.slice(m.index + m[0].length);
    const sets = Number(m[1]);
    const unit = m[5] || '';
    let entry;
    if (/^(s|secs?|seconds?|mins?|minutes?)$/.test(unit)) entry = one(sets, undefined, { hold: seconds(num(m[2]), unit) });
    else if (unit) entry = one(sets, distance(m[2], unit));
    else if (m[3]) entry = one(sets, `${m[2]}-${m[3]}`);
    else if (m[4]) entry = one(sets, `${m[2]}+`);
    else entry = one(sets, Number(m[2]));
    return { entries: [withWeight(entry, `${before} ${after}`)], rest };
  }
  // "10 singles", "3 attempts"
  if ((m = t.match(/(\d+)\s*(?:singles?|attempts?)\b/))) {
    return { entries: [withWeight(one(Number(m[1]), 1), t.slice(m.index + m[0].length))], rest };
  }
  // "3 trips", "4 rounds", "3 sets"
  if ((m = t.match(/(\d+)\s*(?:trips?|runs?|rounds?|sets?)\b/))) {
    return { entries: [withWeight(one(Number(m[1]), ''), t.slice(m.index + m[0].length))], rest };
  }
  // "x 12" with no sets: one set of 12 (a round or a superset gives the sets)
  if ((m = t.match(/^\s*x\s*(\d+)\b/))) {
    return { entries: [withWeight(one(1, Number(m[1])), t.slice(m.index + m[0].length))], rest };
  }
  // "8 reps" on its own: one set
  if ((m = t.match(/(\d+)\s*reps?\b/))) {
    return { entries: [withWeight(one(1, Number(m[1])), t.slice(m.index + m[0].length))], rest };
  }
  // A hold or a time on its own: "60s", "20 min"
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*(s|secs?|seconds?|mins?|minutes?)\b/))) {
    return { entries: [withWeight(one(1, undefined, { hold: seconds(num(m[1]), m[2]) }), t.slice(m.index + m[0].length))], rest };
  }
  return { entries: [], rest };
}

/** Is there anything here that reads as sets, reps or a load? */
const SCHEME = new RegExp([
  '\\d+(?:[.,]\\d+)?\\s*%',
  '\\b\\d+\\s*[x*]\\s*(?:\\d|amrap|max|to\\s+failure|failure|bw|bodyweight|body\\s*weight)',
  '\\b\\d+\\s+(?:sets?|runs?|rounds?|trips?|singles?|attempts?|reps?|series)\\b',
  '\\b\\d+\\s*sets?\\s*(?:of|x)',
  '\\b\\d+\\s*x\\s*\\d*:\\d\\d',
  '(?:^|\\s)x\\s*\\d+\\b',
  '\\b\\d+\\s+by\\s+\\d+\\b',
].join('|'), 'i');
export const hasScheme = (s) => SCHEME.test(String(s));

// ----------------------------------------------------------------------------------------------------------
// Lines: headings, days, weeks, notes and exercises
// ----------------------------------------------------------------------------------------------------------

const WEEKDAY = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|weds?|thu|thurs?|fri|sat|sun)';
const DAY_LABEL = new RegExp(`^(?:d[ií]a\\s*\\d+|day\\s*\\d+|day\\s+[a-z]|${WEEKDAY}|(?:workout|session|training\\s+day|routine|template)\\s*[a-z0-9]{1,2}|[a-z]|`
  + '(?:upper|lower|push|pull|legs?|full\\s*body|arms?|chest|back|shoulders?)(?:\\s+(?:body|day))?(?:\\s*[a-z0-9])?)$', 'i');
/** "Day 1", "Monday", "Upper A", and the same with a note after: "Day 1 (Heavy)", "Day 1 - Squat/Bench". */
function isDayLabel(s) {
  const t = String(s).replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/,?\s+(?:\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?)$/i, '')
    .trim();
  if (DAY_LABEL.test(t)) return true;
  const m = t.match(/^(.+?)\s+(?:-|:)\s+.+$/);
  return !!(m && DAY_LABEL.test(m[1].trim()) && !/^[a-z]$/i.test(m[1].trim()));
}
const DAY_WORD = new RegExp(`\\b(?:day|${WEEKDAY}|session|workout)\\b`, 'i');
const SECTION = /^(?:assistance|accessor(?:y|ies)|supplementa(?:l|ry)|main\s+(?:lifts?|work)|finishers?|core\s+work|optional|extras?|circuit|superset)\b/i;
const WARMUP = /^(?:warm[\s-]*ups?|cool[\s-]*downs?|mobility|stretch(?:ing)?)\b/i;
// "Then do", "Finish the day with", "End with": words before a lift in a coach's sentence
const FILLER = /^(?:(?:then|and|do|finish(?:\s+(?:the\s+(?:day|session|workout)\s+)?with)?|end(?:\s+(?:the\s+(?:day|session|workout)\s+)?with)|wrap\s+up\s+with|close\s+out\s+with|followed\s+by|plus|also|next|after\s+that|last(?:ly)?|first)\b[\s,:]*)+/i;
const NON_NAME = new Set(['tempo', 'rest', 'descanso', 'seg', 'segundos', 'rir', 'rpe', 'reps', 'rep', 'sets', 'set', 'each', 'per', 'side', 'sides', 'arm', 'arms',
  'leg', 'legs', 'hand', 'hands', 'of', 'with', 'at', 'the', 'a', 'on', 'x', 'add', 'lb', 'lbs', 'kg', 'kgs', 'then', 'and', 'for',
  'to', 'up', 'in', 'seconds', 'sec', 'secs', 'min', 'mins', 'minutes', 'between', 'rounds', 'round', 'total', 'or', 'plus',
  'dumbbells', 'dbs', 'per', 'from', 'by', 'dropping', 'adding']);

function stripMarks(line) {
  return line
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/\*\*|__/g, '')
    // "=== WEEK 1 ===", "--- Day 1 ---", "~~ Day 2 ~~", "<< Day 1 >>", "[Day 1]", "*** Day 1 ***", "Day 1 >>>"
    .replace(/^\s*[=~]{2,}\s*/, '')
    .replace(/^\s*(?:<{2,}|~)\s*/, '')
    .replace(/^\s*\[([^\]]*[A-Za-z][^\]]*)\]\s*$/, '$1')
    .replace(/\s*(?:[=~-]{2,}|>{2,}|<{2,}|~|\*+)\s*$/, '')
    .replace(/^\s*(?:[-*•·▪►>→»◦▸▹➤➜‣∙○●■□✦★☆]\s*)+/, '')
    .replace(/^\s*\[[\sxX✓✔]?\]\s*/, '')
    .replace(/^[\s\p{Extended_Pictographic}\p{So}\uFE0F\u200D]+/u, '')
    .replace(/^(?:exercise|ex|movement)\s*#?\s*\d{1,2}\s*[:.)\-]\s*/i, '')
    .replace(/^\s*\d{1,2}[.)]\s+(?=\D)/, '')
    .replace(/^\s*[A-Za-z]\d{1,2}[.):]\s*/, '')
    .replace(/^\s*[A-Z][.)]\s+(?=[A-Za-z])/, '')
    // "1 - Pendlay Row", "(1) Squat"
    .replace(/^\s*(?:\d{1,2}\s+-|\(\d{1,2}\))\s+(?=[A-Za-z])/, '')
    .replace(/^\s*(?:[a-z]\)|[a-h]\.)\s+(?=[A-Za-z])/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const headingText = (s) => s.replace(/\s*[:.\-]+\s*$/, '').trim();

/** Where the numbers start: the name is what comes before. */
function splitName(piece) {
  let s = piece.replace(FILLER, '');
  let level = '';
  // "Gripper (Trainer)", "Gripper (#1)"
  const inBrackets = s.match(/\(\s*(#\s?(?:0\.5|[1-4](?:\.5)?)|guide|sport|trainer)\s*\)/i);
  if (inBrackets) {
    level = levelOf(inBrackets[1].replace(/\s+/g, ''));
    s = (s.slice(0, inBrackets.index) + ' ' + s.slice(inBrackets.index + inBrackets[0].length)).replace(/\s+/g, ' ').trim();
  }
  const lv = level ? null : s.match(/(?:^|[\s(])#\s?(0\.5|[1-4](?:\.5)?)(?=$|[\s),:\-])/);
  if (lv) {
    level = `#${lv[1]}`;
    s = (s.slice(0, lv.index) + ' ' + s.slice(lv.index + lv[0].length)).trim();
  }
  // "Barbell Curl x 12": the x belongs to the numbers
  // "1-Arm DB Row", "2 Hand Pinch": a number at the start that is part of the name
  const lead = s.match(/^(?:1|2)[\s-]*(?:arm|hand|leg)(?:ed)?\b/i);
  let at = lead ? s.slice(lead[0].length).search(/\d|@/) : s.search(/\d|@/);
  if (lead && at >= 0) at += lead[0].length;
  if (at > 0 && /\sx\s*$/i.test(s.slice(0, at))) at = s.slice(0, at).search(/x\s*$/i);
  let name = (at < 0 ? s : s.slice(0, at)).replace(/[\s:,\-=|]+$/, '').trim();
  const scheme = at < 0 ? '' : s.slice(at);
  // A level written as a word: "Gripper Trainer 3x20", "Trainer 5x10"
  const words = name.split(/\s+/);
  const last = words[words.length - 1]?.toLowerCase();
  if (!level && LEVEL_WORDS.includes(last) && (words.length === 1 || /gripper|coc|crush/i.test(name))) {
    level = levelOf(last);
    name = words.slice(0, -1).join(' ');
  }
  if (level && (!name || /^(?:coc|gripper|grippers|captains? of crush|crush)$/i.test(name))) name = 'Gripper';
  return { name, scheme, level };
}

const isRealName = (name) => name.toLowerCase().split(/[^a-z']+/).some((w) => w && !NON_NAME.has(w));

/** Splits one line into the exercises on it: "Squat 5x5 @ 120, Leg Press 3x10 @ 200". */
function segments(line, book, lineName = '') {
  // A decimal comma ("92,5") is part of the number, not a break between exercises.
  line = line.replace(/(\d{2,}),(\d{1,2})(?![\d,x%])/gi, '$1.$2');
  const pieces = line.split(/\s*;\s*|\s+\/\s+|\s+\|\s+|,\s*|\s+(?:super[\s-]*set(?:ted)?|paired|alternat(?:e|ed|ing))\s+with\s+/i).filter((p) => p.trim());
  const out = [];
  let lastName = lineName;
  for (const raw of pieces) {
    let piece = raw.trim().replace(/[.!]+$/, '');
    // "work up to a heavy 3": a warm-up ramp, not a set to log. Keep its lift for what follows.
    const ramp = piece.match(/\b(?:work(?:ing)?\s+up\s+to|build(?:ing)?\s+(?:up\s+)?to|ramp(?:ing)?\s+(?:up\s+)?to|warm[\s-]*up)\b/i);
    if (ramp) {
      const nm = piece.slice(0, ramp.index).replace(FILLER, '').replace(/[\s:,\-]+$/, '').trim();
      if (nm && isRealName(nm)) lastName = nm;
      continue;
    }
    const startsThen = /^then\b/i.test(piece);
    const split = splitName(piece);
    const { scheme, level } = split;
    // "Lat pulldowns OR pullups": the first choice
    const name = split.name.split(/\s+or\s+/i)[0].trim();
    if (name && isRealName(name) && (hasScheme(scheme) || level || /\d/.test(scheme))) {
      out.push({ name, text: scheme, level });
      lastName = name;
      continue;
    }
    if (!name || !isRealName(name)) {
      // Name after the numbers: "4 sets of 8 on the squat", "3 sets of 12 hip thrusts"
      if (hasScheme(scheme)) {
        const tail = scheme.replace(/^[\d\s.,x*%@+-]*(?:sets?|reps?)?\s*(?:of|x)?\s*[\d\s.,+-]*(?:reps?)?\s*/i, '')
          .replace(/^(?:on|of|for|with)\s+(?:the\s+)?/i, '').replace(/[.!]+$/, '').trim();
        if (tail && isRealName(tail)) {
          const r = resolveName(tail, book);
          if (r.known && r.sure) {
            out.push({ name: tail, text: scheme.slice(0, scheme.length - tail.length), level });
            lastName = tail;
            continue;
          }
        }
      }
      if (startsThen || (!out.length && hasScheme(scheme)) || (level && !out.length)) {
        out.push({ name: level && !lastName ? 'Gripper' : lastName, text: scheme || piece, level });
        continue;
      }
      // "Bench press 4x5, 1x5+": a second group of sets of the same lift
      const SETS_X = /^\s*(\d{1,2})\s*x\s*\d+(?:\s*-\s*\d+)?\+?(?![\d.%])(?!\s*%)/i;
      if (out.length && SETS_X.test(scheme) && SETS_X.test(out[out.length - 1].text)) {
        out.push({ name: lastName, text: scheme, level });
        continue;
      }
      if (out.length) {
        out[out.length - 1].text += `, ${piece}`;
        continue;
      }
    }
    if (name && isRealName(name) && !out.length) {
      // a name with nothing to read yet (it may be on the next line)
      lastName = name;
    }
  }
  return { list: out, lastName };
}

// ----------------------------------------------------------------------------------------------------------
// Tables: tab-separated spreadsheets, CSV files and markdown tables
// ----------------------------------------------------------------------------------------------------------

function csvCells(line) {
  const cells = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

function cellsOf(line, kind) {
  if (kind === 'tab') return line.split('\t').map((c) => c.trim());
  if (kind === 'pipe') return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  return csvCells(line);
}

function columnOf(h) {
  const t = h.toLowerCase().replace(/\s+/g, ' ').trim();
  let m;
  if ((m = t.match(/^(?:week|wk|w)\.?\s*(\d+)$/))) return { kind: 'weekCol', week: Number(m[1]) };
  if (/^(?:weeks?|wk)$/.test(t)) return { kind: 'week' };
  if (/^(?:day|session|workout|day name|training day)$/.test(t)) return { kind: 'day' };
  if (/sets?\s*(?:x|×|\*)\s*reps?|^scheme$|^prescription$/.test(t)) return { kind: 'scheme' };
  if (/^set\s*(?:#|no\.?|number|order)$/.test(t)) return { kind: 'setNo' };
  if (/^sets?$/.test(t)) return { kind: 'sets', one: t === 'set' };
  if (/^units?$/.test(t)) return { kind: 'unit' };
  if (/^reps?$|^rep range$/.test(t)) return { kind: 'reps' };
  if (/^rest/.test(t)) return { kind: 'rest', unit: /min/.test(t) ? 'min' : 's' };
  if (/^(?:time|duration|hold|seconds)/.test(t)) return { kind: 'time' };
  if (/weight|load|%|1rm|intensity|^kg|^lbs?\b/.test(t)) return { kind: 'weight', unit: unitWord((t.match(/\b(kgs?|lbs?|pounds|kilos?)\b/) || [])[1]) };
  if (/exercise|movement|\blifts?\b|^name$|^exercise name$/.test(t)) return { kind: 'name' };
  return { kind: 'other' };
}

/** Finds a table in the text: the header row, its kind of separator and its columns. */
function findTable(lines) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    // a header row names its columns; "Deadlift 1x3, 3x5 @ 80%" is an exercise with commas in it
    if (hasScheme(line)) continue;
    const kinds = [];
    if (line.includes('\t')) kinds.push('tab');
    if (/^\s*\|.*\|/.test(line)) kinds.push('pipe');
    if (line.includes(',')) kinds.push('csv');
    for (const kind of kinds) {
      const cols = cellsOf(line, kind).map(columnOf);
      const has = (k) => cols.some((c) => c.kind === k);
      const known = cols.filter((c) => c.kind !== 'other').length;
      if (has('name') && known >= 2 && (has('sets') || has('reps') || has('scheme') || has('weekCol') || has('weight'))) {
        return { start: i, kind, cols };
      }
    }
  }
  return null;
}

// ----------------------------------------------------------------------------------------------------------
// The program being built
// ----------------------------------------------------------------------------------------------------------

class Builder {
  constructor(book, unit) {
    this.book = book;
    this.unit = unit;
    this.days = [];          // day names in the order they first appear
    this.items = [];         // { weeks: number[]|null, day, written, entry }
    this.weekNumbers = new Set();
    this.copies = [];        // { week, from, sets }
    this.dayRest = new Map();
    this.repeat = 0;
    this.asks = [];
    this.unsure = [];
  }

  useDay(day) {
    const d = day || 'Day 1';
    if (!this.days.includes(d)) this.days.push(d);
    return d;
  }

  addWeeks(weeks) {
    for (const w of weeks || []) this.weekNumbers.add(w);
  }

  add(written, entries, { weeks = null, day = null, rest = null, unit = '' } = {}) {
    const d = this.useDay(day);
    this.addWeeks(weeks);
    for (const e of entries) {
      const entry = { ...e };
      if (rest != null && entry.rest == null) entry.rest = rest;
      if (typeof entry.weight === 'number' && !entry.unit) {
        const u = unit || this.unit;
        if (u) entry.unit = u;
      }
      this.items.push({ weeks, day: d, written, entry });
    }
  }

  build(title) {
    let weeks = [...this.weekNumbers].sort((a, b) => a - b);
    for (const c of this.copies) if (!weeks.includes(c.week)) weeks.push(c.week);
    weeks.sort((a, b) => a - b);
    if (!weeks.length) weeks = this.repeat > 1 ? Array.from({ length: this.repeat }, (_, i) => i + 1) : [1];
    else if (this.repeat > weeks[weeks.length - 1]) {
      // "Week 1" then "Repeat for 3 weeks": weeks 2 and 3 are copies of week 1
      const only = weeks.length === 1 ? weeks[0] : 0;
      for (let w = weeks[weeks.length - 1] + 1; w <= this.repeat; w++) {
        weeks.push(w);
        if (only && !this.copies.some((c) => c.week === w)) this.copies.push({ week: w, from: only, sets: 0 });
      }
    }

    const names = new Map();
    const nameFor = (written) => {
      if (!names.has(written)) {
        const r = resolveName(written, this.book);
        names.set(written, r);
        if (r.guessed) {
          this.unsure.push(written);
          this.asks.push({ question: `Which lift is "${written}"?`, choices: r.choices || [], asWritten: tidyName(written) });
        }
      }
      return names.get(written).name;
    };

    const copyOf = new Map(this.copies.map((c) => [c.week, c]));
    const built = new Map();
    const explicit = this.weekNumbers.size > 0;
    for (const w of weeks) {
      const copy = copyOf.get(w);
      if (copy && built.has(copy.from)) {
        built.set(w, built.get(copy.from).map((d) => ({
          dayName: d.dayName,
          exercises: d.exercises.map((e) => ({ ...e, ...(copy.sets ? { sets: copy.sets } : {}) })),
        })));
        continue;
      }
      const days = [];
      for (const day of this.days) {
        const exercises = [];
        for (const it of this.items) {
          if (it.day !== day) continue;
          if (it.weeks && !it.weeks.includes(w)) continue;
          if (!it.weeks && explicit && this.repeat <= 1 && !this.hasAllWeekItems) { /* all-week item */ }
          exercises.push({ written: it.written, ...it.entry });
        }
        if (exercises.length) days.push({ dayName: day, exercises });
      }
      built.set(w, days);
    }

    const program = {
      name: title || (weeks.length > 1 ? `${weeks.length}-Week Program` : 'Imported Program'),
      weeks: weeks.filter((w) => built.get(w)?.length).map((w) => ({
        weekNumber: w,
        days: built.get(w).map((d, di) => ({
          dayName: d.dayName,
          routine: {
            name: d.dayName,
            exercises: d.exercises.map((e, ei) => {
              const out = { id: makeId(`${w}|${di}|${ei}|${e.written}`), name: nameFor(e.written), sets: e.sets ?? 1 };
              if (e.hold == null) out.reps = e.reps ?? '';
              out.weight = e.weight ?? '';
              if (e.unit && typeof out.weight === 'number') out.unit = e.unit;
              out.rest = e.rest ?? this.dayRest.get(d.dayName) ?? DEFAULT_REST;
              if (e.hold != null) out.durationSeconds = e.hold;
              return out;
            }),
          },
        })),
      })),
    };
    return program;
  }
}

/** Short ids like the AI gives: 8 letters and digits, the same every time for the same program. */
function makeId(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let x = h >>> 0;
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += abc[x % 36];
    x = Math.imul(x ^ (x >>> 13), 2654435761) >>> 0;
    x = (x + i * 7919) >>> 0;
  }
  return id;
}

// ----------------------------------------------------------------------------------------------------------
// Reading
// ----------------------------------------------------------------------------------------------------------

function readTable(lines, table, b) {
  const { start, kind } = table;
  let { cols } = table;
  let week = null;
  let day = null;
  // A "Set" column counting 1, 2, 3 down the rows of one exercise is the set's number: each row is one set.
  const setJ = cols.findIndex((c) => c.kind === 'sets' && c.one);
  const nameJ = cols.findIndex((c) => c.kind === 'name');
  if (setJ >= 0 && nameJ >= 0) {
    const rows = lines.slice(start + 1).filter((l) => l.trim()).map((l) => cellsOf(l, kind));
    if (rows.some((r, k) => k > 0 && r[nameJ] && r[nameJ] === rows[k - 1][nameJ] && Number(r[setJ]) === Number(rows[k - 1][setJ]) + 1)) {
      cols = cols.map((c, j) => (j === setJ ? { kind: 'setNo' } : c));
    }
  }
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (kind === 'pipe' && /^[\s|:\-]+$/.test(line)) continue;
    if (kind === 'tab' && !line.includes('\t')) continue;
    if (kind === 'pipe' && !line.trim().startsWith('|')) continue;
    const cells = cellsOf(line, kind);
    const get = (k) => cols.map((c, j) => (c.kind === k ? cells[j] ?? '' : null)).filter((v) => v != null);
    const weekCell = get('week')[0];
    const dayCell = get('day')[0];
    if (weekCell) { const n = weekCell.match(/\d+/); if (n) week = Number(n[0]); }
    if (dayCell) day = /^\d+$/.test(dayCell.trim()) ? `Day ${dayCell.trim()}` : headingText(dayCell);
    const name = (get('name')[0] || '').trim();
    if (!name) continue;
    // "DAY 1" or "Week 2" on a row of its own, with the other cells empty
    if (cells.every((c, j) => j === cols.findIndex((x) => x.kind === 'name') || !c)) {
      const wl = name.match(WEEK_LINE);
      if (wl && !wl[3].trim()) { week = Number(wl[1]); continue; }
      if (isDayLabel(headingText(name)) && !hasScheme(name)) { day = headingText(name); continue; }
    }
    const { name: nm, level } = splitName(name);
    const written = nm || name;

    const weightCol = cols.find((c) => c.kind === 'weight');
    const colUnit = unitWord(get('unit')[0]) || weightCol?.unit || '';
    const restCell = get('rest')[0];
    const rest = restCell ? readRest(restCell, cols.find((c) => c.kind === 'rest').unit) : null;

    const readCells = (schemeText, weightText) => {
      let entries;
      if (schemeText && hasScheme(schemeText)) entries = readScheme(schemeText, { level }).entries;
      else {
        const sets = get('setNo').length ? 1 : Number((get('sets')[0] || '').match(/\d+/)?.[0] || 0) || 1;
        const repsCell = (get('reps')[0] || '').trim().toLowerCase();
        let reps = '';
        if (/^(?:max|amrap|failure|to failure)/.test(repsCell)) reps = 'AMRAP';
        else if (/^\d+\s*[-–]\s*\d+$/.test(repsCell)) reps = repsCell.replace(/\s*[-–]\s*/, '-');
        else if (/^\d+\+$/.test(repsCell)) reps = repsCell;
        else if (/^\d+$/.test(repsCell)) reps = Number(repsCell);
        else if (repsCell) {
          const s = readScheme(`1x${repsCell}`).entries[0];
          reps = s?.reps ?? '';
          if (s?.hold) entries = [{ sets, hold: s.hold }];
        }
        entries = entries || [{ sets, reps }];
      }
      const timeCell = get('time')[0];
      if (timeCell) entries = entries.map((e) => { const { reps, ...r } = e; return { ...r, hold: readHold(timeCell) }; });
      if (weightText != null && weightText.trim()) {
        const lvl = levelOf(weightText);
        const w = lvl ? { weight: lvl } : readWeight(` ${weightText.toLowerCase().replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')} `);
        entries = entries.map((e) => ({ ...e, ...w }));
      } else if (level) entries = entries.map((e) => ({ ...e, weight: level }));
      return entries;
    };

    const weekCols = cols.map((c, j) => (c.kind === 'weekCol' ? { week: c.week, j } : null)).filter(Boolean);
    if (weekCols.length) {
      const schemeCell = get('scheme')[0] || '';
      for (const { week: w, j } of weekCols) {
        const cell = cells[j] || '';
        if (!cell.trim()) continue;
        const entries = hasScheme(cell) ? readScheme(cell, { level }).entries : readCells(schemeCell, cell);
        b.add(written, entries, { weeks: [w], day, rest, unit: colUnit });
      }
      continue;
    }
    const entries = readCells(get('scheme')[0] || '', get('weight')[0]);
    b.add(written, entries, { weeks: week != null ? [week] : null, day, rest, unit: colUnit });
  }
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const NUMBER_WORD = `(${Object.keys(NUMBER_WORDS).join('|')})`;
/** "three sets of five", "four x ten", "two sets of 12": the numbers of a scheme written as words. */
function schemeWords(line) {
  const n = (w) => String(NUMBER_WORDS[w.toLowerCase()]);
  // "four x ten" and "five by five" only after a lift's name, so a title like "Five by Five" stays as written
  const named = /^\s*\S/.test(line.replace(new RegExp(`^\\s*${NUMBER_WORD}\\s+(?:x|by)\\b.*$`, 'i'), ''));
  const between = named ? 'x|by' : '(?!)';
  return line
    .replace(new RegExp(`\\b${NUMBER_WORD}(\\s+(?:sets?|reps?|rounds?|${between})\\b)`, 'gi'), (all, w, rest) => n(w) + rest)
    .replace(new RegExp(`(\\b(?:sets?\\s+of|reps?\\s+of|${between})\\s+)${NUMBER_WORD}\\b`, 'gi'), (all, lead, w) => lead + n(w));
}
const FIELD_LINE = /^(?:sets?|reps?|rest|weight|load|tempo|rpe|rir|time|duration|hold|notes?)\s*:/i;

/**
 * Lines written in shorthand, put the long way before reading:
 *   "W1D1 - Squat"  -> "Week 1" + "Day 1 - Squat"
 *   "Week One", "Wk 3" -> "Week 1", "Week 3"
 *   a card with one field per line ("Incline Press" / "Sets: 4" / "Reps: 8-10" / "Rest: 90 sec") -> one line
 */
function tidyLines(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let line = schemeWords(lines[i]);
    const bare = line.replace(/^\s*#{1,6}\s+|\*\*|__/g, '').trim();
    const wd = bare.match(/^(?:w|wk)\.?\s*(\d+)\s*[-/,.]?\s*(?:d|day)\s*(\d+)\b\s*[:\-]?\s*(.*)$/i);
    if (wd) {
      out.push(`Week ${wd[1]}`);
      const rest = wd[3].trim();
      out.push(rest ? `Day ${wd[2]}${hasScheme(rest) ? ':' : ' -'} ${rest}` : `Day ${wd[2]}`);
      continue;
    }
    const ww = bare.match(/^(?:weeks?|wks?)\.?\s+([a-z]+)\b(.*)$/i);
    if (ww && NUMBER_WORDS[ww[1].toLowerCase()]) line = `Week ${NUMBER_WORDS[ww[1].toLowerCase()]}${ww[2]}`;
    else if (/^wks?\.?\s*\d/i.test(bare)) line = bare.replace(/^wks?\.?\s*/i, 'Week ');
    // Spanish: "Semana 2" is "Week 2"
    else if (/^semanas?\s*\d+\s*:?$/i.test(bare)) line = bare.replace(/^semanas?\s*/i, 'Week ').replace(/:$/, '');
    // "d1", "D2:" on its own: a day
    const dn = bare.match(/^d\s?(\d{1,2})\s*:?$/i);
    if (dn) line = `Day ${dn[1]}`;
    // "Warm-up: bar x 10, 135 x 5" then "Working: 3x5 @ 225" under a lift's name: the working sets are the lift's
    const work = bare.match(/^(?:working|work)(?:\s*sets?)?\s*:\s*(.+)$/i);
    if (work && hasScheme(work[1])) {
      if (out.length && /^\s*warm[\s-]*ups?(?:\s*sets?)?\s*:/i.test(out[out.length - 1])) out.pop();
      line = work[1].trim();
    }
    // a card: a name line, then its fields one per line
    const fields = [];
    for (let j = i + 1; j < lines.length && FIELD_LINE.test(lines[j].trim()); j++) fields.push(lines[j].trim());
    if (fields.length && fields.some((f) => /^(?:sets?|reps?)\s*:/i.test(f)) && line.trim() && !FIELD_LINE.test(line.trim())) {
      out.push(`${line.trim()} | ${fields.join(' | ')}`);
      for (let k = 0; k < fields.length; k++) out.push('');
      i += fields.length;
      continue;
    }
    out.push(line);
  }
  return out;
}

const WEEK_LINE = /^weeks?\s*(\d+)(?:\s*(?:-|to|through|thru|&|and)\s*(\d+))?\b\s*(.*)$/i;

const TIMED = /^[a-z][a-z' ()/-]{1,40}?\s+\d+(?:\.\d+)?\s*(?:min|mins|minutes|sec|secs|seconds|s)\.?$/i;
const COUNT_UNIT = /^(m|meters?|metres?|ft|feet|yds?|yards?|cals?|calories|s|secs?|seconds?|mins?|minutes?)\b\s*/i;

/**
 * An exercise written count first: "10 Burpees", "15 Kettlebell Swings @ 24 kg", "400m Run", "20 Cal Row".
 * Read only when the name is a lift the app or the parser knows, or inside a circuit or an EMOM.
 */
function countName(text, book, anyName) {
  const m = String(text).trim().match(/^(\d+(?:\s*-\s*\d+)?)\s*(?:x\s+)?(?:reps?\s+(?:of\s+)?)?([a-z][a-z'’ ()/.-]*?)\s*(?:(?:@|\bwith\b|\bat\b)\s*(.+))?[.!]?$/i);
  if (!m) return null;
  let name = m[2].trim();
  let entry;
  const u = name.match(COUNT_UNIT);
  if (u) {
    name = name.slice(u[0].length).trim();
    const unit = u[1].toLowerCase();
    if (/^(s|secs?|seconds?|mins?|minutes?)$/.test(unit)) entry = { hold: seconds(num(m[1]), unit) };
    else if (/^cal/.test(unit)) entry = { reps: `${m[1]} cal` };
    else entry = { reps: distance(m[1], unit) };
  } else entry = { reps: /-/.test(m[1]) ? m[1].replace(/\s+/g, '') : Number(m[1]) };
  if (!name || !isRealName(name) || name.split(/\s+/).length > 5) return null;
  if (isDayLabel(name) || /\b(?:weeks?|days?|program|plan|split(?!\s+squats?)|block|phase)\b/i.test(name)) return null;
  if (!anyName) {
    const r = resolveName(name, book);
    if (!(r.known && r.sure)) return null;
  }
  if (m[3]) Object.assign(entry, readWeight(` ${m[3].toLowerCase()} `));
  return { name, entry };
}

function readLines(lines, b, { title }) {
  let day = null;
  let weekCtx = null;
  let pending = '';
  let skipping = false;
  let rounds = 0;
  // "Smolov Jr - Bench": a lift in the title is the lift of lines that name none ("Monday: 6x6 @ 70%")
  let titleLift = '';
  if (title.text) {
    for (const part of title.text.split(/\s+-\s+|:\s+/).reverse()) {
      const r = resolveName(part.trim(), b.book);
      if (r.known && r.sure && !isDayLabel(part.trim())) { titleLift = part.trim(); break; }
    }
  }
  const next = (i) => {
    for (let j = i + 1; j < lines.length; j++) if (lines[j].trim()) return stripMarks(lines[j]);
    return '';
  };
  const schemeOnly = (s) => {
    const t = s.replace(WEEK_LINE, '$3').replace(/^\s*\([^)]*\)\s*:?\s*/, '');
    if (!hasScheme(t)) return false;
    const { name } = splitName(t.replace(/^[\s:]+/, ''));
    return !name || !isRealName(name);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) { rounds = 0; continue; }
    let line = stripMarks(raw);
    if (!line) continue;
    if (i === title.line) continue;

    // Spanish lift names and words on an exercise line: "Sentadilla 4x8 @ 80 kg", "Plancha 3x45 segundos"
    const es = spanishWords(line);
    if (es !== line && hasScheme(es)) line = es;
    // "Finisher: 100 Kettlebell Swings", "Accessories: Curls 3x12"
    const sec = line.match(/^(?:finishers?|accessor(?:y|ies)|assistance|conditioning|core(?:\s+work)?|metcon|supplementa(?:l|ry)|optional|extras?|bonus)\s*:\s*(.*\d.*)$/i);
    if (sec) line = sec[1].trim();

    // "Superset (3 rounds):", "Giant set x 3:", "Tri-set of 4": the lines under it are done that many times
    const grp = line.match(/^(?:super\s*-?\s*set|giant\s*-?\s*set|tri\s*-?\s*set|circuit)\s*(?:x\s*|of\s*|[(:]\s*)?(\d+)\s*(?:rounds?|sets?|times)?\s*\)?\s*:?$/i);
    if (grp) { rounds = Number(grp[1]); continue; }
    // "3 rounds:", "4 Rounds For Time", "Circuit x 3": the lines under it are done that many times
    const rd = line.match(/(\d+)\s*(?:x\s*)?(?:rounds?|circuits?)\b|\b(?:rounds?|circuits?)\s*(?:x|of)?\s*(\d+)\b/i);
    if (rd) {
      const others = line.replace(rd[0], ' ').toLowerCase().split(/[^a-z]+/).filter(Boolean)
        .filter((w) => !['of', 'for', 'time', 'the', 'following', 'circuit', 'rounds', 'round', 'x', 'complete', 'do', 'perform', 'total', 'rest', 'between'].includes(w));
      if (!others.length && !/\d+\s*(?:x|sets?)\s*\d/i.test(line.replace(rd[0], ' '))) {
        rounds = Number(rd[1] || rd[2]);
        continue;
      }
    }

    // "EMOM 10 min: 3 Power Cleans @ 135", "E2MOM x 6: 2 Front Squats @ 225"
    const emom = line.match(/^e(\d*)mom\s*(?:x\s*)?(\d+)\s*(min(?:ute)?s?|rounds?)?\s*[:\-]\s*(.+)$/i);
    if (emom) {
      const every = Number(emom[1] || 1);
      const sets = emom[3] && /^min/i.test(emom[3]) ? Math.max(1, Math.floor(Number(emom[2]) / every)) : Number(emom[2]);
      const cn = countName(emom[4], b.book, true);
      if (cn) { b.add(cn.name, [{ ...cn.entry, sets }], { weeks: weekCtx, day }); continue; }
      const { list } = segments(emom[4], b.book, pending);
      for (const s of list) {
        const { entries } = readScheme(s.text, { level: s.level });
        if (entries.length) b.add(s.name, entries.map((e) => ({ ...e, sets })), { weeks: weekCtx, day });
      }
      continue;
    }

    // "10 Burpees", "15 Kettlebell Swings @ 24 kg", "400m Run": the count comes before the name
    const cn = countName(line, b.book, rounds > 0);
    if (cn) {
      b.add(cn.name, [{ ...cn.entry, sets: rounds || 1 }], { weeks: weekCtx, day });
      continue;
    }

    // Weeks: "Week 1", "Weeks 1-4", "Week 1 - Day 2", "Week 2: Same as week 1", "Week 1: 65% x 5, 75% x 5"
    const wk = line.match(WEEK_LINE);
    if (wk) {
      const from = Number(wk[1]);
      const to = wk[2] ? Number(wk[2]) : from;
      const weeks = [];
      for (let w = from; w <= to && w - from < 60; w++) weeks.push(w);
      let rest = wk[3].replace(/^\s*\([^)]*\)\s*/, '').replace(/^(?:of\s+|\/\s*)\d+\b\s*/i, '').trim();
      const same = rest.match(/same\s+as\s+week\s*(\d+)/i);
      if (same) {
        const sets = rest.match(/(\d+)\s*sets?\s*(?:each|per|for each|of each|on each|across)/i) || rest.match(/(?:but|with|only)\s+(\d+)\s*sets?\b/i);
        for (const w of weeks) b.copies.push({ week: w, from: Number(same[1]), sets: sets ? Number(sets[1]) : 0 });
        continue;
      }
      rest = rest.replace(/^[\s:,.\-]+/, '').trim();
      const dayPart = rest.match(/^(day\s*\d+|day\s+[a-z]\b|[a-z]+day\b)(.*)$/i);
      if (!rest || (dayPart && !hasScheme(rest))) {
        weekCtx = weeks;
        b.addWeeks(weeks);
        pending = '';
        skipping = false;
        if (dayPart) day = b.useDay(headingText(rest));
        continue;
      }
      if (hasScheme(rest)) {
        const { list } = segments(rest, b.book, pending);
        for (const s of list) {
          const nm = /^(?:bbb|boring but big|fsl|first set last|back[\s-]*offs?|backoff|volume|bbs)$/i.test(s.name) ? pending || s.name : s.name;
          const { entries, rest: r } = readScheme(s.text, { level: s.level });
          b.add(nm, entries, { weeks, day, rest: r });
        }
        continue;
      }
    }

    // Weeks written along one lift: "Squat: Week 1 3x10 @ 60%, Week 2 3x8 @ 65%, Week 3 3x6 @ 70%"
    const along = line.match(/^([^\d:]{2,40}?)\s*(?::|\s-\s)\s*((?:wk|week)s?\s*\d+\b.*)$/i);
    if (along && hasScheme(along[2])) {
      const lift = along[1].trim();
      for (const part of along[2].split(/[,;|]\s*(?=(?:wk|week)s?\s*\d)/i)) {
        const m = part.match(/^(?:wk|week)s?\s*(\d+)(?:\s*(?:-|to)\s*(\d+))?\s*[:\-=]?\s*(.*)$/i);
        if (!m) continue;
        const weeks = [];
        for (let w = Number(m[1]); w <= Number(m[2] || m[1]) && weeks.length < 60; w++) weeks.push(w);
        const { entries, rest: r } = readScheme(m[3]);
        if (entries.length) b.add(lift, entries, { weeks, day, rest: r });
      }
      continue;
    }

    if (WARMUP.test(line)) {
      skipping = !/[:\-]\s*\S/.test(line) && !hasScheme(line);
      continue;
    }

    // "Repeat for 4 weeks", "Run this for 6 weeks"
    const rep = line.match(/^(?:repeat|run|do|follow|perform)\b.*?\bfor\s+(\d+)\s+weeks?\b/i) || line.match(/^(?:repeat|run)\s+(?:this\s+)?(\d+)\s+(?:times|weeks)/i);
    if (rep) { b.repeat = Math.max(b.repeat, Number(rep[1])); continue; }

    // "All weights in kg": the page's unit, read once for the whole page, not a day or an exercise
    if (PAGE_UNIT_LINE.test(line)) continue;

    // "Rest 60-90 seconds between supersets.", "(rest 1:30 between all sets)"
    const restLine = line.replace(/^\(\s*(rest\b[^()]*)\)\.?$/i, '$1');
    if (/^rest\b/i.test(restLine) && !hasScheme(restLine.replace(/^rest\b/i, ''))) {
      const r = readRest(restLine.replace(/^rest\w*\s*[:=-]?\s*/i, ''));
      if (r != null && /\d/.test(line)) b.dayRest.set(b.useDay(day), r);
      continue;
    }
    if (/^(?:rest|off|recovery)(?:\s+day)?\s*[.!]?$/i.test(line)) continue;

    // "Exercise: Axle Deadlift | Sets: 5 | Reps: 3 | Weight: 405 lb"
    // and the same with the name first: "Barbell Squat - Sets: 3, Reps: 8-10", "Plank - Sets: 3, Hold: 30 seconds"
    const labelled = (/\b(?:exercise|lift|movement)\s*:/i.test(line) && /\b(?:sets?|reps?)\s*:/i.test(line))
      || (/\bsets?\s*:\s*\d/i.test(line) && /\b(?:reps?|hold|time|duration)\s*:/i.test(line));
    if (labelled) {
      const fields = {};
      const LABEL = /\b(exercise|lift|movement|sets?|reps?|weight|load|rest|time|duration|hold|tempo|rpe|rir|notes?)\s*:\s*([^,|;]*)/gi;
      let first = -1;
      for (const m of line.matchAll(LABEL)) {
        if (first < 0) first = m.index;
        fields[m[1].toLowerCase().replace(/s$/, '').replace(/^rep$/, 'reps').replace(/^set$/, 'sets')] = m[2].trim();
      }
      if (fields.reps == null && fields.rep != null) fields.reps = fields.rep;
      if (fields.sets == null && fields.set != null) fields.sets = fields.set;
      const before = first > 0 ? line.slice(0, first).replace(/[\s:,\-|]+$/, '').trim() : '';
      const nameF = fields.exercise || fields.lift || fields.movement || before;
      const { name: nm, level } = splitName(nameF);
      const sets = Number((fields.sets || '1').match(/\d+/)?.[0] || 1);
      let entry = { sets };
      const timeF = fields.time || fields.duration || fields.hold;
      if (timeF) entry.hold = readHold(timeF);
      else {
        const r = readScheme(`${sets}x${fields.reps || ''}`).entries[0];
        entry = r ? { ...r } : { sets, reps: '' };
      }
      const wf = fields.weight || fields.load || '';
      if (wf) Object.assign(entry, levelOf(wf) ? { weight: levelOf(wf) } : readWeight(` ${wf.toLowerCase()} `));
      else if (level) entry.weight = level;
      const restF = fields.rest ? readRest(fields.rest) : null;
      b.add(nm || nameF, [entry], { weeks: weekCtx, day, rest: restF });
      continue;
    }

    // "Mon: Squat 5x5 @ 120, Leg Press 3x10 @ 200", "A: Squat 3x5; Bench 3x5"
    const inline = line.match(/^([^:]{1,30}?)\s*:\s*(.+)$/) || line.match(/^(\S+(?:\s+\S+)?)\s+-\s+(.+)$/);
    if (inline && isDayLabel(inline[1].trim()) && hasScheme(inline[2])) {
      day = b.useDay(headingText(inline[1]));
      pending = '';
      skipping = false;
      line = inline[2];
    } else if (!hasScheme(line) && !TIMED.test(line)) {
      // Not an exercise line: a heading, a lift whose sets are on the next line, a section label, or prose.
      const nxt = next(i);
      const lift = resolveName(headingText(line), b.book);
      if (SECTION.test(line)) {
        if (/all\s+weeks|every\s+week|each\s+week/i.test(line)) weekCtx = null;
        skipping = false;
        continue;
      }
      const dayColon = line.match(/^(day\s*\d+|day\s+[a-z]\b|[a-z]+day\b)\s*[:\-]\s*(.+)$/i);
      if (dayColon && DAY_LABEL.test(dayColon[1])) {
        day = b.useDay(headingText(line));
        const r = resolveName(headingText(dayColon[2]), b.book);
        pending = r.known && r.sure ? headingText(dayColon[2]) : '';
        skipping = false;
        continue;
      }
      if (nxt && schemeOnly(nxt) && line.split(' ').length <= 6 && !isDayLabel(headingText(line))) {
        pending = headingText(line);
        continue;
      }
      const short = line.split(' ').length <= 7 && !/[.?!]$/.test(line) && !/[.?!]\s/.test(line);
      const looksDay = isDayLabel(headingText(line)) || DAY_WORD.test(line)
        || /^(?:day\s*\d+|week\s*\d+|session\s*\d+|workout\s*[a-z0-9])\b/i.test(line);
      const nextIsExercise = nxt && (hasScheme(nxt) || /^warm/i.test(nxt)) && !WEEK_LINE.test(nxt);
      if (short && (looksDay || (nextIsExercise && !(lift.known && lift.sure && nxt && schemeOnly(nxt))))) {
        if (looksDay || nextIsExercise) {
          day = b.useDay(headingText(line));
          pending = '';
          skipping = false;
          continue;
        }
      }
      continue; // prose
    }

    if (skipping) continue;
    if (/^(?:warm[\s-]*up|ramp)/i.test(line)) continue;

    // A coach's sentence ("Go 2 reps short of failure on the last set.") is not an exercise unless it names a lift
    const sentence = /[.!]$/.test(line) && line.split(/\s+/).length >= 5;
    const { list } = segments(line, b.book, pending || titleLift);
    for (const s of list) {
      const nm = /^(?:bbb|boring but big|fsl|first set last|back[\s-]*offs?|backoff)$/i.test(s.name) && pending ? pending : s.name;
      if (!nm) continue;
      // ("Sqaut: 3 x 3 (85%)!" ends like a sentence, but it is the lift's name and numbers: a typo there still counts.
      // "Stop 1 rep before failure on the last set." is a sentence: "Stop" is no typo of "Stone".)
      if (sentence && nm !== pending) {
        const r = resolveName(nm, b.book);
        // (on a whole day written on one line, each exercise opens after a ";" or ",")
        const after = String(s.text).toLowerCase().match(/[a-z]{2,}/g) || [];
        const at = line.toLowerCase().indexOf(nm.toLowerCase());
        const opens = at === 0 || (at > 0 && /[;,:]\s*$/.test(line.slice(0, at)));
        const numbersOnly = opens && after.filter((w) => !NON_NAME.has(w)).length <= 2;
        if (!(r.known && (r.sure || numbersOnly))) continue;
      }
      let { entries, rest } = readScheme(s.text, { level: s.level });
      if (!entries.length) continue;
      // inside "3 rounds:", a line with no sets of its own ("Plank 30s") is done each round
      if (rounds && !/\d\s*(?:x|sets?|rounds?)\b|\bof\b/i.test(s.text)) entries = entries.map((e) => ({ ...e, sets: rounds }));
      b.add(nm, entries, { weeks: weekCtx, day, rest });
    }
  }
}

/** The program's name: its first line, when that line is a title and not a day, a week or an exercise. */
function findTitle(lines, book, tableStart = -1) {
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    if (i === tableStart) return { text: '', line: -1 };
    const line = stripMarks(lines[i]);
    const h = headingText(line);
    // a warm-up line at the top is not the program's name
    if (WARMUP.test(line)) return { text: '', line: -1 };
    // nor is "All weights in kg" or "Rest 90 seconds between sets." at the top: the name may come after them
    if (PAGE_UNIT_LINE.test(line)) continue;
    if (/^\(?\s*rest\b.*\d.*\bbetween\b[^()]*\)?\.?$/i.test(line)) continue;
    // "Day 1" or "Monday" opens the program with no title; "Arm Day" or "Leg Day" is the program's name.
    // "Full Body A" or "Arms" over a list with no other day in it is the workout's name, not a day of it.
    if (isDayLabel(h) && /^(?:upper|lower|push|pull|legs?|full\s*body|arms?|chest|back|shoulders?)\b/i.test(h) && !hasScheme(line)
      && !lines.slice(i + 1).some((l) => { const x = stripMarks(l); return x && !hasScheme(x) && (isDayLabel(headingText(x)) || WEEK_LINE.test(x)); })
      && !lines.slice(i + 1).some((l) => { const x = stripMarks(l).match(/^([^:]{1,30}?)\s*:\s*(.+)$/); return x && isDayLabel(x[1].trim()); })) {
      return { text: h, line: i };
    }
    if (WEEK_LINE.test(line) || (isDayLabel(h) && !/^[a-z]+\s+day$/i.test(h))) return { text: '', line: -1 };
    // "Push Day" with "Pull Day" and "Leg Day" below it: the first day, not the program's name
    if (/^[a-z]+\s+day$/i.test(h) && !/^rest\s+day$/i.test(h)
      && lines.slice(i + 1).some((l) => { const x = headingText(stripMarks(l)); return x && !hasScheme(x) && /^[a-z]+\s+day$/i.test(x) && !/^(?:rest|off)\s+day$/i.test(x); })) {
      return { text: '', line: -1 };
    }
    const inline = line.match(/^([^:]{1,30}?)\s*:\s*(.+)$/);
    if (inline && DAY_LABEL.test(inline[1].trim())) return { text: '', line: -1 };
    if (/^(?:d[ií]a\s*\d+|day\s*\d+|session\s*\d+|workout\s*[a-z0-9]\b)/i.test(line)) return { text: '', line: -1 };
    if (/\bsets?\s*:\s*\d/i.test(line)) return { text: '', line: -1 };
    if (hasScheme(line)) {
      // "StrongLifts-style 5x5" over a blank line: a title that happens to hold numbers
      const { name } = splitName(line);
      const blankAfter = i + 1 < lines.length && !lines[i + 1].trim();
      if (blankAfter && name && !resolveName(name, book).known && !/[@%]/.test(line)) return { text: h, line: i };
      // "Upper/Lower x2": a title that ends in a count, not a lift done twice
      // ("Dumbbell RDL: 3  x  8" is a lift: a number comes before its "x 8")
      if (/\sx\s*\d+$/i.test(line) && !/\d\s*$/.test(line.replace(/\sx\s*\d+$/i, '')) && !hasScheme(line.replace(/\sx\s*\d+$/i, '')) && !resolveName(line.replace(/\sx\s*\d+$/i, ''), book).known) {
        return { text: h, line: i };
      }
      return { text: '', line: -1 };
    }
    const nxt = lines.slice(i + 1).find((l) => l.trim());
    if (nxt && !hasScheme(nxt) && resolveName(h, book).known && /^\s*(?:\d+\s*(?:sets?|x))/i.test(stripMarks(nxt))) return { text: '', line: -1 };
    return { text: h, line: i };
  }
  return { text: '', line: -1 };
}

/** Finds a name in the original text with its own dashes: " - " here may be "–" or "—" there. */
function restoreDashes(name, original) {
  if (!name || !/ - /.test(name) || !/[–—−]/.test(original)) return name;
  const pattern = name.split(' - ').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*[-–—−]\\s*');
  const m = original.match(new RegExp(pattern));
  return m ? m[0] : name;
}

/** Finds a name in the original text with its own apostrophes: "'" here may be "’" there ("Coach Mike’s Program"). */
function restoreQuotes(name, original) {
  if (!name || !/'/.test(name) || !/[‘’]/.test(original)) return name;
  const pattern = name.split("'").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join("['‘’]");
  const m = original.match(new RegExp(pattern));
  return m ? m[0] : name;
}

/**
 * Reads a program.
 * @param {string} text  the program as pasted, or the text of a .txt / .csv file
 * @param {object} [options]
 * @param {string[]} [options.exercises]  the app's exercise names (Aurochs passes its own list)
 * @param {string} [options.unit]  a unit to use when the page gives none (left out: no unit, like the AI)
 * @returns {{ program: object, check: { sure: boolean, reasons: string[] }, asks: object[] }}
 */
export function readProgram(text, options = {}) {
  const clean = normalise(text);
  const lines = tidyLines(clean.split('\n'));
  const book = options.book || buildNameBook(options.exercises);
  const b = new Builder(book, pageUnit(clean) || unitWord(options.unit));
  const table = findTable(lines);
  const title = findTitle(lines, book, table ? table.start : -1);
  // "PROGRAM: Off-Season Strength", "🔥 Strength A/B 🔥"
  title.text = title.text.replace(/[\s\p{Extended_Pictographic}\p{So}\uFE0F\u200D]+$/u, '')
    .replace(/^(?:program(?:me)?|plan|title|name|routine)\s*:\s*(?=\S)/i, '').trim();
  if (table) {
    readLines(lines.slice(0, table.start), b, { title });
    readTable(lines, table, b);
    const labelRow = (l) => { const c = cellsOf(l, table.kind); return c.length > 1 && (isDayLabel(headingText(c[0])) || WEEK_LINE.test(c[0])); };
    const after = lines.slice(table.start + 1).findIndex((l, j) => j > 0 && l.trim() && !cellsOf(l, table.kind).some((c, k) => k > 0 && c) && !labelRow(l));
    if (after > 0) readLines(lines.slice(table.start + 1 + after), b, { title: { line: -1 } });
  } else {
    readLines(lines, b, { title });
  }
  const program = b.build(title.text);
  // Names and day headings keep the dashes the page used ("PHASE 1 – STRENGTH", "Day 1 – Lower").
  const asWritten = (name) => restoreQuotes(restoreDashes(name, String(text ?? '')), String(text ?? ''));
  program.name = asWritten(program.name);
  for (const w of program.weeks) for (const d of w.days) { d.dayName = asWritten(d.dayName); d.routine.name = d.dayName; }
  const reasons = [];
  if (!program.weeks.length) reasons.push('No exercises with sets and reps were found.');
  for (const w of b.unsure) reasons.push(`"${w}" looks like a misspelt lift; check which one it is.`);
  return { program, check: { sure: reasons.length === 0, reasons }, asks: b.asks };
}

/** Just the program, in the shape the Aurochs AI import returns. */
export function importProgram(text, options = {}) {
  return readProgram(text, options).program;
}
