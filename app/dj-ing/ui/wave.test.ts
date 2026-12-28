import assert from "node:assert/strict";
import { test } from "node:test";
import { beatsIn, peakOver, secAt, xAt } from "./wave.ts";

test("the lens: track time and screen x are each other's inverse, and the playhead shows now", () => {
  const lens = { center: 500, pxPerSecond: 250, speed: 1.04, now: 61.3 };
  assert.equal(xAt(lens, 61.3), 500);
  for (const x of [0, 123.4, 500, 999]) assert.ok(Math.abs(xAt(lens, secAt(lens, x)) - x) < 1e-9);
  // faster: more track in the same width
  assert.ok(secAt({ ...lens, speed: 2 }, 1000) - 61.3 > secAt(lens, 1000) - 61.3);
});

test("matched tempos draw equally spaced beats, whatever the records' own BPM", () => {
  const spacing = (bpm: number, speed: number) => {
    const lens = { center: 500, pxPerSecond: 250, speed, now: 30 };
    const beats = beatsIn({ bpm, firstDownbeatSec: 0.2 }, secAt(lens, 0), secAt(lens, 1000));
    return xAt(lens, beats[2].sec) - xAt(lens, beats[1].sec);
  };
  // 130 at 0% against 126 pitched up to 130
  assert.ok(Math.abs(spacing(130, 1) - spacing(126, 130 / 126)) < 1e-9);
  // and a 0.5% mismatch shows as different spacing
  assert.ok(Math.abs(spacing(130, 1) - spacing(130, 1.005)) > 0.5);
});

test("beats in view: every beat, a downbeat every fourth from the first downbeat, before it too", () => {
  const grid = { bpm: 120, firstDownbeatSec: 1 };
  const beats = beatsIn(grid, -0.01, 4.01);
  assert.deepEqual(
    beats.map((b) => [Number(b.sec.toFixed(6)), b.downbeat]),
    [
      [0, false],
      [0.5, false],
      [1, true],
      [1.5, false],
      [2, false],
      [2.5, false],
      [3, true],
      [3.5, false],
      [4, false],
    ]
  );
});

test("peak over a span of columns: the loudest, clamped to the track, either way round", () => {
  const band = Uint8Array.from([0, 10, 200, 30, 0, 90]);
  assert.equal(peakOver(band, 1.2, 3.9), 200);
  assert.equal(peakOver(band, 3.9, 1.2), 200);
  assert.equal(peakOver(band, 4, 4.5), 0);
  assert.equal(peakOver(band, -5, 0.5), 0);
  assert.equal(peakOver(band, 5.5, 40), 90);
  assert.equal(peakOver(band, 40, 50), 0);
});
