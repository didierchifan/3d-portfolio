# DJ booth (/dj-ing)

Two Technics SL-1200MK7s and an Ecler WARM4 rotary mixer, played in the browser. Beatmatching is real:
nothing is synced, snapped or faked. The owner is a DJ who owns a WARM4 and will notice wrong behaviour.

This file is for picking the work up again: where things stand, how to run and check them, and what is
still open.

## Status (2026-12-27)

- All 7 phases of the original spec are built. Phases 1–6 were reviewed by the owner one at a time. **Phase 7
  (portfolio integration, mobile, performance, polish) is built and checked but the owner hasn't seen it
  yet**: the session ended before the phase 7 report went out. Start by sending that report (see "Phase 7
  report" below), then wait for feedback.
- Branch `feat/dj-booth`, based on `portfolio-update` (master lacks /dj-ing, the time axis and the labs).
  It lives in the worktree `.claude/worktrees/dj-booth`. Not pushed, not merged.
- The rule from the spec still holds: after every phase run type-check, lint, tests and the production
  build, say what to try and what to listen for, then **stop for feedback**. Never claim something works
  without running it.

## Where things are

| Path | What |
|---|---|
| `app/dj-ing/page.js` → `BoothLoader.jsx` → `DjIng.tsx` | The production page. `BoothLoader` lazy-loads the booth (`dynamic`, no SSR), so other pages never download it. |
| `app/dj-ing/ui/DjBooth.tsx` | The whole booth: engine lifecycle, scene, HUD, intro, display. Shared by production and the lab. |
| `app/dj-ing/engine/` | Pure TypeScript audio. The deck and mixer AudioWorklets (`*.worklet.ts`), platter physics, beat maths, the mixer graph. `physics.json` and `mixer.json` are the tunable constants. |
| `app/dj-ing/input/` | Gestures and state machines: platter, fader, knob, arm, deck controller, record changer. |
| `app/dj-ing/scene/` | The R3F scene. `mk7.ts` and `warm4.ts` hold every control position in mm, measured from the owner's photos and the WARM4 manual. `brand.ts` has the finish and the empty brand-plate slots. |
| `app/dj-ing/records/manifest.json` | The records (typed in `manifest.ts`). |
| `public/dj/records/` | The 4 original placeholder tracks (.m4a) and their waveform peaks (.peaks.bin). |
| `public/dj/worklets/` | Built worklets. Gitignored; `npm run dj:worklets` makes them, and runs on predev and prebuild. |
| `app/lab/dj` | Dev-only labs (404 in production). `/lab/dj` is the plain-HTML bench (phases 1–2), `/lab/dj/booth` is the 3D booth with the physics panel (it wraps `DjBooth`), `/lab/dj/grid` checks a record's beatgrid. |
| `scripts/dj/` | Track generator, record preparation, worklet build and the two end-to-end tests. |

Two shared files outside this folder carry one-line edits: `app/components/time-travel/stations.js`
(`/dj-ing` waits for the booth's `ready: "signal"`) and `app/components/home/Axis.jsx` (the /dj-ing text).
`app/components/soon/Soon.jsx` is no longer used by /dj-ing but was left in place.

## Running it

```sh
export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH"   # node isn't on PATH in Claude's shell
cd .claude/worktrees/dj-booth
npm install                         # after the macOS upgrade, if node_modules looks broken
npm run dev -- -p 3005              # the owner's own server runs on :3000: use another port
```

Then open http://localhost:3005/dj-ing, or reach it through the time axis (2024, "Started DJ-ing").

After a macOS upgrade, if git fails with `xcrun: error: invalid active developer path`, run
`xcode-select --install`. If Playwright can't find its browser, run `npx playwright install chromium`.

## Checking it (the gate)

```sh
npx tsc --noEmit -p .
npx eslint --no-eslintrc -c .eslintrc.json --ext .js,.jsx,.ts,.tsx app/lab/dj app/dj-ing scripts/dj
npm test                                                   # 93 unit tests
DJ_URL=http://localhost:3005/dj-ing npm run test:e2e        # "Professional shows no BPM, phase or waveform"
DJ_BASE=http://localhost:3005 npm run test:e2e:portfolio    # lazy loading, 10 open/close rounds, rest of the site
npm run build
```

- `next lint` fails in the worktree (a plugin conflict with the parent repo's .eslintrc). Use the eslint
  line above.
- **Stop the dev server before `npm run build`**: they share the worktree's `.next`.
- Run `test:e2e:portfolio` against production too, for its strict DOM-count check:
  `npx next start -p 3006`, then `DJ_BASE=http://localhost:3006 …`. `DJ_ROUNDS=20` runs more rounds.

## Changing records

The owner will supply the final tracks. **Never download or use commercial music.**

```sh
npm run dj:record -- <master.wav|aiff|flac> <id>   # writes public/dj/records/<id>.m4a and .peaks.bin (uses macOS afconvert)
```

Then add the record to `records/manifest.json` (exact `bpm` at 0%, `firstDownbeatSec`, `rpm`,
`labelColor`, `credit`) and check the beatgrid by ear at `/lab/dj/grid`: a wrong grid makes mode 3 lie.
`npm run dj:tracks` regenerates the placeholders. The lossless masters go in `scripts/dj/masters/`
(gitignored).

## Phase 7 report (not yet sent to the owner)

All measured on 2026-12-26 and 27.

**What was done**
- /dj-ing is the real booth, entered by the time axis. Visitors who never open it download none of its
  code, worklets or records (tested). Its code arrives with /dj-ing, the worklets and records only on Start.
- Leaving the booth: the sound fades out over 0.45 s when the trip starts (no click). The engine retires
  its worklets and closes the AudioContext; the scene and textures are disposed.
- Lifecycle: audio starts only from Start. The context is suspended when the tab is hidden. If iOS or the
  browser suspends it, a "Sound paused · tap to resume" pill appears. Leaving mid-Start leaves nothing behind.
- Phone on its side: one 36 px top bar (camera presets with short labels, everything else in a "More"
  menu), a compact display, and a two-column intro so Start is in sight. Upright phones keep the rotate
  hint (from phase 3). The intro fits between the crumbs and the axis at 1440×900, 1280×720, 1024×600,
  932×430, 844×390, 780×360, 740×360, 667×375 and 390×844.
- Performance: DPR capped at 2 (1.5 on touch). On touch the shadow map is 1024 px and is redrawn every 3rd
  frame, and `PerformanceMonitor` drops DPR to 1 if frames suffer.
- The overlay uses the site's tokens. The page has the eras' "Home / DJ-ing" crumbs.

**Results**
- tsc and eslint clean, 93/93 unit tests, Professional e2e 16/16, production build OK (/dj-ing first load
  90.1 kB, of which 88.8 kB is shared by every page).
- `test:e2e:portfolio` on production, 20 rounds, all passed. Every AudioContext closed, 19 of 20 garbage
  collected (the newest still pending). 0 WebGL contexts alive. DOM nodes 1334 → 1334, listeners 414 → 414.
  Heap 13.0 MB at round 2, 14.6 at round 10, 15.0 at round 20 (levels off). Slowest trip 2.7 s.
  The room still draws afterwards and no page errors were logged.
- Headless performance on the Mac's GPU: laptop 1440×900@2x averages 8.2 ms a frame (about 120 fps), p95
  9.0 ms, 283 draw calls, 112k triangles. A phone-sized view at 3x with the CPU slowed 6× averages 8.9 ms,
  p95 16.1 ms, nothing over 34 ms. The audio clock kept pace with the wall clock (≈1.000) in every run.
  **No real phone was measured.**
- One unexplained stall: in one 20-round run (not instrumented), a trip to /dj-ing didn't finish within
  15 s at round 4, while the machine was under heavy load (load average 11). It didn't happen again in the
  next full 20 rounds with every trip step timed. The time-travel code caps the wait for the booth's ready
  signal at 6 s, so the booth alone can't hold a trip. Watch for it.

**What to try**
- From the homepage, take the axis to 2024 and back several times; the rest of the site should behave as before.
- Desktop: Start, play, then leave by the axis or the Home crumb while music plays.
- A phone on its side: the top bar, the More menu (it closes on a tap outside), the display, camera
  switching. Then turn it upright and back.
- Keyboard only: Tab into a deck's controls, Enter on Start/stop and the cue lever, PageUp/PageDown on the arm.
- Switch tabs, or take a call on an iPhone, while music plays, then come back.

**What to listen for**
- Leaving: a short fade, not a click or a cut. Nothing from the booth once you're on another era.
- Coming back from another tab or a call: either the sound is back, or the "tap to resume" pill is showing.
  It must never come back silently stuck.
- On the phone: no dropouts or crackle while scratching, nudging and turning knobs at the same time.

**Calls made without the owner (ask about them)**
- The 3D scene runs under the time axis instead of stopping above it, so there's no seam.
- On short screens everything but the cameras folds into "More". On phones the display hides the "BPM" word.
- No geometry merge: knob caps are instanced, but each turntable is ~90 meshes (283 draw calls overall).
  Merging would mean reworking the named-node interface meant for Blender swaps.
- Audio is suspended while the tab is hidden.
- The intro footnote "You can change it at any time" is hidden on screens under 460 px tall.

**Still open from earlier phases**
- A held record runs the platter ~1% slow (a P-only servo). Should a quartz lock hold speed exactly?
- A deck on LINE or MIC is silent; a real turntable on a line input would be faint and thin.
- Engaged mixer buttons glow orange; the manual doesn't say if the WARM4's light up.
- The finish defaults to black (as in the owner's photo); the spec said silver (`scene/brand.ts` LOOK.finish).
- The WARM4 faceplate screws are modelled as in the photo, although the spec said "no visible screws".
- Brand plates, slipmat and headshell art are empty slots in `scene/brand.ts`, waiting for the owner's files.

## Lessons (things that cost time)

- **Retire worklets before closing an AudioContext.** In Chrome, an AudioWorkletNode whose `process()`
  keeps returning true counts as "pending activity" and keeps its context from ever being collected, even
  once it is closed. `Engine.close()` sends each worklet RETIRE, waits for RETIRED (`engine/retire.ts`;
  `process()` then returns false), and only then closes the context.
- A listener a test adds to an AudioContext also keeps it alive. The portfolio test counts contexts with a
  Proxy around the constructor instead.
- `next dev` adds stylesheet `<link>`s (with load and error listeners) on every visit, so DOM and listener
  counts only mean something against `next start`.
- Under local `next start`, `/_vercel/insights` and `/_vercel/speed-insights` return 404. They come from
  the site's root layout, not the booth, and exist only once deployed on Vercel.
- The time axis links are zero-size, so Playwright treats them as hidden. Click them with
  `el.click()` inside `evaluate`.
- A Playwright init script runs before `<html>` exists: observe `document`, not `document.documentElement`.
- macOS's filesystem is case-insensitive: `crate.ts` would clash with `Crate.tsx` (hence `crate-layout.ts`).
- Other Claude sessions edit the shared time-axis files: announce changes to them before touching them.
