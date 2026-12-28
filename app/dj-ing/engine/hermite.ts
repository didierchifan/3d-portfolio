/**
 * 4-point, 3rd-order Hermite interpolation (the "x-form" of Olli Niemitalo's paper). Passes through every
 * sample, has a continuous first derivative, and reads backwards exactly as it reads forwards.
 * `f` is the fraction between x0 and x1, in [0, 1).
 */
export function hermite(xm1: number, x0: number, x1: number, x2: number, f: number): number {
  const c1 = 0.5 * (x1 - xm1);
  const c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2;
  const c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
  return ((c3 * f + c2) * f + c1) * f + x0;
}

const INT16 = 1 / 32768;

/** One sample of interleaved stereo Int16, silence outside the music. */
function sampleAt(pcm: Int16Array, frames: number, frame: number, channel: number): number {
  return frame < 0 || frame >= frames ? 0 : pcm[frame * 2 + channel] * INT16;
}

/**
 * Reads interleaved stereo Int16 PCM at a fractional frame position into out[0], out[1]. Outside the
 * music it is silence, which is what the lead-in and run-out grooves hold. Allocates nothing: it runs for
 * every sample on the audio thread.
 */
export function readStereo(pcm: Int16Array, frames: number, position: number, out: Float64Array): void {
  const i = Math.floor(position);
  const f = position - i;
  if (i >= 1 && i + 2 < frames) {
    const b = (i - 1) * 2;
    out[0] = hermite(pcm[b] * INT16, pcm[b + 2] * INT16, pcm[b + 4] * INT16, pcm[b + 6] * INT16, f);
    out[1] = hermite(pcm[b + 1] * INT16, pcm[b + 3] * INT16, pcm[b + 5] * INT16, pcm[b + 7] * INT16, f);
    return;
  }
  if (i < -2 || i > frames) {
    out[0] = 0;
    out[1] = 0;
    return;
  }
  for (let c = 0; c < 2; c++)
    out[c] = hermite(
      sampleAt(pcm, frames, i - 1, c),
      sampleAt(pcm, frames, i, c),
      sampleAt(pcm, frames, i + 1, c),
      sampleAt(pcm, frames, i + 2, c),
      f,
    );
}
