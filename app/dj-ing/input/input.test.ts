import assert from "node:assert/strict";
import { test } from "node:test";
import { physics } from "../engine/test-utils.ts";
import type { DeckCommand } from "../engine/types.ts";
import { PITCH_QUANTUM, draggedPosition, formatPitch, pitchOf, steppedPosition } from "./fader.ts";
import { KNOB_TRAVEL_PX, draggedKnob, knobAngle, steppedKnob } from "./knob.ts";
import { PlatterGesture, keyPressure, zoneAt } from "./platter.ts";

test("pitch: towards the DJ is faster, ±8/±16 ranges, reset is exactly 0, never coarser than 0.01%", () => {
  assert.equal(pitchOf({ position: 1, range: 8, reset: false }), 0.08);
  assert.equal(pitchOf({ position: -1, range: 16, reset: false }), -0.16);
  assert.equal(pitchOf({ position: 0.37, range: 8, reset: true }), 0);
  const p = pitchOf({ position: 0.3968, range: 8, reset: false });
  assert.ok(Math.abs(p / PITCH_QUANTUM - Math.round(p / PITCH_QUANTUM)) < 1e-9);
  // a 10 px drag towards the DJ on a 200 px fader: 1:1 moves 10%, fine moves 1%
  assert.ok(draggedPosition(0, 10, 200, false) > 0);
  assert.ok(Math.abs(draggedPosition(0, 10, 200, true) - draggedPosition(0, 10, 200, false) / 10) < 1e-12);
  // one arrow step is 0.02%
  const state = { position: 0, range: 8 as const, reset: false };
  assert.ok(Math.abs(pitchOf({ ...state, position: steppedPosition(state, 1) }) - 0.0002) < 1e-12);
  assert.ok(Math.abs(pitchOf({ ...state, position: steppedPosition(state, -3) }) + 0.0006) < 1e-12);
  assert.equal(formatPitch(0.031746), "+3.17%");
  assert.equal(formatPitch(-0.0002), "−0.02%");
});

test("platter: hold, then drag, then release; the edge brakes or pushes by how far you drag", () => {
  const sent: DeckCommand[] = [];
  const gesture = new PlatterGesture((c) => sent.push(c), physics());
  assert.equal(zoneAt(30, true), "label");
  assert.equal(zoneAt(120, true), "record");
  assert.equal(zoneAt(160, true), "edge");
  assert.equal(zoneAt(190, true), null);

  gesture.down("record", 1);
  gesture.move(1.2, 10);
  gesture.up();
  assert.deepEqual(sent.map((c) => c.type === "hand" && c.mode), ["hold", "drag", "none"]);

  sent.length = 0;
  const travel = physics().nudge.edgeTravel;
  gesture.down("edge", 0);
  gesture.move(-travel / 2, 20);
  gesture.move(-travel * 2, 30);
  gesture.up();
  assert.deepEqual(sent, [
    { type: "nudge", pressure: -0.5 },
    { type: "nudge", pressure: -1 },
    { type: "nudge", pressure: 0 },
  ]);

  sent.length = 0;
  gesture.down("label", 0);
  gesture.move(-0.3, 40);
  gesture.move(travel / 4, 50);
  gesture.up();
  assert.deepEqual(sent.map((c) => c.type === "nudge" && Math.round(c.pressure * 100)), [0, 25, 0]);
});

test("a held nudge key starts light and grows to full", () => {
  const p = physics();
  assert.equal(keyPressure(0, p), p.nudge.keyStart);
  assert.ok(keyPressure(p.nudge.keyRamp / 2, p) > p.nudge.keyStart);
  assert.equal(keyPressure(10, p), 1);
});

test("knob: drag up turns it up, Shift is 10× finer, steps are 1%, it stops at both ends", () => {
  assert.equal(draggedKnob(0.5, KNOB_TRAVEL_PX / 2, false), 1);
  assert.equal(draggedKnob(0.5, -20, false), 0.4);
  assert.equal(draggedKnob(0.5, -20, true), 0.49);
  assert.equal(draggedKnob(0.9, 1000, false), 1);
  assert.equal(steppedKnob(0.5, 1, false), 0.51);
  assert.equal(steppedKnob(0.5, -1, true), 0.499);
  assert.equal(steppedKnob(0, -5, false), 0);
  assert.equal(knobAngle(0.5), 0);
  assert.ok(Math.abs(knobAngle(1) - (150 * Math.PI) / 180) < 1e-12);
});
