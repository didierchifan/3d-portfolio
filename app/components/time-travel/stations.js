/**
 * The eras on the time axis. Past on the left, future on the right, like any timeline.
 * An era is a year, or a `range` of years (none is, today): the axis then draws it as a dimension line
 * from the first year to the last, above the year eras' titles, and its `year` is the middle of the
 * range (where the ruler rests and trips aim). Year eras may fall inside a range.
 * `label` is how the era's time is written: "2018", or "2019–2022".
 * `short` is the label a station wears when it is not the current one.
 * `path` is the era's name on the homepage's axis (`short`, camelCased: aWebGLStory, pingPong+6), in
 * kebab-case: /a-web-gl-story, /ping-pong-6. Renaming an era renames its folder in app/ too, and the
 * old address gets a redirect in next.config.mjs. "/" is the homepage, not an era.
 * `ready` is how the travel knows the page has arrived: "signal" waits for `signalTravelReady()`
 * (a 3D page's first rendered frames: the room, the table, the booth), "image" waits for the page's priority image to decode, "paint"
 * waits only for the page's first frames (a page with nothing to load).
 */
const ERAS = [
  {
    year: 2018,
    path: "/m-arch",
    title: "Getting my architecture master degree",
    short: "M.Arch.",
    tone: "paper",
    ready: "image",
  },
  {
    year: 2019,
    path: "/teaching",
    title: "Teaching and starting my PhD",
    short: "Teaching",
    tone: "ink",
    ready: "image",
  },
  {
    year: 2020,
    path: "/ping-pong-6",
    title: "Designing a ping-pong table for six",
    short: "PingPong+6",
    tone: "paper",
    ready: "signal",
  },
  {
    year: 2021,
    path: "/punctoranj",
    title: "PUNCTORANJ",
    short: "PUNCTORANJ",
    tone: "ink",
    ready: "paint",
  },
  {
    year: 2022,
    path: "/a-web-gl-story",
    title: "A WebGL Story",
    short: "A WebGL Story",
    tone: "ink",
    ready: "signal",
  },
  {
    year: 2024,
    path: "/dj-ing",
    title: "Started DJ-ing",
    short: "DJ-ing",
    tone: "ink",
    ready: "signal",
  },
  {
    year: 2026,
    path: "/building-websites",
    title: "Building websites",
    short: "Building websites",
    tone: "paper",
    ready: "image",
  },
];

export const STATIONS = ERAS.map((era) =>
  era.range
    ? { ...era, year: (era.range[0] + era.range[1]) / 2, label: `${era.range[0]}–${era.range[1]}` }
    : { ...era, label: String(era.year) },
);

/** The year an era is dated from: its first. A trip counts the years between two eras' starts. */
export const startOf = (station) => station.range?.[0] ?? station.year;

/** The room, the teaching wall and the pages still to come are ink; the albums and the present are paper. */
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
