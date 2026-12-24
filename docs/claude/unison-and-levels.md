# Unison page: the ladder, courses, readers, progressions, minor, meters, NYSSMA, TMEA, drills

Moved out of CLAUDE.md on 27 October 2026, word for word. Read it before touching the Unison generator, ladder steps, courses (tracks), Reading as, NYSSMA or TMEA levels, meters or drills.

### The ladder

`src/lib/ladder.ts` is abcStepByStep: 24 steps from rhythm alone (ta, ti-ti)
through a single line on the Unison page, then two, three and four parts on the
Choral page, to UIL 5 and past it. Since 7 October 2026 the single line is
pairs, as the curriculum tracks are (`part`: a rhythm drill on Kodály
syllables bringing in one figure, and a sung exercise on rhythms spoken at
least two steps before, sharing the step's number; ids `sbs-NN-rhythm` /
`sbs-NN-notes`). The first ten single-line ids are retired and lead to their
nearest replacement (`RETIRED_STEPS`, through `ladderById`), so old links and
assignments open; a class's old check marks stay on the old ids. A step sets
tempo, the progression option and Kodály, and plays at pitch on a voice
sound (an instrument track's transposition used to stay on into it). It follows sight-singing pedagogy - one new
thing per step, the new thing on familiar material, rhythm before pitch, pitch
out from do, unison before parts - and the file's header says how. Keep to that
when adding steps. Class progress is stored against each step's `id`, so never
rename or reuse one.

`scripts/check-ladder.ts` generates every step in every voicing, key and meter
it allows (`STEP=<id>` for one) and, for Unison steps, checks the line stays in
the step's range and uses at least three pitches - a line stuck on one note
"succeeds". Run it after touching a step or either generator. The whole run
takes about 80 minutes (4 October 2026: steps 1-17 seconds each, 18-20 one to
six minutes, the last three about 22 minutes each, all 0% failed) - slow, not
stuck; give it a long timeout or check one step with STEP=. Step 15 is F and
G only and 15-17 leave out C, because three close parts in C fail at these
ranges; see the comments there.

The Unison generator writes a line that prefers moving to repeating a note,
spreads across the range it was given (favouring the pitches and the scale
degrees it has sung least, in both the chord it picks and the note), and starts
and ends on a note of the tonic triad: do, mi or so, whichever are selected,
not always do. Chromatic chords only steer the line when their altered note is
selected. Before that, a do-re-mi exercise was two-thirds repeated notes; and
when the line was made to end on do and steered there, 1 2 3 5 6 gave so and la
a tenth of the line each against do's third (now each 12-29%).
Which notes a skip may use is **Skips between** (skip-policy.ts
`isAllowedMove`, the row under Max skip, in both modes): the note values
sixteenth, eighth, quarter, dotted quarter and half-or-longer (each note
counts as the largest that fits it, `skipLengthClass`), and BOTH notes of a
skip must be chosen ones - leave eighths out and eighth-eighth-quarter only
steps, where "Skips land on" (exact skips only, the landing note only) still
let an eighth be left by a leap. It replaced Max 8th / Max 16th skip; what
those did not fold into is **Eighth pairs on one pitch** (`EighthSettings` in
`src/lib/short-note-skips.ts`, the generator's caps at 0), which every Unison
ladder step uses. Old presets and links map across (`eighthsFrom`): Max 8th
skip 0, or Move 8th Notes off, is one pitch; 1 leaves eighths and sixteenths
out of Skips between; a list saved with the four old values is all five. The
NYSSMA levels keep "quarters" (and halves at V), stricter than the chart's
landing rule but inside it; their skips per exercise fell (Level III 2.19 to
1.57, V 4.08 to 2.95), every exercise still with one, the chart clean.
On the Unison page Skips between defaults to quarter, dotted quarter and half
(`PAGE_DEFAULT_LAND_ON`, 6 October 2026): an eighth or sixteenth steps
unless it is chosen. A page or link without a list gets that; links write
the list whenever it differs (so every value is written out); a saved page
of every value moved to it once (`abc-skip-land-v2`). The library default
(`DEFAULT_SKIP_SETTINGS`, the generator's snapshots) is still every value,
and ladder steps and NYSSMA levels set their own. `bun run
scripts/check-eighth-steps.ts`: 2,160 exercises at the default, none
failed, no short note skipped to or from. A page left on a ladder step's settings is reset once (`abc-page-defaults-v3`,
7 October 2026): eighth pairs move again, and do is added to notes that lack
it (no do, no progression, no guitar in the video); presets are untouched.
With eighth pairs on one pitch a ti-ti is sung on one pitch, and only inside the pair:
any two eighths in a row used to count, so pairs back to back chained into one
held pitch (up to 18 notes). A note that opens a pair or follows one now moves
when anything lets it. `tests/unit/unison-line-shape.test.ts` holds those rates.

### Drill and loop repeats

A pass that repeats (a drill's repeat, or Loop) starts the next pass when
the music's last beat is over (AbcjsSingle `endPassOnGrid`, from abcjs's
beat callback), anchored on the beat grid, and lets the old pass's audio
ring out under it. It used to wait for the audio buffer to end, which
includes the last note's release (about 0.2 s): every repeat came about
0.4 of a beat late, off the beat with no count-in, and a click on the beat
after the music landed 200 ms before the count-in (Blaine, 15 October 2026:
"the metronome clicks over itself"). No click sounds past the music now,
and a repeat's cursor and click are moved on by however late they started
(`startLoopRepeat`), or they fell about 20 ms further behind the music each
pass. A pass that does not repeat still ends with its audio. `bun run
scripts/check-drill-clicks.ts` (`COUNT_IN=off`, `BPM=`) logs every click
and every pass's music on the audio clock: one click a beat, each pass on a
click.

Where a drill is shows on the music (`DrillBadge.svelte`, 15 October 2026,
Blaine: "better indicators ... like the count in"): at the top-right of the
score as the count-in is at its top-left, in its colours, "Exercise 2 of
4", "Pass 1 of 3" with a dot a pass, and while a new exercise is read
("Read it") its seconds on a draining ring. Kept in full screen. Where
there is no room above the staff (a phone) it stays off the music and the
playback bar's line says it; the line that sat above the score is gone.
Never name a class `ring`: it is Tailwind's ring utility (a box-shadow).

Each new exercise in a drill goes to the top for its reading time (Blaine,
4 November 2026). The runner's `generate` hook calls `scrollToFirstSystem`,
so the score's top sits just under the navbar. Before this, the page stayed
where the last pass ended and only went up when the exercise began to play.
On a phone, the score's top was left 12 px from the top of the window, under
the navbar. `scripts/check-drill-scroll.ts` checks exercises 2 and 3 on a
390 x 700 window. If a headless page fails to load AbcjsSingle with a 504
on `.vite/deps`, restart the dev server with `--force`.

Start drill closes the Drill box (`closePops`), so the music is in view;
the Drill button opens it again to stop (Blaine, 1 November 2026). The
count-in always clicks on Unison, the Click off or a pass with the
metronome off included (a pass whose count-in is skipped has none), and
from a tapped note too; with the metronome turned right down it clicks at
the default level (`countInOut`). It was the words alone with the Click off.

### Curriculum tracks ("courses" on the site)

On the page they are **courses** (My courses, Choose courses, Instrument
courses, /curriculum's heading): "tracks" read as music tracks beside the
play-along's backing tracks (8 October 2026). The code, the API
(`/api/tracks`), the stored fields and every id keep "track"; only the words
a teacher reads changed, so nothing saved moved.

The preset menu's Levels tab lists only what the teacher subscribes to (UIL's five levels are always on Choral, 9 October 2026) on
`/curriculum` (`src/lib/curriculum/catalogue.ts`, its "Choose tracks" link
at the top): the site's own sets - abcStepByStep (subscribed by default,
`DEFAULT_SUBSCRIPTIONS`), UIL, NYSSMA Voice - free to anyone and kept in this
browser when signed out (`sr-subscriptions`, carried to the account on first
sign-in), and the instrument tracks, free too since 9 October 2026 (keeping your own version of a step is still Pro). `UserPreference.curriculumTracks`
is null until the teacher chooses. `/sightreading?nyssma=<level id>` opens a
level.

`src/lib/curriculum/` (tests `curriculum.test.ts`): a sequence for one
instrument that a teacher subscribes to on `/curriculum` (public, each track
at `/curriculum/<id>`; `/api/tracks`) and then finds under **Instrument
tracks** in the preset menu. Beginner band (`band.ts`):
flute, oboe, clarinet, bassoon, alto, tenor and bari sax, trumpet, horn,
trombone, euphonium, tuba, all on one sequence so a band takes the same step
together in concert B♭, E♭, F, then C, each reading its own written key
(`writtenKey`: concert minus the instrument's transposition, so a trumpet reads
C, F, G, D, an alto sax G, C, D, A, a horn F, B♭, C, G). Beginning orchestra
(`orchestra.ts`): violin, viola (alto clef), cello, string bass (−12), the same
rhythm thread with the notes in string order, D, G, A, then C and F. Playback
transpose reaches ±24 for them (bari sax −21, tenor −14).
Each step is a pair: a rhythm drill bringing in one new figure (or meter, or
ties), and a note exercise that only uses rhythms from `RHYTHM_LEAD` (2) or
more steps before - Blaine's rule, "rhythm two steps ahead of the notes". The
rhythm thread ends at step 15 and the notes catch up in 16-17. Ids
(`band-trumpet-03`) are permanent, like ladder ids.
An instrument reads note names, never solfège (Blaine, 9 October 2026): each
step's new notes are written as a template (`StepNames` in band.ts) and named
by letter in that instrument's written key (`src/lib/note-names.ts`, tests
`note-names.test.ts`), so the same step reads "C, D, E" on trumpet and
"B♭, C, D" on flute. On the Unison page a band or string reader (`byLetter`)
names the notes pill, the skip panel and Grade's notes the same way (in one
key by letter, across several by degree number), and Grade says played.

