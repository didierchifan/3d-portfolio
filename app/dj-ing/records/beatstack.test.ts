import assert from "node:assert/strict";
import { test } from "node:test";
import { beatCount, beatTime, fitGrid, stackImage } from "./beatstack.ts";

const SR = 44100;

/** Kicks on the beat, hats off the beat, a breakdown with no kicks: a track's beatgrid problem in small. */
function track(bpm: number, first: number, seconds: number, { bass = 0, broken = false } = {}): Float32Array {
  const x = new Float32Array(Math.round(seconds * SR));
  const period = 60 / bpm;
  // a rolling bassline under everything: the low end never goes quiet between kicks
  for (let i = 0; i < x.length && bass > 0; i++) {
    const t = i / SR;
    const note = [41.2, 49, 55, 36.7][Math.floor(t / (period * 2)) % 4];
    x[i] += bass * Math.sin(2 * Math.PI * note * t) * (0.6 + 0.4 * Math.cos((2 * Math.PI * t) / (period / 2)));
  }
  for (let n = 0; first + n * period < seconds; n++) {
    const bar = Math.floor(n / 4);
    // electro: kicks on 1 and 3 only (the rest falls between beats, and here is left out)
    const breakdown = (bar >= 16 && bar < 24) || (broken && n % 2 === 1);
    const at = first + n * period;
    if (!breakdown) {
      const start = Math.round(at * SR);
      for (let i = 0; i < 0.25 * SR && start + i < x.length; i++) {
        const t = i / SR;
        const f = 50 + 120 * Math.exp(-t / 0.03);
        x[start + i] += 0.9 * Math.exp(-t / 0.12) * Math.sin(2 * Math.PI * f * t);
      }
    }
    const hat = Math.round((at + period / 2) * SR);
    for (let i = 0; i < 0.03 * SR && hat + i < x.length; i++) x[hat + i] += 0.3 * Math.exp(-i / SR / 0.008) * Math.sin(i * 2.7);
  }
  return x;
}

test("beat stack: beats and their windows", () => {
  const grid = { bpm: 120, firstDownbeatSec: 0.25 };
  assert.equal(beatTime(grid, 4), 2.25);
  assert.equal(beatCount(grid, 10), 20); // 0.25 … 9.75 s
  const { rows } = stackImage(track(120, 0.25, 10), SR, grid, 100);
  assert.equal(rows.length, 20);
  // the kick starts on the centre column; before it, only the tail of the previous hat (quiet) or nothing
  const row = rows[2];
  assert.ok(Math.max(...row.slice(0, 45)) < 0.5);
  assert.ok(Math.max(...row.slice(50, 60)) > 0.9);
});

test("beat stack: the fit corrects a wrong bpm and first downbeat", () => {
  const audio = track(127.5, 0.3137, 150);
  const fit = fitGrid(audio, SR, { bpm: 127.53, firstDownbeatSec: 0.32 });
  assert.ok(fit);
  assert.ok(Math.abs(fit.suggested.bpm - 127.5) < 0.002, `bpm ${fit.suggested.bpm}`);
  // the onset of a kick is a little after its first sample: well under a millisecond here
  assert.ok(Math.abs(fit.suggested.firstDownbeatSec - 0.3137) < 0.001, `first ${fit.suggested.firstDownbeatSec}`);
  assert.ok(fit.used < fit.total, "breakdown beats are left out");
  assert.ok(fit.rmsMs < 0.5, `rms ${fit.rmsMs}`);
});

test("beat stack: a bassline under the kicks doesn't fool it", () => {
  const audio = track(128, 0.4021, 150, { bass: 0.5 });
  const fit = fitGrid(audio, SR, { bpm: 128.04, firstDownbeatSec: 0.39 });
  assert.ok(fit);
  assert.ok(Math.abs(fit.suggested.bpm - 128) < 0.002, `bpm ${fit.suggested.bpm}`);
  assert.ok(Math.abs(fit.suggested.firstDownbeatSec - 0.4021) < 0.001, `first ${fit.suggested.firstDownbeatSec}`);
});

test("beat stack: broken beats, kicks on half the beats", () => {
  const audio = track(132, 0.25, 150, { bass: 0.3, broken: true });
  const fit = fitGrid(audio, SR, { bpm: 132, firstDownbeatSec: 0.25 });
  assert.ok(fit);
  assert.ok(Math.abs(fit.suggested.bpm - 132) < 0.002, `bpm ${fit.suggested.bpm}`);
  assert.ok(Math.abs(fit.offset) < 0.001, `offset ${fit.offset}`);
  assert.ok(fit.total - fit.used >= 8, `the breakdown's 8 downbeats are left out: used ${fit.used} of ${fit.total}`);
});

test("beat stack: a right grid stays put", () => {
  const audio = track(126, 0.2, 120);
  const fit = fitGrid(audio, SR, { bpm: 126, firstDownbeatSec: 0.2 });
  assert.ok(fit);
  // 0.0005 BPM is 1.4 ms over six minutes: below anything a click or the stack can show
  assert.ok(Math.abs(fit.suggested.bpm - 126) < 0.0005, `bpm ${fit.suggested.bpm}`);
  assert.ok(Math.abs(fit.offset) < 0.001);
});
