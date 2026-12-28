// The platter, the slipmat and the hand: the feel, measured.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DeckCore } from "./deck-core.ts";
import { omegaOf } from "./types.ts";
import { SOURCE_RATE, SR, clickTrack, physics, render, spinningDeck } from "./test-utils.ts";

const W33 = omegaOf(33);

/** Renders until `done` is true; returns how long it took (s). */
function timeUntil(deck: DeckCore, time: { now: number }, done: () => boolean, limit = 5): number {
  const start = time.now;
  while (!done() && time.now - start < limit) render(deck, 128 / SR, time);
  return time.now - start;
}

test("the motor takes about 0.7 s from standstill to 33⅓, and the sound rises with it", () => {
  const deck = new DeckCore(SR, physics());
  const track = clickTrack(126, 0.5, 10);
  deck.command({ type: "load", ...track, sampleRate: SOURCE_RATE, rpm: 33 }, 0);
  deck.command({ type: "power", on: true }, 0);
  deck.placeNeedle(0);
  deck.command({ type: "run", on: true }, 0);
  const time = { now: 0 };
  let last = 0;
  let monotonic = true;
  const took = timeUntil(deck, time, () => {
    if (deck.rate < last - 1e-12) monotonic = false;
    last = deck.rate;
    return deck.wp >= 0.99 * W33;
  });
  assert.ok(took > 0.6 && took < 0.8, `took ${took} s`);
  assert.ok(monotonic, "the playback rate rose steadily");
});

test("Stop brakes to standstill in about 0.7 s", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 10));
  deck.command({ type: "run", on: false }, time.now);
  const took = timeUntil(deck, time, () => deck.wp <= 0.01 * W33);
  assert.ok(took > 0.6 && took < 0.85, `took ${took} s`);
});

test("a held record stops while the platter keeps turning; released, it catches up in about 0.15 s", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 10));
  deck.command({ type: "hand", mode: "hold" }, time.now);
  render(deck, 0.5, time);
  assert.equal(deck.wr, 0);
  assert.ok(deck.wp > 0.98 * W33, `platter at ${deck.wp / W33} of speed`);
  deck.command({ type: "hand", mode: "none" }, time.now);
  const took = timeUntil(deck, time, () => deck.wr >= 0.99 * deck.wp);
  assert.ok(took > 0.12 && took < 0.18, `caught up in ${took} s`);
  render(deck, 1, time);
  assert.equal(deck.wr, deck.wp, "locked to the platter again");
  assert.ok(Math.abs(deck.wp - W33) < 1e-9 * W33, "and exactly on speed");
});

test("a finger on the platter edge slows it progressively, by a few percent at most; a push speeds it up", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 30));
  const steady = (pressure: number) => {
    deck.command({ type: "nudge", pressure }, time.now);
    render(deck, 0.6, time);
    return deck.wr / W33 - 1;
  };
  const light = steady(-0.25);
  const half = steady(-0.5);
  const full = steady(-1);
  const push = steady(1);
  steady(0);
  render(deck, 0.6, time);
  const off = deck.wr / W33 - 1;
  assert.ok(Math.abs(light + 0.01) < 0.001, `light drag ${light}`);
  assert.ok(Math.abs(half + 0.02) < 0.001, `half drag ${half}`);
  assert.ok(Math.abs(full + 0.04) < 0.001, `full drag ${full}`);
  assert.ok(Math.abs(push - 0.04) < 0.001, `full push ${push}`);
  assert.ok(Math.abs(off) < 1e-9, "back on speed after letting go");
});

test("a short light nudge moves the beat by a few milliseconds", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 30));
  deck.placeNeedle(SOURCE_RATE);
  const before = deck.t;
  render(deck, 1, time);
  const normal = deck.t - before;
  const start = deck.t;
  deck.command({ type: "nudge", pressure: -0.25 }, time.now);
  render(deck, 0.25, time);
  deck.command({ type: "nudge", pressure: 0 }, time.now);
  render(deck, 0.75, time);
  const lostMs = ((normal - (deck.t - start)) / SOURCE_RATE) * 1000;
  assert.ok(lostMs > 1 && lostMs < 6, `a quarter-second light drag lost ${lostMs.toFixed(2)} ms`);
});

test("the pitch fader sets the speed exactly, ±8% and ±16%", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 10));
  for (const pitch of [0.08, -0.08, 0.16, -0.16, 0.0123]) {
    deck.command({ type: "pitch", value: pitch }, time.now);
    render(deck, 1.5, time);
    assert.ok(Math.abs(deck.wp / (W33 * (1 + pitch)) - 1) < 1e-12, `pitch ${pitch}`);
  }
});

test("dragging the record backwards plays the groove backwards", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 10));
  deck.placeNeedle(4 * SOURCE_RATE);
  const before = deck.t;
  // the hand turns the record back half a turn over 0.3 s, sampled every 8 ms
  for (let ms = 0; ms <= 300; ms += 8) {
    deck.command({ type: "hand", mode: "drag", angle: -Math.PI * (ms / 300), at: time.now * 1000 - 2 }, time.now);
    render(deck, 0.008, time);
  }
  assert.ok(deck.rate < 0 || deck.t < before, "moving backwards");
  render(deck, 0.1, time);
  const halfTurn = (SOURCE_RATE * 1.8) / 2;
  assert.ok(Math.abs(before - deck.t - halfTurn) < SOURCE_RATE * 0.02, `went back ${(before - deck.t) / SOURCE_RATE} s`);
});
