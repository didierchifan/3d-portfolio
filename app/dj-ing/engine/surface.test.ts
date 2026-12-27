// The record's surface: fixed to the groove, silent when still, off when switched off, and the needle's thump.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DeckCore } from "./deck-core.ts";
import { grooveMap } from "./groove.ts";
import { POP_BLOCK, Surface, seedOf, surfaceLevels } from "./surface.ts";
import { SOURCE_RATE, SR, physics, render } from "./test-utils.ts";

const silence = (seconds: number) => {
  const frames = Math.round(seconds * SOURCE_RATE);
  return { pcm: new Int16Array(frames * 2), frames };
};

type Surf = Partial<{ enabled: number; hissDb: number; crackle: number; popDb: number; dropDb: number }>;

/** A silent record playing at speed, needle placed (no landing thump), so only the surface is heard. */
function quietDeck(surface: Surf, seconds = 120) {
  const deck = new DeckCore(SR, physics({ surface }));
  const track = silence(seconds);
  deck.command({ type: "load", pcm: track.pcm, frames: track.frames, sampleRate: SOURCE_RATE, rpm: 33, seed: seedOf("kiln") }, 0);
  deck.command({ type: "power", on: true }, 0);
  deck.command({ type: "run", on: true }, 0);
  const time = { now: 0 };
  render(deck, 2, time);
  return { deck, time };
}

const dbOf = (x: number) => 20 * Math.log10(x);

test("switched off, a silent record is perfectly silent: no hiss, no dust, no thump", () => {
  const { deck, time } = quietDeck({ enabled: 0 });
  deck.command({ type: "needle", down: true, radius: 130 }, time.now);
  let peak = 0;
  render(deck, 3, time, (block) => block.forEach((x) => (peak = Math.max(peak, Math.abs(x)))));
  assert.equal(peak, 0);
});

test("the hiss comes out at hissDb, and a held record makes no noise", () => {
  const { deck, time } = quietDeck({ enabled: 1, hissDb: -60, crackle: 0 });
  deck.placeNeedle(SOURCE_RATE * 10);
  let sum = 0;
  let n = 0;
  render(deck, 4, time, (block) => block.forEach((x) => ((sum += x * x), n++)));
  const rms = dbOf(Math.sqrt(sum / n));
  assert.ok(Math.abs(rms - -60) < 1, `hiss ${rms.toFixed(2)} dBFS`);

  deck.command({ type: "hand", mode: "hold" }, time.now);
  render(deck, 0.2, time);
  let held = 0;
  render(deck, 1, time, (block) => block.forEach((x) => (held = Math.max(held, Math.abs(x)))));
  assert.ok(held < 1e-9, `held record peak ${held}`);
});

test("the dust is fixed to the groove: the same spot always sounds the same, whatever came before", () => {
  const surface = new Surface(SR);
  surface.setLevels(surfaceLevels({ enabled: 1, hissDb: -60, crackle: 6, popDb: -30, dropDb: -26 }));
  surface.setRecord(seedOf("wire-garden"), SOURCE_RATE);
  const map = grooveMap(SOURCE_RATE * 200, SOURCE_RATE, 33);
  const out = new Float64Array(2);
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots = Array.from({ length: 4000 }, () => (random() - 0.02) * SOURCE_RATE * 190);
  const first = spots.map((t) => (surface.sample(t, map, out), [out[0], out[1]]));
  // again, in another order, and after a different record has been through the deck
  surface.setRecord(seedOf("kiln"), SOURCE_RATE);
  surface.sample(1234.5, map, out);
  surface.setRecord(seedOf("wire-garden"), SOURCE_RATE);
  const order = spots.map((_, i) => i).sort(() => random() - 0.5);
  for (const i of order) {
    surface.sample(spots[i], map, out);
    assert.equal(out[0], first[i][0]);
    assert.equal(out[1], first[i][1]);
  }
});

