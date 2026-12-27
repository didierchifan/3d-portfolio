/**
 * The WARM4's two kinds of tone control, both "isolator" style: the sound is split into three bands by
 * Linkwitz-Riley crossovers, each band gets its knob's gain, and the bands are added back. The low band
 * goes through an all-pass equal to the upper crossover's sum, so with every knob at 0 dB the three bands
 * add up flat (only the phase turns, as in the analogue circuit). Gains are multipliers on fixed filters,
 * so turning a knob never changes a coefficient and never clicks. Mono: one instance per side. Pure.
 */

import { BUTTERWORTH_Q, Biquad, allpass, allpass1, highpass, lowpass } from "./filters.ts";

/** An LR2 low or high pass: 12 dB/oct, −6 dB at f. A biquad at Q 0.5 is two cascaded first-order poles. */
const LR2_Q = 0.5;

/**
 * Channel EQ (manual 9.1): crossovers at 200 Hz and 6.8 kHz, −6 dB at each, 12 dB/oct. An LR2 pair sums
 * flat when one band is inverted, so the mid band is subtracted.
 */
export class ChannelEq {
  private lowA: Biquad;
  private highA: Biquad;
  private lowB: Biquad;
  private highB: Biquad;
  private phase: Biquad;

  constructor(sampleRate: number, low = 200, high = 6800) {
    this.lowA = new Biquad(lowpass(low, LR2_Q, sampleRate));
    this.highA = new Biquad(highpass(low, LR2_Q, sampleRate));
    this.lowB = new Biquad(lowpass(high, LR2_Q, sampleRate));
    this.highB = new Biquad(highpass(high, LR2_Q, sampleRate));
    this.phase = new Biquad(allpass1(high, sampleRate));
  }

  /** One sample, with the three bands' gains (linear). */
  process(x: number, bass: number, mid: number, high: number): number {
    const low = this.lowA.process(x);
    const rest = this.highA.process(x);
    const m = this.lowB.process(rest);
    const h = this.highB.process(rest);
    return bass * this.phase.process(low) - mid * m + high * h;
  }

  reset(): void {
    for (const f of [this.lowA, this.highA, this.lowB, this.highB, this.phase]) f.reset();
  }
}

/**
 * Master isolator (manual 9.1): crossovers at 300 Hz and 4 kHz, −6 dB at each, 24 dB/oct. An LR4 filter is
 * a Butterworth biquad twice; an LR4 pair sums to a second-order all-pass without any inversion.
 */
export class Isolator {
  private lowA: [Biquad, Biquad];
  private highA: [Biquad, Biquad];
  private lowB: [Biquad, Biquad];
  private highB: [Biquad, Biquad];
  private phase: Biquad;

  constructor(sampleRate: number, low = 300, high = 4000) {
    const pair = (c: ReturnType<typeof lowpass>): [Biquad, Biquad] => [new Biquad(c), new Biquad(c)];
    this.lowA = pair(lowpass(low, BUTTERWORTH_Q, sampleRate));
    this.highA = pair(highpass(low, BUTTERWORTH_Q, sampleRate));
    this.lowB = pair(lowpass(high, BUTTERWORTH_Q, sampleRate));
    this.highB = pair(highpass(high, BUTTERWORTH_Q, sampleRate));
    this.phase = new Biquad(allpass(high, BUTTERWORTH_Q, sampleRate));
  }

  process(x: number, bass: number, mid: number, high: number): number {
    const low = this.lowA[1].process(this.lowA[0].process(x));
    const rest = this.highA[1].process(this.highA[0].process(x));
    const m = this.lowB[1].process(this.lowB[0].process(rest));
    const h = this.highB[1].process(this.highB[0].process(rest));
    return bass * this.phase.process(low) + mid * m + high * h;
  }

  reset(): void {
    for (const f of [...this.lowA, ...this.highA, ...this.lowB, ...this.highB, this.phase]) f.reset();
  }
}
