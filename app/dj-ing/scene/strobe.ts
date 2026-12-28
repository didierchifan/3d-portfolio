/**
 * The strobe dots on the platter's rim, as seen under the strobe light: calculated, never left to the
 * frame rate. Four rows; a row looks still when the platter turns exactly one dot spacing between two
 * flashes, and creeps forwards or backwards as fast as the speed is off. Rows, radii and dot counts are
 * measured from the photo of an MK7: the printed legend reads +6.4, +3.3, 0 (the big dots) and −3.3 %,
 * which matches dot counts of 203, 209, 216 and 223 under a 120 Hz strobe at 33⅓.
 *
 * Assumption: the MK7's strobe LED flashes in step with the selected speed, so the same rows read the same
 * percentages at 33, 45 and 78. Pure: no three.js.
 */

import { RPM, type Speed } from "../engine/types.ts";

const TAU = 2 * Math.PI;

export type StrobeRow = {
  /** mm from the spindle, as seen from above. */
  radius: number;
  dots: number;
  /** Dot radius, mm. */
  size: number;
  /** The pitch this row reads still at, as printed. */
  label: string;
};

/** Inner row first: the order of the printed legend, top to bottom. */
export const STROBE_ROWS: readonly StrobeRow[] = [
  { radius: 154.3, dots: 203, size: 0.62, label: "+6.4" },
  { radius: 156.8, dots: 209, size: 0.62, label: "+3.3" },
  { radius: 159.9, dots: 216, size: 0.95, label: "0" },
  { radius: 162.8, dots: 223, size: 0.62, label: "−3.3" },
];

/** Flashes per second at 33⅓, and at the other speeds in proportion. */
export const STROBE_HZ = 120;
export const strobeHz = (speed: Speed) => (STROBE_HZ * RPM[speed]) / RPM[33];

/** The pitch (fraction) at which a row of `dots` looks still. */
export const stillPitch = (dots: number, speed: Speed) => (strobeHz(speed) * 60) / (dots * RPM[speed]) - 1;

/** Wraps `x` into [−p/2, p/2). */
const wrap = (x: number, p: number) => x - p * Math.floor(x / p + 0.5);

/**
 * How far a row seems to move while the platter turns `turned` radians in `dt` seconds under flashes
 * at `hz`: each flash shows the dots one nearest-dot step on from the last, so the eye follows the
 * smallest step, forwards or backwards.
 */
export function apparentStep(turned: number, dt: number, dots: number, hz: number): number {
  const flashes = hz * dt;
  if (flashes <= 0) return 0;
  return flashes * wrap(turned / flashes, TAU / dots);
}

/** Apparent angular velocity (rad/s) of a row for a platter turning at `omega` rad/s. */
export const apparentVelocity = (omega: number, dots: number, hz: number) => apparentStep(omega, 1, dots, hz);

/**
 * Where each row seems to be, frame after frame. Fed the platter's own angle (from the audio engine), it
 * accumulates each row's apparent motion; angles are kept within one dot spacing, so they never lose
 * precision.
 */
export class StrobePhases {
  /** Apparent angle of each row's dot pattern, rad. */
  readonly phase: Float32Array;
  /** Apparent angular velocity of each row over the last frame, rad/s. */
  readonly velocity: Float32Array;
  private readonly rows: readonly StrobeRow[];
  private last: number | null = null;

  constructor(rows: readonly StrobeRow[] = STROBE_ROWS) {
    this.rows = rows;
    this.phase = new Float32Array(rows.length);
    this.velocity = new Float32Array(rows.length);
  }

  /** Advance to the platter angle `theta` (rad, unwrapped), `dt` seconds after the last call. */
  update(theta: number, dt: number, speed: Speed): void {
    const turned = this.last === null ? 0 : theta - this.last;
    this.last = theta;
    const hz = strobeHz(speed);
    this.rows.forEach((row, i) => {
      const spacing = TAU / row.dots;
      const step = dt > 0 ? apparentStep(turned, dt, row.dots, hz) : 0;
      this.velocity[i] = dt > 0 ? step / dt : 0;
      this.phase[i] = wrap(this.phase[i] + step, spacing);
    });
  }

  reset(): void {
    this.last = null;
    this.phase.fill(0);
    this.velocity.fill(0);
  }
}
