/**
 * The safety limiter at the very end: a stereo-linked look-ahead peak limiter. Below the ceiling it is a
 * pure delay (the gain is exactly 1, the samples come out bit for bit). Above it, the gain each sample needs
 * is minimum-filtered and then box-averaged over the look-ahead window, which provably brings the gain down
 * before the peak leaves the delay line, with a smooth ramp instead of a clip; the release is exponential.
 * Pure.
 */

/** Look-ahead window in samples. The delay is one less: 63 samples, 1.3 ms at 48 kHz. */
export const LIMITER_WINDOW = 64;

export class Limiter {
  /** Delay through the limiter, in samples. */
  readonly latency = LIMITER_WINDOW - 1;
  /** The output of the last process() call. */
  left = 0;
  right = 0;
  /** The gain applied to the last sample: 1 when the limiter isn't touching the sound. */
  gain = 1;

  private readonly n = LIMITER_WINDOW;
  private readonly delayL = new Float64Array(LIMITER_WINDOW);
  private readonly delayR = new Float64Array(LIMITER_WINDOW);
  // the running minimum of the needed gain: a monotonic deque of (index, gain)
  private readonly dequeGain = new Float64Array(LIMITER_WINDOW);
  private readonly dequeIndex = new Float64Array(LIMITER_WINDOW);
  private head = 0;
  private tail = 0;
  // the box average of that minimum
  private readonly box = new Float64Array(LIMITER_WINDOW).fill(1);
  private boxSum = LIMITER_WINDOW;
  private belowOne = 0;
  private index = 0;
  private ceiling = 1;
  private release = 0;
  private readonly sampleRate: number;

  constructor(sampleRate: number, ceilingDb: number, releaseTime: number) {
    this.sampleRate = sampleRate;
    this.configure(ceilingDb, releaseTime);
  }

  configure(ceilingDb: number, releaseTime: number): void {
    this.ceiling = Math.pow(10, ceilingDb / 20);
    this.release = 1 - Math.exp(-1 / (releaseTime * this.sampleRate));
  }

  process(l: number, r: number): void {
    const n = this.n;
    const i = this.index++;
    const slot = i % n;

    // the oldest sample leaves the delay line as this one enters
    const outL = this.delayL[(slot + 1) % n];
    const outR = this.delayR[(slot + 1) % n];
    this.delayL[slot] = l;
    this.delayR[slot] = r;

    const peak = Math.max(Math.abs(l), Math.abs(r));
    const need = peak > this.ceiling ? this.ceiling / peak : 1;

    // minimum over the last n needs (drop what left the window first, so the ring never holds more than n)
    while (this.tail > this.head && this.dequeIndex[this.head % n] <= i - n) this.head++;
    while (this.tail > this.head && this.dequeGain[(this.tail - 1) % n] >= need) this.tail--;
    this.dequeGain[this.tail % n] = need;
    this.dequeIndex[this.tail % n] = i;
    this.tail++;
    const min = this.dequeGain[this.head % n];

    // box average of the minimum: exactly 1 while nothing in the window needed less
    const old = this.box[slot];
    if (old < 1) this.belowOne--;
    if (min < 1) this.belowOne++;
    this.box[slot] = min;
    this.boxSum += min - old;
    const target = this.belowOne === 0 ? 1 : Math.min(1, this.boxSum / n);

    if (target < this.gain) this.gain = target;
    else if (this.gain < 1) {
      this.gain += (target - this.gain) * this.release;
      if (target === 1 && this.gain > 0.99999) this.gain = 1; // the last 0.0001 dB, inaudibly
    }
    if (this.belowOne === 0) this.boxSum = n; // every entry is exactly 1 again: no rounding drift

    this.left = outL * this.gain;
    this.right = outR * this.gain;
  }

  reset(): void {
    this.delayL.fill(0);
    this.delayR.fill(0);
    this.box.fill(1);
    this.boxSum = this.n;
    this.belowOne = 0;
    this.head = this.tail = 0;
    this.gain = 1;
  }
}
