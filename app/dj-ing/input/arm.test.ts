import assert from "node:assert/strict";
import test from "node:test";
import { normalizePhysics } from "../engine/config.ts";
import { DISC } from "../engine/groove.ts";
import type { DeckCommand } from "../engine/types.ts";
import { ARM, REST_ALPHA, alphaAt, radiusAt } from "./arm.ts";
import { DeckController, type HeardDeck } from "./deck-controller.ts";

test("arm: radius and angle are each other's inverse, and the arm swings in as the record plays", () => {
  for (let r = ARM.innerRadius; r <= ARM.restRadius; r += 0.5) {
    assert.ok(Math.abs(radiusAt(alphaAt(r)) - r) < 1e-9, `round trip at ${r} mm`);
  }
  assert.ok(alphaAt(DISC.leadIn) > alphaAt(DISC.musicStart));
  assert.ok(alphaAt(DISC.musicStart) > alphaAt(DISC.locked));
  // lead-in to locked groove is about 25° of swing; the rest is further out than the edge of the record
  const swing = ((alphaAt(DISC.leadIn) - alphaAt(DISC.locked)) * 180) / Math.PI;
  assert.ok(swing > 22 && swing < 28, `swing ${swing.toFixed(1)}°`);
  assert.ok(REST_ALPHA > alphaAt(DISC.edge));
});

type Sent = DeckCommand[];

function rig(hasRecord = true) {
  const sent: Sent = [];
  const deck = { send: (c: DeckCommand) => sent.push(c), current: hasRecord ? {} : null };
  const control = new DeckController(deck, normalizePhysics({}));
  let now = 0;
  const run = (seconds: number, heard: HeardDeck = null) => {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i++) {
      now += 1000 / 60;
      control.tick(1 / 60, now, heard);
    }
  };
  const needles = () => sent.filter((c) => c.type === "needle");
  return { control, sent, run, needles, now: () => now };
}

test("cue lever: lowered over the record, the needle lands after about a second, where the arm was", () => {
  const { control, run, needles } = rig();
  control.toggleCue(null); // up
  control.grabArm(null);
  control.moveArm(120);
  control.releaseArm();
  run(0.5);
  assert.equal(needles().length, 0, "a lifted arm stays up");
  control.toggleCue(null); // down
  run(0.6);
  assert.equal(needles().length, 0, "still descending at 0.6 s");
  run(1.0);
  assert.deepEqual(needles(), [{ type: "needle", down: true, radius: 120, force: 0.3 }], "the lever sets it down softly");
  assert.equal(control.lift, 0);
});

test("hand drop: let go over the record with the lever down and the needle lands within a quarter second", () => {
  const { control, run, needles } = rig();
  control.grabArm(null);
  control.moveArm(140);
  run(0.2);
  control.releaseArm();
  run(0.25);
  assert.deepEqual(needles(), [{ type: "needle", down: true, radius: 140, force: 1 }], "a hand drops it harder");
});

test("arm: let go off the record and it swings back to its rest without touching anything", () => {
  const { control, run, needles } = rig();
  control.grabArm(null);
  control.moveArm(175);
  control.releaseArm();
  run(1.5);
  assert.equal(needles().length, 0);
  assert.equal(control.armRadius, ARM.restRadius);
  assert.ok(control.resting);
});

test("cue lever up while playing lifts the needle at once and leaves the arm where the groove was", () => {
  const { control, run, needles } = rig();
  control.grabArm(null);
  control.moveArm(140);
  control.releaseArm();
  run(0.3);
  const playing: HeardDeck = { needle: true, radius: 131.25, running: true };
  run(0.1, playing);
  assert.equal(control.armRadius, 131.25, "the record carries the arm");
  control.toggleCue(playing);
  assert.deepEqual(needles().at(-1), { type: "needle", down: false });
  assert.equal(control.armRadius, 131.25);
  run(0.5);
  assert.ok(control.lift > 0.9);
});

test("no record: a lowered arm never sends a needle", () => {
  const { control, run, needles } = rig(false);
  control.grabArm(null);
  control.moveArm(120);
  control.releaseArm();
  run(1);
  assert.equal(needles().length, 0);
});

test("controls: 33 and 45 together give 78, reset is exactly 0, a pitch step is 0.02%", () => {
  const { control, sent } = rig();
  control.pressSpeed(33, true);
  control.pressSpeed(45, true);
  assert.equal(control.switches.speed, 78);
  control.pressSpeed(33, false);
  control.pressSpeed(45, false);
  control.pressSpeed(45, true);
  assert.equal(control.switches.speed, 45);

  control.stepPitch(1);
  assert.equal(control.pitch, 0.0002);
  control.setFader(0.5);
  assert.equal(control.pitch, 0.04);
  control.toggleReset();
  assert.equal(control.pitch, 0);
  assert.deepEqual(sent.filter((c) => c.type === "pitch").at(-1), { type: "pitch", value: 0 });
  control.toggleReset();
  control.toggleRange();
  assert.equal(control.pitch, 0.08);
});
