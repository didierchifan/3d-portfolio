import { SPAN, STATIONS } from "./stations";

/**
 * Where each year era's title reads, so no two titles on the axis ever overlap.
 *
 * The current era's title reads rightwards from the needle. Then, nearest first, on each side: a title
 * reads toward the needle when it has room, away from it when it would run into a nearer title, and is
 * left out (its dot and year stay) when it fits neither way. Ranges take no part: they carry their
 * names on their own dimension lines, in the lane above.
 *
 * The layout is worked out for the narrowest desktop axis, where the years stand closest; phones name
 * only the current era. Text widths are estimated rather than measured, a little wide, so the server
 * renders the same layout the client keeps.
 */

/** Pixels per year on a 769px-wide screen (see --tt-ppy in time-travel.css). */
const PPY = Math.min(120, ((769 - 64) / 2 - 80) / SPAN);
/** A title starts this far from its dot. */
const OFFSET = 10;
/** The arrow beside a title, with its gap. */
const ARROW = 15;
/** The least space between two titles, or between a title and the needle. */
const GAP = 8;

/** Advance widths of Inter 500 at 13px, by kind of character, rounded up. */
function textWidth(text) {
  let w = 4; // the title's padding
  for (const ch of text) {
    if (ch === " ") w += 3.6;
    else if (/[A-Z]/.test(ch)) w += ch === "W" || ch === "M" ? 12 : 9;
    else if (/[0-9]/.test(ch)) w += 8;
    else if (/[ijlft]/.test(ch)) w += 4.4;
    else if (/[a-z]/.test(ch)) w += ch === "m" || ch === "w" ? 10.6 : 7.2;
    else w += 7;
  }
  return w;
}

/** A range's full title shows while it is current, when it fits on its line with room either side. */
export const rangeFits = (station) => textWidth(station.title) + 2 * 40 <= (station.range[1] - station.range[0]) * PPY;

/**
 * For the current era: `dirs` maps each other year era's path to "in" (reads toward the needle), "out"
 * (reads away from it) or "none" (title left out); `tight` says the current title shows its short form.
 */
export function placeTitles(current) {
  const dirs = {};
  if (!current) return { dirs, tight: false };
  const points = STATIONS.filter((s) => !s.range && s.path !== current.path);
  const x = (s) => (s.year - current.year) * PPY;
  const future = points.filter((s) => s.year > current.year).sort((a, b) => a.year - b.year);
  const past = points.filter((s) => s.year < current.year).sort((a, b) => b.year - a.year);

  // The current title, in full only if it ends short of the next era's title read outwards.
  let tight = false;
  let right = 0;
  if (!current.range) {
    tight = !!future[0] && textWidth(current.title) + GAP > x(future[0]);
    right = OFFSET + textWidth(tight ? current.short : current.title);
  }

  let edge = right;
  for (const s of future) {
    const w = textWidth(s.short);
    const at = x(s);
    if (at - OFFSET - w >= edge + GAP) {
      dirs[s.path] = "in";
      edge = at + 5;
    } else if (at + OFFSET >= edge + GAP) {
      dirs[s.path] = "out";
      edge = at + OFFSET + w + ARROW;
    } else dirs[s.path] = "none";
  }

  edge = 0;
  for (const s of past) {
    const w = textWidth(s.short);
    const at = x(s);
    if (at + OFFSET + w <= edge - GAP) {
      dirs[s.path] = "in";
      edge = at - 5;
    } else if (at - OFFSET <= edge - GAP) {
      dirs[s.path] = "out";
      edge = at - OFFSET - w - ARROW;
    } else dirs[s.path] = "none";
  }

  return { dirs, tight };
}
