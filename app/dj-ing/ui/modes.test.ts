import assert from "node:assert/strict";
import { test } from "node:test";
import { MODES, MODE_INFO, MODE_LABEL, sleeveBpm } from "./modes.ts";

test("modes: the brief's exact labels, in order", () => {
  assert.deepEqual(
    MODES.map((m) => MODE_LABEL[m]),
    ["1. Professional", "2. Wanna be DJ", "3. You're not a DJ"]
  );
});

test("modes: what each may show, row by row as the brief's table", () => {
  // BPM: never / live, 1 decimal / live, 2 decimals
  assert.deepEqual(MODES.map((m) => MODE_INFO[m].bpmDecimals), [null, 1, 2]);
  // pitch % readout: never / no / yes
  assert.deepEqual(MODES.map((m) => MODE_INFO[m].pitchReadout), [false, false, true]);
  // waveforms and alignment feedback: only "You're not a DJ"
  assert.deepEqual(MODES.map((m) => MODE_INFO[m].waveforms), [false, false, true]);
  assert.deepEqual(MODES.map((m) => MODE_INFO[m].alignment), [false, false, true]);
  // Professional: no BPM on sleeves, no readings beyond the hardware, no walkthrough
  assert.deepEqual(MODE_INFO.pro, {
    bpmDecimals: null,
    pitchReadout: false,
    waveforms: false,
    alignment: false,
    sleeveBpm: false,
    knobValues: false,
    intro: false,
  });
  // the walkthrough is for modes 2 and 3 only
  assert.deepEqual(MODES.map((m) => MODE_INFO[m].intro), [false, true, true]);
});

test("a sleeve prints the exact BPM without trailing zeros", () => {
  assert.equal(sleeveBpm(126), "126 BPM");
  assert.equal(sleeveBpm(127.5), "127.5 BPM");
  assert.equal(sleeveBpm(128.125), "128.13 BPM");
});
