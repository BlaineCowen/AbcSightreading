---
name: verify
description: Run the app and see a change work before committing or calling it done. Runs the cheap checks (astro check, unit tests), starts the Astro dev server, and walks the practice pages with the repo's headless-Chrome scripts or Claude in Chrome. Use before every commit in abcSightreading, and whenever asked to confirm a change works.
---

# Verify abcSightreading

Run from the repo root. Report what you ran and what you saw, with a
"verified" list (evidence) and a "not verified" list (reason).

## 1. Cheap checks first (stop on failure)

```sh
bunx astro check   # expect "0 errors, 0 warnings" (hints are fine)
bun run test       # expect 0 fail (about 1915 pass, 5 skip). Never bare `bun test`
```

Then the gate for the area touched (CLAUDE.md, The gates and Watch for):
generation -> `bun run sweep`; rhythm -> `bun run check:rhythm`; ladder ->
`bun run scripts/check-ladder.ts`; NYSSMA -> `bun run check:nyssma`; piano,
ensemble, tracks, TMEA -> `bun run scripts/check-<area>.ts` (no server needed).
Routes, config or the Vercel adapter -> `bun run build`.

## 2. Start the app

```sh
lsof -nP -iTCP:4321 -sTCP:LISTEN    # Blaine often has his own server here: use it, don't kill it
bun run dev --port 4399 > <scratchpad>/abc-dev.log 2>&1 &   # only if you need your own (background it)
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4399/   # 200 once ready (~20 s)
```

`APP=http://localhost:4399` points the scripts below at your server
(default 4321). The dev server uses the **shared production database**
(`.env.local`): don't create accounts, classes or assignments unless the
task needs it. For a signed-in view, `/login` has a one-tap dev sign-in
(`DEV_SIGN_IN_EMAIL`), local or Tailscale only.

## 3. Walk the main flows

1. **Every practice page answers.** curl `/`, `/sightreading`,
   `/choral-sightreading`, `/piano-sightreading`, `/ensemble-sightreading`,
   `/tuner`: each 200.
2. **Unison: generate, tap a note, play from it.**
   `APP=... bun run scripts/check-start-point.ts` -> ends `all checks passed`
   (count-in "1, 2, Ready, Go", the music starting at the tapped note, Pause
   and Stop). `SHOTS=<dir>` saves screenshots: look at one; the score should be
   drawn with the orange start line.
3. **Choral: the same.** `APP=... PAGE=choral bun run scripts/check-start-point.ts`
   -> `all checks passed`.
4. **The page you changed, by eye.** Use Claude in Chrome on
   `http://localhost:<port>/<page>`: press New exercise, see the score
   redraw, no console errors, nothing pushes the page down after load. If the
   change touches what a signed-in student sees, check that view too (see
   Watch for). Most areas have their own end-to-end `scripts/check-*.ts`
   (listed in the area's `docs/claude/*.md`); run the one for your area.

Not on the shared database, ever: `check-live.ts`, `check-games.ts`,
`check-dead-connections.ts` (they need a local Postgres; see their headers).

## 4. Shut down what you started

```sh
pkill -f "port 4399"   # stops both `bun run dev` and its astro child
lsof -nP -iTCP:4399 -sTCP:LISTEN || echo free
```

Leave port 4321 alone if it was running before you started.
