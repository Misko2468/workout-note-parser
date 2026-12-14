/**
 * Gym talk that names a weight without a number: "2 plates and a 25", "a plate and a quarter",
 * "4 plates + 10", "3 wheels", "the bar", "the 100s", "2 hundy". This writes those as plain weights before the note is read.
 *
 * Plates are 45s a side on a 45 lb bar, so each plate is 90 lb on the bar. Anything added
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
    /\b(?:(\d|a|one|two|three|four|five|six|seven|eight)\s+)?plates?(?:\s+(?:a|each|per)\s+side)?\s*(and|\+|&|n|plus)\s*(an?\s+)?(quarters?|dimes?|nickels?|45|35|25|10|5|2\.5)(?:s|'s)?(?:\s+(?:a|each|per)\s+side)?\b(?!\s*(?:lbs?|kgs?|pounds?|kilos?|reps?|sets?)\b)/gi,
    (all, c, join, a, e) => {
      // "2 plates and 5x5" is the sets, not a nickel: a bare number needs "a" or "+" in front of it.
      if (!a && !/[a-z]/i.test(e) && !/^(?:\+|plus)$/i.test(join)) return all;
      return `${45 + 90 * count(c) + 2 * extra(e)}lb `;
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
