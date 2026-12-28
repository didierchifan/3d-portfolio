/**
 * The record crate beside deck B: a birch-ply box with a low front, the records standing in white die-cut
 * sleeves, the label showing through each sleeve's hole. A sleeve whose record is on a deck shows an
 * empty hole. Digging works as in a real crate: the records in front of the one you open flip forward over
 * the front wall, so its whole face shows; the ones behind it stay leaning back.
 *
 * Millimetres in crate space: x across, y up from the table, z towards the DJ, the box's centre on the
 * table at the origin. Pure data and poses, no three.js; Crate.tsx builds it (this file is crate-layout.ts: macOS would not tell crate.ts from Crate.tsx).
 */

import { MK7 } from "./mk7.ts";
import { WARM4 } from "./warm4.ts";

export const CRATE = {
  /** Outside, across (x) and front to back (z). */
  width: 360,
  depth: 330,
  /** Wall heights: a tall back for the records to lean on, a low front to see them over. */
  back: 270,
  front: 165,
  wall: 12,
  floor: 12,
  /** The hand-holds cut through the side walls, from their top edge. */
  handle: { width: 110, height: 30, fromTop: 28 },
  /** Records lean back, each against the one behind. */
  lean: (12 * Math.PI) / 180,
} as const;

/** A 12" sleeve: 315 mm square, with the die-cut hole that shows the label. */
export const SLEEVE = { size: 315, thickness: 2.6, hole: 48 } as const;

/** Where the crate stands: right of deck B, fronts in line, turned towards the DJ. */
export const CRATE_AT = (() => {
  const yaw = (-20 * Math.PI) / 180;
  const deckRight = WARM4.width / 2 + 20 + MK7.width;
  const halfX = (CRATE.width / 2) * Math.cos(yaw) + (CRATE.depth / 2) * Math.sin(-yaw);
  return { x: deckRight + 60 + halfX, z: 0, yaw };
})();

/** A sleeve's centre, its lean (about x: negative tips the top back) and its turn (about y). */
export type SleevePose = { x: number; y: number; z: number; tilt: number; yaw: number };

export const INNER = {
  x: CRATE.width / 2 - CRATE.wall,
  back: -CRATE.depth / 2 + CRATE.wall,
  front: CRATE.depth / 2 - CRATE.wall,
  floor: CRATE.floor,
} as const;

/**
 * The back-most record's bottom edge: far enough forward that, leaning back, it just clears the back
 * wall's top edge.
 */
export const BACK_SLOT = INNER.back + (CRATE.back - CRATE.floor) * Math.tan(CRATE.lean) + 2;
/** Records flipped forward lie at this angle, resting over the front wall. */
export const FLIP = (36 * Math.PI) / 180;
/** The flipped pile's front-most bottom edge: any further forward and it would go through the front wall. */
export const PILE_FRONT = INNER.front - 2 - (CRATE.front - CRATE.floor) * Math.tan(FLIP);
/** Gaps between bottom edges, mm: standing, in the flipped pile, between the pile and the open record. */
export const SPACE = { stand: 16, pile: 6, gap: 8, min: SLEEVE.thickness + 0.6 } as const;

/** The sleeve's up direction when it leans by `tilt` (crate space, before the yaw). */
const up = (tilt: number) => ({ y: Math.cos(tilt), z: Math.sin(tilt) });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The gaps for `count` records opened at `open`: roomy for a few, packed for many. */
export function spacing(count: number, open = 0): { stand: number; pile: number } {
  const k = clamp(open, 0, Math.max(0, count - 1));
  const standing = count - k;
  const room = PILE_FRONT - BACK_SLOT - (k > 0 ? SPACE.gap : 0);
  const want = Math.max(0, standing - 1) * SPACE.stand + Math.max(0, k - 1) * SPACE.pile;
  const c = want > 0 ? Math.min(1, room / want) : 1;
  // the pile takes its share first (never thinner than a sleeve); the standing records get the rest
  const pile = Math.max(SPACE.min, SPACE.pile * c);
  const left = room - Math.max(0, k - 1) * pile;
  const stand = standing > 1 ? clamp(left / (standing - 1), SPACE.min, SPACE.stand) : SPACE.stand;
  return { stand, pile };
}

/**
 * Record `index` of `count`, with the crate opened at record `open` (0 is the front-most): that record
 * and the ones behind it lean back against each other, the ones in front lie flipped forward.
 */
export function slotPose(index: number, count: number, open = 0): SleevePose {
  const k = clamp(open, 0, Math.max(0, count - 1));
  const gaps = spacing(count, k);
  const half = SLEEVE.size / 2;
  const flipped = index < k;
  const tilt = flipped ? FLIP : -CRATE.lean;
  const bottom = flipped ? PILE_FRONT - index * gaps.pile : BACK_SLOT + (count - 1 - index) * gaps.stand;
  const u = up(tilt);
  return { x: 0, y: INNER.floor + u.y * half, z: bottom + u.z * half, tilt, yaw: 0 };
}

/** Where a sleeve's bottom edge stands on the crate's floor. */
export function bottomOf(pose: SleevePose): number {
  return pose.z - up(pose.tilt).z * (SLEEVE.size / 2);
}

/** A sleeve slid up its own length by `mm`, as a hand lifts one to look at it. */
export function lifted(pose: SleevePose, mm: number): SleevePose {
  const u = up(pose.tilt);
  return { ...pose, y: pose.y + u.y * mm, z: pose.z + u.z * mm };
}

/** How far a sleeve rises under the pointer. */
export const HOVER_LIFT = 12;

/** The sleeve pulled out and held up over the crate's front, turned square to the camera. */
export const PRESENTED: SleevePose = { x: -10, y: 392, z: 118, tilt: -0.78, yaw: -CRATE_AT.yaw };

/** The four corners of a sleeve at a pose, crate space (before the yaw, which these poses don't use). */
export function sleeveCorners(pose: SleevePose): { x: number; y: number; z: number }[] {
  const u = up(pose.tilt);
  const h = SLEEVE.size / 2;
  return [-1, 1].flatMap((sx) =>
    [-1, 1].map((sy) => ({ x: pose.x + sx * h, y: pose.y + sy * h * u.y, z: pose.z + sy * h * u.z }))
  );
}