A step half is applied as a saved preset is (`trackStepOptions` ->
AbcjsSingle `applyTrackStep`): instrument, transpose, clef, keys, rhythms,
tempo, and a span around do kept inside the instrument's first-year range
(`rangeLimit`, unison-pools `placeSpan`; links carry it as `limit=`). Edited,
it offers **Keep as my version** (`UserPreference.trackOverrides`, keyed
`track:<step id>:<rhythm|notes>`, which is also the class-progress and
assignment key; an assignment copies the teacher's version in). Links:
`/sightreading?track=<step id>&part=rhythm|notes`.
**Rests in a step's note exercise (3 December 2026).** Blaine: band steps had
"way too many rests", quarter and half above all. A rest was drawn as one
figure among a step's few (one of two at step 3), so a third of step 3's
music was rest and a fifth of steps 4-5's. A note exercise now passes
`restBias: COURSE_REST_BIAS` (0.25, `curriculum/options.ts`; the Choral
page's figure) to `createNewSr`, which turns whole, half and quarter rests
down through `generateRandomRhythm`'s `weightBias`; the eighth rest and
eighth stays, being a taught figure, and the rhythm drill keeps its rests.
AbcjsSingle sets it while a course step's notes are the active preset;
check-tracks and the worksheets pass it too. Measured on trumpet, 60 runs a
step: step 3 33% rest to 15%, 4 22% to 9%, 5 20% to 6%, 6-10 10-16% to 4-6%;
on the page, step 4 notes 9% rests, its rhythm drill 15% (unchanged). Nothing
else passes `restBias`, so no other exercise changed (snapshots unmoved).

`bun run scripts/check-tracks.ts` generates every half of every step
(`RUNS`, `TRACK=`): in range, at least three pitches. Clean at 60 runs a step
(7 October 2026) after two fixes: no progression while a line only steps
(it got stuck on two notes) and 8 bars from the first notes; and
`placeMissingChromatics` now stays inside the exercise's range (it wrote a
written F♯ under a clarinet's lowest note).

### Who is reading (the instrument pill)

Beside Preset on the Unison page, **Reading as** (`ReaderPill.svelte`, rules
`src/lib/readers.ts`, tests `readers.test.ts`; 8 October 2026): an
instrument sets the clef, range, transposition and sound, and a level sets
everything else, so nobody walks a menu per standard (SRF asks for the
instrument, then the level). Voices (treble and bass clef as the page's
clef defaults, and Soprano, Alto, Tenor, Bass on TMEA's Level I-II
ranges), every band and string instrument of the courses (their own clef,
range, transposition, sound). Remembered in this browser (`sr-reader`),
applied when chosen and never on load, so links keep their settings. Any
(nothing chosen) is the page as before.

The preset menu keeps to the reader's family (`sectionAllowed`,
`tracksFor`): a voice sees abcStepByStep, NYSSMA and TMEA, and TMEA's part
buttons only its own part; a band or string player only its own course.
Changing the reader re-applies the level on the page, so it stays the
level, not edited: NYSSMA places its span in the voice's range (clef and
anchor the voice's), TMEA moves to the same level for the new part, a
course step to the same step of the new instrument's course
(`stepOnReader`, band to band, strings to strings). A TMEA level or a
course step chosen sets the pill. A saved preset of the teacher's shows as
edited. `placeSpan` with a limit now tries the octave below or above when
the anchored span is cut short and keeps the one with more notes, a do
still in range (a tenor's NYSSMA Level IV in C was C4 to G4, five notes;
now E3 to C4); a placement that fits whole, as every course step's does,
never moves. Every voice x NYSSMA level x key x meter generates (282
cells). TMEA is four levels on the pill (below).

### Chord progressions (Unison)

`src/lib/unison-progressions.ts` (tests `unison-progressions.test.ts`):
harmony first. Not an option any more (7 October 2026, Blaine: hidden and
always on): `writeOverProgression` in skip-settings.ts writes over a
progression whenever the line may skip, and keeps a chord a note when it may
only step (a stepwise line over the chords got stuck on two notes); links and
presets no longer carry it. A diatonic exercise is
written over a short progression - I IV V I, I IV I V I, I V vi IV I,
I vi IV V I, I ii V I, I vi ii V I; in minor i iv v i, i VI iv v i,
i VI VII i, i VII VI VII i (natural minor: the raised leading tone waits for
chromatic progressions) - one chord a bar or two, repeated every four bars,
every phrase ending home. The line belongs to it: a chord note on the
downbeat, the middle of a four-beat bar, wherever the chord changes and on
anything longer than a beat; elsewhere a passing or neighbour note, by step
in and by step out. Every move is one the exercise allows (exact skips and
Max 8th skip too); it starts on do, mi or so and ends on do. A depth-first
search over the sung notes, each choice weighted (steps over leaps, a leap
answered by a step back, the range used, a pitch three times running only
when the harmony leaves nothing else).

Chromatic notes pair a diatonic phrase with a chromatic one: phrase 1 (and
3) is the diatonic progression, phrase 2 (and 4) carries an altered note,
each selected note taking its turn; a four-bar exercise is the chromatic
phrase. Six notes have a chord of their own, and the line sings the note as a
chord tone resolving by step into the next chord: fi (V/V: I, IV V/V, V, I),
si (V/vi), di (V/ii), te (V7/IV, or ♭VII for the rock sound), le (borrowed
iv) and me (borrowed i). ri, li, se and ra have no clean chord (V/iii brings
fi along, the Neapolitan in major brings le) so they are chromatic passing or
neighbour notes over the diatonic chords: on a weak beat, stepped into,
resolving the way they lean, never against their own natural in the chord.
`EXTRA_CHORDS` holds the chords chords.ts lacks (borrowed i, ♭VII, the
Neapolitan for minor). `placeMissingChromatics` stays the safety net, but
never alters the first phrase. In minor the table has the Neapolitan
(lowered 2) and the raised leading tone over harmonic minor's V (`m_V`). Measured: each of
the ten notes, alone and fi with te, in four meters, six keys and 4, 8 and 16
bars: over a progression 100% (fi 99%), the altered note written every time,
no failures.

It replaced the older walk's harmony, which picked a chord for nearly every
note to justify the line, so nothing built on it sat with the melody (and a
question-and-answer period scheme built on that walk sounded wrong and was
taken out). The writer returns the walk's own shape, a chord and a note per
rhythm slot, so spelling, solfège and the ABC are unchanged, and the score
carries the progression (`UnisonScore.harmony`), which the play-along bass
plays (`progressionChords`). Where no progression fits, or no line over six
rhythms does (`PROGRESSION_RHYTHMS`), the older walk writes the exercise;
without the option the output is byte for byte what it was (the regression
snapshots).

Measured: every exercise over a progression across all five NYSSMA levels,
general settings in four meters, eight keys and do re mi in steps;
0 failures in 5,184 Unison and NYSSMA sweep exercises
(`PROGRESSIONS=1 ONLY_UNISON=1 bun run sweep`); the NYSSMA chart clean
(`PROGRESSIONS=1 bun run check:nyssma`).

The sweep and the NYSSMA check now decide progressions per exercise as the
page does (`progressionForPolicy`, which a test holds to agree with
`writeOverProgression`), with no setting needed; they had stayed off unless
`PROGRESSIONS=1` after the page made them always on, so the gate swept
exercises nobody got. `PROGRESSIONS=1` or `0` forces either way, to compare.
As shipped, 8 October 2026: 0 failures in 12,960 Unison and NYSSMA sweep
exercises, the NYSSMA chart clean. The ladder and course checks already
matched (their steps carry `progressions: maxSkip > 1`).

**Never one pitch all through** (9 November 2026, found walking an SATB
assignment in F, do and mi, as a Bass): with do and mi alone, a soprano's,
alto's, tenor's or bass's range holds a do more than a fifth (Max skip 4)
from any mi (a soprano's F5, a bass's low A2 to F3 the other way), and a
line started there could only repeat it: 1 exercise in 4 was one note for
8 bars, from the older walk (the progression writer was not the one). The
narrow treble default (C4 to G4) never strands one, which is why it went
unseen. `drawBoth` in generateUnison.ts now draws again, rhythm and line,
up to `ONE_PITCH_DRAWS` (8) while the line sings one pitch and the notes
chosen give more than one; measured 60 exercises x 5 ranges x do mi, do so,
do mi so, do re mi: 0 one-pitch (was 11 to 22 in 60 for do mi). Unit tests,
snapshots, check:rhythm and the sweep unchanged.

### Minor keys (Unison)

The Unison page has a second row of keys, the relative minors (Fm Cm Gm Dm
Am Em Bm F#m C#m; `src/lib/minor-degrees.ts`), in the same pool as the
major ones. While a minor key is in the pool a second Scale Degrees
selector shows beside the major one (each only while its mode is in the
pool): the natural minor row, raised notes over it (♯6 and ♯7, ringed:
melodic and harmonic minor; ♯1, ♯3 the Picardy third, ♯4) and lowered
under it (♭2 the Neapolitan, ♭5), each labelled with its syllable. A drawn
minor key writes from those degrees (`degreesFor`), a major key from the
major ones. Degrees count from the minor tonic and an accidental is against
the key signature, so ♯7 is G♯ in A minor and B♮ in C minor. Links and
presets carry `minorDegrees`, `minorSharps`, `minorFlats`, `minorSolfege`.

How minor is sung is the teacher's choice (`minorSolfege`, `minorSyllable`
in solfege.ts): La-based (default; the tonic is la, as Choral, Grade and
the tools read minor) or Do-based (do re me fa so le te; raised 6 and 7 are
la and ti). It relabels the exercise on screen, Grade's note names
(`gradeDoPc`), the Tools cards' do (`setPracticeContext`'s third argument)
and, in a minor-only pool, the skip panel's syllables. The Choral page has
the same choice under Annotations while movable do and a minor key are on
(`minorSolfege` in its links and presets, `lyricLineFor`). The Tools drone
holds the tonic (`ExerciseInfo.tonicNote`), the minor chord in minor: it
used to hold the relative major's do and chord under a minor exercise.
`scripts/check-grade.ts KEY=Am` (and `MINOR_SOLFEGE=do`) grades a minor
exercise end to end and checks the wrong note's syllables.

