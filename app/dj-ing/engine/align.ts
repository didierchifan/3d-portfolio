/**
 * Browsers trim an AAC file's encoder delay differently (or not at all), which would shift every
 * beatgrid by tens of milliseconds. Each record carries a fingerprint of its master: a short mono stretch
 * around the first transient. After decoding, this finds where that stretch landed, to the sample.
 */

/** Box-averages a signal by `factor`. */
function decimate(signal: ArrayLike<number>, from: number, length: number, factor: number): Float64Array {
  const out = new Float64Array(Math.floor(length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0; k < factor; k++) {
      const j = from + i * factor + k;
      sum += j >= 0 && j < signal.length ? signal[j] : 0;
    }
    out[i] = sum / factor;
  }
  return out;
}

/** Normalised correlation of `probe` against `signal` starting at `at`. */
function correlate(signal: ArrayLike<number>, probe: ArrayLike<number>, at: number): number {
  let dot = 0;
  let energy = 0;
  for (let k = 0; k < probe.length; k++) {
    const j = at + k;
    const x = j >= 0 && j < signal.length ? signal[j] : 0;
    dot += x * probe[k];
    energy += x * x;
  }
  return energy > 0 ? dot / Math.sqrt(energy) : 0;
}

/**
 * The offset of the decoded audio against the master: decoded[frame + offset] is master[frame].
 * `decoded` is the decoded mono signal, `fingerprint` the master's samples from frame `start`.
 * Searches ±maxLag frames: coarse on a 4× decimated copy, then sample by sample around the best.
 */
export function findOffset(decoded: ArrayLike<number>, fingerprint: ArrayLike<number>, start: number, maxLag: number): number {
  const D = 4;
  const probe = decimate(fingerprint, 0, fingerprint.length, D);
  const from = start - maxLag;
  const coarse = decimate(decoded, from, 2 * maxLag + fingerprint.length, D);
  let best = 0;
  let bestScore = -Infinity;
  for (let lag = 0; lag + probe.length <= coarse.length; lag++) {
    const score = correlate(coarse, probe, lag);
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  const around = from + best * D;
  let offset = around - start;
  bestScore = -Infinity;
  for (let at = around - 2 * D; at <= around + 2 * D; at++) {
    const score = correlate(decoded, fingerprint, at);
    if (score > bestScore) {
      bestScore = score;
      offset = at - start;
    }
  }
  return offset;
}
