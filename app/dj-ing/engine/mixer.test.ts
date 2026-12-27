import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ChannelEq, Isolator } from "./crossover.ts";
import { LIMITER_WINDOW, Limiter } from "./limiter.ts";
import { normalizeMixer } from "./mixer-config.ts";
import {
  CHANNEL_METER_DB,
  EQ_DB,
  HOUSE_UNITY,
  ISO_DB,
  METER,
  type MixerControls,
  OUTPUT_MAX_DB,
  dbToGain,
  defaultControls,
  ledsLit,
  sourceGains,
  toneDb,
  trimDb,
  volumeGain,
} from "./mixer-controls.ts";
import { MixerCore } from "./mixer-core.ts";

const SR = 48000;
const BLOCK = 128;
const config = () => normalizeMixer(JSON.parse(readFileSync(path.join(import.meta.dirname, "mixer.json"), "utf8")));

/** Magnitude response in dB at each frequency, from the first `length` samples of the impulse response. */
function response(process: (x: number) => number, freqs: number[], length = 1 << 15): number[] {
  const h = new Float64Array(length);
  for (let n = 0; n < length; n++) h[n] = process(n === 0 ? 1 : 0);
  return freqs.map((f) => {
    const w = (2 * Math.PI * f) / SR;
    let re = 0;
    let im = 0;
    for (let n = 0; n < length; n++) {
      re += h[n] * Math.cos(w * n);
      im -= h[n] * Math.sin(w * n);
    }
    return 20 * Math.log10(Math.hypot(re, im));
  });
}

/** Twelve frequencies per octave between two limits. */
function sweep(from: number, to: number): number[] {
  const out: number[] = [];
  for (let f = from; f <= to * 1.0001; f *= 2 ** (1 / 12)) out.push(f);
  return out;
}

