// The acceptance tests that need rendered audio: decks matched by ear stay matched, and a small
// mismatch drifts exactly as it should.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ClickFinder, SOURCE_RATE, clickTrack, render, spinningDeck } from "./test-utils.ts";

function renderClicks(deck: ReturnType<typeof spinningDeck>, seconds: number): number[] {
  const finder = new ClickFinder();
  render(deck.deck, seconds, deck.time, (left, start) => finder.feed(left, start));
  return finder.times;
}

test("126 and 130 BPM, pitched to the exact ratio, stay within 1 ms over 5 minutes of rendered audio", () => {
  const first = 0.5;
  const a = spinningDeck(clickTrack(126, first, 320));
  const b = spinningDeck(clickTrack(130, first, 320), { pitch: 126 / 130 - 1 });
  a.deck.placeNeedle(first * SOURCE_RATE - 100);
  b.deck.placeNeedle(first * SOURCE_RATE - 100 * (126 / 130));
  const clicksA = renderClicks(a, 300);
  const clicksB = renderClicks(b, 300);
  const pairs = Math.min(clicksA.length, clicksB.length);
  assert.ok(pairs >= 625, `expected ~630 beats in 5 minutes, found ${pairs}`);
  let worst = 0;
  for (let k = 0; k < pairs; k++) worst = Math.max(worst, Math.abs(clicksA[k] - clicksB[k]));
  const drift = Math.abs(clicksA[pairs - 1] - clicksB[pairs - 1] - (clicksA[0] - clicksB[0]));
  console.log(`    ${pairs} beats, worst gap ${(worst * 1000).toFixed(4)} ms, drift ${(drift * 1000).toFixed(4)} ms`);
  assert.ok(worst < 0.001, `worst gap ${worst * 1000} ms`);
});

test("a 0.1% speed mismatch drifts by about 60 ms a minute", () => {
  const first = 0.5;
  const a = spinningDeck(clickTrack(126, first, 90));
  const b = spinningDeck(clickTrack(126, first, 90), { pitch: 0.001 });
  a.deck.placeNeedle(first * SOURCE_RATE - 100);
  b.deck.placeNeedle(first * SOURCE_RATE - 100);
  const clicksA = renderClicks(a, 62);
  const clicksB = renderClicks(b, 62);
  // the beat that lands a minute in
  const k = clicksA.findIndex((t) => t - clicksA[0] >= 60);
  const minute = clicksA[k] - clicksA[0];
  const drift = (clicksA[k] - clicksB[k] - (clicksA[0] - clicksB[0])) / minute;
  console.log(`    drift ${(drift * 60 * 1000).toFixed(3)} ms per minute`);
  // B plays 1.001× as fast: after a minute of A it is 60·(1 − 1/1.001) s = 59.94 ms ahead
  assert.ok(Math.abs(drift * 60 * 1000 - 59.94) < 0.5);
});

test("a 33 record played at 45 runs 35% fast, and at 78 2.34×", () => {
  const a = spinningDeck(clickTrack(126, 0.5, 20));
  a.deck.command({ type: "speed", speed: 45 }, a.time.now);
  render(a.deck, 1.5, a.time);
  assert.ok(Math.abs(a.deck.rate - 45 / (100 / 3)) < 1e-9, `rate ${a.deck.rate}`);
  a.deck.command({ type: "speed", speed: 78 }, a.time.now);
  render(a.deck, 2, a.time);
  assert.ok(Math.abs(a.deck.rate - 78 / (100 / 3)) < 1e-9, `rate ${a.deck.rate}`);
});
