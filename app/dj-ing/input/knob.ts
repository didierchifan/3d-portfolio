/**
 * A rotary pot as numbers, for the mixer's knobs (HTML in the lab, 3D in the booth). Position 0 … 1 over
 * the pot's 300° travel. Drag up to turn clockwise; Shift for 10× finer; wheel and arrows in 1% steps;
 * double-click goes back to the default.
 */

/** Vertical drag for the whole travel, px. */
export const KNOB_TRAVEL_PX = 200;
/** One wheel notch or arrow press. */
export const KNOB_STEP = 0.01;
/** Shift makes a drag or a step this much finer. */
export const KNOB_FINE = 0.1;
/** A pot turns 300°, from 7 o'clock to 5 o'clock. */
export const KNOB_SWEEP = (300 * Math.PI) / 180;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** The pointer's angle for a position, radians clockwise from 12 o'clock. */
export const knobAngle = (p: number) => (p - 0.5) * KNOB_SWEEP;

/** The position after dragging `upPx` (positive = up) from `start`. */
export function draggedKnob(start: number, upPx: number, fine: boolean): number {
  return tidy(clamp01(start + (upPx / KNOB_TRAVEL_PX) * (fine ? KNOB_FINE : 1)));
}

/** The position after `steps` wheel notches or arrow presses. */
export function steppedKnob(p: number, steps: number, fine: boolean): number {
  return tidy(clamp01(p + steps * KNOB_STEP * (fine ? KNOB_FINE : 1)));
}
