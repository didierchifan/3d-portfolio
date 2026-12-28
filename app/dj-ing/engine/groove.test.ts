// Record angle, needle radius and audio position always agree.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SnapshotTrack } from "./clock.ts";
import { DISC, dropPosition, grooveMap, radiusAt, timeAtRadius, wrapPi } from "./groove.ts";
import type { DeckSnapshot } from "./types.ts";
import { SOURCE_RATE, SR, clickTrack, render, spinningDeck } from "./test-utils.ts";

const map = grooveMap(SOURCE_RATE * 300, SOURCE_RATE, 33);

test("radius and groove time map one to one, and the arm only travels inwards", () => {
  let last = Infinity;
  for (let t = -map.leadInFrames; t < map.lockFrames; t += SOURCE_RATE / 7) {
    const r = radiusAt(map, t);
    assert.ok(r < last + 1e-9, "inwards");
    last = r;
    assert.ok(Math.abs(timeAtRadius(map, r) - t) < 1e-3, `inverse at t=${t}`);
  }
  assert.equal(radiusAt(map, map.lockFrames + 10), DISC.locked);
});

test("dropping at the same place gives the same moment, on the groove turn under the needle", () => {
  for (const [radius, theta] of [[120, 0.3], [100, 5.1], [146, -2], [70, 12.4]]) {
    const t1 = dropPosition(map, radius, theta);
    const t2 = dropPosition(map, radius, theta);
    assert.equal(t1, t2);
    assert.ok(Math.abs(wrapPi(theta - (2 * Math.PI * t1) / map.turnFrames)) < 1e-9, "angle matches the groove");
    assert.ok(Math.abs(t1 - timeAtRadius(map, radius)) <= map.turnFrames / 2 + 1e-6, "within half a turn of the radius");
  }
});

test("record angle and audio position agree after any sequence of play, hold, reverse, nudge and pitch", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 300));
  const track = new SnapshotTrack();
  const turn = grooveMap(deck.frames, SOURCE_RATE, 33).turnFrames;
  const agree = (theta: number, t: number) => Math.abs(wrapPi(theta - (2 * Math.PI * t) / turn));
  deck.command({ type: "needle", down: true, radius: 130 }, time.now);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let worst = 0;
  for (let step = 0; step < 120; step++) {
    const pick = random();
    if (pick < 0.15) deck.command({ type: "hand", mode: "hold" }, time.now);
    else if (pick < 0.3) {
      const span = (random() - 0.6) * 6;
      for (let ms = 0; ms < 120; ms += 8) {
        deck.command({ type: "hand", mode: "drag", angle: (span * ms) / 120, at: time.now * 1000 - 3 }, time.now);
        render(deck, 0.008, time, () => track.push(deck.snapshot(time.now)));
      }
    } else if (pick < 0.45) deck.command({ type: "hand", mode: "none" }, time.now);
    else if (pick < 0.6) deck.command({ type: "nudge", pressure: random() * 2 - 1 }, time.now);
    else if (pick < 0.75) deck.command({ type: "pitch", value: (random() - 0.5) * 0.32 }, time.now);
    else if (pick < 0.85) deck.command({ type: "run", on: random() > 0.3 }, time.now);
    else if (pick < 0.9) deck.command({ type: "speed", speed: random() > 0.5 ? 45 : 33 }, time.now);
    render(deck, 0.05 + random() * 0.3, time, () => {
      const s: DeckSnapshot = deck.snapshot(time.now);
      track.push(s);
      worst = Math.max(worst, agree(s.thetaR, s.t));
    });
  }
  // the screen's interpolated view keeps the relation too
  for (let i = 0; i < 200; i++) {
    const view = track.at(time.now - random() * 0.3, SOURCE_RATE, turn / 2);
    if (view?.needle) worst = Math.max(worst, agree(view.thetaR, view.t));
  }
  assert.ok(worst < 1e-6, `worst angle error ${worst} rad`);
});

test("at the end the needle runs out into the locked groove and stays there, still in step", () => {
  const { deck, time } = spinningDeck(clickTrack(126, 0.5, 20));
  const short = grooveMap(deck.frames, SOURCE_RATE, 33);
  deck.placeNeedle(deck.frames - SOURCE_RATE);
  render(deck, 40, time);
  assert.ok(deck.t >= short.lockFrames && deck.t < short.lockFrames + short.turnFrames, "looping in the locked groove");
  assert.equal(radiusAt(short, deck.t), DISC.locked);
  assert.ok(Math.abs(wrapPi(deck.thetaR - (2 * Math.PI * deck.t) / short.turnFrames)) < 1e-6);
  void SR;
});
