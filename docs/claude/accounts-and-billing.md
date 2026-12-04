# Accounts, classes, students, rostering, gradebook, assignments, plans and billing

Moved out of CLAUDE.md on 27 October 2026, word for word. Read it before touching sign-in, classes, students, Classroom/ClassLink, assignments, Stripe, codes, plans or the free month.

## Accounts

Better Auth (`src/lib/server/auth.ts`) on Prisma ORM 7 + Prisma Postgres
(`DATABASE_URL`; one database shared by Development, Preview and Production).
Email/password with reset and a confirmation email (sent through Resend, not
required to sign in), plus Google when `GOOGLE_CLIENT_ID`/`_SECRET` are set. Google is never joined to an account made with a password whose email was never confirmed (Better Auth's `requireLocalEmailVerified`, kept on: someone could make an account with another person's email first); the callback comes back with `?error=account_not_linked`, and AuthForm says the email already has an account with a password and to sign in with it (17 November 2026: a Princeton ISD teacher tried Google three times with only "did not work").
Auth endpoints live under `/api/auth/*`; pages are `/login` (also
`?mode=signup|forgot|student`), `/reset-password`, `/account`.

Sign-up (11 October 2026, `AuthForm.svelte`): Create account sits beside what
it gives, the free month of Pro while it is on (`enabled()` passed in by
login.astro) and the free plan otherwise; a code waiting in `next`
(/account?code=X) is named on the form, with what it gives when it can still
be used (`codeOffer` in server/codes.ts, read by login.astro): a code's pitch
(TPTCHOIR: "Educator free for 30 days") replaces the free month's, which
promised the wrong plan beside it. The form was redone on 4 December 2026
(Blaine: "modern best practices"), from the web.dev sign-up and sign-in
patterns: on a phone the form comes before the pitch; every field has a
stable id and name, the email is `autocomplete="username"`, and the eye
toggles the type of one password input (it used to swap two, losing focus);
field errors show only after a field is left or a submit attempt
(`:user-invalid`, mirrored into `aria-invalid` and `aria-describedby` by the
`validity` action), with the browser's bubble turned off so it never covers
them; a near miss of a common mail domain offers the fix (gmial.com); Caps
Lock is named; the tabs have arrow keys; Better Auth's refusals are reworded
with the button that fixes them ("That email already has an account. Sign in
instead"; `src/lib/auth-messages.ts`, tests `auth-messages.test.ts`). A dev
server on a port other than 4321 gets "Invalid origin" from Better Auth
(trustedOrigins), so check sign-in on 4321. A new account lands on `next` (home
by default) and WelcomeNote says hello once (sessionStorage for email,
`?welcome=1` for a new Google account via `newUserCallbackURL`) with the one
step to the free month. The confirmation email names the month, and its link
opens `/account?confirmed=1#plan`, where FreeMonthOffer starts it (or sends
the link again). `/account` is one tab at a time for everyone but students:
Account and plan (#plan, #quote), Classes (#students), Rhythm syllables
(#syllables); the hash picks the tab, so old links still land.

**Student or teacher?** (13 November 2026, Blaine: "we need to do the question"). A student who signs in with their school's Google gets an ordinary account in no class, unseen by the teacher (S&S CISD, 10 to 12 November: 6 band students, 5 in no class, one made a class of her own). An address cannot tell a student from a teacher (S&S gives both `@sscisd.net`), so WelcomeNote asks "Are you a student or a teacher?" before anything else, of an ordinary account that is in no class and has no class with students (`/api/role-check`, so it reaches the accounts made before it too). "I'm a student" takes the class code there and joins (`/api/join`); "I don't have a code yet" asks again next visit; "I'm a teacher" goes on to the welcome. Which answer is offered first is a guess (`src/lib/student-guess.ts`: a student domain, an address that is mostly a number, a name in capitals). The answer is kept per account in localStorage (`sr-role:<id>`). The founding-teacher modal (HomeDashboard) waits for the answer through the `roleQuestion` store (`src/lib/role-question.ts`) and never shows to a student, and the home gives no founders offer to an ordinary account that is in a class. Joining reads a 404 from its status, since Astro can answer an API 404 with the site's 404 page. A student can still tap "teacher"; making a class count only once its teacher is an Educator is the next step if that happens.

Local dev servers load `.env.local` before `.env` (`src/lib/server/env.ts`, 13 November 2026): until then only `.env` was loaded, so after the move to Neon a dev server read `.env`'s DATABASE_URL, the old Prisma database, and anything done on localhost went there.

Classes (`Class`, `ClassProgress`; `/api/classes`, `src/lib/classes.ts`) are
signed-in only: a director's choirs and which presets each has passed, keyed
`step:<id>`, `uil:UIL n`, `nyssma:<level id>`, `track:<step id>:<part>` or
`saved:<preset id>`. Picked beside the preset on the practice pages ("Mark
passed"). Since 8 October 2026 each class follows one course
(`Class.course`, `src/lib/class-course.ts`, tests `class-course.test.ts`):
abcStepByStep, an instrument course, or "own" (built from the teacher's
presets). UIL and NYSSMA are levels by grade, not courses (Blaine), so they
are never a class's course, but any level can be added to a checklist. On
`/account` each class is a card: its course's checklist with dates, how far
through, and Next with a Practice link (`?step=`, `?track=`, `?nyssma=`,
`?preset=`, and Choral's `?uil=`). Customize hides, reorders and adds steps
for that class only (`Class.courseSteps`, a list of preset keys; null is the
course as written; a new course starts over). Ticks are keyed by preset, so
no change to the list loses one. The preset menu always lists the courses of the classes an account teaches or has joined, subscribed or not (`classCourses` in `/api/tracks`, returned as `fromClasses`; /curriculum shows "Your class's course" in place of Subscribe), since a band student and their director both found the menu empty (10 November 2026, S&S CISD).

**The database is Neon since 12 November 2026** (free plan, Postgres 18, us-east-1, project host `ep-withered-mode-...c-15`): `db.ts` reads `NEON_DATABASE_URL` (the `-pooler` host; Production and Preview on Vercel) before `DATABASE_URL`, which on Vercel belongs to the Prisma Postgres integration and still names the old database, left untouched as the way back (drop `NEON_DATABASE_URL` or revert dc49065). Locally `.env.local` has `DATABASE_URL` = Neon's pooler, `DIRECT_URL` = Neon's direct host (migrations, backups) and `PRISMA_OLD_DATABASE_URL`. The move: pg_dump at 04:10:08 UTC, pg_restore into Neon, every one of the 33 tables' counts equal (929 rows), the switch live at 04:11, no writes to the old database after the copy, the 2 am backup run against Neon. Neon's free compute sleeps after 5 minutes idle: the first query after wakes it (about 1 s), and the connections it closed are what db.ts's retry handles. Before the move: The app reaches the database through Prisma Postgres's pooler, `pooled.db.prisma.io` (`pooledUrl` in `src/lib/server/db.ts` swaps the host of `DATABASE_URL`, same user and password), with 5 connections per function instance (3 before Fluid). The direct host allows 10 connections on our plan with 5 kept for Prisma, so a second instance found none: on 10 November 2026 a class of Chromebooks signing in together got "Too many database connections" for six minutes and the practice page timed out. Migrations (`prisma.config.ts`) and scripts keep the direct host. The pool also never waits forever (11 November 2026): `connectionTimeoutMillis` 5 s, `query_timeout` 15 s (5 s on Vercel since 12 November), `idleTimeoutMillis` 20 s and TCP keepalive, since pg's defaults have no limit and a socket that died while a warm instance sat idle held 7 requests until Vercel killed them at 60 s (504s on /, /join, /founders, get-session and /api/preferences, during S&S CISD's band classes). `scripts/health-alerts.ts` (launchd every 5 minutes on the Mac mini, `scripts/com.blainecowen.abc-health-alerts.plist`) reads Vercel's metrics for the last 15 minutes and sends Telegram a message on any 5xx, warm p95 over 3 s, or cold start p95 over 10 s; `--dry --since ISO --until ISO` replays a past window. Sign-ins a class makes at once are not held to Better Auth's 3 per 10 s an address (a school is one address): `/sign-in/username`, `/sign-in/social` and `/sign-in/oauth2` allow 60 a minute, `/sign-in/email` keeps the strict rule; and sessions last 30 days from the last visit, not 7, so a class back from a week off is not signed out all together (11 November 2026). `scripts/backup-db.sh` (launchd 2 am, `scripts/com.blainecowen.abc-db-backup.plist`) dumps the database nightly to ~/Backups/abc-sightreading and blaine@server:/mnt/storage/backups/abc-sightreading, 30 kept at each end, Telegram on failure; it uses `DIRECT_URL` from .env.local when set (set it to Neon's direct URL at the move), else `DATABASE_URL`. Restore tested 11 November 2026 into an empty Postgres 18: every count matched. Cold starts (11 November 2026, on dev first): a new instance took about 2.2 s before any database work and 3.8 s with it, and the project still ran the old one-request-an-instance model at 1 GB and 0.6 vCPU, so a class arriving at once started a server each. Now `fluid: true` in vercel.json (one instance serves many requests at once), 2 GB and a whole vCPU per deployment (`memory` in .vc-config.json, set by scripts/fix-vercel-runtime.mjs), 5 connections an instance, and db.ts opens one at start-up (src/middleware.ts imports it; Vercel only). Measure with `vercel metrics vercel.function_invocation.function_duration_ms -a p50 --group-by functionStartType`, and the count of cold starts per class. Dead connections after a freeze (12 November 2026): Vercel freezes an instance between requests, the idle timer cannot run meanwhile, and the first query after waking sometimes met a dead socket, waited out `query_timeout` and failed (an error page on /tuner twice that evening). Now `query_timeout` is 5 s on Vercel (15 s elsewhere) and a read that fails on a dead connection is sent once more (`withRetry` in db.ts, reads only, the matcher in `db-errors.ts`); writes are never sent again. Before the retry every idle connection is closed (`dropIdle`; db.ts owns the `pg.Pool` and hands it to PrismaPg): on main's first night (03:48 UTC, 12 November) the pooler had dropped all of an instance's connections at once and each retry took the next dead one, 20 s of failures for one student. `scripts/check-dead-connections.ts` simulates it against a local Postgres (a relay that goes silent on open connections): the old code failed 2 reads of 3 after 10 s, the new one answers all in 5 s. db.ts also says `sslmode=verify-full` (what pg already did for `require`), which silences the warning Vercel logged as an error on every new instance. The plan is remembered (`src/lib/server/plan-cache.ts`, Blaine: "why not just have a state that says this person is a pro user"): `planFor` answers from a signed `sr_plan` cookie (the signed-in account only, set through `currentUser`; 10 minutes for a paid plan, 1 minute for free) or this instance's memory (30 s, joining a page's simultaneous lookups), and falls back to the last plan known (cookie up to a day old) when the database is unreachable. Requests that can change a plan (`PLAN_CHANGES`: billing, codes, the free month, gifts, founders, joining a class, educator, quotes, Stripe, and the `?upgraded` / `?seats` return from checkout) skip it and clear the cookie. When Pro ends, access can last up to 10 minutes more (accepted). The cold start alert needs 3 or more new instances, so one slow page no longer sends it. db.ts also calls `attachDatabasePool(pool)` (`@vercel/functions`, Vercel only), Vercel's documented way to release idle pg clients before an instance is suspended, the root of the dead connections. `scripts/load-class.ts` simulates a class (setup N / run BASE ramp / cleanup; test accounts named "Load test", pause the sign-up alerts meanwhile): on 12 November 2026, 30 students in 20 s on production, 750 requests, no failures, p95 under 0.4 s; again after 8 idle minutes (Neon asleep, instances frozen), 30 in 10 s, no failures, the first wakers up to about 3 s. While `FOUNDERS_ANYONE` (src/lib/founders.ts) is true, every confirmed teacher account joins the founders at once, school email or not (6 November 2026, Blaine: "let anyone be educator for a while until I get too many"); set it false and personal emails apply again. A non-Educator account's Classes tab (the checklist only: no join codes, students or gradebook) opens with a butter note pointing to /founders (`educator` prop from account.astro; 6 November 2026, Blaine: Nicholas Likos made two classes on the free month without learning students could join).

A teacher's own rhythm syllables live in `UserPreference.rhythmSyllables`
(`/api/preferences`, `src/lib/syllable-prefs.ts`), edited on `/account` and
offered as "Mine" on the Unison page. The set is plain data
(`CustomSyllables` in `rhythm-syllables.ts`) sent with each exercise as
`customSyllables` beside `syllableSystemId: "custom"`, and turned into a system
by `customSyllableSystem`. An open Unison page asks for the set again when it comes back into view (`loadMySyllables(true)` on visibilitychange, 5 November 2026), so a set changed on `/account` in another tab reaches it and redraws an exercise in "Mine". Its first template must equal built-in Kodály figure
for figure - `tests/unit/custom-syllables.test.ts` holds it to that.
Two tabs, Syllables and Counting, and no more "Mine" (3 December 2026, from a
teacher's feedback asking for 1-and, 2-and; Blaine: "a tab for making changes
to kodaly syllables and one to counting syllables", then "syllables would be
better" and "we are getting rid of Mine"). A teacher keeps either or both:
`SyllablePrefs` = `{ syllables?, counting? }` (`checkSyllablePrefs`,
`prefsSetFor` in rhythm-syllables.ts). The Unison page's Kodály and Counting
buttons each read the teacher's own set when there is one; Kodály's button
reads "Syllables" once a teacher has their own (it may be Takadimi or words of
their own). `syllableSystemId: "custom"` (what Mine was, still in old links and
saved settings) opens on the Syllables button. Stored in the same
`rhythmSyllables` field: a bare set while a teacher has only Syllables (the old
shape, so a set saved on dev still reads on Production, which shares the
database), the pair once they have Counting; a bare set reads as their
Syllables. The Counting tab saves `kind: "counting"`: every note on a beat says
the beat's number; the teacher types the other sixteenths under a drawn figure
(four for simple meter, six for compound, so the sixteenth after a dotted
eighth has its own box), and picks held notes (`holdCount` for 1_(2), a word
per held beat, or just the number) and rests (`restCount` for (1), or a word).
Figures are never named whole in it. `countingTemplate` is built-in Counting
as a set, held figure for figure to Counting by
`tests/unit/custom-syllables.test.ts`. (A first try that same day, a "beat
number on the beat" checkbox on the Kodály set, was replaced before it reached
main.) Students still read the built-in systems: a teacher's sets reach only
their own account (next step, not built).

Educator accounts and students (`src/lib/server/students.ts`, rules in
`src/lib/educator-policy.ts`, `roster.ts`, `join-code.ts`, `seats.ts`; tests in
`tests/unit/students.test.ts`): `user.accountType` is standard, educator or
student. An educator's classes get join codes (KTZ-482); students join at
`/join` or the teacher adds a roster (pasted names or CSV) and prints login
cards. Student accounts have **no email** - they may be under 13 - and sign in
at `/login?mode=student` with class code, username and password (Better Auth's
username plugin; the stored username is `<code>.<name>`, the email a
never-delivering `@students.abc-sightreading.invalid`). Student pages load no
analytics and no feedback form (Layout.astro). Permission checks read
`accountType` from the database (`accountTypeFor`), not the five-minute session
cookie. Deleting a teacher deletes the student accounts they made. 100 seats per
educator (seat packs: stage 4, with Stripe).

Each class card's **Add students** panel (open by itself while the class is
empty; 13 October 2026, Blaine: adding students without Google Classroom was
not clear) offers three ways: They join with a code (the address and code in
steps, Copy the join link, Show on the board: the code full screen for a
projector), I make their logins (paste names or a CSV, print the cards, which
sit on the class), and Google Classroom where it is set up. **Print login cards**
(16 October 2026, Blaine: by class or all together, easily): on each class
with logins the teacher made, and "for all classes" at the top. Passwords
are stored one way, so printing makes new ones (`POST
/api/classes/<id>/cards`; the teacher is told first, and students who made
their own login are left out); eight cards to a letter page with the steps
to sign in, each class from a new page. The cards print from the end of
<body> (`toBody`): inside the Classes tab they printed blank, since
globals.css hides every `.tab-panel` in print. A class with no
code says how to get one. `bun run scripts/demo-classes.ts` lists, creates or
removes "Demo: ..." classes with roster-made students on a teacher's account. `scripts/demo-activity.ts plan|create|remove` gives those classes two
school weeks of life (18 November 2026, Blaine: to see students "doing
assignments, earning badges" without making accounts): an assignment each
and two game assignments (noted "Simulated"), practice rows a day with
points.ts `award` on that day (points, streaks, levels, badges as the site
makes them), game rounds, last week settled (`closeWeek`), a teacher's
badge. It refuses unless every student is a student account in that
teacher's Demo classes only. Points need the owner known: run with
`ADMIN_EMAILS` set (from `DEV_SIGN_IN_EMAIL` in .env), or `award` returns
null for every student. `remove` deletes what it made and puts back the
stats rows it found (`~/.abc-demo-activity.json`). It writes to the shared
database, so the activity shows on the live site's Demo classes too;
`scripts/activity.ts` leaves the Demo classes' students and assignments out.

**Rosters from Google Classroom and ClassLink** (10 October 2026; setup
outside the code in notes/rostering-setup.md). Google Classroom: on a class
card, Import from Google Classroom links the teacher's Google account with
`classroom.courses.readonly` and `classroom.rosters.readonly`
(`authClient.linkSocial`; `allowDifferentEmails`, since a school Google
account rarely matches the account's email), lists their active classes
and brings one in (`src/lib/classroom.ts` `planSync`, server
`src/lib/server/classroom.ts`, tests `classroom.test.ts`): a student account
per new student, linked to the Google account by its ID (an `account` row,
providerId google, accountId Classroom's userId, the same number as the
sign-in's subject), an existing one enrolled, and those who have left only
listed, never removed. The class remembers it (`Class.rosterSource`
`google:<course id>`), so Sync with Google Classroom needs no picking.
Students sign in on the Student tab with Sign in with Google: Google
sign-in makes an account only when asked (`disableImplicitSignUp`; the
other tabs pass `requestSignUp`), so that button only finds accounts a
teacher brought in. ClassLink: the genericOAuth plugin when
`CLASSLINK_CLIENT_ID`/`_SECRET` are set; keyed by ClassLink's UserId; a
student gets a student placeholder email (`classlinkEmail`) and so a
student account (a `databaseHooks.user.create` rule: a student email is a
student account), a teacher their district email but never linked to an
existing account by it, and an educator account from the start (auth.ts
`classlinkTeacher`; no plan comes with it, so students join once the
Educator plan is on, by a code or a school quote, as for anyone), with Pro
free through 31 May 2027 (`grantClasslinkPro`, src/lib/server/classlink.ts:
an AccessGrant under the untypable code `CLASSLINKTEACHERS`). A ClassLink
teacher counts as confirmed for the founding-teacher offer (ClassLink leaves
the email unconfirmed), and the signed-in home shows any teacher who may
join a founders card (index.astro `founders`, HomeDashboard).
Signing in through ClassLink was tested end to end on 16 October 2026 with
ClassLink's test district (cltest): a teacher and a student account made, the
student with no email and no tokens kept, signing in again reusing each.
ClassLink's portal registered one redirect URI, the launch URL
(`/classlink`), and would not edit it, so the sign-in comes back there and
goes on to our callback (auth.ts `redirectURI`); only production can sign in. `/classlink` is the LaunchPad tile's launch URL.
The Sign in with ClassLink button is off on production's /login until a real
district has signed in with it (login.astro `showClasslink`, 26 October 2026);
the tile still works, and /founders no longer offers ClassLink. A
student's Google or ClassLink tokens are never kept (`stripStudentTokens`:
the ID token holds their email). Each assignment has Share to Google
Classroom (`shareToClassroomUrl`, no key needed). Whole ClassLink rosters
(OneRoster) wait for a district to approve the app.

**OneRoster files** (16 November 2026, owner only for now: `ownerSees("oneroster")`
and `isAdmin` on the route). Students, Import a OneRoster file takes a OneRoster
1.1 bulk zip (or its CSVs), read in the browser (`src/lib/oneroster.ts`
`readOneRoster`, tests `oneroster.test.ts`): only class titles and student names
go to the server. A dialog matches each roster class to a class here (the one it
was imported into before, `Class.rosterSource` `oneroster:<school>/<class>`,
else the same name, else a new class, or skip). `POST /api/classes/[id]/oneroster`
(`src/lib/server/oneroster.ts`) syncs it with Classroom's `planSync`: new
students get a username and password (cards printed at once), students already
imported are found by an `account` row (providerId `oneroster`, accountId
`<school sourcedId>/<user sourcedId>`, never signed in through) and enrolled,
and those gone from the roster are named, not removed. Made for Blaine's
Teacher Tools export (~/Projects/rubric-grader, Students, Export OneRoster:
one class per `Student.class` value, ids from Teacher Tools' cuids); the same
files from ClassLink or a SIS should work. Tested 16 November 2026 on the dev
server with a 3-student fake file: import, re-import (no one added, matched by
rosterSource), then deleted. When it ships: drop the `isAdmin` check and the flag.

**The gradebook** (10 October 2026; rules `src/lib/gradebook.ts`, tests
`gradebook.test.ts`, the grid `Gradebook.svelte` under a class's Assignments
on /account). A row a student, a column an assignment, oldest first; each cell
the best graded attempt (Blaine: practice never costs a student), or where
nothing is graded yet and the assignment has minutes, the share of them done
(shown with %); blank, never 0, when not started. Download CSV gives the same
grid with usernames and the average (a BOM for Excel; a name starting = + - @
is defused). Graded attempts now come from sight-reading assignments too: a
student's Pitch & rhythm or clapped/tapped run on an assigned exercise on the
Unison page is a `PieceAttempt` (the table keeps its name) with `partId` the
mode (sing, clap, tap), `exercise` the link to the exercise sung (each is
new), its marks and recording (none when tapped), as many as they like; Note
by note is practice and is not sent. The setup card says what is kept
(`keptNote`), the results whether it reached the teacher. The teacher's Best
column opens the attempt: its recording and the exercise.

**Board tests** (16 November 2026, Blaine: "do class assignments one at a time
on the board"; owner only for now: `ownerSees("board-test")`, and creating one
checks `isAdmin`). Rules `src/lib/board-test.ts` (tests `board-test.test.ts`). An
assignment with `params.board = true` (`checkAssignmentRequest` takes `board`; no
minutes needed; Unison page only). Made from the Grade card's **Grade a class one by
one** (AbcjsSingle `openBoardSetup`: the page's settings as a custom Unison
assignment in each class chosen, then `?assignment=<first>&board=1`), and reopened
from a class's assignments with **Test on the board**. On the page (`boardWanted`,
read before the page rewrites its address): the names (`BoardNames.svelte`, from
`GET /api/assignments/<id>/board`, `boardRoster`: everyone, tries and best; the done
ones under Show who's done), a tap writes a new exercise and the Grade strip says
"<name>: study the music" with a big **Ready** (GradePanel `board` prop: no setup
card unless asked, the score card titled with the name, **Retry** = the same
exercise, **Next student** = the names). The try is the student's: `startAttempt`
lets the class's teacher start one at a board test with `studentId` (an enrolled
student), and `finishAttempt`, `attachTake` and `mayUploadTake` accept the teacher
for a board test's attempts (`mayHandle`). Sung tests always use Pitch & rhythm.
Students never see a board test on their list (`myAssignments`) and cannot start
one; it is done once a try is graded (`withAttempts`, as a checkpoint). Tested
16 November 2026 on the dev server: made in a demo class, a tapped run for one
student saved (best and done in the class's assignments), Next student showed
1 of 8 done, then deleted.

**Picking a board test up again** (18 November 2026, Blaine: "let me select
the assignment from that menu ... go back to an existing assignment to keep
building on it with more classes, or create a new one. Make the user aware
that selecting an assignment changes the current presets"). Grade a class
one by one now opens on the teacher's board tests (from
`/api/assignments/teaching`, one row a test however many classes, by
`group`), with "+ New test from this page's settings" under them (straight
to the form when there are none). A test opened lists its classes, each
with Open the names, and Add more classes (`POST /api/assignments/<id>/copy`,
then the first new one opens). A butter note says the page will switch to
the test's settings: opening an assignment applies its preset and the page
saves it as its own (`sightReadingOptions`), so what was set up is replaced.
During a board test the toolbar's Clap and grade button is hidden: the
student presses Ready in the Grade strip, and the other button was easy to
hit (Blaine: "remove the clap and grade action when a student is about to
take their test"). Checked 18 November on the dev server: the list, the
note, a test added to a Demo class and opened at its names, a name tapped
(only Ready shows), then that copy deleted.

**Graded attempts sent the wrong link from 10 October to 16 November 2026.** The
Unison page had a function `exerciseLink` (the attempt's exercise path) and a
reactive `exerciseLink` (the share address, from 21 September); the reactive one
replaced the function, so starting an attempt sent the full address and the
server answered 400 "That exercise link is not readable". The function is now
`attemptExerciseLink`. Found while testing board tests.

**Portfolio checkpoints** (9 November 2026, Blaine: pitch districts a
Teacher Incentive Allotment growth measure for fine arts; TEA recommends
portfolios for performance classes, 19 TAC §150.1012: standards-aligned
work, more than one artifact, a rubric of four or more levels with scoring
criteria). Rules `src/lib/portfolio.ts` (tests `portfolio.test.ts`). A
sight-reading assignment on the **Unison page** (graded attempts are sent
from there only) may be a checkpoint: `params.checkpoint = { stage: boy |
moy | eoy | other, tries: 1-3 }`, set in the wizard's last step (minutes
optional then). For a student: Play is off (Grade gives the tonic chord and
count-in), each try a new exercise, `startAttempt` refuses past the tries,
and the take is kept until 30 September after the school year (`keepUntil`)
instead of `TAKE_DAYS`; the cron's orphan sweep skips any take an attempt
still keeps (it used to delete every take older than 90 days not on its own
list, which would have wiped them). `PieceAttempt.rubric` (1-4, migration
20261109000000_portfolio_rubric) is the teacher's level, `PUT
/api/attempts/<id>/rubric`. The class card's **Portfolio**
(`Portfolio.svelte`, `GET /api/classes/<id>/portfolio`): students against
checkpoints in order, best graded try with its recording, rubric 1-4 (the
score's suggestion outlined), the change first to last, Download CSV (date,
score, rubric per checkpoint, then the changes). `/dev/portfolio` (dev
server only) draws it with no database; a script answering
`/api/classes/dev/portfolio` checks it. Privacy page says how long.

**One assignment for every part** (9 November 2026, Blaine: "assign it
once then the student picks their voice part and it fixes the range
automatically", the director customising each instrument instead of making
an assignment per part). Rules `src/lib/assignment-parts.ts` (tests
`assignment-parts.test.ts`). A Unison sight-reading assignment with new
exercises (not one exercise for everyone, which is in one range) may carry
`params.parts = { readers, ranges }`: the readers.ts ids students pick
from, and a range for any part the teacher moved (only where it differs
from the part's own). The wizard's last step, Students pick their part
(`PartsPicker.svelte`: SATB, treble and bass voices, all band, all strings,
any part on or off, each part's range from and to). On the page the
AssignmentBanner asks the student to choose their part (New exercise waits
for it; the part last read in this browser is taken up again);
`choosePart` runs Reading as's `chooseReader` (clef, sound, transposition,
a level re-placed for the part), then the teacher's range, and a band or
string part reads the assignment's keys as concert pitch in its own written
key (`partKeys`; a key the page cannot write for it, concert E on a B♭
instrument, is left out and said). `/dev/parts` (dev only) draws the
picker. Checked in headless Chrome on 9 November: an SATB assignment in F,
Bass picked with a narrowed range wrote bass clef in F in that range; a
clarinet read concert F in G.

**Assign from the page, and the form read as a new teacher** (9 November
2026, Blaine: "an easy way for educator accounts to create an assignment
from a unison sr while they are on the regular page", and walk it as a
60-year-old teacher would). The Unison page's toolbar (beside Live) has
**Assign** for an Educator (`usage` tier), not inside an assignment:
`assignThis` saves a draft (an unedited ladder step, TMEA or NYSSMA level
goes as itself, so class progress counts it; anything else as
`custom:unison` with the page's settings and a title from the key and
notes) and opens the form at its last step (`RESUME_HREF`). In the toolbar,
not the preset row: there it wrapped to a line of its own after load and
pushed the page down. From the walk: the custom choices read "Build my
own: one melody everyone reads (Unison page)" and "Build my own: harmony
in parts, SATB (Choral page)", first in the menu, with a "Not sure?" line
under it; the last step shows the Title for a custom one and asks "Which
classes? tap one or more"; Send is never greyed out for want of a class
(it says what to do instead); the page's Creating an assignment bar says
classes, voice parts and due date come on the next step.

**Grades to Google Classroom** (`src/lib/server/classroom-grades.ts`,
`/api/assignments/[id]/classroom`): for a class brought in from Classroom,
"Post to Google Classroom" makes the assignment coursework there (out of 100,
a link back, the due date while ahead), and "Send grades to Classroom" sends
each linked student's gradebook grade as a draft grade, which the teacher
returns in Classroom. Classroom lets an app grade only coursework it made, so
a link shared by hand cannot be graded. It needs one more permission,
`classroom.coursework.students`, asked for (linkSocial) the first time; Google
counts it as sensitive, so until the app is verified for it teachers see the
unverified-app warning on that step (notes/rostering-setup.md 1e). ClassLink
grades (OneRoster) wait for a district.

**Game assignments** (18 November 2026) are not `Assignment` rows: they have
their own tables (`GameAssignment`, `GameAssignmentResult`) so main's
practice pages never meet a page they don't know; docs/claude/games.md,
"Assigning a game".

**Creating an assignment** (10 October 2026; `AssignmentWizard.svelte`,
handoff `src/lib/assignment-draft.ts`, tests `assignment-draft.test.ts`):
Create assignment at the top of /account's Students (for any classes; the
home page links `?assign=new`) and on each class card. Kind (sight reading or
a song), then what: a preset (steps, UIL, NYSSMA, TMEA, saved) or Custom on
either page, and New exercises each time or Same exercise for everyone; then
classes (several at once: one assignment each), minutes, due date, note,
Send. Custom or one exercise needs the page: the draft goes in
sessionStorage, the page opens with `?assigning=1` and AssigningBar's Use
these settings / Use this exercise brings it back (`?assign=resume`). Custom
is `custom:unison|choral` with the settings as a saved preset's; one
exercise is `params.exercise` (packed), which the student's page opens with
New exercise switched off. A song is AssignPieceForm, with an upload in place.
Every song assigned goes into its class's library (`ClassPiece`, kept after
the assignment, gone with the class or piece); students open it whole, any
part, ungraded, from `/library` and their home page (PieceViewer `library`).

**Points, streaks, badges and the weekly leaderboard** (16 November 2026,
Blaine: points "like Duolingo" with "a weekly leaderboard", and "they can't
just do easy ex over and over. Has to be diminishing returns"; the design was
approved from mockups first). Owner only while tried out: students of an
owner's classes (`pointsClasses`: the class's teacher `isAdmin`), the teacher
panel behind `ownerSees("points")`. Rules `src/lib/points.ts` and
`src/lib/badges.ts` (tests `points.test.ts`; end to end `scripts/check-points.ts`,
28 checks in the browser and on the server, its header has the dev server's
`ADMIN_EMAILS` it needs), server `src/lib/server/points.ts`,
tables `PointEvent` (one row an award, deleted after 60 days by the daily cron),
`StudentStats` (lifetime counts, level, bests, keys, flags, school-day streak),
`Badge` (one row a level, or given by a teacher), `ClassWeek` (a settled week),
and on `Class` `leaderboardOn` (default on), `weeklyGoal` (null: 100 a student,
at least 300) and `breakUntil` (a break's school days never end a streak).
- No requests of their own: the practice tracker (`practice-tracker.ts`) learns
  what the exercise on the page is (`setExercise`, Unison and Choral
  `pointsMeta`: an assignment, a ladder step by number, a contest level or
  course step as it is, else the student's own settings), reports it once the
  student has practised 20 s on it, and reports a graded run outside an
  assignment (`noteGrade`) at once, inside `/api/practice`'s body
  (`points`). Assignment attempts are scored on the server (`finishAttempt` ->
  `awardAttempt`), the board's included. `PointsToast` shows the answer.
- Diminishing returns: 10 at the student's level or harder (level = highest
  step practised 3 times), 5 within 3 steps below, 2 further below, 5 for their
  own settings, 10 an assignment; the same step or level the same day full 3
  times, then half (4 to 6), a quarter (7 to 10), nothing after; past 200 a day
  everything half; an exercise only after 20 s, and the server allows no more
  exercises than the day's credited seconds / 20 + 2. Grades: 10, +10 at 80%,
  +25 at 100% (bonus only at their level or assigned), once an exercise (a
  better retry earns the difference); +10 a new best on a step; 25 an
  assignment done (+10 two days early); a point a minute of practice, 30 a day.
- Weeks start Monday; a week is settled on the first look after it ends
  (`closeWeek`): top three get Weekly Winner, everyone Ensemble if the goal was
  reached. Student card `PointsWeek` (home and /account), `/badges` (drawn on
  the server), teacher `ClassPoints` in each class card, `/winners/<classId>`
  for the board. Names to classmates are first name and last initial.
- State, checked 16 November 2026 (Blaine: "check for state issues"), each
  proved against the database with 10 awards at once: one student's awards run
  one at a time (`award` holds `pg_advisory_xact_lock` on the student inside a
  transaction; before it, two reports read the same day and stats and the
  second write undid the first). Exercise rows are `<choice>#<exercise id>`
  (a report sent twice counts once, so the tracker re-sends points after a
  network failure); grade rows `g:<exercise id>|<score>|<choice>`. A grade
  counts only for an exercise reported that day (attempts are `trusted`), and
  grades decay by choice like exercises (before, grading easy exercises over
  and over was a farm). The server rewrites the choice (`choiceKey`: steps by
  number 1 to STEP_COUNT, own settings as `own:<page>`, assignments by id), so
  a hand-made report cannot dodge repeats with new keys. Attempts take the
  device's day (`finishAttempt` body `day`): UTC turns over at 6 pm in Houston
  and put evening tries on tomorrow, which reset streaks; a day before the
  streak's last one now changes nothing. Weeks settle from the daily cron too
  (`closeLastWeeks`), in a transaction with their counts, so a week nobody
  looked at still gives Weekly Winner and Ensemble, and two settlings at once
  count once. `Badge` is unique on (student, badge, level); a teacher's badge
  given again is its next level. `pointsClasses` is cached 5 minutes an
  instance for `award` (every student's report asks).
- Still open, by design or small: the level only goes up (a student who reads
  a hard step 3 times earns less on easier ones after); the step number and a
  level's name come from the page, so a student hand-crafting requests could
  claim a harder step (bounded by the time cap); a student in two owner classes
  sees the first class's board.
- Ear-training games earn when the class's teacher turns **Games earn
  points** on (17 November 2026; games.md, Ear training): server-dealt
  rounds, at most 50 a day, Good Ears badge.
- Not yet: game answers in hosted games (Live Winner is not in the catalogue),
  Piano and Ensemble exercises (they count as own settings only if a tracker
  runs there; it does not).

**The classes page, /teach** (17 November 2026, Blaine: "I don't see the
assignments page in my account. We need to organize that all better"; he
picked a page of its own over tabs on /account). Before, /account had four
tabs and its Classes tab listed every class twice: under Students (code,
roster, assignments, points) and again under Classes (course checklists).
Now:
- `/account` is Account and plan and Rhythm syllables, with a link to
  /teach. Old links still land: `?assign`, `?classroom` and `?seats` (the
  assignment draft, Google's and Stripe's returns) redirect on the server;
  `#students`, `#classes` and `#assignments` in its script (also when the hash
  changes in place). Internal links, the founders email, the seat checkout and
  the Google callbacks point at /teach.
- `/teach` (`src/pages/teach.astro`, noindex, robots Disallow; signed out to
  sign-in, a student to /account): tabs Classes and Assignments (educator).
  Classes is `EducatorStudents.svelte`: a top card (seats, new class, Create
  assignment, print all cards, OneRoster) and one card per class, in the
  teacher's order (`lib/classes` store), with name, student count, join code,
  move, rename and delete on top, and four tabs inside: Students (roster,
  adding students, cards, Google Classroom), Course (`ClassCourse.svelte`, the
  checklist pulled out of ClassProgress), Assignments (`ClassAssignments`)
  and Points (owner only, `ClassPoints`). A class with no students opens on
  Students, the rest on Assignments; arrow keys move along the tabs. A
  teacher without the Educator plan gets `ClassProgress` (course checklists
  only, through the same ClassCourse) and no Assignments tab.
- The menu has **Classes** for every signed-in account but a student's.
- End to end: `scripts/check-teach.ts` (24 checks; it adds, renames and
  deletes a "Teach test (delete me)" class).

**The Assignments tab** (16 November 2026, Blaine: "click an assignment ...
open it again and assign to more students"; `TeacherAssignments.svelte`, an
educator-only tab, on /teach since 17 November, `#assignments`). Every assignment in every
class, newest first (`teacherAssignments`, `GET /api/assignments/teaching`,
loaded when the tab is first shown). Ones with the same page, preset key,
title and params are one row (`group`): the same assignment in several
classes. Opened, it lists its classes with done counts and Open (Test on the
board for a board test), and **Give it to more classes** copies it
(`copyAssignment`, `POST /api/assignments/<id>/copy { classIds }`): settings,
title, minutes, due date and note, never the Classroom link; a song also goes
into the class's library; a board test is owner only, as when made. There is
no per-student assigning: a class's students all have its assignments,
students added later too. Checked on the dev server 16 November (a song
copied to a demo class, grouped as 2 classes, then removed).

A preset holds every setting on its page (Choral `getCurrentParams`, Unison
`currentOptions`): generation, display (lyrics, chords, cursor, hidden and
muted voices), sound (instrument, transposition, volumes) and the metronome: its
subdivision, accent, sound, on/off with the music and level
(`src/lib/preset-click.ts`).
All of it counts toward "edited". Fields added later are optional, so an older
preset loads and leaves what it lacks alone. The one thing a Choral preset does
not keep is full length, which only exists while a UIL level is chosen.

Saved presets go to the account when signed in (`/api/presets`,
`src/lib/preset-sync.ts`) and to localStorage when not - signed-out behaviour
is the old one. The first signed-in load of each list imports that browser's
presets once; the server dedupes by name + creation time.

- Schema: `prisma/schema.prisma`. After changing it: `bun run db:migrate`
  (creates a migration and applies it - **to the shared database**), commit the
  migration, and production picks it up via `bun run db:deploy`. Safer for an
  additive change: write the SQL with `prisma migrate diff --from-schema <old>
  --to-schema prisma/schema.prisma --script`, read it, and apply with
  `bun run db:deploy`, which never resets. (That is how the classes tables went
  in.)
- The generated client is in `src/generated/` (gitignored; `postinstall` runs
  `prisma generate`).
- Billing: Better Auth's Stripe plugin (auth.ts, only when `STRIPE_SECRET_KEY`
  and `STRIPE_WEBHOOK_SECRET` are set; webhook `/api/auth/stripe/webhook`).
  Pro $20/yr (was $19.99 until 1 Dec 2026) and Educator $99/yr, found by price lookup key
  (`pro_yearly`, `educator_yearly`, `seat_pack_25` - `src/lib/server/stripe.ts`),
  so the sandbox and live accounts need the same keys and no price ids live in
  code. Prices are tax-inclusive: everyone pays $20, $99 or $25 flat, and
  any tax owed comes out of it. Checkout asks Stripe Tax only once it is
  active (`taxReady`); a school is billed tax-exempt through a quote. Pro -> Educator is `subscription/upgrade` with
  the existing `subscriptionId`. Seat packs are a one-time checkout
  (`/api/billing/seats`) granted by the webhook into `SeatGrant`, for a year.
- School quotes (`src/lib/server/quotes.ts`, rules in `src/lib/quote.ts`,
  `SchoolQuote.svelte` on `/account`), for Pro or (once on sale) Educator: a
  Stripe customer for the school (its purchasing contact, address, tax
  exemption - never the teacher's own customer), a finalized Stripe quote,
  net 30. One click emails the PDF straight to up to three purchasing
  addresses, the teacher copied and replies going to them; only from a
  confirmed email. Entering the PO number accepts it: the subscription
  starts, its first invoice carries the PO and goes to the school, and the
  plan starts at once - the subscription row is written by us, since the
  plugin cannot map a school's customer to the teacher. `FEEDBACK_TO` is told
  of every PO. A daily Vercel cron (`/api/cron/po-invoices`, vercel.json;
  set `CRON_SECRET`) reminds purchasing and the teacher a week before the
  invoice is due and, if it falls due unpaid, cancels the subscription, voids
  the invoice and ends the plan (`reviewPoInvoices`; renewals the same).
- One year at a time (7 October 2026; rules `src/lib/plan-ending.ts`, tests
  `plan-ending.test.ts`; server `src/lib/server/plan-ending.ts`). A school
  quote is **one year only** by default (`Quote.renews`, false on new quotes;
  "Renew each year" on the form): on the PO the subscription is set to end at
  its term (`cancel_at_period_end`) and nothing is invoiced again. A card
  plan has an Automatic renewal On / Off switch on /account
  (`/api/billing/renewal`). A plan that will not renew (those, and a code's
  months) is "ending" when nothing else carries the account on at that plan:
  the daily cron emails the teacher 30 and 7 days before (purchasing copied
  for a school; once each, `PlanNotice`), and `PlanEndingBanner` shows on
  /account and both practice pages for the last 30 days with the one step
  that renews it: turn renewal on, or a **renewal quote** filled in from
  last year's (`/api/quotes/<id>/renewal`, `?renew=<id>` on /account; a plan
  that will not renew may be quoted again). The new year starts when its PO
  is entered. The same cron now keeps our record of a renewing school
  subscription's term in step with Stripe's (it was written once, at accept,
  so a school that paid its renewal would have lost the plan and its seats
  after the first year).
- **A free month of Pro** (8 October 2026; rules `src/lib/free-month.ts`,
  tests `free-month.test.ts`; server `src/lib/server/free-month.ts`,
  `/api/free-month`, `FreeMonthOffer.svelte` on /account's free plan): no
  card, it simply ends after 30 days (an AccessGrant with no code, so
  `planFor` reads it and plan-ending.ts warns in its last week, kind
  "trial"). Once per person, for accounts that never had Pro (any
  subscription or grant ever, complimentary, or a teacher's class). Against
  one person making many accounts: the email confirmed and not a throwaway
  domain; one per email key (`emailKey`: lower case, "+tags" dropped, Gmail
  dots dropped and googlemail.com read as gmail.com), unique in
  `FreeMonthClaim`; one per browser (an HttpOnly `abc_fm` cookie and a saved
  id, both hashed); `NETWORK_LIMIT` (5) a month per network (the address
  from `x-vercel-forwarded-for`, hashed). Better Auth's own sign-up rate limit
  sits in front of all of it. `FREE_MONTH_ENABLED=0` switches the offer off.
  Checked end to end on a local server and database (14 checks, 8 October).
  Promoted while on (`FreeMonthPromo.svelte`, which asks /api/free-month and
  shows nothing to someone who cannot claim it): a "Limited time" strip atop
  the home page, a line on the sign-up form, a dismissible note on both
  practice pages for signed-in accounts that can claim it, and a badge on
  /pricing's Pro card. `FREE_MONTH_UNTIL` (an ISO date) ends the offer by
  itself after that day, and the note then says "until <date>".
- **Founding teachers** (16 October 2026; rules `src/lib/founders.ts`,
  tests `founders.test.ts`; server `src/lib/server/founders.ts`,
  `/api/founders`, the page `/founders` with `FoundersJoin.svelte`; the
  pricing page's Educator card links it while Educator is not on sale).
  A teacher's account with a confirmed, non-throwaway email joins once
  before the offer closes (`FOUNDERS_CLOSE`, default 31 January 2027;
  `FOUNDERS_ENABLED=0` switches it off) and gets Educator free through
  31 May 2027 with 300 seats: an AccessGrant under the access code
  `FOUNDINGTEACHERS` (maxUses 0, so typing it gives nothing; the grant is
  what marks a founder) and a SeatGrant of 200 beside the plan's 100, both
  ending with it. After that, Educator bought with a card on that account
  carries the Stripe coupon `founding_teacher_50` (50% off, forever; made
  on first use) through `getCheckoutSessionParams` in auth.ts, in place of
  the usual code box. **Only teachers** (16 October 2026, Blaine: how do we
  prove someone is a teacher?): a founder's students get Pro, so a
  stranger with 300 seats could hand out 300 free Pros. A school email
  (`isSchoolEmail`: isd/usd district names, k12, schools, sd and a number,
  a public-schools .edu, edu/sch/school abroad; never a university .edu or
  personal mail) or a ClassLink sign-in joins at once; anyone else applies
  (`FounderApplication`: school, district, role, a page that lists them),
  `FEEDBACK_TO` is emailed, and the owner approves on /admin, which joins
  them and emails them. One founder per person (`emailKey`, as the free
  month). A founder whose Pro subscription still renews is told so on
  joining. Not yet applied to a Pro to Educator upgrade of an
  existing subscription, nor to school quotes. Checked end to end on a
  local server with a throwaway account (16 October 2026); the coupon is
  untested until Educator goes on sale.
- Assignments and practice time (rules `src/lib/practice.ts`, tests
  `practice.test.ts`; server `src/lib/server/practice.ts`): a teacher assigns a
  class one preset (step, UIL level or saved - a saved one is copied in) for N
  minutes, optionally due. Students see them on `/account` (student sign-in
  lands there); `?assignment=<id>` on a practice page applies the preset, locks
  the tab content (`inert`) and hides the preset menu. `practice-tracker.ts`
  counts a second when the page is visible and touched, or playback, the
  metronome, drone or tuner is running, within 5 minutes; it reports every 30 s
  to `/api/practice`, which credits at most the claim and at most the time
  since the student's last credit (`PracticeClock`), so tabs don't add up.
  Logged only for accounts in a class, all practice, not just assigned;
  minutes, exercise counts and dates only, deleted after 395 days.
- Codes (rules `src/lib/codes.ts`, tests `codes.test.ts`; server
  `src/lib/server/codes.ts`; owner's page `/admin`, for `ADMIN_EMAILS` (or `ADMIN_EMAIL`) only,
  404 to anyone else): an access code (`AccessCode`) gives Pro or Educator free
  for N days from use - `AccessGrant` rows, read by `planFor` beside
  subscriptions. Links are `/account?code=X`, which survive sign-in/sign-up.
  An affiliate code is a Stripe coupon (duration once) plus promotion code
  made from `/admin`; `recordAffiliateSale` (Stripe webhook,
  `checkout.session.completed`) records the advertiser's cut of what the
  checkout paid before tax in `AffiliateSale`. Payouts are by hand; `/admin`
  marks them paid.
  An advertiser's link, `/?ref=CODE` on any page, keeps the code in an
  HttpOnly cookie for 60 days (middleware.ts, rules in `src/lib/referral.ts`,
  tests `referral.test.ts`); that visitor's Pro checkout then has the discount
  applied (`referralFor` in the checkout params) instead of the box to type a
  code, and pricing and the account page say so (`ReferralNote`). `/admin`
  shows each advertiser's link.
- **Educator is not on sale yet**: `EDUCATOR_ON_SALE` in `src/lib/plan.ts` is
  false, so pricing, the account page, the home page and the guides say
  "coming soon"; checkout (auth.ts hook), quotes and seat packs refuse it on
  the server. Access codes still grant it (beta testers). Flip it to open sales.
- Plans: the rules are in `src/lib/plan.ts` (tests: `billing.test.ts`), the
  database side in `src/lib/server/plan.ts` - `planFor`, `hasPremium`,
  `hasEducatorPlan`. Gate by those, never by reading billing fields. A student
  of a paying educator has Pro; `COMP_EMAILS` (comma-separated) gives Educator
  free. `accountType: "educator"` is set when the Educator plan is paid for and
  stays after it lapses, but seats drop to 0: no one new joins.
- Monthly exercises: 10 signed out (counted in localStorage - a soft nudge), 50
  on a free account (`GenerationUsage`, `/api/usage`, conditional increment),
  unlimited on Pro/Educator. Both practice pages ask `mayGenerate()`
  (`src/lib/usage.ts`) before generating and `countGeneration()` once the score
  is drawn, so an exercise that could not be written costs nothing; `GenerationLimit.svelte` says what is
  left. Pro also unlocks the Tools wheel and `/tuner`.

## Owner-only features (16 Nov 2026)

To try a feature on the real site before anyone else sees it, gate its UI with
`ownerSees("name")` from `src/lib/owner-flags.ts` (list the name in
`OWNER_FLAGS`). It is true for the `ADMIN_EMAILS` / `ADMIN_EMAIL` account
only: `/api/billing` returns `owner: isAdmin(user)`, read through the cached
`billingStatus()`, so it costs no extra request. `?everyone` on a page's
address turns it off, to see the page as everyone does. It only hides UI:
server work behind such a feature checks `isAdmin(user)` itself. Delete the
name and its checks when the feature ships.

## Student view: the owner sees the site as a student (29 Nov, 1 Dec 2026)

The owner can see every page as one of the students in their own classes
(the Demo classes). `src/lib/server/impersonate.ts`: a signed `sr_view_as`
cookie (HMAC with BETTER_AUTH_SECRET, 12 hours) names the student;
`currentUser()` in `src/lib/server/api.ts` returns that student only when the
real session (`realUser()`) is an admin, so every page and API route answers
as them, and `window.__srViewAs` makes `signedInUser()` agree on the client.
**Only students enrolled in the owner's own classes** (1 Dec: it first took
any student account; viewing as one acts as them, writes included, so a real
student of another teacher must never be reachable). Badge celebrations seen
while viewing are not marked seen.

Ways in: the navbar's **Student view** link (owner only, `ownerSees`), which
opens `/student-view` (`src/pages/student-view.ts`: the first student of the
first class with any, or `?student=<id>`); the eye beside a student on
/teach. While on, `ViewAsBanner.svelte` under the navbar switches student or
exits to /teach. `/api/admin/view-as` (GET list, POST set or clear) is 404 for
anyone else. Check: `scripts/check-student-view.ts` (its header has the dev
server line; it writes nothing).
