import assert from "node:assert/strict";
import test from "node:test";
import { omegaOf } from "../engine/types.ts";
import { STROBE_ROWS, StrobePhases, apparentVelocity, stillPitch, strobeHz } from "./strobe.ts";

const TAU = 2 * Math.PI;
const ZERO = STROBE_ROWS.findIndex((row) => row.label === "0");

test("strobe: each row reads still near the pitch printed beside it", () => {
  for (const row of STROBE_ROWS) {
    const printed = Number(row.label.replace("−", "-")) / 100;
    const actual = stillPitch(row.dots, 33);
    assert.ok(Math.abs(actual - printed) < 0.002, `${row.label}: still at ${(actual * 100).toFixed(2)}%`);
  }
  // the same rows read the same at 45 and 78, the flash keeping step with the speed
  assert.ok(Math.abs(stillPitch(STROBE_ROWS[ZERO].dots, 45)) < 1e-12);
  assert.ok(Math.abs(stillPitch(STROBE_ROWS[ZERO].dots, 78)) < 1e-12);
});

test("strobe: the 0 row stands still on speed and when stopped; 0.1% fast creeps a dot forwards in 8.3 s", () => {
  const dots = STROBE_ROWS[ZERO].dots;
  const w = omegaOf(33);
  assert.ok(Math.abs(apparentVelocity(w, dots, strobeHz(33))) < 1e-9);
  assert.equal(apparentVelocity(0, dots, strobeHz(33)), 0);
  const fast = apparentVelocity(w * 1.001, dots, strobeHz(33));
  assert.ok(Math.abs(fast - w * 0.001) < 1e-9, "drift is the speed error itself");
  const secondsPerDot = TAU / dots / fast;
  assert.ok(Math.abs(secondsPerDot - 8.33) < 0.01, `${secondsPerDot.toFixed(2)} s per dot`);
  assert.ok(apparentVelocity(w * 0.999, dots, strobeHz(33)) < 0, "slow drifts backwards");
});

test("strobe: what the dots show doesn't depend on the frame rate", () => {
  const w = omegaOf(33) * 1.0007;
  const run = (fps: number, seconds: number) => {
    const s = new StrobePhases();
    let theta = 0;
    s.update(theta, 0, 33);
    for (let i = 0; i < fps * seconds; i++) {
      theta += w / fps;
      s.update(theta, 1 / fps, 33);
    }
    return s.phase[ZERO];
  };
  const at60 = run(60, 3);
  const at30 = run(30, 3);
  const at144 = run(144, 3);
  assert.ok(Math.abs(at60 - at30) < 1e-6 && Math.abs(at60 - at144) < 1e-6, `${at60} ${at30} ${at144}`);
  assert.ok(Math.abs(at60 - omegaOf(33) * 0.0007 * 3) < 1e-6, "3 s of 0.07% fast");
});
