// Original placeholder tracks, synthesised from scratch. Every sound starts at its exact beat time,
// computed in floating point and rendered at its fractional sample offset, so the tempo is exactly the
// manifest's bpm with no rounding drift. Deterministic: the same spec renders the same samples.
import { Biquad, highpass, lowpass } from "../../app/dj-ing/engine/filters.ts";
import type { Audio } from "./wav.ts";

export type TrackSpec = {
  id: string;
  style: "techno" | "electro";
  bpm: number;
  bars: number;
  seed: number;
  /** Silence before the first downbeat, seconds. */
  pre: number;
};

const SR = 44100;
const TAU = 2 * Math.PI;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White noise as a function of the sample index: every hit gets fresh noise, deterministically. */
function noise(n: number, seed: number): number {
  let h = Math.imul(n ^ seed, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  h ^= h >>> 13;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

/** A band-limited saw (or square, odd harmonics only) by summing harmonics under ~6 kHz. */
function additive(phase: number, f: number, square: boolean, maxHarmonics: number): number {
  let sum = 0;
  const top = Math.min(maxHarmonics, Math.floor(6000 / f));
  for (let h = 1; h <= top; h += square ? 2 : 1) sum += Math.sin(phase * h) / h;
  return sum * (square ? 0.9 : 0.6);
}

type Bus = Float32Array;

/** Adds one hit at exact time t0; its last 5 ms fade out so a cut-off tail never clicks. */
function addHit(bus: Bus, t0: number, duration: number, voice: (tau: number, n: number) => number): void {
  const start = Math.max(0, Math.ceil(t0 * SR));
  const end = Math.min(bus.length, Math.ceil((t0 + duration) * SR));
  for (let n = start; n < end; n++) {
    const tau = n / SR - t0;
    bus[n] += voice(tau, n) * Math.min(1, (duration - tau) / 0.005);
  }
}

function filter(bus: Bus, ...stages: Biquad[]): void {
  for (let n = 0; n < bus.length; n++) {
    let x = bus[n];
    for (const stage of stages) x = stage.process(x);
    bus[n] = x;
  }
}

/** Ducks a bus under the kick, the techno pump. */
function sidechain(bus: Bus, kicks: number[], depth: number, release: number): void {
  let k = 0;
  for (let n = 0; n < bus.length; n++) {
    const time = n / SR;
    while (k + 1 < kicks.length && kicks[k + 1] <= time) k++;
    const since = time - kicks[k];
    if (since >= 0) bus[n] *= 1 - depth * Math.exp(-since / release);
  }
}

// ---------- Voices ----------

const kickTechno = (tau: number) => {
  const phase = TAU * (47 * tau + 125 * 0.028 * (1 - Math.exp(-tau / 0.028)));
  const body = Math.sin(phase) * Math.exp(-tau / 0.3) * (1 - Math.exp(-tau / 0.0006));
  const click = Math.sin(TAU * 1700 * tau) * Math.exp(-tau / 0.002) * 0.35;
  return Math.tanh(1.9 * (body + click)) * 0.95;
};

const kickElectro = (tau: number) => {
  const phase = TAU * (50 * tau + 85 * 0.045 * (1 - Math.exp(-tau / 0.045)));
  const body = Math.sin(phase) * Math.exp(-tau / 0.5) * (1 - Math.exp(-tau / 0.0008));
  const click = Math.sin(TAU * 1100 * tau) * Math.exp(-tau / 0.0025) * 0.2;
  return Math.tanh(1.5 * (body + click)) * 0.95;
};

const hat = (decay: number, level: number, seed: number) => (tau: number, n: number) =>
  noise(n, seed) * Math.exp(-tau / decay) * level;

const clap = (seed: number) => (tau: number, n: number) => {
  let env = 0;
  for (const at of [0, 0.011, 0.022]) if (tau >= at) env += Math.exp(-(tau - at) / 0.006);
  if (tau >= 0.022) env += 0.55 * Math.exp(-(tau - 0.022) / 0.1);
  return noise(n, seed) * env * 0.5;
};

const snare = (seed: number) => (tau: number, n: number) =>
  Math.sin(TAU * 186 * tau) * Math.exp(-tau / 0.07) * 0.5 + noise(n, seed) * Math.exp(-tau / 0.13) * 0.45;

const tick = (seed: number) => (tau: number, n: number) => noise(n, seed) * Math.exp(-tau / 0.012) * 0.28;

const cowbell = (tau: number) => {
  const sq = (f: number) => Math.sign(Math.sin(TAU * f * tau));
  return (sq(545) + sq(815)) * Math.exp(-tau / 0.07) * 0.12;
};

const tone = (f: number, decay: number, level: number, square: boolean) => (tau: number) =>
  additive(TAU * f * tau, f, square, 14) * Math.exp(-tau / decay) * (1 - Math.exp(-tau / 0.003)) * level;

// ---------- Arrangement ----------

const NOTE = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type Mix = { left: Float32Array; right: Float32Array };

function addBus(mix: Mix, bus: Bus, gain: number, pan = 0): void {
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  for (let n = 0; n < bus.length; n++) {
    mix.left[n] += bus[n] * l;
    mix.right[n] += bus[n] * r;
  }
}

/** A stereo echo, dotted-eighth by default, rendered from a mono bus into the mix. */
function addEcho(mix: Mix, bus: Bus, delay: number, feedback: number, wet: number): void {
  const d = Math.round(delay * SR);
  const tapL = new Float32Array(bus.length);
  const tapR = new Float32Array(bus.length);
  for (let n = d; n < bus.length; n++) {
    // ping-pong: left hears the dry signal one delay late, right hears left one delay late
    tapL[n] = bus[n - d] + tapR[n - d] * feedback;
    tapR[n] = tapL[n - d] * feedback;
  }
  for (let n = 0; n < bus.length; n++) {
    mix.left[n] += tapL[n] * wet;
    mix.right[n] += tapR[n] * wet;
  }
}

export function renderTrack(spec: TrackSpec): Audio & { firstDownbeatSec: number } {
  const beat = 60 / spec.bpm;
  const length = Math.ceil((spec.pre + spec.bars * 4 * beat + 1.5) * SR);
  const mix: Mix = { left: new Float32Array(length), right: new Float32Array(length) };
  const random = mulberry32(spec.seed);
  /** The exact time of a 16th step, counted from the first downbeat. */
  const at = (bar: number, step = 0) => spec.pre + ((bar - 1) * 16 + step) * (beat / 4);
  const bars = spec.bars;
  const intro = 16;
  const outro = bars - 16;
  const breakdown = [Math.round(bars / 2) + 1, Math.round(bars / 2) + 8];
  const inBreak = (bar: number) => bar >= breakdown[0] && bar <= breakdown[1];
  const main = (bar: number) => bar > intro + 16 && bar <= outro && !inBreak(bar);
  const kicks: number[] = [];

  const kick = new Float32Array(length);
  const hats = new Float32Array(length);
  const backbeat = new Float32Array(length);
  const bass = new Float32Array(length);
  const music = new Float32Array(length);

  if (spec.style === "techno") {
    const root = 45; // A2
    for (let bar = 1; bar <= bars; bar++) {
      const drums = !inBreak(bar);
      for (let b = 0; b < 4; b++) {
        if (drums) {
          addHit(kick, at(bar, b * 4), 0.6, kickTechno);
          kicks.push(at(bar, b * 4));
        }
        // closed hats on the 16ths in between, open hat on the off-beat
        if (drums || bar > breakdown[0] + 3)
          for (const s of [1, 3]) addHit(hats, at(bar, b * 4 + s), 0.06, hat(0.018, 0.22 + random() * 0.06, spec.seed + 1));
        if (bar > 8 && (drums || bar > breakdown[0] + 3)) addHit(hats, at(bar, b * 4 + 2), 0.3, hat(0.09, 0.32, spec.seed + 2));
        if (bar > intro && bar <= outro && (b === 1 || b === 3) && drums) addHit(backbeat, at(bar, b * 4), 0.4, clap(spec.seed + 3));
        if (main(bar)) for (const s of [0, 1, 2, 3]) addHit(hats, at(bar, b * 4 + s), 0.05, tick(spec.seed + 4));
        // rolling bass on the three 16ths after each kick
        if (bar > intro + 8 && bar <= outro && drums)
          for (const s of [1, 2, 3]) {
            const note = s === 3 && b === 3 && bar % 2 === 0 ? root + 12 : root;
            addHit(bass, at(bar, b * 4 + s), 0.14, tone(NOTE(note - 12), 0.07, 0.55, false));
          }
      }
      // a minor seventh stab on the last 16th of beats 2 and 4, through the echo
      if (main(bar) || inBreak(bar))
        for (const step of [7, 14]) for (const n of [0, 3, 7, 10]) addHit(music, at(bar, step), 0.5, tone(NOTE(root + 12 + n), 0.16, 0.12, false));
    }
    filter(kick, new Biquad(highpass(30, 0.7, SR)));
    filter(hats, new Biquad(highpass(6500, 0.7, SR)), new Biquad(highpass(6500, 0.7, SR)));
    filter(backbeat, new Biquad(highpass(900, 0.8, SR)), new Biquad(lowpass(3200, 0.8, SR)));
    filter(bass, new Biquad(lowpass(330, 0.9, SR)), new Biquad(lowpass(330, 0.6, SR)));
    filter(music, new Biquad(highpass(320, 0.7, SR)), new Biquad(lowpass(2400, 0.8, SR)));
    sidechain(bass, kicks, 0.75, 0.09);
    sidechain(music, kicks, 0.5, 0.12);
    addBus(mix, kick, 0.9);
    addBus(mix, hats, 0.55, 0.15);
    addBus(mix, backbeat, 0.5, -0.05);
    addBus(mix, bass, 0.75);
    addBus(mix, music, 0.6, 0);
    addEcho(mix, music, beat * 0.75, 0.38, 0.35);
  } else {
    const root = 40; // E2
    const kickSteps = [0, 7, 10];
    const arp = [0, 12, 3, 12, 7, 12, 10, 3, 0, 12, 3, 7, 15, 12, 10, 7];
    for (let bar = 1; bar <= bars; bar++) {
      const drums = !inBreak(bar);
      if (drums)
        for (const s of kickSteps) {
          addHit(kick, at(bar, s), 0.8, kickElectro);
          kicks.push(at(bar, s));
        }
      if (drums) for (const s of [4, 12]) addHit(backbeat, at(bar, s), 0.4, snare(spec.seed + 3));
      for (let s = 0; s < 16; s++) {
        if (!drums && bar < breakdown[0] + 4) break;
        const accent = s % 4 === 2 ? 0.34 : 0.18 + random() * 0.05;
        addHit(hats, at(bar, s), 0.08, hat(s === 14 && bar % 2 === 0 ? 0.08 : 0.016, accent, spec.seed + 1));
      }
      if (main(bar) && bar % 2 === 0) for (const s of [3, 11]) addHit(music, at(bar, s), 0.2, cowbell);
      // the square-wave arpeggio bass, sixteenths
      if (bar > intro && bar <= outro)
        for (let s = 0; s < 16; s++) addHit(bass, at(bar, s), beat / 4 + 0.02, tone(NOTE(root - 12 + arp[s]), 0.09, 0.5, true));
      // a two-bar lead phrase
      if ((main(bar) || inBreak(bar)) && bar % 2 === 1) {
        const phrase = [[0, 19], [3, 22], [6, 19], [10, 17], [16, 15], [19, 17], [22, 19], [26, 12]];
        for (const [step, n] of phrase)
          addHit(music, at(bar, 0) + step * (beat / 4), 0.35, tone(NOTE(root + n), 0.12, 0.14, false));
      }
    }
    filter(kick, new Biquad(highpass(28, 0.7, SR)));
    filter(hats, new Biquad(highpass(7000, 0.7, SR)), new Biquad(highpass(5000, 0.7, SR)));
    filter(backbeat, new Biquad(highpass(180, 0.7, SR)), new Biquad(lowpass(7000, 0.7, SR)));
    // the bass filter opens and closes over eight bars
    const svf = { low: 0, band: 0 };
    for (let n = 0; n < length; n++) {
      const phase = ((n / SR - spec.pre) / (beat * 32)) * TAU;
      const cutoff = 260 + 900 * (0.5 - 0.5 * Math.cos(phase));
      const f = 2 * Math.sin((Math.PI * cutoff) / SR);
      const high = bass[n] - svf.low - 0.35 * svf.band;
      svf.band += f * high;
      svf.low += f * svf.band;
      bass[n] = svf.low;
    }
    filter(music, new Biquad(highpass(250, 0.7, SR)), new Biquad(lowpass(4200, 0.7, SR)));
    sidechain(bass, kicks, 0.35, 0.08);
    addBus(mix, kick, 0.9);
    addBus(mix, hats, 0.5, -0.2);
    addBus(mix, backbeat, 0.55, 0.05);
    addBus(mix, bass, 0.7);
    addBus(mix, music, 0.55, 0.1);
    addEcho(mix, music, beat * 0.75, 0.3, 0.3);
  }

  // glue: normalise, soft-clip, then −1 dBFS
  let peak = 0;
  for (let n = 0; n < length; n++) peak = Math.max(peak, Math.abs(mix.left[n]), Math.abs(mix.right[n]));
  const drive = 1.4;
  const shape = (x: number) => Math.tanh((drive * x) / peak) / Math.tanh(drive);
  let after = 0;
  for (let n = 0; n < length; n++) {
    mix.left[n] = shape(mix.left[n]);
    mix.right[n] = shape(mix.right[n]);
    after = Math.max(after, Math.abs(mix.left[n]), Math.abs(mix.right[n]));
  }
  const ceiling = 10 ** (-1 / 20) / after;
  for (let n = 0; n < length; n++) {
    mix.left[n] *= ceiling;
    mix.right[n] *= ceiling;
  }
  return { sampleRate: SR, channels: [mix.left, mix.right], firstDownbeatSec: spec.pre };
}