The generator uses the shared key table (`src/resources/key-signatures.ts`;
its own copy had no minor keys, and the major entries were identical: the
snapshots did not move). The guitar plays minor keys (natural minor; m_V
major; ii° as iv): build.ts renders every chord minor uses in all twelve
minor keys (they were all among the major keys' chords already) and an
ending on every minor home chord too (7 October 2026; 24 endings a style,
`public/guitar/` now about 61 MB). Should an ending be missing, the last
bar strums its pattern rather than the guitar falling silent (audio.ts). The
sweep has 648 minor cells (9 keys, 4 meters, natural/harmonic/melodic, all
degrees and 1 3 5, 4/8/16 bars): 0 failures with and without progressions,
7 October 2026 (`MINOR=0` leaves them out). Tests: `unison-minor.test.ts`.
NYSSMA levels and ladder steps stay major.

### Meters

`src/lib/meter.ts` is the one meter model: 2/4, 3/4, 4/4 and the compound 6/8,
9/8, 12/8, whose beat is the dotted quarter (`beatUnits` 12, three eighths a
beat). It is derived from the metronome's table (`src/lib/tuner/meters.ts`).
Beats, beat length, subdivision and the tempo mark (`Q:3/8=` in compound) all
come from it - never from the top number (12/8 is four beats) and never from
bar length (3/4 and 6/8 are both 24 units). A `TimeSignature` carries
`beatUnits` (it was `beamGroupSize`; old links still open).

Compound meter is Unison and rhythm-only; Choral offers simple meters only.
Compound figures (`meterKind: "compound"` in rhythms.ts) fill whole beats, and
`src/lib/compound-rhythm.ts` fills bars beat by beat with an exact search, so
it fails exactly where `rhythm-feasibility`'s compound branch finds no tiling.
abcjs counts `qpm` in the meter's own beat, so playback passes the page's BPM
unchanged; a MIDI file needs the Q: line, which `midiFileFor` writes.
UIL choir sight-reading is simple meter only, so no UIL preset lists a compound
meter.

`tests/unit/meter-regression.test.ts` freezes simple-meter Unison and Choral
output for fixed seeds. Never update its snapshot to make it pass: a failure
means a change reached simple meter.

### NYSSMA Voice levels

`src/lib/nyssma-presets.ts` holds NYSSMA's solo voice sight-reading Levels
I-V (Manual Ed. 33, p. 7-2), the Unison page's built-in presets ("NYSSMA
Voice" in the picker). Their interval rules are skip lists, not a largest
skip: `src/lib/skip-policy.ts` decides every move the Unison generator makes
(Max skip, or exact skips, and Skips between in both), and with exact skips on a
rest holds the line, so a skip is measured between sung notes.
`tests/unit/unison-skip-regression.test.ts` pins Max skip output byte for
byte. `scripts/check-nyssma.ts` checks every level x key x meter x clef (94
cells, 40 runs each) against the chart's table, copied into the script: only
listed skips, landing on allowed lengths, inside the range, only the level's
rhythms, eighths by step, dynamics from the level's set, and no line frozen on
one pitch. It is mutation-tested (loosen `isAllowedMove`, drop its landing
check, or disable the rest-holds-line block and it fails). Last run 2 October
2026: every cell clean. Level VI waits only for triplet eighths and hairpins (compound meter has shipped).

With exact skips (and only then) the line is shaped (`src/lib/unison-phrasing.ts`,
tests `unison-phrasing.test.ts`): a listed skip is weighted hard until the line
has sung one, then until about 3 per 8 bars; notes a skip can start from (do,
mi) are reached for; going back to the note two before (A-B-A) is penalised,
A-B-A-B far more, and a step run carries on; a line with no skip is drawn again
(`SKIP_DRAWS`, 16: at 8 about one exercise in 1,200 had no skip, and the
phrasing test failed about one run in ten). Rests end only at breaths - the end of bar 2, 4 or 6 of 8 -
any other rest is sung as the note of its length, and a level with rests gets
one at bar 4 most of the time. `scripts/measure-nyssma-music.ts` measures it
(treble, 200 runs a cell): a listed skip in 49/40/35/95% of Level II-V
exercises before, 100% at every level now; skips per exercise 2.5/2.2/2.0/4.2;
A-B-A 33-41% of moves -> 11-16%, A-B-A-B 11-25% -> 1-4%; top-2 pitches' share
58/53/52/41% -> 52/48/40/38%; rests inside a phrase 80-88% -> 0, 0.8-0.9 rests
per 8 bars. No more than four eighths are sung in a row (`capEighthRuns`,
`MAX_EIGHTH_RUN`): a figure that would make a longer run becomes a selected
figure of its length with no eighths (ti-ti -> ta, ta-(i) ti -> a half), so
nothing moves off the beat. Before, Levels III-V ran past four in 36-48% of
exercises, up to fourteen in a row; now never. Max skip mode is untouched
(its snapshots pin it).

Compared with Sight Reading Factory's NYSSMA levels (8 October 2026, 127
of theirs at Levels 1-5, soprano 4/4, against ours, the same checks): SRF
breaks the chart where ours does not - skips landing on halves and eighths
at II-V (6, 7, 13, 41 times in 25 exercises), skips to or from eighths,
below do or past the range at IV and V (12 and 15 of 25), mp at Level IV,
no dynamic at I-III - and puts rests anywhere (2-3 an exercise at II,
most inside a phrase). Ours broke nothing, but over a progression it
marked time (Level II 35% repeated notes against SRF's 21%) and Level I
(no progression) ended on do 30% of the time. Now: the progression writer
keeps the line, of up to four progressions (`LINE_CHOICES`), that marks
time least (`markingTime`), and weighs a return to the note two before at
0.35 (`ABA_WEIGHT`); a NYSSMA level ends on do (`endOnDo`, the walk too).
Level II-V repeats 31/23/23/18%, A-B-A 13-18%, every exercise ends on do.
The rest of the repeats are the chart's: with only rising skips (II-IV) a
line comes down only by step, and a half note under V in do-la has re
alone.

### TMEA All-State Voice levels

`src/lib/tmea-presets.ts` (tests `tmea-presets.test.ts`, every cell
`bun run scripts/check-tmea.ts`): TMEA's "Path to All-State" sight-reading
Levels I-IV (Sightreading Levels, July 2025), a set teachers subscribe to on
/curriculum (`TMEA_ALLSTATE`) and the Unison page's presets
(`?tmea=<id>`, class keys `tmea:<id>`). The chart sets keys and range per
voice part, so each level is four presets (Soprano, Alto, Tenor, Bass): the
part's keys, exact range and clef (tenor on a new treble-8 clef, written an
octave up and played with transpose=-12, generateUnison `clefFor`/`octaveUp`),
meters (simple and 6/8 together from Level III: each exercise takes the
rhythms of the meter drawn, AbcjsSingle `rhythmsForMeter`), the length each
meter takes (`measuresByMeter`), the largest interval (a 4th, a 5th, then an
octave; measured across rests, generateUnison `restHoldsLine`), fi and si at
Level IV. The first bar is all quarters, all eighths in 6/8
(`firstBarBeats`, first-bar.ts). Every exercise ends on do, as NYSSMA's do (`endOnDo`; Blaine, 8 October
2026: all the examples do). Tied notes were off until 4 December 2026
(below); a compound dotted-eighth figure is not in the catalogue yet.
Matches Sight Reading Factory's Texas All-State levels (checked 8 October
2026). All 180 level x part x key x meter cells clean.
**Easier to sing in unison (Blaine, 4 December 2026: too many eighth rest
and eighth figures, the range too extreme, the line sitting at the top).**
Each part's top note is two steps under the chart's (`TOP_DROP`; Soprano
C4-E5, the chart's own range is `tmeaChartRange`, which the voice pills in
readers.ts keep). The line keeps to the middle of the range: generateUnison
`centerPull` (`TMEA_CENTER_PULL` 2.5) weights each pitch by
exp(-pull x (distance from the middle / half the range)^2), and the reach for
least-sung pitches drops from RANGE_SPREAD 2 to 1 while it is on. Figures by
name through `rhythmBias` (`TMEA_RHYTHM_BIAS`; that morning eighth rest and
eighth x0.25, dotted figures up; retuned the same day from the past Area
melodies, below). Levels III-IV tie notes over the barline, which the chart allows ("tied
note values"), with `tieBias` (6 that morning, 2 after the past melodies below) making a note that runs over the bar likelier;
the first bar stays all beats when one does (first-bar.ts writes the part past
the barline as its own note). Measured (scratch script, 30 runs a cell, before
and after): eighth rest and eighth about 4.2 an exercise to 1.4 (I-II) and 0.7
(III-IV); dotted figures 1.8 to 2.8 (I), 3.9 to 5.9 (III-IV); ties 0 to about
0.55 an exercise at III-IV; the top note 5-9% of the notes to 2-5%, the middle
half of the range 43-62% to 55-80%. check-tmea, check-worksheets, check:rhythm,
check:nyssma, the sweep and `bun run test` clean.

**Measured against the past Area melodies (4 December 2026).** The twelve
past Area round melodies (2014-2024, notes/reference-pieces/tmea-area, with
the scripts that compare them with Level IV Soprano) move by step 47%, a
third 27%, a fourth 15%, a fifth 6%, a sixth 4%, never further; half their
notes are quarters, 2% sixteenths (a dotted eighth and sixteenth, in three of
twelve); rests only before a pickup, at the end, and twice inside the line;
no ties (the chart allows them from Level III; the tie bias is 2, so about
one exercise in two has one); nine of twelve close re-do or ti-do; span about
so below do to la above. Ours before: 41% sixteenths, 15% quarters, 2.7 rests
inside the line, a sixth or more 6.8 times an exercise (sevenths and octaves
14% of moves), 34% closing by step. Now: `TMEA_RHYTHM_BIAS` (quarters x4,
sixteenth figures x0.05, dotted eighth x0.4, rests x0.1-0.15),
`TMEA_INTERVAL_WEIGHTS` (generateUnison `intervalWeights`, by move size, into
the note and the chord that offers it) and `endByStep` (the note before the
last re or ti, in the i === numOfChords - 2 branch): 5% sixteenths, 41%
quarters, steps 53%, thirds 22%, fourths 14%, fifths 6%, sixths 2%, sevenths
0%, 91% closing by step, 1.25 rests inside the line (mostly a breath after
the half-way cadence). Still apart: 3.1 notes a bar to their 3.6, ti 14% of
notes to their 8%, mi 10% to 16%. The past melodies have no fi or si (the
2025 chart added them at Level IV).

Inside a beat (10 December 2026, from Blaine: an eighth pair leaping a sixth
then skipping on read as too hard): in the past melodies two eighths in one
beat move a step 24 times, a third 6, a fourth 2, never further, and every
sixteenth steps. Ours let a pair leap anywhere (24 moves of a fifth or more
in 80 Level IV exercises). `TMEA_SHORT_CAPS` (generateUnison
`maxEighthSkip: 3`, `maxSixteenthSkip: 1`, the page sends them in place of
`capsFor` while a TMEA level is on) caps the move inside a short-note figure:
now none past a fourth. The move from one figure's last eighth onto the next
figure's first note still follows Max skip (13 of a fifth or more in 80; the
past melodies have 8 such moves, none past a fourth).