const worst = (dbs: number[], ref = 0) => Math.max(...dbs.map((d) => Math.abs(d - ref)));
const iso = (bass: number, mid: number, high: number) => {
  const filter = new Isolator(SR);
  return (x: number) => filter.process(x, bass, mid, high);
};
const eq = (bass: number, mid: number, high: number) => {
  const filter = new ChannelEq(SR);
  return (x: number) => filter.process(x, bass, mid, high);
};
const isoAt = (p: number, band: keyof typeof ISO_DB) => dbToGain(toneDb(p, ISO_DB[band], config().laws.isoCurve));
const eqAt = (p: number, band: keyof typeof EQ_DB) => dbToGain(toneDb(p, EQ_DB[band], config().laws.eqCurve));
const near = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual.toFixed(3)}, expected ${expected} ± ${tolerance}`);

test("isolator: every band at 0 dB sums flat within ±0.5 dB from 20 Hz to 20 kHz", () => {
  const flat = isoAt(0.5, "bass");
  assert.equal(flat, 1);
  const dbs = response(iso(isoAt(0.5, "bass"), isoAt(0.5, "mid"), isoAt(0.5, "high")), sweep(20, 20000));
  assert.ok(worst(dbs) <= 0.5, `worst ${worst(dbs)} dB`);
  // in fact it is flat to rounding error
  assert.ok(worst(dbs) < 1e-6, `worst ${worst(dbs)} dB`);
});

test("isolator: −6 dB at 300 Hz and 4 kHz, 24 dB/oct, cuts to −70/−40 dB, boosts +12 dB", () => {
  const [low300, low600] = response(iso(1, 0, 0), [300, 600]);
  near(low300, -6.02, 0.05, "low band at 300 Hz");
  assert.ok(low600 < -24, `low band an octave up: ${low600}`);
  near(response(iso(0, 0, 1), [4000])[0], -6.02, 0.05, "high band at 4 kHz");
  assert.ok(response(iso(isoAt(0, "bass"), 1, 1), [30])[0] < -60, "bass fully down at 30 Hz");
  assert.ok(response(iso(1, isoAt(0, "mid"), 1), [1100])[0] < -30, "mid fully down at 1.1 kHz");
  assert.ok(response(iso(1, 1, isoAt(0, "high")), [16000])[0] < -60, "high fully down at 16 kHz");
  near(response(iso(isoAt(1, "bass"), 1, 1), [30])[0], 12, 0.2, "bass fully up at 30 Hz");
  near(response(iso(1, 1, isoAt(1, "high")), [16000])[0], 12, 0.2, "high fully up at 16 kHz");
});

test("channel EQ: flat at the centre, −6 dB at 200 Hz and 6.8 kHz, 12 dB/oct, +10 dB boosts, deep cuts", () => {
  assert.ok(worst(response(eq(eqAt(0.5, "bass"), eqAt(0.5, "mid"), eqAt(0.5, "high")), sweep(20, 20000))) < 1e-6);
  const [low200, low400] = response(eq(1, 0, 0), [200, 400]);
  near(low200, -6.02, 0.05, "low band at 200 Hz");
  near(low400, -13.98, 0.1, "low band an octave up (LR2: 12 dB/oct away from the knee)");
  near(response(eq(0, 0, 1), [6800])[0], -6.02, 0.05, "high band at 6.8 kHz");
  near(response(eq(eqAt(1, "bass"), 1, 1), [30])[0], 10, 0.5, "bass up at 30 Hz");
  near(response(eq(1, eqAt(1, "mid"), 1), [1166])[0], 10, 0.5, "mid up at 1.17 kHz");
  near(response(eq(1, 1, eqAt(1, "high")), [16000])[0], 10, 0.6, "high up at 16 kHz");
  // 12 dB/oct bands overlap, so a cut is shallower than its knob's −30 dB where the next band leaks in
  assert.ok(response(eq(eqAt(0, "bass"), 1, 1), [30])[0] < -24, "bass down at 30 Hz");
  assert.ok(response(eq(1, eqAt(0, "mid"), 1), [1166])[0] < -18, "mid down at 1.17 kHz");
  assert.ok(response(eq(1, 1, eqAt(0, "high")), [16000])[0] < -18, "high down at 16 kHz");
});

test("knob laws: TRIM ±15 dB, EQ and isolator ranges as in the manual, volumes silent at 0, SOURCE ends pure", () => {
  assert.equal(trimDb(0), -15);
  assert.equal(trimDb(0.5), 0);
  assert.equal(trimDb(1), 15);
  const curve = 1.5;
  for (const band of ["bass", "mid", "high"] as const) {
    assert.equal(toneDb(0, EQ_DB[band], curve), EQ_DB[band][0]);
    assert.equal(toneDb(0.5, EQ_DB[band], curve), 0);
    assert.equal(toneDb(1, EQ_DB[band], curve), 10);
    assert.equal(toneDb(0, ISO_DB[band], curve), ISO_DB[band][0]);
    assert.equal(toneDb(1, ISO_DB[band], curve), 12);
  }
  assert.deepEqual([EQ_DB.mid[0], ISO_DB.mid[0], ISO_DB.bass[0]], [-25, -40, -70]);
  assert.equal(volumeGain(0, 2.5), 0);
  assert.equal(volumeGain(1, 2.5), 1);
  let last = 0;
  for (let p = 0.01; p <= 1; p += 0.01) {
    const gain = volumeGain(p, 2.5);
    assert.ok(gain > last);
    last = gain;
  }
  near(20 * Math.log10(volumeGain(HOUSE_UNITY, 2.5, OUTPUT_MAX_DB)), 0, 0.1, "HOUSE at its default is unity");
  assert.deepEqual(sourceGains(0), { cue: 1, mix: 0 });
  assert.deepEqual(sourceGains(1), { cue: 0, mix: 1 });
  const half = sourceGains(0.5);
  near(half.cue ** 2 + half.mix ** 2, 1, 1e-12, "equal power in the middle");
});

type Source = ((frame: number) => number) | null;

/** Renders the mixer with a source per channel (null = nothing plugged in). Returns both output channels. */
function render(core: MixerCore, seconds: number, sources: Source[], from = 0) {
  const frames = Math.round((seconds * SR) / BLOCK) * BLOCK;
  const left = new Float64Array(frames);
  const right = new Float64Array(frames);
  const outL = new Float32Array(BLOCK);
  const outR = new Float32Array(BLOCK);
  for (let at = 0; at < frames; at += BLOCK) {
    const inputs = sources.map((source) => {
      if (!source) return [];
      const block = new Float32Array(BLOCK);
      for (let i = 0; i < BLOCK; i++) block[i] = source(from + at + i);
      return [block, block];
    });
    core.process(inputs, outL, outR, BLOCK);
    left.set(outL, at);
    right.set(outR, at);
  }
  return { left, right };
}

/** Amplitude of one frequency over the last `seconds` of a signal (a whole number of cycles). */
function amplitude(signal: Float64Array, frequency: number, seconds = 0.2): number {
  const n = Math.round(seconds * SR);
  let re = 0;
  let im = 0;
  for (let i = signal.length - n; i < signal.length; i++) {
    const w = (2 * Math.PI * frequency * i) / SR;
    re += signal[i] * Math.cos(w);
    im += signal[i] * Math.sin(w);
  }
  return (2 * Math.hypot(re, im)) / n;
}

const sine = (frequency: number, level = 0.25) => (frame: number) => level * Math.sin((2 * Math.PI * frequency * frame) / SR);
const dB = (ratio: number) => 20 * Math.log10(ratio);

/** Deck A (100 Hz) on channel 2, playing out; deck B (150 Hz) on channel 3, down, in the PFL. */
function booth(patch: Partial<MixerControls> = {}, headphones: "off" | "one-ear" | "on" = "off") {
  const controls = { ...defaultControls(), "ch2.volume": 1, "ch3.volume": 0, "ch3.pfl": true, ...patch } as MixerControls;
  const core = new MixerCore(SR, config(), controls, headphones);
  return render(core, 0.6, [null, sine(100), sine(150), null]);
}

test("the whole chain at rest (PHONO, centred knobs, isolator ON at 0 dB, HOUSE at unity) is flat from 40 Hz to 20 kHz", () => {
  const controls = { ...defaultControls(), "ch2.volume": 1, "iso.on": true };
  const core = new MixerCore(SR, config(), controls, "off");
  const length = 1 << 15;
  const { left } = render(core, length / SR, [null, (frame) => (frame === 0 ? 0.5 : 0), null, null]);
  const ir = left.subarray(0, length);
  let i = 0;
  const dbs = response(() => ir[i++], sweep(40, 20000), length);
  const ref = dbs[sweep(40, 20000).findIndex((f) => f >= 1000)];
  assert.ok(worst(dbs, ref) <= 0.5, `worst ${worst(dbs, ref)} dB (the 20 Hz anti-rumble filter is −0.26 dB at 40 Hz)`);
});

test("routing: a deck is heard on PHONO only; PFL reaches the headphones, never the room", () => {
  const out = booth();
  const roomA = amplitude(out.left, 100);
  assert.ok(roomA > 0.05, "deck A in the room");
  assert.ok(amplitude(out.left, 150) < roomA * 1e-5, "deck B's PFL is not in the room");
  const line = booth({ "ch2.input": "line" });
  assert.ok(amplitude(line.left, 100) < roomA * 1e-5, "on LINE the turntable is silent");
  const muted = booth({ "ch2.volume": 0 });
  assert.ok(amplitude(muted.left, 100) < roomA * 1e-5, "channel volume down: silent");
});

test("headphones: off is the room; one ear is cue left and room right; on is cue with the room muffled under it", () => {
  const off = booth();
  const room = amplitude(off.left, 100);

  const one = booth({}, "one-ear");
  const cueLeft = amplitude(one.left, 150);
  assert.ok(cueLeft > 0.05, "deck B's cue in the left ear");
  assert.ok(amplitude(one.right, 150) < cueLeft * 1e-5, "no cue in the right ear");
  near(dB(amplitude(one.right, 100) / room), 0, 0.1, "the room in the right ear (dB vs off)");
  near(dB(amplitude(one.left, 100) / room), config().phones.roomDb, 0.5, "the room leaking under the cup (dB vs off)");

  const on = booth({}, "on");
  assert.ok(amplitude(on.left, 150) > 0.05 && amplitude(on.right, 150) > 0.05, "cue in both ears");
  near(dB(amplitude(on.right, 100) / room), config().phones.roomDb, 0.5, "the room under the headphones (dB vs off)");
  // the cup muffles: a high tone leaks far less than a low one
  const high = new MixerCore(SR, config(), { ...defaultControls(), "ch2.volume": 1 }, "on");
  const highOut = render(high, 0.6, [null, sine(5000), null, null]);
  const highOff = render(new MixerCore(SR, config(), { ...defaultControls(), "ch2.volume": 1 }, "off"), 0.6, [null, sine(5000), null, null]);
  assert.ok(dB(amplitude(highOut.left, 5000) / amplitude(highOff.left, 5000)) < config().phones.roomDb - 30, "5 kHz muffled");
});

test("SOURCE: fully left is the PFL only, fully right is the MIX only", () => {
  const pfl = booth({ "phones.source": 0 }, "on");
  const mix = booth({ "phones.source": 1 }, "on");
  const offRoom = amplitude(booth().left, 100);
  assert.ok(amplitude(mix.left, 150) < 1e-6, "no PFL at MIX");
  // at MIX the headphones carry deck A at full level, far above the muffled room alone
  assert.ok(dB(amplitude(mix.left, 100) / offRoom) > -3, "deck A through the MIX");
  assert.ok(dB(amplitude(pfl.left, 100) / offRoom) < config().phones.roomDb + 0.5, "at PFL deck A is only the room leaking in");
});

test("meters: a 0 dBV sine reads 0 dB on its channel and on MIX; the LEDs follow the printed scale", () => {
  const level = dbToGain(-config().levels.phonoDbv); // this digital level is 0 dBV after the phono stage
  const core = new MixerCore(SR, config(), { ...defaultControls(), "ch2.volume": 1 }, "off");
  render(core, 0.5, [null, sine(1000, level), null, null]);
  const meters = core.meters();
  near(meters[METER.channel + 1], 0, 0.3, "channel 2 meter (dBV)");
  near(meters[METER.mixL], 0, 0.3, "MIX meter (dBV)");
  assert.ok(meters[METER.channel + 2] <= -119, "channel 3 has nothing on it");
  near(meters[METER.limiter], 0, 1e-9, "the limiter is not touching it");
  assert.equal(ledsLit(0, CHANNEL_METER_DB), 8);
  assert.equal(ledsLit(-50, CHANNEL_METER_DB), 0);
  assert.equal(ledsLit(12, CHANNEL_METER_DB), 12);
});

test("limiter: a pure delay below the ceiling, never past it above, then back to exactly unity", () => {
  const limiter = new Limiter(SR, -1, 0.15);
  const ceiling = dbToGain(-1);
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const input: number[] = [];
  const output: number[] = [];
  const run = (n: number, level: number) => {
    for (let i = 0; i < n; i++) {
      const x = noise() * level;
      input.push(x);
      limiter.process(x, -x);
      output.push(limiter.left);
    }
  };
  const delay = LIMITER_WINDOW - 1;
  run(10000, 0.5);
  for (let i = delay; i < 10000; i++) assert.equal(output[i], input[i - delay]);
  run(4000, 3);
  const loud = output.slice(10000, 14000 + delay);
  assert.ok(Math.max(...loud.map(Math.abs)) <= ceiling + 1e-12, "never past the ceiling");
  run(SR * 2, 0.5);
  assert.equal(limiter.gain, 1);
  for (let i = output.length - 1000; i < output.length; i++) assert.equal(output[i], input[i - delay]);
});

test("switches glide: PHONO → LINE fades over milliseconds instead of clicking", () => {
  const core = new MixerCore(SR, config(), { ...defaultControls(), "ch2.volume": 1 }, "off");
  const source = sine(1000);
  render(core, 0.3, [null, source, null, null]);
  const before = render(core, 0.05, [null, source, null, null], 0.3 * SR);
  const peakBefore = Math.max(...before.left.map(Math.abs));
  core.command({ type: "set", id: "ch2.input", value: "line" });
  const after = render(core, 0.2, [null, source, null, null], 0.35 * SR);
  const firstMs = after.left.subarray(LIMITER_WINDOW, LIMITER_WINDOW + SR / 1000);
  assert.ok(Math.max(...firstMs.map(Math.abs)) > peakBefore * 0.5, "still sounding 1 ms later: a fade, not a cut");
  assert.ok(Math.max(...after.left.subarray(-SR / 20).map(Math.abs)) < peakBefore * 1e-4, "gone 150 ms later");
});
