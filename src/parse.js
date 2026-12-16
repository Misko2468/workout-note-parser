import { spokenNumbers } from './spoken.js';
import { spanishWords } from './spanish.js';
import { plateSlang, repeatSlang, roundsSlang, trailingUnit } from './slang.js';
import { buildIndex, findMentions, words, GRIPPER_LEVELS } from './exercises.js';
import { tokenize, GRIPPER_NUMBERS } from './lexer.js';
import { guessExercise, suggestExercises, closestLifts, onlyCloseLift, jumbledLift, twoTypoLift, nameCost, editDistance, nextTo } from './fuzzy.js';
import { readDetails } from './details.js';
import { checkReading } from './check.js';

/*
 * How a note is read, in four steps:
 *
 * 1. Split it into lines (new lines, semicolons, "then", ends of sentences).
 * 2. Find the exercise names in each line ("deadlift", "coc", "farmers").
 *    Everything after a name, up to the next name, belongs to that exercise.
 * 3. Read the numbers in that stretch: "3x5" is sets x reps, "315x5" is weight
 *    x reps, "@ 405" is a weight, "@8" is effort, "60s" is a hold, "50ft" is a
 *    carry distance. Which reading wins depends on the kind of exercise.
 * 4. Whatever words are left over become the note ("grip gave out").
 *
 * No AI, no network, no randomness: the same note always gives the same answer.
 */

// Words that don't make a note worth keeping, and that never name an exercise.
const FILLER = new Set(['and', 'then', 'also', 'plus', 'with', 'w', 'for', 'at', 'of', 'the', 'a', 'an', 'on', 'did',
  'top', 'set', 'sets', 'backoff', 'backoffs', 'back', 'off', 'x', 'reps', 'rep', 'to', 'my', 'some', 'today', 'work',
  'working', 'heavy', 'light', 'easy', 'more', 'few', 'next', 'after', 'before', 'first', 'second', 'third', 'drop',
  'dropset', 'drop', 'added', 'used', 'extra', 'got', 'hit', 'went', 'in', 'up', 'down', 'all', 'each', 'used', 'using',
  'did', 'done', 'just', 'then', 'still', 'is', 'was', 'were', 'it', 'i', 'im', "i'm", 'again', 'same', 'weight', 'hand', 'hands', 'per']);

const NOT_A_NAME = new Set([...FILLER, 'felt', 'feel', 'good', 'great', 'bad', 'ok', 'okay', 'hard', 'tough', 'slow', 'fast',
  'grip', 'pump', 'tired', 'sore', 'pain', 'day', 'session', 'workout', 'week', 'pr', 'pb', 'rest', 'note', 'notes',
  'total', 'warmup', 'warmups', 'warm', 'left', 'right', 'both', 'bodyweight', 'bw', 'max', 'tried', 'try', 'attempt']);

const WEIGHT_UNITS = new Set(['lb', 'kg']);
const PLATE_SIZES = new Set([2.5, 5, 10, 15, 20, 25, 35, 45]);
const DIST_UNITS = new Set(['ft', 'm', 'yd']);
const ELEM_TYPES = new Set(['NUM', 'LEVEL', 'PLATES', 'BW', 'LEVELWORD']);

const isElem = (t) => !!t && ELEM_TYPES.has(t.type);

function round(n) { return Math.round(n * 100) / 100; }

/** "pull ups" and "Pull-Up" are the same words; "bench" and "Bench Press" are not. */
function sameWords(a, b) {
  if (words(a).map((w) => w.key).join(' ') === words(b).map((w) => w.key).join(' ')) return true;
  // "pullups" and "Pull-Up" are the same name, written with or without the space, dash or plural.
  const flat = (s) => words(s).map((w) => w.key).join('').replace(/[^a-z]/g, '').replace(/s$/, '');
  return flat(a).length >= 4 && flat(a) === flat(b);
}

/**
 * "curl hammer 3x10", "squat front 3x5": a two-word name typed back to front, right before the numbers. Turned
 * around only when the other order is a lift we know and this order isn't, so "felt good this morning" is left alone.
 */
function swappedNames(text, index) {
  const ws = words(text);
  for (let i = ws.length - 2; i >= 0; i--) {
    const [a, b] = [ws[i], ws[i + 1]];
    if (!/^\s+$/.test(text.slice(a.end, b.start)) || !/^\s*\d/.test(text.slice(b.end))) continue;
    if (!/^[a-z]+$/i.test(a.raw) || !/^[a-z]+$/i.test(b.raw)) continue;
    const is = (x, y) => (index.byFirst.get(x) || []).some((c) => c.keys.length === 2 && c.keys[1] === y);
    if (is(b.key, a.key) && !is(a.key, b.key)) text = `${text.slice(0, a.start)}${b.raw} ${a.raw}${text.slice(b.end)}`;
  }
  return text;
}

/**
 * "l sitt 5x15s": a lone l or r at the start is usually the left or right hand, but here it's the L of L-Sit.
 * Join it to the next word when that reads as a lift and the word alone doesn't ("l curl" stays a left-hand curl).
 */
function joinedLetterName(text, index, fuzzy) {
  const m = /^(\s*)([lr])[\s-]+([a-z]{2,})(?=\s*\d)/i.exec(text);
  if (!m || !fuzzy || fuzzy(m[3], index)) return text;
  const g = fuzzy(m[2] + m[3], index);
  if (!g || !g.exercise.name.toLowerCase().startsWith(`${m[2].toLowerCase()}-`)) return text;
  return `${m[1]}${m[2]}${m[3]}${text.slice(m[0].length)}`;
}

/**
 * "18 inch deadlft 5x5": a name that starts with a number reads as a number, so a typo in it is never tried as a lift.
 * When the words before the sets read as a lift whose own name starts with that same number, write that name in.
 * Returns the line and whether it was a typo (so the reading is marked not sure).
 */
