/**
 * Gym talk that names a weight without a number: "2 plates and a 25", "a plate and a quarter",
 * "4 plates + 10", "3 wheels", "the bar", "the 100s", "2 hundy". This writes those as plain weights before the note is read.
 *
 * Plates are 45s a side on a 45 lb bar, so each plate is 90 lb on the bar (in kilos, 20s on a 20 kg bar). Anything added
 * after the plates ("and a 25", "+ 10", "and a dime") is one more plate a side, so twice its weight.
 */

const COUNT = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const EXTRA = { quarter: 25, quarters: 25, dime: 10, dimes: 10, nickel: 5, nickels: 5 };

const count = (w) => (w ? (/^\d$/.test(w) ? Number(w) : COUNT[w.toLowerCase()] ?? 1) : 1);
const extra = (w) => EXTRA[w.toLowerCase()] ?? Number(w);

export function plateSlang(text, unit = 'lb') {
  // "3 wheels" is gym talk for 3 plates.
  text = text.replace(/\b(\d|a|one|two|three|four|five|six|seven|eight)\s+wheels?\b/gi, '$1 plates');
  // "2 plates and a 25", "plate and a quarter", "4 plates + 10", "2 plates a side and a dime".
  text = text.replace(
    /\b(?:(\d|a|one|two|three|four|five|six|seven|eight)\s+)?plates?(?:\s+(?:a|each|per)\s+side)?\s*(and|\+|&|n|plus)\s*(an?\s+)?(quarters?|dimes?|nickels?|45|35|25|20|15|10|5|2\.5|1\.25)(?:s|'s)?(?:\s+(?:a|each|per)\s+side)?\b(?!\s*(?:lbs?|kgs?|pounds?|kilos?|reps?|sets?)\b)/gi,
    (all, c, join, a, e) => {
      // "2 plates and 5x5" is the sets, not a nickel: a bare number needs "a" or "+" in front of it.
      if (!a && !/[a-z]/i.test(e) && !/^(?:\+|plus)$/i.test(join)) return all;
      // In a kilo gym a plate is 20 kg a side on a 20 kg bar.
      return unit === 'kg' ? `${20 + 40 * count(c) + 2 * extra(e)}kg ` : `${45 + 90 * count(c) + 2 * extra(e)}lb `;
    },
  );
  // "the 100s", "pair of 80s": dumbbells, by the number on them.
  text = text.replace(/\b(?:the|a\s+pair\s+of|pair\s+of)\s+(\d{2,3})(?:s|'s)\b/gi, (all, n) => `${n}${unit === 'kg' ? 'kg' : 'lb'}`);
  // "2 hundy", "a hunnid": 200, 100.
  text = text.replace(/\b(\d|a|one|two|three|four|five|six)\s*(?:hundy|hunnid|hundo|hunid)s?\b/gi, (all, c) => String(count(c) * 100));
  // "the bar", "empty bar", "just the bar": the bar on its own, 45 lb (20 kg).
  const bar = unit === 'kg' ? '20kg' : '45lb';
  text = text.replace(/\b(?:just\s+the|the\s+empty|an?\s+empty|empty)\s+bar\b/gi, bar);
  text = text.replace(/(^|[\s,:-])(?:the\s+)?bar\b(?=\s*(?:[x×*]\s*\d|for\b|,|$))/gim, (all, lead) => `${lead}${bar}`);
  return text;
}

const SET = String.raw`(\d+(?:\.\d+)?\s*(?:lbs?|kgs?)?\s*[x×*]\s*\d+)`;

/**
 * "225x5, same, same", "405x3 ditto", "315x5 then same again x2": the set before it, again.
 * Written out as the set itself, so "225x5, same, same" reads as "225x5, 225x5, 225x5".
 * "same weight" and "same as last week" are left alone.
 */
export function repeatSlang(text) {
  // "same again x2", "ditto x3": that many more.
  text = text.replace(new RegExp(String.raw`${SET}\s*,?\s*(?:(?:and|then)\s+)*(?:same|ditto)(?:\s+again)?\s*[x×*]\s*(\d)\b`, 'gi'),
    (all, set, n) => [set, ...Array(Number(n)).fill(set)].join(', '));
  // "same", "same, same", "ditto": one more each time.
  text = text.replace(new RegExp(String.raw`${SET}((?:\s*,?\s*(?:(?:and|then)\s+)?(?:same|ditto)\b(?:\s+again)?(?=\s*(?:$|[,;.!]|and\b|then\b|same\b|ditto\b)))+)`, 'gim'),
    (all, set, more) => [set, ...(more.match(/same|ditto/gi) || []).map(() => set)].join(', '));
  return text;
}

/**
 * Rounds and EMOMs: "3 rounds: 10 push ups, 10 dips" is 3 sets of 10 of each;
 * "EMOM 10 min deadlift 2 reps 315" is 10 sets of 2 at 315 (one set every minute).
 * Each exercise in the round is written out on its own line with its sets: "push ups 3x10".
 */
export function roundsSlang(text) {
  return text.split('\n').map((line) => {
    // "EMOM 10 min deadlift 2 reps 315", "every minute for 8 minutes: 3 cleans"
    let m = line.match(/^\s*(?:emom|e1mom|every\s+minute(?:\s+on\s+the\s+minute)?)\s*(?:for\s+|x\s*)?(\d+)\s*(?:min(?:ute)?s?|m)?\s*[:,-]?\s+(.+)$/i);
    if (m) {
      const rounds = Number(m[1]);
      const rest = m[2];
      if (/\b\d+\s*reps?\b/i.test(rest)) return rest.replace(/\b(\d+)\s*reps?\b/i, `${rounds}x$1`);
      const items = roundItems(rest, rounds);
      return items ?? line;
    }
    // "3 rounds: 10 push ups, 10 dips", "4 rounds of 5 pull ups and 10 push ups"
    m = line.match(/^\s*(?:did\s+)?(\d+)\s*(?:rounds?|circuits?|times\s+through)\s*(?:of\s+)?[:\-–]?\s*(.+)$/i);
    if (m) return roundItems(m[2], Number(m[1])) ?? line;
    return line;
  }).join('\n');
}

// "10 push ups, 15 dips and 20 sit ups" -> "push ups 3x10\ndips 3x15\nsit ups 3x20", or null if it isn't that shape.
function roundItems(rest, rounds) {
  const parts = rest.split(/\s*(?:,|\+|&|\/|\band\b|\bthen\b)\s*/i).filter((p) => p.trim());
  if (parts.length < 1) return null;
  const out = [];
  for (const p of parts) {
    const m = p.trim().match(/^(\d+)\s*(?:x\s*)?([a-z][a-z' -]*?)(\s+(?:at|@|with)\s+\d+(?:\.\d+)?\s*(?:lbs?|kgs?)?)?$/i);
    if (!m) return null;
    out.push(`${m[2]} ${rounds}x${m[1]}${m[3] || ''}`);
  }
  return out.join('\n');
}

/**
 * "bench 60x10 80x5 100x3 kg": one unit at the end of a line of sets is for every set in it,
 * not just the last number. Writes it onto the weight of each set: "60kg x10 80kg x5 100kg x3".
 */
export function trailingUnit(text) {
  return text.split('\n').map((line) => {
    const end = line.match(/(\d+(?:\.\d+)?\s*[x×*]\s*\d+(?:\.\d+)?)\s*(kgs?|kilos?|kilograms?|lbs?|pounds?)\s*$/i);
    if (!end) return line;
    const body = line.slice(0, end.index + end[1].length);
    const pairs = [...body.matchAll(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/gi)];
    // Only when the line has more than one set and names no unit anywhere else.
    if (pairs.length < 2 || /\d\s*(?:kgs?|kilos?|lbs?|pounds?)\b/i.test(body)) return line;
    const unit = end[2].toLowerCase().startsWith('k') ? 'kg' : 'lb';
    // The weight is the bigger number of each pair ("60x10" is 60 for 10, "10x60" too).
    return body.replace(/(\d+(?:\.\d+)?)\s*([x×*])\s*(\d+(?:\.\d+)?)/gi, (all, a, x, b) =>
      Number(a) >= Number(b) ? `${a}${unit} ${x}${b}` : `${a}${x}${b}${unit}`);
  }).join('\n');
}
