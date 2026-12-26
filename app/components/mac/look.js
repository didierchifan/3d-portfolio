// The Macintosh on the homepage's axis: every taste decision, with bounds that were tried at both ends.
// The lab (/mac-lab) tunes them; in development its Save writes look.json, which the homepage imports.
// normalizeLook clamps whatever it reads.
//
// What never changes (the rules) lives in the code instead: the case's proportions (shader.js), a
// 512 × 342 one-bit screen, Atkinson on the screen and Bayer on the body, and a dive that ends with the
// screen exactly covering the viewport.

export const SCHEMA = {
  stage: {
    size: { value: 0.31, min: 0.15, max: 0.6, step: 0.01, label: "Mac size (share of height)" },
    lift: { value: 5, min: -240, max: 240, step: 1, label: "off the axis (px, 0 = centred on it)" },
    yaw: { value: 0, min: -60, max: 60, step: 1, label: "turn (°)" },
    pitch: { value: 0, min: -10, max: 30, step: 0.5, label: "look down (°)" },
    fov: { value: 60, min: 12, max: 60, step: 1, label: "lens (° fov)" },
    follow: { value: 1.5, min: 0, max: 15, step: 0.5, label: "turns to pointer (°)" },
    axisLabels: { value: false, label: "axis labels at the needle (off: the screen has them)" },
  },
  body: {
    tint: { value: 1, min: 0, max: 1, step: 0.01, label: "field ink → plastic" },
    age: { value: 0.57, min: 0, max: 1, step: 0.01, label: "plastic new → aged" },
    lightAz: { value: -49, min: -90, max: 90, step: 1, label: "light from (°)" },
    lightEl: { value: 40, min: 0, max: 85, step: 1, label: "light height (°)" },
    ambient: { value: 0.27, min: 0, max: 0.6, step: 0.01, label: "ambient" },
    contrast: { value: 2.08, min: 0.5, max: 2.5, step: 0.01, label: "body contrast" },
    level: { value: 0, min: -0.4, max: 0.4, step: 0.01, label: "body level" },
    rim: { value: 0.19, min: 0, max: 1, step: 0.01, label: "rim light" },
    ao: { value: 0.83, min: 0, max: 1, step: 0.01, label: "crevice shade" },
    dot: { value: 0, min: 0, max: 8, step: 1, label: "dot, css px (0 = the field's)" },
    snap: { value: false, label: "8×8 cells (the field's blocks)" },
    logo: { value: "rainbow", options: ["rainbow", "ink", "off"], label: "apple" },
    halo: { value: 0.24, min: 0, max: 1, step: 0.01, label: "clearing round it" },
    haloWidth: { value: 0.02, min: 0.005, max: 0.2, step: 0.005, label: "clearing width" },
  },
  screen: {
    content: { value: "page", options: ["card", "page", "card, then page"], label: "shows" },
    polarity: { value: "mac", options: ["era", "mac"], label: "polarity" },
    yearSize: { value: 0.34, min: 0.2, max: 0.62, step: 0.01, label: "year (share of height)" },
    titleSize: { value: 0.23, min: 0.1, max: 0.45, step: 0.01, label: "title (share of year)" },
    phosphor: { value: "#e6eef0", label: "phosphor" },
    glass: { value: "#0b0d0e", label: "glass" },
    contrast: { value: 1.12, min: 0.5, max: 2.5, step: 0.01, label: "dither contrast" },
    bias: { value: 0.03, min: -0.3, max: 0.3, step: 0.01, label: "dither level" },
    glow: { value: 0.75, min: 0, max: 1.5, step: 0.01, label: "phosphor glow" },
    curve: { value: 0.035, min: 0, max: 0.3, step: 0.005, label: "tube bulge" },
    corner: { value: 0.95, min: 0, max: 2, step: 0.05, label: "raster corners (cm)" },
    glare: { value: 1, min: 0, max: 1, step: 0.01, label: "glass glare" },
    scan: { value: 0.11, min: 0, max: 0.6, step: 0.01, label: "scan lines" },
    sweep: { value: 480, min: 0, max: 1500, step: 10, label: "redraw sweep (ms)" },
    pageAfter: { value: 200, min: 200, max: 4000, step: 50, label: "page after card (ms)" },
  },
  disk: {
    show: { value: true, label: "a disk on each era (for its dot)" },
    size: { value: 0.06, min: 0.03, max: 0.2, step: 0.002, label: "disk size on the axis (share of height)" },
    gap: { value: 14, min: 0, max: 60, step: 1, label: "its year and title, under it by (px)" },
    behind: { value: 3, min: 0, max: 30, step: 0.5, label: "axis plane behind the Mac (cm)" },
    tone: { value: 0.72, min: 0.2, max: 1.4, step: 0.01, label: "plastic (dark → light)" },
    halo: { value: 1.4, min: 0, max: 8, step: 0.1, label: "clearing round it in flight (cm)" },
    // going in: a hand brings it down beside the case and across the chin, flat and lined up, pushes it
    // into the slot, and the drive takes the last of it
    insertMode: { value: "the drive takes it", options: ["the drive takes it", "one glide"], label: "going in" },
    insert: { value: 1300, min: 300, max: 3000, step: 50, label: "the hand brings it in (ms)" },
    settle: { value: 0, min: 0, max: 1000, step: 10, label: "waits on its year before lifting off (ms)" },
    arc: { value: 3, min: 0.5, max: 15, step: 0.5, label: "passes in front of the Mac by (cm)" },
    inject: { value: 0.3, min: 0.1, max: 0.6, step: 0.01, label: "the drive pulls in the last (share of the disk)" },
    injectMs: { value: 170, min: 60, max: 600, step: 10, label: "the drive's pull (ms)" },
    drop: { value: 2, min: 0, max: 6, step: 0.5, label: "and drops into place (mm)" },
    // coming out: the drive shoves it out and it sticks out of the slot, its end tipped down onto the lip
    // (flat, seen from the front, it would be edge-on); a hand levels it, draws it out and sets it aside
    // in front, on the side the new one doesn't use
    ejectMode: { value: "pop, then lift", options: ["pop, then lift", "one glide"], label: "coming out" },
    pop: { value: 0.45, min: 0.15, max: 0.65, step: 0.01, label: "pops out (share of the disk)" },
    popMs: { value: 180, min: 60, max: 600, step: 10, label: "the pop (ms)" },
    tip: { value: 18, min: 0, max: 40, step: 1, label: "and tips onto the slot's lip (°)" },
    beat: { value: 350, min: 0, max: 1500, step: 25, label: "sticks out for (ms)" },
    eject: { value: 750, min: 200, max: 3000, step: 50, label: "drawn out and set aside (ms)" },
    waits: { value: "beside the slot", options: ["beside the slot", "at the axis's height"], label: "set aside" },
    // back: once the new one is in, the axis glides and the old one rises onto its year as it slides out
    pause: { value: 300, min: 0, max: 2000, step: 50, label: "once it's in, the axis waits (ms)" },
    back: { value: 800, min: 300, max: 2500, step: 50, label: "back onto its year (ms)" },
    land: { value: 2.5, min: 0, max: 8, step: 0.5, label: "comes down onto it from (cm)" },
    overshoot: { value: 0.9, min: 0, max: 2.5, step: 0.05, label: "lands a hair past, then settles" },
    between: { value: "keeps the last", options: ["asks for a disk", "keeps the last"], label: "between disks, the screen" },
  },
  dive: {
    ms: { value: 2000, min: 800, max: 8000, step: 50, label: "dive (ms)" },
    turn: { value: 0.55, min: 0.1, max: 1, step: 0.01, label: "faces the screen by" },
    ease: { value: 2.6, min: 1, max: 6, step: 0.1, label: "push ease (power)" },
    flatten: { value: 0.6, min: 0, max: 0.98, step: 0.01, label: "glass flattens from" },
    resolveFrom: { value: 0.8, min: 0.3, max: 0.98, step: 0.01, label: "resolves from" },
    resolve: { value: "bayer", options: ["bayer", "sweep", "fade"], label: "resolve style" },
    // what the screen resolves into: the era's page itself, live, at the window's size (exact at the
    // match), or its screenshot (taken at 1440 × 900, fitted to the window)
    page: { value: "live", options: ["live", "screenshot"], label: "resolves into" },
    // the page loads on this page's thread, and a heavy one (a 3D scene) stops everything for a moment:
    // the Mac reads the disk first, the watch on its screen, still, until the page has drawn. At most
    // this: a page not drawn by then is left, and the dive resolves into the screenshot. 0: no reading,
    // the page loads during the dive (and may stop it for a moment)
    wait: { value: 1500, min: 0, max: 4000, step: 50, label: "reads the disk for, at most (ms)" },
    // going on to the page, the hold is the least the last frame stays: it stays until the page has drawn
    // (at rest, the page takes presses through it from then: busy.js, arrive.js)
    hold: { value: 0, min: 0, max: 4000, step: 50, label: "hold inside (ms)" },
    // …the page shows under it: at rest, as the screen showed it, or playing its entrance (from blank)…
    entrance: { value: "at rest", options: ["at rest", "enters"], label: "the page arrives" },
    lead: { value: 0, min: 0, max: 2500, step: 50, label: "page is under it for (ms)" },
    // …at rest, its pictures on screen decode under it (a moment at most)…
    pictures: { value: 300, min: 0, max: 1500, step: 50, label: "waits for the page's pictures, at most (ms)" },
    // …then it dissolves into the page, in the resolve's style
    reveal: { value: 300, min: 0, max: 2000, step: 50, label: "into the page (ms)" },
    back: { value: 1100, min: 0, max: 4000, step: 50, label: "back out (ms, 0 = cut)" },
    // back on the homepage from an era's page: the camera starts inside the screen, on the page left,
    // and pulls back out to the Mac at rest (back.js)
    out: { value: 2200, min: 0, max: 6000, step: 50, label: "home: out of the screen (ms, 0 = none)" },
  },
  // Not live yet (busy.js): late in the dive the screen is the page, but a picture of it until the page has
  // drawn. Meanwhile the pointer is the 1984 Mac's watch (a tap on a phone shows it where it lands), and a
  // click is held and handed to the page at the same spot once it's live. Nothing else changes, unless
  // the picture is dimmed as System 1 dimmed what couldn't be used.
  busy: {
    signal: { value: "watch", options: ["watch", "watch + dim", "off"], label: "says so with" },
    watch: { value: "still", options: ["still", "ticking"], label: "the watch (1984: still)" },
    early: { value: "held and delivered", options: ["held and delivered", "dropped"], label: "a click meanwhile is" },
    // from here a tap on the screen no longer backs out of the dive: it's for the page
    from: { value: 0.8, min: 0.5, max: 1, step: 0.01, label: "from (dive progress; a tap before backs out)" },
    delay: { value: 100, min: 0, max: 600, step: 10, label: "shows after (ms)" },
    size: { value: 2, min: 1, max: 2, step: 1, label: "watch: px a bit (16 or 32 px)" },
    tick: { value: 250, min: 80, max: 1000, step: 10, label: "ticking: a step every (ms)" },
    dim: { value: 0.3, min: 0.05, max: 1, step: 0.05, label: "dim: grey dots' ink" },
  },
};

