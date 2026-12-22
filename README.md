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

It also reads how the workout went, and copes with notes typed in a rush:

```
dedlfit 1x5 425, grip rolled on the last one. 4/5 stars, used chalk
```

```json
{
  "entries": [{ "exercise": "Deadlift", "guessed": true,
                "sets": [{ "reps": 5, "weight": 425, "unit": "lb", "formBreak": true }] }],
  "session": { "rating": 4, "chalk": true }
}
```

**Try it in your browser:** [misko2468.github.io/workout-note-parser](https://misko2468.github.io/workout-note-parser/)
(or download the repo and double-click `docs/index.html`; it works offline).
It's a test dashboard: type your own notes and see what it reads, load any of the 867 example notes to compare
against the hand-written answer, run them all for a score, and save a report when it reads something wrong.
Each reading says whether it's **sure**, and a lift it isn't sure of asks **which one?**, with the closest lifts
to pick from, the name as written, or anything else from the list.

It also has a **program importer**: paste a whole training program (weeks, days, sets, reps, percents, rest times)
and it comes back in the same shape the Aurochs app saves. See [Program importer](#program-importer) below, or the
**Program import** tab on the dashboard.

And a **meal reader**: type what you ate ("2 eggs, toast with butter, coffee with milk") and get food lines with
amounts, grams, calories and macros, in the same shape the Aurochs app makes from the AI's answer. It's built to
cut most of the app's paid AI calls for food logging, with the AI kept as a backup for meals it isn't sure of. See
[Meal reader](#meal-reader-food-typing) below, or the **Meal reader** tab on the dashboard.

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

Accuracy is measured, not guessed. Every example note has an answer written by hand, and new kinds of notes were
written and scored *before* the parser was changed to handle them, so the first-run numbers are on record:

| Test | Notes | Fully right |
|---|---|---|
| Held-out set, first run (written after the parser was built, never used to tune it) | 54 | 46 (85%), 97% of fields |
| Bad misspellings (`dedlfit`, `barbel rows`, `lgo press`), written first, first run | 39 | 19 (49%) |
| Workout details (stars, chalk, stopping early...), written first, first run | 30 | 2 (7%) |
| 20 more unseen notes for misspellings and details, after those were built, first run | 20 | 20 (100%) |
| Round 2: 40 harder notes (worse typos, more ways to write details), written first, first run | 40 | 32 (80%) |
| Round 2: 20 more unseen notes after those fixes, first run | 20 | 18 (90%) |
| Round 3: 40 grip, strongman and full-session notes, written first, first run | 40 | 30 (75%) |
| Round 3: 20 more unseen notes after those fixes, first run | 20 | 18 (90%) |
| Round 4: 40 spoken and phone-typed notes (`two twenty five`, `225×5 ×3`), written first, first run | 40 | 24 (60%) |
| Round 4: 20 more unseen notes after those fixes, first run | 20 | 20 (100%) |
| Round 5: 40 training-style and gym-slang notes (`2 plates and a 25`, `225x5, same, same`), written first, first run | 40 | 20 (50%) |
| Round 5: 20 more unseen notes after those fixes, first run | 20 | 20 (100%) |
| Round 6: 40 kilo and Spanish notes (`100k`, `60x10 80x5 100x3 kg`, `sentadilla 3 series de 5`), written first, first run | 40 | 20 (50%): kilos 18/20, Spanish 2/20 |
| Round 6: 20 more unseen kilo and Spanish notes after those fixes, first run | 20 | 19 (95%) |
| Round 7: 20 crazy misspellings (`dddeadliffft`, `sqwaaat`, `eadlift`, `bnch prs`, `hamer kurls`), written first, first run | 20 | 15 (75%) |
| Round 7: 20 more unseen crazy misspellings after those fixes, first run | 20 | 19 (95%) |
| Round 8: 20 more crazy misspellings (`SQUATTTTT`, `dlft`, `ohhp`, `shoulderpres dumbels`), written first, first run | 20 | 19 (95%) |
| Round 8: 20 more unseen crazy misspellings after that fix (`bneh`, `deadlfit romanian`), first run | 20 | 18 (90%) |
| Round 9: 20 more crazy misspellings (`inclyne benhc`, `sklul crushres`, `lgpress`), written first, first run | 20 | 19 (95%) |
| Round 10: 20 crazy grip and strongman misspellings (`cok #2`, `plaet pinsh`, `vikng pres`, `husafel`), written first, first run | 20 | 20 (100%) |
| Round 10: 30 more crazy misspellings after those all passed (`benhc 225x5, 245x3`, `hamr curlz`), first run | 30 | 29 (97%) |
| Round 11: 20 crazy misspellings in kilos, spoken numbers and multi-lift notes (`sqauttt 140 kilos`, `dedlfitt four oh five`), written first, first run | 20 | 20 (100%) |
| Round 11: 30 more crazy misspellings on less common lifts (`trapbr dedlift`, `god mornigns`, `wrist rolr 3 trips 15`), first run | 30 | 29 (97%) |
| Round 12: 20 crazy misspellings (`FRNT SQAUT`, `clsoe grip bnech`, `puuuulups`, `piinch blok`), written first, first run | 20 | 20 (100%) |
| Round 12: 30 more crazy misspellings on rare lifts (`hand ovr hand pul`, `nale bending`, `l sitt`), first run | 30 | 28 (93%) |
| Round 13: 20 crazy misspellings (`dedd lifft`, `romainian dl`, `faecpulls`, `weightd pullups`), written first, first run | 20 | 19 (95%) |
| Big sweep: 6,780 machine-made misspellings of every lift name, first run (see below) | 6,780 | 6,128 lift names right (90.4%) |
| 1k run: 975 new machine-made misspellings (a new seed), after the big sweep fixes, first run | 975 | 935 lift names right (95.9%) |
| Second 1k run: 968 more new misspellings (seed 3), first run | 968 | 936 lift names right (96.7%) |
| Third 1k run: 973 more new misspellings (seed 4), first run | 973 | 936 lift names right (96.2%) |
| Fourth 1k run: 974 more new misspellings (seed 5), first run | 974 | 953 lift names right (97.8%) |
| Fifth 1k run: 968 more new misspellings (seed 6), first run | 968 | 939 lift names right (97.0%) |
| Sixth 1k run: 970 more new misspellings (seed 7), first run | 970 | 940 lift names right (96.9%) |
| Seventh 1k run: 970 more new misspellings (seed 8), first run | 970 | 959 lift names right (98.9%) |
| Eighth 1k run: 963 more new misspellings (seed 9), first run | 963 | 955 lift names right (99.2%) |
| Ninth 1k run: 958 more new misspellings (seed 10), first run after the push for 100% | 958 | 954 lift names right (99.6%); the other 4 offer the right lift to pick (100%) |
| Main set today (`bench/notes.json`) | 653 | 653 (100%) |
| Held-out set today (`bench/holdout.json`) | 214 | 214 (100%) |

"Fully right" is strict: one wrong field anywhere in a multi-exercise note, or one wrong workout detail, counts the
whole note as wrong. The first runs are the honest numbers; the 100% rows show the parser after fixing what the
tests caught, and every fix is its own commit with its before and after score.

```
$ node bench/run.js
Workout note parser benchmark (notes.json): 653 hand-checked notes

  Notes parsed exactly right: 653/653 (100.0%)
  Fields right:               8561/8561 (100.0%)
  Speed:                      0.79 ms per note, no AI, no network
```

## Does it know when it might be wrong?

Yes. Every result has `check: { sure, reasons }`. The idea: an app trusts the readings it's sure of and sends only
the rest to an AI model (or asks the user), so AI is the backup, not the default.

```js
parseNote('bench 135x10 waremup, 225x5').check
// { sure: false, reasons: ['"waremup" might be "warmup"', 'didn\'t understand "waremup" next to a number'] }
```

It's not sure when a lift isn't known, was read as a kind of another lift, or was a wild typo read because only one lift came close, when a word it doesn't understand sits
right next to a number (`rp 8`, `3 snec`), when a leftover word is a letter or two off a gym word (`waremup`,
`fiev`), when numbers were left over, or when the numbers are ones nobody could lift.

To score it, `bench/check.js` takes all 867 example notes and makes typo versions of them (1 to 3 typos each, the
first letter left alone), then checks every reading against the hand-written answer. On typo versions it had never
seen (`node bench/check.js --unseen`):

| | |
|---|---|
| Wrong readings it flagged as not sure | 90.1% |
| Wrong exercises or sets it flagged | 93.0% |
| Right readings it called sure | 84.4% |
| Clean example notes called sure | 838 of 867 (97%) |

The typo test is meant to be hard, so about 4 in 10 of those notes get flagged; on the clean notes it's about 3 in
100, and those are mostly the crazy misspellings, which are flagged on purpose.

## Did you mean ...?

When a name might be a real lift that isn't in the list, it's kept as written and the entry lists the closest
lifts so an app can ask:

```js
parseNote('hack squat 3x10 180').entries[0].suggestions   // ['Back Squat']
```

A wild typo that only one lift comes close to is read as that lift and marked not sure, so an app can double-check:

```js
parseNote('vench 5x5 225').entries[0].exercise   // 'Bench Press'
parseNote('vench 5x5 225').check.reasons         // ['guessed "vench" as Bench Press']
```

### Which one?

Some typos can't be settled by any reader, even AI: `nack squat` is one key off Back Squat, but it could just as well
be a hack squat. So any lift it isn't sure of comes with a question an app can show the lifter, with the 3 closest
lifts on the list (best first) and the name as written, to keep it as a lift of their own:

```js
parseNote('nack squat 3x10 225').entries[0].ask
// { question: 'Which lift is "nack squat"?', choices: ['Back Squat', 'Box Squat', 'Safety Bar Squat'], asWritten: 'Nack Squat' }
parseNote('farmes 135x5').entries[0].ask.choices   // ['Frame Carry', "Farmer's Walk", 'Calf Raise']
```

Anything else can be picked from the full list (`EXERCISES`) or typed. `chooseLift` puts the lifter's answer in and
takes off the "not sure" for that lift:

```js
const res = chooseLift(parseNote('nack squat 3x10 225'), 0, 'Back Squat');
res.entries[0]   // { exercise: 'Back Squat', known: true, chosen: true, sets: [...] }
res.check.sure   // true
```

A sure reading asks nothing, so the lifter is only asked when it matters.

The rest of the note sets the order of the choices. `lobs` is one typo away from both Log Press and Blob Lift. In a
grip session the 3 choices start with Blob Lift; with yoke and stones around it, Log Press comes first. Only the order
changes: it still asks.

```js
parseNote('plate pinch 3x30 45\nlobs 3x8 60\ngripper 5x5').entries[1].ask.choices   // ['Blob Lift', 'Log Press', 'Stone Over Bar']
parseNote('yoke 3x40 500\nlobs 3x5 200\natlas stone 5x1 300').entries[1].ask.choices // ['Log Press', 'Stone Over Bar', 'Blob Lift']
```

It's looser than the typo guess: the first letter can be wrong, hitting the key next to the right one counts as half
a typo, and spelling by sound counts (`skwat`, `kurls`). Each word still has to be close, so a real lift that isn't
in the list, like `reverse hyper` or `pec deck`, isn't pushed onto another one.

`bench/suggest.json` has 70 badly typed names and 10 real lifts that aren't in the list, written before the code.
Before: 53 of the 70 were read right and the other 17 got nothing. Now 69 of 70 are read right straight away, and all 10 real lifts stay "not in the list" (`node bench/suggest.js`).

## The big misspelling sweep

Hand-written typo rounds only test the typos someone thought of. `bench/sweep.js` makes 6,780 by machine instead:
every name and nickname of all 109 lifts, typed wrong 14 ways each with the common slips of a rushed thumb (a letter
dropped, doubled or swapped, the key next door, spelled by sound, a space added or lost, two of those at once, or all
caps), inside a note like `{name} 3x8 135`. A typo that's as close to another lift's name as to its own is left out
(164 of them), since no one could say which was meant. It scores only whether the right lift was read.

| | Before | Now |
|---|---|---|
| Read as the right lift | 6,128 (90.4%) | 6,746 (99.5%) |
| Not read at all | 507 | 28 |
| Wrong lift, but marked not sure | 110 | 6 |
| Wrong lift, called sure | 35 | 0 |
| Not read right, but the right lift is one of the 3 choices it asks with | | 34 |
| Read right, or one tap away | | 6,780 (100%) |

What the sweep found, each fixed in its own commit with the new score:

- a typo in the words after or before a shorter lift name (`lcose grip bench press`, `sandbag karry`) read as the shorter lift
- a dropped first letter (`eg curls`, `ire flip`), now read and marked not sure
- names spelled by sound (`aksle press`, `gud morning`, `leg ekstension`)
- a typo in a name that starts with a number (`18 inch deadlft`), now read and marked not sure
- a space typed inside a word (`sq uat`, `db ben ch press`): spaces went from 86.8% to 98.2% right
- names with "of" or "and" in them (`captans of crush`, `axle lcean and press`)

Then a 1k run on typos it had never seen (`node bench/sweep.js --seed 2 --per 2`, 975 of them) got 935 right
(95.9%) on the first run. Its misses led to three more fixes: taking the lift that's clearly closest (`bb kurl`,
`lsed`), reading on through gym words that are part of a name (`la pull down`, `kkeg run`, `double ovehrand`), and
long names that a typo breaks into other names (`axle clean and presz`, `lo clean and press`). It now reads 953 of
those 975 (97.7%).

A second 1k run (`--seed 3`) got 936 of 968 right (96.7%) on the first run. Two more fixes, for the first two
letters swapped (`ebnch press`, `rtuck pull`, which used to read as Rack Pull and be called sure) and a silent gh or
end e (`block weite`), bring it to 941 (97.2%).

A third 1k run (`--seed 4`) got 936 of 973 right (96.2%) on the first run. Most of its single-typo misses were in
two-letter short forms, so a typo there is now read when only one lift fits (`ba rollout`, `c bench`,
`bd bench press`, `cb swings`, marked not sure), and a stray space next to a small word joins too
(`safety squ at bar`). It now reads 945 (97.1%). Nearly all of what's left has two typos in one name.

A fourth 1k run (`--seed 5`) got 953 of 974 right (97.8%) on the first run, the best first run yet. Two fixes came
out of it: a short form hit with the key next door is now read when only one lift fits (`lv squat`, `vb squat`,
marked not sure), and a typo that's one letter from two lifts is marked not sure instead of picking one with
confidence (`farmes` could be Frame Carry or Farmer's Walk). It now reads 954 (97.9%), with none wrong and called sure.
The first letter hit with the key next door (`nent over row`) is still left unread on purpose: reading it would
turn a real lift the list doesn't have, like `hack squat`, into Back Squat.

A fifth 1k run (`--seed 6`) got 939 of 968 right (97.0%) on the first run, with none wrong and called sure. Two
single-typo misses were fixed: a long name with one word spelled by sound (`aksle clean and press`) and "fat" with
its first letter left off, which read as the word "at" (`at grip hold`). It now reads 941 (97.2%). The same round
made the close-name search about 5 times faster, so a whole note now takes under a millisecond on average.

A sixth 1k run (`--seed 7`) got 940 of 970 right (96.9%) on the first run, with none wrong and called sure. Most
misses had two typos in one name, so those are now read when one lift is clearly the closest: one word may have one
more typo than usual, two typos in all at most, and the next lift has to be a whole typo further off (`bb qsaut`,
`pakte pinch`, `psu press`, `face pllus`, marked not sure, with a "which lift?" question). Real lifts the list
doesn't have, like `yates row`, `cable fly` or `waiter walk`, are three typos from anything and stay as written. It
now reads 952 (98.1%), and the whole sweep 98.5%.

A seventh 1k run (`--seed 8`) got 959 of 970 right (98.9%) on the first run, with none wrong and called sure. To push
both it and the whole sweep past 99%, the two-typo reading now works in more places: in the words after a shorter
lift's name (`sandbag karyr` is Sandbag Carry, not Sandbag to Shoulder), with more of the name after the lift word
(`sfaety squat bar`, `fat bar dead lift`), with two words in front (`low abr squt`, `parallel abr dip`), with a typo
in a short form (`dn shru`), and in a name with a gym word in it (`yocee run`). A rounding slip that stopped
`db kulrs` and `bb krl` was fixed too. A real kind like "low" or "safety" counts only when it's in the lift's own
name, so `hack squat` and `seal row` still stay as written. It now reads 961 of those 970 (99.1%), and the whole
sweep 6,713 of 6,780 (99.0%).

An eighth 1k run (`--seed 9`) got 955 of 963 right (99.2%) on the first run, with none wrong and called sure. Four
fixes, each marked not sure: a space typed inside a word with one more slip (`hamm ercurls`, `conveentional dead lift`),
a lone letter split off a word (`farme r's hold`, `dead d hang`), a slipped one-letter short form with a typo in the
rest (`d bench prss`, `bd cyrls`), and letters typed twice with one more slip (`cable rooww`, `loogg c&p`). It now
reads 959 of those 963 (99.6%), and the whole sweep 6,737 of 6,780 (99.4%).

Then the push for 100%. Some typos can't be read safely by anything, AI included: `lobs` is a typo away from both
Blobs and Log, and `ccs` could be several things. Guessing those would start turning real lifts that aren't in the list
into the wrong one. So 100% here means every typo is either read right or one tap away: the parser asks "Which lift is
...?" and the right lift is one of the 3 it offers. Five fixes got there:

- a name the reader took for no name at all (`lg c&p`, `gt up`, `grip per`, `2 plate oinch`) is read when one lift is
  clearly closest, marked not sure
- a short word a typo away from two lifts (`lobs`) is no longer called sure, and offers both
- a typo read with words left before the numbers (`ALE D PULL` read as Axle Deadlift) is no longer called sure, and
  asks about the whole name, with Sled Drag offered
- numbers after words that name no lift (`ET U 3x10`) now ask which lift, and picking one takes those words as the name
- jumbled letters count when picking the 3 closest lifts (`btddl` offers Trap Bar Deadlift, `liwt` L-Sit)

The whole sweep now reads 6,746 of 6,780 right (99.5%), and the other 34 all offer the right lift: 6,780 of 6,780
(100%) read right or one tap away, with none wrong and called sure. A fresh 1k run it had never seen (`--seed 10`)
read 954 of 958 right (99.6%), and the other 4 offered the right lift (100%).

What's still hard: two typos at once in a very short name. Those get asked, not guessed.

## It doesn't crash

`test/garbage.test.js` feeds it over 5,000 broken notes every test run: 3,000 example notes with letters dropped,
added and swapped and pieces of other notes spliced in, 2,000 random strings of gym words and symbols, and odd cases
like `999999`, `1e9`, `-5`, emoji and empty lines. Every one has to come back in under 250 ms with no errors and
no impossible numbers. The first run found one problem (12 garbled notes gave a lift more than 100 sets), so a
lift now keeps at most 100 sets and says so in its note.

## What it understands

Built from how people really write in the gym, including the shorthand:

- **Sets, reps and weight in any order:** `3x5 @ 405`, `315x5x3`, `3x5x315`, `405 for 3 sets of 5`, `5 reps x 3 sets at 205`
- **Lists:** `225 x 8, 8, 7`, `5/5/4 @ 100kg`, `135x10, 185x5, 225x3`, `95x8 x8 x7`
- **Units:** lb, kg (`100k`, `80 kilos`, `180kgs`, `kilogram`), `#`, pood, plates (`2 plates` = 225 lb), dumbbell pairs (`db bench 3x10 80s` = the 80s)
- **Effort and extras:** RPE (`@8`, `rpe 8`), RIR, rest (`rest 3 min`), tempo (`3-1-X-1`, `slow negatives`, `paused`,
  `speed`, `3 sec negatives`, `2 sec pause`), warm-ups, AMRAP (`5+`), PRs, missed reps, and the set where form broke (`grip rolled`, `back rounded`)
- **Grip training:** Captains of Crush grippers (`coc #1.5 x2 RH`, `T x15`), right/left hand, dead hangs and timed
  holds (`1:30`, `45s`), plate pinch (`2x25 for 45s` = two 25s), hub, blob, wrist roller, rolling thunder, axle work
- **Strongman:** log, axle, yoke, farmers (`225/hand 3x100ft`), stones, sandbag, frame, keg, sled, with distances in ft, m or yd
- **Whole sessions:** many exercises in one note, on one line or many, with a heading like `Leg day 12/13` read as
  the title and date
- **How it went:** a rating out of five (`4/5 stars`, `5 stars`, `rated it 3 out of 5`, `★★★★☆`), chalk, pre-workout,
  what was eaten, wraps and sleeves, stopping early and why, "don't count this", what hurt and on which side
  (`left forearm tweaked`), and tags like travel, night shift and comp prep. These come back in `session`, and
  `4/5 stars`, `C4 before` or `ate 2 eggs` are never mistaken for sets
- **Typos, even bad ones:** `sqaut`, `dedlfit`, `barbel rows`, `lgo press` and `bnech` are guessed (and marked as a
  guess); when two lifts fit a typo equally well it doesn't guess. `zottman curl` is kept as its own exercise
  instead of being dropped
- **Voice typing and phone keyboards:** numbers said out loud (`three sets of five at two twenty five`,
  `four oh five for three`, `gripper number one`), and phone characters like `×`, dashes, bullets, numbered lists,
  emoji, curly quotes and autocorrect (`Dead lift`, `Bench Pressed`)
- **Gym talk and training styles:** plates (`2 plates and a 25` is 275, `a plate and a quarter` is 185,
  `3 wheels`, `the bar`), dumbbells (`the 100s`, `pair of 80s`, `curls 30s x10`), `2 hundy`, `315 single`,
  drop sets, supersets labelled `A1`/`B2` or `SS`, `225x5, same, same`, `ditto`, rounds
  (`3 rounds: 10 push ups, 10 dips`) and EMOMs (`EMOM 10 min deadlift 2 reps 315`)
- **Kilos:** a unit written once at the end (`bench 60x10 80x5 100x3 kg`), and kilo plates in kilo mode
  (`2 plates` is 100 kg, `plate and a 10` is 80 kg)
- **Spanish:** `sentadilla 3 series de 5 con 100 kilos`, `press de banca 4x8 70kg`, `peso muerto rumano`,
  `dominadas lastradas +10kg`, `plancha 3x45 segundos`, `paseo del granjero 3x30 metros 40kg por mano`,
  `fondos tres series de doce`. Lift names come back in English, so the same workout matches either way

110 exercises are built in (27 grip, 26 strongman), and you can add your own.

## Program importer

Aurochs can also import a whole training program, and that is an AI model's job today too: you paste a program from a
website, a spreadsheet or a note, and the model turns it into weeks, days and exercises. Programs are usually neater
than gym notes, so this does the same job with plain code, using the same exercise matcher as the note parser.

```
Wendler 5/3/1 - Squat Day
Week 1
Squat 65% x5, 75% x5, 85% x5+
Leg Press 5x15
```

```json
{
  "name": "Wendler 5/3/1 - Squat Day",
  "weeks": [{ "weekNumber": 1, "days": [{ "dayName": "Day 1", "routine": { "name": "Day 1", "exercises": [
    { "id": "…", "name": "Barbell Back Squat", "sets": 1, "reps": 5, "weight": "65%", "rest": 120 },
    { "id": "…", "name": "Barbell Back Squat", "sets": 1, "reps": 5, "weight": "75%", "rest": 120 },
    { "id": "…", "name": "Barbell Back Squat", "sets": 1, "reps": "5+", "weight": "85%", "rest": 120 },
    { "id": "…", "name": "Leg Press (45 Degree)", "sets": 5, "reps": 15, "weight": "", "rest": 120 }
  ]}}]}]
}
```

The output follows the rules the app's AI importer is given: exercise names are matched to the app's own exercise
list when one fits and kept as written when none does, rest is in seconds (120 when the page doesn't say), a unit is
only set when the page gives one, rep ranges, `5+`, `AMRAP` and distances like `50 ft` stay as written, percents
and gripper levels (`#1`, `Trainer`) stay as the weight, and timed holds get `durationSeconds` with no reps.

What it reads:

- Plain text with week and day headings (`Week 1`, `Day 1 - Lower`, `Monday`, `Workout A`, `Week 1 - Day 1`)
- Every common way of writing work: `5x5`, `3 x 8-10`, `4×8 @ 185 lb`, `3x30s`, `3 sets of 12`, `65% x5, 75% x5`,
  `225x5, 245x3, 265x1`, pyramids, singles, `3xAMRAP`, `4 x 50 ft`, `1:00 hold`
- Tables copied from a spreadsheet or website (tabs, `|` or CSV), including a column per week, merged day cells and
  a weight column with a unit in its header
- `Weeks 1-4`, `same as week 1`, `repeat for 6 weeks`, rest lines, warm-up lines (skipped), prose around the program
- Circuits and conditioning: `3 rounds:` then `10 Burpees`, `EMOM 10 min: 3 Power Cleans @ 135`, `E2MOM x 6`,
  `Treadmill Run 20 min`, `400m Run`, `Finisher: 100 Kettlebell Swings`
- Other shorthand: `3-4 sets, 6-10 reps`, `12 reps x 3 sets`, `5/3/1+ @ 75/85/95%`, `4x5, 1x5+`, `W1D1 - Squat`,
  `Week One`, `Wk 3`, `Mon 1/6`, `A superset with B`, `X OR Y`, cards with one field per line, check boxes and
  emoji bullets, Spanish programs (`Sentadilla 5 series de 5 con 100 kilos`)
- More ways of writing sets: `225x5x3` (weight first), `3 × 5 × 100 kg`, `3 by 10`, `12 reps for 4 sets`, `5 reps x3`,
  `4 sets — 8 reps — 185 lb`, `315#`, `@8` (an RPE, not 8 lb), `3 x :45`, `R: 3 min`, `3' rest`, `20s on, 40s off`,
  and a rest or added weight in brackets (`(rest 3 min)`, `(+10 lb)`)
- More headings: `=== WEEK 1 ===`, `Week 1 of 8`, `d1`, `PUSH`, `Superset (3 rounds):` and `Giant set x 3:` over
  `Barbell Curl x 12` lines, a lift name with `Warm-up:` and `Working:` lines under it, `a)` `b)` lists, table columns
  headed `W1 W2 W3`, and a title with a `PROGRAM:` label or emoji around it
- Weird but valid writing: sets and reps as words (`three sets of five`), a weight in brackets (`3x5 (225)`) or before
  the sets (`@ 95 - 20 reps x 5 sets`, `225 lbs 3x5`), rest as `1:30`, `135x12x3.`, decorated headings (`[Day 1]`,
  `<< Workout A >>`, `*** WEEK 1 ***`), lists numbered `1 - Squat` or `(1) Squat`, arrow bullets, `– ` dash bullets
- Coach sentences between the lifts (`Go 2 reps short of failure on the last set.`) are skipped, `5 x 8 RIR 2` keeps
  its 8, `2 sets of 8 - 225` is 225 lb, `Week 1` then `Repeat for 3 weeks` gives 3 weeks, and `Coach Mike’s Program`
  keeps its apostrophe
- App exports with one row per set (a `Set` column counting 1, 2, 3) and a `Unit` column
- Misspelled lift names, which are read and then asked about: `Which lift is "Sqaut"?` with the 3 closest lifts, also
  when one word is right (`Bnech Press`, `Bakc Squat`) or the line ends like a sentence (`Sqaut: 3 x 3 (85%)!`)
- The hard level: names the way workout apps export them (`Bench Press (Dumbbell)`, `Leg Press (Machine)`), Spanish
  weeks and rests (`Semana 2`, `descanso 90 seg`, `45 seg`), a coach's sentence that names an exercise (`Then do 2 sets
  of 15 push-ups.`), `All weights in kg` at the top (not taken as the program's name), a rest line for the day in
  brackets, `Push Day` over `Pull Day` and `Leg Day`, `@8.` as an RPE, and `45#.` as 45 lb

How accurate it is. The test programs were written first, with hand-written answers, before any of the importer:

| Set | First try | Now |
|---|---|---|
| First set, 39 programs | 28 of 39 fully right (94% of exercise lines) | 39 of 39 |
| Fresh set, 20 programs it was never built on | 10 of 20 fully right (61% of lines) | 20 of 20 |
| Round 3, 40 harder programs in every other style | 13 of 40 fully right (52% of lines) | 40 of 40 |
| Round 4, 25 fresh programs written after round 3 was fixed | 21 of 25 fully right (91% of lines) | 25 of 25 |
| Round 5, 45 programs in more ways of writing sets and headings | 26 of 45 fully right (74% of lines) | 45 of 45 |
| Round 6, 28 fresh programs written after round 5 was fixed | 19 of 28 fully right (77% of lines) | 28 of 28 |
| Plain sweep (mix 1), 12,000 different machine-made programs (seeds 1 to 6) | 11,996 of 12,000 | 12,000 of 12,000 |
| Messy sweep (mix 2: coach notes, supersets, all caps, rest days), 12,000 different programs | 11,996 of 12,000 | 12,000 of 12,000 |
| Weird sweep (mix 3: real weights written oddly but correctly), 12,000 different programs | 11,998 of 12,000 | 12,000 of 12,000 |
| Hard sweep (mix 4: typos, slang, app exports, Spanish, coach sentences, one-line days), 2,000 programs | 1,185 of 2,000 fully right (59.3%, 92.1% of lines) | 2,000 of 2,000 |
| Hard sweep: 10,000 fresh ones after those fixes (seeds 2 to 6) | 9,994 of 10,000 | 10,000 of 10,000 |
| Hard sweep: the next 10,000 fresh ones (seeds 7 to 11) | 10,000 of 10,000 | 10,000 of 10,000 |
| Everything machine-made, run again at the end (58,000 programs at all four levels, 2,000 different ones in each batch, 2,278,779 exercise lines) | | 58,000 of 58,000 |
| A 100% check: 120,000 fresh programs never run before (30,000 at each level, seeds 12 to 26, 4,385,768 exercise lines) | 120,000 of 120,000 | 120,000 of 120,000 |

The sweep rows used to count far more programs (64,000 and 126,000). Those counts were wrong: until Dec 19 the sweep's
random numbers came from a multiply that lost digits, so they went round in a loop of about 10,000 draws and a batch of
2,000 programs held only about 40 to 190 different programs. It was fixed (it now uses mulberry32 and prints how many
different programs each batch made), and every row above counts programs that are all different. The first three levels
still read 35,990 of 36,000 brand-new programs right on the first try, so the old accuracy held up; only the counts were
too big. The hard level's first run (59.3%) was on the old, repeating programs; on 2,000 different ones, after the first
three fixes, it read 1,686 (84.3%).

"Fully right" means the program name, every week, every day and every exercise line (name, sets, reps, weight,
unit, rest, hold) match, in order. Each miss on the fresh set was a kind of program the first set didn't have
(nSuns-style percent lists, "mon - squat" days, website labels like `Sets: 3, Reps: 8-10`), and each one was fixed
as its own change. Rounds 3 and 4 went the same way. Two of the round 3 answers were themselves wrong by the
importer's own rules (the app calls it `Tyre Flip`, and a lift the app doesn't have keeps the page's spelling), so
those two answers were corrected in the open, in the same change as the fix they came with. Rounds 5 and 6 went the
same way; one round 5 answer (plain `Calf Raises`) disagreed with three earlier hand-written answers that call it the
`Standing Calf Raise Machine`, so it was corrected to match them, in the open.

The machine-made sweep (`bench/program-sweep.js`) writes programs by picking at random from every style above (titles,
week and day headings, bullets and numbering, each way of writing sets, reps, weight, rest, holds and carries, and
tables) and writes the right answer at the same time, so it never looks at what the importer does. `--mix 2` makes them
messier: coach notes, warm-ups, rest days, supersets and circuits, notes in brackets, indents, all lowercase or all
capitals, `Repeat for 4 weeks`. Two mistakes in the sweep itself were fixed before scoring, and that's in the history.

`--mix 3` writes real programs in weird but valid ways. The numbers are real: a weight that fits each lift and gets
heavier for fewer reps, percents only on main lifts and matched to the reps, dumbbells per hand, kilos converted,
an Upper day with upper-body lifts, each lift written the same way every week with the load going up a little, and
rest that fits the lift. The writing is odd: `three sets of five`, `3*5`, `3x 5`, `8 to 10`, `(225)`, `@ 95 - 3x5`,
`225 lbs 3x5`, `rest 1:30`, `BW+25`, `lbs.`, `[Day 1]`, `<< Workout A >>`, `*** WEEK 1 ***`, `1 - Squat`, `(1) Squat`,
`→ Squat`, tabs, emoji and `// comments` at line ends, Windows line ends. `--features` prints how each kind of writing
scored, by program and by exercise line. Three lines the sweep wrote were unfair (a light weight after a dash reads as a
rep range; spaces after a Windows line end), so the sweep was changed, in the open, rather than the answers bent.

`--mix 4` is the hard level: everything in mix 3, plus typos in lift names (`Bnech Press`, `Sqaut`, `Hamer Curls`), gym
slang (`Deads`, `BSS`, `Side Laterals`), names the way workout apps export them (`Bench Press (Barbell)`, `Lat Pulldown
(Cable)`), whole programs in Spanish (`Semana 2`, `Día 1`, `Sentadilla 4 series de 8 con 100 kilos, descanso 180 seg`), a
coach's sentence that is an exercise (`Finish the day with 3 sets of 12 face pulls.`), a whole day on one line
(`Day 1: Squat 5x5 @ 225; Bench 3x8 @ 185`), `All weights in kg` once for the page, a rest line for the whole day
(`(rest 90s between all sets)`), and Push Day / Pull Day / Leg Day headings. Its programs stay realistic: sensible weights
for each lift, the same lift written the same way every week. Four kinds of answer the hard level wrote were unfair or
wrong (a gripper left out of the day's rest, `@7.5` that reads as an RPE, `kg` on a line with no weight, a typed `DAY 1`
on a one-line day), and one the plain level wrote (`4x15 - 25`, which reads as 15 to 25 reps), and they were corrected in
the open.

```js
import { readProgram } from './workout-note-parser/src/index.js';

const appNames = ['Barbell Back Squat', 'Leg Press (45 Degree)', /* … the app's exercise names */];
const { program, check, asks } = readProgram(text, { exercises: appNames });
// program -> { name, weeks: [{ weekNumber, days: [{ dayName, routine: { name, exercises: [...] } }] }] }
// check   -> { sure: true } or { sure: false, reasons: [...] }
// asks    -> [{ question: 'Which lift is "Sqaut"?', choices: [3 closest lifts], asWritten: 'Sqaut' }]
```

Without `exercises` it gives the parser's own lift names (`Back Squat`, `Romanian Deadlift`). `importProgram(text)`
returns just the program.

## Meal reader (food typing)

Aurochs' food diary has "Describe what you ate": you type a meal and an AI model turns it into food lines with
amounts, grams, calories and macros. It's the most-used paid AI call in the app, several times a day for anyone who
logs food. The meal reader isn't meant to replace that AI everywhere: it's meant to **cut most of those calls**.
It reads the everyday meals people log most (eggs, rice, chicken, shakes, coffee, common takeout) with plain code
and gives back the same shape the app makes from the AI's answer, so it can fill the same editable lines. The AI
stays as the backup for what it can't read.

How it would fit in the app:
1. **Foods on its list** (501 common ones) are read straight away, free and offline.
2. **Foods it doesn't know** come back marked `needsSearch`, with the words to look up in the app's free USDA food
   search, which has hundreds of thousands of foods.
3. **Anything it still isn't sure of** asks the person ("Which food is...?", "How much rice?"), or, if the app
   prefers, goes to the AI as before. `sure: false` on the reading says when.

So the app pays for the rare odd meal instead of every meal.

```js
import { readMeal, answerAsk } from './workout-note-parser/src/index.js';
readMeal('2 eggs, toast with butter, coffee with milk');
```

```json
{
  "mealName": "Eggs, toast and 3 more",
  "lines": [
    { "name": "Eggs",   "amount": 2,  "unit": "piece", "grams": 100,  "kcal": 143, "protein": 12.6, "carbs": 0.7,  "fat": 9.5, "confidence": 0.9, "needsCookingFat": true },
    { "name": "Toast",  "amount": 2,  "unit": "slice", "grams": 56,   "kcal": 149, "protein": 4.3,  "carbs": 27.7, "fat": 1.8, "confidence": 0.3, "needsCookingFat": false },
    { "name": "Butter", "amount": 1,  "unit": "tsp",   "grams": 4.7,  "kcal": 34,  "protein": 0,    "carbs": 0,    "fat": 3.8, "confidence": 0.3, "needsCookingFat": false },
    { "name": "Coffee", "amount": 1,  "unit": "cup",   "grams": 237,  "kcal": 2,   "protein": 0.2,  "carbs": 0,    "fat": 0,   "confidence": 0.3, "needsCookingFat": false },
    { "name": "Milk",   "amount": 30, "unit": "ml",    "grams": 30.9, "kcal": 15,  "protein": 1,    "carbs": 1.5,  "fat": 0.6, "confidence": 0.3, "needsCookingFat": false }
  ],
  "totals": { "kcal": 343, "protein": 18.1, "carbs": 29.9, "fat": 15.7 },
  "askCookingFat": true,
  "notFood": false
}
```

(Each line also has `id`, `searchName`, `fiber`, `sugar`, `sodium` and the app's own `check`; the reading also has
`flaggedCount`, `cookingFatLikely` and `cookingFatChoices`, the same fields the app's server sends.)

It keeps the rules the AI was given:
- **Amounts typed are used.** With none, it uses a normal single portion and marks the line low confidence (0.3).
- **What was added is its own line**: "toast with butter", "coffee with milk and sugar". Milk in coffee is a splash,
  milk on cereal is half a cup, milk in a protein shake is a cup.
- **Cooking oil that wasn't typed is never added.** A line that's usually fried (fried or scrambled eggs, an omelette,
  a stir fry) is marked `needsCookingFat`, and the app asks "Cooked in oil or butter? How much?" as it does now.
  "Eggs fried in butter" gives a butter line instead, and "boiled eggs" ask nothing.

And it does a few things the AI didn't:
- **It asks instead of guessing.** "some rice", "a bowl of pasta" or "lots of chicken" read a normal portion and ask
  *How much white rice?* with three amounts to tap. A food it can't place asks *Which food is "..."?*.
  `answerAsk(reading, askIndex, choiceIndex)` fills in the answer.
- **A food it doesn't know isn't made up.** "kimchi jjigae" comes back as a line with `needsSearch: true` and the
  words to look up, so the app's own free food search can find it. "chicken caesar wrap" is searched for too, rather
  than read as chicken and a tortilla.
- **Misspellings, takeout and coffee orders**: "chiken brest 8oz", "2 egs and a peice of tost", "big mac, large fries,
  large coke", "venti latte", "a pint of guinness", "16 oz latte" (fluid ounces for drinks), "half a pizza",
  "an omelet with 3 eggs", "turkey sandwich on wheat", "coffee no sugar".
- **Numbers you typed win**: "protein bar (210 cal, 20g protein)".

| | AI model | Meal reader |
|---|---|---|
| Cost per meal | paid per call (10 Grip Coins in the app) | free; the AI only for meals it isn't sure of |
| Speed | a trip over the network | a few milliseconds |
| Works offline | no | yes |
| Same meal, same answer | not always | always |
| A food it doesn't know | estimates it anyway | says so, and searches for it |

### Drop-in for the app's AI call

`readMealLikeAi(text, { language })` is the reader as a stand-in for the app's "describe what you ate" AI call. It
gives back exactly the fields the app's server sends for that call (`mealName`, `lines`, `totals`, `flaggedCount`,
`askCookingFat`, `cookingFatLikely`, `notFood`, `cookingFatChoices`), and each line has exactly the AI line's
fields, in its units. The app shows and logs them the same way it logs the AI's (as QuickAdd entries), so nothing
about the app's data changes, only who wrote the lines. When it isn't sure, it gives back `null` and the app calls
the AI as it does today:

- a food that isn't one of its 501 (the AI would estimate it; the reader won't make numbers up);
- a food typed by a name the list only treats as close, like "chapati" read as naan or "misir wot" as lentils,
  since its numbers could differ from the AI's. The same food by another name ("coke", "honey ham") is read;
- a food it isn't sure of ("Which food is ...?"), or a language other than English.

An amount it isn't sure of ("some rice") gets a normal portion at low confidence, as the AI is told to do.

On the three food diary rounds, scored with the reader as it was before each round's fixes:

| Round | Single foods | Reader answers | Right food when it answers | To the AI |
|---|---|---|---|---|
| 14 | 433 | 269 (62.1%) | 263 (97.8%) | 164 |
| 15 | 356 | 188 (52.8%) | 179 (95.2%) | 168 |
| 16 | 344 | 167 (48.5%) | 163 (97.6%) | 177 |

These rounds lean on foods it hasn't seen; of the 220 hand-written everyday meals, it answers 211 itself. What
isn't measured yet: how close its calories are to what the AI would have said for the same meal. That needs the
same meals run through the app's AI.

### The food list

`src/food/foods.js` and `src/food/foods-more.js` have 501 common foods per 100 g: eggs and dairy, gym foods (whey,
protein bars, creatine, collagen, electrolytes), meat and fish, bread and grains, fruit, vegetables and beans, nuts and
spreads, sauces and dressings, sweets and candy, coffee drinks, alcohol, and takeout from American, Mexican, Chinese,
Japanese, Indian and Mediterranean menus (burgers, pizza, burritos, lo mein, crab rangoon, sushi, gyros, curry). Each has the names people type for it, what one piece, slice, cup, scoop or
can weighs, and its normal portion. Numbers were written to match USDA FoodData Central (SR Legacy and Foundation
foods), or a common product's label where USDA has no generic entry, but they haven't been checked against the USDA
database row by row. A test holds every food to the app's own calorie check
(4 kcal a gram of protein and carbs, 9 of fat), so a mistyped number can't ship. The app can pass its own foods in
too: `readMeal(text, { foods })`.

### How accurate is it?

Each round was written by hand, with its answers, **before** the reader was run on it. A meal counts as right only
if every food, every amount, the number of lines and the cooking-oil question are all right.

| Test | Meals | First run | Now |
|---|---|---|---|
| Round 1: everyday gym meals (chicken and rice, shakes, takeout, coffee) | 40 | 35 (87.5%) | 40 |
| Round 2: harder (misspellings, "lots of pasta", sizes, pints and shots) | 40 | 32 (80%) | 40 |
| Round 3: lists on new lines, amounts in brackets, ml, pounds, coffee orders | 40 | 30 (75%) | 40 |
| Round 4: 20 fresh meals after those fixes | 20 | 18 (90%) | 20 |
| Round 5: meals using the foods added later (lo mein, crab rangoon, honey ham) | 40 | 37 (92.5%)* | 40 |
| Round 6: ordinary meals of the kind people log most | 40 | 34 (85%)* | 38 |
| Machine-made sweep, seed 1: 2,000 different meals from every food and name, a third misspelled | 2,000 | 1,801 (90.0%) | 1,994 (99.7%) |
| Sweep, seeds 2 and 3: 2,000 fresh meals each (their misses later guided a few fixes) | 4,000 | 1,988 and 1,988 (99.4%) | 2,000 and 1,993 (100% and 99.7%) |
| Sweep, seeds 11 and 12: 2,000 fresh meals each on the 448-food list, first run before any fixes for them (later, seed 11's misses guided a few) | 4,000 | 1,992 and 1,995 (99.6% and 99.8%) | 1,993 and 1,995 (99.7% and 99.8%) on the 501-food list |

\* Rounds 5 and 6 as first written scored lower (26 and 15) because the answer keys themselves had mistakes, mostly
saying no amount was typed when one was ("a diet coke", "two slices"). Each key fix is listed in its commit, and the
first-run figures here use the fixed keys. On round 6 the reader from before the food list grew gets 29. Later one
more round 6 key was changed so it matches the food rounds: "iced vanilla latte" is a flavored latte.
The two round 6 meals still wrong: "turkey and swiss wrap" (read as three foods; it should be searched for) and "half
a chicken caesar salad" (the half goes on the chicken).

The sweep draws on every food in the list, so it got harder as the list grew from 254 to 501 foods; the "Now"
numbers are on the 501-food sweep.

### Everyday foods it knows

A separate test (`bench/coverage.js`) checks single foods typed the way people log them: "chicken tenderloins",
"Chipotle bowl", "honey ham", "gatorade zero", "Cheez-Its", "pho". Each has the food it should be read as, or
"search" for the ones it shouldn't guess, so a confident wrong food counts against it. Each round was written
before the reader was changed for it, and each one went after foods and wordings the last didn't cover.

| Round | Foods | First run | Now |
|---|---|---|---|
| 1: breakfast, meat, grains, fruit, vegetables, takeout, supplements | 310 | 213 (68.7%) | 310 |
| 2: brands, restaurant names, snacks, sweets, drinks | 357 | 216 (60.5%) | 357 |
| 3: everyday wording, fast food, bakery, beans, sauces | 322 | 207 (64.3%) | 322 |
| 4: flavors ("strawberry protein shake"), sauces ("teriyaki salmon"), world food, dips, cocktails | 235 | 146 (62.1%) | 235 |
| 5: 1,276 more everyday foods, to make 2,500 | 1,276 | 1,053 (82.5%) | 1,276 |
| 6: 302 kept back at first, then fixed with round 7 | 302 | 252 (83.4%) | 302 |
| 7: 2,198 more, to make 5,000, written by helpers that never saw the reader's code | 2,198 | 1,500 (68.2%) | 2,198 |
| 8: fresh, kept back, then fixed with round 9 | 319 | 236 (74.0%) | 319 |
| 9: fresh | 434 | 356 (82.0%) | 434 |
| 10: fresh | 454 | 378 (83.3%) | 454 |
| 11: 2,045 more to practice on | 2,045 | 1,624 (79.4%) | 2,045 |
| 12: fresh | 482 | 395 (82.0%) | 479 |
| 13: fresh, answers checked by a blind reviewer | 463 | 368 (79.5%) | 397 (not fixed one by one) |
| 14: food diaries of 30 people | 433 | 388 (89.6%) | 428 |
| 15: food diaries of 30 new people | 356 | 310 (87.1%) | 352 |
| 16: food diaries of 30 new people | 344 | 293 (85.2%) | 337 |
| All sixteen | 10,330 | | 10,245 (99.2%) |

Every answer change is listed in full in the GitHub change that made it. Most are "search" foods sent to a food
with close numbers (chapati to naan, as the list already read it), or answers that broke rules the other rounds
use (a food added "with" is its own line, so "risotto with parmesan" is risotto and parmesan).

**The honest number for foods it hasn't seen is the first run of a fresh round.** Rounds 8 to 13 were written
by helpers who had to avoid every line already written (by round 13, 8,700 lines), so each one leaned toward rarer
foods than the last, and first runs stayed near 80%. Rounds 14 to 16 are written the way people really log: each
is the food diaries (2 to 3 days) of 30 made-up people, from a powerlifter who meal-preps to a Somali-American
family in Minneapolis, by writers who never saw earlier rounds or this reader. Lines typed exactly like an earlier
round were taken out (90, 173 and 184 of them), a blind reviewer checked the answers against the rules, and each
round was scored once before any fix: 89.6%, 87.1% and 85.2%. The first reader, with 254 foods, gets 50.6%, 49.2%
and 45.6% of the same rounds. Most first-run misses are home dishes from a cuisine no earlier round had (misir wot,
griot, bariis iskukaris, sfogliatelle) and chain menu items ("bww 10 traditional wings"); about 1 in 10 were read
as a wrong food. The **Meal reader** tab on the dashboard runs every round and the diaries alone, and lists the
misses.

The gains come from two things. The list grew from 254 to 501 foods, each with its own numbers. And the reader
learned how food names are built, for foods it has never seen: a flavor in front of something that comes in
flavors is that thing ("berry smoothie", "blueberry scone"), a sauce or seasoning in front of a meat is that meat
("bbq chicken", "lemon pepper wings"), a describing word is part of the food ("honey ham", "turkey pepperoni",
"oat milk latte"), a shop or maker name next to a food only says where it came from ("Chick-fil-A nuggets",
"land o lakes butter"), a food word next to something that comes in kinds is its kind ("onion bagel", "bbq lays",
"premier protein chocolate"), fillings joined by "and" before a burrito or sandwich are its fillings ("egg and
potato burrito"), and words that change a food too much to guess send it to search ("keto bread", "sugar free
syrup", "meatloaf dinner"). `src/food/names.js` lists the makers' names, and the foods it knows it doesn't have
("pea milk", "chicken adobo", "fish sauce"), so those are looked up rather than guessed.

The sweep (`bench/meal-sweep.js`) writes meals of 1 to 4 foods joined with commas, "and", "&", "+" or new lines,
each with no amount, a unit it comes in, grams or ounces, and about a third of the names misspelled once. A
misspelling as close to another food's name as its own is left out, and each different meal is counted once.
Seed 1 reads 99.7% of its 2,000 meals exactly right, and 99.8% counting the ones where it asks "Which food is...?"
with the right food among the choices.

## Use it

Needs Node 18 or newer, or any modern browser. No dependencies. It isn't on npm yet, so clone the repo and import it:

```js
import { parseNote, chooseLift } from './workout-note-parser/src/index.js';

const { entries, notes, session } = parseNote('coc #1 x5 RH, x3 LH\nfarmers 225/hand 3x100ft\n4 stars, used chalk');
// entries[0] -> { exercise: 'Gripper', sets: [{ reps: 5, level: '#1', side: 'R' }, { reps: 3, level: '#1', side: 'L' }] }
// entries[1] -> { exercise: "Farmer's Walk", sets: [ 3 x { weight: 225, unit: 'lb', distance: 100, distanceUnit: 'ft', side: 'each' } ] }
// session    -> { rating: 4, chalk: true }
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

```
$ node bin/cli.js --summary "dedlfit 1x5 425, grip rolled on the last one. 4/5 stars, used chalk"
Deadlift: 425lb x 5 form broke  // used chalk
Workout: 4/5 stars | chalk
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
| `rpe`, `rir`, `rest`, `tempo` | effort, reps in reserve, rest in seconds, tempo like `3-1-X-0` or `eccentric`, `paused`, `explosive` |
| `warmup`, `amrap`, `failed`, `pr` | flags |
| `formBreak` | form broke down on this set (`grip rolled`, `form broke down on the last set`); a grip that gives out is `failed`, not this |

Each entry also has `exercise`, `written` (the words used), `category`, `known` (false if it wasn't in the list),
and when present `note` (the leftover words, like "grip gave out"), `gear` (straps, belt, chalk), `base` (closest
known lift for a variant like "zottman curl"), `guessed` (name guessed from a typo), `suggestions` (closest
lifts for a name it couldn't read, best first), `ask` (a "which lift?" question for a lift it isn't sure of, see
above) and `chosen` (the lifter picked the lift with `chooseLift`).

The result also has `check: { sure, reasons }` (see above).

`session` holds the details about the workout as a whole, again only the ones the note mentions:

| Field | Meaning | Written like |
|---|---|---|
| `rating` | 1 to 5 stars | `4/5 stars`, `5 stars`, `rated it 3 out of 5`, `★★★★☆`, `8/10 session` (halved) |
| `title`, `date` | a heading line, and its date as `{ month, day, year? }` | `12/13 push day`, `Heavy grip day` |
| `chalk`, `preworkout` | `true` when used | `used chalk`, `took preworkout`, `C4`, `scoop of pre` (not `no chalk`) |
| `food` | what was eaten or drunk, as written | `ate 2 eggs and toast`, `drank a monster` |
| `gear` | `wrist wraps`, `sleeves`, `joint wraps` | `with knee sleeves`, `chalk + wrist wraps` |
| `stoppedEarly`, `stopReasons` | ended early, and why: `pain`, `time`, `tired`, `equipment`, `weak`, `motivation` | `called it, ran out of time`, `too tired to finish` |
| `dontCount` | leave this workout out of progress tracking | `don't count this`, `not for progress` |
| `hurt` | `[{ part, side? }]`, side `L` or `R` | `left forearm tweaked`, `my elbow hurt` (not `sore`) |
| `tags` | `travel`, `night shift`, `comp prep` | `hotel gym`, `night shift tonight`, `comp prep day` |

## How it works

Five plain steps, no model and no randomness, so the same note always gives the same answer
(before them, Spanish names and words are turned into English by `src/spanish.js`, numbers said out loud are turned
into digits by `src/spoken.js`, and gym talk like `2 plates and a 25`, `same` and `3 rounds:` is written out plainly
by `src/slang.js`; after them, `src/check.js` decides whether the reading is sure):

1. **Read the workout details** (`src/details.js`): the star rating, heading, pre-workout, food, chalk, stopping
   early, what hurt and so on. The rating, pre-workout, food and heading are lifted out of the text so their numbers
   can't be read as sets. A rating needs a word like "stars" or "session" next to it, so `12/5` and `5/3/1` stay dates
   and programs.
2. **Split** the note into lines (new lines, `;`, "then", ends of sentences).
3. **Find exercise names** in each line, longest match first, so "bench press" beats "press". A name that isn't in
   the list is checked for typos (`src/fuzzy.js`): it compares letters and the outline of consonants, trusts the
   first letter, and gives up rather than guess when two lifts fit equally well.
4. **Read the numbers** after each name. `src/lexer.js` turns text into tokens (`405`, `x`, `@`, `RH`, `100ft`), and
   `src/parse.js` decides what each number is. Most of the work is ambiguity: in `315x5` the big number is the weight,
   in `3x5` it's sets, `@8` is effort but `@ 135` is weight, `1` after a gripper name is a gripper level, and `m` means
   meters on a carry but minutes on a hold.
5. **Keep the leftover words** as the note.

Every rule has a comment explaining why it's there, and every bug the test sets caught has its own commit, so the
history shows how the rules were found.

## Run the tests

```
npm test                       # unit tests, 5,000 garbage notes, every note and every program in the test sets
node bench/run.js --misses     # score the main set and show any misses
node bench/run.js --holdout    # score the held-out set
node bench/check.js --unseen   # score the "not sure" flag on typo notes it hasn't seen
node bench/suggest.js          # score "did you mean" on badly typed names
node bench/sweep.js            # the big misspelling sweep (add --misses to list what it gets wrong)
node bench/programs.js         # score the program importer on the first 39 programs (add --show for misses)
node bench/programs.js --holdout  # score it on the 20 fresh programs
node bench/programs.js --file programs-round3.json   # round 3 (40 programs); programs-round4.json to -round6.json for rounds 4 to 6
node bench/program-sweep.js --seed 7 --mix 2 --show 3  # 2,000 machine-made programs; --show prints what it got wrong
node bench/program-sweep.js --seed 12 --mix 4 --features  # the hard level, with a score for each kind of writing
node bench/meals.js --misses   # score the meal reader on round 1 (--file meals-round2.json to -round6.json for the others)
node bench/coverage.js --misses  # everyday foods, round 1 (--file coverage-round2.json to -round4.json for the others)
node bench/meal-sweep.js --seed 2 --misses  # 2,000 machine-made meals; --count 5000 for more
node scripts/build-demo.js     # rebuild the test dashboard after changing src/ or bench/
```

## Limits

- English and Spanish notes. Other languages aren't read yet.
- When a note is truly ambiguous it picks the most common reading. `bench 3x20` is read as 3 sets of 20 reps, not
  20 lb for 3 reps.
- "Plates" assumes 45 lb plates a side on a 45 lb bar (20 kg on 20 kg in kg mode), which is wrong for machines
  like a leg press.
- Free-text feelings ("felt heavy") are kept as a note, not scored.
- Workout details are read from common phrases. "Sore" on purpose doesn't count as hurt, a lone `4/5` with no word
  like "stars" next to it is left alone because it could be a date, and food is kept as written, not counted.
- A typo with the wrong first letter (`eadlift`, `vench`, `nench prss`), a key held down (`sqwaaat`), jumbled
  letters (`bneh`) or words in the wrong order (`curl hammer`, `shoulderpres dumbels`) is read only when one lift is
  clearly closest, and the wild ones are marked not sure. When two lifts are equally close and only one is an
  everyday gym lift (`lgpress`: Leg Press or Log Press), it takes that one and offers the other. Real kinds of a lift that look like a typo
  (`hack squat`, `belt squat`, `z press`) are kept as written. A name that's close to two lifts is left for the app
  to ask about.
- The program importer reads text: pasted programs, `.txt` and `.csv` files, and tables copied from a spreadsheet.
  Photos and PDFs of a program need the picture read first (OCR or an AI model), so they aren't covered.
- A program written in a way none of the test programs or the sweep use may come back with a day or week split wrong. The
  dashboard's Program import tab shows exactly what it read before anything is saved.

- The meal reader knows the 501 foods in its list. Anything else comes back to be searched for, not estimated. A
  shop name next to a food is read as where it came from ("Kirkland almonds" is almonds, with a normal portion), and
  a word it doesn't know next to a food is read as that food with a question ("aldi granola" asks). It reads English meals; photos of a plate or a label still need the AI.
- Portions with no amount are a normal single portion, the same rule the AI was given. How big "a bowl" or "a plate"
  is depends on the food, so for most foods it asks.

## License

MIT, by Michael Schemmel.
