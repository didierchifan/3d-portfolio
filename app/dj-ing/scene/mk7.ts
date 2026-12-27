/**
 * The Technics SL-1200MK7, in millimetres: 453 W × 353 D, controls where the user's top-down photo puts
 * them (scale 0.3839 mm per pixel, checked against the 332 mm platter). Deck-local axes: x to the right,
 * z towards the DJ, y up from the table; the origin is the middle of the body's footprint. Pure data.
 */

import { ARM } from "../input/arm.ts";

/** A spot on the top plate, mm. */
export type Spot = { x: number; z: number };

const FEET = 25;
const PLINTH = 70;
/** The top plate. */
const TOP = FEET + PLINTH;

export const MK7 = {
  width: 453,
  depth: 353,
  feet: { height: FEET, radius: 29, inset: { x: 187, z: 138 } },
  top: TOP,
  corner: 3.5,

  platter: {
    x: -47.4,
    z: -2.1,
    /** Height of the platter's flat top, under the mat. */
    deck: TOP + 12,
    /** The dotted rim slopes from the top edge (151.3 mm) down to the outer lip (165.5 mm). */
    rimInner: 151.3,
    rimOuter: 165.5,
    rimDrop: 8,
    lipBottom: TOP + 1.2,
    radius: 166,
  },
  slipmat: { radius: 150.5, thickness: 3 },
  record: { thickness: 1.6, labelLift: 0.15 },
  spindle: { radius: 3.6, height: 15 },

  adapter45: { x: -187.7, z: -143.4, radius: 18 },
  power: { x: -202.7, z: 102.3, radius: 14.6, cap: 10.2, height: 11 },
  /** The strobe LED's window, an arc hugging the power knob on the platter side. */
  strobe: { radius: 16.4, from: -0.75, to: 0.75 },
  startStop: { x: -194.1, z: 148.8, w: 41.7, d: 32.6 },
  speedFrame: { x: -143.7, z: 161.3, w: 48.9, d: 8.3 },
  speed33: { x: -156.1, z: 161.4, w: 22, d: 6 },
  speed45: { x: -131.2, z: 161.4, w: 22, d: 6 },
  stylusLight: { x: 33.4, z: 157.6, radius: 5.8, rise: 24 },
  rearSocket: { x: 94.1, z: -145.7 },

  arm: {
    pivot: { x: 152.8, z: -80.8 },
    /** Height of the arm tube's axis over the table; the stylus tip hangs to the record's surface. */
    height: TOP + 33,
    bezel: { x: 157.4, z: -90.8, radius: 58.4 },
    turret: 36,
    rest: { x: 153.2, z: -39.7 },
    cueLever: { x: 177.4, z: -63.9, toward: { x: 187.7, z: -23.6 } },
    antiSkate: { x: 192.7, z: -82.2, radius: 9.6 },
    /** Full lift of the stylus by the cue lever or a hand, mm. */
    lift: 11,
  },

  range: { x: 192.9, z: -7.5, w: 18.8, d: 6.1 },
  fader: {
    x: 193.3,
    z: 71.4,
    frame: { w: 19.6, d: 124.8 },
    slot: { w: 3.8, d: 108.6 },
    cap: { w: 17.3, d: 20, h: 9 },
    /** Where 0% sits, and the travel to ±8 on the printed scale. */
    zero: 71,
    travel: 49.8,
  },
  centerLed: { x: 175.1, z: 71.4 },
  reset: { x: 158.9, z: 108.8, radius: 7.3 },
  model: { x: 62.2, z: 162.6 },
} as const;

/** The record's playing surface, mm over the table. */
export const RECORD_TOP = MK7.platter.deck + MK7.slipmat.thickness + MK7.record.thickness;

/** The direction from the arm pivot to the spindle, as an angle atan2(z, x) in the deck's frame. */
export const PIVOT_TO_SPINDLE = Math.atan2(MK7.platter.z - MK7.arm.pivot.z, MK7.platter.x - MK7.arm.pivot.x);

/** Arm angle (atan2(z, x) of pivot → stylus) for an `alpha` from input/arm.ts. */
export const armHeading = (alpha: number) => PIVOT_TO_SPINDLE - alpha;

/**
 * The tonearm's tube in its own frame: x from the pivot towards the stylus, z to the arm's left, mm.
 * Traced from the photo; it ends at the headshell collar, which points at the stylus at 22–24°.
 */
export const ARM_TUBE: readonly [x: number, z: number][] = [
  [0, 0],
  [25, -6],
  [55, -13],
  [80, -21],
  [100, -29],
  [118, -35],
  [135, -37],
  [150, -35],
  [163, -30],
  [171, -26.5],
];

/** The headshell's heading from the collar to the stylus, in the arm's frame. */
export const HEADSHELL_ANGLE = Math.atan2(0 - ARM_TUBE[ARM_TUBE.length - 1][1], ARM.effectiveLength - ARM_TUBE[ARM_TUBE.length - 1][0]);

/** The pitch fader's printed scale: ±8 at the ends whatever the range (×2 doubles what it means). */
export const FADER_MARKS = [-8, -6, -4, -2, 2, 4, 6, 8] as const;

/** Camera framing targets, mm in the deck's frame. */
export const FADER_FOCUS: Spot = { x: MK7.fader.x - 10, z: MK7.fader.z };