function numberLedName(text, index, fuzzy) {
  const m = /^(\s*)(\d+)([a-z]*(?:[\s-]+[a-z][a-z&'-]*)*)(?=\s+\d|\s*$)/i.exec(text);
  if (!m || !fuzzy || !/[a-z]{3,}/i.test(m[3])) return { text, loose: false };
  const phrase = m[2] + m[3];
  const g = fuzzy(phrase, index);
  const alias = g?.alias;
  if (!alias || !alias.startsWith(m[2]) || !/^\d+\D/.test(alias) || alias.match(/^\d+/)[0] !== m[2]) return { text, loose: false };
  if (alias.toLowerCase() === phrase.toLowerCase()) return { text, loose: false };
  return { text: `${m[1]}${alias}${text.slice(m[0].length)}`, changed: true, loose: true, distance: g.distance };
}

/**
 * "axle clean and presz 4x6", "lo clean and press 3x10": a long name of three or more words with a typo in it reads
 * as pieces of shorter names ("axle", "clean"). When the words before the numbers are, word for word, a typo of one
 * lift's long name, write that name in. Marked not sure.
 */
function longNameTypo(text, index, fuzzy) {
  const m = /^(\s*)([a-z][a-z&']*(?:\s+[a-z][a-z&']*){2,5})(?=\s+\d)/i.exec(text);
  if (!m || !fuzzy) return { text, loose: false };
  const run = m[2];
  const found = findMentions(run, index);
  // Only when the run reads as two or more pieces of other names; a typo next to one name is handled as usual.
  if (found.length < 2) return { text, loose: false };
  let g = fuzzy(run, index);
  // A word spelled by sound ("aksle clean and press"): the one lift that comes close, written with its name of the
  // same words, all but the misspelled one as typed.
  if (!g) {
    const o = onlyCloseLift(run, index);
    const typed = run.toLowerCase().split(/\s+/);
    const alias = o && [o.exercise.name, ...(o.exercise.aliases || [])].find((a) => {
      const w = a.toLowerCase().split(/\s+/);
      return w.length === typed.length && w.filter((x, i) => x !== typed[i]).length === 1;
    });
    if (alias) g = { ...o, alias, loose: true };
  }
  if (!g?.alias || words(g.alias).length !== words(run).length || g.alias.toLowerCase() === run.toLowerCase()) return { text, loose: false };
  return { text: `${m[1]}${g.alias}${text.slice(m[0].length)}`, changed: true, loose: !!g.loose || found.some((f) => f.exercise.name !== g.exercise.name), distance: g.distance };
}

/**
 * "pu s h up", "hamm ercurls", "ss b squat", "leg r ase": spaces typed in the wrong places. When the words before the
 * numbers don't read as a lift as typed, take the spaces out and compare with every lift's name, also without
 * spaces. Write the name in when exactly one lift is at most one letter off and no other lift is that close.
 * Marked not sure. A lone l, r, lh or rh in front is a side, so that line is left alone ("l curl").
 */
function spacedName(text, index, fuzzy) {
  const m = /^(\s*)([a-z][a-z&']*(?:\s+[a-z][a-z&']*){1,5})(?=\s+\d)/i.exec(text);
  if (!m) return { text, loose: false };
  const run = m[2];
  const ws = run.toLowerCase().split(/\s+/);
  if (/^(?:l|r|lh|rh|x)$/.test(ws[0])) return { text, loose: false };
  const g = fuzzy(run, index);
  if (g) {
    // "farme r's hold", "dead d hang", "ss b squat": a lone letter split off a word, and the whole run reads as a
    // lift with fewer words. Write that name in, or a shorter lift inside the run ("hold", "squat") would win.
    const alias = g.alias || g.exercise.name;
    // Or a space typed inside a word with at most one more slip: "conveentional dead lift".
    const lone = ws.slice(1).some((w) => /^[a-z](?:'s)?$/.test(w) && w !== 'x');
    const joinedClose = editDistance(ws.join('').replace(/[^a-z]/g, ''), alias.toLowerCase().replace(/[^a-z]/g, '')) === 1 && ws.some((w) => !nameWords(index).has(w.replace(/[^a-z]/g, '')));
    if (!(lone || joinedClose) || !g.distance || words(alias).length >= ws.length) return { text, loose: false };
    return { text: `${m[1]}${alias}${text.slice(m[0].length)}`, changed: true, loose: true, distance: g.distance };
  }
  // At least one piece has to be no word of any lift's name: "bench squat" is two lifts, not a typo.
  const vocab = nameWords(index);
  if (ws.every((w) => vocab.has(w.replace(/[^a-z]/g, '')))) return { text, loose: false };
  const typed = ws.join('').replace(/[^a-z]/g, '');
  if (typed.length < 5) return { text, loose: false };
  const best = new Map();
  for (const ex of index.exercises) {
    for (const alias of [ex.name, ...ex.aliases]) {
      const a = alias.toLowerCase().replace(/[^a-z]/g, '');
      if (Math.abs(a.length - typed.length) > 1 || a[0] !== typed[0]) continue;
      const d = editDistance(typed, a);
      if (d <= 1 && d < (best.get(ex.name)?.d ?? Infinity)) best.set(ex.name, { d, alias });
    }
  }
  const ranked = [...best.values()].sort((x, y) => x.d - y.d);
  if (!ranked.length || (ranked[1] && ranked[1].d - ranked[0].d < 1)) return { text, loose: false };
  return { text: `${m[1]}${ranked[0].alias}${text.slice(m[0].length)}`, changed: true, loose: true, distance: ranked[0].d + 1 };
}

/**
 * "cable rooww", "loogg c&p", "on arm deaad hang": letters typed twice, and at most one more slip. Squash every
 * doubled letter in what was typed and in each name, and take the one lift that is then a typo away, by a clear
 * margin. Only for runs that have a doubled letter in them, and only when the run doesn't already read as a lift.
 */
const squash = (s) => s.toLowerCase().replace(/[^a-z&]/g, '').replace(/(.)\1+/g, '$1');

function doubledName(text, index, fuzzy) {
  const m = /^(\s*)([a-z][a-z&']*(?:\s+[a-z][a-z&']*){0,5})(?=\s+\d)/i.exec(text);
  if (!m) return { text, loose: false };
  const run = m[2];
  const raw = run.toLowerCase().replace(/[^a-z&]/g, '');
  const typed = squash(run);
  if (typed === raw || typed.length < 5) return { text, loose: false };
  // Runs the other readings already have ("eev curl" is Reverse Curl) are left to them.
  if (fuzzy(run, index) || onlyCloseLift(run, index) || twoTypoLift(run, index)) return { text, loose: false };
  const best = new Map();
  for (const ex of index.exercises) {
    for (const alias of [ex.name, ...ex.aliases]) {
      const a = squash(alias);
      if (Math.abs(a.length - typed.length) > 1 || a[0] !== typed[0]) continue;
      const d = editDistance(typed, a);
      if (d <= 1 && d < (best.get(ex.name)?.d ?? Infinity)) best.set(ex.name, { d, alias });
    }
  }
  const ranked = [...best.values()].sort((x, y) => x.d - y.d);
  if (!ranked.length || (ranked[1] && ranked[1].d - ranked[0].d < 1)) return { text, loose: false };
  // Leave names that are at most one slip from the lift as typed ("pull up", "hack squatt"): the usual reading has them.
  if (editDistance(raw, ranked[0].alias.toLowerCase().replace(/[^a-z&]/g, '')) < 2) return { text, loose: false };
  return { text: `${m[1]}${ranked[0].alias}${text.slice(m[0].length)}`, changed: true, loose: true, distance: ranked[0].d + 1 };
}

/**
 * "ba rollout", "c bench", "bd bench press": a typo in a two-letter short form (ab, cg, db). One letter left off,
 * the two swapped, or c for k. When the rest of the name is right and only one lift fits, write the short form in.
 * Marked not sure. Side markers (l, r, lh, rh) are left alone.
 */
// One letter of a two-letter short form hit with the key next to it: "lv" for "lb", "vb" for "bb".
const keyNextDoor = (a, b) => (a[0] === b[0] && nextTo(a[1], b[1])) || (a[1] === b[1] && nextTo(a[0], b[0]));

function shortFormTypo(text, index) {
  const m = /^(\s*)([a-z]{1,2})((?:\s+[a-z][a-z'-]*){1,3})(?=\s+\d)/i.exec(text);
  if (!m) return { text, loose: false };
  const typed = m[2].toLowerCase();
  if (/^(?:l|r|lh|rh|x)$/.test(typed)) return { text, loose: false };
  const rest = m[3].trim().toLowerCase().replace(/\s+/g, ' ').replace(/s\b/g, '');
  const fits = (sf) => sf !== typed && ((typed.length === 1 && sf.includes(typed)) || (typed.length === 2 && (typed === sf[1] + sf[0] || typed.replace(/c/g, 'k') === sf.replace(/c/g, 'k') || keyNextDoor(typed, sf))));
  const hits = new Map();
  for (const ex of index.exercises) {
    for (const alias of [ex.name, ...ex.aliases]) {
      const am = /^([a-z]{2}) (.+)$/i.exec(alias.toLowerCase());
      if (!am || am[2].replace(/s\b/g, '') !== rest || !fits(am[1])) continue;
      if (!hits.has(ex.name)) hits.set(ex.name, alias);
    }
  }
  if (hits.size === 1) {
    const [alias] = hits.values();
    return { text: `${m[1]}${alias.split(' ')[0]}${m[3]}${text.slice(m[0].length)}`, changed: true, loose: true };
  }
  if (hits.size) return { text, loose: false };
  // "d bench prss", "b shoulder oress": the short form slipped and so did the rest of the name. Allow one typo in
  // the rest, and take it only when one lift is clearly the closest. The whole name is written in.
  const close = new Map();
  for (const ex of index.exercises) {
    for (const alias of [ex.name, ...ex.aliases]) {
      const am = /^([a-z]{2}) (.+)$/i.exec(alias.toLowerCase());
      if (!am || !fits(am[1])) continue;
      const c = nameCost(m[3], am[2]);
      if (c <= 1 && c < (close.get(ex.name)?.c ?? Infinity)) close.set(ex.name, { c, alias });
    }
  }
  const ranked = [...close.values()].sort((a, b) => a.c - b.c);
  if (!ranked.length || (ranked[1] && ranked[1].c - ranked[0].c < 1 - 1e-9)) return { text, loose: false };
  return { text: `${m[1]}${ranked[0].alias}${text.slice(m[0].length)}`, changed: true, loose: true };
}

/**
 * "at grip hold 3x30s": "fat" with its first letter left off reads as the word "at" (as in "at 225"). When the
 * words before the numbers are a typo of a name that starts with a three-letter word ending in "at", write that
 * name in. Marked not sure.
 */
function atTypo(text, index, fuzzy) {
  const m = /^(\s*)(at(?:\s+[a-z][a-z'-]*){1,4})(?=\s+\d)/i.exec(text);
  if (!m) return { text, loose: false };
  const g = fuzzy(m[2], index);
  const first = g?.alias?.toLowerCase().split(/\s+/)[0];
  if (!first || first.length !== 3 || !first.endsWith('at')) return { text, loose: false };
  return { text: `${m[1]}${g.alias}${text.slice(m[0].length)}`, changed: true, loose: true, distance: g.distance };
}

/** Every word used in a lift's name or nickname, kept per index. */
const nameWordsCache = new WeakMap();
function nameWords(index) {
  let set = nameWordsCache.get(index);
  if (!set) {
    set = new Set(index.exercises.flatMap((e) => [e.name, ...e.aliases]).flatMap((a) => a.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length >= 2));
    nameWordsCache.set(index, set);
  }
  return set;
}

/** Short words that a stray space can't have come from ("grip per side" stays as it is). */
const NOT_A_PIECE = new Set(['a', 'i', 'x', 'per', 'the', 'of', 'to', 'at', 'on', 'in', 'is', 'it', 'my', 'me', 'or', 'with', 'for', 'each', 'side', 'set', 'sets', 'rep', 'reps', 'lb', 'lbs', 'kg', 'bw', 'rpe', 'rir', 'amrap', 'emom', 'min', 'sec', 's', 'm']);

/**
 * "sq uat", "ben ch", "pr ess": a space typed inside a word. Join two pieces when together they make a word of a
 * lift's name (or one letter off it, for longer words) and at least one piece is no such word by itself.
 */
const nearCache = new WeakMap();
function joinedPieces(text, index) {
  const vocab = nameWords(index);
  const isWord = (w) => vocab.has(w);
  const near = (j) => {
    if (j.length < 5) return false;
    let memo = nearCache.get(index);
    if (!memo) nearCache.set(index, (memo = { long: [...vocab].filter((v) => v.length >= 5), seen: new Map() }));
    if (!memo.seen.has(j)) memo.seen.set(j, memo.long.some((v) => Math.abs(v.length - j.length) <= 1 && editDistance(v, j) <= 1));
    return memo.seen.get(j);
  };
  const re = /[a-z]+/gi;
  const ws = [];
  for (let m; (m = re.exec(text));) ws.push({ start: m.index, end: m.index + m[0].length, w: m[0].toLowerCase() });
  let out = text;
  for (let i = ws.length - 2; i >= 0; i--) {
    const a = ws[i], b = ws[i + 1];
    if (text.slice(a.end, b.start) !== ' ') continue;
    if (/[a-z0-9&'-]/i.test(text[a.start - 1] || '') || /[a-z0-9&'-]/i.test(text[b.end] || '')) continue;
    if (isWord(a.w) && isWord(b.w)) continue;
    // "squ at" is squat: a small word like "at" joins only when it makes a whole name word with a piece that's no word.
    if (NOT_A_PIECE.has(a.w) || NOT_A_PIECE.has(b.w)) {
      const other = NOT_A_PIECE.has(a.w) ? b.w : a.w;
      if (NOT_A_PIECE.has(other) || isWord(other) || other.length < 2 || !vocab.has(a.w + b.w)) continue;
      out = out.slice(0, a.end) + out.slice(b.start);
      i--;
      continue;
    }
    const j = a.w + b.w;
    if (vocab.has(j) || (!isWord(a.w) && !isWord(b.w) && near(j))) {
      out = out.slice(0, a.end) + out.slice(b.start);
      i--; // a piece joins only once
    }
  }
  return out;
}

/** Real kinds of a lift that look like a typo of another lift's first word ("hack squat" is not "back squat"). */
const REAL_KINDS = new Set(['hack', 'belt', 'box', 'pin', 'jm', 'tate', 'seal', 'kroc', 'sumo', 'pause', 'paused', 'deck', 'rack', 'safety', 'spoto', 'smith', 'sissy', 'split', 'floor', 'board', 'push', 'pull', 'high', 'low', 'wide', 'close', 'front', 'back', 'side', 'rear', 'neck', 'hip', 'leg', 'arm', 'one', 'two', 'top', 'half', 'full', 'band', 'chain', 'cable', 'bent', 'hang', 'drag', 'reverse', 'incline', 'decline', 'flat', 'seated', 'standing', 'single', 'weighted']);

/** "curls" -> "curl", so an unlisted variant reads like an exercise name. */
function singular(s) {
  return s.replace(/([a-z]{3,}[^s])s$/i, '$1');
}

function titleCase(s) {
  return s.replace(/\s+/g, ' ').trim().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

/** "2 plates" means two 45s a side on a 45 lb bar (225 lb), or two 20s on a 20 kg bar (100 kg). */
function plateWeight(count, unit) {
  return unit === 'kg' ? 20 + 40 * count : 45 + 90 * count;
}

/** Resolves "m" (metres on a carry, minutes on a hold) into seconds or a distance. */
function settleUnit(tok, kind) {
  if (!tok || tok.type !== 'NUM' || tok.unit !== 'm?') return tok;
  if (kind === 'hang' || kind === 'hold') return { ...tok, value: tok.value * 60, unit: 's' };
  return { ...tok, unit: 'm' };
}

/** Turns one exercise's stretch of tokens into sets, a note and gear. */
function interpret(tokens, ex, ctx) {
  const kind = ex?.kind || 'reps';
  const bodyweightEx = !!ex?.bodyweight;
  tokens = tokens.map((t) => settleUnit(t, kind));
  // "wrist roller 3 trips 15": a trip, lap or length has no reps, so a lone number with it is the load.
  const noRepCount = tokens.some((t) => t.type === 'SETSW' && /^(?:trips?|laps?|lengths?|courses?)$/i.test(t.raw));

  // On a gripper, a lone "1" or "1.5" right after the name is the gripper's number ("coc 1 x5"),
  // unless it is packed against an x like "3x5", which is sets and reps.
  // "T x15" on a gripper is the Trainer.
  if (kind === 'gripper') tokens = tokens.map((t) => (t.type === 'WORD' && /^t$/i.test(t.raw) ? { ...t, type: 'LEVELWORD', value: 'Trainer' } : t));
  if (kind === 'gripper' && !tokens.some((t) => t.type === 'LEVEL' || t.type === 'LEVELWORD')) {
    const k = tokens.findIndex((t) => t.type === 'NUM');
    const t = tokens[k];
    const next = tokens[k + 1];
    if (t && !t.unit && GRIPPER_NUMBERS.has(String(t.value)) && !(next && (next.type === 'REPSW' || next.type === 'SETSW'))
        && !(next && next.type === 'X' && !next.spaceBefore) && !(k > 0 && tokens[k - 1].type === 'X')) {
      tokens[k] = { ...t, type: 'LEVEL', value: `#${t.value}` };
    }
  }

  // "curls 30s x10", "rows 100s x8": on a lift done for reps, "30s" in front of the reps is
  // a pair of 30 lb dumbbells, not 30 seconds.
  if (kind === 'reps' && !bodyweightEx) {
    tokens = tokens.map((t, k) => (t.type === 'NUM' && t.unit === 's' && /^\d{2,3}\s?'?s$/i.test(t.raw) && tokens[k + 1]?.type === 'X'
      ? { ...t, unit: ctx.unit } : t));
  }

  const items = [];
  const notes = []; // { tok, chunk }
  const gear = new Set();
  let chunk = 0;
  let i = 0;
  const T = (k = 0) => tokens[i + k];

  const elemOf = (t) => {
    if (t.type === 'LEVEL') return { level: t.value };
    if (t.type === 'LEVELWORD') return kind === 'gripper' ? { level: t.value } : null;
    if (t.type === 'PLATES') return { weight: plateWeight(t.value, ctx.unit), unit: ctx.unit };
    if (t.type === 'BW') return { bw: true };
    if (t.type === 'NUM') {
      if (WEIGHT_UNITS.has(t.unit)) return { weight: t.value, unit: t.unit, amrap: t.amrap };
      if (t.unit === 's') return { seconds: t.value, amrap: t.amrap };
      if (DIST_UNITS.has(t.unit)) return { distance: t.value, dUnit: t.unit };
      return { bare: t.value, amrap: t.amrap };
    }
    return null;
  };

  const scheme = (fields) => items.push({ type: 'scheme', chunk, ...fields });
  const mod = (key, value) => items.push({ type: 'mod', chunk, key, value });
  const word = (tok) => notes.push({ tok, chunk });

  /** Reads "3x5", "315x5", "315x5x3", "x5", "3x", "3 x 50ft", "bw x 10". */
  function readChain() {
    const start = i;
    const elems = [];
    let leadingX = false;
    let trailingX = false;
    if (T().type === 'X') { leadingX = true; i++; }
    while (i < tokens.length && isElem(T())) {
      const e = elemOf(T());
      if (!e) break;
      // "bw+25" inside a chain
      if (e.bw && T(1)?.type === 'PLUS' && T(2)?.type === 'NUM') {
        e.added = T(2).value; e.unit = WEIGHT_UNITS.has(T(2).unit) ? T(2).unit : null; i += 2;
      }
      elems.push(e);
      i++;
      if (T()?.type === 'X') {
        // "95x8 x8 x7": after a packed weight x reps pair, a spaced " x8" starts the next set.
        const packed = tokens.slice(start + 1, i).every((tk) => !tk.spaceBefore);
        // But one spaced " x3" at the end, a set count, is "3 sets": "225x5 x3", "225×5 ×3".
        const lastSetCount = elems.length === 2 && !leadingX && T(1)?.type === 'NUM' && !T(1).unit && T(1).value <= 6 && T(2)?.type !== 'X';
        if ((elems.length >= 2 || leadingX) && packed && T().spaceBefore && T(1) && !T(1).spaceBefore && !lastSetCount) break;
        if (isElem(T(1))) { i++; continue; }
        trailingX = true; i++;
      }
      break;
    }
    if (!elems.length || (elems.length === 1 && !leadingX && !trailingX)) { i = start; return false; }
    // "3x5 reps", "x3 sets"
    if (T()?.type === 'REPSW' || T()?.type === 'SETSW') { elems[elems.length - 1].tag = T().type === 'REPSW' ? 'reps' : 'sets'; i++; }
    scheme(resolveChain(elems, leadingX, trailingX));
    return true;
  }

  function resolveChain(elems, leadingX, trailingX) {
    const s = {};
    let weightAt = -1;
    elems.forEach((e, idx) => {
      if (e.level) { s.level = e.level; weightAt = idx; }
      else if (e.bw) { s.bw = true; if (e.added != null) { s.weight = e.added; if (e.unit) s.unit = e.unit; } weightAt = idx; }
      else if (e.weight != null) { s.weight = e.weight; s.unit = e.unit; weightAt = idx; if (e.amrap) s.amrap = true; }
      else if (e.seconds != null) { s.seconds = e.seconds; if (e.amrap) s.amrap = true; }
      else if (e.distance != null) { s.distance = e.distance; s.dUnit = e.dUnit; }
    });
    let bare = elems.map((e, idx) => ({ ...e, idx })).filter((e) => e.bare != null);
    for (const b of bare) {
      if (b.tag === 'sets') s.sets = b.bare;
      if (b.tag === 'reps') { s.reps = b.bare; if (b.amrap) s.amrap = true; }
    }
    bare = bare.filter((b) => !b.tag);

    // "plate pinch 2x25": two 25 lb plates pinched together, 50 lb.
    if (ex?.pinch && weightAt === -1 && bare.length === 2 && bare[0].bare <= 4 && PLATE_SIZES.has(bare[1].bare)) {
      s.weight = bare[0].bare * bare[1].bare; s.unit = ctx.unit; weightAt = bare[1].idx;
      bare = [];
    }
    // No unit anywhere: guess which bare number is the weight.
    const canWeigh = !bodyweightEx && kind !== 'hang' && kind !== 'gripper';
    if (weightAt === -1 && canWeigh && bare.length) {
      let w = null;
      if (bare.length >= 2) {
        const first = bare[0];
        const last = bare[bare.length - 1];
        if (first.bare >= 20 && first.bare > bare[1].bare) w = first;                                    // 315x5
        else if (bare.length >= 3 && last.bare >= 20 && last.bare > bare[bare.length - 2].bare) w = last; // 3x5x315
        else if ((kind === 'carry' || kind === 'hold') && last.bare >= 20 && last.bare > first.bare) w = last; // farmers 3x150
      } else if (elems.length >= 2 && bare[0].bare >= 20 && (s.seconds != null || s.distance != null)) {
        w = bare[0];                                                                                      // 600 x 50ft
      }
      if (w) {
        s.weight = w.bare; s.unit = ctx.unit; weightAt = w.idx;
        if (w.amrap) s.amrap = true;
        bare = bare.filter((b) => b !== w);
      }
    }

    if (bare.length >= 2) {
      const [a, b] = bare;
      if (weightAt === 0) { if (s.reps == null) s.reps = a.bare; if (s.sets == null) s.sets = b.bare; if (a.amrap) s.amrap = true; }
      else { if (s.sets == null) s.sets = a.bare; if (s.reps == null) s.reps = b.bare; if (b.amrap) s.amrap = true; }
    } else if (bare.length === 1) {
      const v = bare[0];
      const workFilled = s.seconds != null || s.distance != null || s.reps != null;
      if (leadingX && elems.length === 1) { if (s.reps == null) s.reps = v.bare; }
      else if (trailingX && v.idx === elems.length - 1 && elems.length === 1) { if (s.sets == null) s.sets = v.bare; }
      else if (workFilled) { if (s.sets == null) s.sets = v.bare; else s.reps = v.bare; }
      else if (weightAt !== -1 && weightAt > v.idx && (kind === 'carry' || kind === 'hold')) { if (s.sets == null) s.sets = v.bare; }
      else if (s.reps == null) s.reps = v.bare;
      else if (s.sets == null) s.sets = v.bare;
      if (v.amrap) s.amrap = true;
    }
    if (trailingX && s.sets == null && elems.length > 1) {
      // "225x5 3x" rarely happens; leave it.
    }
    // Holds without a load are timed: "hang 3x30" is three 30-second hangs.
    if (kind === 'hang' && s.reps != null && s.seconds == null) { s.seconds = s.reps; delete s.reps; }
    return s;
  }

  /** "5/5/4", "5-5-4", "135/185/225 x5" */
  function readList() {
    if (T()?.type !== 'NUM' || T(1)?.type !== 'SLASH' || T(2)?.type !== 'NUM') return false;
    const vals = [T()];
    let k = 1;
    while (T(k)?.type === 'SLASH' && T(k + 1)?.type === 'NUM') { vals.push(T(k + 1)); k += 2; }
    const lastUnit = vals[vals.length - 1].unit;
    const unitAll = vals.find((v) => v.unit)?.unit || null;
    const asWeights = WEIGHT_UNITS.has(lastUnit) || (!unitAll && !bodyweightEx && kind !== 'hang' && vals.every((v) => v.value >= 20));
    // "225/5, 245/3": weight over reps, the way some phones' logs write it.
    if (vals.length === 2 && !unitAll && !bodyweightEx && kind !== 'hang' && kind !== 'gripper'
        && vals[0].value >= 20 && vals[1].value <= 30 && vals[0].value > vals[1].value && T(k)?.type !== 'X') {
      i += k;
      scheme({ weight: vals[0].value, unit: ctx.unit, reps: vals[1].value, amrap: vals[1].amrap });
      return true;
    }
    i += k;
    if (asWeights) {
      const u = WEIGHT_UNITS.has(unitAll) ? unitAll : ctx.unit;
      const s = { weightList: vals.map((v) => v.value), unit: u };
      if (T()?.type === 'X' && T(1)?.type === 'NUM' && !T(1).unit) { s.reps = T(1).value; if (T(1).amrap) s.amrap = true; i += 2; }
      scheme(s);
    } else if (kind === 'hang' || unitAll === 's') {
      scheme({ secondsList: vals.map((v) => v.value) });
    } else {
      scheme({ repsList: vals.map((v) => v.value), amrapLast: vals[vals.length - 1].amrap });
      if (T()?.type === 'REPSW') i++;
    }
    return true;
  }

  while (i < tokens.length) {
    const t = T();

    if (t.type === 'SEP') { chunk++; i++; continue; }

    // "315 single", "405 double": a number too big to be a count of singles is the weight.
    if (t.type === 'NUM' && !t.unit && T(1)?.type === 'SETSW' && T(1).reps != null && t.value > 20) {
      items.push({ type: 'weight', chunk, weight: t.value, unit: ctx.unit }); i++; continue;
    }
    // "3 sets of 5", "3 sets x 5 reps", "5 singles", "3 sets of 30s"
    if (t.type === 'NUM' && !t.unit && T(1)?.type === 'SETSW') {
      const s = { sets: t.value };
      if (T(1).reps != null) s.reps = T(1).reps;
      i += 2;
      if ((T()?.type === 'OF' || T()?.type === 'X' || T()?.type === 'FOR') && isElem(T(1))) i++;
      if (T()?.type === 'NUM') {
        const e = elemOf(T());
        if (e.bare != null && noRepCount && kind !== 'hang' && !bodyweightEx && T(1)?.type !== 'REPSW') { items.push({ type: 'weight', chunk, weight: e.bare, unit: ctx.unit }); i++; }
        else if (e.bare != null) { if (kind === 'hang') s.seconds = e.bare; else s.reps = e.bare; if (e.amrap) s.amrap = true; i++; }
        else if (e.seconds != null) { s.seconds = e.seconds; i++; }
        else if (e.distance != null) { s.distance = e.distance; s.dUnit = e.dUnit; i++; }
        if (T()?.type === 'REPSW') i++;
      } else if (T()?.type === 'REPSW' && false) i++;
      // "135 for 8 reps, 3 sets", "135x8 3 sets": the count belongs to the set just read.
      const prev = items[items.length - 1];
      if (Object.keys(s).length === 1 && prev?.type === 'scheme' && prev.chunk === chunk && prev.sets == null
          && (prev.reps != null || prev.seconds != null || prev.distance != null)) { prev.sets = s.sets; continue; }
      scheme(s);
      continue;
    }
    // "5 reps", "5 reps x 3 sets", "8 reps each"
    if (t.type === 'NUM' && !t.unit && T(1)?.type === 'REPSW') {
      const s = { reps: t.value };
      if (t.amrap) s.amrap = true;
      i += 2;
      if ((T()?.type === 'X' || T()?.type === 'FOR') && T(1)?.type === 'NUM' && T(2)?.type === 'SETSW') { s.sets = T(1).value; i += 3; }
      else if (T()?.type === 'NUM' && T(1)?.type === 'SETSW') { s.sets = T().value; i += 2; }
      if (kind === 'hang') { s.seconds = s.reps; delete s.reps; }
      scheme(s);
      continue;
    }

    // "230kg single", "a double at 405": one set of 1, 2 or 3 reps.
    if (t.type === 'SETSW' && t.reps != null) { scheme({ reps: t.reps }); i++; continue; }

    if (readList()) continue;
    if ((isElem(t) || t.type === 'X') && readChain()) continue;

    if (t.type === 'AT') {
      const n = T(1);
      if (n && (n.type === 'PLATES' || n.type === 'BW' || n.type === 'LEVEL' || (n.type === 'LEVELWORD' && kind === 'gripper'))) {
        i++; continue; // read on the next pass as a weight
      }
      if (n && n.type === 'NUM') {
        if (WEIGHT_UNITS.has(n.unit)) { items.push({ type: 'weight', chunk, weight: n.value, unit: n.unit }); i += 2; continue; }
        if (!n.unit && n.value <= 10 && T(2)?.type !== 'X') { mod('rpe', n.value); i += 2; continue; }
        if (!n.unit && T(2)?.type !== 'X') { items.push({ type: 'weight', chunk, weight: n.value, unit: ctx.unit }); i += 2; continue; }
        i++; continue;
      }
      word(t); i++; continue;
    }

    if (t.type === 'FOR') {
      const n = T(1);
      if (n && n.type === 'NUM' && !n.unit && !['X', 'SETSW', 'SLASH'].includes(T(2)?.type)) {
        const s = { reps: n.value };
        if (n.amrap) s.amrap = true;
        i += 2;
        if (T()?.type === 'REPSW') i++;
        if (kind === 'hang') { s.seconds = s.reps; delete s.reps; }
        scheme(s);
        continue;
      }
      if (n && (isElem(n) || n.type === 'X')) { i++; continue; }
      word(t); i++; continue;
    }

    // "pinch 2 plates 25s each": two 25 lb plates, 50 lb in the hand, not two plates a side on a bar.
    if (t.type === 'PLATES' && T(1)?.type === 'NUM' && /^\d+(\.5)?s$/i.test(T(1).raw) && PLATE_SIZES.has(T(1).value)) {
      items.push({ type: 'weight', chunk, weight: t.value * T(1).value, unit: ctx.unit });
      i += 2;
      if (T()?.type === 'HAND' && T().value === 'each') i++;
      continue;
    }
    if (t.type === 'PLATES') { items.push({ type: 'weight', chunk, weight: plateWeight(t.value, ctx.unit), unit: ctx.unit, plates: true }); i++; continue; }

    if (t.type === 'BW') {
      const w = { type: 'weight', chunk, bw: true };
      i++;
      if (T()?.type === 'PLUS' && T(1)?.type === 'NUM') { w.weight = T(1).value; w.unit = WEIGHT_UNITS.has(T(1).unit) ? T(1).unit : ctx.unit; i += 2; }
      // "bw 185" on its own is a body-weight reading, not a lift; leave it in the note.
      items.push(w);
      continue;
    }
    if (t.type === 'PLUS' && T(1)?.type === 'NUM') {
      items.push({ type: 'weight', chunk, weight: T(1).value, unit: WEIGHT_UNITS.has(T(1).unit) ? T(1).unit : ctx.unit, bw: bodyweightEx || undefined });
      i += 2; continue;
    }
    if (t.type === 'LEVEL' || (t.type === 'LEVELWORD' && kind === 'gripper')) { items.push({ type: 'weight', chunk, level: t.value }); i++; continue; }

    if (t.type === 'REST') {
      const n = T(1);
      const prevTok = tokens[i - 1];
      const last = items[items.length - 1];
      if (prevTok && prevTok.type === 'NUM' && prevTok.unit === 's' && last?.type === 'mod' && last.key === 'seconds') {
        last.key = 'rest'; i++; continue;
      }
      if (n && n.type === 'NUM' && (n.unit === 's' || !n.unit)) {
        const secs = n.unit === 's' ? n.value : (n.value <= 5 ? n.value * 60 : n.value);
        mod('rest', secs); i += 2; continue;
      }
      word(t); i++; continue;
    }

    if (t.type === 'NUM') {
      // A number standing on its own.
      if (T(1)?.type === 'REST' && !(T(2)?.type === 'NUM')) { mod('rest', t.unit === 's' ? t.value : t.value <= 5 ? t.value * 60 : t.value); i += 2; continue; }
      if (WEIGHT_UNITS.has(t.unit)) { items.push({ type: 'weight', chunk, weight: t.value, unit: t.unit }); i++; continue; }
      // "db bench 3x10 80s": on a lift done for reps, "80s" means the 80 lb dumbbells, not 80 seconds.
      if (t.unit === 's' && kind === 'reps' && !bodyweightEx && /^\d+(\.5)?s$/i.test(t.raw) && t.value >= 5) {
        items.push({ type: 'weight', chunk, weight: t.value, unit: ctx.unit }); i++; continue;
      }
      if (t.unit === 's' && kind === 'hang') { scheme({ seconds: t.value }); i++; continue; } // "hang 30s, 30s, 25s"
      if (t.unit === 's') { mod('seconds', t.value); if (t.amrap) mod('amrap', true); i++; continue; }
      if (DIST_UNITS.has(t.unit)) { mod('distance', { value: t.value, unit: t.unit }); i++; continue; }
      if (kind === 'hang') { scheme({ seconds: t.value }); i++; continue; }
      if (!bodyweightEx && kind !== 'gripper' && (t.value >= 20 || (t.value % 1 !== 0 && t.value > 10))) {
        items.push({ type: 'weight', chunk, weight: t.value, unit: ctx.unit }); i++; continue;
      }
      // "weighted pullups 5x5 45": on a weighted body-weight lift, a load-sized number after the sets is the added weight.
      if (bodyweightEx && ex?.weighted && t.value >= 20 && items.some((x) => x.type === 'scheme')) {
        items.push({ type: 'weight', chunk, weight: t.value, unit: ctx.unit, bw: true }); i++; continue;
      }
      const s = { reps: t.value };
      if (t.amrap) s.amrap = true;
      scheme(s); i++; continue;
    }

    if (t.type === 'HAND') { mod('hand', t.value); i++; continue; }
    if (t.type === 'RPE') { mod('rpe', t.value); i++; continue; }
    if (t.type === 'RIR') { mod('rir', t.value); i++; continue; }
    if (t.type === 'TEMPO' || t.type === 'TEMPOWORD') { mod('tempo', t.value); i++; continue; }
    // "grip rolled", "form broke down": the form went on the last set unless the note says otherwise.
    if (t.type === 'FORM') { mod('formBreak', true); i++; continue; }
    if (t.type === 'WARMUP') { mod('warmup', true); i++; continue; }
    if (t.type === 'FAIL') {
      // "30 x 1 left, failed right": a missed attempt on the other hand is a set of its own.
      const chunkHasSet = items.some((x) => x.chunk === chunk && (x.type === 'scheme' || x.type === 'weight'));
      if (!chunkHasSet && items.some((x) => x.type === 'scheme') && (T(1)?.type === 'HAND' || tokens[i - 1]?.type === 'HAND')) scheme({});
      mod('failed', true); i++; continue;
    }
    if (t.type === 'AMRAP') { mod('amrap', true); i++; continue; }
    if (t.type === 'PR') { mod('pr', true); i++; continue; }
    if (t.type === 'GEAR') { gear.add(t.value); i++; continue; }
    if (t.type === 'LASTSET') {
      // "last set 4 reps", "last one only 3"
      let k = 1;
      let amrapLast = false;
      while (T(k) && (T(k).type === 'WORD' || T(k).type === 'AMRAP') && k < 4) { if (T(k).type === 'AMRAP') amrapLast = true; k++; }
      if (T(k)?.type === 'NUM' && !T(k).unit) {
        mod('lastReps', T(k).value);
        if (amrapLast || T(k).amrap) mod('amrap', true);
        for (let j = 1; j < k; j++) if (T(j).type === 'WORD') word(T(j));
        i += k + 1;
        if (T()?.type === 'REPSW') i++;
        continue;
      }
      mod('lastSet', true);
      i++; continue;
    }

    word(t); i++;
  }

  return finish(items, notes, gear, ex, ctx);
}

function hasLoad(s) { return s.weight != null || s.level != null || s.bw || s.weightList; }

function finish(items, notes, gear, ex, ctx) {
  const kind = ex?.kind || 'reps';

  // "plate pinch 3x30s 2x25": a load written after the sets on its own belongs to them.
  for (let p = 1; p < items.length; p++) {
    const s = items[p];
    const keys = Object.keys(s).filter((k) => !['type', 'chunk', 'weight', 'unit'].includes(k));
    if (s.type !== 'scheme' || s.weight == null || keys.length) continue;
    const prev = items.slice(0, p).reverse().find((x) => x.type === 'scheme');
    if (prev && prev.chunk === s.chunk && !hasLoad(prev)) items[p] = { type: 'weight', chunk: s.chunk, weight: s.weight, unit: s.unit };
  }

  // 1. Put each weight on the sets it belongs to: "3x5 @ 405" (before) or "405 3x5" (after).
  for (let p = 0; p < items.length; p++) {
    const w = items[p];
    if (w.type !== 'weight') continue;
    const before = items.slice(0, p).reverse().find((x) => x.type === 'scheme');
    const after = items.slice(p + 1).find((x) => x.type === 'scheme');
    let target = null;
    if (before && before.chunk === w.chunk && !hasLoad(before)) target = before;
    else if (after && after.chunk === w.chunk && !hasLoad(after)) target = after;
    else if (before && !hasLoad(before)) target = before;
    else if (after && !hasLoad(after) && (!before || hasLoad(before))) target = after;
    if (!target) {
      target = { type: 'scheme', chunk: w.chunk };
      items.splice(p, 1, target);
    } else {
      items.splice(p, 1);
      p--;
    }
    if (w.level) target.level = w.level;
    if (w.bw) target.bw = true;
    if (w.weight != null) { target.weight = w.weight; target.unit = w.unit; }
  }

  const schemes = items.filter((x) => x.type === 'scheme');

  // 2. Hands, effort, rest, holds and flags go on the nearest sets in the same chunk.
  const leftovers = [];
  for (let p = 0; p < items.length; p++) {
    const m = items[p];
    if (m.type !== 'mod') continue;
    const before = items.slice(0, p).reverse().find((x) => x.type === 'scheme');
    const after = items.slice(p + 1).find((x) => x.type === 'scheme');
    let target = null;
    if (before && before.chunk === m.chunk) target = before;
    else if (after && after.chunk === m.chunk) target = after;
    else if (m.key === 'hand') target = null;
    else if (m.key === 'warmup' && after) target = after;
    else if (before) target = before;
    else if (after) target = after;
    if (!target && (m.key === 'seconds' || m.key === 'distance')) {
      target = { type: 'scheme', chunk: m.chunk };
      items.splice(p, 0, target);
      schemes.push(target);
      p++;
    }
    if (!target) { leftovers.push(m); continue; }
    switch (m.key) {
      case 'seconds': target.seconds = m.value; break;
      case 'distance': target.distance = m.value.value; target.dUnit = m.value.unit; break;
      case 'warmup':
        for (const s of schemes) if (s.chunk === target.chunk) s.warmup = true;
        break;
      default: (target.mods ||= []).push(m);
    }
  }

  // 3. Sets with no weight carry the last weight forward ("225x5, x5, x4").
  let lastLoad = ctx.lastLoad || null;
  const ordered = items.filter((x) => x.type === 'scheme');
  for (const s of ordered) {
    if (hasLoad(s)) {
      lastLoad = s.weightList ? { weight: s.weightList[s.weightList.length - 1], unit: s.unit } : { weight: s.weight, unit: s.unit, level: s.level, bw: s.bw };
      continue;
    }
    if (lastLoad && kind !== 'hang') {
      if (lastLoad.level) s.level = lastLoad.level;
      if (lastLoad.weight != null) { s.weight = lastLoad.weight; s.unit = lastLoad.unit; }
      if (lastLoad.bw) s.bw = true;
    }
  }
  ctx.lastLoad = lastLoad;

  // 4. Spell each scheme out as individual sets.
  const sets = [];
  for (const s of ordered) {
    const out = expand(s, kind);
    // Pull-ups, dips, hangs and planks are body-weight work even when nobody writes "bw".
    if (ex?.bodyweight) for (const o of out) o.bodyweight = true;
    sets.push(...out);
  }

  // Mods that found no sets: a "last set 4 reps" refers to the sets before it on the line.
  for (const m of leftovers) {
    if (m.key === 'hand') {/* kept in the note */}
  }

  const noteText = buildNote(notes, leftovers);
  return { sets, note: noteText, gear: [...gear] };
}

function expand(s, kind) {
  const n = s.repsList ? s.repsList.length : s.weightList ? s.weightList.length : s.secondsList ? s.secondsList.length : Math.max(1, Math.min(s.sets || 1, 50));
  const out = [];
  for (let k = 0; k < n; k++) {
    const set = {};
    const reps = s.repsList ? s.repsList[k] : s.reps;
    if (reps != null) set.reps = reps;
    const weight = s.weightList ? s.weightList[k] : s.weight;
    if (s.bw) set.bodyweight = true;
    if (weight != null) { set.weight = round(weight); set.unit = s.unit || 'lb'; }
    if (s.level) set.level = normaliseLevel(s.level);
    const secs = s.secondsList ? s.secondsList[k] : s.seconds;
    if (secs != null) set.seconds = round(secs);
    if (s.distance != null) { set.distance = s.distance; set.distanceUnit = s.dUnit; }
    if (s.warmup) set.warmup = true;
    out.push(set);
  }
  if (s.amrap && out.length) out[out.length - 1].amrap = true;
  if (s.amrapLast && out.length) out[out.length - 1].amrap = true;
  for (const m of s.mods || []) {
    const last = out[out.length - 1];
    switch (m.key) {
      case 'hand': for (const o of out) o.side = m.value; break;
      case 'rpe': for (const o of out) o.rpe = m.value; break;
      case 'rir': for (const o of out) o.rir = m.value; break;
      case 'rest': for (const o of out) o.rest = m.value; break;
      case 'tempo': for (const o of out) o.tempo = m.value; break;
      case 'failed': if (last) last.failed = true; break;
      case 'formBreak': if (last) last.formBreak = true; break;
      case 'amrap': if (last) last.amrap = true; break;
      case 'pr': if (last) last.pr = true; break;
      case 'lastReps': if (last) last.reps = m.value; break;
      default: break;
    }
  }
  return out;
}

function normaliseLevel(level) {
  if (GRIPPER_LEVELS.includes(level)) return level;
  const n = String(level).replace(/^#/, '');
  return `#${n}`;
}

function buildNote(notes, leftovers) {
  if (!notes.length) return '';
  // Group the leftover words by chunk and keep each run as it was written.
  const byChunk = new Map();
  for (const n of notes) {
    if (!byChunk.has(n.chunk)) byChunk.set(n.chunk, []);
    byChunk.get(n.chunk).push(n.tok);
  }
  const parts = [];
  for (const toks of byChunk.values()) {
    const ws = toks.map((t) => t.raw.toLowerCase().replace(/[^a-z']/g, '')).filter(Boolean);
    if (!ws.length || ws.every((w) => FILLER.has(w))) continue;
    // Keep the original wording between the first and last kept word.
    let a = 0;
    let b = toks.length - 1;
    const filler = (t) => FILLER.has(t.raw.toLowerCase().replace(/[^a-z']/g, '')) || !/[a-z0-9]/i.test(t.raw);
    while (a < b && filler(toks[a])) a++;
    while (b > a && filler(toks[b])) b--;
    const text = toks.slice(a, b + 1).map((t) => t.raw).join(' ').replace(/\s+([!?.,])/g, '$1').trim();
    if (text) parts.push(text);
  }
  return parts.join(', ');
}

/** True when a stretch of text holds anything that reads as a set. */
function hasData(tokens) {
  return tokens.some((t) => t.type === 'NUM' || t.type === 'LEVEL' || t.type === 'PLATES');
}

function splitLines(text) {
  const out = [];
  const physical = text.replace(/\r/g, '').split('\n');
  physical.forEach((line, lineNo) => {
    let l = line.replace(/^\s*(?:[-*•>]+|\d{1,2}[.)])\s+/, '');
    // Superset and circuit labels: "A1 squat", "B2) rows", "SS curls", "superset: bench", "tri-set:".
    l = l.replace(/^\s*(?:[a-e][1-9][.):-]?|(?:ss|super\s*-?\s*sets?|giant\s*-?\s*sets?|tri\s*-?\s*sets?|circuit)\s*[:.)-]?)\s+/i, '');
    const parts = l.split(/;|\s+(?:and\s+)?then\s+|[.!?]+\s+(?=\S)/i);
    parts.forEach((p, k) => { if (p.trim()) out.push({ text: p.trim(), lineNo, first: k === 0 }); });
  });
  return out;
}

const DATE_RE = /^\s*(?:\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day)?\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})/i;

let DEFAULT_INDEX = null;
const GRIPPER = buildIndex().exercises.find((e) => e.name === 'Gripper');
const DATE_ANYWHERE = /\b(?:0?[1-9]|1[0-2])[/.](?:0?[1-9]|[12]\d|3[01])(?:[/.](?:\d{2}|\d{4}))?\b/g;

/**
 * Adds exercise names typed with typos to the names found in a line:
 * "squat 3x5 315, bnech 3x5 225" (a misspelled name in front of numbers), and
 * "barbel rows" / "lgo press" (a misspelled word in front of a name we know,
 * which would otherwise read as a different lift called "Barbel Row").
 */
function withTypos(text, mentions, index, fuzzy) {
  const tokens = tokenize(text);
  const out = [...mentions];
  const inMention = (pos) => mentions.some((m) => pos >= m.start && pos < m.end);
  // "pulls" and "presses" are also read as counts ("3 pulls"), but in front of numbers they can be part of a name.
  const isWord = (t) => t && (t.type === 'WORD' || t.type === 'REPSW') && /[a-z]{2,}/i.test(t.raw);
  const nameWord = (t) => isWord(t) && !NOT_A_NAME.has(t.raw.toLowerCase().replace(/[^a-z']/g, ''));

  // Words that sit right in front of a known name: try them together with it.
  for (const m of mentions) {
    const before = tokens.filter((t) => t.end <= m.start);
    const run = [];
    for (let k = before.length - 1; k >= 0 && run.length < 2; k--) {
      const t = before[k];
      const next = run[0] || { start: m.start };
      if (!nameWord(t) || !/^\s+$/.test(text.slice(t.end, next.start))) break;
      run.unshift(t);
    }
    for (let n = run.length; n >= 1; n--) {
      const start = run[run.length - n].start;
      const guess = fuzzy(text.slice(start, m.end), index);
      if (guess) {
        out[out.indexOf(m)] = { exercise: { ...guess.exercise, fuzzy: guess.distance || true, loose: guess.loose }, alias: guess.alias, start, end: m.end, text: text.slice(start, m.end) };
        break;
      }
    }
  }

  // A known word followed by a misspelled one: "pinch blok" is Pinch Block, not Plate Pinch and a stray word.
  for (const m of [...out]) {
    if (m.exercise.fuzzy) continue;
    const after = tokens.filter((t) => t.start >= m.end);
    const run = [];
    for (const t of after) {
      const prev = run[run.length - 1] || { end: m.end };
      if (run.length >= 2 || !nameWord(t) || inMention(t.start) || !/^\s+$/.test(text.slice(prev.end, t.start))) break;
      run.push(t);
    }
    for (let n = run.length; n >= 1; n--) {
      const end = run[n - 1].end;
      const guess = fuzzy(text.slice(m.start, end), index);
      if (guess && guess.exercise.name !== m.exercise.name && guess.distance <= 1.5) {
        out[out.indexOf(m)] = { exercise: { ...guess.exercise, fuzzy: guess.distance || true, loose: guess.loose }, alias: guess.alias, start: m.start, end, text: text.slice(m.start, end) };
        break;
      }
    }
  }

  // Unknown words right before numbers, at the start of the line or after a comma: maybe a misspelled name.
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!['NUM', 'LEVEL', 'PLATES'].includes(t.type)) continue;
    const run = [];
    for (let k = i - 1; k >= 0 && run.length < 3; k--) {
      if (!nameWord(tokens[k]) || inMention(tokens[k].start)) break;
      run.unshift(tokens[k]);
    }
    if (!run.length) continue;
    const before = tokens[tokens.indexOf(run[0]) - 1];
    if (before && before.type !== 'SEP') continue;
    if (out.some((m) => m.start < run[run.length - 1].end && m.end > run[0].start)) continue;
    for (let n = run.length; n >= 1; n--) {
      const start = run[run.length - n].start;
      const end = run[run.length - 1].end;
      const guess = fuzzy(text.slice(start, end), index);
      if (guess) {
        out.push({ exercise: { ...guess.exercise, fuzzy: guess.distance || true, loose: guess.loose }, alias: guess.alias, start, end, text: text.slice(start, end) });
        break;
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Parse a typed workout note.
 *
 * @param {string} text   The note, e.g. "deadlift 3x5 @ 405, grip gave out".
 * @param {object} [options]
 * @param {'lb'|'kg'} [options.unit='lb']  Unit for weights written without one. Once a note writes
 *                                          kg (or lb) anywhere, later bare weights follow it.
 * @param {Array}  [options.exercises]      Extra exercises, same shape as EXERCISES, checked first.
 * @param {boolean|Function} [options.fuzzy=true] Guess the name when it looks like a typo of a known
 *                                          exercise. Pass false to turn off, or your own matcher.
 * @returns {{entries: Array, notes: string[]}}
 */
// No real workout logs more than 100 sets of one lift; past that the note is garbled, so keep the first 100 and say so.
const MAX_SETS = 100;
function capSets(entry) {
  if (entry.sets.length <= MAX_SETS) return;
  entry.sets.length = MAX_SETS;
  const msg = 'more than 100 sets, kept the first 100';
  if (!entry.note?.includes(msg)) entry.note = entry.note ? `${entry.note}, ${msg}` : msg;
}

export function parseNote(text, options = {}) {
  // The built-in list never changes, so its index is built once and shared.
  const index = options.index || (options.exercises?.length ? buildIndex(options.exercises) : (DEFAULT_INDEX ??= buildIndex()));
  const ctx = { unit: options.unit === 'kg' ? 'kg' : 'lb' };
  const entries = [];
  const notes = [];
  if (typeof text !== 'string' || !text.trim()) return { entries, notes, session: {}, check: { sure: true, reasons: [] } };
  // Spanish lift names and gym words to English: "sentadilla 3 series de 5" is "squat 3x5".
  text = spanishWords(text);
  const original = text;

  // Spoken numbers to digits first: "two twenty five" is 225.
  text = spokenNumbers(text);
  // Plates and the bar in gym talk: "2 plates and a 25" is 275, "the bar" is 45.
  text = plateSlang(text, /\d\s*(?:kgs?|kilos?)\b/i.test(text) ? 'kg' : options.unit === 'kg' ? 'kg' : 'lb');
  // "225x5, same, same": the same set again.
  text = repeatSlang(text);
  // "3 rounds: 10 push ups, 10 dips", "EMOM 10 min ...": the rounds are the sets of each lift.
  text = roundsSlang(text);
  // "60x10 80x5 100x3 kg": a unit written once at the end is for every set on the line.
  text = trailingUnit(text);
  // Workout details first (stars, title, pre-workout, food...), so "4/5 stars" or "C4" can't become a set.
  const details = readDetails(text, (s) => findMentions(s, index).length > 0);
  const session = details.session;
  text = details.text;
  // "squat5x5 275", "deadlift3x5": a name typed straight into the numbers.
  text = text.replace(/([a-z]{3,})(?=\d+\s*[x×*]\s*\d)/gi, '$1 ');

  // Once a note says kg (or lb), assume the rest of it does too.
  const firstUnit = text.toLowerCase().match(/\d\s*(kgs?|kilos?|lbs?|pounds?)\b/);
  if (firstUnit) ctx.unit = firstUnit[1].startsWith('k') ? 'kg' : 'lb';

  let lastEntry = null;
  let lastLineNo = -1;

  const addEntry = (ex, written, segText, variant) => {
    const tokens = tokenize(segText);
    const local = { unit: ctx.unit, lastLoad: null };
    const res = interpret(tokens, ex, local);
    const entry = {
      // "zottman curl" is a curl we don't list: name it as written and point at the closest lift.
      exercise: variant ? titleCase(`${variant} ${sameWords(written, ex.name) ? ex.name : singular(written)}`) : ex.name,
      written: written.trim(),
      category: ex.category || null,
      known: !variant && !ex.unknown,
      sets: res.sets,
    };
    if (variant) entry.base = ex.name;
    if (ex.fuzzy) entry.guessed = true;
    Object.defineProperty(entry, '_loose', { value: !!ex.loose, enumerable: false });
    // "Did you mean ...?": a name it couldn't read gets the closest lifts, best first.
    // A name read as a kind of a known lift ("kat pulldown" as a kind of Lat Pulldown) gets them too,
    // checked on the whole name as written.
    if ((ex.unknown || variant) && ex.name && written.trim() && suggest) {
      const sugg = suggest(variant ? entry.exercise : written, index);
      if (sugg.length) entry.suggestions = sugg.map((x) => x.name);
    }
    // A close call between two lifts ("lgpress": Leg Press or Log Press) offers the other one too.
    if (ex.others?.length) entry.suggestions = ex.others;
    Object.defineProperty(entry, '_guessCost', { value: typeof ex.fuzzy === 'number' ? ex.fuzzy : 0, enumerable: false });
    if (res.note) entry.note = res.note;
    if (res.gear.length) entry.gear = res.gear;
    capSets(entry);
    Object.defineProperty(entry, '_ex', { value: ex, enumerable: false });
    Object.defineProperty(entry, '_ctx', { value: local, enumerable: false });
    entries.push(entry);
    return entry;
  };

  const appendTo = (entry, segText) => {
    const tokens = tokenize(segText);
    const res = interpret(tokens, entry._ex, entry._ctx);
    entry.sets.push(...res.sets.slice(0, MAX_SETS + 1 - entry.sets.length));
    capSets(entry);
    if (res.note) entry.note = entry.note ? `${entry.note}, ${res.note}` : res.note;
    if (res.gear.length) entry.gear = [...new Set([...(entry.gear || []), ...res.gear])];
  };

  const addNote = (s, lineNo, sameLine) => {
    const clean = s.replace(/^[\s,:;-]+|[\s,:;-]+$/g, '');
    if (!clean || !/[a-z0-9]/i.test(clean)) return; // leftover punctuation is not a note
    if (lastEntry && sameLine) lastEntry.note = lastEntry.note ? `${lastEntry.note}, ${clean}` : clean;
    else notes.push(clean);
  };

  const fuzzy = options.fuzzy === false ? null : typeof options.fuzzy === 'function' ? options.fuzzy : guessExercise;
  const suggest = options.fuzzy === false ? null : suggestExercises;
  // A longer lift that a typo-ed phrase reads as, when it's a different lift from the shorter name found in it
  // and has more words than that name ("close grip bench press" around "bench press").
  const longerLift = (phrase, m, ex) => {
    const g = fuzzy(phrase, index) || (suggest ? onlyCloseLift(phrase, index) || twoTypoLift(phrase, index) : null);
    if (!g || g.exercise.name === ex.name) return null;
    const aliasWords = words(g.alias || g.exercise.name).length;
    if (aliasWords <= words(m.text).length) return null;
    return { ...g.exercise, fuzzy: g.distance || true, loose: true, others: g.others };
  };

  for (const line of splitLines(text)) {
    let led = numberLedName(joinedLetterName(swappedNames(fuzzy ? joinedPieces(line.text, index) : line.text, index), index, fuzzy), index, fuzzy);
    if (!led.changed) led = longNameTypo(led.text, index, fuzzy);
    if (!led.changed && fuzzy) led = shortFormTypo(led.text, index);
    if (!led.changed && fuzzy) led = atTypo(led.text, index, fuzzy);
    if (!led.changed && fuzzy) led = spacedName(led.text, index, fuzzy);
    if (!led.changed && fuzzy) led = doubledName(led.text, index, fuzzy);
    line.text = led.text;
    const sameLine = line.lineNo === lastLineNo && !line.first;
    const mentions = fuzzy ? withTypos(line.text, findMentions(line.text, index), index, fuzzy) : findMentions(line.text, index);
    if (led.changed && mentions[0] && /^\s*$/.test(line.text.slice(0, mentions[0].start))) {
      mentions[0] = { ...mentions[0], exercise: { ...mentions[0].exercise, fuzzy: led.distance || true, ...(led.loose ? { loose: true } : {}) } };
    }

    // Only names followed by numbers start a new exercise mid-line; "felt like my squat" stays a note.
    const real = mentions.filter((m, k) => {
      if (k === 0) return true;
      const nextStart = mentions[k + 1]?.start ?? line.text.length;
      return hasData(tokenize(line.text.slice(m.end, nextStart)));
    });

    if (!real.length) {
      const tokens = tokenize(line.text);
      // A heading like "Leg day 12/13" or "Mon - push": a date, and nothing else that looks like training.
      const withoutDates = line.text.replace(DATE_ANYWHERE, ' ');
      const isDate = (DATE_RE.test(line.text) || withoutDates !== line.text) && !/\d\s*x\s*\d/i.test(line.text) && !hasData(tokenize(withoutDates));
      const isBodyweightReading = tokens[0]?.type === 'BW' && !tokens.some((t) => t.type === 'X');
      if (!hasData(tokens) || isDate || isBodyweightReading) { addNote(line.text, line.lineNo, sameLine); continue; }

      // Leading words before the first number might be an exercise we don't know ("zottman curl 3x10").
      // "captains of crush": an "of" between words is part of the name, not "3 sets of 8".
      let firstData = tokens.findIndex((t, k) => t.type !== 'WORD' && t.type !== 'SEP' && !(t.type === 'OF' && k > 0 && tokens[k - 1].type === 'WORD' && tokens[k + 1]?.type === 'WORD'));
      // "la pull down", "kkeg run", "double ovehrand": a gym word like pull, run or double can be part of a lift's
      // name. Read on through such words when the whole run is a typo of a lift whose name has those very words.
      let readOn = false;
      if (fuzzy && firstData !== -1) {
        let end = firstData;
        while (tokens[end] && (tokens[end].type === 'SEP' || /^[a-z]+$/i.test(tokens[end].raw))) end++;
        const gymWords = tokens.slice(firstData, end).filter((t) => t.type !== 'WORD' && t.type !== 'SEP').map((t) => t.raw.toLowerCase());
        if (end > firstData && end < tokens.length && tokens.slice(0, end).filter((t) => t.type !== 'SEP').length >= 2) {
          const run = line.text.slice(0, tokens[end - 1].end).trim();
          const g = fuzzy(run, index) || (suggest ? onlyCloseLift(run, index) || twoTypoLift(run, index) : null);
          const ex = g && index.exercises.find((e) => e.name === g.exercise.name);
          const has = ex && new Set([ex.name, ...ex.aliases].flatMap((a) => words(a).map((w) => w.key)));
          if (has && gymWords.every((w) => has.has(w))) { firstData = end; readOn = true; }
        }
      }
      const lead = tokens.slice(0, firstData).filter((t) => t.type === 'WORD').map((t) => t.raw);
      const named = lead.filter((w) => !NOT_A_NAME.has(w.toLowerCase().replace(/[^a-z']/g, '')));
      if ((readOn || (named.length && /[a-z]{3,}/i.test(named.join(' ')))) && (line.first || !lastEntry)) {
        let leadText = line.text.slice(0, tokens[firstData]?.start ?? line.text.length);
        let guess = fuzzy ? fuzzy(leadText.trim(), index) : null;
        // "gripers T x20": the T is the gripper's level, so try the name without short trailing words.
        const leadWords = tokens.slice(0, firstData).filter((t) => t.type === 'WORD');
        for (let n = leadWords.length - 1; !guess && fuzzy && n >= 1; n--) {
          if (leadWords.slice(n).some((t) => t.raw.length > 2)) break;
          const g = fuzzy(line.text.slice(0, leadWords[n - 1].end), index);
          if (g) { guess = g; leadText = line.text.slice(0, leadWords[n - 1].end); }
        }
        // Nothing fits as a typo: take the closest lift if it's the only one that fits ("vench", "eadlift").
        if (!guess && suggest) guess = onlyCloseLift(leadText.trim(), index);
        // "bneh": the right letters, jumbled, with one left out.
        if (!guess && suggest) guess = jumbledLift(leadText.trim(), index);
        // "shoulderpres dumbels": the words are in the wrong order. Try the last word first, then the first word
        // last, and keep it only if that reads as a lift.
        if (!guess && fuzzy) {
          const ws = leadText.trim().split(/\s+/);
          if (ws.length >= 2 && ws.length <= 3) {
            for (const order of [[ws[ws.length - 1], ...ws.slice(0, -1)], [...ws.slice(1), ws[0]]]) {
              const t = order.join(' ');
              guess = fuzzy(t, index);
              if (guess) { guess = { ...guess, loose: true }; break; }
            }
          }
        }
        // "pakte pinch", "bb qsaut": two typos in one name. The one lift clearly closest, if there is one.
        if (!guess && suggest) guess = twoTypoLift(leadText.trim(), index);
        // "bnch prs 3x8": "prs" looks like a PR, but here it's the rest of the name. Take the next word into the
        // name when the name with it is still the same lift.
        const nextTok = tokens[firstData];
        if (guess && nextTok && /^[a-z]{2,}$/i.test(nextTok.raw) && nextTok.type !== 'NUM') {
          const longer = line.text.slice(0, nextTok.end);
          const g2 = fuzzy(longer.trim(), index);
          if (g2 && g2.exercise.name === guess.exercise.name) { guess = g2; leadText = longer; }
        }
        const ex = guess ? { ...guess.exercise, fuzzy: guess.distance || true, loose: guess.loose, others: guess.others } : { name: titleCase(named.join(' ')), category: null, kind: 'reps', unknown: true };
        lastEntry = addEntry(ex, leadText, line.text.slice(leadText.length));
        lastLineNo = line.lineNo;
        continue;
      }
      // "lg c&p", "gt up", "grip per", "2 plate oinch": short or odd words the reading above takes for no name at
      // all. When the words before the numbers are close to one lift and far from every other, read it, marked
      // not sure, so the lift isn't lost.
      if (suggest && (line.first || !lastEntry)) {
        const m = /^\s*((?:\d+\s*(?:in\b)?\s*)?[a-z][a-z&'\s-]*?[a-z&])\s+(?=\d)/i.exec(line.text);
        if (m && (m[1].match(/[a-z]/gi) || []).length >= 3) {
          const [a, b] = closestLifts(m[1], index, 2);
          if (a && a.cost <= 1.5 && (!b || b.cost - a.cost >= 5)) {
            const ex = index.exercises.find((x) => x.name === a.name);
            lastEntry = addEntry({ ...ex, fuzzy: a.cost + 1, loose: true }, m[1], line.text.slice(m[1].length));
            lastLineNo = line.lineNo;
            continue;
          }
        }
      }
      // Numbers with no name carry on the exercise above ("225x5" under "Squat").
      if (lastEntry) appendTo(lastEntry, line.text);
      // "#1 x 6 RH" with no name: a CoC-style number means a gripper.
      else if (tokens.some((t) => t.type === 'LEVEL')) lastEntry = addEntry({ ...GRIPPER, fuzzy: true }, '', line.text);
      else lastEntry = addEntry({ name: null, category: null, kind: 'reps', unknown: true }, '', line.text);
      lastLineNo = line.lineNo;
      continue;
    }

    // "too tired for dips", "skipped my curls": a lift named in passing, with no numbers on the line, is a note.
    if (!hasData(tokenize(line.text)) && /\b(?:for|to|my|skipped|skip|no|didn'?t|instead\s+of|like|after|before|until|till)\s+$/i.test(line.text.slice(0, real[0].start))) {
      addNote(line.text, line.lineNo, sameLine);
      continue;
    }

    // Text before the first name: numbers move onto that exercise, words become a note or a variant name.
    const first = real[0];
    let prefix = line.text.slice(0, first.start);
    // "lcose grip bench press", "one arrm hang": a typo in the front of a longer name leaves a shorter lift's
    // name standing ("bench press", "hang"). When the words in front and that name read together as a longer
    // lift, take it. Words that are all plain words or real kinds ("felt good", "hack") are left alone.
    let longer = null;
    if (fuzzy) {
      const pw0 = words(prefix);
      const lead = [];
      for (let k = pw0.length - 1; k >= 0 && lead.length < 3; k--) {
        const gap = prefix.slice(pw0[k].end, k === pw0.length - 1 ? prefix.length : pw0[k + 1].start);
        if (!/^[a-z']+$/i.test(pw0[k].raw) || !/^\s+$/.test(gap)) break;
        lead.unshift(pw0[k]);
      }
      for (let n = lead.length; n >= 1 && !longer; n--) {
        const ws = lead.slice(lead.length - n);
        const phrase = `${line.text.slice(ws[0].start, first.start)}${first.text}`;
        let g = longerLift(phrase, first, first.exercise);
        // Words that are all plain words or real kinds count only when the longer name has those very words:
        // "close grip bbench press" is Close-Grip Bench Press, but "hack squat" is not Back Squat.
        if (g && ws.every((w) => NOT_A_NAME.has(w.key) || REAL_KINDS.has(w.key))) {
          const nameWords = new Set(index.exercises.find((e) => e.name === g.name).aliases.concat(g.name).flatMap((a) => words(a).map((w) => w.key)));
          if (!ws.every((w) => nameWords.has(w.key))) g = null;
        }
        if (g) { longer = { ex: g, written: phrase }; prefix = prefix.slice(0, ws[0].start); }
      }
    }
    let variant = null;
    const pw = words(prefix);
    if (!longer && pw.length && /^\s*$/.test(prefix.slice(pw[pw.length - 1].end))) {
      const take = [];
      for (let k = pw.length - 1; k >= 0; k--) {
        const key = pw[k].raw.toLowerCase();
        if (/\d/.test(key) || NOT_A_NAME.has(key) || /^(?:r|l|rh|lh|kb|db|bb)$/.test(key)) break;
        // "paused bench" is bench done paused; "knee sleeves squat" is a squat in knee sleeves.
        const lead = tokenize(pw[k].raw)[0];
        if (lead?.type === 'TEMPOWORD' || (lead?.type === 'GEAR' && lead.value !== 'belt')) break; // a belt squat is its own lift
        if (k < pw.length - 1 && !/^\s+$/.test(prefix.slice(pw[k].end, pw[k + 1].start))) break;
        take.unshift(pw[k]);
      }
      if (take.length) {
        variant = take.map((w) => w.raw).join(' ');
        prefix = prefix.slice(0, take[0].start);
      }
    }
    const prefixTokens = tokenize(prefix);
    const prefixUseful = prefixTokens.some((t) => t.type !== 'WORD' && t.type !== 'SEP');
    if (!prefixUseful && prefix.trim()) addNote(prefix, line.lineNo, sameLine);

    const skip = new Set();
    real.forEach((m, k) => {
      if (skip.has(k)) return;
      const end = real[k + 1]?.start ?? line.text.length;
      let seg = line.text.slice(m.end, end);
      if (k === 0 && prefixUseful) seg = `${prefix} ${seg}`;
      const ex = m.exercise;
      if (!hasData(tokenize(seg)) && lastEntry && lastEntry._ex === ex && !seg.trim()) return; // repeated name, nothing new
      if (k === 0 && longer) { lastEntry = addEntry(longer.ex, longer.written, seg, null); return; }
      // "sandbag karry", "axle oress": the typo is in the words after a shorter lift's name. Read the name together
      // with the words up to the numbers, and take the longer lift when that reads as one.
      if (fuzzy && !(k === 0 && variant)) {
        const segTokens = tokenize(seg);
        const dataAt = segTokens.findIndex((t) => t.type !== 'WORD');
        const trail = segTokens.slice(0, dataAt === -1 ? segTokens.length : dataAt);
        if (trail.length && trail.length <= 3 && dataAt !== -1) {
          const tail = seg.slice(0, trail[trail.length - 1].end);
          const g = longerLift(`${m.text} ${tail.trim()}`, m, ex);
          if (g) { lastEntry = addEntry(g, `${m.text} ${tail.trim()}`, seg.slice(tail.length), null); return; }
        }
        // "axle lcean and press": the typo sits between two lift names. Read the whole run as one longer lift.
        const next = real[k + 1];
        if (next && dataAt === -1 && trail.length && trail.length <= 3 && !(k === 0 && prefixUseful)) {
          const phrase = line.text.slice(m.start, next.end);
          const g = longerLift(phrase, m, ex);
          if (g && g.name !== next.exercise.name && words(phrase).length > words(next.text).length) {
            skip.add(k + 1);
            lastEntry = addEntry(g, phrase, line.text.slice(next.end, real[k + 2]?.start ?? line.text.length), null);
            return;
          }
        }
      }
      // "nench prss", "eench press": one odd word in front of a lift word is usually a typo of the lift's own
      // first word. Read it as that lift when it's the only one close, but keep real kinds ("hack squat").
      // "weightd", "wieghted": a typo of weighted is still weighted.
      if (k === 0 && variant && /^w[a-z]{5,}$/i.test(variant) && editDistance(variant.toLowerCase(), 'weighted') <= 2) variant = 'weighted';
      // "sfaety squat bar": a typo in front of the lift word and more of the name after it. Read the whole run
      // up to the numbers, and take the longer lift when that reads as one.
      // A real kind in front counts here only when it is in that longer name ("safety squat bbar").
      if (k === 0 && variant && fuzzy && /^[a-z]{2,}(?:\s+[a-z]{2,})?$/i.test(variant)) {
        const segTokens = tokenize(seg);
        const dataAt = segTokens.findIndex((t) => t.type !== 'WORD');
        const trail = segTokens.slice(0, dataAt === -1 ? 0 : dataAt);
        if (trail.length && trail.length <= 2) {
          const tail = seg.slice(0, trail[trail.length - 1].end);
          const phrase = `${variant} ${m.text} ${tail.trim()}`;
          const g = longerLift(phrase, m, ex);
          const names = [g?.name, ...(g?.aliases || [])].filter(Boolean).map((a) => a.toLowerCase().split(/[\s-]+/));
          const kindOk = variant.toLowerCase().split(/\s+/).every((w) => !REAL_KINDS.has(w) || names.some((a) => a.includes(w)));
          if (g && kindOk) { lastEntry = addEntry(g, phrase, seg.slice(tail.length), null); return; }
        }
      }
      // Two words in front work too ("low abr squt", "parallel abr dip"), as long as a real kind among them, like
      // "low", is in the lift's own name ("low bar squat"), so "hack squat" never turns into Back Squat.
      const vw = variant ? variant.toLowerCase().split(/\s+/) : [];
      const kinds = vw.filter((w) => REAL_KINDS.has(w));
      if (k === 0 && variant && suggest && /^[a-z]{2,}(?:\s+[a-z]{2,})?$/i.test(variant) && kinds.length < vw.length) {
        const whole = `${variant} ${m.text}`;
        // "deadlfit romanian": the same word typed after the lift word instead of before.
        // "pakte pinch", "psu press": two typos in that one word, when one lift is clearly the closest.
        const g = onlyCloseLift(whole, index) || (fuzzy ? fuzzy(`${m.text} ${variant}`, index) : null) || twoTypoLift(whole, index);
        const names = g ? [g.exercise.name, ...(g.exercise.aliases || [])].map((a) => a.toLowerCase().split(/[\s-]+/)) : [];
        const kindsOk = kinds.every((w) => names.some((a) => a.includes(w)));
        // A two-letter word like "lg" has to start the lift's name ("lg press" is Leg Press; "ss squat" stays as
        // written), or the short form it was matched to ("dn shru" is "db shrug").
        const start = (g?.matched || g?.exercise.name || '')[0]?.toLowerCase();
        if (g && kindsOk && (variant.length > 2 || start === variant[0].toLowerCase())) {
          lastEntry = addEntry({ ...g.exercise, fuzzy: g.distance, loose: true, others: g.others }, whole, seg, null);
          return;
        }
      }
      const weighted = k === 0 && variant?.toLowerCase() === 'weighted' && ex.bodyweight;
      lastEntry = addEntry(weighted ? { ...ex, weighted: true } : ex, m.text, seg, k === 0 ? variant : null);
    });
    lastLineNo = line.lineNo;
  }

  const result = { entries, notes, session };
  // The "not sure" flag: signs the reading may be wrong, so an app knows which notes to double-check.
  result.check = checkReading(result, index, original);
  if (suggest) addAsks(result, index, result.check.reasons, original);
  return result;
}

/**
 * "Which lift is "nack squat"?": a lift it isn't sure of gets a question an app can show the lifter, with the
 * closest lifts on the list to pick from (best first) and the name as written, to keep it as a lift of its own.
 * Anything else can be picked from the full list (EXERCISES) or typed. Even AI can't tell "nack squat" from
 * "hack squat" or "back squat": only the lifter knows.
 *
 *   ask: { question: 'Which lift is "nack squat"?', choices: ['Back Squat'], asWritten: 'Nack Squat' }
 */
function addAsks(result, index, reasons = [], text = '') {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The rest of the note: in a grip session, "lobs" is more likely Blob Lift than Log Press. Count the kinds of the
  // lifts it read for sure, and put choices of those kinds first. This only changes the order of the 3 choices.
  const kinds = new Map();
  for (const e of result.entries) {
    if (e.exercise && e.known && e.category && !e._loose && !e.base) kinds.set(e.category, (kinds.get(e.category) || 0) + 1);
  }
  const kindOf = (n) => index.exercises.find((x) => x.name === n)?.category;
  const byNote = (choices) => (kinds.size ? choices.map((c, k) => ({ c, k, n: kinds.get(kindOf(c)) || 0 })).sort((a, b) => b.n - a.n || a.k - b.k).map((x) => x.c) : choices);
  for (const e of result.entries) {
    let written = (e.written || '').trim();
    const rest = (e.note || '').split(',')[0].trim();
    const before = rest && /^[a-z]/i.test(rest) && new RegExp(`${esc(written)}\\s*${esc(rest)}\\s*\\d`, 'i').test(text);
    // "ET U 3x10": numbers with no lift named, after words. Ask which lift, with the closest ones to pick.
    if (!e.exercise && !written && before) {
      const choices = closestLifts(rest, index, 3).map((x) => x.name);
      if (choices.length) e.ask = { question: `Which lift is "${rest}"?`, choices: byNote(choices), asWritten: titleCase(rest) };
      continue;
    }
    // "ALE D PULL", "sandbag wa": not sure, with words left before the numbers. Ask about the whole name.
    const leftOver = !!(e.exercise && written && before && !result.check.sure);
    if (leftOver) written = `${written} ${rest}`;
    if (!e.exercise || !written || !(e.base || e._loose || !e.known || leftOver)) continue;
    const listed = (n) => index.exercises.some((x) => x.name === n);
    const asWritten = e.known ? titleCase(written) : e.exercise;
    // "hack squat" is read as a kind of squat: ask about the whole name, not just "squat".
    const typed = e.base ? e.exercise.toLowerCase() : written;
    // Always the 3 closest lifts: its own reading first, then the close calls, then the next closest on the list.
    const choices = [];
    for (const n of [(e._loose || leftOver) && e.known ? e.exercise : null, e.base, ...(e.suggestions || []), ...closestLifts(typed, index, 6).map((x) => x.name)]) {
      if (n && listed(n) && !choices.includes(n) && choices.length < 3) choices.push(n);
    }
    e.ask = { question: `Which lift is "${typed}"?`, choices: byNote(choices) };
    if (!choices.some((c) => c.toLowerCase() === asWritten.toLowerCase())) e.ask.asWritten = asWritten;
  }
}

/**
 * The lifter's answer to an ask: chooseLift(result, 0, 'Back Squat'). Returns a new result with that lift, marked
 * `chosen: true`, and the "not sure" reason for it taken off. A name that isn't on the list is kept as written, as
 * a lift of the lifter's own. The sets stay as they were read.
 */
export function chooseLift(result, i, name, options = {}) {
  const index = options.index || (options.exercises?.length ? buildIndex(options.exercises) : (DEFAULT_INDEX ??= buildIndex()));
  const old = result?.entries?.[i];
  const want = String(name || '').trim();
  if (!old || !want) return result;
  const low = want.toLowerCase();
  const ex = index.exercises.find((x) => [x.name, ...x.aliases].some((a) => a.toLowerCase() === low));
  const entry = { ...old, exercise: ex ? ex.name : titleCase(want), category: ex ? ex.category || null : null, known: !!ex, chosen: true };
  for (const k of ['guessed', 'base', 'suggestions', 'ask']) delete entry[k];
  const w = old.written || old.exercise || 'a lift';
  // "ET U 3x10", "sandbag wa 3x8": the ask was about more than the name read. Those words were the name, not a note.
  const asked = /^Which lift is "(.*)"\?$/.exec(old.ask?.question || '')?.[1] || '';
  const askedWords = new Set(asked.toLowerCase().match(/[a-z]+/g) || []);
  const rest = asked && old.written !== asked ? asked.slice(old.written ? old.written.length : 0).trim() : '';
  if (rest && (old.note || '').split(',')[0].trim() === rest) {
    const left = old.note.split(',').slice(1).join(',').trim();
    if (left) entry.note = left; else delete entry.note;
    entry.written = asked;
  }
  const nameless = result.entries.filter((e) => !e.exercise).length === 1 && !old.exercise;
  const aboutThisLift = (r) => r === `guessed "${old.written}" as ${old.exercise}` || r === `read "${old.written}" as a kind of ${old.base}`
    || r.startsWith(`didn't know the lift "${w}"`) || (nameless && r === 'numbers with no lift named')
    || (rest && r.startsWith(`guessed "${old.written}" as ${old.exercise}, with "`))
    || (rest && [...askedWords].some((x) => r === `didn't understand "${x}" next to a number` || r.startsWith(`"${x}" might be`)));
  const reasons = (result.check?.reasons || []).filter((r) => !aboutThisLift(r));
  return { ...result, entries: result.entries.map((e, j) => (j === i ? entry : e)), check: { sure: reasons.length === 0, reasons } };
}