Meters (10 December 2026): ten of the twelve past melodies are 4/4, the two
3/4 ones are examples, none is 2/4 or 6/8, but the levels drew their meters
evenly (a quarter of Level III-IV in 6/8). `drawTmeaMeter` (weights
`TMEA_METER_WEIGHTS`: 4/4 0.7, 3/4 0.2, 2/4 and 6/8 0.05, over the meters
that are on) draws the page's and the worksheets' TMEA meter: Level III-IV
70/20/5/5, Level I 93% 4/4. `check-tmea.ts` still walks every meter.

A teacher picks one of four levels (`TMEA_LEVELS`, ids `tmea-voice-1` to
`-4`, the class check mark `tmea:tmea-voice-2`); the part is the one on
Reading as (a plain voice: bass clef the Bass, else the Soprano), and the
pill is set to it. The per-part entries (`tmeaPartLevel`) are what each part
reads. Their ids, the presets' first form (`tmea-voice-2-alto`), still open
as their level with that part set, and check marks kept under them still
read (`tmeaLevelOf`).

A level from III draws simple meters and 6/8 together. Which rhythms a drawn
meter gets (`rhythmsForMeter` in AbcjsSingle) is judged by the selection's own
figures, not the page's meter: until 17 November 2026 a 6/8 exercise left the
page's meter at 6/8 with the simple figures still selected, and the next 6/8
drawn sent those (a 500, "No 6/8 rhythms are selected", in production that
day). A compound meter with no compound figure remembered gets the Core ones.
`scripts/check-mixed-meters.ts` (APP=, signed out, 40 New exercises on
`?tmea=tmea-voice-3`) failed 4 of 40 before the fix and passes after. A
selection that still cannot fit its meter is a `SettingsError`
(`src/lib/settings-error.ts`), which /api/generate answers with a 400 and the
reader's message, so it no longer sets off the health alerts (5xx only).

