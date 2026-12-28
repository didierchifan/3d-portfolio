/**
 * A record's own sound under the needle: groove hiss and dust pops, fixed to the groove the way the music
 * is. Both are functions of the groove position t, so the same spot always crackles the same way, a held
 * record makes no noise, a record dragged backwards crackles backwards, and the locked groove ticks once a
 * turn. Each record has its own dust (a seed from its id). The needle's own sounds live here too: a soft
 * thump as it lands, harder from a hand than from the cue lever, and a tick as it leaves.
 *
 * Pure: no DOM, no Web Audio. The deck worklet and the Node tests run the same code.
 */

import type { PhysicsConfig } from "./config.ts";
import type { GrooveMap } from "./groove.ts";

export type SurfaceLevels = {
  on: boolean;
  /** Hiss RMS, linear full scale. */
  hiss: number;
  /** Pops per second of groove at playing speed. */
  popRate: number;
  /** The loudest pop's peak, linear. */
  pop: number;
  /** A hand's needle drop, peak, linear. */
  drop: number;
};

const fromDb = (db: number) => 10 ** (db / 20);

export function surfaceLevels(config: PhysicsConfig["surface"]): SurfaceLevels {
  return {
    on: config.enabled >= 0.5,
    hiss: fromDb(config.hissDb),
    popRate: config.crackle,
    pop: fromDb(config.popDb),
    drop: fromDb(config.dropDb),
  };
}

/** A stable seed from a record's id (FNV-1a): its dust is always in the same places. */
export function seedOf(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
}

/** An integer and a seed to a number in [0, 1), well mixed (lowbias32). */
export function hash01(n: number, seed: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1) ^ seed;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/** Groove frames per stretch that may hold one pop: about 93 ms at 44.1 kHz. */
export const POP_BLOCK = 4096;
/** How long a pop lasts, in groove frames, and how fast it dies away. */
const POP_FRAMES = 28;
const POP_TAU = 2.2;
/** The locked groove's tick: where in the turn it sits, and its shape. */
export const LOCK_TICK_AT = 0.37;
const LOCK_TICK_FRAMES = 90;
const LOCK_TICK_TAU = 9;

/** A click with no DC: (1 − x/τ)·e^(−x/τ) integrates to zero, so it never leaves an offset behind. */
const click = (x: number, tau: number) => (1 - x / tau) * Math.exp(-x / tau);

/** Smooth noise at one scale: hashed points `scale` groove frames apart, eased between. */
function noise(t: number, scale: number, seed: number): number {
  const u = t / scale;
  const i = Math.floor(u);
  const f = u - i;
  const a = hash01(i, seed) * 2 - 1;
  const b = hash01(i + 1, seed) * 2 - 1;
  return a + (b - a) * (scale > 1 ? f * f * (3 - 2 * f) : f);
}

/**
 * Hiss before scaling: a fine layer per channel over a shared coarse one, so the top end is wide and the
 * low end centred, as groove noise is. Leaned towards the lows, the way the RIAA curve leaves it.
 */
function hissPair(t: number, seed: number, out: Float64Array): void {
  const common = 0.6 * noise(t, 10, seed ^ 0x51ed270b) + 0.35 * noise(t, 40, seed ^ 0x2f3a1c55);
  out[0] = common + 0.3 * noise(t, 1, seed ^ 0x68e31da4) + 0.55 * noise(t, 3, seed ^ 0x1b56c4e9);
  out[1] = common + 0.3 * noise(t, 1, seed ^ 0x7a2b6d03) + 0.55 * noise(t, 3, seed ^ 0x3c6ef372);
}

/** 1 / the hiss's RMS, measured once, so `hissDb` is what comes out. */
const HISS_NORM = (() => {
  const pair = new Float64Array(2);
  let sum = 0;
  const n = 1 << 16;
  for (let i = 0; i < n; i++) {
    hissPair(i * 1.37, 12345, pair);
    sum += pair[0] * pair[0] + pair[1] * pair[1];
  }
  return 1 / Math.sqrt(sum / (2 * n));
})();

/** The needle thump: a low knock through the arm and a little click as the tip meets the vinyl. */
const THUMP_HZ = 36;
const THUMP_TAU = 0.028;
/** The thump's own peak, so `dropDb` is its peak. */
const THUMP_PEAK = (() => {
  const sr = 48000;
  let peak = 0;
  for (let n = 0; n < sr * 0.2; n++) peak = Math.max(peak, Math.abs(thumpAt(n, sr)));
  return peak;
})();

