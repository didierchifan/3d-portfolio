/**
 * The maths of the CDJ-style display, apart from any canvas: where a moment of a track lands on screen,
 * which beats are in view, the loudest peak under a pixel. The time axis is real time: a deck playing
 * faster packs more of its track into the same width, so two records at the same effective tempo show
 * their beats equally spaced, whatever their BPM at 0%.
 */

/** How a deck's track maps onto the display: `now` (track seconds) sits under the playhead at `center`. */
export type Lens = { center: number; pxPerSecond: number; speed: number; now: number };

/** Screen x of track second `sec`. */
export const xAt = (lens: Lens, sec: number) => lens.center + ((sec - lens.now) / lens.speed) * lens.pxPerSecond;

/** Track second under screen x. */
export const secAt = (lens: Lens, x: number) => lens.now + ((x - lens.center) / lens.pxPerSecond) * lens.speed;

export type Grid = { bpm: number; firstDownbeatSec: number };
export type BeatMark = { sec: number; downbeat: boolean };

/** Every beat from `from` to `to` (track seconds), the first of each bar of four marked. */
export function beatsIn(grid: Grid, from: number, to: number, out: BeatMark[] = []): BeatMark[] {
  out.length = 0;
  const period = 60 / grid.bpm;
  const first = Math.ceil((from - grid.firstDownbeatSec) / period);
  const last = Math.floor((to - grid.firstDownbeatSec) / period);
  for (let n = first; n <= last; n++) out.push({ sec: grid.firstDownbeatSec + n * period, downbeat: ((n % 4) + 4) % 4 === 0 });
  return out;
}

/** The loudest value of a peaks band over columns [from, to] (fractional, either order); 0 outside it. */
export function peakOver(band: Uint8Array, from: number, to: number): number {
  let a = Math.floor(Math.min(from, to));
  const b = Math.min(band.length - 1, Math.floor(Math.max(from, to)));
  if (a < 0) a = 0;
  let peak = 0;
  for (let c = a; c <= b; c++) if (band[c] > peak) peak = band[c];
  return peak;
}

/** How wide the zoomed view is, in real seconds: from close enough to see 2 ms, to a few bars. */
export const ZOOMS = [2, 4, 8, 16] as const;
export const DEFAULT_ZOOM = 4;