test("the deck replays the same dust each time the needle goes back to the same spot", () => {
  const { deck, time } = quietDeck({ enabled: 1, hissDb: -90, crackle: 8, popDb: -30 });
  const take = (t: number) => {
    deck.placeNeedle(t);
    const out: number[] = [];
    render(deck, 0.5, time, (block) => out.push(...block));
    return out;
  };
  const a = take(SOURCE_RATE * 30);
  const b = take(SOURCE_RATE * 30);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
  assert.ok(diff < 1e-12, `replay differs by ${diff}`);
  const pops = a.filter((x) => Math.abs(x) > 0.005).length;
  assert.ok(pops > 0, "there is dust in that half second");
});

test("pops come at about `crackle` per second of groove", () => {
  const { deck, time } = quietDeck({ enabled: 1, hissDb: -90, crackle: 1.5, popDb: -30 }, 200);
  deck.placeNeedle(SOURCE_RATE * 5);
  let count = 0;
  let quiet = 0;
  const threshold = 10 ** (-30 / 20) * 0.06;
  render(deck, 60, time, (block) =>
    block.forEach((x) => {
      if (Math.abs(x) > threshold) {
        if (quiet > 40) count++;
        quiet = 0;
      } else quiet++;
    })
  );
  // 60 s at 1.5/s is 90 on average; the dust is random, so allow its spread
  assert.ok(count > 60 && count < 120, `${count} pops in 60 s (stretches of ${POP_BLOCK} frames)`);
});

test("in the locked groove the needle ticks once a turn", () => {
  const { deck, time } = quietDeck({ enabled: 1, hissDb: -90, crackle: 0, popDb: -30 }, 20);
  const map = grooveMap(deck.frames, SOURCE_RATE, 33);
  deck.placeNeedle(map.lockFrames + 10);
  const ticks: number[] = [];
  let quiet = 0;
  render(deck, 9.5, time, (block, start) =>
    block.forEach((x, i) => {
      if (Math.abs(x) > 0.01) {
        if (quiet > 1000) ticks.push(start + i / SR);
        quiet = 0;
      } else quiet++;
    })
  );
  assert.ok(ticks.length >= 5, `${ticks.length} ticks`);
  for (let i = 1; i < ticks.length; i++) {
    const gap = ticks[i] - ticks[i - 1];
    assert.ok(Math.abs(gap - 1.8) < 0.002, `tick gap ${gap.toFixed(4)} s (one turn at 33 is 1.8 s)`);
  }
});

test("the needle lands with a thump at dropDb from a hand, softer from the cue lever", () => {
  const peakOf = (force: number) => {
    const { deck, time } = quietDeck({ enabled: 1, hissDb: -90, crackle: 0, dropDb: -26 });
    deck.command({ type: "needle", down: true, radius: 130, force }, time.now);
    let peak = 0;
    render(deck, 0.3, time, (block) => block.forEach((x) => (peak = Math.max(peak, Math.abs(x)))));
    return dbOf(peak);
  };
  const hand = peakOf(1);
  const lever = peakOf(0.3);
  assert.ok(Math.abs(hand - -26) < 1, `hand drop ${hand.toFixed(2)} dBFS`);
  assert.ok(Math.abs(lever - (-26 + dbOf(0.3))) < 1, `cue lever ${lever.toFixed(2)} dBFS`);
});

test("a record laid on a turning platter lies still at its angle, then the slipmat takes it up to speed", () => {
  const deck = new DeckCore(SR, physics());
  deck.command({ type: "power", on: true }, 0);
  deck.command({ type: "run", on: true }, 0);
  const time = { now: 0 };
  render(deck, 1.5, time);
  const track = silence(30);
  deck.command({ type: "load", pcm: track.pcm, frames: track.frames, sampleRate: SOURCE_RATE, rpm: 33, theta: 1.25 }, time.now);
  assert.equal(deck.thetaR, 1.25);
  assert.equal(deck.wr, 0);
  render(deck, 0.3, time);
  assert.ok(Math.abs(deck.wr - deck.wp) < 1e-3 * deck.wp, `caught up: wr ${deck.wr.toFixed(4)} wp ${deck.wp.toFixed(4)}`);
});
