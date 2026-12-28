/**
 * The SL-1200's tonearm as geometry: where the stylus sits for an arm angle, and the other way round.
 * The arm turns about its pivot, 215 mm from the spindle; the stylus is 230 mm from the pivot (effective
 * length), so it lands 15 mm past the spindle line (overhang). Measured from the photo of an MK7 the user
 * supplied, the pivot is up and to the right of the spindle and the arm rests with the stylus 210 mm out.
 *
 * Angles: `alpha` is the angle at the pivot between the spindle and the stylus. 0 would put the stylus on
 * the spindle line; it grows as the arm swings out towards the rest. Lengths in mm. Pure.
 */

import { DISC } from "../engine/groove.ts";

export const ARM = {
  /** Pivot to spindle. */
  pivotToSpindle: 215,
  /** Pivot to stylus. */
  effectiveLength: 230,
  /** The headshell's angle to the pivot–stylus line. */
  offsetAngle: (22 * Math.PI) / 180,
  /** Where the stylus is when the arm sits on its rest. */
  restRadius: 210,
  /** The arm can't swing the stylus closer to the spindle than this (the label's edge). */
  innerRadius: DISC.label,
} as const;

const { pivotToSpindle: D, effectiveLength: L } = ARM;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The arm angle that puts the stylus `radius` mm from the spindle. */
export function alphaAt(radius: number): number {
  const r = clamp(radius, D - L + 1e-6, ARM.restRadius);
  return Math.acos(clamp((L * L + D * D - r * r) / (2 * L * D), -1, 1));
}

/** The stylus's distance from the spindle at arm angle `alpha`. */
export function radiusAt(alpha: number): number {
  return Math.sqrt(L * L + D * D - 2 * L * D * Math.cos(alpha));
}

export const REST_ALPHA = alphaAt(ARM.restRadius);
export const INNER_ALPHA = alphaAt(ARM.innerRadius);

/**
 * Over the record, where a dropped needle finds a groove: between the edge and the lead-in it slides into
 * the lead-in, between the locked groove and the label into the locked groove.
 */
export const onRecord = (radius: number) => radius >= DISC.label && radius <= DISC.edge;

/** Close enough to the rest for the arm to settle on it. */
export const atRest = (radius: number) => radius >= ARM.restRadius - 6;
