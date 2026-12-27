import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LOCK_BEATS,
  LockDetector,
  Roles,
  TEMPO_MATCHED,
  barOffset,
  classify,
  driftMsPerMinute,
  effectiveBpm,
  judgeTempo,
  phaseErrorMs,
  setSpeed,
  tempoOffset,
} from "./beat.ts";

const deck = (sec: number, bpm = 126, rate = 1) => ({ sec, bpm, firstDownbeatSec: 0.2, rate });

test("effective BPM follows the speed", () => {
  assert.ok(Math.abs(effectiveBpm(126, 130 / 126) - 130) < 1e-12);
  assert.equal(effectiveBpm(130, 1), 130);
});

test("phase error: zero when the beats coincide, signed by who is ahead, in real milliseconds", () => {
  const beat = 60 / 126;
  assert.ok(Math.abs(phaseErrorMs(deck(0.2 + 10 * beat), deck(0.2 + 3 * beat))!) < 1e-9);
  // B is 12 ms further into its beat: its beat came first, it is ahead
  assert.ok(Math.abs(phaseErrorMs(deck(5), deck(5.012))! - 12) < 1e-6);
  assert.ok(Math.abs(phaseErrorMs(deck(5), deck(4.99))! + 10) < 1e-6);
  // a track at 130 pitched down to 126 and in phase
  const rate = 126 / 130;
  const b = { sec: 0.2 + 7 * (60 / 130), bpm: 130, firstDownbeatSec: 0.2, rate };
  assert.ok(Math.abs(phaseErrorMs(deck(0.2 + 2 * beat), b)!) < 1e-6);
  // wraps to the nearest beat: 3/4 of a beat ahead is 1/4 behind
  assert.ok(Math.abs(phaseErrorMs(deck(5), deck(5 + 0.75 * beat))! + 0.25 * beat * 1000) < 1e-6);
  assert.equal(phaseErrorMs(deck(5), deck(5, 126, 0)), null);
});

test("tight, acceptable, off", () => {
  assert.equal(classify(-9.9), "tight");
  assert.equal(classify(10), "tight");
  assert.equal(classify(24), "acceptable");
  assert.equal(classify(-26), "off");
});

test("locked after 32 tight beats with no hands; a hand or a loose beat starts again", () => {
  const lock = new LockDetector();
  let state = { count: 0, locked: false };
  for (let beat = 0; beat <= LOCK_BEATS; beat++) for (let f = 0; f < 4; f++) state = lock.update(beat, 3, false);
  assert.equal(state.locked, true);
  state = lock.update(LOCK_BEATS, 3, true);
  assert.equal(state.locked, false);
  for (let beat = LOCK_BEATS + 1; beat < LOCK_BEATS + 10; beat++) state = lock.update(beat, 3, false);
  assert.ok(state.count < LOCK_BEATS);
  state = lock.update(LOCK_BEATS + 10, 14, false);
  assert.equal(state.count, 0);
});

test("set speed: the motor's target over the record's own speed, whatever a hand does", () => {
  const deck = { power: true, running: true, speed: 33 as const, pitch: 0.02 };
  assert.ok(Math.abs(setSpeed(deck, 33) - 1.02) < 1e-12);
  // a 33 record at 45 plays 35% fast, as it sounds
  assert.ok(Math.abs(setSpeed({ ...deck, speed: 45, pitch: 0 }, 33) - 1.35) < 1e-12);
  assert.equal(setSpeed({ ...deck, running: false }, 33), 0);
  assert.equal(setSpeed({ ...deck, power: false }, 33), 0);
});

test("tempo: matched, slightly off or off, in the follower's direction; drift in ms a minute", () => {
  // 126 pitched to 130 against 130 at 0%: matched
  const a = effectiveBpm(130, 1);
  assert.equal(judgeTempo(tempoOffset(a, effectiveBpm(126, 130 / 126))), "matched");
  assert.equal(judgeTempo(tempoOffset(a, effectiveBpm(130, 1 + TEMPO_MATCHED * 0.9))), "matched");
  assert.equal(judgeTempo(0.002), "slightly-fast");
  assert.equal(judgeTempo(-0.002), "slightly-slow");
  assert.equal(judgeTempo(0.03), "fast");
  assert.equal(judgeTempo(-0.03), "slow");
  // the spec's figure: a 0.1% mismatch drifts about 60 ms a minute
  assert.ok(Math.abs(driftMsPerMinute(0.001) - 60) < 1e-9);
});

test("roles: the needle dropped last follows; holding a record doesn't swap them", () => {
  const roles = new Roles();
  assert.equal(roles.update([false, false]), 1);
  assert.equal(roles.update([true, false]), 1); // A on air
  assert.equal(roles.update([true, true]), 1); // B dropped in against it
  assert.equal(roles.update([true, true]), 1);
  assert.equal(roles.update([false, true]), 1); // A lifted: B carries on alone
  assert.equal(roles.update([true, true]), 0); // the next record goes on A, against B
  assert.equal(roles.update([true, true]), 0);
  // both dropped in the same frame: nothing to go by, it stays as it was
  const fresh = new Roles();
  assert.equal(fresh.update([true, true]), 1);
});

test("bar offset: downbeats together, a beat apart either way, or half a bar", () => {
  assert.equal(barOffset(16.02, 32.01), 0);
  assert.equal(barOffset(16, 33), 1);
  assert.equal(barOffset(16, 31), 1);
  assert.equal(barOffset(16, 34), 2);
  assert.equal(barOffset(3.9, 0.1), 0); // rounding across the bar line
});