**Accidentals in the written line (3 December 2026).** The worksheet answer-key
check found the Unison ABC writer (`createConcatString`) printing wrong notes
at TMEA Level IV, about 12% of exercises (74 of 600): after B natural in an E
flat bar, a plain B flat was written bare and so read as B natural (the w:
line sang so); and a rest, which keeps the name of the note before it, was
counted as writing that note's accidental, so the next ^A in the bar went
bare. Now a plain note after an accidental restates the key's own accidental
(`keyAccidentalFor`), and rests write none. After: 0 in 2,010 worksheet
exercises across every NYSSMA, TMEA and UIL cell; check:rhythm, check:nyssma,
check-tmea, the Unison sweep and the regression snapshots unchanged. Share
links also refused the tenor's `treble-8` clef (`UNISON_CLEFS`), so a TMEA
Tenor link never opened; it is allowed now.

### Musical lines: what a tune is here (24 December 2026)

Blaine: the biggest complaint about competitors is that the examples "feel so
random and unmusical". `src/lib/unison-melody.ts` says what musical means, as
six things that can be counted:

1. **Question and answer.** The first phrase stops open (re, so or ti, on V
   three times in four); the last comes home to do, by step.
2. **An idea that comes back.** Some bars return: as they were, moved up or
   down (a sequence), or as their rhythm with new notes.
