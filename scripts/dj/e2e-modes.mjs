/**
 * Acceptance test: "Professional mode renders no BPM, phase or waveform information anywhere in the DOM
 * or scene."
 *
 * It needs a running dev server (it reads the scene through window.__booth, which only development
 * exposes) and Playwright's Chromium:
 *
 *   DJ_URL=http://localhost:3000/dj-ing npm run test:e2e
 *
 * DJ_URL=…/lab/dj/booth runs it on the lab, where the physics panel is skipped (data-dj-lab).
 *
 * A first visit chooses "1. Professional" on the intro and starts the audio; both records then play, one
 * pitched off, so any readout would have something to say. It scans every text node and attribute of the
 * page (hidden ones included: what a screen reader reads counts) and every named object of the 3D scene.
 * Then it switches to "3. You're not a DJ" and expects the same scan to find all of it, which proves the
 * scan can see it, and back to Professional, where it must all be gone again.
 */

import { chromium } from "playwright";

const url = process.env.DJ_URL ?? "http://localhost:3000/dj-ing";
const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.getByLabel("1. Professional").check();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForFunction(() => window.__booth?.engine?.decks.every((d) => d.current), null, { timeout: 30000 });
  await page.evaluate(() => {
    const [a, b] = window.__booth.controllers;
    const views = window.__booth.frame.current.views;
    for (const [c, v, r] of [[a, views[0], 140], [b, views[1], 138]]) {
      c.toggleRun(performance.now());
      c.grabArm(v);
      c.moveArm(r);
      c.releaseArm();
    }
    b.stepPitch(40);
  });
  await page.waitForTimeout(2500);
  // the help panel too
  await page.keyboard.press("?");
  await page.waitForTimeout(200);

  const scan = () =>
    page.evaluate(() => {
      const skip = (el) => !el || el.closest("[data-dj-lab], script, style, noscript, template");
      const parts = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!skip(n.parentElement)) parts.push(n.textContent);
      for (const el of document.body.querySelectorAll("*")) {
        if (skip(el)) continue;
        for (const a of el.attributes) if (a.name !== "class" && a.name !== "style") parts.push(a.value);
      }
      const all = parts.join("\n");
      const find = (re) => all.match(re)?.[0] ?? null;
      const names = [];
      window.__booth.three().scene.traverse((o) => o.name && names.push(o.name));
      return {
        bpm: find(/\bbpm\b/i),
        // the hints' own phrases ("is behind", "a touch ahead", "is slightly fast"): plain words like
        // "behind the mixer" in the help are not phase information
        phase: find(/\bphase\b|\b(?:is|touch) (?:behind|ahead)\b|\bis (?:slightly )?(?:fast|slow)\b|\blocked\b|\bmatched\b|\btight\b/i),
        ms: find(/[+−±-]?\d+(\.\d+)?\s?ms\b/),
        pitch: find(/[+−±]\d+\.\d{2}\s?%/),
        canvases: document.querySelectorAll("canvas").length,
        waveNodes: document.querySelectorAll("[class*='wave' i], [class*='dj-display' i]").length,
        sceneNames: names.filter((n) => /wave|bpm|phase|tempo|beat|align/i.test(n)),
        pitchSlider: document.querySelector('[role="slider"][aria-label="Deck B pitch"]')?.getAttribute("aria-valuetext"),
      };
    });

  const none = async (label) => {
    const s = await scan();
    check(`${label}: no BPM anywhere`, s.bpm === null, s.bpm ?? "");
    check(`${label}: no phase or alignment words`, s.phase === null, s.phase ?? "");
    check(`${label}: no phase in ms`, s.ms === null, s.ms ?? "");
    check(`${label}: no pitch in %`, s.pitch === null, s.pitch ?? "");
    check(`${label}: no waveform (only the booth's own canvas, no display)`, s.canvases === 1 && s.waveNodes === 0, `${s.canvases} canvas, ${s.waveNodes} display nodes`);
    check(`${label}: nothing of the kind in the 3D scene`, s.sceneNames.length === 0, s.sceneNames.join(", "));
    check(`${label}: the pitch fader reads as its printed scale`, /on the scale/.test(s.pitchSlider ?? ""), s.pitchSlider ?? "");
  };

  await none("Professional");

  await page.getByRole("button", { name: "3. You're not a DJ" }).click();
  await page.keyboard.press("Escape"); // the first visit's walkthrough
  await page.waitForTimeout(1500);
  const all = await scan();
  check(
    "control, \"3. You're not a DJ\": the same scan finds BPM, phase, ms, pitch and the waveform canvas",
    all.bpm !== null && all.phase !== null && all.ms !== null && all.pitch !== null && all.canvases === 2,
    JSON.stringify({ bpm: all.bpm, phase: all.phase, ms: all.ms, pitch: all.pitch, canvases: all.canvases })
  );

  await page.getByRole("button", { name: "1. Professional" }).click();
  await page.waitForTimeout(800);
  await none("Back to Professional");
  check("no page errors", errors.length === 0, errors.join(" | "));
} finally {
  await browser.close();
}

console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
