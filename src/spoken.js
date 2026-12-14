/**
 * Notes said out loud and typed by a phone's voice typing come out in words:
 * "bench three sets of five at two twenty five". This turns the spoken numbers
 * into digits ("bench 3 sets of 5 at 225") before the note is read.
 *
 * Gym weights are said in pieces: "two twenty five" is 225, "one eighty five" is 185,
 * "four oh five" is 405, "three fifteen" is 315, "two hundred" is 200.
 */

const ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const W = (o) => Object.keys(o).join('|');
const ONE = `(?:${W(ONES)})`;
const TEEN = `(?:${W(TEENS)})`;
const TEN = `(?:${W(TENS)})`;
// 1 to 99 in words: "five", "fifteen", "twenty five", "twenty-five".
const UNDER_100 = `(?:${TEN}(?:[\\s-]+${ONE})?|${TEEN}|${ONE})`;

function small(words) {
  const parts = words.toLowerCase().split(/[\s-]+/);
  let n = 0;
  for (const p of parts) n += ONES[p] ?? TEENS[p] ?? TENS[p] ?? 0;
  return n;
}

export function spokenNumbers(text) {
  if (!/[a-z]/i.test(text)) return text;
  let t = text;

  // "gripper number one and a half": the #1.5 gripper. Done first, so "number one ten reps" isn't 110.
  t = t.replace(new RegExp(`\\bnumber\\s+(${ONE}|\\d)(\\s+and\\s+a\\s+half|\\.5)?\\b`, 'gi'),
    (_, n, half) => `#${ONES[n.toLowerCase()] ?? n}${half ? '.5' : ''}`);

  // "two hundred (and) twenty five", "a hundred"
  t = t.replace(new RegExp(`\\b(${ONE}|a|one)\\s+hundred(?:\\s+(?:and\\s+)?(${UNDER_100}))?\\b`, 'gi'),
    (_, h, rest) => String((h.toLowerCase() === 'a' ? 1 : ONES[h.toLowerCase()]) * 100 + (rest ? small(rest) : 0)));
  // "four oh five", "three o five": 405, 305
  t = t.replace(new RegExp(`\\b(${ONE})\\s+(?:oh|o|zero)\\s+(${ONE})\\b`, 'gi'),
    (_, h, o) => String(ONES[h.toLowerCase()] * 100 + ONES[o.toLowerCase()]));
  // "two twenty five", "one eighty five", "three fifteen", "two sixty": a digit, then 10 to 99.
  t = t.replace(new RegExp(`\\b(${ONE})\\s+(${TEN}(?:[\\s-]+${ONE})?|${TEEN})\\b`, 'gi'),
    (_, h, rest) => String(ONES[h.toLowerCase()] * 100 + small(rest)));
  // Plain numbers: "twenty five", "twelve", "five". "one arm", "two hands" and
  // "the last one" stay words; the lexer already reads those.
  t = t.replace(new RegExp(`\\b(${UNDER_100})\\b(?!\\s+(?:arm|hand|leg)(?:ed|s)?\\b)`, 'gi'), (m, _w, at, all) => {
    if (/^one$/i.test(m) && !/\d\s*$|\b(?:of|for|at|times|by|x|number)\s+$/i.test(all.slice(0, at))) return m;
    return String(small(m));
  });

  // "225 times 5 times 3", "3 by 5": the same as x.
  t = t.replace(/(\d)\s+(?:times|by)\s+(?=\d)/gi, '$1x');
  // "for 100 feet 2 times" at the end: 2 sets.
  t = t.replace(/\b(\d+)\s+times\b(?!\s*\d)/gi, 'x$1');
  return t;
}
