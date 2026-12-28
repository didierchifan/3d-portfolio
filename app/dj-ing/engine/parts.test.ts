// The small parts: interpolation, decoder alignment, the peaks file, the snapshot clock, the config.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findOffset } from "./align.ts";
import { SnapshotTrack } from "./clock.ts";
import { RANGES, normalizePhysics } from "./config.ts";
import { hermite, readStereo } from "./hermite.ts";
import { decodePeaks, encodePeaks } from "./peaks.ts";

test("Hermite passes through the samples and reads the same backwards", () => {
  const x = [0.1, -0.4, 0.9, 0.3, -0.7];
  assert.equal(hermite(x[0], x[1], x[2], x[3], 0), x[1]);
  assert.ok(Math.abs(hermite(x[0], x[1], x[2], x[3], 1) - x[2]) < 1e-15);
  const forward = hermite(x[0], x[1], x[2], x[3], 0.3);
  const backward = hermite(x[3], x[2], x[1], x[0], 0.7);
  assert.ok(Math.abs(forward - backward) < 1e-15);
});

test("readStereo is silent outside the music and exact on the samples", () => {
  const pcm = new Int16Array([1000, -1000, 2000, -2000, 3000, -3000, 4000, -4000, 5000, -5000]);
  const out = new Float64Array(2);
  readStereo(pcm, 5, 2, out);
  assert.equal(out[0], 3000 / 32768);
  assert.equal(out[1], -3000 / 32768);
  readStereo(pcm, 5, -10, out);
  assert.deepEqual([...out], [0, 0]);
  readStereo(pcm, 5, 9, out);
  assert.deepEqual([...out], [0, 0]);
});

test("the decoder offset is found to the sample, early or late", () => {
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const master = new Float64Array(20000);
  for (let i = 0; i < master.length; i++) master[i] = i > 5000 ? random() * 9000 * Math.exp(-(i - 5000) / 3000) : random() * 30;
  const start = 4800;
  const fingerprint = master.slice(start, start + 2048);
  for (const offset of [0, 2112, -37, 1024, 5]) {
    const decoded = new Float64Array(master.length + 3000);
    for (let i = 0; i < master.length; i++) if (i + offset >= 0) decoded[i + offset] = master[i] + random() * 20;
    assert.equal(findOffset(decoded, fingerprint, start, 4000), offset);
  }
});

test("peaks survive the file round trip", () => {
  const bands: [Uint8Array, Uint8Array, Uint8Array] = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6]), new Uint8Array([7, 8, 9])];
  const data = { sampleRate: 44100, frames: 882, windowFrames: 294, columns: 3, bands, fingerprint: { start: 12, samples: new Int16Array([-5, 7, 32767]) } };
  const back = decodePeaks(encodePeaks(data));
  assert.deepEqual({ ...back, bands: back.bands.map((b) => [...b]) }, { ...data, bands: bands.map((b) => [...b]) });
});

test("the screen's clock interpolates between snapshots and extrapolates past the newest", () => {
  const track = new SnapshotTrack();
  const snap = (time: number, t: number) => ({ time, t, rate: 1, wp: 3, wr: 3, thetaP: time * 3, thetaR: time * 3, needle: true, power: true, running: true, frames: 1e6 });
  for (let i = 0; i < 100; i++) track.push(snap(i * 0.006, i * 0.006 * 44100));
  const mid = track.at(0.5, 44100)!;
  assert.ok(Math.abs(mid.t - 0.5 * 44100) < 1e-6);
  const ahead = track.at(0.6, 44100)!;
  assert.ok(Math.abs(ahead.t - 0.6 * 44100) < 1e-6);
  assert.ok(Math.abs(ahead.thetaR - 1.8) < 1e-9);
});

test("physics.json is complete and in range", async () => {
  const { readFileSync } = await import("node:fs");
  const raw = JSON.parse(readFileSync(new URL("./physics.json", import.meta.url), "utf8"));
  assert.deepEqual(normalizePhysics(raw), raw);
  for (const group of Object.keys(RANGES) as (keyof typeof RANGES)[])
    assert.deepEqual(Object.keys(raw[group]).sort(), Object.keys(RANGES[group]).sort());
});