3. **A shape.** Each phrase rises to a high point and falls; the top note is
   a moment, not a place the line lives.
4. **Motion with a reason.** Steps carry on, a leap turns back, ti goes to
   do, no rocking (mi re mi re).
5. **Harmony under it** (Chord progressions, above) and 6. **a breath** at
   the end of a phrase (the rhythm writer). Both were there before.

How it runs: `unisonProportions` sends `phrasing` with every sung line:
`"tune"`, or `"audition"` for TMEA, which plans the question, the answer and
the shape but **brings no bar back** (none of the twelve past Area melodies
does). In `drawOnce` (generateUnison.ts) `planMelody` draws a form,
`echoRhythm` copies the returning bars' rhythm, `phraseHarmony` writes the
chords (this replaces the drawn PROGRESSIONS when phrasing is on), and
`writeProgressionLine` leans toward the plan, writes up to 10 lines and keeps
the one `tuneCost` likes best. If nothing fits, the older writers run as they
did. Everything is a preference, so no exercise fails for want of a tune.
Without `phrasing` (Piano, the regression snapshots) nothing changes. Lines
by step only, once written by the note-by-note walk, are written this way too
(`soft`: the chords lean, no chord names are returned).

Measured by `scripts/measure-musicality.ts` (`SHOW=3` prints lines), without
and with phrasing, beside 338 folk tunes and the past TMEA melodies:

