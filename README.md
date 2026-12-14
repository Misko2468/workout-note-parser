# Workout Note Parser

**Turns the workout notes people actually type into clean, structured data, with no AI.**

```
deadlift 3x5 @ 405, grip gave out
```

```json
{
  "exercise": "Deadlift",
  "sets": [
    { "reps": 5, "weight": 405, "unit": "lb" },
    { "reps": 5, "weight": 405, "unit": "lb" },
    { "reps": 5, "weight": 405, "unit": "lb" }
  ],
  "note": "grip gave out"
}
```

**Try it in your browser:** [misko2468.github.io/workout-note-parser](https://misko2468.github.io/workout-note-parser/)
(or download the repo and double-click `docs/index.html`; it works offline).
It's a test dashboard: type your own notes and see what it reads, load any of the 208 example notes to compare
against the hand-written answer, run them all for a score, and save a report when it reads something wrong.

---

## Why I built this

I build Aurochs, a training app for grip and strongman athletes. Its quick-log notepad lets you type a workout the
way you'd text it to a friend, and today an AI model turns that text into sets and reps.

That works, but every note costs money, needs an internet connection, takes a second or two, and can come back
slightly different each time. Gym notes are a small, predictable language, so I wanted to see how far plain code
could go. This library is the result, and it's built to take over that job in the app.

| | AI model | This parser |
|---|---|---|
| Cost per note | paid per call | free |
| Speed | a trip over the network | about 1 millisecond |
| Works offline | no | yes |
| Same note, same answer | not always | always |
| Can explain its answer | no | every rule is in the code |

## How accurate is it?

Accuracy is measured, not guessed. There are two sets of notes, each answer written by hand:

| Test set | Notes | Fully right | Fields right |
|---|---|---|---|
| Main set (`bench/notes.json`), used while building | 154 | 154 (100%) | 100% |
| Held-out set (`bench/holdout.json`), first run before any tuning | 54 | 46 (85%) | 97% |
| Held-out set after fixing what it caught | 54 | 54 (100%) | 100% |

The held-out first run is the honest number: those notes were written after the parser was built, and it got 85%
of them completely right (every exercise, set, rep, weight and side) and 97% of individual fields right before I
changed anything. "Fully right" is strict: one wrong field anywhere in a multi-exercise note counts the whole note
as wrong.

```
$ node bench/run.js
Workout note parser benchmark (notes.json): 154 hand-checked notes

  Notes parsed exactly right: 154/154 (100.0%)
  Fields right:               1817/1817 (100.0%)
  Speed:                      0.85 ms per note, no AI, no network
```

## What it understands

Built from how people really write in the gym, including the shorthand:

- **Sets, reps and weight in any order:** `3x5 @ 405`, `315x5x3`, `3x5x315`, `405 for 3 sets of 5`, `5 reps x 3 sets at 205`
- **Lists:** `225 x 8, 8, 7`, `5/5/4 @ 100kg`, `135x10, 185x5, 225x3`, `95x8 x8 x7`
- **Units:** lb, kg, `#`, pood, plates (`2 plates` = 225 lb), dumbbell pairs (`db bench 3x10 80s` = the 80s)
- **Effort and extras:** RPE (`@8`, `rpe 8`), RIR, rest (`rest 3 min`), tempo, warm-ups, AMRAP (`5+`), PRs, missed reps
- **Grip training:** Captains of Crush grippers (`coc #1.5 x2 RH`, `T x15`), right/left hand, dead hangs and timed
  holds (`1:30`, `45s`), plate pinch (`2x25 for 45s` = two 25s), hub, blob, wrist roller, rolling thunder, axle work
- **Strongman:** log, axle, yoke, farmers (`225/hand 3x100ft`), stones, sandbag, frame, keg, sled, with distances in ft, m or yd
- **Whole sessions:** many exercises in one note, on one line or many, with headings like `Leg day 12/13` kept as notes
- **Typos and unknown lifts:** `sqaut` is guessed as Back Squat (and marked as a guess); `zottman curl` is kept as
  its own exercise instead of being dropped

110 exercises are built in (27 grip, 26 strongman), and you can add your own.

## Use it

Needs Node 18 or newer, or any modern browser. No dependencies. It isn't on npm yet, so clone the repo and import it:

```js
import { parseNote } from './workout-note-parser/src/index.js';

const { entries, notes } = parseNote('coc #1 x5 RH, x3 LH\nfarmers 225/hand 3x100ft');
// entries[0] -> { exercise: 'Gripper', sets: [{ reps: 5, level: '#1', side: 'R' }, { reps: 3, level: '#1', side: 'L' }] }
// entries[1] -> { exercise: "Farmer's Walk", sets: [ 3 x { weight: 225, unit: 'lb', distance: 100, distanceUnit: 'ft', side: 'each' } ] }
```

Options:

```js
parseNote(text, {
  unit: 'kg',                 // weights with no unit are kg (default 'lb'); a note that writes kg anywhere switches on its own
  exercises: [                // teach it your own lifts (checked before the built-in list)
    { name: 'Tsar Grip Row', category: 'grip', aliases: ['tsar grip'] },
  ],
  fuzzy: false,               // turn off typo guessing
});
```

From the command line:

```
$ node bin/cli.js --summary "squat 315x5x3, felt fast"
Back Squat: 315lb x 5, 315lb x 5, 315lb x 5  // felt fast
```

### What comes back

Each entry is one exercise. Each set is listed on its own (`3x5` becomes three sets), with only the fields that apply:

| Field | Meaning |
|---|---|
| `reps` | reps done |
| `weight`, `unit` | load, `lb` or `kg` |
| `bodyweight` | body-weight exercise (pull-ups, hangs); with `weight` it means added weight |
| `level` | gripper level: `Guide`, `Sport`, `Trainer`, `#0.5` up to `#4` |
| `seconds` | time for hangs and holds |
| `distance`, `distanceUnit` | carries: `ft`, `m` or `yd` |
| `side` | `R`, `L`, `each` or `both` |
| `rpe`, `rir`, `rest`, `tempo` | effort, reps in reserve, rest in seconds, tempo like `3-1-X-0` |
| `warmup`, `amrap`, `failed`, `pr` | flags |

Each entry also has `exercise`, `written` (the words used), `category`, `known` (false if it wasn't in the list),
and when present `note` (the leftover words, like "grip gave out"), `gear` (straps, belt, chalk), `base` (closest
known lift for a variant like "pause squat") and `guessed` (name guessed from a typo).

## How it works

Four plain steps, no model and no randomness, so the same note always gives the same answer:

1. **Split** the note into lines (new lines, `;`, "then", ends of sentences).
2. **Find exercise names** in each line, longest match first, so "bench press" beats "press".
3. **Read the numbers** after each name. `src/lexer.js` turns text into tokens (`405`, `x`, `@`, `RH`, `100ft`), and
   `src/parse.js` decides what each number is. Most of the work is ambiguity: in `315x5` the big number is the weight,
   in `3x5` it's sets, `@8` is effort but `@ 135` is weight, `1` after a gripper name is a gripper level, and `m` means
   meters on a carry but minutes on a hold.
4. **Keep the leftover words** as the note.

Every rule has a comment explaining why it's there, and every bug the test sets caught has its own commit, so the
history shows how the rules were found.

## Run the tests

```
npm test                       # unit tests + every note in both test sets
node bench/run.js --misses     # score the main set and show any misses
node bench/run.js --holdout    # score the held-out set
node scripts/build-demo.js     # rebuild the test dashboard after changing src/ or bench/
```

## Limits

- English notes only.
- When a note is truly ambiguous it picks the most common reading. `bench 3x20` is read as 3 sets of 20 reps, not
  20 lb for 3 reps.
- "Plates" assumes 45 lb plates a side on a 45 lb bar (20 kg on 20 kg in kg mode), which is wrong for machines
  like a leg press.
- Free-text feelings ("felt heavy") are kept as a note, not scored.

## License

MIT, by Michael Schemmel.