function thumpAt(n: number, sampleRate: number): number {
  const t = n / sampleRate;
  return Math.exp(-t / THUMP_TAU) * Math.sin(2 * Math.PI * THUMP_HZ * t) + 0.45 * click(n, (0.0004 * sampleRate));
}

export class Surface {
  private levels: SurfaceLevels = { on: false, hiss: 0, popRate: 0, pop: 0, drop: 0 };
  private seed = 0;
  private srcRate = 44100;
  private popChance = 0;
  private readonly pair = new Float64Array(2);

  // the pop of the stretch of groove under the needle, worked out once per stretch
  private block = Number.NaN;
  private popAt = 0;
  private popAmp = 0;
  private popL = 1;
  private popR = 1;

  // the needle's own sounds, in output samples
  private readonly sampleRate: number;
  private thumpAmp = 0;
  private thumpN = 0;
  private tickAmp = 0;
  private tickN = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  get on(): boolean {
    return this.levels.on;
  }

  setLevels(levels: SurfaceLevels): void {
    this.levels = levels;
    this.refresh();
  }

  /** A new record: its own dust, at its own sample rate. */
  setRecord(seed: number, sampleRate: number): void {
    this.seed = seed | 0;
    this.srcRate = sampleRate;
    this.refresh();
  }

  private refresh(): void {
    this.popChance = Math.min(1, (this.levels.popRate * POP_BLOCK) / this.srcRate);
    this.block = Number.NaN;
  }

  private loadBlock(b: number): void {
    this.block = b;
    const s = this.seed;
    if (hash01(b, s ^ 0x2c1b3c6d) >= this.popChance) {
      this.popAmp = 0;
      return;
    }
    this.popAt = b * POP_BLOCK + hash01(b, s ^ 0x297a2d39) * (POP_BLOCK - POP_FRAMES);
    const size = hash01(b, s ^ 0x6c8e9cf5);
    const sign = hash01(b, s ^ 0x1b873593) < 0.5 ? -1 : 1;
    // most dust is small; now and then a real pop
    this.popAmp = sign * (0.12 + 0.88 * size * size * size);
    const pan = hash01(b, s ^ 0x5f356495) * 2 - 1;
    this.popL = 1 - 0.6 * Math.max(0, pan);
    this.popR = 1 - 0.6 * Math.max(0, -pan);
  }

  /**
   * The surface at groove position t (source frames) into out[0] (left) and out[1] (right), at playing
   * speed: the caller scales it with the record's speed, so a still record is silent.
   */
  sample(t: number, map: GrooveMap | null, out: Float64Array): void {
    const lv = this.levels;
    if (!lv.on) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    hissPair(t, this.seed, this.pair);
    const hiss = lv.hiss * HISS_NORM;
    let left = this.pair[0] * hiss;
    let right = this.pair[1] * hiss;

    const b = Math.floor(t / POP_BLOCK);
    if (b !== this.block) this.loadBlock(b);
    if (this.popAmp !== 0) {
      const x = t - this.popAt;
      if (x >= 0 && x < POP_FRAMES) {
        const v = this.popAmp * lv.pop * click(x, POP_TAU);
        left += v * this.popL;
        right += v * this.popR;
      }
    }

    // the locked groove: one tick a turn, for as long as the needle stays there
    if (map && t >= map.lockFrames) {
      const x = t - (map.lockFrames + LOCK_TICK_AT * map.turnFrames);
      if (x >= 0 && x < LOCK_TICK_FRAMES) {
        const v = lv.pop * click(x, LOCK_TICK_TAU);
        left += v;
        right += v;
      }
    }
    out[0] = left;
    out[1] = right;
  }

  /** The needle lands in the groove. `force`: 1 for a hand's drop, about 0.3 for the cue lever. */
  land(force: number): void {
    if (!this.levels.on) return;
    this.thumpAmp = (this.levels.drop * Math.max(0, Math.min(1, force))) / THUMP_PEAK;
    this.thumpN = 0;
  }

  /** The needle leaves the groove. */
  lift(): void {
    if (!this.levels.on) return;
    this.tickAmp = this.levels.drop * 0.12;
    this.tickN = 0;
  }

  /** The needle's own sound for the next output sample (mono). Zero almost all the time. */
  needle(): number {
    let v = 0;
    if (this.thumpAmp !== 0) {
      v += this.thumpAmp * thumpAt(this.thumpN, this.sampleRate);
      if (++this.thumpN > this.sampleRate * THUMP_TAU * 9) this.thumpAmp = 0;
    }
    if (this.tickAmp !== 0) {
      v += this.tickAmp * click(this.tickN, 0.0002 * this.sampleRate);
      if (++this.tickN > this.sampleRate * 0.01) this.tickAmp = 0;
    }
    return v;
  }
}
