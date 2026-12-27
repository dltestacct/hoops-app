# Hoops: project guide for Claude Code

A phone-first web app (PWA) for basketball strength training, used on an iPhone from the home screen. One user today; built so other hoopers can use it later.

## Commands

- `npm run dev`: local server
- `npm test`: logic tests (vitest, `tests/model.test.ts`). Must pass before every commit.
- `npm run build`: type-check and build to `dist/`
- Browser test at iPhone size: `npx vite preview --port 4173 &` then `python3 tests/e2e.py http://127.0.0.1:4173/ shots`. Run it after any UI change and look at the screenshots in `shots/`.

Pushing to `main` runs the tests and deploys to https://dltestacct.github.io/hoops-app/ (`.github/workflows/deploy.yml`).

## Structure

- `src/model.ts`: types and pure functions (set order with supersets, history, backup parsing). No DOM, no storage. New logic goes here, test first.
- `src/store.ts`: IndexedDB. All user data stays on the phone.
- `src/views/`: one file per screen. `src/ui.ts` has the DOM helpers (`h`, `fill`, `sheet`, `toast`).
- `src/demo.ts` + `src/player/`: the 3D demo, lazy-loaded. `src/player/` is copied from talktofit-3d-exercises (MIT); keep its licence file and the credits in Settings and the README.
- `src/data/catalog.json`: the 680-exercise library (id, name, muscles, mistakes).
- `src/seed.ts`: the starting Workout A and B.
- `public/sw.js`: offline service worker. Bump the cache names when its logic changes.

## Rules

- No UI framework and no new runtime dependency without asking. Vanilla TypeScript and CSS variables in `src/style.css`.
- Text goes in through `textContent` (the `h` helper), never `innerHTML`.
- Phone first: tap targets at least 44px, works at 390px wide, respects safe areas, usable one-handed in a gym.
- Motion files load from the talktofit repo at the pinned commit in `src/demo.ts`. Don't change the commit without testing every demo screen.
- Never use the TalktoFit name or logo in the app.
- Data changes must stay readable by older backups (`parseBackup`); add a version bump and a migration if the shape changes.

## Owner's priorities

Basketball athleticism first, then strength, durability, physique. Three lift days plus one game and about three pickup sessions a week, so jump volume in the gym stays low.

## Roadmap

Phase 1 is done (builder, player, logging, demos, history, backup, offline). Next: multi-week programs with progression, exercise swap by muscle, weekly jump-count tracker, personal records, a countdown for timed holds.