export const GROUPS = Object.keys(SCHEMA);

/**
 * What a new seed varies: the look, not the layout or the timing (the pose is layout: it stays as set,
 * frontal unless turned). Narrower than the sliders, so a fresh variation is always a plausible one.
 */
const DICE = {
  body: { lightAz: [-75, 75], lightEl: [18, 62], ambient: [0.06, 0.3], contrast: [0.9, 1.8], rim: [0.05, 0.6], ao: [0.4, 1], age: [0, 1] },
  screen: { contrast: [0.9, 1.5], glow: [0.2, 0.9], curve: [0.03, 0.18], glare: [0.1, 0.55], scan: [0, 0.3] },
};

const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const roundTo = (v, step) => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return Number((Math.round(v / step) * step).toFixed(decimals));
};

function normalizeValue(spec, raw) {
  if (spec.options) return spec.options.includes(raw) ? raw : spec.value;
  if (typeof spec.value === "boolean") return typeof raw === "boolean" ? raw : spec.value;
  if (typeof spec.value === "string") return isHex(raw) ? raw.toLowerCase() : spec.value;
  const n = Number(raw);
  if (!Number.isFinite(n)) return spec.value;
  return roundTo(Math.min(spec.max, Math.max(spec.min, n)), spec.step);
}

/** A complete, in-bounds look from anything (a saved file, a partial object, nothing). */
export function normalizeLook(raw = {}) {
  const look = { seed: Number.isInteger(raw?.seed) ? raw.seed : 130912 };
  for (const group of GROUPS) {
    look[group] = {};
    for (const [key, spec] of Object.entries(SCHEMA[group])) look[group][key] = normalizeValue(spec, raw?.[group]?.[key]);
  }
  return look;
}

