/**
 * The eras on the time axis. Past on the left, future on the right, like any timeline.
 * `short` is the label a station wears when it is not the current one.
 * `ready` is how the travel knows the page has arrived: "signal" waits for `signalTravelReady()`
 * (the room's first rendered frame), "image" waits for the page's priority image to decode.
 */
export const STATIONS = [
  {
    year: 2018,
    path: "/architecture",
    title: "Getting my architecture master degree",
    short: "Architecture master degree",
    tone: "paper",
    ready: "image",
  },
  {
    year: 2022,
    path: "/",
    title: "Discovering WebGL",
    short: "Discovering WebGL",
    tone: "ink",
    ready: "signal",
  },
  {
    year: 2026,
    path: "/present",
    title: "Building websites",
    short: "Building websites",
    tone: "paper",
    ready: "image",
  },
];

/** The room is ink; the albums and the present are paper. */
export const TONES = { ink: "#181818", paper: "#ebe9e4" };
export const ACCENT = "#f97316";

/** The years the ruler draws: wide enough that it always fills the axis on both sides of the needle. */
export const FIRST_YEAR = 2010;
export const LAST_YEAR = 2030;

/**
 * The widest gap between two neighboring eras. The axis scales to it, so the eras either side of the
 * current one are always on screen; eras further away run off past the axis's faded ends.
 */
const YEARS = STATIONS.map((s) => s.year).sort((a, b) => a - b);
export const SPAN = Math.max(...YEARS.slice(1).map((year, i) => year - YEARS[i]));

export const cleanPath = (path) => (path || "/").replace(/\/+$/, "") || "/";

export function stationAt(pathname) {
  if (!pathname) return null;
  const path = cleanPath(pathname);
  return STATIONS.find((s) => s.path === path) ?? null;
}

/** The station closest to a (possibly fractional) year. */
export function nearestStation(year) {
  return STATIONS.reduce((best, s) => (Math.abs(s.year - year) < Math.abs(best.year - year) ? s : best));
}
