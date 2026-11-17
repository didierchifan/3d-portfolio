/**
 * The transition is a pure function of one plain config object. Every taste decision is a knob here,
 * with tested bounds; the rules that make the idea itself live in engine.js and never change.
 * Production imports the saved travel.config.json; the panel /controls turns on (and the lab at
 * /lab/time-travel) writes it. The knob defaults below match that saved config, so a missing or
 * partial file still gets the same look.
 *
 * No GSAP in this module: the axis and the lab read it without loading the engine.
 */

export const MODES = ["reel", "shutter", "push"];

/**
 * Easing by role. The travel moves things already on screen, so it accelerates and brakes (in-out); a
 * slow-start curve there would delay the response to the click. The cover leaving is an exit, so the
 * exit curve is allowed. The page arriving is an entrance: fast start, settling (out, or the overshoot).
 */
const TRAVEL_EASES = ["expo.inOut", "power4.inOut", "power3.inOut", "circ.inOut"];
const REVEAL_EASES = ["power4.inOut", "expo.inOut", "power3.inOut", "signature-exit"];
const ENTER_EASES = ["signature", "expo.out", "power4.out", "power3.out", "back.out(1.4)"];

/**
 * One row per knob, in panel order. `sample` narrows the range a fresh variation draws from,
 * so a random seed lands somewhere tasteful; the slider still reaches the full range.
 */
export const KNOBS = [
  // Durations: a full-screen trip across years earns more time than UI motion, but every phase stays
  // tight. Exits (the cover leaving) run shorter than entrances (the page arriving): the sampled ranges
  // never overlap, so a fresh variation always keeps that order.

  // Travel: the old page leaves and the cover arrives, in the direction of time.
  { key: "mode", group: "Travel", options: MODES, value: "shutter" },
  { key: "travelDuration", group: "Travel", label: "duration", min: 0.6, max: 1.6, step: 0.05, value: 0.6, sample: [0.8, 1.2] },
  { key: "travelEase", group: "Travel", label: "ease", options: TRAVEL_EASES, value: "circ.inOut" },
  { key: "pageExit", group: "Travel", label: "page travel vw", min: 0, max: 100, step: 1, value: 0 },
  { key: "pageScale", group: "Travel", label: "page scale", min: 0.8, max: 1, step: 0.01, value: 0.8, sample: [0.86, 1] },
  { key: "pageDim", group: "Travel", label: "page dim", min: 0, max: 0.8, step: 0.05, value: 0.15 },

  // Arrive: the cover holds the year, then leaves and the new page slides in.
  { key: "hold", group: "Arrive", label: "hold s", min: 0, max: 1, step: 0.05, value: 0.25, sample: [0.1, 0.4] },
  { key: "revealDuration", group: "Arrive", label: "reveal s", min: 0.3, max: 1, step: 0.05, value: 0.6, sample: [0.45, 0.7] },
  { key: "revealEase", group: "Arrive", label: "reveal ease", options: REVEAL_EASES, value: "power4.inOut" },
  { key: "enterDuration", group: "Arrive", label: "enter s", min: 0.5, max: 1.4, step: 0.05, value: 0.8, sample: [0.75, 1.1] },
  { key: "enterEase", group: "Arrive", label: "enter ease", options: ENTER_EASES, value: "expo.out" },
  { key: "enterShift", group: "Arrive", label: "enter from vw", min: 0, max: 60, step: 1, value: 31, sample: [6, 45] },

  // Type: the year is the actor.
  { key: "typeSize", group: "Type", label: "year size vw", min: 10, max: 30, step: 0.5, value: 11.5, sample: [14, 27] },
  { key: "typeSqueeze", group: "Type", label: "squeeze %", min: 62, max: 100, step: 1, value: 79, sample: [62, 85] },
  // Per digit: 20–40ms reads as one word arriving; more and the year spells itself out.
  { key: "typeStagger", group: "Type", label: "stagger", min: 0, max: 0.06, step: 0.005, value: 0.06, sample: [0.02, 0.045] },
  { key: "smear", group: "Type", label: "speed smear", min: 0, max: 1, step: 0.05, value: 0.45 },
  { key: "hollowPassing", group: "Type", label: "hollow passing", value: true, chance: 0.7 },

  { key: "coverTone", group: "Cover", label: "tone", options: ["destination", "ink", "paper"], value: "destination" },
  { key: "edgeAccent", group: "Cover", label: "orange edge", value: true, chance: 0.6 },

  // Mode-specific. Every row stays in the panel; a mode ignores the rows that are not its own.
  { key: "reelYearWidth", group: "Reel", label: "year width vw", min: 30, max: 100, step: 1, value: 35, sample: [40, 90] },
  { key: "reelTicks", group: "Reel", label: "ticks / year", min: 0, max: 12, step: 1, value: 4 },
  { key: "shutterSlices", group: "Shutter", label: "slices", min: 2, max: 14, step: 1, value: 7 },
  // Capped by the engine so the whole cascade never spreads over more than 40% of its phase.
  { key: "shutterStagger", group: "Shutter", label: "stagger", min: 0.01, max: 0.12, step: 0.005, value: 0.105 },
  { key: "shutterOrigin", group: "Shutter", label: "order", options: ["trailing", "center", "edges"], value: "trailing" },
];

