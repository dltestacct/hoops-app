# Hoops

A phone-first workout app for basketball athletes. Build your own workouts from a library of 680 exercises, run them set by set with a 3D demo of each movement, and log every lift.

**Open the app:** https://dltestacct.github.io/hoops-app/
On iPhone, open it in Safari, tap Share, then **Add to Home Screen**.

## What it does

- **Workout builder:** search 680 exercises, set sets, reps or seconds or yards, rest, notes and planned days. Join exercises into supersets. Add your own exercises with written cues.
- **Workout player:** one set at a time, with a 3D demo, last time's numbers, quick weight and rep steppers, and a rest timer. The screen stays on.
- **History:** every session, plus the heaviest set per lift over time.
- **Exercise detail:** rotate the 3D demo, show common mistakes on the body, see the muscles worked.
- **Your data stays on your phone** (IndexedDB). Settings has backup download and restore.
- **Works offline** after the first visit. Each 3D demo is saved the first time you open it.

The starting Workout A and Workout B are an editable example.

## Develop

```bash
npm install
npm run dev        # local server
npm test           # logic tests (vitest)
npm run build      # production build in dist/
```

Browser test at iPhone size (needs Python Playwright):

```bash
npx vite preview --port 4173 &
python3 tests/e2e.py http://127.0.0.1:4173/ shots
```

Every push to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## How it's built

- Vite + TypeScript, no UI framework. Screens are in `src/views/`, pure logic in `src/model.ts` (tested).
- 3D player: `src/player/`, copied from [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises) (three.js). It loads only on screens that show a demo.
- Motion files load from that repository at a pinned commit (`src/demo.ts`), so they never change under the app.
- `public/sw.js` is the offline service worker.

## Credits

3D exercises, body models and player: [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises), MIT License, copyright (c) 2026 Mustafa Cihat Aykaş (see `src/player/LICENSE-talktofit.txt`). The TalktoFit name and logo are not used. Movements are estimates rebuilt from video, not medical advice.
