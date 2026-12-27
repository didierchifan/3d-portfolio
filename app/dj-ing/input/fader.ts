/**
 * The SL-1200MK7 pitch fader as numbers. The fader's position is the physical state (−1 … +1, positive
 * towards the DJ, which is faster); the range button maps it to ±8% or ±16%; pitch reset forces exactly 0%
 * wherever the fader sits. There is no centre click. Pitch is never quantised coarser than 0.01%.
 */

export type PitchRange = 8 | 16;
export type FaderState = { position: number; range: PitchRange; reset: boolean };

/** The finest pitch step anywhere: 0.01%. */
export const PITCH_QUANTUM = 0.0001;
/** One wheel notch or arrow key: 0.02%. */
export const PITCH_STEP = 0.0002;
/** Shift (or a second finger) makes a drag this much finer. */
export const FINE = 0.1;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const quantizePitch = (pitch: number) => Math.round(pitch * 10000) / 10000;

/** The pitch in effect (fraction: 0.08 = +8%). */
export function pitchOf(state: FaderState): number {
  if (state.reset) return 0;
  return quantizePitch((state.position * state.range) / 100);
}

/**
 * The fader position after a drag of `deltaPx` (positive = towards the DJ) on a fader `travelPx` long,
 * from where it was when the drag began. 1:1, or 10× finer with `fine`.
 */
export function draggedPosition(start: number, deltaPx: number, travelPx: number, fine: boolean): number {
  return clamp(start + ((2 * deltaPx) / travelPx) * (fine ? FINE : 1), -1, 1);
}

/** The fader position after `steps` wheel notches or arrow presses of 0.02% each. */
export function steppedPosition(state: FaderState, steps: number): number {
  const range = state.range / 100;
  const pitch = clamp(quantizePitch((state.position * state.range) / 100 + steps * PITCH_STEP), -range, range);
  return pitch / range;
}

/** "+3.17%" style, always two decimals and a sign. */
export function formatPitch(pitch: number): string {
  const percent = pitch * 100;
  const text = Math.abs(percent).toFixed(2);
  return `${percent < -0.0001 ? "−" : percent > 0.0001 ? "+" : "±"}${text}%`;
}