export const DEFAULTS = Object.freeze({
  version: 1,
  seed: 883498,
  ...Object.fromEntries(KNOBS.map((k) => [k.key, k.value])),
});

const decimals = (step) => (String(step).split(".")[1] ?? "").length;
const snap = (value, { min, step }) => +(min + Math.round((value - min) / step) * step).toFixed(decimals(step));

/** Fills gaps from defaults and clamps every number into its knob's bounds. */
export function normalizeConfig(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const out = { version: 1, seed: Number.isFinite(input.seed) ? Math.trunc(input.seed) : DEFAULTS.seed };
  for (const knob of KNOBS) {
    const v = input[knob.key];
    if (knob.options) out[knob.key] = knob.options.includes(v) ? v : knob.value;
    else if (typeof knob.value === "boolean") out[knob.key] = typeof v === "boolean" ? v : knob.value;
    else out[knob.key] = Number.isFinite(v) ? snap(Math.min(knob.max, Math.max(knob.min, v)), knob) : knob.value;
  }
  return out;
}

/** Seeded PRNG. Every random draw in a variation comes from here, never from Math.random. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole variation from one seed: same seed, same config, always. */
export function sampleConfig(seed) {
  const rng = mulberry32(seed);
  const out = { version: 1, seed };
  for (const knob of KNOBS) {
    const r = rng();
    if (knob.options) out[knob.key] = knob.options[Math.floor(r * knob.options.length)];
    else if (typeof knob.value === "boolean") out[knob.key] = r < (knob.chance ?? 0.5);
    else {
      const [lo, hi] = knob.sample ?? [knob.min, knob.max];
      out[knob.key] = snap(lo + r * (hi - lo), knob);
    }
  }
  return normalizeConfig(out);
}

/* ---------- Geometry shared by the cover's markup and the engine's tweens ---------- */

/**
 * The reel: a giant copy of the ruler, `Y` px per year, that slides under a fixed needle at the
 * center of the screen. Its leading edge starts exactly at the screen's edge, so nothing pops in, and
 * it ends covering the whole screen. `xAt(c)` is the track's left edge when year `c` sits under the needle.
 */
export function reelGeometry(config, from, to, width) {
  const s = to.year < from.year ? 1 : -1;
  const n = Math.max(1, Math.abs(to.year - from.year));
  // Wide enough that the whole trip covers at least one screen.
  const Y = Math.max((config.reelYearWidth / 100) * width, width / n + 2);
  const half = width / 2 / Y;
  const a = s > 0 ? to.year - half - 0.5 : from.year + half;
  const b = s > 0 ? from.year - half : to.year + half + 0.5;
  const years = [];
  for (let k = Math.ceil(a); k <= Math.floor(b); k++) years.push(k);
  return { s, n, Y, a, b, years, trackWidth: (b - a) * Y, xAt: (c) => width / 2 + (a - c) * Y };
}

/** Each slice's place in the stagger. "trailing" closes from the side time is coming from. */
export function shutterRanks(count, s, origin) {
  const mid = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => {
    if (origin === "center") return Math.floor(Math.abs(i - mid));
    if (origin === "edges") return Math.floor(mid) - Math.floor(Math.abs(i - mid));
    return s > 0 ? i : count - 1 - i;
  });
}