| | all notes | do to so by step | TMEA IV | folk | past TMEA |
|---|---|---|---|---|---|
| bar rhythm heard before | .20 to .40 | .19 to .40 | .10 to .12 | .44 | .18 |
| bar 4 ends open | .34 to .86 | .46 to .55 | .44 to .83 | .57 | .75 |
| phrase is an arch | .32 to .55 | .21 to .48 | .39 to .57 | .32 | .46 |
| top note comes (times) | 1.8 to 1.5 | 6.5 to 3.2 | 1.7 to 1.4 | 1.7 | 1.75 |
| rocking | .17 to .15 | .51 to .18 | .11 to .13 | .10 | .10 |
| ends on do | 1 to 1 | .34 to 1 | 1 to 1 | 1 | .67 |
| a 4th or more | .09 to .07 | 0 | .20 to .20 | .12 | .25 |

- **More is not better.** The first forms brought a bar back in 83% of lines
  (folk: 39%) and every bar 4 stopped on V: it sounded like a formula. The
  forms and `OPEN_ON_V` were loosened until the numbers sat near the tunes'.
- **The shape smooths leaps away.** TMEA's 4ths and wider fell to .13 before
  `LEAPS_KEPT` and `LEAP_PUSH` (unison-progressions.ts) put them back. After
  changing a weight here, check that row.
