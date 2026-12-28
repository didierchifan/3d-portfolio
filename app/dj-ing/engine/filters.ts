/**
 * Biquad filters (RBJ cookbook, transposed direct form II), used by the peaks script offline and by the
 * mixer's crossovers, anti-rumble and headphone muffling live. Pure: runs in Node, the browser and a
 * worklet alike.
 */

export type BiquadCoefficients = { b0: number; b1: number; b2: number; a1: number; a2: number };

export const BUTTERWORTH_Q = Math.SQRT1_2;

export function lowpass(frequency: number, q: number, sampleRate: number): BiquadCoefficients {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

export function highpass(frequency: number, q: number, sampleRate: number): BiquadCoefficients {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cos) / 2 / a0,
    b1: -(1 + cos) / a0,
    b2: (1 + cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** All-pass: unity gain, phase only. At Q = BUTTERWORTH_Q it is exactly what an LR4 pair at f sums to. */
export function allpass(frequency: number, q: number, sampleRate: number): BiquadCoefficients {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  return { b0: (1 - alpha) / a0, b1: (-2 * cos) / a0, b2: 1, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/**
 * First-order all-pass, prewarped like the cookbook filters: exactly what an LR2 pair at f gives when the
 * high band is subtracted from the low band.
 */
export function allpass1(frequency: number, sampleRate: number): BiquadCoefficients {
  const k = Math.tan((Math.PI * frequency) / sampleRate);
  const c = (k - 1) / (k + 1);
  return { b0: c, b1: 1, b2: 0, a1: c, a2: 0 };
}

/** One biquad with its own state. */
export class Biquad {
  private z1 = 0;
  private z2 = 0;
  private c: BiquadCoefficients;

  constructor(c: BiquadCoefficients) {
    this.c = c;
  }

  set(c: BiquadCoefficients): void {
    this.c = c;
  }

  reset(): void {
    this.z1 = 0;
    this.z2 = 0;
  }

  process(x: number): number {
    const c = this.c;
    const y = c.b0 * x + this.z1;
    this.z1 = c.b1 * x - c.a1 * y + this.z2;
    this.z2 = c.b2 * x - c.a2 * y;
    return y;
  }
}
