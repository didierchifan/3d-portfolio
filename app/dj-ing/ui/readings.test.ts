import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_BEATS } from "../engine/beat.ts";
import { omegaOf } from "../engine/types.ts";
import { guidance } from "./guidance.ts";
import { type DeckInput, Readings, WAVE_SPEED } from "./readings.ts";

const FPS = 60;
const W33 = omegaOf(33);

/** A deck playing a 126 BPM record at 33, first downbeat at 0.2 s. */
const deck = (over: Partial<DeckInput> = {}): DeckInput => ({
  bpm: 126,
  firstDownbeatSec: 0.2,
  durationSec: 180,
  rpm: 33,
  sec: 30,
  rate: 1,
  wp: W33,
  needle: true,
  setSpeed: 1,
  handsOn: false,
  ...over,
});

/** Plays both decks forward for `seconds`, frame by frame, as the booth's clock would. */
function play(r: Readings, a: DeckInput, b: DeckInput, seconds: number) {
  const dt = 1 / FPS;
  for (let i = 0; i < seconds * FPS; i++) {
    a.sec += a.rate * dt;
    b.sec += b.rate * dt;
    r.update(dt, [a, b]);
  }
}

test("live BPM: track BPM × speed, moving at once with a nudge and settling within a second", () => {
  const r = new Readings();
  const a = deck();
  r.update(1 / FPS, [a, null]);
  assert.equal(r.decks[0]!.bpm, 126);
  assert.equal(r.decks[1], null);
  // a nudge slows the record 3%: the readout moves at once, and settles on 122.22 within a second
  a.rate = 0.97;
  r.update(1 / FPS, [a, null]);
  const first = r.decks[0]!.bpm;
  assert.ok(first < 126 && first > 122.22, `first frame ${first}`);
  for (let i = 0; i < FPS; i++) r.update(1 / FPS, [a, null]);
  assert.ok(Math.abs(r.decks[0]!.bpm - 122.22) < 0.05, `${r.decks[0]!.bpm}`);
  // another record on the deck: its own BPM straight away, nothing carried over
  r.update(1 / FPS, [deck({ bpm: 130, rate: 1 }), null]);
  assert.equal(r.decks[0]!.bpm, 130);
});

test("the waveform stretches with the platter: a held record keeps its spacing, a stopped deck is bounded", () => {
  const r = new Readings();
  r.update(1 / FPS, [deck({ rate: 0, wp: W33 * 1.02 }), deck({ wp: 0, rate: 0 })]);
  assert.ok(Math.abs(r.decks[0]!.waveSpeed - 1.02) < 1e-9);
  assert.equal(r.decks[1]!.waveSpeed, WAVE_SPEED.min);
});

test("in phase and in tempo: 'matched' and 'tight', then a lock after 32 hands-free beats", () => {
  const r = new Readings();
  const beat = 60 / 126;
  const grid = (sec: number) => 0.2 + Math.round((sec - 0.2) / beat) * beat;
  // both on a beat, B 3 ms further on: 3 ms ahead
  const a = deck({ sec: grid(30) + 0.1 });
  const b = deck({ sec: grid(50) + 0.103 });
  play(r, a, b, 1);
  let g = guidance(r.pair);
  assert.equal(r.pair!.leader, 0);
  assert.equal(r.pair!.follower, 1);
  assert.ok(Math.abs(r.pair!.phaseMs! - 3) < 0.01, `${r.pair!.phaseMs}`);
  assert.equal(g.tempo.text, "Matched");
  assert.equal(g.phase.text, "Tight");
  assert.equal(g.ms, "+3 ms");
  assert.equal(g.locked, false);
  play(r, a, b, (LOCK_BEATS + 1) * beat);
  g = guidance(r.pair);
  assert.equal(g.locked, true);
  assert.equal(g.lock, "Locked");
  // a hand on either deck breaks it
  a.handsOn = true;
  play(r, a, b, 0.1);
  assert.equal(guidance(r.pair).locked, false);
});

test("which way to correct: behind means push, ahead means slow it; half a beat says so", () => {
  const beat = 60 / 126;
  const grid = (sec: number) => 0.2 + Math.round((sec - 0.2) / beat) * beat;
  const at = (ms: number) => {
    const r = new Readings();
    const a = deck({ sec: grid(30) });
    const b = deck({ sec: grid(60) + ms / 1000 });
    r.update(1 / FPS, [a, b]);
    return guidance(r.pair);
  };
  assert.equal(at(-18).phase.text, "B is a touch behind, push it");
  assert.equal(at(18).phase.text, "B is a touch ahead, slow it");
  assert.equal(at(-60).phase.text, "B is behind, push it");
  assert.equal(at(60).phase.text, "B is ahead, slow it down");
  assert.equal(at(220).phase.text, "B is half a beat out");
  assert.equal(at(-60).phase.tone, "off");
  assert.equal(at(5).phase.tone, "good");
  // beats together but B's downbeat one beat after A's
  const r = new Readings();
  r.update(1 / FPS, [deck({ sec: grid(30) }), deck({ sec: grid(30) + beat })]);
  assert.equal(guidance(r.pair).phase.hint, "downbeats 1 beat apart");
});

test("tempo comes from the pitch faders: a hand nudging the record doesn't change the verdict", () => {
  const r = new Readings();
  const a = deck();
  const b = deck({ sec: 60, setSpeed: 1.002 });
  r.update(1 / FPS, [a, b]);
  assert.equal(guidance(r.pair).tempo.text, "B is slightly fast");
  assert.equal(guidance(r.pair).tempo.hint, "pitch fader away from you, a touch");
  b.rate = 0.96; // pressed against the platter edge
  b.handsOn = true;
  r.update(1 / FPS, [a, b]);
  assert.equal(guidance(r.pair).tempo.text, "B is slightly fast");
  r.update(1 / FPS, [a, { ...b, setSpeed: 0.97 }]);
  assert.equal(guidance(r.pair).tempo.text, "B is slow");
  assert.equal(guidance(r.pair).tempo.hint, "pitch fader towards you");
  // a 130 record pitched down to 126 against a 126 record at 0%: matched
  r.update(1 / FPS, [a, { ...b, bpm: 130, setSpeed: 126 / 130, rate: 126 / 130 }]);
  assert.equal(guidance(r.pair).tempo.text, "Matched");
});

test("the record dropped last is the one to correct", () => {
  const r = new Readings();
  const b = deck({ sec: 40 });
  r.update(1 / FPS, [deck({ needle: false }), b]); // B on air alone
  assert.equal(r.pair, null);
  r.update(1 / FPS, [deck({ sec: 20.01, setSpeed: 1.01 }), b]); // A dropped in against it
  assert.equal(r.pair!.follower, 0);
  assert.equal(guidance(r.pair).tempo.text, "A is fast");
});

test("nothing to compare until both needles are in the music; a held record has no phase", () => {
  const r = new Readings();
  r.update(1 / FPS, [deck(), deck({ sec: -1.2 })]); // B in the lead-in groove
  assert.equal(r.pair, null);
  assert.equal(guidance(r.pair).tempo.text, "Drop both needles in the music to compare them");
  r.update(1 / FPS, [deck(), deck({ sec: 181 })]); // B in the run-out
  assert.equal(r.pair, null);
  r.update(1 / FPS, [deck(), deck({ sec: 60, rate: 0, handsOn: true })]);
  assert.equal(r.pair!.phaseMs, null);
  assert.equal(guidance(r.pair).phase.text, "B is held");
  assert.equal(guidance(r.pair).ms, "");
});