export const DEFAULT_LOOK = normalizeLook({});

// ---------- the panel's flat keys (leva wants one namespace): stage + size → stageSize ----------

const flatKey = (group, key) => group + key[0].toUpperCase() + key.slice(1);

export const FLAT = GROUPS.flatMap((group) => Object.keys(SCHEMA[group]).map((key) => ({ group, key, flat: flatKey(group, key), spec: SCHEMA[group][key] })));

/** A look → the panel's values. */
export const toValues = (look) => Object.fromEntries(FLAT.map(({ group, key, flat }) => [flat, look[group][key]]));

/** The panel's values (and a seed) → a look. */
export function toLook(values, seed) {
  const raw = { seed };
  for (const { group, key, flat } of FLAT) (raw[group] ??= {})[key] = values[flat];
  return normalizeLook(raw);
}

// ---------- seeds ----------

/** mulberry32: the seed's whole story. Every variation is reproducible from its number. */
export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const freshSeed = () => Math.floor(Math.random() * 1e6);

/** `base` with the dice's knobs rolled from `seed`; everything else (layout, timing, content) kept. */
export function randomLook(base, seed) {
  const rand = mulberry32(seed);
  const look = structuredClone(normalizeLook(base));
  look.seed = seed;
  for (const [group, knobs] of Object.entries(DICE)) {
    for (const [key, [lo, hi]] of Object.entries(knobs)) look[group][key] = lo + rand() * (hi - lo);
  }
  return normalizeLook(look);
}