- **The page and the scripts used to run different writers.** The harmony
  writer the page uses for TMEA ignored `intervalWeights`, `centerPull` and
  `alteredMax` (December's tunings), which had been measured on the older
  walk because `tmeaGenerationParams` did not send `progressions`. Now the
  TMEA and NYSSMA builders send what the page does, and the writer honours
  all three (centerPull lightly: the shape does most of that work).
- **Exact skips**: a returning bar can join two runs of eighths over a
  barline, so `capEighthRuns` runs again after the echo.
- **A listed skip is part of the level.** The judge likes smooth lines, so
  about 1 NYSSMA exercise in 1,400 came out with none of its listed skips
  until `NO_SKIP_COST`; now none in 36,000. One green test run missed it:
  after changing a weight, run the suite several times.
- **The folk tunes are not in this project** and must not be: the collection
  (Essen, through music21) is for non-commercial use. Only counts are kept.
- **Do mi so with eighths cannot be a tune.** With no neighbouring notes
  chosen every eighth pair repeats its note (eighths only step), so about 80%
  of its moves are repeats. It was the page's first-visit default, so the
  default is do re mi fa so since 24 December 2026.

### Beat flow (10 December 2026)

Blaine: the rhythms "feel so random", awkward for singers (two eighths, a
dotted eighth and sixteenth, an eighth rest and eighth, then a quarter, all
in one bar). Each figure was drawn with no look at the beats before it.
Measured beat by beat (scratch script `beats.py`: each beat a beat note,
held, a rest, busy, an entry after an eighth rest, or the eighth after a
dotted quarter) on the twelve past TMEA Area melodies and the top voice of
the eight reference pieces, against 80 free-settings Unison lines:

| | past and reference | free before | free after |
|---|---|---|---|
| a beat note after a dotted eighth and sixteenth | 6 of 6 | 61% | 95% |
| an eighth rest entry after an easy beat (a beat note or held) | all | 40% | all |
| busy-beat runs of 3 or more | 1 to 7% | 14% | 2% |

`beatFlow` (generateUnison param, `RhythmOptions.beatFlow`, simple meter
only) multiplies each candidate figure by `flowWeight` in
rhythm-generation.ts, read from the notes already placed: anything but a
beat note after a sixteenth x0.05; an eighth rest entry after a busy beat
x0.08; a busy beat after an eighth rest entry x0.3, after a dotted quarter's
eighth x0.5, after two busy beats x0.15, after three x0.03. And the other
side, so each figure still comes about as often, only in better places: a
busy figure after an easy beat x1.5, a sixteenth figure x3.2, an eighth rest
entry x2.5. With the flow alone (`check-proportions.ts FLOW_ONLY=1`, every
ladder and course step, 200 draws) every figure is within about 10% of its
rate before (dotted quarter and eighth -11%, eighth quarter eighth +17%) and
no step's new figure falls 20%.

On for every sung line: `unisonProportions` returns `beatFlow: true` unless
rhythm-only (a rhythm drill's figures are the lesson), and the TMEA and
NYSSMA param builders set it. Off by default, so the regression snapshots,
choral and piano are untouched. Not yet in 6/8 (compound-rhythm.ts has its
own writer).

**Pitches around sixteenths.** Blaine, the same day: "lots of leaps following
16th notes". With Max 8th / 16th skip linked to Max skip (the free page's
default) a quarter of the moves onto, inside or off a sixteenth were a 4th or
more (free settings, 160 exercises: off a sixteenth 2nd 48%, 3rd 22%, 4th
12%, 5th 10%, 6th+ 4%). The past TMEA Area melodies approach a sixteenth by
step and leave it by a 2nd or 3rd (one 5th in six). So sung lines carry
`ShortCaps.aroundSixteenth: 2` (generateUnison, when `beatFlow`): `figureCap`
holds any move onto or off a sixteenth, inside a figure or across its edges,
to a 3rd, and Max 16th skip still caps it tighter. After: no move touching a
sixteenth beyond a 3rd (about 64% steps, 31% 3rds), every exercise still
generates, sweep and check-tmea clean. A sixteenth rest does not cap the note
after it.

### Level IV's fi and si: allowed, not drilled (10 December 2026)

Blaine: Level IV "so difficult, so many accidentals". The chart allows fi
and si at Level IV, but none of the twelve past Area melodies (2014-2024,
TMEA's PastAreaSightreading20142024.pdf, checked page by page) has an
accidental. The generator treated them as a drill (`chromaticCap`, one
altered note in eight, chords reached for at x8, sung 3 times in 4): 4.2 an
exercise, never under 2, 14% of notes. Now `TMEA_ALTERED_DRAW` (tmea-presets,
sent by `tmeaGenerationParams` and the page) is generateUnison's
`alteredDraw: { chance: 1/3, max: 1 }`: `createNewSr` keeps one of the
selected altered degrees in a third of exercises and none otherwise, caps it
at `alteredMax` (`chromatic.max` in the chord walk), and retries an attempt
with more (the `missingFrom` shortfall). After, 640 exercises over the four
parts: 0 or 1 an exercise, about a third with one, each resolving. The
ladder, courses, NYSSMA and free settings send no `alteredDraw` and are
unchanged.

### Showing the middle of the 4/4 bar (10 December 2026)

Blaine: ti ta ti from beat 2 printed 8 4 8, the quarter hiding beat 3; it
should read 8 8~8 8. The engraving rule (Gould, Behind Bars): in 4/4 the
middle of the bar stays visible, so a note that starts off the beat and
runs past beat 3 is tied there. `createConcatString` splits it at the half
bar (the same loop that ties across barlines, so the w: line and rhythm
syllables already skip the tied half), and the tie inside the bar does not
print its accidental again. Notes that start on a beat stay whole (q h q is
accepted), and 2/4, 3/4 and 6/8 are untouched. Unison writer only: the
choral and piano writers do not have it yet. 200 TMEA IV exercises: 0
off-beat notes cross beat 3.

### Natural proportions and How often (4 December 2026)

Every Unison line now asks for real sight-reading's proportions
(`src/lib/line-proportions.ts`, `unisonProportions`), measured on the past
TMEA Area melodies (notes/reference-pieces/tmea-area). Before, every selected
figure got about the same share of bars (rhythm-generation's variety factor)
and every chord tone in reach the same chance, so a teacher's own settings
with sixteenths selected and an octave allowed wrote 45% sixteenths, 10%
quarters, 4.5 rests and ten leaps of a sixth or more an exercise.

- **Rhythm** (`NATURAL_RHYTHM_BIAS`, by figure name, both meters: the 6/8
  writer `generateCompoundRhythm` takes `weightBias` now; before, 6/8 ignored
  every bias, TMEA's too): quarters x2, dotted quarter and eighth x1.5,
  sixteenth figures x0.3, dotted eighth and sixteenth x0.6, rests x0.3. Free
  settings and saved presets, ladder steps and course steps, sung only (a
  rhythm-only drill's figures are the lesson). NYSSMA keeps its own measured
  shaping; TMEA its own stronger map.
- **A step's new figure** (`ladderFocus`, `courseFocus`: in this sung step
  and no earlier one) is as strong as the strongest figure in the selection;
  a new rest keeps its old share against it (the course's COURSE_REST_BIAS).
  `scripts/check-proportions.ts` checks every ladder and course step: a new
  figure (not a rest) that came at least once an exercise may not come 20%
  less. It passes; what falls is rests (on purpose) and a few rare figures,
  four sixteenths the step after it came in (about 2 to 0.5 an exercise).
- **Moves** (`NATURAL_INTERVAL_WEIGHTS`, generateUnison `intervalWeights`):
  free settings and saved presets in Max skip mode only. A ladder or course
  step's skip size is what it teaches; exact skips shape their own moves.
- **How often (advanced)** in the Rhythm tab: Less (x0.3), Normal, More (x3)
  per selected figure, over everything above. Native radios, a fieldset per
  figure. Saved with the settings and presets (`rhythmFrequency`, written
  only when set, so older presets read as unedited), in the settings link
  (`rhythmFreq=quarter:more`), reset by every level and step applied.
- The generator's defaults are unchanged: the page, worksheets.ts,
  check-ladder and check-tracks all ask through `unisonProportions`, so the
  regression snapshots (which call it directly) did not move. `createNewSr`
  cleans these inputs (`cleanProportionParams`): /api/generate passes params
  straight through, and a NaN weight would break the weighted draw.
  `rhythmBias` now wins over `restBias` where both are sent (only the old
  callers send restBias alone).

Measured, the free settings above (200 exercises, before -> after; the past
Area melodies in brackets): notes a bar 5.1 -> 3.8 [3.6]; sixteenths 45% ->
20% of notes [2%]; quarters 10% -> 24% [50%]; steps 25% -> 41% [47%];
sevenths and octaves 16% -> 2% [0%]; sixths and wider 9.9 -> 1.9 an exercise
[1.2]; rests 4.5 -> 2.0 [0.5]. Endings were left alone (TMEA's endByStep is
TMEA's: 14% of free-setting lines close by step, 75% of the past melodies).
